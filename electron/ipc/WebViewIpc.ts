import { resolve } from 'path'
import { IPCChannel } from '../../src/types/ipc'
import type {
  MessageSendRequest,
  MessageSendResponse,
  SessionCheckResponse,
  WebViewCreateRequest,
  WebViewCreateResponse,
  WebViewExecuteScriptRequest,
  WebViewExecuteScriptResponse
} from '../../src/types/ipc'
import { getSendMessageScript } from '../../src/providers/scripts/send'
import { resolveOriginalProviderId } from '../../src/providers/registry'
import type { IpcModule, IpcModuleContext } from './types'

/**
 * WebView 脚本执行、消息发送、会话与代理
 */
export class WebViewIpc implements IpcModule {
  private readonly context: IpcModuleContext

  constructor(context: IpcModuleContext) {
    this.context = context
  }

  private generateId(): string {
    return `${Date.now()}-${Math.random().toString(36).slice(2, 11)}`
  }

  private async handleSendMessageToWebView(data: { webviewId: string; message: string }): Promise<boolean> {
    const { registrar, windowManager } = this.context

    try {
      registrar.log(`Sending message to WebView ${data.webviewId}`)

      const mainWindow = windowManager.getMainWindow()
      if (!mainWindow || mainWindow.isDestroyed()) {
        throw new Error('Main window not available')
      }

      // 从webviewId推断providerId（webview-webview-kimi -> kimi）
      const providerId = resolveOriginalProviderId(data.webviewId.replace('webview-', ''))

      registrar.log('[IPC] Provider ID:', providerId)

      const webviewId = data.webviewId.includes('webview-') ? `${data.webviewId}-element` : `webview-${data.webviewId}-element`

      const sendScript = getSendMessageScript(providerId, data.message)

      // 避免两层转义：直接将 sendScript 作为字符串传递给 WebView
      const script = `
        (async function() {
          try {
            const webviewElement = document.querySelector('#${webviewId}');
            if (!webviewElement) {
              return false;
            }

            const result = await webviewElement.executeJavaScript(${JSON.stringify(sendScript)});
            return result === true;
          } catch (error) {
            console.error('[IPC] Error in script execution:', error);
            return false;
          }
        })()
      `

      const result = await mainWindow.webContents.executeJavaScript(script)
      registrar.log(`Message send script executed for ${data.webviewId}, result:`, result)
      return result === true
    } catch (error) {
      registrar.log(`Failed to send message to WebView ${data.webviewId}:`, error)
      throw error
    }
  }

  private async handleRefreshWebView(webviewId: string): Promise<void> {
    const { registrar, windowManager } = this.context

    try {
      registrar.log(`Refreshing WebView: ${webviewId}`)

      const mainWindow = windowManager.getMainWindow()
      if (!mainWindow || mainWindow.isDestroyed()) {
        throw new Error('Main window not available')
      }

      const script = `
        (function() {
          try {
            const webviewElement = document.querySelector('#${webviewId}-element');
            if (webviewElement && webviewElement.reload) {
              webviewElement.reload();
              return true;
            }
            return false;
          } catch (error) {
            console.error('Error reloading WebView:', error);
            return false;
          }
        })()
      `

      const result = await mainWindow.webContents.executeJavaScript(script)
      registrar.log(`WebView refresh result for ${webviewId}:`, result)

      if (!result) {
        throw new Error('Failed to refresh WebView - WebView may not be ready')
      }
    } catch (error) {
      registrar.log(`Failed to refresh WebView ${webviewId}:`, error)
      throw error
    }
  }

  private async handleOpenDevTools(webviewId: string): Promise<void> {
    const { registrar, windowManager } = this.context

    try {
      registrar.log(`Opening DevTools for WebView: ${webviewId}`)

      const mainWindow = windowManager.getMainWindow()
      if (!mainWindow || mainWindow.isDestroyed()) {
        throw new Error('Main window not available')
      }

      const script = `
        (function() {
          try {
            const webviewElement = document.querySelector('#${webviewId}-element');
            if (webviewElement && webviewElement.openDevTools) {
              webviewElement.openDevTools();
              return true;
            }
            return false;
          } catch (error) {
            console.error('Error opening DevTools:', error);
            return false;
          }
        })()
      `

      const result = await mainWindow.webContents.executeJavaScript(script)
      registrar.log(`DevTools open result for ${webviewId}:`, result)

      if (!result) {
        throw new Error('Failed to open DevTools - WebView may not be ready')
      }
    } catch (error) {
      registrar.log(`Failed to open DevTools for WebView ${webviewId}:`, error)
      throw error
    }
  }

