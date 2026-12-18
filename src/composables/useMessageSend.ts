import { logger } from '../utils/logger'
import type { Ref } from 'vue'
import { ElMessage } from 'element-plus'
import { useChatStore } from '../stores'
import { useReviewStore } from '../stores/review'
import { messageDispatcher } from '../services/MessageDispatcher'
import type {
  MessageStatusChangedEvent
} from '../services/MessageDispatcher'
import { reviewService } from '../services/ReviewService'
import type { AIProvider } from '@/types'
import type { AttachedFile } from './useAttachment'

interface UseMessageSendOptions {
  currentMessage: Ref<string>
  attachedFiles: Ref<AttachedFile[]>
  loggedInCount: Ref<number> | { value: number }
  appendFileContentToMessage: () => void
  sendBinaryFilesToWebViews: () => Promise<void>
}

/**
 * 消息发送流程、结果提示与分发器事件
 */
export const useMessageSend = (options: UseMessageSendOptions) => {
  const chatStore = useChatStore()

  const triggerAutoReviewIfNeeded = (messageContent: string, providers: AIProvider[]): void => {
    try {
      const reviewStore = useReviewStore()

      if (!reviewStore.config.autoReview || !reviewStore.config.reviewerProviderId) return

      reviewService.autoReview(
        messageContent,
        providers,
        reviewStore.config.reviewerProviderId
      )
    } catch (error) {
      logger.warn('自动评审触发失败:', error)
    }
  }

  const handleSend = async(): Promise<void> => {
    if (options.loggedInCount.value === 0) {
      ElMessage.warning('请先登录至少一个AI网站')
      return
    }

    if (!options.currentMessage.value.trim()) {
      ElMessage.warning('请输入消息内容')
      return
    }

    try {
      const { loggedInProviders } = chatStore

      if (options.attachedFiles.value.length > 0) {
        options.appendFileContentToMessage()
        options.sendBinaryFilesToWebViews()
      }

      const messageContent = options.currentMessage.value

      chatStore.clearCurrentMessage()
      options.attachedFiles.value = []

      const results = await messageDispatcher.sendMessage(messageContent, loggedInProviders)

      const successCount = results.filter((result) => result.success).length
      const errorCount = results.length - successCount

      results.forEach((result) => {
        const message = {
          id: result.messageId,
          content: messageContent,
          timestamp: result.timestamp,
          sender: 'user' as const,
          providerId: result.providerId,
          status: result.success ? ('sent' as const) : ('error' as const),
          errorMessage: result.error
        }
        chatStore.addMessage(result.providerId, message)
      })

      if (successCount > 0 && errorCount === 0) {
        ElMessage.success(`消息已成功发送到 ${successCount} 个AI`)
      } else if (successCount > 0 && errorCount > 0) {
        ElMessage.warning(`消息已发送到 ${successCount} 个AI，${errorCount} 个发送失败`)
      } else {
        ElMessage.error('所有消息发送失败')
      }

      if (successCount === 0 && errorCount > 0 && !options.currentMessage.value) {
        options.currentMessage.value = messageContent
      }

      if (successCount >= 2) {
        triggerAutoReviewIfNeeded(messageContent, loggedInProviders)
      }
    } catch (error) {
      logger.error('Failed to send messages:', error)
      ElMessage.error('发送消息失败')
    }
  }

  const handleRefresh = async(): Promise<void> => {
    try {
      messageDispatcher.resetAllStatus()
      if (window.electronAPI) {
        await window.electronAPI.refreshAllWebViews()
        ElMessage.success('连接状态已刷新')
      }
    } catch (error) {
      logger.error('Failed to refresh connections:', error)
      ElMessage.error('刷新连接失败')
    }
  }

  const handleStatusChanged = (data: MessageStatusChangedEvent): void => {
    chatStore.setSendingStatus(data.providerId, data.status)
  }

  const bindDispatcherEvents = (): void => {
    messageDispatcher.on('status-changed', handleStatusChanged)
  }

  const unbindDispatcherEvents = (): void => {
    messageDispatcher.off('status-changed', handleStatusChanged)
  }

  return {
    handleSend,
    handleRefresh,
    handleStatusChanged,
    bindDispatcherEvents,
    unbindDispatcherEvents
  }
}
