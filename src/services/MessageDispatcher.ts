/**
 * 消息分发器服务
 * 负责统一输入消息的分发和状态管理
 */

import { logger } from '../utils/logger'
import type { AIProvider, Message } from '../types'
import { getNewChatScript } from '../providers/scripts/newChat'
import { useAgentStore } from '../stores/agent'
import { webViewClient } from './webview/WebViewClient'

/**
 * 消息发送状态
 */
export type MessageSendStatus = 'idle' | 'sending' | 'sent' | 'error'

/**
 * 消息发送结果
 */
export interface MessageSendResult {
  providerId: string
  success: boolean
  messageId: string
  error?: string
  timestamp: Date
}

/**
 * 消息分发配置
 */
export interface MessageDispatcherConfig {
  timeout: number
  retryAttempts: number
  retryDelay: number
  enableLogging: boolean
}

export interface MessageStatusChangedEvent {
  providerId: string
  status: MessageSendStatus
  messageId: string
  error?: unknown
}

export interface MessageQueuedEvent {
  messageId: string
  providers: string[]
}

export interface MessageSentEvent {
  messageId: string
  results: MessageSendResult[]
}

export interface MessageCancelledEvent {
  messageId: string
}

export interface MessageDispatcherEventMap {
  'message-queued': MessageQueuedEvent
  'message-sent': MessageSentEvent
  'message-cancelled': MessageCancelledEvent
  'status-changed': MessageStatusChangedEvent
}

type EventListener<T> = (payload: T) => void
type UntypedListener = (payload: unknown) => void

/**
 * 浏览器兼容的事件发射器
 */
class BrowserEventEmitter<Events extends object> {
  private listeners: Map<keyof Events, UntypedListener[]> = new Map()

  on<K extends keyof Events>(event: K, listener: EventListener<Events[K]>): void {
    let eventListeners = this.listeners.get(event)
    if (!eventListeners) {
      eventListeners = []
      this.listeners.set(event, eventListeners)
    }
    eventListeners.push(listener as UntypedListener)
  }

  off<K extends keyof Events>(event: K, listener: EventListener<Events[K]>): void {
    const eventListeners = this.listeners.get(event)
    if (eventListeners) {
      const index = eventListeners.indexOf(listener as UntypedListener)
      if (index > -1) {
        eventListeners.splice(index, 1)
      }
    }
  }

  emit<K extends keyof Events>(event: K, payload: Events[K]): void {
    const eventListeners = this.listeners.get(event)
    if (eventListeners) {
      eventListeners.slice().forEach((listener) => {
        try {
          listener(payload)
        } catch (error) {
          logger.error(`Error in event listener for ${String(event)}:`, error)
        }
      })
    }
  }

  removeAllListeners(): void {
    this.listeners.clear()
  }
}

/**
 * 消息分发器类
 */
export class MessageDispatcher extends BrowserEventEmitter<MessageDispatcherEventMap> {
  private config: MessageDispatcherConfig

  private sendingStatus: Map<string, MessageSendStatus> = new Map()

  private messageQueue: Map<string, Message> = new Map()

  private retryCount: Map<string, number> = new Map()

  constructor(config: Partial<MessageDispatcherConfig> = {}) {
    super()
    this.config = {
      timeout: 30000,
      retryAttempts: 3,
      retryDelay: 1000,
      enableLogging: true,
      ...config
    }
  }

