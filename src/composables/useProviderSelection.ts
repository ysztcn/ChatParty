import { computed, ref } from 'vue'
import type { AIProvider } from '../types'
import { useChatStore } from '../stores/chat'

/**
 * 输入区模型选择与拖拽排序逻辑
 */
export const useProviderSelection = () => {
  const chatStore = useChatStore()
  const draggedProvider = ref<AIProvider | null>(null)

  const selectedProviders = computed({
    get: () => chatStore.selectedProviders,
    set: (value: string[]) => {
      chatStore.updateSelectedProviders(value)
    }
  })

  const availableProviders = computed(() => chatStore.providers)

  const sortedProviders = computed(() => {
    const providers = [...availableProviders.value]
    return providers.sort((a, b) => {
      const aSelected = selectedProviders.value.includes(a.id)
      const bSelected = selectedProviders.value.includes(b.id)

      if (aSelected && !bSelected) {
        return -1
      }
      if (!aSelected && bSelected) {
        return 1
      }

      if (aSelected && bSelected) {
        const aIndex = selectedProviders.value.indexOf(a.id)
        const bIndex = selectedProviders.value.indexOf(b.id)
        return bIndex - aIndex
      }

      return 0
    })
  })

  // 应用选中的提供商到聊天存储
  const applySelectedProviders = (): void => {
    chatStore.providers.forEach((provider) => {
      const shouldEnable = selectedProviders.value.includes(provider.id)
      if (provider.isEnabled !== shouldEnable) {
        chatStore.toggleProvider(provider.id, shouldEnable)
      }
    })
  }

  // 处理提供商选择变化
  const handleProviderSelection = (value: string[]): void => {
    availableProviders.value.forEach((item: AIProvider) => {
      if (!value.includes(item.id)) {
        item.isLoggedIn = false
      }
    })
    applySelectedProviders()
  }

  const handleDragStart = (event: DragEvent, provider: AIProvider): void => {
    draggedProvider.value = provider
    if (event.dataTransfer) {
      event.dataTransfer.effectAllowed = 'move'
    }
    const target = event.target as HTMLElement
    const checkbox = target.closest('.provider-checkbox')
    if (checkbox) {
      checkbox.classList.add('dragging')
    }
  }

  const handleDragOver = (event: DragEvent): void => {
    event.preventDefault()
    if (event.dataTransfer) {
      event.dataTransfer.dropEffect = 'move'
    }
    const target = event.target as HTMLElement
    const checkbox = target.closest('.provider-checkbox')
    if (checkbox && !checkbox.classList.contains('dragging')) {
      checkbox.classList.add('drag-over')
    }
  }

  const handleDragLeave = (event: DragEvent): void => {
    const target = event.target as HTMLElement
    const checkbox = target.closest('.provider-checkbox')
    if (checkbox) {
      checkbox.classList.remove('drag-over')
    }
  }

  const handleDragEnd = (): void => {
    const draggingCheckboxes = document.querySelectorAll('.provider-checkbox.dragging')
    draggingCheckboxes.forEach((el) => el.classList.remove('dragging'))
    const dragOverCheckboxes = document.querySelectorAll('.provider-checkbox.drag-over')
    dragOverCheckboxes.forEach((el) => el.classList.remove('drag-over'))
  }

  const handleDrop = (event: DragEvent, targetProvider: AIProvider): void => {
    event.preventDefault()

    const target = event.target as HTMLElement
    const checkbox = target.closest('.provider-checkbox')
    if (checkbox) {
      checkbox.classList.remove('drag-over')
    }

    if (!draggedProvider.value || draggedProvider.value.id === targetProvider.id) {
      draggedProvider.value = null
      return
    }

    const draggedIndex = selectedProviders.value.indexOf(draggedProvider.value.id)
    const targetIndex = selectedProviders.value.indexOf(targetProvider.id)

    if (draggedIndex !== -1 && targetIndex !== -1) {
      const newSelectedProviders = [...selectedProviders.value]
      newSelectedProviders.splice(draggedIndex, 1)
      newSelectedProviders.splice(targetIndex, 0, draggedProvider.value.id)
      selectedProviders.value = newSelectedProviders
    }

    draggedProvider.value = null
  }

  return {
    draggedProvider,
    selectedProviders,
    availableProviders,
    sortedProviders,
    applySelectedProviders,
    handleProviderSelection,
    handleDragStart,
    handleDragOver,
    handleDragLeave,
    handleDragEnd,
    handleDrop
  }
}
