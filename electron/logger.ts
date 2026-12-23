const LOG_PREFIX = '[ChatParty]'

const isDevelopment = process.env.NODE_ENV !== 'production'

/**
 * Electron 主进程日志工具
 */
export const logger = {
  debug(...args: unknown[]): void {
    if (isDevelopment) {
      console.log(LOG_PREFIX, ...args)
    }
  },
  info(...args: unknown[]): void {
    console.log(LOG_PREFIX, ...args)
  },
  warn(...args: unknown[]): void {
    console.warn(LOG_PREFIX, ...args)
  },
  error(...args: unknown[]): void {
    console.error(LOG_PREFIX, ...args)
  }
}