  private async handleMessageSend(data: MessageSendRequest): Promise<MessageSendResponse> {
    const { registrar, sessionManager } = this.context
    const { content, targetProviders, messageId } = data
    const finalMessageId = messageId || this.generateId()
    const results: MessageSendResponse['results'] = []

    const providers = targetProviders || sessionManager.getActiveSessionIds()

    for (const providerId of providers) {
      try {
        results.push({ providerId, success: true })

        registrar.sendToRenderer(IPCChannel.MESSAGE_RECEIVED, {
          messageId: finalMessageId,
          providerId,
          content
        })
      } catch (error) {
        results.push({
          providerId,
          success: false,
          error: error instanceof Error ? error.message : 'Unknown error'
        })
      }
    }

    return {
      messageId: finalMessageId,
      results
    }
  }

  private async handleWebViewCreate(data: WebViewCreateRequest): Promise<WebViewCreateResponse> {
    try {
      const { providerId } = data
      const webviewId = this.generateId()

      await this.context.sessionManager.createProviderSession(providerId)

      return {
        webviewId,
        providerId,
        success: true
      }
    } catch (error) {
      return {
        webviewId: '',
        providerId: data.providerId,
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error'
      }
    }
  }

  private async handleWebViewExecuteScript(data: WebViewExecuteScriptRequest): Promise<WebViewExecuteScriptResponse> {
    const { registrar, windowManager } = this.context

    try {
      registrar.log(`Executing script in WebView ${data.webviewId}`)

      const mainWindow = windowManager.getMainWindow()
      if (!mainWindow || mainWindow.isDestroyed()) {
        throw new Error('Main window not available')
      }
      const webviewId = data.webviewId.includes('webview-') ? `${data.webviewId}-element` : `webview-${data.webviewId}-element`

      const script = `
        (async function() {
          try {
            const webviewElement = document.querySelector('#${webviewId}');

            if (!webviewElement) {
              return false;
            }

            const result = await webviewElement.executeJavaScript(${JSON.stringify(data.script)});
            return result;
          } catch (error) {
            console.error('[IPC] Error in script execution:', error);
            return false;
          }
        })()
      `

      const result = await mainWindow.webContents.executeJavaScript(script)
      registrar.log(`Script executed for ${data.webviewId}`, typeof result)

      return { result }
    } catch (error) {
      registrar.log(`Failed to execute script in WebView ${data.webviewId}:`, error)
      return {
        result: null,
        error: error instanceof Error ? error.message : 'Unknown error'
      }
    }
  }

  private async handleWebViewSetProxy(data: {
    webviewId: string
    proxyRules: string
    enabled: boolean
  }): Promise<{ success: boolean; error?: string }> {
    const { registrar, sessionManager } = this.context

    try {
      registrar.log(`Setting proxy for webview ${data.webviewId}: ${data.proxyRules}`)

      const providerId = resolveOriginalProviderId(data.webviewId.replace('webview-', ''))

      let session = sessionManager.getSession(providerId)
      if (!session) {
        registrar.log(`Session not found for webview: ${data.webviewId}, creating new session...`)
        session = await sessionManager.createProviderSession(providerId)
      }

      if (data.enabled) {
        await session.setProxy({ proxyRules: data.proxyRules })
        registrar.log(`Proxy set successfully for webview ${data.webviewId}`)
      } else {
        await session.setProxy({ proxyRules: 'direct://' })
        registrar.log(`Proxy disabled for webview ${data.webviewId}`)
      }

      return { success: true }
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error'
      registrar.log(`Failed to set proxy for webview ${data.webviewId}:`, errorMessage)
      return {
        success: false,
        error: errorMessage
      }
    }
  }

