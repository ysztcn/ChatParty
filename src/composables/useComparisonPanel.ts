import { ref, computed } from 'vue'
import { ElMessage } from 'element-plus'
import { useChatStore } from '../stores'
import { collectComparisonResponses } from '../services/ComparisonService'
import type { ComparisonResponse as ResponseData } from '../services/ComparisonService'
import { renderMarkdown } from '../utils/markdown'

/**
 * 对比面板的回答收集、展示与导出状态
 */
export const useComparisonPanel = () => {
  const chatStore = useChatStore()

  const responses = ref<ResponseData[]>([])
  const isCollecting = ref(false)
  const collectProgress = ref(0)
  const collectMessage = ref('')
  const lastQuery = ref('')
  const viewMode = ref<'card' | 'table' | 'diff'>('card')
  const diffLeft = ref('')
  const diffRight = ref('')
  const fullContentVisible = ref(false)
  const fullContentTitle = ref('')
  const fullContentHtml = ref('')

  const loggedInProviders = computed(() => chatStore.providers.filter((p) => p.isLoggedIn))

  const getIcon = (id: string): string => responses.value.find((r) => r.providerId === id)?.icon || ''
  const getName = (id: string): string => responses.value.find((r) => r.providerId === id)?.providerName || ''
  const getContent = (id: string): string => responses.value.find((r) => r.providerId === id)?.content || ''

  const openFullContent = (resp: ResponseData): void => {
    fullContentTitle.value = `${resp.providerName} - 完整回答`
    fullContentHtml.value = renderMarkdown(resp.content, '<span class="empty-text">无内容</span>')
    fullContentVisible.value = true
  }

  /** 复制内容到剪贴板 */
  const handleCopyContent = async(content: string, providerName?: string): Promise<void> => {
    try {
      await navigator.clipboard.writeText(content)
      ElMessage.success(`${providerName ? `${providerName}的` : ''}回答已复制到剪贴板`)
    } catch {
      const textarea = document.createElement('textarea')
      textarea.value = content
      textarea.style.position = 'fixed'
      textarea.style.opacity = '0'
      document.body.appendChild(textarea)
      textarea.select()
      document.execCommand('copy')
      document.body.removeChild(textarea)
      ElMessage.success(`${providerName ? `${providerName}的` : ''}回答已复制到剪贴板`)
    }
  }

  /** 跳转到对应模型的对话卡片 */
  const handleGoToModel = (providerId: string): void => {
    const cardElement = document.querySelector(`[data-provider-id="${providerId}"]`)
    if (cardElement) {
      cardElement.scrollIntoView({ behavior: 'smooth', block: 'center' })
      cardElement.classList.add('highlight-flash')
      setTimeout(() => cardElement.classList.remove('highlight-flash'), 2000)
    }
  }

  /** 收集各模型回答 */
  const handleCollect = async(): Promise<void> => {
    const providers = loggedInProviders.value
    if (providers.length < 2) {
      ElMessage.warning('至少需要2个已登录的模型')
      return
    }

    isCollecting.value = true
    collectProgress.value = 0
    collectMessage.value = '正在收集各模型回答...'
    responses.value = []

    // 获取最近发送的消息
    lastQuery.value = chatStore.currentMessage || ''

    await collectComparisonResponses(providers, {
      onProviderStart: (provider) => {
        collectMessage.value = `正在收集 ${provider.name} 的回答...`
      },
      onResponse: (response, progress) => {
        responses.value.push(response)
        collectProgress.value = progress
      }
    })

    // 设置diff默认值
    if (responses.value.length >= 2) {
      diffLeft.value = responses.value[0].providerId
      diffRight.value = responses.value[1].providerId
    }

    isCollecting.value = false
    collectMessage.value = ''

    const successCount = responses.value.filter((r) => r.success).length
    if (successCount > 0) {
      ElMessage.success(`成功收集 ${successCount}/${providers.length} 个模型的回答`)
    } else {
      ElMessage.warning('未能获取任何模型的回答')
    }
  }

  const handleExport = (): void => {
    if (responses.value.length === 0) return
    const content = responses.value
      .map((r) => `## ${r.providerName}\n\n${r.content}`)
      .join('\n\n---\n\n')
    const header = `# 多模型回答对比\n\n**问题**: ${lastQuery.value}\n**时间**: ${new Date().toLocaleString()}\n\n---\n\n`
    const blob = new Blob([header + content], { type: 'text/markdown' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `comparison_${Date.now()}.md`
    a.click()
    URL.revokeObjectURL(url)
  }

  const handleClear = (): void => {
    responses.value = []
    lastQuery.value = ''
  }

  return {
    responses,
    isCollecting,
    collectProgress,
    collectMessage,
    lastQuery,
    viewMode,
    diffLeft,
    diffRight,
    fullContentVisible,
    fullContentTitle,
    fullContentHtml,
    loggedInProviders,
    getIcon,
    getName,
    getContent,
    openFullContent,
    handleCopyContent,
    handleGoToModel,
    handleCollect,
    handleExport,
    handleClear
  }
}
