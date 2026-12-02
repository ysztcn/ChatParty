/**
 * 全局类型定义
 */

/**
 * 登录状态
 * unverified 表示分区里有登录数据，但页面尚未验证
 */
export type LoginStatus = 'logged-in' | 'logged-out' | 'unverified'

/**
 * 消息接口
 */
export interface Message {
  id: string
  content: string
  timestamp: Date
  sender: 'user' | 'ai'
  providerId: string
  status: 'sending' | 'sent' | 'received' | 'error'
  errorMessage?: string
  retryCount?: number
}

/**
 * AI提供商接口
 */
export interface AIProvider {
  id: string
  name: string
  url: string
  icon: string
  isLoggedIn: boolean
  loginStatus?: LoginStatus
  webviewId: string
  isEnabled: boolean
  loadingState: 'idle' | 'loading' | 'loaded' | 'error'
  lastError?: string
  retryCount?: number
  lastActiveTime?: Date
}

/**
 * 卡片位置接口
 */
export interface CardPosition {
  id: string
  x: number
  y: number
}

/**
 * 卡片大小接口
 */
export interface CardSize {
  id: string
  width: number
  height: number
  minWidth: number
  minHeight: number
  maxWidth?: number
  maxHeight?: number
}

/**
 * 卡片配置接口
 */
export interface CardConfig {
  id: string
  providerId: string
  position: { x: number; y: number }
  size: { width: number; height: number }
  isVisible: boolean
  isHidden?: boolean // 新增：临时隐藏状态，用于最大化时隐藏其他卡片但不销毁WebView
  isMinimized: boolean
  isMaximized: boolean
  originalSize?: { width: number; height: number }
  originalPosition?: { x: number; y: number }
  zIndex: number
  title: string
}

/**
 * 网格布局接口
 */
export interface GridLayout {
  columns: number
  rows: number
  gap: number
  containerWidth: number
  containerHeight: number
}

/**
 * 主题配置接口
 */
export interface ThemeConfig {
  mode: 'light' | 'dark' | 'auto'
  primaryColor: string
  backgroundColor: string
  textColor: string
  borderColor: string
  shadowColor: string
}

/**
 * 布局配置接口
 */
export interface LayoutConfig {
  cardPositions: CardPosition[]
  cardSizes: CardSize[]
  gridLayout: GridLayout
  theme: ThemeConfig
  version: string
}

/**
 * 用户偏好设置接口
 */
export interface UserPreferences {
  theme: 'light' | 'dark' | 'auto'
  language: 'zh-CN'
  autoSave: boolean
  notifications: boolean
  shortcuts: Record<string, string>
  fontSize: number
  animationEnabled: boolean
  soundEnabled: boolean
}

// 导出其他类型模块
export * from './ipc'
export * from './summary'
export * from './agent'
export * from './review'
export * from './discussion'
