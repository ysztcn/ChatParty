import type { AIProvider } from '../../types'
import { getLastMessageScript } from '../../providers/scripts/extract'
import { getNewChatScript } from '../../providers/scripts/newChat'

export const DEFAULT_SCRIPT_TIMEOUT_MS = 10000
export const DEFAULT_SEND_TIMEOUT_MS = 30000
export const NEW_CHAT_SCRIPT_TIMEOUT_MS = 15000
const PAGE_READY_CHECK_TIMEOUT_MS = 3000
const READY_STATES = new Set(['complete', 'interactive'])

interface ScriptExecutionOptions {
  timeoutMs?: number
  timeoutMessage?: string
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null

/**
 * 去掉 IPC 返回的外层 { result } 包装
 */
export const unwrapScriptResult = (result: unknown): unknown => {
  if (isRecord(result) && 'result' in result) {
    return result.result
  }
  return result
}

/**
 * 解析回答提取脚本的返回值
 */
export const parseResponseContent = (result: unknown): string => {
  const unwrapped = unwrapScriptResult(result)
  if (typeof unwrapped === 'string') {
    return unwrapped.trim()
  }
  if (isRecord(unwrapped)) {
    const candidate = unwrapped.content ?? unwrapped.data
    if (typeof candidate === 'string') {
      return candidate.trim()
    }
  }
  return ''
}

const withTimeout = async<T>(promise: Promise<T>, timeoutMs: number, errorMessage: string): Promise<T> => {
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => reject(new Error(errorMessage)), timeoutMs)
      })
    ])
  } finally {
    if (timer) {
      clearTimeout(timer)
    }
  }
}

const delay = (ms: number): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, ms)
  })

/**
 * 渲染进程访问 WebView 脚本能力的唯一入口
 */
export class WebViewClient {
  private getApi(): Window['electronAPI'] {
    if (typeof window === 'undefined' || !window.electronAPI) {
      throw new Error('Electron API 不可用')
    }
    return window.electronAPI
  }

  supportsLastMessage(providerId: string): boolean {
    return getLastMessageScript(providerId).trim().length > 0
  }

  async executeScript(
    webviewId: string,
    script: string,
    options: ScriptExecutionOptions = {}
  ): Promise<unknown> {
    const api = this.getApi()
    const response = await withTimeout(
      api.executeScriptInWebView(webviewId, script),
      options.timeoutMs ?? DEFAULT_SCRIPT_TIMEOUT_MS,
      options.timeoutMessage ?? '脚本执行超时'
    )
    if (isRecord(response) && typeof response.error === 'string' && response.error.length > 0) {
      throw new Error(response.error)
    }
    return response
  }

  async sendMessage(
    webviewId: string,
    message: string,
    timeoutMs: number = DEFAULT_SEND_TIMEOUT_MS
  ): Promise<boolean> {
    const api = this.getApi()
    const sent = await withTimeout(
      api.sendMessageToWebView(webviewId, message),
      timeoutMs,
      '发送消息超时'
    )
    return sent === true
  }

  async getLastMessage(provider: AIProvider, timeoutMs: number = DEFAULT_SCRIPT_TIMEOUT_MS): Promise<string> {
    const script = getLastMessageScript(provider.id)
    if (!script.trim()) {
      throw new Error(`暂不支持获取 ${provider.name} 的回答`)
    }
    const response = await this.executeScript(provider.webviewId, script, {
      timeoutMs,
      timeoutMessage: '获取回答超时'
    })
    return parseResponseContent(response)
  }

  async openNewChat(provider: AIProvider, timeoutMs: number = NEW_CHAT_SCRIPT_TIMEOUT_MS): Promise<boolean> {
    const script = getNewChatScript(provider.id)
    if (!script.trim()) {
      return false
    }
    const response = await this.executeScript(provider.webviewId, script, {
      timeoutMs,
      timeoutMessage: '新建对话脚本执行超时'
    })
    return unwrapScriptResult(response) === true
  }

  async isPageReady(webviewId: string): Promise<boolean> {
    try {
      const response = await this.executeScript(webviewId, '(() => document.readyState)()', {
        timeoutMs: PAGE_READY_CHECK_TIMEOUT_MS,
        timeoutMessage: '检查页面状态超时'
      })
      const state = unwrapScriptResult(response)
      return typeof state === 'string' && READY_STATES.has(state)
    } catch {
      return false
    }
  }

  async waitForPageReady(
    webviewId: string,
    timeoutMs?: number,
    intervalMs?: number,
    isAborted?: () => boolean
  ): Promise<boolean> {
    const effectiveTimeoutMs = timeoutMs ?? DEFAULT_SCRIPT_TIMEOUT_MS
    const effectiveIntervalMs = intervalMs ?? 1000
    const startTime = Date.now()
    while (Date.now() - startTime < effectiveTimeoutMs) {
      if (isAborted?.()) return false
      if (await this.isPageReady(webviewId)) return true
      await delay(effectiveIntervalMs)
    }
    return false
  }
}

export const webViewClient = new WebViewClient()
