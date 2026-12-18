export const PROVIDER_IDS = [
  'deepseek',
  'doubao',
  'qwen',
  'kimi',
  'grok',
  'glm',
  'yuanbao',
  'gemini',
  'chatgpt',
  'mimo'
] as const

export type ProviderId = typeof PROVIDER_IDS[number]

export const isProviderId = (value: string): value is ProviderId =>
  (PROVIDER_IDS as readonly string[]).includes(value)

export type SessionProfile = 'default' | 'gemini' | 'grok'

export interface ProviderCapabilities {
  /** 登录检查改用主进程分区 Cookie 判断 */
  loginCheckViaSession: boolean
  /** 跳过 AI 状态监控脚本 */
  skipStatusMonitoring: boolean
  /** 会话 UA / 请求头伪装配置 */
  sessionProfile: SessionProfile
}

export interface ProviderDefinition {
  id: ProviderId
  name: string
  url: string
  icon: string
  webviewId: string
  capabilities: ProviderCapabilities
}
