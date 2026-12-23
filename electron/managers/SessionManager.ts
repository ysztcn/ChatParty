/**
 * 会话管理器
 * 负责管理 AI 网站的分区会话；Chromium 的 persist: 分区是登录态唯一来源
 */

import { logger } from '../logger'
import { app, session, Session } from 'electron'
import type { Cookie, CookiesSetDetails } from 'electron'
import { promises as fs } from 'fs'
import { join } from 'path'
import { EventEmitter } from 'events'

// Mimo 登录态依赖无过期时间的会话 Cookie，Chromium 不会把会话 Cookie 写入磁盘；
// 补上过期时间后由 persist 分区持久化，避免应用重启后登录态丢失
const MIMO_SESSION_COOKIE_MAX_AGE_SECONDS = 30 * 24 * 60 * 60

// Grok会话统一UA：与主进程web-contents-created钩子、renderer注入保持一致
export const GROK_USER_AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'

// Gemini会话统一UA：伪装为Windows Chrome 134，与请求头、Client Hints、Emulation元数据保持一致
export const GEMINI_USER_AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36'

// Chrome 134的真实Sec-CH-UA格式：GREASE品牌为Not(A:Brand，顺序Not、Google Chrome、Chromium
export const GEMINI_SEC_CH_UA = '"Not(A:Brand";v="99", "Google Chrome";v="134", "Chromium";v="134"'
export const GEMINI_SEC_CH_UA_FULL_VERSION_LIST =
  '"Not(A:Brand";v="99.0.0.0", "Google Chrome";v="134.0.0.0", "Chromium";v="134.0.0.0"'

// Emulation.setUserAgentOverride使用的Client Hints元数据，与GEMINI_SEC_CH_UA完全对齐
export const GEMINI_USER_AGENT_METADATA = {
  brands: [
    { brand: 'Not(A:Brand', version: '99' },
    { brand: 'Google Chrome', version: '134' },
    { brand: 'Chromium', version: '134' }
  ],
  fullVersionList: [
    { brand: 'Not(A:Brand', version: '99.0.0.0' },
    { brand: 'Google Chrome', version: '134.0.0.0' },
    { brand: 'Chromium', version: '134.0.0.0' }
  ],
  fullVersion: '134.0.0.0',
  platform: 'Windows',
  platformVersion: '10.0.0',
  architecture: 'x86',
  bitness: '64',
  model: '',
  mobile: false,
  wow64: false
}

/**
 * 会话管理器类
 */
export class SessionManager extends EventEmitter {
  private electronSessions: Map<string, Session> = new Map()

  /**
   * 创建AI提供商会话
   */
  async createProviderSession(providerId: string, proxyRules?: string): Promise<Session> {
    if (this.electronSessions.has(providerId)) {
      return this.electronSessions.get(providerId)!
    }

    // 创建独立的持久化会话分区
    const partition = `persist:${providerId}`
    const electronSession = session.fromPartition(partition)

    // 配置会话
    await this.configureSession(electronSession, providerId)

    // 如果提供了代理配置，立即设置
    if (proxyRules) {
      await electronSession.setProxy({ proxyRules })
    }

    this.electronSessions.set(providerId, electronSession)
    this.emit('session-created', { providerId })
    return electronSession
  }

  /**
   * 配置会话
   * 针对Gemini添加特殊的请求头拦截和Cookie处理
   */
  private async configureSession(electronSession: Session, providerId: string): Promise<void> {
    // 设置用户代理
    const userAgent = this.getUserAgent(providerId)
    if (userAgent) {
      electronSession.setUserAgent(userAgent)
    }

    // 针对Gemini的特殊配置
    if (providerId === 'gemini') {
      this.configureGeminiSession(electronSession)
    }

    // Mimo 的会话 Cookie 持久化
    if (providerId === 'mimo') {
      this.configureMimoSession(electronSession)
    }

    // 针对Grok的配置：修正UA与Client Hints品牌不一致（会被Cloudflare Turnstile判定为自动化环境）
    if (providerId === 'grok') {
      this.configureCloudflareSession(electronSession, 'grok', [
        '*://grok.com/*',
        '*://*.grok.com/*',
        '*://x.ai/*',
        '*://*.x.ai/*',
        '*://challenges.cloudflare.com/*',
        '*://*.cloudflareclient.net/*'
      ])
    }

    // 设置权限处理
    electronSession.setPermissionRequestHandler((_webContents, permission, callback) => {
      // 允许必要的权限
      const allowedPermissions = ['notifications', 'clipboard-read', 'clipboard-write']
      callback(allowedPermissions.includes(permission))
    })

    // 设置证书验证
    electronSession.setCertificateVerifyProc((_request, callback) => {
      callback(0)
    })
  }

