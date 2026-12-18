import { ref, computed, reactive } from 'vue'
import { ElMessage } from 'element-plus'
import { useChatStore } from '../stores'
import { useDiscussionStore } from '../stores/discussion'
import { discussionService } from '../services/DiscussionService'
import type { AIProvider } from '@/types'
import type { DiscussionMode, DiscussionUtterance } from '../types/discussion'

/**
 * 讨论面板的配置、进度与交互逻辑
 */
export const useDiscussionPanel = () => {
  const chatStore = useChatStore()
  const discussionStore = useDiscussionStore()

  const discussionTopic = ref('')

  const localConfig = reactive({
    mode: 'sequential' as DiscussionMode,
    maxRounds: 2,
    participantIds: [] as string[]
  })

  const loggedInProviders = computed(() => chatStore.providers.filter((p) => p.isLoggedIn))

  const discussionProgress = computed(() => {
    if (!discussionStore.session) return 0
    const { currentRound, currentSpeakerIndex } = discussionStore.session
    const totalParticipants = discussionStore.session.config.participantIds.length
    const { maxRounds } = discussionStore.session.config
    if (totalParticipants === 0) return 0
    const total = maxRounds * totalParticipants
    const current = (currentRound - 1) * totalParticipants + currentSpeakerIndex + 1
    return Math.min(Math.round((current / total) * 100), 100)
  })

  /** 判断是否是新一轮的第一条发言 */
  const isFirstInRound = (utterance: DiscussionUtterance): boolean => {
    const all = discussionStore.allUtterances
    const idx = all.indexOf(utterance)
    if (idx === 0) return true
    const participantCount = discussionStore.session?.config.participantIds.length || 1
    return idx % participantCount === 0
  }

  /** 获取发言所在轮次 */
  const getRoundNumber = (utterance: DiscussionUtterance): number => {
    const all = discussionStore.allUtterances
    const idx = all.indexOf(utterance)
    const participantCount = discussionStore.session?.config.participantIds.length || 1
    return Math.floor(idx / participantCount) + 1
  }

  const toggleParticipant = (providerId: string, checked: boolean): void => {
    if (checked) {
      if (!localConfig.participantIds.includes(providerId)) {
        localConfig.participantIds.push(providerId)
      }
    } else {
      localConfig.participantIds = localConfig.participantIds.filter((id) => id !== providerId)
    }
  }

  const getProviderIcon = (id: string): string =>
    chatStore.providers.find((p) => p.id === id)?.icon || ''

  const handleIconError = (e: Event): void => {
    const img = e.target as HTMLImageElement
    img.style.display = 'none'
  }

  /** 复制内容到剪贴板 */
  const handleCopyContent = async(content: string): Promise<void> => {
    try {
      await navigator.clipboard.writeText(content)
      ElMessage.success('已复制到剪贴板')
    } catch {
      const textarea = document.createElement('textarea')
      textarea.value = content
      textarea.style.position = 'fixed'
      textarea.style.opacity = '0'
      document.body.appendChild(textarea)
      textarea.select()
      document.execCommand('copy')
      document.body.removeChild(textarea)
      ElMessage.success('已复制到剪贴板')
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

  const handleStartDiscussion = (): void => {
    if (localConfig.participantIds.length < 2) {
      ElMessage.warning('请选择至少2个模型参与讨论')
      return
    }
    if (!discussionTopic.value.trim()) {
      ElMessage.warning('请输入讨论话题')
      return
    }

    const providers = localConfig.participantIds
      .map((id) => chatStore.providers.find((p) => p.id === id))
      .filter((provider): provider is AIProvider => Boolean(provider))

    discussionService.startDiscussion(
      discussionTopic.value.trim(),
      providers,
      localConfig.mode,
      localConfig.maxRounds
    )
  }

  const handleStop = (): void => {
    discussionService.stopDiscussion()
  }

  const handleNewDiscussion = (): void => {
    discussionStore.clearSession()
  }

  const showConfigPanel = computed(() => {
    if (discussionStore.isRunning) return false
    const status = discussionStore.session?.status
    return (
      !discussionStore.session
      || status === 'idle'
      || status === 'completed'
      || status === 'paused'
      || status === 'error'
    )
  })

  const handleExportDiscussion = (): void => {
    if (!discussionStore.session) return
    const content = discussionStore.allUtterances
      .map((u) => `## ${u.providerName} (第${u.order}位发言)\n\n${u.content}`)
      .join('\n\n---\n\n')
    const headerLines = [
      '# 多模型讨论记录',
      '',
      `**问题**: ${discussionStore.session.originalQuery}`,
      `**模式**: ${discussionStore.session.config.mode}`,
      `**轮次**: ${discussionStore.session.config.maxRounds}`,
      '',
      '---',
      ''
    ]
    const blob = new Blob([`${headerLines.join('\n')}\n${content}`], { type: 'text/markdown' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `discussion_${Date.now()}.md`
    a.click()
    URL.revokeObjectURL(url)
  }

  const startDiscussion = (query: string): void => {
    discussionTopic.value = query
    handleStartDiscussion()
  }

  return {
    discussionTopic,
    localConfig,
    loggedInProviders,
    discussionProgress,
    showConfigPanel,
    isFirstInRound,
    getRoundNumber,
    toggleParticipant,
    getProviderIcon,
    handleIconError,
    handleCopyContent,
    handleGoToModel,
    handleStartDiscussion,
    handleStop,
    handleNewDiscussion,
    handleExportDiscussion,
    startDiscussion
  }
}
