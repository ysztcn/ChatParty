/**
 * 多模型对话讨论服务
 *
 * 核心流程：
 * 1. 用户提出问题
 * 2. 第一个模型回答问题
 * 3. 提取第一个模型的回答
 * 4. 将回答拼接讨论提示词，发送给第二个模型
 * 5. 第二个模型基于第一个模型的回答进行讨论
 * 6. 依此类推，直到所有模型发言完毕或达到最大轮次
 */

import { logger } from '../utils/logger'
import type { AIProvider } from '../types'
import type { DiscussionUtterance, DiscussionMode } from '../types/discussion'
import { webViewClient } from './webview/WebViewClient'
import { waitForNewResponse } from './webview/ResponseWaiter'
import { generateDiscussionPrompt } from '../utils/DiscussionPrompts'
import { useDiscussionStore } from '../stores/discussion'
import { ElMessage } from 'element-plus'

interface SendResult {
  success: boolean
  error?: string
}

interface ResponseResult {
  content: string
  success: boolean
  error?: string
}

const SEND_TIMEOUT_MS = 30000
const EXTRACT_TIMEOUT_MS = 15000
const NEW_CHAT_SETTLE_TIMEOUT_MS = 6000

export class DiscussionService {
  private static instance: DiscussionService

  private abortFlag = false

  static getInstance(): DiscussionService {
    if (!DiscussionService.instance) {
      DiscussionService.instance = new DiscussionService()
    }
    return DiscussionService.instance
  }

  /**
   * 启动多模型讨论
   */
  async startDiscussion(
    originalQuery: string,
    participantProviders: AIProvider[],
    mode: DiscussionMode = 'sequential',
    maxRounds: number = 2
  ): Promise<boolean> {
    const discussionStore = useDiscussionStore()

    if (discussionStore.isRunning) {
      ElMessage.warning('已有讨论正在进行中')
      return false
    }

    if (participantProviders.length < 2) {
      ElMessage.warning('至少需要2个已登录的AI模型才能进行讨论')
      return false
    }

    this.abortFlag = false

    // 初始化讨论会话
    discussionStore.initSession(originalQuery, participantProviders.map((p) => p.id), {
      mode,
      maxRounds,
      participantIds: participantProviders.map((p) => p.id)
    })

    discussionStore.setSessionStatus('running')
    discussionStore.setProgress('讨论开始...')

    try {
      // 收集所有历史发言，用于拼接上下文
      const allUtterances: { providerName: string; content: string }[] = []
      // 每个参与者只在新讨论开始前新建一次对话
      const preparedProviders = new Set<string>()

      for (let round = 1; round <= maxRounds; round++) {
        if (this.abortFlag) {
          discussionStore.setSessionStatus('paused', '用户中止了讨论')
          return false
        }

        discussionStore.session!.currentRound = round
        discussionStore.setProgress(`第 ${round}/${maxRounds} 轮讨论`)

        // 在每一轮中，每个参与者依次发言
        for (let speakerIndex = 0; speakerIndex < participantProviders.length; speakerIndex++) {
          if (this.abortFlag) {
            discussionStore.setSessionStatus('paused', '用户中止了讨论')
            return false
          }

          const provider = participantProviders[speakerIndex]
          discussionStore.session!.currentSpeakerIndex = speakerIndex

          // 首次发言前尝试新建对话，避免沿用历史上下文和旧回答
          if (round === 1 && !preparedProviders.has(provider.id)) {
            preparedProviders.add(provider.id)
            discussionStore.setProgress(`第 ${round} 轮 - 正在为 ${provider.name} 新建对话...`)
            await this.prepareNewChat(provider)
            if (this.abortFlag) {
              discussionStore.setSessionStatus('paused', '用户中止了讨论')
              return false
            }
          }

          discussionStore.setProgress(`第 ${round} 轮 - 等待 ${provider.name} 发言...`)

          // 生成讨论提示词
          const prompt = generateDiscussionPrompt(originalQuery, allUtterances, mode)

          // 记录发送前的最后一条回答，用于区分旧回答和新回答
          const baseline = await this.extractResponse(provider)

          // 发送消息到当前模型
          const sendResult = await this.sendToProvider(provider, prompt)
          if (!sendResult.success) {
            const utterance: DiscussionUtterance = {
              providerId: provider.id,
              providerName: provider.name,
              content: '[发送失败]',
              order: allUtterances.length + 1,
              timestamp: new Date(),
              success: false,
              error: sendResult.error || '消息发送失败'
            }
            discussionStore.addUtterance(utterance)
            continue
          }

          // 等待模型回答完成并提取内容
          discussionStore.setProgress(`第 ${round} 轮 - ${provider.name} 正在思考...`)
          const response = await this.waitForResponse(provider, baseline, prompt)
          if (this.abortFlag) {
            discussionStore.setSessionStatus('paused', '用户中止了讨论')
            return false
          }

          if (!response.success) {
            const utterance: DiscussionUtterance = {
              providerId: provider.id,
              providerName: provider.name,
              content: response.content,
              order: allUtterances.length + 1,
              timestamp: new Date(),
              success: false,
              error: response.error || '回答获取失败'
            }
            discussionStore.addUtterance(utterance)
            continue
          }

          // 记录发言
          const utterance: DiscussionUtterance = {
            providerId: provider.id,
            providerName: provider.name,
            content: response.content,
            order: allUtterances.length + 1,
            timestamp: new Date(),
            success: true
          }
          discussionStore.addUtterance(utterance)
          allUtterances.push({
            providerName: provider.name,
            content: response.content
          })

          // 轮次间延迟
          if (discussionStore.config.autoContinue) {
            await this.delay(1000)
          }
        }

        // 轮次间延迟
        if (round < maxRounds) {
          discussionStore.setProgress(`第 ${round} 轮完成，准备下一轮...`)
          await this.delay(discussionStore.config.roundDelay)
        }
      }

      discussionStore.setSessionStatus('completed')
      discussionStore.setProgress('讨论已完成！')
      ElMessage.success('多模型讨论已完成！')
      return true
    } catch (error) {
      const msg = error instanceof Error ? error.message : '讨论过程发生错误'
      discussionStore.setSessionStatus('error', msg)
      ElMessage.error(msg)
      return false
    }
  }

