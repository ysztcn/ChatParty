import { logger } from './logger'
import { app, BrowserWindow, ipcMain } from 'electron'
import { WindowManager } from './managers/WindowManager'
import {
  SessionManager, GROK_USER_AGENT, GEMINI_USER_AGENT, GEMINI_USER_AGENT_METADATA
} from './managers/SessionManager'
import { IPCHandler } from './managers/IPCHandler'

/**
 * Emulation.setUserAgentOverride的Client Hints元数据
 */
interface UserAgentMetadata {
  brands: Array<{ brand: string; version: string }>
  fullVersionList: Array<{ brand: string; version: string }>
  fullVersion: string
  platform: string
  platformVersion: string
  architecture: string
  bitness: string
  model: string
  mobile: boolean
  wow64: boolean
}

interface StartupTimingPayload {
  label?: string
  elapsedMs?: number
}

/**
 * 配置Electron命令行开关
 * 解决Gemini登录的Cookie和第三方Cookie拦截问题
 */
function configureCommandLineSwitches(): void {
  // 禁用第三方Cookie拦截与SameSite默认限制 - 解决Google/Grok登录的Cookie问题
  // 注意：Chromium对重复的disable-features开关取最后一次的值，必须合并为一次调用
  app.commandLine.appendSwitch(
    'disable-features',
    'ThirdPartyCookieBlocking,SameSiteByDefaultCookies,CookiesWithoutSameSiteMustBeSecure'
  )

  // 禁用站点隔离试验 - 减少跨域限制
  app.commandLine.appendSwitch('disable-site-isolation-trials')

  // 本地代理对HTTP/2多路复用处理有缺陷（WINDOW_UPDATE invalid stream导致响应流损坏、字体等资源下载不完整），
  // 降级到HTTP/1.1保证资源完整性
  app.commandLine.appendSwitch('disable-http2')
}

// 在应用ready之前配置命令行开关
configureCommandLineSwitches()

// webview guest创建时（文档生成前）统一UA，确保navigator.userAgent（含iframe）与会话UA一致
// webContents.setUserAgent只作用于网络请求头，renderer端navigator须用Emulation覆盖
app.on('web-contents-created', (_event, webContents) => {
  if (webContents.getType() !== 'webview') return

  const sessionUA = webContents.session.getUserAgent()
  let overrideUA: string
  let userAgentMetadata: UserAgentMetadata | undefined

  if (sessionUA === GROK_USER_AGENT) {
    overrideUA = GROK_USER_AGENT
    userAgentMetadata = {
      brands: [
        { brand: 'Not_A Brand', version: '8' },
        { brand: 'Chromium', version: '120' },
        { brand: 'Google Chrome', version: '120' }
      ],
      fullVersionList: [
        { brand: 'Not_A Brand', version: '8.0.0.0' },
        { brand: 'Chromium', version: '120.0.6099.291' },
        { brand: 'Google Chrome', version: '120.0.6099.291' }
      ],
      fullVersion: '120.0.6099.291',
      platform: 'Windows',
      platformVersion: '10.0.0',
      architecture: 'x86',
      bitness: '64',
      model: '',
      mobile: false,
      wow64: false
    }
  } else if (sessionUA === GEMINI_USER_AGENT) {
    overrideUA = GEMINI_USER_AGENT
    userAgentMetadata = GEMINI_USER_AGENT_METADATA
  } else {
    return
  }

  try {
    webContents.debugger.attach('1.3')
  } catch (error) {
    logger.error('[Main] Failed to attach debugger for UA override:', error)
    return
  }

  const applyUserAgentOverride = (): void => {
    webContents.debugger
      .sendCommand('Emulation.setUserAgentOverride', {
        userAgent: overrideUA,
        platform: 'Windows',
        userAgentMetadata
      })
      .catch((error) => logger.error('[Main] Failed to apply UA override:', error))
  }

  // 首次导航前renderer可能尚未创建，did-navigate时补发
  applyUserAgentOverride()
  webContents.on('did-navigate', applyUserAgentOverride)
})

