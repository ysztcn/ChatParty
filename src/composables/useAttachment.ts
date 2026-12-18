import { logger } from '../utils/logger'
import { ref } from 'vue'
import { ElMessage } from 'element-plus'
import { useChatStore } from '../stores'
import { webViewClient } from '../services/webview/WebViewClient'
import { getFileUploadScript } from '../providers/scripts/upload'

export interface AttachedFile {
  name: string
  size: number
  mimeType: string
  base64: string
  isText: boolean
}

const TEXT_MIME_PREFIXES = ['text/', 'application/json', 'application/xml', 'application/javascript']
const MAX_INLINE_TEXT_FILE_SIZE = 50 * 1024

const isTextMimeType = (mimeType: string): boolean =>
  TEXT_MIME_PREFIXES.some((prefix) => mimeType.startsWith(prefix))

export const formatFileSize = (bytes: number): string => {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

const getLangFromMime = (mimeType: string): string => {
  const map: Record<string, string> = {
    'text/javascript': 'javascript',
    'text/typescript': 'typescript',
    'application/json': 'json',
    'text/xml': 'xml',
    'text/html': 'html',
    'text/css': 'css',
    'text/x-python': 'python',
    'text/x-java-source': 'java',
    'text/x-c': 'c',
    'text/x-c++src': 'cpp',
    'text/x-go': 'go',
    'text/x-rust': 'rust',
    'text/x-ruby': 'ruby',
    'text/x-php': 'php',
    'text/x-shellscript': 'bash',
    'text/x-sql': 'sql',
    'text/yaml': 'yaml'
  }
  return map[mimeType] || ''
}

/**
 * 文件选择、文本附件拼接与二进制上传
 */
export const useAttachment = () => {
  const chatStore = useChatStore()
  const attachedFiles = ref<AttachedFile[]>([])
  const fileInputRef = ref<HTMLInputElement | null>(null)

  const triggerFileSelect = async(): Promise<void> => {
    if (!window.electronAPI) return

    try {
      const result = await window.electronAPI.openFileDialog({ multiSelections: true })
      if (!result || result.canceled || !result.filePaths || result.filePaths.length === 0) return

      for (const filePath of result.filePaths) {
        const fileResult = await window.electronAPI.readFile({ filePath })
        if (!fileResult.success) continue

        const exists = attachedFiles.value.some((f) => f.name === fileResult.name)
        if (exists) continue

        attachedFiles.value.push({
          name: fileResult.name,
          size: fileResult.size,
          mimeType: fileResult.mimeType,
          base64: fileResult.base64,
          isText: isTextMimeType(fileResult.mimeType)
        })
      }
    } catch (error) {
      logger.error('File select error:', error)
      ElMessage.error('选择文件失败')
    }
  }

  const removeFile = (index: number): void => {
    attachedFiles.value.splice(index, 1)
  }

  const handleFileInputChange = (event: Event): void => {
    const input = event.target as HTMLInputElement
    if (!input.files) return

    for (const file of Array.from(input.files)) {
      const exists = attachedFiles.value.some((f) => f.name === file.name)
      if (exists) continue

      const reader = new FileReader()
      reader.onload = () => {
        const result = String(reader.result)
        attachedFiles.value.push({
          name: file.name,
          size: file.size,
          mimeType: file.type,
          base64: result.split(',')[1],
          isText: isTextMimeType(file.type)
        })
      }
      reader.readAsDataURL(file)
    }
    input.value = ''
  }

  const appendFileContentToMessage = (): void => {
    const textFiles = attachedFiles.value.filter((f) => f.isText && f.size < MAX_INLINE_TEXT_FILE_SIZE)
    textFiles.forEach((file) => {
      try {
        const bytes = Uint8Array.from(atob(file.base64), (c) => c.charCodeAt(0))
        const decoded = new TextDecoder('utf-8').decode(bytes)
        chatStore.currentMessage += `\n\n\`\`\`${getLangFromMime(file.mimeType)}:${file.name}\n${decoded}\n\`\`\``
      } catch {
        chatStore.currentMessage += `\n\n[附件: ${file.name} (${formatFileSize(file.size)})]`
      }
    })
  }

  const sendBinaryFilesToWebViews = async(): Promise<void> => {
    const filesToSend = attachedFiles.value
    const loggedIn = chatStore.loggedInProviders

    if (filesToSend.length === 0 || loggedIn.length === 0) return

    let successCount = 0
    let failCount = 0

    for (const provider of loggedIn) {
      for (const file of filesToSend) {
        try {
          const script = getFileUploadScript(provider.id, {
            name: file.name,
            mimeType: file.mimeType,
            base64: file.base64
          })
          await webViewClient.executeScript(provider.webviewId, script, {
            timeoutMessage: '文件上传脚本执行超时'
          })
          successCount++
        } catch (error) {
          logger.error(`Upload ${file.name} to ${provider.name} failed:`, error)
          failCount++
        }
      }
    }

    if (successCount > 0) {
      ElMessage.success(`${successCount} 个文件已发送到各AI${failCount > 0 ? `，${failCount} 个失败` : ''}`)
    } else if (failCount > 0) {
      ElMessage.warning('文件发送失败，请检查网站是否支持文件上传')
    }
  }

  return {
    attachedFiles,
    fileInputRef,
    triggerFileSelect,
    removeFile,
    handleFileInputChange,
    appendFileContentToMessage,
    sendBinaryFilesToWebViews,
    formatFileSize
  }
}
