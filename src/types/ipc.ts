/**
 * IPC通信类型定义
 */

/**
 * IPC通道枚举
 */
export enum IPCChannel {
  // 应用控制
  APP_READY = 'app:ready',
  APP_QUIT = 'app:quit',
  APP_MINIMIZE = 'app:minimize',
  APP_MAXIMIZE = 'app:maximize',
  APP_RESTORE = 'app:restore',

  // 消息处理
  MESSAGE_SEND = 'message:send',
  MESSAGE_SEND_ALL = 'message:send-all',
  MESSAGE_RECEIVED = 'message:received',
  MESSAGE_ERROR = 'message:error',

  // WebView管理
  WEBVIEW_CREATE = 'webview:create',
  WEBVIEW_DESTROY = 'webview:destroy',
  WEBVIEW_RELOAD = 'webview:reload',
  WEBVIEW_NAVIGATE = 'webview:navigate',
  WEBVIEW_EXECUTE_SCRIPT = 'webview:execute-script',
  WEBVIEW_INSERT_CSS = 'webview:insert-css',
  WEBVIEW_SET_PROXY = 'webview:set-proxy',

  // 会话管理
  SESSION_CLEAR = 'session:clear',
  SESSION_CHECK = 'session:check',

  // 存储操作
  STORAGE_GET = 'storage:get',
  STORAGE_SET = 'storage:set',
  STORAGE_DELETE = 'storage:delete',
  STORAGE_CLEAR = 'storage:clear',

  // 插件管理
  PLUGIN_LOAD = 'plugin:load',
  PLUGIN_UNLOAD = 'plugin:unload',
  PLUGIN_ENABLE = 'plugin:enable',
  PLUGIN_DISABLE = 'plugin:disable',
  PLUGIN_GET_LIST = 'plugin:get-list',

  // 设置管理
  SETTINGS_GET = 'settings:get',
  SETTINGS_SET = 'settings:set',
  SETTINGS_RESET = 'settings:reset',

  // 错误处理
  ERROR_REPORT = 'error:report',
  ERROR_HANDLE = 'error:handle',

  // 性能监控
  PERFORMANCE_GET_METRICS = 'performance:get-metrics',
  PERFORMANCE_START_MONITORING = 'performance:start-monitoring',
  PERFORMANCE_STOP_MONITORING = 'performance:stop-monitoring',

  // AI状态监控
  AI_STATUS_START_MONITORING = 'ai-status:start-monitoring',
  AI_STATUS_STOP_MONITORING = 'ai-status:stop-monitoring',
  AI_STATUS_GET_CURRENT = 'ai-status:get-current',
  AI_STATUS_CHANGE = 'ai-status:change',

  // 文件操作
  FILE_OPEN_DIALOG = 'file:open-dialog',
  FILE_READ = 'file:read',
  FILE_UPLOAD_TO_WEBVIEW = 'file:upload-to-webview',

  // 显示布局
  DISPLAY_GET_LAYOUT = 'display:get-layout',
  DISPLAY_LAYOUT_CHANGE = 'display:layout-change'
}

/**
 * 消息发送请求
 */
export interface MessageSendRequest {
  content: string
  targetProviders?: string[]
  messageId?: string
}

/**
 * 消息发送响应
 */
export interface MessageSendResponse {
  messageId: string
  results: Array<{
    providerId: string
    success: boolean
    error?: string
  }>
}

/**
 * WebView创建请求
 */
export interface WebViewCreateRequest {
  providerId: string
  url: string
  preload?: string
  nodeIntegration?: boolean
  contextIsolation?: boolean
  webSecurity?: boolean
}

/**
 * WebView创建响应
 */
export interface WebViewCreateResponse {
  webviewId: string
  providerId: string
  success: boolean
  error?: string
}

/**
 * WebView脚本执行请求
 */
export interface WebViewExecuteScriptRequest {
  webviewId: string
  script: string
  worldId?: number
}

