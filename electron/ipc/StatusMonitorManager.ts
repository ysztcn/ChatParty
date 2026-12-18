import { IPCChannel } from '../../src/types/ipc'
import type {
  AIStatusChangeEvent,
  AIStatusInfo,
  AIStatusStartMonitoringRequest,
  AIStatusStartMonitoringResponse
} from '../../src/types/ipc'
import { getProviderCapabilities } from '../../src/providers/registry'
import { getStatusMonitorScript } from '../../src/providers/scripts/statusMonitor'
import type { IpcModule, IpcModuleContext } from './types'

type StatusValue = AIStatusInfo['status']

interface RawStatusPayload {
  providerId: string
  status?: string
  details?: AIStatusChangeEvent['details']
  statusData?: { status: string; details?: AIStatusChangeEvent['details'] }
}

type IpcMessageListener = (event: Electron.IpcMainEvent, channel: string, ...args: unknown[]) => void

const STATUS_MAP: Record<string, StatusValue> = {
  ai_responding: 'responding',
  ai_completed: 'completed',
  waiting_input: 'waiting_input'
}

/**
 * AI 回答状态监控：脚本注入、preload 事件转发与停止清理
 */
export class StatusMonitorManager implements IpcModule {
  private readonly context: IpcModuleContext

  private readonly monitorListeners = new Map<string, IpcMessageListener>()

  constructor(context: IpcModuleContext) {
    this.context = context
  }

  private handleRawStatusChange(payload: RawStatusPayload): void {
    const { providerId, status } = payload
    const mappedStatus = STATUS_MAP[status || ''] || status
    if (!mappedStatus) return

    const statusChangeEvent: AIStatusChangeEvent = {
      providerId,
      status: mappedStatus as StatusValue,
      timestamp: Date.now(),
      details: payload.details
    }

    this.context.registrar.sendToRenderer(IPCChannel.AI_STATUS_CHANGE, statusChangeEvent)
    this.context.registrar.log(`AI status changed for ${providerId}: ${mappedStatus}`)
  }

  private handleInternalStatusChange(payload: RawStatusPayload): void {
    const { providerId, statusData } = payload
    if (!statusData) return

    const status = STATUS_MAP[statusData.status] || statusData.status

    const statusChangeEvent: AIStatusChangeEvent = {
      providerId,
      status: status as StatusValue,
      timestamp: Date.now(),
      details: statusData.details
    }

    this.context.registrar.sendToRenderer(IPCChannel.AI_STATUS_CHANGE, statusChangeEvent)
    this.context.registrar.log(`AI status changed for ${providerId}: ${status}`)
  }

  private async handleStartMonitoring(
    data: AIStatusStartMonitoringRequest
  ): Promise<AIStatusStartMonitoringResponse> {
    try {
      this.context.registrar.log(`Starting AI status monitoring for webview ${data.webviewId}, provider ${data.providerId}`)

      const mainWindow = this.context.windowManager.getMainWindow()
      if (!mainWindow || mainWindow.isDestroyed()) {
        throw new Error('Main window not available')
      }
      // 有较强爬虫检测的站点跳过状态监控脚本
      if (getProviderCapabilities(data.providerId).skipStatusMonitoring) {
        return { success: false }
      }

      const statusMonitorScript = getStatusMonitorScript(data.providerId)

      const script = `
        (async function() {
          try {
            const webviewElement = document.querySelector('#${data.webviewId}-element');
            if (!webviewElement) {
              console.error('[AI Status Monitor] WebView element not found:', '${data.webviewId}');
              return false;
            }
            await webviewElement.executeJavaScript(${JSON.stringify(statusMonitorScript)});
            return true;
          } catch (error) {
            console.error('[AI Status Monitor] Error in status monitoring script execution:', error);
            return false;
          }
        })()
      `

      const result = await mainWindow.webContents.executeJavaScript(script)

      if (result) {
        this.context.registrar.log(`AI status monitoring started successfully for ${data.webviewId}`)
        return { success: true }
      }
      throw new Error('Failed to start AI status monitoring script.')
    } catch (error) {
      this.context.registrar.log(`Failed to start AI status monitoring for ${data.webviewId}:`, error)
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error'
      }
    }
  }

  private async handleStopMonitoring(
    data: { providerId: string }
  ): Promise<{ success: boolean; error?: string }> {
    try {
      this.context.registrar.log(`Stopping AI status monitoring for provider ${data.providerId}`)

      const mainWindow = this.context.windowManager.getMainWindow()
      for (const [webviewId, listener] of this.monitorListeners.entries()) {
        if (webviewId.includes(data.providerId)) {
          if (mainWindow && !mainWindow.isDestroyed()) {
            mainWindow.webContents.off('ipc-message', listener)
          }
          this.monitorListeners.delete(webviewId)
        }
      }

      this.context.registrar.log(`AI status monitoring stopped for provider ${data.providerId}`)
      return { success: true }
    } catch (error) {
      this.context.registrar.log(`Failed to stop AI status monitoring for provider ${data.providerId}:`, error)
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error'
      }
    }
  }

  private async handleGetCurrent(data: { providerId: string }): Promise<AIStatusInfo> {
    this.context.registrar.log(`Getting current AI status for provider ${data.providerId}`)
    return {
      providerId: data.providerId,
      status: 'waiting_input',
      timestamp: Date.now()
    }
  }

  destroy(): void {
    const mainWindow = this.context.windowManager.getMainWindow()
    if (mainWindow && !mainWindow.isDestroyed()) {
      for (const listener of this.monitorListeners.values()) {
        mainWindow.webContents.off('ipc-message', listener)
      }
    }
    this.monitorListeners.clear()
  }

  register(): void {
    const { registrar } = this.context

    registrar.invoke<AIStatusStartMonitoringRequest, AIStatusStartMonitoringResponse>(
      IPCChannel.AI_STATUS_START_MONITORING,
      (data) => this.handleStartMonitoring(data)
    )
    registrar.invoke<{ providerId: string }, { success: boolean; error?: string }>(
      IPCChannel.AI_STATUS_STOP_MONITORING,
      (data) => this.handleStopMonitoring(data)
    )
    registrar.invoke<{ providerId: string }, AIStatusInfo>(
      IPCChannel.AI_STATUS_GET_CURRENT,
      (data) => this.handleGetCurrent(data)
    )

    registrar.rawOn('webview-ai-status-change', (_event, ...args) => {
      this.handleRawStatusChange(args[0] as RawStatusPayload)
    })
    registrar.rawOn('internal-ai-status-change', (_event, ...args) => {
      this.handleInternalStatusChange(args[0] as RawStatusPayload)
    })
  }
}