  /**
   * 配置Gemini会话的特殊设置
   * 只覆盖UA与Client Hints，保持与真实Chrome一致；
   * 强加Sec-Fetch、改写Cookie属性等异常行为会被Google判定为不安全客户端
   */
  private configureGeminiSession(electronSession: Session): void {
    const userAgent = GEMINI_USER_AGENT

    electronSession.webRequest.onBeforeSendHeaders(
      {
        urls: ['*://*.google.com/*', '*://*.googleusercontent.com/*', '*://gemini.google.com/*', '*://accounts.google.com/*']
      },
      (details, callback) => {
        // 大小写不敏感地覆盖既有头，避免键名不一致导致重复头
        const setHeader = (name: string, value: string): void => {
          const existing = Object.keys(details.requestHeaders).find((key) => key.toLowerCase() === name.toLowerCase())
          details.requestHeaders[existing || name] = value
        }
        const hasHeader = (name: string): boolean =>
          Object.keys(details.requestHeaders).some((key) => key.toLowerCase() === name.toLowerCase())

        setHeader('User-Agent', userAgent)
        setHeader('Sec-Ch-Ua', GEMINI_SEC_CH_UA)
        setHeader('Sec-Ch-Ua-Mobile', '?0')
        setHeader('Sec-Ch-Ua-Platform', '"Windows"')

        // 仅覆盖请求原本携带的扩展头，避免发送浏览器默认不会发送的头
        if (hasHeader('sec-ch-ua-full-version-list')) {
          setHeader('Sec-Ch-Ua-Full-Version-List', GEMINI_SEC_CH_UA_FULL_VERSION_LIST)
        }
        if (hasHeader('sec-ch-ua-full-version')) {
          setHeader('Sec-Ch-Ua-Full-Version', '"134.0.0.0"')
        }

        // 移除可能暴露Electron身份的请求头
        delete details.requestHeaders['X-Electron-Version']
        delete details.requestHeaders['X-Electron-Build']
        delete details.requestHeaders['X-DevTools-Request-Id']

        callback({ requestHeaders: details.requestHeaders })
      }
    )
  }

  /**
   * 配置Mimo会话：把站点写入的会话 Cookie 转为持久 Cookie
   */
  private configureMimoSession(electronSession: Session): void {
    electronSession.cookies.on('changed', (_event, cookie, _cause, removed) => {
      if (removed || !cookie.session) return
      this.persistMimoSessionCookie(electronSession, cookie)
    })
  }

  /**
   * 为会话 Cookie 补上过期时间并立即落盘
   */
  private async persistMimoSessionCookie(electronSession: Session, cookie: Cookie): Promise<void> {
    try {
      const domain = cookie.domain ?? ''
      const host = domain.replace(/^\./, '')
      if (!host) return

      const details: CookiesSetDetails = {
        url: `${cookie.secure ? 'https' : 'http'}://${host}${cookie.path || '/'}`,
        name: cookie.name,
        value: cookie.value,
        path: cookie.path || '/',
        secure: cookie.secure,
        httpOnly: cookie.httpOnly,
        sameSite: cookie.sameSite,
        expirationDate: Math.floor(Date.now() / 1000) + MIMO_SESSION_COOKIE_MAX_AGE_SECONDS
      }
      // domain 带前导点时是域 Cookie，不带时保持 host-only，避免扩大作用域
      if (domain.startsWith('.')) {
        details.domain = domain
      }

      await electronSession.cookies.set(details)
      await electronSession.cookies.flushStore()
    } catch (error) {
      logger.warn(`[SessionManager] Failed to persist Mimo session cookie ${cookie.domain ?? ''}:`, error)
    }
  }

