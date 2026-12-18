import { logger } from '../logger'
import { dialog } from 'electron'
import { existsSync, readFileSync } from 'fs'
import { basename, extname } from 'path'
import { getFileUploadScript } from '../../src/providers/scripts/upload'
import type {
  FileOpenDialogRequest,
  FileReadRequest,
  FileReadResponse,
  FileUploadToWebViewRequest,
  FileUploadToWebViewResponse
} from '../../src/types/ipc'
import type { IpcModule, IpcModuleContext } from './types'

interface WebViewScriptExecutor {
  executeInWebViewContainer(webviewId: string, script: string): Promise<unknown>
}

const MIME_MAP: Record<string, string> = {
  '.txt': 'text/plain',
  '.md': 'text/markdown',
  '.csv': 'text/csv',
  '.json': 'application/json',
  '.xml': 'text/xml',
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.ts': 'text/typescript',
  '.jsx': 'text/javascript',
  '.tsx': 'text/typescript',
  '.css': 'text/css',
  '.scss': 'text/x-scss',
  '.py': 'text/x-python',
  '.java': 'text/x-java-source',
  '.c': 'text/x-c',
  '.cpp': 'text/x-c++src',
  '.h': 'text/x-chdr',
  '.go': 'text/x-go',
  '.rs': 'text/x-rust',
  '.rb': 'text/x-ruby',
  '.php': 'text/x-php',
  '.sh': 'text/x-shellscript',
  '.bat': 'text/x-bat',
  '.ps1': 'text/x-powershell',
  '.sql': 'text/x-sql',
  '.yaml': 'text/yaml',
  '.yml': 'text/yaml',
  '.toml': 'text/x-toml',
  '.ini': 'text/x-ini',
  '.env': 'text/plain',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.bmp': 'image/bmp',
  '.pdf': 'application/pdf',
  '.doc': 'application/msword',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.xls': 'application/vnd.ms-excel',
  '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  '.ppt': 'application/vnd.ms-powerpoint',
  '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  '.zip': 'application/zip',
  '.tar': 'application/x-tar',
  '.gz': 'application/gzip',
  '.rar': 'application/x-rar-compressed',
  '.7z': 'application/x-7z-compressed'
}

const getMimeType = (ext: string): string => MIME_MAP[ext] || 'application/octet-stream'

/**
 * 文件选择、读取与向 WebView 上传
 */
export class FileIpc implements IpcModule {
  private readonly context: IpcModuleContext

  private readonly webViewIpc: WebViewScriptExecutor

  constructor(context: IpcModuleContext, webViewIpc: WebViewScriptExecutor) {
    this.context = context
    this.webViewIpc = webViewIpc
  }

  register(): void {
    const { registrar, windowManager } = this.context

    registrar.rawInvoke<{ canceled: boolean; filePaths: string[] }>(
      'open-file-dialog',
      async(_event, ...args) => {
        const data = args[0] as FileOpenDialogRequest | undefined
        try {
          const mainWindow = windowManager.getMainWindow()
          const properties: Electron.OpenDialogOptions['properties'] = ['openFile']
          if (data?.multiSelections !== false) {
            properties.push('multiSelections')
          }
          const options: Electron.OpenDialogOptions = { properties, title: '选择要发送的文件' }
          if (data?.filters) options.filters = data.filters
          const result = mainWindow
            ? await dialog.showOpenDialog(mainWindow, options)
            : await dialog.showOpenDialog(options)
          return { canceled: result.canceled, filePaths: result.filePaths }
        } catch (error) {
          logger.error('[IPCHandler] Failed to open file dialog:', error)
          return { canceled: true, filePaths: [] }
        }
      }
    )

    registrar.rawInvoke<FileReadResponse>('file:read', async(_event, ...args) => {
      const data = args[0] as FileReadRequest
      try {
        const { filePath } = data
        if (!existsSync(filePath)) {
          return {
            success: false, name: '', size: 0, mimeType: '', base64: '', error: 'File not found'
          }
        }
        const buffer = readFileSync(filePath)
        const name = basename(filePath)
        const ext = extname(filePath).toLowerCase()
        const mimeType = getMimeType(ext)
        const base64 = buffer.toString('base64')
        return {
          success: true, name, size: buffer.length, mimeType, base64
        }
      } catch (error) {
        return {
          success: false,
          name: '',
          size: 0,
          mimeType: '',
          base64: '',
          error: error instanceof Error ? error.message : 'Unknown error'
        }
      }
    })

    registrar.rawInvoke<FileUploadToWebViewResponse>(
      'file:upload-to-webview',
      async(_event, ...args) => {
        const data = args[0] as FileUploadToWebViewRequest
        try {
          const { webviewId, providerId, file } = data
          const script = getFileUploadScript(providerId, file)
          await this.webViewIpc.executeInWebViewContainer(webviewId, script)
          return { success: true, providerId }
        } catch (error) {
          return {
            success: false,
            providerId: data.providerId,
            error: error instanceof Error ? error.message : 'Unknown error'
          }
        }
      }
    )
  }
}