  /**
   * 发送新建对话脚本到多个提供商
   */
  async sendNewChatScript(targetProviders: string[], messageId?: string): Promise<MessageSendResult[]> {
    const finalMessageId = messageId || this.generateMessageId()
    const results: MessageSendResult[] = []

    const providers = targetProviders

    // 检查是否有可用的提供商
    if (providers.length === 0) {
      this.log('No active providers available for new chat script')
      return results
    }

    // 将消息加入队列
    this.messageQueue.set(finalMessageId, {
      id: finalMessageId,
      content: '',
      timestamp: new Date(),
      sender: 'user',
      providerId: '',
      status: 'sending'
    })

    this.log('Starting new chat script dispatch', { messageId: finalMessageId, providers })
    this.emit('message-queued', { messageId: finalMessageId, providers })

    try {
      // 并发发送脚本到所有提供商
      const sendPromises = providers.map(async(providerId) => {
        try {
          // 创建临时的provider对象
          const provider: AIProvider = {
            id: providerId,
            webviewId: providerId, // 使用providerId作为webviewId
            name: providerId,
            url: '',
            icon: '',
            isLoggedIn: true,
            isEnabled: true,
            loadingState: 'loaded'
          }

          // 获取新建对话脚本
          const script = getNewChatScript(providerId)

          // 发送脚本
          const result = await this.sendScriptToProvider(provider, script)
          results.push(result)

          return result
        } catch (error) {
          const errorResult: MessageSendResult = {
            providerId,
            success: false,
            messageId: finalMessageId,
            error: error instanceof Error ? error.message : 'Unknown error',
            timestamp: new Date()
          }
          results.push(errorResult)
          return errorResult
        }
      })

      await Promise.all(sendPromises)

      // 清理队列
      this.messageQueue.delete(finalMessageId)

      this.log('New chat script dispatch completed', { messageId: finalMessageId, results })
      this.emit('message-sent', { messageId: finalMessageId, results })

      return results
    } catch (error) {
      this.log('New chat script dispatch failed', { messageId: finalMessageId, error })
      this.messageQueue.delete(finalMessageId)
      throw error
    }
  }

  /**
   * 发送消息到指定提供商
   */
  async sendMessage(content: string, providers: AIProvider[], messageId?: string): Promise<MessageSendResult[]> {
    const finalMessageId = messageId || this.generateMessageId()
    const results: MessageSendResult[] = []

    this.log(`Starting message dispatch for ${providers.length} providers`, { messageId: finalMessageId, content })

    // 创建消息对象
    const message: Message = {
      id: finalMessageId,
      content,
      timestamp: new Date(),
      sender: 'user',
      providerId: '',
      status: 'sending'
    }

    // 将消息添加到队列
    this.messageQueue.set(finalMessageId, message)

    // 并发发送到所有提供商
    const sendPromises = providers.map((provider) => this.sendToProvider(provider, message))

    try {
      const settledResults = await Promise.allSettled(sendPromises)

      settledResults.forEach((result, index) => {
        const provider = providers[index]
        if (result.status === 'fulfilled') {
          results.push(result.value)
        } else {
          results.push({
            providerId: provider.id,
            success: false,
            messageId: finalMessageId,
            error: result.reason instanceof Error ? result.reason.message : 'Unknown error',
            timestamp: new Date()
          })
        }
      })

      // 清理队列
      this.messageQueue.delete(finalMessageId)

      this.log('Message dispatch completed', { messageId: finalMessageId, results })
      this.emit('message-sent', { messageId: finalMessageId, results })

      return results
    } catch (error) {
      this.log('Message dispatch failed', { messageId: finalMessageId, error })
      this.messageQueue.delete(finalMessageId)
      throw error
    }
  }

  /**
   * 发送脚本到单个提供商
   */
  private async sendScriptToProvider(provider: AIProvider, script: string): Promise<MessageSendResult> {
    const providerId = provider.id
    const messageId = this.generateMessageId()

    this.log(`Sending script to provider ${providerId}`, { messageId, webviewId: provider.webviewId })

    return this.deliverToProvider(provider, messageId, 'script', async() => {
      await webViewClient.executeScript(provider.webviewId, script, {
        timeoutMs: this.config.timeout,
        timeoutMessage: '发送脚本执行超时'
      })
    })
  }

  /**
   * 发送消息到单个提供商
   */
  private async sendToProvider(provider: AIProvider, message: Message): Promise<MessageSendResult> {
    const providerId = provider.id
    const messageId = message.id
    const transformedContent = this.transformMessage(message.content, providerId)

    this.log(`Sending message to provider ${providerId}`, { messageId, webviewId: provider.webviewId })

    return this.deliverToProvider(provider, messageId, 'message', async() => {
      const sendResult = await webViewClient.sendMessage(
        provider.webviewId,
        transformedContent,
        this.config.timeout
      )
      if (!sendResult) {
        throw new Error('发送脚本执行失败：未找到输入框或发送按钮')
      }
    })
  }

