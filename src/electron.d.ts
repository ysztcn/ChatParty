/**
 * Electron API 类型定义
 */

interface ElectronAPI {
  // 应用控制
  getAppVersion(): Promise<string>
  getSystemInfo(): Promise<any>
  minimizeWindow(): Promise<void>
  closeWindow(): Promise<void>
  maximizeWindow(): Promise<void>
  unmaximizeWindow(): Promise<void>
  isMaximized(): Promise<boolean>
  toggleFullScreen(): Promise<void>

  // WebView管理
  sendMessageToWebView(webviewId: string, message: string): Promise<boolean>
  executeScriptInWebView(webviewId: string, script: string): Promise<any>
  refreshWebView(webviewId: string): Promise<void>
  refreshAllWebViews(): Promise<void>
  loadWebView(data: { webviewId: string; url: string }): Promise<void>
  openDevTools(webviewId: string): Promise<void>
  setProxy(data: { webviewId: string; proxyRules: string; enabled: boolean }): Promise<void>
  getPreloadPath(preloadName: string): Promise<string>

  // 会话管理
  clearSession(data: { providerId: string }): Promise<{ success: boolean }>
  checkSession(data: { providerId: string }): Promise<{ hasCookies: boolean; cookieCount: number }>

  // 存储操作
  getStorage(data: { namespace?: string; key?: string }): Promise<{
    value?: any; success: boolean; error?: string; version?: number
  }>
  setStorage(data: { namespace?: string; key?: string; value?: any }): Promise<{
    success: boolean; error?: string; version?: number
  }>
  deleteStorage(data: { namespace?: string; key?: string }): Promise<{
    success: boolean; error?: string; version?: number
  }>
  clearStorage(data: { namespace?: string }): Promise<{ success: boolean; error?: string }>

  // 其他功能
  openExternal(url: string): Promise<void>

  // 文件操作
  openFileDialog(data?: any): Promise<{ canceled: boolean; filePaths: string[] }>
  readFile(data: { filePath: string }): Promise<{
    success: boolean; name: string; size: number; mimeType: string; base64: string; error?: string
  }>
  uploadFileToWebView(data: {
    webviewId: string; providerId: string; file: { name: string; mimeType: string; base64: string }
  }): Promise<{ success: boolean; providerId: string; error?: string }>

  // AI状态监控
  startAIStatusMonitoring(data: {
    webviewId: string
    providerId: string
  }): Promise<{ success: boolean; error?: string }>
  stopAIStatusMonitoring(data: { providerId: string }): Promise<{ success: boolean; error?: string }>
  onAIStatusChange(callback: (data: any) => void): () => void

  // 显示布局
  getDisplayLayout(): Promise<{
    fullScreenState: 0 | 1 | 2
    screenCount: number
    primaryIndex: number
    screens: Array<{ x: number; y: number; width: number; height: number }>
  }>
  onDisplayLayoutChanged(callback: (data: any) => void): () => void

  removeAllListeners(channel: string): void
}

interface Window {
  electronAPI: ElectronAPI
}