/**
 * WebView脚本执行响应
 */
export interface WebViewExecuteScriptResponse {
  result: unknown
  error?: string
}

/**
 * 会话检查响应
 */
export interface SessionCheckResponse {
  hasCookies: boolean
  cookieCount: number
}

/**
 * 存储操作请求
 */
export interface StorageRequest {
  key?: string
  value?: unknown
  namespace?: string
}

/**
 * 存储操作响应
 */
export interface StorageResponse {
  value?: unknown
  success: boolean
  error?: string
  version?: number
}

/**
 * 插件操作请求
 */
export interface PluginRequest {
  pluginId: string
  action: 'load' | 'unload' | 'enable' | 'disable'
  config?: unknown
}

/**
 * 插件列表响应
 */
export interface PluginListResponse {
  plugins: Array<{
    id: string
    name: string
    version: string
    enabled: boolean
    loaded: boolean
  }>
}

/**
 * 设置操作请求
 */
export interface SettingsRequest {
  key?: string
  value?: unknown
  section?: string
}

/**
 * 设置操作响应
 */
export interface SettingsResponse {
  settings?: Record<string, unknown>
  success: boolean
  error?: string
}

/**
 * 错误报告请求
 */
export interface ErrorReportRequest {
  error: {
    type: string
    message: string
    stack?: string
    context?: unknown
  }
  userAgent: string
  timestamp: Date
}

/**
 * 性能指标响应
 */
export interface PerformanceMetricsResponse {
  cpu: {
    usage: number
    timestamp: Date
  }
  memory: {
    used: number
    total: number
    percentage: number
    timestamp: Date
  }
  webviews: Record<
    string,
    {
      loadTime: number
      memoryUsage: number
      cpuUsage: number
    }
  >
}

/**
 * AI状态监控请求
 */
export interface AIStatusStartMonitoringRequest {
  webviewId: string
  providerId: string
}

/**
 * AI状态监控响应
 */
export interface AIStatusStartMonitoringResponse {
  success: boolean
  error?: string
}

/**
 * AI状态信息
 */
export interface AIStatusInfo {
  providerId: string
  status: 'waiting_input' | 'responding' | 'completed'
  timestamp: number
  details?: {
    responseStartTime?: number
    messageCount?: number
  }
}

/**
 * AI状态变化事件
 */
export interface AIStatusChangeEvent {
  providerId: string
  status: 'waiting_input' | 'responding' | 'completed'
  previousStatus?: 'waiting_input' | 'responding' | 'completed'
  timestamp: number
  details?: {
    responseStartTime?: number
    messageCount?: number
  }
}

/**
 * IPC处理器接口
 */
export interface IPCHandler {
  handle<TRequest = unknown, TResponse = unknown>(
    channel: IPCChannel,
    handler: (request: TRequest) => Promise<TResponse> | TResponse
  ): void

  invoke<TRequest = unknown, TResponse = unknown>(channel: IPCChannel, data?: TRequest): Promise<TResponse>

  send<T = unknown>(channel: IPCChannel, data?: T): void

  on<T = unknown>(channel: IPCChannel, listener: (data: T) => void): void

  off(channel: IPCChannel, listener?: (...args: unknown[]) => void): void
}

/**
 * IPC事件数据类型映射
 */
export interface IPCEventDataMap {
  [IPCChannel.MESSAGE_SEND]: MessageSendRequest
  [IPCChannel.MESSAGE_SEND_ALL]: MessageSendRequest
  [IPCChannel.MESSAGE_RECEIVED]: { messageId: string; providerId: string; content: string }
  [IPCChannel.MESSAGE_ERROR]: { messageId: string; providerId: string; error: string }

