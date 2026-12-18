import { app, shell } from 'electron'
import { IPCChannel } from '../../src/types/ipc'
import type { IpcModule, IpcModuleContext } from './types'

/**
 * 应用信息、窗口控制与外部链接
 */
export class WindowIpc implements IpcModule {
  private readonly context: IpcModuleContext

  constructor(context: IpcModuleContext) {
    this.context = context
  }

  register(): void {
    const { registrar, windowManager } = this.context

    registrar.rawInvoke<string>('get-app-version', () => app.getVersion())
    registrar.rawInvoke<{ platform: string; nodeVersion: string; electronVersion: string }>(
      'get-system-info',
      () => ({
        platform: process.platform,
        nodeVersion: process.versions.node,
        electronVersion: process.versions.electron || 'Unknown'
      })
    )
    registrar.rawInvoke<void>('minimize-window', () => {
      windowManager.minimizeWindow('main')
    })
    registrar.rawInvoke<void>('close-window', () => {
      app.quit()
    })
    registrar.rawInvoke<void>('maximize-window', () => {
      windowManager.maximizeWindow('main')
    })
    registrar.rawInvoke<void>('unmaximize-window', () => {
      windowManager.unmaximizeWindow('main')
    })
    registrar.rawInvoke<boolean>('is-maximized', () => {
      const window = windowManager.getMainWindow()
      return window ? window.isMaximized() : false
    })
    registrar.rawInvoke<void>('toggle-fullscreen', () => {
      windowManager.toggleFullScreen('main')
      registrar.sendToRenderer(IPCChannel.DISPLAY_LAYOUT_CHANGE, windowManager.getDisplayLayout())
    })

    registrar.invoke<unknown, ReturnType<typeof windowManager.getDisplayLayout>>(
      IPCChannel.DISPLAY_GET_LAYOUT,
      () => windowManager.getDisplayLayout()
    )

    registrar.rawInvoke<void>('open-external', async(_event, ...args) => {
      const url = args[0]
      if (typeof url !== 'string') {
        throw new Error('URL must be a string')
      }
      const { protocol } = new URL(url)
      if (protocol !== 'http:' && protocol !== 'https:') {
        throw new Error(`Unsupported protocol: ${protocol}`)
      }
      await shell.openExternal(url)
    })

    registrar.invoke<unknown, { success: boolean; version: string }>(IPCChannel.APP_READY, () => ({
      success: true,
      version: app.getVersion()
    }))
    registrar.invoke<unknown, { success: boolean }>(IPCChannel.APP_QUIT, () => {
      app.quit()
      return { success: true }
    })
    registrar.invoke<unknown, { success: boolean }>(IPCChannel.APP_MINIMIZE, () => ({
      success: windowManager.minimizeWindow('main')
    }))
    registrar.invoke<unknown, { success: boolean }>(IPCChannel.APP_MAXIMIZE, () => ({
      success: windowManager.maximizeWindow('main')
    }))
    registrar.invoke<unknown, { success: boolean }>(IPCChannel.APP_RESTORE, () => ({
      success: windowManager.showWindow('main')
    }))
  }
}
