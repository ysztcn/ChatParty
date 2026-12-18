/**
 * Electron API 全局类型声明
 */

import type { ElectronAPI } from './types/ipc'

declare global {
  interface Window {
    electronAPI: ElectronAPI
  }
}

export {}