  /**
   * 停止讨论
   */
  stopDiscussion() {
    this.abortFlag = true
    const discussionStore = useDiscussionStore()
    discussionStore.setSessionStatus('paused', '用户手动停止')
    ElMessage.info('讨论已停止')
  }

  /**
   * 尝试为指定模型新建对话，失败时继续使用当前会话
   */
  private async prepareNewChat(provider: AIProvider): Promise<void> {
    if (!window.electronAPI) return

    try {
      const beforeContent = await this.extractResponse(provider)
      const created = await webViewClient.openNewChat(provider, EXTRACT_TIMEOUT_MS)
      if (!created) {
        logger.warn(`[Discussion] ${provider.name} 新建对话脚本未生效，继续使用当前会话`)
        return
      }

      // 等待页面完成切换，避免消息发送到旧会话或页面刷新中被丢弃
      const settleStart = Date.now()
      while (!this.abortFlag && Date.now() - settleStart < NEW_CHAT_SETTLE_TIMEOUT_MS) {
        await this.delay(800)
        const pageReady = await webViewClient.isPageReady(provider.webviewId)
        if (!pageReady) continue
        const currentContent = await this.extractResponse(provider)
        if (!beforeContent) {
          if (Date.now() - settleStart >= 1600) {
            await this.delay(500)
            break
          }
          continue
        }
        if (currentContent !== beforeContent) {
          await this.delay(800)
          break
        }
      }
    } catch (error) {
      logger.warn(`[Discussion] 为 ${provider.name} 新建对话失败，继续使用当前会话:`, error)
    }
  }

  /**
   * 发送消息到指定模型
   */
  private async sendToProvider(provider: AIProvider, message: string): Promise<SendResult> {
    if (!window.electronAPI) {
      return { success: false, error: 'Electron API 不可用' }
    }

    try {
      const sent = await webViewClient.sendMessage(provider.webviewId, message, SEND_TIMEOUT_MS)
      if (!sent) {
        logger.warn(`[Discussion] 发送消息到 ${provider.name} 失败：未找到输入框或发送按钮`)
        return { success: false, error: '未找到输入框或发送按钮' }
      }
      return { success: true }
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error)
      logger.error(`[Discussion] 发送消息到 ${provider.name} 失败:`, errorMessage)
      return { success: false, error: errorMessage || '消息发送失败' }
    }
  }

  /**
   * 等待指定模型生成新回答并提取内容
   */
  private async waitForResponse(
    provider: AIProvider,
    baseline: string,
    sentPrompt: string
  ): Promise<ResponseResult> {
    return waitForNewResponse({
      providerName: provider.name,
      baseline,
      sentPrompt,
      extract: () => this.extractResponse(provider),
      isAborted: () => this.abortFlag,
      abortMessage: '讨论已中止'
    })
  }

  /**
   * 提取AI回答内容
   */
  private async extractResponse(provider: AIProvider): Promise<string> {
    try {
      if (!window.electronAPI) return ''

      if (!webViewClient.supportsLastMessage(provider.id)) {
        logger.warn(`[Discussion] ${provider.name} 没有内容提取脚本`)
        return ''
      }

      return await webViewClient.getLastMessage(provider, EXTRACT_TIMEOUT_MS)
    } catch (error) {
      const errMsg = error instanceof Error ? error.message : String(error)
      logger.error(`[Discussion] 提取 ${provider.name} 回答失败:`, errMsg)
      return ''
    }
  }

  private delay(ms: number): Promise<void> {
    return new Promise((resolve) => {
      setTimeout(resolve, ms)
    })
  }
}

export const discussionService = DiscussionService.getInstance()