/**
 * 应用管理器实例
 */
let windowManager: WindowManager | null = null
let sessionManager: SessionManager | null = null
let ipcHandler: IPCHandler | null = null

/**
 * 初始化应用
 */
async function initializeApp(): Promise<void> {
  try {
    // 创建管理器实例
    windowManager = new WindowManager()
    sessionManager = new SessionManager()
    ipcHandler = new IPCHandler(windowManager, sessionManager)

    // 清理旧版本的加密快照目录和密钥（快照子系统已移除）
    sessionManager.cleanupLegacySessionFiles().catch((error) => {
      logger.warn('[Startup] Failed to cleanup legacy session files:', error)
    })

    // 创建主窗口
    const mainWindow = await windowManager.createMainWindow()
    logger.info(`[Startup] main window created at ${Math.round(process.uptime() * 1000)}ms`)

    // 开发环境按需打开 DevTools（默认关闭，避免拖慢启动）
    if (process.env.NODE_ENV === 'development' && process.env.OPEN_DEVTOOLS === '1') {
      mainWindow.webContents.openDevTools()
    }

    // 设置事件监听
    setupEventListeners()
  } catch (error) {
    logger.error('Failed to initialize application:', error)
    app.quit()
  }
}

/**
 * 设置事件监听器
 */
function setupEventListeners(): void {
  if (!windowManager || !sessionManager || !ipcHandler) return

  // IPC处理器事件
  ipcHandler.on('error-reported', (error) => {
    logger.error('Error reported from renderer:', error)
  })
}

/**
 * 应用准备就绪时初始化
 */
ipcMain.on('startup-timing', (_event, payload: StartupTimingPayload) => {
  if (!payload || typeof payload.label !== 'string') return
  const rendererMs = Math.round(payload.elapsedMs ?? 0)
  logger.info(
    `[Startup] ${payload.label}: ${Math.round(process.uptime() * 1000)}ms`
    + ` (renderer ${rendererMs}ms)`
  )
})

ipcMain.on('renderer-runtime-error', (_event, payload: { message?: string; stack?: string }) => {
  logger.error(`[RendererError] ${payload?.message ?? 'unknown'}\n${payload?.stack ?? ''}`)
})

app.whenReady().then(() => {
  logger.info(`[Startup] app ready at ${Math.round(process.uptime() * 1000)}ms`)
  initializeApp()
  app.on('activate', async() => {
    // 在 macOS 上，当点击 dock 图标并且没有其他窗口打开时，
    // 通常在应用程序中重新创建一个窗口。
    if (BrowserWindow.getAllWindows().length === 0) {
      if (windowManager) {
        await windowManager.createMainWindow()
      }
    }
  })
})

/**
 * 当所有窗口都被关闭时退出应用
 */
app.on('window-all-closed', () => {
  // 在 macOS 上，除非用户用 Cmd + Q 确定地退出，
  // 否则绝大部分应用及其菜单栏会保持激活。
  if (process.platform !== 'darwin') {
    app.quit()
  }
})

/**
 * 应用即将退出时的清理工作
 */
app.on('before-quit', async() => {
  try {
    // 保存所有会话
    if (sessionManager) {
      await sessionManager.destroy()
    }

    // 销毁IPC处理器
    if (ipcHandler) {
      ipcHandler.destroy()
    }

    // 销毁所有窗口
    if (windowManager) {
      windowManager.destroyAllWindows()
    }
  } catch (error) {
    logger.error('Error during cleanup:', error)
  }
})

// 处理未捕获的异常
process.on('uncaughtException', (error) => {
  logger.error('Uncaught Exception:', error)
  app.quit()
})

process.on('unhandledRejection', (reason, promise) => {
  logger.error('Unhandled Rejection at:', promise, 'reason:', reason)
  app.quit()
})