  async executeInWebViewContainer(webviewId: string, script: string): Promise<unknown> {
    const mainWindow = this.context.windowManager.getMainWindow()
    if (!mainWindow) throw new Error('Main window not found')

    const views = mainWindow.getBrowserViews()
    let targetWebContents: Electron.WebContents | null = null

    for (const view of views) {
      const wc = view.webContents
      try {
        const elementId = await wc.executeJavaScript(
          `document.querySelector('[data-webview-id="${webviewId}"]')?.id || document.querySelector('webview')?.id || ''`
        )
        if (elementId) {
          targetWebContents = wc
          break
        }
      } catch {
        // Not this view
      }
    }

    if (!targetWebContents) {
      for (const view of views) {
        try {
          return await view.webContents.executeJavaScript(script)
        } catch {
          continue
        }
      }
      throw new Error(`WebView ${webviewId} not found`)
    }

    return targetWebContents.executeJavaScript(script)
  }

  register(): void {
    const { registrar, sessionManager } = this.context

    registrar.rawInvoke<string>('get-preload-path', (_event, ...args) => {
      const preloadName = args[0]
      if (typeof preloadName !== 'string') {
        throw new Error('preloadName must be a string')
      }
      // __dirname 在主进程中指向 dist-electron 目录
      return resolve(__dirname, preloadName)
    })

    registrar.rawInvoke<boolean>(
      'send-message-to-webview',
      (_event, ...args) => this.handleSendMessageToWebView(args[0] as { webviewId: string; message: string })
    )
    registrar.rawInvoke<void>(
      'refresh-webview',
      (_event, ...args) => this.handleRefreshWebView(args[0] as string)
    )
    registrar.rawInvoke<void>('refresh-all-webviews', () => undefined)
    registrar.rawInvoke<void>('load-webview', () => undefined)
    registrar.rawInvoke<void>(
      'open-devtools',
      (_event, ...args) => this.handleOpenDevTools(args[0] as string)
    )

    registrar.invoke<MessageSendRequest, MessageSendResponse>(
      IPCChannel.MESSAGE_SEND,
      (data) => this.handleMessageSend(data)
    )
    registrar.invoke<MessageSendRequest, MessageSendResponse>(
      IPCChannel.MESSAGE_SEND_ALL,
      (data) => this.handleMessageSend({
        ...data,
        targetProviders: sessionManager.getActiveSessionIds()
      })
    )

    registrar.invoke<WebViewCreateRequest, WebViewCreateResponse>(
      IPCChannel.WEBVIEW_CREATE,
      (data) => this.handleWebViewCreate(data)
    )
    registrar.invoke<unknown, { success: boolean }>(IPCChannel.WEBVIEW_DESTROY, () => ({ success: true }))
    registrar.invoke<unknown, { success: boolean }>(IPCChannel.WEBVIEW_RELOAD, () => ({ success: true }))
    registrar.invoke<unknown, { success: boolean }>(IPCChannel.WEBVIEW_NAVIGATE, () => ({ success: true }))
    registrar.invoke<WebViewExecuteScriptRequest, WebViewExecuteScriptResponse>(
      IPCChannel.WEBVIEW_EXECUTE_SCRIPT,
      (data) => this.handleWebViewExecuteScript(data)
    )
    registrar.invoke<unknown, { success: boolean }>(IPCChannel.WEBVIEW_INSERT_CSS, () => ({ success: true }))
    registrar.invoke<{ webviewId: string; proxyRules: string; enabled: boolean }, { success: boolean; error?: string }>(
      IPCChannel.WEBVIEW_SET_PROXY,
      (data) => this.handleWebViewSetProxy(data)
    )

    registrar.invoke<{ providerId: string }, { success: boolean }>(
      IPCChannel.SESSION_CLEAR,
      async(data) => ({ success: await sessionManager.clearSession(data.providerId) })
    )
    registrar.invoke<{ providerId: string }, SessionCheckResponse>(
      IPCChannel.SESSION_CHECK,
      async(data) => {
        const cookieCount = await sessionManager.getCookieCount(data.providerId)
        return {
          hasCookies: cookieCount > 0,
          cookieCount
        }
      }
    )
  }
}
