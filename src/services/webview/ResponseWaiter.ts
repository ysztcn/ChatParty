import { logger } from '../../utils/logger'

export interface ResponseWaitResult {
  content: string
  success: boolean
  error?: string
}

export interface ResponseWaitOptions {
  providerName: string
  baseline: string
  sentPrompt: string
  extract: () => Promise<string>
  isAborted: () => boolean
  abortMessage?: string
  pollIntervalMs?: number
  stableMs?: number
  timeoutMs?: number
}

export const DEFAULT_POLL_INTERVAL_MS = 1500
export const DEFAULT_RESPONSE_STABLE_MS = 8000
export const DEFAULT_RESPONSE_TIMEOUT_MS = 180000

const delay = (ms: number): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, ms)
  })

/**
 * 等待模型生成区别于基线的新回答
 *
 * 1. 忽略发送前的旧回答和发送的 prompt 本身
 * 2. 新回答连续 stableMs 无变化时判定完成
 * 3. 超时后保留部分内容但标记失败，避免污染后续上下文
 */
export const waitForNewResponse = async(options: ResponseWaitOptions): Promise<ResponseWaitResult> => {
  const {
    providerName,
    baseline,
    sentPrompt,
    extract,
    isAborted,
    abortMessage = '等待回答已中止',
    pollIntervalMs = DEFAULT_POLL_INTERVAL_MS,
    stableMs = DEFAULT_RESPONSE_STABLE_MS,
    timeoutMs = DEFAULT_RESPONSE_TIMEOUT_MS
  } = options

  const startTime = Date.now()
  const normalizedPrompt = sentPrompt.trim()
  let lastContent = ''
  let lastChangeTime = 0
  let hasNewContent = false

  while (Date.now() - startTime < timeoutMs) {
    if (isAborted()) {
      return { content: '', success: false, error: abortMessage }
    }

    const content = await extract()
    if (content && content !== baseline && content !== normalizedPrompt) {
      if (content !== lastContent) {
        lastContent = content
        lastChangeTime = Date.now()
        hasNewContent = true
      } else if (hasNewContent && Date.now() - lastChangeTime >= stableMs) {
        return { content: lastContent, success: true }
      }
    }

    await delay(pollIntervalMs)
  }

  if (isAborted()) {
    return { content: '', success: false, error: abortMessage }
  }

  if (hasNewContent) {
    logger.warn(`[Discussion] ${providerName} 等待回答超时，返回部分内容 (${lastContent.length} 字)`)
    return { content: lastContent, success: false, error: '等待回答超时，回答可能不完整' }
  }

  logger.warn(`[Discussion] ${providerName} 等待新回答超时`)
  return { content: '[等待回答超时]', success: false, error: '等待模型回答超时' }
}
