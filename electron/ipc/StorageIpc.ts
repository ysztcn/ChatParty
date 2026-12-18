import { app } from 'electron'
import os from 'os'
import {
  existsSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
  unlinkSync,
  readdirSync,
  renameSync
} from 'fs'
import { join } from 'path'
import {
  IPCChannel,
  type ErrorReportRequest,
  type PerformanceMetricsResponse,
  type SettingsRequest,
  type SettingsResponse,
  type StorageRequest,
  type StorageResponse
} from '../../src/types/ipc'
import type { IpcModule, IpcModuleContext } from './types'

const STORAGE_VERSION = 1

interface StorageFile {
  version: number
  values: Record<string, unknown>
}

const isRecordValue = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

/**
 * 本地存储、设置、性能指标与错误报告
 */
export class StorageIpc implements IpcModule {
  private readonly context: IpcModuleContext

  constructor(context: IpcModuleContext) {
    this.context = context
  }

  private getStorageDir(): string {
    const dir = join(app.getPath('userData'), 'app-storage')
    if (!existsSync(dir)) {
      mkdirSync(dir, { recursive: true })
    }
    return dir
  }

  /**
   * 读取存储文件
   * 兼容旧版扁平对象格式；解析失败直接抛出，由调用方返回错误
   */
  private readStorageFile(filePath: string): StorageFile {
    if (!existsSync(filePath)) {
      return { version: STORAGE_VERSION, values: {} }
    }

    const parsed: unknown = JSON.parse(readFileSync(filePath, 'utf-8'))

    if (isRecordValue(parsed) && isRecordValue(parsed.values)) {
      return {
        version: typeof parsed.version === 'number' ? parsed.version : STORAGE_VERSION,
        values: parsed.values
      }
    }

    return {
      version: STORAGE_VERSION,
      values: isRecordValue(parsed) ? parsed : {}
    }
  }

  /**
   * 原子写入存储文件，避免进程中断留下半截 JSON
   */
  private writeStorageFile(filePath: string, data: StorageFile): void {
    const tempPath = `${filePath}.${process.pid}.${Date.now()}.tmp`

    try {
      writeFileSync(tempPath, JSON.stringify(data, null, 2), 'utf-8')
      renameSync(tempPath, filePath)
    } catch (error) {
      try {
        if (existsSync(tempPath)) unlinkSync(tempPath)
      } catch {
        // 清理临时文件失败时保留原始错误
      }
      throw error
    }
  }

  private async handleStorageGet(data: StorageRequest): Promise<StorageResponse> {
    try {
      const namespace = data.namespace || 'default'
      const filePath = join(this.getStorageDir(), `${namespace}.json`)
      const { version, values } = this.readStorageFile(filePath)

      return {
        value: data.key ? (values[data.key] ?? null) : values,
        success: true,
        version
      }
    } catch (error) {
      return { success: false, error: error instanceof Error ? error.message : 'Unknown error' }
    }
  }

  private async handleStorageSet(data: StorageRequest): Promise<StorageResponse> {
    try {
      const namespace = data.namespace || 'default'
      const filePath = join(this.getStorageDir(), `${namespace}.json`)
      const file = this.readStorageFile(filePath)

      if (data.key) {
        file.values[data.key] = data.value
      } else if (isRecordValue(data.value)) {
        Object.assign(file.values, data.value)
      } else {
        throw new Error('storage:set 需要 key 或对象类型的 value')
      }

      this.writeStorageFile(filePath, file)
      return { success: true, version: file.version }
    } catch (error) {
      return { success: false, error: error instanceof Error ? error.message : 'Unknown error' }
    }
  }

  private async handleStorageDelete(data: StorageRequest): Promise<StorageResponse> {
    try {
      const namespace = data.namespace || 'default'
      const filePath = join(this.getStorageDir(), `${namespace}.json`)

      if (!existsSync(filePath)) {
        return { success: true }
      }

      if (data.key) {
        const file = this.readStorageFile(filePath)
        delete file.values[data.key]
        this.writeStorageFile(filePath, file)
        return { success: true, version: file.version }
      }

      unlinkSync(filePath)
      return { success: true }
    } catch (error) {
      return { success: false, error: error instanceof Error ? error.message : 'Unknown error' }
    }
  }

