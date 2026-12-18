import type { IpcMainEvent, IpcMainInvokeEvent } from 'electron'
import type { WindowManager } from '../managers/WindowManager'
import type { SessionManager } from '../managers/SessionManager'
import type { IPCChannel } from '../../src/types/ipc'

/**
 * IPC 注册入口：统一记录通道，便于 destroy 时清理
 */
export interface IpcRegistrar {
  invoke<T, R>(
    channel: string,
    handler: (data: T, event: IpcMainInvokeEvent) => Promise<R> | R
  ): void
  rawInvoke<R>(
    channel: string,
    handler: (event: IpcMainInvokeEvent, ...args: unknown[]) => Promise<R> | R
  ): void
  send<T>(channel: string, handler: (data: T, event: IpcMainEvent) => void): void
  rawOn(channel: string, handler: (event: IpcMainEvent, ...args: unknown[]) => void): void
  sendToRenderer<T>(channel: IPCChannel, data?: T, windowId?: string): void
  log(message: string, data?: unknown): void
  emit(event: string, ...args: unknown[]): void
}

export interface IpcModuleContext {
  windowManager: WindowManager
  sessionManager: SessionManager
  registrar: IpcRegistrar
}

export interface IpcModule {
  register(): void
}