  /**
   * 统一处理发送状态、错误事件与重试
   */
  private async deliverToProvider(
    provider: AIProvider,
    messageId: string,
    action: 'message' | 'script',
    deliver: () => Promise<void>
  ): Promise<MessageSendResult> {
    const providerId = provider.id

    try {
      this.setSendingStatus(providerId, 'sending')
      this.emit('status-changed', { providerId, status: 'sending', messageId })

      await deliver()

      this.setSendingStatus(providerId, 'sent')
      this.emit('status-changed', { providerId, status: 'sent', messageId })

      const result: MessageSendResult = {
        providerId,
        success: true,
        messageId,
        timestamp: new Date()
      }

      this.log(`${action === 'script' ? 'Script' : 'Message'} sent successfully to provider ${providerId}`, result)
      return result
    } catch (error) {
      this.log(`Failed to send ${action} to provider ${providerId}`, { messageId, error })

      this.setSendingStatus(providerId, 'error')
      this.emit('status-changed', {
        providerId,
        status: 'error',
        messageId,
        error
      })

      const currentRetryCount = this.retryCount.get(`${messageId}-${providerId}`) || 0
      if (currentRetryCount < this.config.retryAttempts) {
        this.retryCount.set(`${messageId}-${providerId}`, currentRetryCount + 1)
        this.log(`Retrying ${action} send to provider ${providerId} (attempt ${currentRetryCount + 1})`)
        await this.delay(this.config.retryDelay * (currentRetryCount + 1))
        return this.deliverToProvider(provider, messageId, action, deliver)
      }

      return {
        providerId,
        success: false,
        messageId,
        error: error instanceof Error ? error.message : 'Unknown error',
        timestamp: new Date()
      }
    }
  }

  /**
   * 获取提供商的发送状态
   */
  getSendingStatus(providerId: string): MessageSendStatus {
    return this.sendingStatus.get(providerId) || 'idle'
  }

  /**
   * 设置提供商的发送状态
   */
  private setSendingStatus(providerId: string, status: MessageSendStatus): void {
    this.sendingStatus.set(providerId, status)
  }

  /**
   * 获取所有提供商的发送状态
   */
  getAllSendingStatus(): Record<string, MessageSendStatus> {
    const status: Record<string, MessageSendStatus> = {}
    this.sendingStatus.forEach((value, key) => {
      status[key] = value
    })
    return status
  }

  /**
   * 重置提供商状态
   */
  resetProviderStatus(providerId: string): void {
    this.sendingStatus.set(providerId, 'idle')
    // 清理重试计数
    const keysToDelete = Array.from(this.retryCount.keys()).filter((key) => key.endsWith(`-${providerId}`))
    keysToDelete.forEach((key) => this.retryCount.delete(key))
  }

  /**
   * 重置所有状态
   */
  resetAllStatus(): void {
    this.sendingStatus.clear()
    this.retryCount.clear()
    this.messageQueue.clear()
  }

  /**
   * 检查是否有正在发送的消息
   */
  hasSendingMessages(): boolean {
    return Array.from(this.sendingStatus.values()).some((status) => status === 'sending')
  }

  /**
   * 获取队列中的消息数量
   */
  getQueueSize(): number {
    return this.messageQueue.size
  }

  /**
   * 取消消息发送
   */
  cancelMessage(messageId: string): void {
    this.messageQueue.delete(messageId)
    this.emit('message-cancelled', { messageId })
    this.log('Message cancelled', { messageId })
  }

  /**
   * 延迟函数
   */
  private delay(ms: number): Promise<void> {
    return new Promise((resolve) => {
      setTimeout(resolve, ms)
    })
  }

  /**
   * 生成消息ID
   */
  private generateMessageId(): string {
    return `msg_${Date.now()}_${Math.random().toString(36).slice(2, 11)}`
  }

  /**
   * 应用Agent/Skill消息转换
   */
  private transformMessage(content: string, providerId: string): string {
    try {
      const agentStore = useAgentStore()
      if (agentStore.hasActiveTransform) {
        const transformed = agentStore.transformMessage(content, providerId)
        this.log(`Message transformed for ${providerId}`, {
          original: content.substring(0, 50),
          transformed: transformed.substring(0, 80)
        })
        return transformed
      }
    } catch {
      // Store可能未初始化，跳过转换
      this.log('Agent store not available, skipping transform')
    }
    return content
  }

  /**
   * 日志记录
   */
  private log(message: string, data?: unknown): void {
    if (this.config.enableLogging) {
      logger.debug(`[MessageDispatcher] ${message}`, data ?? '')
    }
  }

  /**
   * 销毁分发器
   */
  destroy(): void {
    this.resetAllStatus()
    this.removeAllListeners()
    this.log('MessageDispatcher destroyed')
  }
}

/**
 * 全局消息分发器实例
 */
export const messageDispatcher = new MessageDispatcher()
