import { ref } from 'vue'
import { ElMessage } from 'element-plus'
import type { AIProvider } from '../types'
import { getConfigValue, setConfigValue } from '../utils/configStorage'
import { logger } from '../utils/logger'

export interface ProxyConfig {
  enabled: boolean
  protocol: string
  address: string
  port: string
}

export const DEFAULT_PROXY_CONFIG: ProxyConfig = {
  enabled: false,
  protocol: 'http',
  address: '127.0.0.1',
  port: '7897'
}

interface CardProxyCallbacks {
  onApplied: () => void
  onSaved: () => void
}

/**
 * AI 卡片的代理配置加载、保存与应用逻辑
 */
export const useCardProxy = (
  getProvider: () => AIProvider,
  callbacks: CardProxyCallbacks
) => {
  const proxyConfig = ref<ProxyConfig>({ ...DEFAULT_PROXY_CONFIG })

  const loadProxyConfig = (): void => {
    try {
      const key = `proxy-config-${getProvider().id}`
      const storedConfig = getConfigValue<Partial<ProxyConfig> | null>(key, null)
      if (storedConfig) {
        proxyConfig.value = { ...proxyConfig.value, ...storedConfig }
      }
    } catch (error) {
      logger.error(`Failed to load proxy config for ${getProvider().name}:`, error)
    }
  }

  const handleProxyToggle = (enabled: boolean): void => {
    if (!enabled) {
      proxyConfig.value = { ...DEFAULT_PROXY_CONFIG, enabled: false }
    }
  }

  const saveProxyConfigToStorage = (): void => {
    try {
      const key = `proxy-config-${getProvider().id}`
      setConfigValue(key, proxyConfig.value)
    } catch (error) {
      logger.error(`Failed to save proxy config for ${getProvider().name} to storage:`, error)
    }
  }

  const applyProxyConfig = async(): Promise<void> => {
    if (!window.electronAPI) {
      logger.warn('Electron API不可用，无法设置代理')
      return
    }

    try {
      if (proxyConfig.value.enabled) {
        const proxyUrl = `${proxyConfig.value.protocol}://${proxyConfig.value.address}:${proxyConfig.value.port}`

        await window.electronAPI.setProxy({
          webviewId: getProvider().webviewId,
          proxyRules: proxyUrl,
          enabled: true
        })
      } else {
        await window.electronAPI.setProxy({
          webviewId: getProvider().webviewId,
          proxyRules: 'direct://',
          enabled: false
        })
      }

      setTimeout(callbacks.onApplied, 500)
    } catch (error) {
      logger.error('应用代理配置失败:', error)
      throw error
    }
  }

  const saveProxyConfig = async(): Promise<void> => {
    try {
      if (proxyConfig.value.enabled) {
        if (!proxyConfig.value.address || !proxyConfig.value.port) {
          ElMessage.error('请填写完整的代理配置信息')
          return
        }

        const port = parseInt(proxyConfig.value.port, 10)
        if (port < 1 || port > 65535) {
          ElMessage.error('端口号必须在1-65535之间')
          return
        }
      }

      saveProxyConfigToStorage()
      await applyProxyConfig()

      ElMessage.success('代理配置已保存并应用')
      callbacks.onSaved()
    } catch (error) {
      logger.error('保存代理配置失败:', error)
      ElMessage.error('保存代理配置失败')
    }
  }

  return {
    proxyConfig,
    loadProxyConfig,
    handleProxyToggle,
    applyProxyConfig,
    saveProxyConfig
  }
}
