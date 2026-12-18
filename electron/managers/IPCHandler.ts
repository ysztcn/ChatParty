/**
 * IPC通信处理器
 * 负责组合各业务域 IPC 模块并统一管理生命周期
 */

import { logger } from '../logger'
import { ipcMain } from 'electron'
import type { IpcMainEvent, IpcMainInvokeEvent } from 'electron'
import { EventEmitter } from 'events'
import { WindowManager } from './WindowManager'
import { SessionManager } from './SessionManager'
import { IPCChannel } from '../../src/types/ipc'
import { WindowIpc } from '../ipc/WindowIpc'
import { WebViewIpc } from '../ipc/WebViewIpc'
import { StorageIpc } from '../ipc/StorageIpc'
import { FileIpc } from '../ipc/FileIpc'
import { StatusMonitorManager } from '../ipc/StatusMonitorManager'
import type { IpcModule, IpcModuleContext, IpcRegistrar } from '../ipc/types'

/**
 * IPC处理器配置接口
 */
export interface IPCHandlerConfig {
  enableLogging?: boolean
  requestTimeout?: number
  maxRetries?: number
}

/**
 * IPC通信处理器类
 */
export class IPCHandler extends EventEmitter {
  private readonly windowManager: WindowManager

  private readonly config: IPCHandlerConfig

  private readonly invokeChannels = new Set<string>()

  private readonly rawInvokeChannels = new Set<string>()

  private readonly sendChannels = new Set<string>()

  private readonly rawOnChannels = new Set<string>()

  private readonly statusMonitorManager: StatusMonitorManager

  constructor(
    windowManager: WindowManager,
    sessionManager: SessionManager,
    config: IPCHandlerConfig = {}
  ) {
    super()
    this.windowManager = windowManager
    this.config = {
      enableLogging: true,
      requestTimeout: 30000,
      maxRetries: 3,
      ...config
    }

    const context: IpcModuleContext = {
      windowManager,
      sessionManager,
      registrar: this.createRegistrar()
    }

    const webViewIpc = new WebViewIpc(context)
    this.statusMonitorManager = new StatusMonitorManager(context)

    const modules: IpcModule[] = [
      new WindowIpc(context),
      webViewIpc,
      new FileIpc(context, webViewIpc),
      new StorageIpc(context),
      this.statusMonitorManager
    ]

    for (const module of modules) {
      module.register()
    }

    this.log('IPC handlers initialized')
  }

  private createRegistrar(): IpcRegistrar {
    return {
      invoke: <T, R>(
        channel: string,
        handler: (data: T, event: IpcMainInvokeEvent) => Promise<R> | R
      ): void => {
        this.invokeChannels.add(channel)
        ipcMain.handle(channel, async(event: IpcMainInvokeEvent, data: T) => {
          try {
            this.log(`Handling invoke: ${channel}`)
            const result = await handler(data, event)
            this.log(`Invoke completed: ${channel}`)
            return result
          } catch (error) {
            this.log(`Invoke error: ${channel}`, error)
            throw error
          }
        })
      },
      rawInvoke: <R>(
        channel: string,
        handler: (event: IpcMainInvokeEvent, ...args: unknown[]) => Promise<R> | R
      ): void => {
        this.rawInvokeChannels.add(channel)
        ipcMain.handle(channel, async(event: IpcMainInvokeEvent, ...args: unknown[]) => {
          try {
            this.log(`Handling invoke: ${channel}`)
            const result = await handler(event, ...args)
            this.log(`Invoke completed: ${channel}`)
            return result
          } catch (error) {
            this.log(`Invoke error: ${channel}`, error)
            throw error
          }
        })
      },
      send: <T>(channel: string, handler: (data: T, event: IpcMainEvent) => void): void => {
        this.sendChannels.add(channel)
        ipcMain.on(channel, (event: IpcMainEvent, data: T) => {
          try {
            this.log(`Handling send: ${channel}`)
            handler(data, event)
          } catch (error) {
            this.log(`Send error: ${channel}`, error)
          }
        })
      },
      rawOn: (channel: string, handler: (event: IpcMainEvent, ...args: unknown[]) => void): void => {
        this.rawOnChannels.add(channel)
        ipcMain.on(channel, (event: IpcMainEvent, ...args: unknown[]) => {
          try {
            handler(event, ...args)
          } catch (error) {
            this.log(`Send error: ${channel}`, error)
          }
        })
      },
      sendToRenderer: <T>(channel: IPCChannel, data?: T, windowId?: string): void => {
        this.sendToRenderer(channel, data, windowId)
      },
      log: (message: string, data?: unknown): void => {
        this.log(message, data)
      },
      emit: (event: string, ...args: unknown[]): void => {
        this.emit(event, ...args)
      }
    }
  }

  /**
   * 发送消息到渲染进程
   */
  sendToRenderer<T>(channel: IPCChannel, data?: T, windowId?: string): void {
    const window = windowId ? this.windowManager.getWindow(windowId) : this.windowManager.getMainWindow()
    if (window && !window.isDestroyed()) {
      window.webContents.send(channel, data)
      this.log(`Sent to renderer: ${channel}`)
    }
  }

  /**
   * 广播消息到所有窗口
   */
  broadcast<T>(channel: IPCChannel, data?: T): void {
    const windows = this.windowManager.getAllWindows()
    windows.forEach((window) => {
      if (!window.isDestroyed()) {
        window.webContents.send(channel, data)
      }
    })
    this.log(`Broadcasted: ${channel}`)
  }

  private log(message: string, data?: unknown): void {
    if (this.config.enableLogging) {
      logger.debug(`[IPCHandler] ${message}`, data ?? '')
    }
  }

  destroy(): void {
    this.statusMonitorManager.destroy()

    for (const channel of this.invokeChannels) {
      ipcMain.removeHandler(channel)
    }
    for (const channel of this.rawInvokeChannels) {
      ipcMain.removeHandler(channel)
    }
    for (const channel of this.sendChannels) {
      ipcMain.removeAllListeners(channel)
    }
    for (const channel of this.rawOnChannels) {
      ipcMain.removeAllListeners(channel)
    }

    this.invokeChannels.clear()
    this.rawInvokeChannels.clear()
    this.sendChannels.clear()
    this.rawOnChannels.clear()
    this.removeAllListeners()
    this.log('IPC handler destroyed')
  }
}
