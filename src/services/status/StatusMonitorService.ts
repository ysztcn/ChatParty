import { logger } from '../../utils/logger'
import { ref, type Ref } from 'vue'
import type { AIProvider } from '../../types'

export type AIStatus = 'waiting_input' | 'responding' | 'completed'

export interface AIStatusChangePayload {
  providerId: string
  status: AIStatus
  details?: unknown
}

interface LoginStatusChangedDetail {
  providerId: string
  isLoggedIn: boolean
}

const START_DELAY_MS = 1000
const RETRY_DELAY_MS = 2000

/**
 * AI 回答状态监控：统一管理事件订阅、启动重试与卸载清理
 */
export class StatusMonitorService {
  readonly aiStatusMap: Ref<Record<string, AIStatus>> = ref({})

  private readonly getProviders: () => AIProvider[]

  private readonly activeProviders = new Set<string>()

  private readonly startTimers = new Map<string, ReturnType<typeof setTimeout>>()

  private readonly retryTimers = new Map<string, ReturnType<typeof setTimeout>>()

  private unsubscribeAIStatusChange: (() => void) | null = null

  private loginStatusListener: ((event: Event) => void) | null = null

  private disposed = false

  constructor(getProviders: () => AIProvider[]) {
    this.getProviders = getProviders
  }

  getProviderAIStatus(providerId: string): AIStatus | undefined {
    return this.aiStatusMap.value[providerId]
  }

  updateAIStatus(providerId: string, status: AIStatus): void {
    this.aiStatusMap.value = {
      ...this.aiStatusMap.value,
      [providerId]: status
    }
  }

  private handleAIStatusChange = (data: AIStatusChangePayload): void => {
    this.updateAIStatus(data.providerId, data.status)
  }

  private handleLoginStatusChanged = (event: Event): void => {
    const { providerId, isLoggedIn } = (event as CustomEvent<LoginStatusChangedDetail>).detail

    if (isLoggedIn) {
      this.startMonitoringForProvider(providerId)
    } else {
      this.stopMonitoringForProvider(providerId)
    }
  }

  attachEvents(): void {
    if (this.disposed) return

    if (window.electronAPI && window.electronAPI.onAIStatusChange) {
      this.unsubscribeAIStatusChange = window.electronAPI.onAIStatusChange(this.handleAIStatusChange)
    }

    this.loginStatusListener = this.handleLoginStatusChanged as EventListener
    window.addEventListener('login-status-changed', this.loginStatusListener)
  }

  detachEvents(): void {
    if (this.unsubscribeAIStatusChange) {
      this.unsubscribeAIStatusChange()
      this.unsubscribeAIStatusChange = null
    }
    if (this.loginStatusListener) {
      window.removeEventListener('login-status-changed', this.loginStatusListener)
      this.loginStatusListener = null
    }
  }

  private clearProviderTimers(providerId: string): void {
    const startTimer = this.startTimers.get(providerId)
    if (startTimer) {
      clearTimeout(startTimer)
      this.startTimers.delete(providerId)
    }
    const retryTimer = this.retryTimers.get(providerId)
    if (retryTimer) {
      clearTimeout(retryTimer)
      this.retryTimers.delete(providerId)
    }
  }

  private shouldMonitor(providerId: string): boolean {
    return !this.disposed && this.activeProviders.has(providerId)
  }

  async startMonitoringForLoggedInProviders(): Promise<void> {
    const loggedInProviders = this.getProviders().filter((provider) => provider.isLoggedIn)

    if (loggedInProviders.length === 0) {
      return
    }

    for (const provider of loggedInProviders) {
      await this.startMonitoringForProvider(provider.id)
    }
  }

  private scheduleStart(providerId: string, delayMs: number): void {
    if (!this.shouldMonitor(providerId)) return
    const existingTimer = this.startTimers.get(providerId)
    if (existingTimer) {
      clearTimeout(existingTimer)
      this.startTimers.delete(providerId)
    }

    const timer = setTimeout(() => {
      this.startTimers.delete(providerId)
      this.performStart(providerId)
    }, delayMs)
    this.startTimers.set(providerId, timer)
  }

  private scheduleRetry(providerId: string): void {
    if (!this.shouldMonitor(providerId)) return
    const timer = setTimeout(() => {
      this.retryTimers.delete(providerId)
      if (!this.shouldMonitor(providerId)) return
      this.scheduleStart(providerId, 0)
    }, RETRY_DELAY_MS)
    this.retryTimers.set(providerId, timer)
  }

  private async performStart(providerId: string): Promise<void> {
    if (!this.shouldMonitor(providerId) || !window.electronAPI) return

    const provider = this.getProviders().find((item) => item.id === providerId)
    if (!provider) {
      this.activeProviders.delete(providerId)
      return
    }

    const webviewId = `webview-${providerId}`

    try {
      const result = await window.electronAPI.startAIStatusMonitoring({
        webviewId,
        providerId
      })

      if (!result.success) {
        logger.warn(`AI状态监控启动失败: ${provider.name}`, result.error)
        this.scheduleRetry(providerId)
      }
    } catch (error) {
      logger.error(`启动AI状态监控时发生错误: ${provider.name}`, error)
      this.scheduleRetry(providerId)
    }
  }

  async startMonitoringForProvider(providerId: string): Promise<void> {
    if (this.disposed) return
    if (!window.electronAPI) {
      logger.warn('electronAPI不可用，无法启动AI状态监控')
      return
    }
    if (providerId.includes('summary')) {
      logger.warn('总结模型不支持AI状态监控')
      return
    }

    const provider = this.getProviders().find((item) => item.id === providerId)
    if (!provider) {
      logger.warn(`提供商不存在: ${providerId}`)
      return
    }

    // 已启动或已排队时避免重复注册
    if (this.activeProviders.has(providerId)) return

    this.activeProviders.add(providerId)

    // 延迟启动，确保 webview 和登录检测脚本已完全加载
    this.scheduleStart(providerId, START_DELAY_MS)
  }

  async stopMonitoringForProvider(providerId: string): Promise<void> {
    this.activeProviders.delete(providerId)
    this.clearProviderTimers(providerId)

    if (!window.electronAPI) {
      logger.warn('electronAPI不可用，无法停止AI状态监控')
      return
    }
    if (providerId.includes('summary')) return

    const provider = this.getProviders().find((item) => item.id === providerId)
    if (!provider) {
      logger.warn(`提供商不存在: ${providerId}`)
      return
    }

    try {
      const result = await window.electronAPI.stopAIStatusMonitoring({ providerId })

      if (!result.success) {
        logger.warn(`AI状态监控停止失败: ${provider.name}`, result.error)
      }
    } catch (error) {
      logger.error(`停止AI状态监控失败: ${providerId}`, error)
    }
  }

  async stopAllMonitoring(): Promise<void> {
    const providerIds = new Set<string>([
      ...this.activeProviders,
      ...this.getProviders().filter((provider) => provider.isLoggedIn).map((provider) => provider.id)
    ])

    for (const providerId of Array.from(this.activeProviders)) {
      this.clearProviderTimers(providerId)
    }
    this.activeProviders.clear()

    if (!window.electronAPI) return

    for (const providerId of providerIds) {
      try {
        await window.electronAPI.stopAIStatusMonitoring({ providerId })
      } catch (error) {
        logger.error(`停止AI状态监控失败: ${providerId}`, error)
      }
    }
  }

  async dispose(): Promise<void> {
    this.disposed = true
    this.detachEvents()
    await this.stopAllMonitoring()
  }
}
