import { afterEach, describe, expect, it, vi } from 'vitest'
import type { AIProvider } from '../src/types'
import {
  WebViewClient,
  parseResponseContent,
  unwrapScriptResult
} from '../src/services/webview/WebViewClient'

const createProvider = (id: string, webviewId: string = `webview-${id}`): AIProvider => ({
  id,
  name: `模型-${id}`,
  url: 'https://example.com',
  icon: '',
  isLoggedIn: true,
  webviewId,
  isEnabled: true,
  loadingState: 'loaded'
})

describe('脚本结果解析', () => {
  it('正确解包 IPC 包装并提取回答', () => {
    expect(unwrapScriptResult({ result: 'ok' })).toBe('ok')
    expect(parseResponseContent('  回答  ')).toBe('回答')
    expect(parseResponseContent({ result: '  回答  ' })).toBe('回答')
    expect(parseResponseContent({ result: { content: '  对象回答  ' } })).toBe('对象回答')
    expect(parseResponseContent({ result: { data: '  数据回答  ' } })).toBe('数据回答')
    expect(parseResponseContent({ result: null })).toBe('')
    expect(parseResponseContent({})).toBe('')
  })
})

describe('WebViewClient', () => {
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('脚本执行超时后清理定时器并抛出明确错误', async() => {
    vi.useFakeTimers()
    vi.stubGlobal('window', {
      electronAPI: {
        executeScriptInWebView: () => new Promise(() => {}),
        sendMessageToWebView: async() => true
      }
    })

    const client = new WebViewClient()
    const promise = client.executeScript('webview-deepseek', 'script', {
      timeoutMs: 50,
      timeoutMessage: '自定义超时'
    })
    const assertion = expect(promise).rejects.toThrow('自定义超时')
    await vi.advanceTimersByTimeAsync(60)
    await assertion
    expect(vi.getTimerCount()).toBe(0)
  })

  it('透传 IPC 返回的错误信息', async() => {
    vi.stubGlobal('window', {
      electronAPI: {
        executeScriptInWebView: async() => ({ result: null, error: '页面不可用' }),
        sendMessageToWebView: async() => true
      }
    })

    const client = new WebViewClient()
    await expect(client.executeScript('webview-deepseek', 'script')).rejects.toThrow('页面不可用')
  })

  it('发送消息仅在返回 true 时成功', async() => {
    const sendMessageToWebView = vi.fn(async() => true)
    vi.stubGlobal('window', {
      electronAPI: {
        executeScriptInWebView: async() => ({ result: true }),
        sendMessageToWebView
      }
    })

    const client = new WebViewClient()
    await expect(client.sendMessage('webview-deepseek', '你好')).resolves.toBe(true)

    sendMessageToWebView.mockResolvedValueOnce(false)
    await expect(client.sendMessage('webview-deepseek', '你好')).resolves.toBe(false)
  })

  it('提取回答并识别不支持的 provider', async() => {
    vi.stubGlobal('window', {
      electronAPI: {
        executeScriptInWebView: async() => ({ result: '  回答内容  ' }),
        sendMessageToWebView: async() => true
      }
    })

    const client = new WebViewClient()
    const provider = createProvider('deepseek')
    await expect(client.getLastMessage(provider)).resolves.toBe('回答内容')
    expect(client.supportsLastMessage('deepseek')).toBe(true)
    expect(client.supportsLastMessage('unknown')).toBe(false)
    await expect(client.getLastMessage(createProvider('unknown'))).rejects.toThrow('暂不支持获取')
  })

  it('新建对话以脚本返回 true 为准', async() => {
    const executeScriptInWebView = vi.fn(async() => ({ result: true }))
    vi.stubGlobal('window', {
      electronAPI: {
        executeScriptInWebView,
        sendMessageToWebView: async() => true
      }
    })

    const client = new WebViewClient()
    const provider = createProvider('deepseek')
    await expect(client.openNewChat(provider)).resolves.toBe(true)

    executeScriptInWebView.mockResolvedValueOnce({ result: false })
    await expect(client.openNewChat(provider)).resolves.toBe(false)
  })

  it('页面就绪检查只接受 complete 和 interactive', async() => {
    const executeScriptInWebView = vi.fn(async() => ({ result: 'interactive' }))
    vi.stubGlobal('window', {
      electronAPI: {
        executeScriptInWebView,
        sendMessageToWebView: async() => true
      }
    })

    const client = new WebViewClient()
    await expect(client.isPageReady('webview-deepseek')).resolves.toBe(true)

    executeScriptInWebView.mockResolvedValueOnce({ result: 'loading' })
    await expect(client.isPageReady('webview-deepseek')).resolves.toBe(false)
  })
})
