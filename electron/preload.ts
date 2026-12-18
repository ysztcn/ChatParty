import { contextBridge, ipcRenderer } from 'electron'
import type { IpcRendererEvent } from 'electron'
import {
  IPCChannel,
  type AIStatusChangeEvent,
  type AIStatusStartMonitoringRequest,
  type DisplayLayout,
  type ElectronAPI,
  type ErrorReportRequest,
  type FileOpenDialogRequest,
  type FileReadRequest,
  type FileUploadToWebViewRequest,
  type MessageSendRequest,
  type SettingsRequest,
  type StorageRequest,
  type WebViewCreateRequest,
  type WebViewDestroyRequest,
  type WebViewExecuteScriptRequest,
  type WebViewInsertCSSRequest,
  type WebViewNavigateRequest,
  type WebViewSetProxyRequest
} from '../src/types/ipc'

/**
 * 预加载脚本 - 在渲染进程中暴露安全的 API
 */
const electronAPI: ElectronAPI = {
  // 应用信息
  getAppVersion: () => ipcRenderer.invoke('get-app-version'),
  getSystemInfo: () => ipcRenderer.invoke('get-system-info'),

  // 窗口控制
  minimizeWindow: () => ipcRenderer.invoke('minimize-window'),
  closeWindow: () => ipcRenderer.invoke('close-window'),
  maximizeWindow: () => ipcRenderer.invoke('maximize-window'),
  unmaximizeWindow: () => ipcRenderer.invoke('unmaximize-window'),
  isMaximized: () => ipcRenderer.invoke('is-maximized'),
  toggleFullScreen: () => ipcRenderer.invoke('toggle-fullscreen'),

  // WebView管理
  sendMessageToWebView: (webviewId: string, message: string) => ipcRenderer.invoke(
    'send-message-to-webview',
    { webviewId, message }
  ),
  refreshWebView: (webviewId: string) => ipcRenderer.invoke('refresh-webview', webviewId),
  refreshAllWebViews: () => ipcRenderer.invoke('refresh-all-webviews'),
  loadWebView: (data: WebViewNavigateRequest) => ipcRenderer.invoke('load-webview', data),
  openDevTools: (webviewId: string) => ipcRenderer.invoke('open-devtools', webviewId),
  openExternal: (url: string) => ipcRenderer.invoke('open-external', url),

  // 应用控制
  appReady: () => ipcRenderer.invoke(IPCChannel.APP_READY),
  appQuit: () => ipcRenderer.invoke(IPCChannel.APP_QUIT),
  appMinimize: () => ipcRenderer.invoke(IPCChannel.APP_MINIMIZE),
  appMaximize: () => ipcRenderer.invoke(IPCChannel.APP_MAXIMIZE),
  appRestore: () => ipcRenderer.invoke(IPCChannel.APP_RESTORE),

  // 消息处理
  sendMessage: (data: MessageSendRequest) => ipcRenderer.invoke(IPCChannel.MESSAGE_SEND, data),
  sendMessageAll: (data: MessageSendRequest) => ipcRenderer.invoke(IPCChannel.MESSAGE_SEND_ALL, data),

  // WebView管理
  createWebView: (data: WebViewCreateRequest) => ipcRenderer.invoke(IPCChannel.WEBVIEW_CREATE, data),
  destroyWebView: (data: WebViewDestroyRequest) => ipcRenderer.invoke(IPCChannel.WEBVIEW_DESTROY, data),
  reloadWebView: (data: WebViewDestroyRequest) => ipcRenderer.invoke(IPCChannel.WEBVIEW_RELOAD, data),
  navigateWebView: (data: WebViewNavigateRequest) => ipcRenderer.invoke(IPCChannel.WEBVIEW_NAVIGATE, data),
  executeScript: (data: WebViewExecuteScriptRequest) => ipcRenderer.invoke(IPCChannel.WEBVIEW_EXECUTE_SCRIPT, data),
  executeScriptInWebView: (webviewId: string, script: string) => ipcRenderer.invoke(
    IPCChannel.WEBVIEW_EXECUTE_SCRIPT,
    { webviewId, script }
  ),
  insertCSS: (data: WebViewInsertCSSRequest) => ipcRenderer.invoke(IPCChannel.WEBVIEW_INSERT_CSS, data),
  setProxy: (data: WebViewSetProxyRequest) => ipcRenderer.invoke(IPCChannel.WEBVIEW_SET_PROXY, data),

  // 会话管理
  clearSession: (data: { providerId: string }) => ipcRenderer.invoke(IPCChannel.SESSION_CLEAR, data),
  checkSession: (data: { providerId: string }) => ipcRenderer.invoke(IPCChannel.SESSION_CHECK, data),

  // 存储操作
  getStorage: (data: StorageRequest) => ipcRenderer.invoke(IPCChannel.STORAGE_GET, data),
  setStorage: (data: StorageRequest) => ipcRenderer.invoke(IPCChannel.STORAGE_SET, data),
  deleteStorage: (data: StorageRequest) => ipcRenderer.invoke(IPCChannel.STORAGE_DELETE, data),
  clearStorage: (data: { namespace?: string }) => ipcRenderer.invoke(IPCChannel.STORAGE_CLEAR, data),

  // 设置管理
  getSettings: (data: SettingsRequest) => ipcRenderer.invoke(IPCChannel.SETTINGS_GET, data),
  setSettings: (data: SettingsRequest) => ipcRenderer.invoke(IPCChannel.SETTINGS_SET, data),
  resetSettings: (data: { section?: string }) => ipcRenderer.invoke(IPCChannel.SETTINGS_RESET, data),

  // 性能监控
  getPerformanceMetrics: () => ipcRenderer.invoke(IPCChannel.PERFORMANCE_GET_METRICS),

  // AI状态监控
  startAIStatusMonitoring: (data: AIStatusStartMonitoringRequest) => ipcRenderer.invoke(
    IPCChannel.AI_STATUS_START_MONITORING,
    data
  ),
  stopAIStatusMonitoring: (data: { providerId: string }) => ipcRenderer.invoke(
    IPCChannel.AI_STATUS_STOP_MONITORING,
    data
  ),

  // 获取预加载脚本路径
  getPreloadPath: (preloadName: string) => ipcRenderer.invoke('get-preload-path', preloadName),

  // 文件操作
  openFileDialog: (data?: FileOpenDialogRequest) => ipcRenderer.invoke('open-file-dialog', data),
  readFile: (data: FileReadRequest) => ipcRenderer.invoke('file:read', data),
  uploadFileToWebView: (data: FileUploadToWebViewRequest) => ipcRenderer.invoke('file:upload-to-webview', data),

  // 显示布局
  getDisplayLayout: () => ipcRenderer.invoke(IPCChannel.DISPLAY_GET_LAYOUT),

  // 事件监听
  onAIStatusChange: (callback: (data: AIStatusChangeEvent) => void) => {
    const handler = (_event: IpcRendererEvent, data: AIStatusChangeEvent) => callback(data)
    ipcRenderer.on(IPCChannel.AI_STATUS_CHANGE, handler)
    // 返回一个取消订阅函数
    return () => {
      ipcRenderer.removeListener(IPCChannel.AI_STATUS_CHANGE, handler)
    }
  },

  // 显示布局变化监听
  onDisplayLayoutChanged: (callback: (data: DisplayLayout) => void) => {
    const handler = (_event: IpcRendererEvent, data: DisplayLayout) => callback(data)
    ipcRenderer.on(IPCChannel.DISPLAY_LAYOUT_CHANGE, handler)
    return () => {
      ipcRenderer.removeListener(IPCChannel.DISPLAY_LAYOUT_CHANGE, handler)
    }
  },

  // 错误报告
  reportError: (data: ErrorReportRequest) => ipcRenderer.send(IPCChannel.ERROR_REPORT, data),

  // 移除单个监听器
  removeListener: (channel: string, callback: (...args: unknown[]) => void) => {
    ipcRenderer.removeListener(channel, callback as (event: IpcRendererEvent, ...args: unknown[]) => void)
  },

  // 移除监听器
  removeAllListeners: (channel: string) => {
    ipcRenderer.removeAllListeners(channel)
  },

  // 通用发送方法
  send: (channel: string, data?: unknown) => {
    ipcRenderer.send(channel, data)
  }
}

contextBridge.exposeInMainWorld('electronAPI', electronAPI)