  private async handleStorageClear(data: { namespace?: string }): Promise<StorageResponse> {
    try {
      const storageDir = this.getStorageDir()
      if (data.namespace) {
        const filePath = join(storageDir, `${data.namespace}.json`)
        if (existsSync(filePath)) unlinkSync(filePath)
      } else {
        const files = readdirSync(storageDir)
        for (const file of files) {
          if (file.endsWith('.json')) unlinkSync(join(storageDir, file))
        }
      }
      return { success: true }
    } catch (error) {
      return { success: false, error: error instanceof Error ? error.message : 'Unknown error' }
    }
  }

  private async handleSettingsGet(_data: SettingsRequest): Promise<SettingsResponse> {
    return {
      settings: {},
      success: true
    }
  }

  private async handleSettingsSet(_data: SettingsRequest): Promise<SettingsResponse> {
    return {
      success: true
    }
  }

  private async handleSettingsReset(_data: { section?: string }): Promise<SettingsResponse> {
    return {
      success: true
    }
  }

  private async handlePerformanceGetMetrics(): Promise<PerformanceMetricsResponse> {
    const metrics: Electron.ProcessMetric[] = app.getAppMetrics()

    return {
      cpu: {
        usage: metrics.reduce(
          (sum: number, metric: Electron.ProcessMetric) => sum + (metric.cpu?.percentCPUUsage || 0),
          0
        ),
        timestamp: new Date()
      },
      memory: {
        used: metrics.reduce(
          (sum: number, metric: Electron.ProcessMetric) => sum + (metric.memory?.workingSetSize || 0),
          0
        ),
        total: os.totalmem(),
        percentage: 0,
        timestamp: new Date()
      },
      webviews: {}
    }
  }

  register(): void {
    const { registrar } = this.context

    registrar.invoke<StorageRequest, StorageResponse>(
      IPCChannel.STORAGE_GET,
      (data) => this.handleStorageGet(data)
    )
    registrar.invoke<StorageRequest, StorageResponse>(
      IPCChannel.STORAGE_SET,
      (data) => this.handleStorageSet(data)
    )
    registrar.invoke<StorageRequest, StorageResponse>(
      IPCChannel.STORAGE_DELETE,
      (data) => this.handleStorageDelete(data)
    )
    registrar.invoke<{ namespace?: string }, StorageResponse>(
      IPCChannel.STORAGE_CLEAR,
      (data) => this.handleStorageClear(data)
    )

    registrar.invoke<SettingsRequest, SettingsResponse>(
      IPCChannel.SETTINGS_GET,
      (data) => this.handleSettingsGet(data)
    )
    registrar.invoke<SettingsRequest, SettingsResponse>(
      IPCChannel.SETTINGS_SET,
      (data) => this.handleSettingsSet(data)
    )
    registrar.invoke<{ section?: string }, SettingsResponse>(
      IPCChannel.SETTINGS_RESET,
      (data) => this.handleSettingsReset(data)
    )

    registrar.invoke<unknown, PerformanceMetricsResponse>(
      IPCChannel.PERFORMANCE_GET_METRICS,
      () => this.handlePerformanceGetMetrics()
    )

    registrar.send<ErrorReportRequest>(IPCChannel.ERROR_REPORT, (data) => {
      registrar.log('Error reported:', data)
      registrar.emit('error-reported', data)
    })

    registrar.send<{ messageId: string; providerId: string; content: string }>(
      IPCChannel.MESSAGE_RECEIVED,
      (data) => {
        registrar.emit('message-received', data)
      }
    )

    registrar.send<{ messageId: string; providerId: string; error: string }>(
      IPCChannel.MESSAGE_ERROR,
      (data) => {
        registrar.emit('message-error', data)
      }
    )
  }
}