  [IPCChannel.WEBVIEW_CREATE]: WebViewCreateRequest
  [IPCChannel.WEBVIEW_DESTROY]: { webviewId: string }
  [IPCChannel.WEBVIEW_RELOAD]: { webviewId: string }
  [IPCChannel.WEBVIEW_NAVIGATE]: { webviewId: string; url: string }
  [IPCChannel.WEBVIEW_EXECUTE_SCRIPT]: WebViewExecuteScriptRequest
  [IPCChannel.WEBVIEW_INSERT_CSS]: { webviewId: string; css: string }

  [IPCChannel.SESSION_CLEAR]: { providerId: string }
  [IPCChannel.SESSION_CHECK]: { providerId: string }

  [IPCChannel.STORAGE_GET]: StorageRequest
  [IPCChannel.STORAGE_SET]: StorageRequest
  [IPCChannel.STORAGE_DELETE]: StorageRequest
  [IPCChannel.STORAGE_CLEAR]: { namespace?: string }

  [IPCChannel.PLUGIN_LOAD]: PluginRequest
  [IPCChannel.PLUGIN_UNLOAD]: PluginRequest
  [IPCChannel.PLUGIN_ENABLE]: PluginRequest
  [IPCChannel.PLUGIN_DISABLE]: PluginRequest
  [IPCChannel.PLUGIN_GET_LIST]: {}

  [IPCChannel.SETTINGS_GET]: SettingsRequest
  [IPCChannel.SETTINGS_SET]: SettingsRequest
  [IPCChannel.SETTINGS_RESET]: { section?: string }

  [IPCChannel.ERROR_REPORT]: ErrorReportRequest
  [IPCChannel.ERROR_HANDLE]: { errorId: string; action: string }

  [IPCChannel.PERFORMANCE_GET_METRICS]: {}
  [IPCChannel.PERFORMANCE_START_MONITORING]: { interval?: number }
  [IPCChannel.PERFORMANCE_STOP_MONITORING]: {}

  [IPCChannel.AI_STATUS_START_MONITORING]: AIStatusStartMonitoringRequest
  [IPCChannel.AI_STATUS_STOP_MONITORING]: { providerId: string }
  [IPCChannel.AI_STATUS_GET_CURRENT]: { providerId: string }
  [IPCChannel.AI_STATUS_CHANGE]: AIStatusChangeEvent

  [IPCChannel.FILE_OPEN_DIALOG]: FileOpenDialogRequest
  [IPCChannel.FILE_READ]: FileReadRequest
  [IPCChannel.FILE_UPLOAD_TO_WEBVIEW]: FileUploadToWebViewRequest

  [IPCChannel.DISPLAY_GET_LAYOUT]: {}
  [IPCChannel.DISPLAY_LAYOUT_CHANGE]: DisplayLayout
}

export interface FileOpenDialogRequest {
  multiSelections?: boolean
  filters?: Array<{ name: string; extensions: string[] }>
}

export interface FileOpenDialogResponse {
  canceled: boolean
  filePaths: string[]
}

export interface FileReadRequest {
  filePath: string
}

export interface FileReadResponse {
  success: boolean
  name: string
  size: number
  mimeType: string
  base64: string
  error?: string
}

export interface UploadFileData {
  name: string
  mimeType: string
  base64: string
}

export interface FileUploadToWebViewRequest {
  webviewId: string
  providerId: string
  file: UploadFileData
}

export interface FileUploadToWebViewResponse {
  success: boolean
  providerId: string
  error?: string
}

/**
 * 显示布局信息
 */
export interface DisplayLayout {
  fullScreenState: 0 | 1 | 2
  screenCount: number
  primaryIndex: number
  screens: Array<{
    x: number
    y: number
    width: number
    height: number
  }>
}

export interface SystemInfo {
  platform: string
  nodeVersion: string
  electronVersion: string
}

export interface AppOperationResponse {
  success: boolean
  error?: string
}

export interface AppReadyResponse {
  success: boolean
  version: string
}

export interface WebViewSetProxyRequest {
  webviewId: string
  proxyRules: string
  enabled: boolean
}

export interface WebViewInsertCSSRequest {
  webviewId: string
  css: string
}

