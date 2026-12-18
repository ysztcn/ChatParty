import type { ProviderCapabilities, ProviderDefinition } from './types'

export { isProviderId } from './types'
export type {
  ProviderCapabilities,
  ProviderDefinition,
  ProviderId,
  SessionProfile
} from './types'

export { getSendMessageScript } from './scripts/send'
export { getLastMessageScript } from './scripts/extract'
export { getNewChatScript } from './scripts/newChat'
export { getLoginCheckScript } from './scripts/loginCheck'
export { getStatusMonitorScript } from './scripts/statusMonitor'
export { getFileUploadScript } from './scripts/upload'

const SUMMARY_PROVIDER_PREFIX = 'summary-'

const DEFAULT_CAPABILITIES: ProviderCapabilities = {
  loginCheckViaSession: false,
  skipStatusMonitoring: false,
  sessionProfile: 'default'
}

const createCapabilities = (
  overrides: Partial<ProviderCapabilities> = {}
): ProviderCapabilities => ({
  ...DEFAULT_CAPABILITIES,
  ...overrides
})

/**
 * 所有内置 AI 提供商的元数据与站点能力
 * 新增模型时优先在这里登记，再补充 scripts 目录下的脚本生成器
 */
export const PROVIDERS: readonly ProviderDefinition[] = [
  {
    id: 'deepseek',
    name: 'DeepSeek',
    url: 'https://chat.deepseek.com',
    icon: './icons/deepseek.svg',
    webviewId: 'webview-deepseek',
    capabilities: createCapabilities()
  },
  {
    id: 'doubao',
    name: '豆包',
    url: 'https://www.doubao.com',
    icon: './icons/doubao.png',
    webviewId: 'webview-doubao',
    capabilities: createCapabilities()
  },
  {
    id: 'qwen',
    name: '通义千问',
    url: 'https://qianwen.com',
    icon: './icons/qwen.png',
    webviewId: 'webview-qwen',
    capabilities: createCapabilities()
  },
  {
    id: 'kimi',
    name: 'Kimi',
    url: 'https://www.kimi.com/',
    icon: './icons/kimi.png',
    webviewId: 'webview-kimi',
    capabilities: createCapabilities()
  },
  {
    id: 'grok',
    name: 'Grok',
    url: 'https://grok.com/',
    icon: './icons/grok.png',
    webviewId: 'webview-grok',
    capabilities: createCapabilities({ sessionProfile: 'grok' })
  },
  {
    id: 'glm',
    name: '智谱',
    url: 'https://chatglm.cn/',
    icon: './icons/glm.svg',
    webviewId: 'webview-glm',
    capabilities: createCapabilities()
  },
  {
    id: 'yuanbao',
    name: '元宝',
    url: 'https://yuanbao.tencent.com/chat',
    icon: './icons/yuanbao.svg',
    webviewId: 'webview-yuanbao',
    capabilities: createCapabilities()
  },
  {
    id: 'gemini',
    name: 'Gemini',
    url: 'https://gemini.google.com/',
    icon: './icons/gemini.svg',
    webviewId: 'webview-gemini',
    capabilities: createCapabilities({ sessionProfile: 'gemini' })
  },
  {
    id: 'chatgpt',
    name: 'ChatGPT',
    url: 'https://chatgpt.com/',
    icon: './icons/chatgpt.png',
    webviewId: 'webview-chatgpt',
    capabilities: createCapabilities({
      loginCheckViaSession: true,
      skipStatusMonitoring: true
    })
  },
  {
    id: 'mimo',
    name: 'Mimo',
    // 旧域名 aistudio.xiaomimimo.com 已重定向到 mimo.mi.com 落地页，落地页没有输入框；
    // 直接打开 /c 聊天页，避免首屏停在首页导致发送脚本找不到 textarea
    url: 'https://mimo.mi.com/studio/#/c',
    icon: './icons/mimo.ico',
    webviewId: 'webview-mimo',
    capabilities: createCapabilities()
  }
]

const providerMap = new Map<string, ProviderDefinition>(
  PROVIDERS.map((provider) => [provider.id, provider])
)

export const isSummaryProviderId = (providerId: string): boolean =>
  providerId.startsWith(SUMMARY_PROVIDER_PREFIX)

export const resolveOriginalProviderId = (providerId: string): string => (
  isSummaryProviderId(providerId)
    ? providerId.slice(SUMMARY_PROVIDER_PREFIX.length)
    : providerId
)

export const getProviderDefinition = (providerId: string): ProviderDefinition | undefined =>
  providerMap.get(resolveOriginalProviderId(providerId))

export const getProviderCapabilities = (providerId: string): ProviderCapabilities =>
  getProviderDefinition(providerId)?.capabilities ?? DEFAULT_CAPABILITIES
