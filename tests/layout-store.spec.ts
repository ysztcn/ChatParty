import {
  afterEach, beforeEach, describe, expect, it, vi
} from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { useLayoutStore } from '../src/stores/layout'

vi.mock('../src/utils/configStorage', () => ({
  getConfigValue: vi.fn(() => undefined),
  setConfigValue: vi.fn()
}))

describe('useLayoutStore.resetCardConfigs', () => {
  beforeEach(() => {
    vi.stubGlobal('window', { innerWidth: 1440, innerHeight: 900 })
    setActivePinia(createPinia())
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('清空卡片配置后可按当前 provider 重新初始化', () => {
    const store = useLayoutStore()
    store.initializeCardConfigs(['deepseek', 'qwen'])
    expect(Object.keys(store.cardConfigs)).toEqual(['deepseek', 'qwen'])

    store.resetCardConfigs()
    expect(store.cardConfigs).toEqual({})

    store.initializeCardConfigs(['deepseek'])
    expect(Object.keys(store.cardConfigs)).toEqual(['deepseek'])
  })
})
