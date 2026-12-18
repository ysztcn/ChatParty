import { logger } from '../utils/logger'
import type { AIProvider } from '../types'
import { webViewClient } from './webview/WebViewClient'

export interface ComparisonResponse {
  providerId: string
  providerName: string
  icon: string
  content: string
  success: boolean
}

interface CollectCallbacks {
  onProviderStart?: (provider: AIProvider) => void
  onResponse?: (response: ComparisonResponse, progress: number) => void
}

const EXTRACTION_TIMEOUT_MS = 10000

/**
 * 依次收集各已登录模型最后一条回答
 */
export const collectComparisonResponses = async(
  providers: AIProvider[],
  callbacks: CollectCallbacks = {}
): Promise<ComparisonResponse[]> => {
  const responses: ComparisonResponse[] = []
  let collected = 0

  for (const provider of providers) {
    callbacks.onProviderStart?.(provider)
    let response: ComparisonResponse

    try {
      if (!webViewClient.supportsLastMessage(provider.id)) {
        response = {
          providerId: provider.id,
          providerName: provider.name,
          icon: provider.icon,
          content: '[该平台暂不支持内容提取]',
          success: false
        }
      } else {
        const content = await webViewClient.getLastMessage(provider, EXTRACTION_TIMEOUT_MS)
        response = {
          providerId: provider.id,
          providerName: provider.name,
          icon: provider.icon,
          content: content || '[未获取到内容]',
          success: Boolean(content)
        }
      }
    } catch (error) {
      logger.warn(`收集 ${provider.name} 回答失败:`, error)
      response = {
        providerId: provider.id,
        providerName: provider.name,
        icon: provider.icon,
        content: '[提取失败]',
        success: false
      }
    }

    responses.push(response)
    collected++
    callbacks.onResponse?.(response, Math.round((collected / providers.length) * 100))
  }

  return responses
}
