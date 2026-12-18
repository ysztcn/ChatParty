import {
  afterEach, beforeEach, describe, expect, it, vi
} from 'vitest'
import type { AIProvider } from '../src/types'
import { useCardProxy } from '../src/composables/useCardProxy'

const mocks = vi.hoisted(() => ({
  getConfigValue: vi.fn(),
  setConfigValue: vi.fn(),
  messageSuccess: vi.fn(),
  messageError: vi.fn()
}))

vi.mock('../src/utils/configStorage', () => ({
  getConfigValue: mocks.getConfigValue,
  setConfigValue: mocks.setConfigValue
}))

vi.mock('element-plus', () => ({
  ElMessage: {
    success: mocks.messageSuccess,
    warning: vi.fn(),
    error: mocks.messageError
  }
}))

const provider: AIProvider = {
  id: 'deepseek',
  name: 'DeepSeek',
  url: 'https://chat.deepseek.com',
  icon: '',
  isLoggedIn: true,
  webviewId: 'webview-deepseek',
  isEnabled: true,
  loadingState: 'loaded'
}

describe('useCardProxy', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('加载已保存的代理配置', () => {
    mocks.getConfigValue.mockReturnValue({
      enabled: true,
      protocol: 'https',
      address: '127.0.0.1',
      port: '8080'
    })
    const proxy = useCardProxy(() => provider, { onApplied: vi.fn(), onSaved: vi.fn() })
    proxy.loadProxyConfig()
    expect(mocks.getConfigValue).toHaveBeenCalledWith('proxy-config-deepseek', null)
    expect(proxy.proxyConfig.value).toMatchObject({
      enabled: true,
      protocol: 'https',
      address: '127.0.0.1',
      port: '8080'
    })
  })

  it('保存启用代理并通知 WebView 刷新', async() => {
    const setProxy = vi.fn(async() => ({ success: true }))
    vi.stubGlobal('window', { electronAPI: { setProxy } })
    const onApplied = vi.fn()
    const onSaved = vi.fn()
    const proxy = useCardProxy(() => provider, { onApplied, onSaved })
    proxy.proxyConfig.value = {
      enabled: true,
      protocol: 'http',
      address: '127.0.0.1',
      port: '7897'
    }

    await proxy.saveProxyConfig()
    vi.advanceTimersByTime(500)

    expect(mocks.setConfigValue).toHaveBeenCalledWith('proxy-config-deepseek', proxy.proxyConfig.value)
    expect(setProxy).toHaveBeenCalledWith({
      webviewId: 'webview-deepseek',
      proxyRules: 'http://127.0.0.1:7897',
      enabled: true
    })
    expect(onSaved).toHaveBeenCalledTimes(1)
    expect(onApplied).toHaveBeenCalledTimes(1)
  })

  it('端口越界时不保存配置', async() => {
    const proxy = useCardProxy(() => provider, { onApplied: vi.fn(), onSaved: vi.fn() })
    proxy.proxyConfig.value = {
      enabled: true,
      protocol: 'http',
      address: '127.0.0.1',
      port: '70000'
    }

    await proxy.saveProxyConfig()

    expect(mocks.messageError).toHaveBeenCalledWith('端口号必须在1-65535之间')
    expect(mocks.setConfigValue).not.toHaveBeenCalled()
  })
})
