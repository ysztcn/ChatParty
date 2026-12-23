/**
 * 配置持久化
 * 主进程 app-storage 的 config.json 是权威存储；首次启动时从 localStorage 一次性迁移
 */

import { logger } from './logger'

interface ConfigStorageResponse {
  success: boolean
  value?: unknown
  error?: string
}

const CONFIG_NAMESPACE = 'config'
const META_NAMESPACE = 'meta'
const MIGRATION_KEY = 'configMigratedV1'
const FLUSH_DELAY = 200

let cache: Record<string, unknown> = {}
let initialized = false
let useAppStorage = false

const pendingKeys = new Set<string>()
let flushTimer: ReturnType<typeof setTimeout> | null = null

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const readLegacyValue = <T>(key: string): T | undefined => {
  try {
    const raw = localStorage.getItem(key)
    if (raw === null) return undefined
    return JSON.parse(raw) as T
  } catch {
    return undefined
  }
}

const collectLegacyValues = (target: Record<string, unknown>): void => {
  for (let index = 0; index < localStorage.length; index += 1) {
    const key = localStorage.key(index)
    if (!key || key in target) continue

    const raw = localStorage.getItem(key)
    if (raw === null) continue

    try {
      target[key] = JSON.parse(raw)
    } catch {
      // 不是 JSON 的旧数据保持原样
      target[key] = raw
    }
  }
}

/**
 * 初始化配置存储：加载 JSON，首次启动迁移 localStorage
 */
export const initializeConfigStorage = async(): Promise<void> => {
  if (initialized) return

  if (!window.electronAPI) {
    initialized = true
    return
  }

  try {
    const configResponse = await window.electronAPI.getStorage({ namespace: CONFIG_NAMESPACE })
    if (!configResponse.success) {
      throw new Error(configResponse.error || '读取配置失败')
    }

    const hasStoredConfig = isRecord(configResponse.value)
    const stored: Record<string, unknown> = hasStoredConfig && isRecord(configResponse.value)
      ? { ...configResponse.value }
      : {}

    const metaResponse = await window.electronAPI.getStorage({ namespace: META_NAMESPACE })
    const meta = metaResponse.success && isRecord(metaResponse.value)
      ? metaResponse.value
      : {}

    // 标记缺失或配置文件被删除时，从 localStorage 重新迁一次
    if (meta[MIGRATION_KEY] !== true || !hasStoredConfig) {
      collectLegacyValues(stored)

      const configWrite = await window.electronAPI.setStorage({
        namespace: CONFIG_NAMESPACE,
        value: stored
      })
      if (!configWrite.success) {
        throw new Error(configWrite.error || '迁移配置失败')
      }

      const metaWrite = await window.electronAPI.setStorage({
        namespace: META_NAMESPACE,
        key: MIGRATION_KEY,
        value: true
      })
      if (!metaWrite.success) {
        throw new Error(metaWrite.error || '写入迁移标记失败')
      }
    }

    cache = stored
    useAppStorage = true
  } catch (error) {
    logger.error('初始化配置存储失败，回退到 localStorage:', error)
    collectLegacyValues(cache)
    useAppStorage = false
  } finally {
    initialized = true
  }
}

/**
 * 读取配置项
 */
export const getConfigValue = <T>(key: string, fallback: T): T => {
  if (key in cache) {
    return cache[key] as T
  }

  const legacy = readLegacyValue<T>(key)
  return legacy === undefined ? fallback : legacy
}

const flushConfig = (): void => {
  flushTimer = null

  if (!useAppStorage || !window.electronAPI || pendingKeys.size === 0) return

  const payload: Record<string, unknown> = {}
  pendingKeys.forEach((key) => {
    if (cache[key] !== undefined) {
      payload[key] = cache[key]
    }
  })
  pendingKeys.clear()

  if (Object.keys(payload).length === 0) return

  const restorePending = (): void => {
    Object.keys(payload).forEach((key) => pendingKeys.add(key))
  }

  window.electronAPI.setStorage({ namespace: CONFIG_NAMESPACE, value: payload })
    .then((response: ConfigStorageResponse) => {
      if (!response.success) {
        logger.error('保存配置失败:', response.error)
        restorePending()
      }
    })
    .catch((error: unknown) => {
      logger.error('保存配置失败:', error)
      restorePending()
    })
}

/**
 * 立即写入尚未落盘的配置
 */
export const flushConfigStorage = (): void => {
  if (flushTimer) {
    clearTimeout(flushTimer)
    flushTimer = null
  }
  flushConfig()
}

/**
 * 写入配置项
 */
export const setConfigValue = (key: string, value: unknown): void => {
  // 先做 JSON 序列化，去掉 Vue 响应式 Proxy 等无法通过 IPC 结构化克隆的值
  const serialized = JSON.stringify(value)
  const normalized: unknown = serialized === undefined ? undefined : JSON.parse(serialized)
  cache[key] = normalized

  if (!useAppStorage || !window.electronAPI) {
    try {
      localStorage.setItem(key, serialized ?? 'undefined')
    } catch (error) {
      logger.error(`保存配置 ${key} 失败:`, error)
    }
    return
  }

  pendingKeys.add(key)
  if (flushTimer) clearTimeout(flushTimer)
  flushTimer = setTimeout(flushConfig, FLUSH_DELAY)
}

if (typeof window !== 'undefined') {
  window.addEventListener('pagehide', flushConfigStorage)
  window.addEventListener('beforeunload', flushConfigStorage)
}