  /**
   * 配置受 Cloudflare 保护的会话请求头
   * UA声称Chrome但Client Hints缺少Google Chrome品牌会被Cloudflare判定为自动化环境
   */
  private configureCloudflareSession(electronSession: Session, providerId: string, urls: string[]): void {
    const userAgent = this.getUserAgent(providerId) || ''
    const secChUa = '"Not_A Brand";v="8", "Chromium";v="120", "Google Chrome";v="120"'
    const secChUaFullVersionList = '"Not_A Brand";v="8.0.0.0", "Chromium";v="120.0.6099.291", "Google Chrome";v="120.0.6099.291"'

    electronSession.webRequest.onBeforeSendHeaders(
      { urls },
      (details, callback) => {
        // 大小写不敏感地覆盖既有头，避免键名不一致导致重复头
        const setHeader = (name: string, value: string): void => {
          const existing = Object.keys(details.requestHeaders).find((key) => key.toLowerCase() === name.toLowerCase())
          details.requestHeaders[existing || name] = value
        }
        const hasHeader = (name: string): boolean =>
          Object.keys(details.requestHeaders).some((key) => key.toLowerCase() === name.toLowerCase())

        setHeader('User-Agent', userAgent)
        setHeader('Sec-Ch-Ua', secChUa)
        setHeader('Sec-Ch-Ua-Mobile', '?0')
        setHeader('Sec-Ch-Ua-Platform', '"Windows"')

        // 仅覆盖请求原本携带的扩展头，避免发送浏览器默认不会发送的头
        if (hasHeader('sec-ch-ua-full-version-list')) {
          setHeader('Sec-Ch-Ua-Full-Version-List', secChUaFullVersionList)
        }

        callback({ requestHeaders: details.requestHeaders })
      }
    )
  }

  /**
   * 获取用户代理字符串
   * 针对Gemini使用更完善的UA伪装，包含Windows Chrome的完整标识
   */
  private getUserAgent(providerId: string): string | undefined {
    const userAgents: Record<string, string> = {
      kimi: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36',
      // Grok/Cloudflare要求会话内UA一致，须与webview实际UA（Windows Chrome/120）保持相同
      grok: GROK_USER_AGENT,
      deepseek: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36',
      doubao: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36',
      qwen: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36',
      // Gemini使用Windows Chrome UA，更不容易被识别为Electron
      gemini: GEMINI_USER_AGENT
    }

    return userAgents[providerId]
  }

  /**
   * 清除会话数据
   * 清除分区内的 Cookie 和存储，并顺手删除历史版本遗留的加密快照
   */
  async clearSession(providerId: string): Promise<boolean> {
    try {
      const electronSession = this.electronSessions.get(providerId)
        ?? session.fromPartition(`persist:${providerId}`)
      await electronSession.clearStorageData()

      await this.removeLegacySnapshot(providerId)

      this.electronSessions.delete(providerId)
      this.emit('session-cleared', { providerId })
      return true
    } catch (error) {
      logger.error(`Failed to clear session for ${providerId}:`, error)
      this.emit('session-clear-error', { providerId, error })
      return false
    }
  }

  /**
   * 删除旧版本留下的 .session 加密快照
   */
  private async removeLegacySnapshot(providerId: string): Promise<void> {
    const userData = app.getPath('userData')
    const legacyPaths = [
      join(userData, 'sessions', `${providerId}.session`),
      join(userData, 'dev-sessions', `${providerId}.session`)
    ]

    await Promise.all(legacyPaths.map(async(legacyPath) => {
      try {
        await fs.unlink(legacyPath)
      } catch {
        // 旧快照不存在时忽略
      }
    }))
  }

  /**
   * 一次性清理旧版本的会话快照目录和密钥
   * 应用启动时调用
   */
  async cleanupLegacySessionFiles(): Promise<void> {
    const userData = app.getPath('userData')
    const targets = [
      join(userData, 'sessions'),
      join(userData, 'dev-sessions'),
      join(userData, 'session.key'),
      join(userData, 'dev-session.key')
    ]

    await Promise.all(targets.map(async(target) => {
      try {
        await fs.rm(target, { recursive: true, force: true })
      } catch (error) {
        logger.warn(`[SessionManager] Failed to remove legacy file ${target}:`, error)
      }
    }))
  }

  /**
   * 获取分区中的 Cookie 数量
   */
  async getCookieCount(providerId: string): Promise<number> {
    const electronSession = this.electronSessions.get(providerId)
      ?? session.fromPartition(`persist:${providerId}`)
    const cookies = await electronSession.cookies.get({})
    return cookies.length
  }

  /**
   * 获取Electron会话
   */
  getElectronSession(providerId: string): Session | null {
    return this.electronSessions.get(providerId) || null
  }

  /**
   * 获取会话（兼容性方法，与getElectronSession相同）
   */
  getSession(providerId: string): Session | null {
    return this.getElectronSession(providerId)
  }

  /**
   * 获取所有已创建的会话ID
   */
  getAllSessionIds(): string[] {
    return Array.from(this.electronSessions.keys())
  }

  /**
   * 获取活跃会话ID
   * 分区会话创建后即视为活跃，登录状态由渲染进程检测
   */
  getActiveSessionIds(): string[] {
    return this.getAllSessionIds()
  }

  /**
   * 销毁会话管理器
   */
  async destroy(): Promise<void> {
    this.electronSessions.clear()
    this.removeAllListeners()
    this.emit('session-manager-destroyed')
  }
}
