const LOG_PREFIX = '[ChatParty]'

/**
 * 渲染进程日志工具
 * debug/info 仅在开发环境输出，warn/error 始终输出
 */
export const logger = {
  debug(...args: unknown[]): void {
    if (import.meta.env.DEV) {
      console.debug(LOG_PREFIX, ...args)
    }
  },
  info(...args: unknown[]): void {
    if (import.meta.env.DEV) {
      console.info(LOG_PREFIX, ...args)
    }
  },
  warn(...args: unknown[]): void {
    console.warn(LOG_PREFIX, ...args)
  },
  error(...args: unknown[]): void {
    console.error(LOG_PREFIX, ...args)
  }
}