export interface WebViewDestroyRequest {
  webviewId: string
}

export interface WebViewNavigateRequest {
  webviewId: string
  url: string
}

/**
 * preload 暴露给渲染进程的完整 API
 */
export interface ElectronAPI {
  getAppVersion(): Promise<string>
  getSystemInfo(): Promise<SystemInfo>
  minimizeWindow(): Promise<void>
  closeWindow(): Promise<void>
  maximizeWindow(): Promise<void>
  unmaximizeWindow(): Promise<void>
  isMaximized(): Promise<boolean>
  toggleFullScreen(): Promise<void>

  sendMessageToWebView(webviewId: string, message: string): Promise<boolean>
  refreshWebView(webviewId: string): Promise<void>
  refreshAllWebViews(): Promise<void>
  loadWebView(data: WebViewNavigateRequest): Promise<void>
  openDevTools(webviewId: string): Promise<void>
  openExternal(url: string): Promise<void>

  appReady(): Promise<AppReadyResponse>
  appQuit(): Promise<AppOperationResponse>
  appMinimize(): Promise<AppOperationResponse>
  appMaximize(): Promise<AppOperationResponse>
  appRestore(): Promise<AppOperationResponse>

  sendMessage(data: MessageSendRequest): Promise<MessageSendResponse>
  sendMessageAll(data: MessageSendRequest): Promise<MessageSendResponse>

  createWebView(data: WebViewCreateRequest): Promise<WebViewCreateResponse>
  destroyWebView(data: WebViewDestroyRequest): Promise<AppOperationResponse>
  reloadWebView(data: WebViewDestroyRequest): Promise<AppOperationResponse>
  navigateWebView(data: WebViewNavigateRequest): Promise<AppOperationResponse>
  executeScript(data: WebViewExecuteScriptRequest): Promise<WebViewExecuteScriptResponse>
  executeScriptInWebView(webviewId: string, script: string): Promise<WebViewExecuteScriptResponse>
  insertCSS(data: WebViewInsertCSSRequest): Promise<AppOperationResponse>
  setProxy(data: WebViewSetProxyRequest): Promise<AppOperationResponse>

  clearSession(data: { providerId: string }): Promise<{ success: boolean }>
  checkSession(data: { providerId: string }): Promise<SessionCheckResponse>

  getStorage(data: StorageRequest): Promise<StorageResponse>
  setStorage(data: StorageRequest): Promise<StorageResponse>
  deleteStorage(data: StorageRequest): Promise<StorageResponse>
  clearStorage(data: { namespace?: string }): Promise<StorageResponse>

  getSettings(data: SettingsRequest): Promise<SettingsResponse>
  setSettings(data: SettingsRequest): Promise<SettingsResponse>
  resetSettings(data: { section?: string }): Promise<SettingsResponse>
  getPerformanceMetrics(): Promise<PerformanceMetricsResponse>

  startAIStatusMonitoring(data: AIStatusStartMonitoringRequest): Promise<AIStatusStartMonitoringResponse>
  stopAIStatusMonitoring(data: { providerId: string }): Promise<AppOperationResponse>
  onAIStatusChange(callback: (data: AIStatusChangeEvent) => void): () => void

  getPreloadPath(preloadName: string): Promise<string>

  openFileDialog(data?: FileOpenDialogRequest): Promise<FileOpenDialogResponse>
  readFile(data: FileReadRequest): Promise<FileReadResponse>
  uploadFileToWebView(data: FileUploadToWebViewRequest): Promise<FileUploadToWebViewResponse>

  getDisplayLayout(): Promise<DisplayLayout>
  onDisplayLayoutChanged(callback: (data: DisplayLayout) => void): () => void

  reportError(data: ErrorReportRequest): void
  removeListener(channel: string, callback: (...args: unknown[]) => void): void
  removeAllListeners(channel: string): void
  send(channel: string, data?: unknown): void
}
