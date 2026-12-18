import {
  ref, computed
} from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import type { Prompt, PromptVariable, UseHistory } from '../types/prompt'
import { getConfigValue, setConfigValue } from '../utils/configStorage'
import { applyPromptContent, parsePromptImport } from '../utils/promptLibrary'
import { logger } from '../utils/logger'

export interface PromptFormInput {
  id: string
  name: string
  content: string
  category: string
  description: string
}

export interface UsePromptLibraryOptions {
  getUserInput: () => string | undefined
  onApply: (prompt: Prompt, userInput?: string) => void
}

/**
 * Prompt 管理器的数据状态、持久化与增删改查逻辑
 */
export const usePromptLibrary = (options: UsePromptLibraryOptions) => {
  const searchKeyword = ref('')
  const selectedCategory = ref('all')
  const selectedPromptId = ref<string | null>(null)
  const prompts = ref<Prompt[]>([])
  const categories = ref<string[]>([])
  const useHistory = ref<UseHistory[]>([])

  const availableVariables: PromptVariable[] = [
    { name: '{{user_input}}', description: '用户输入内容' },
    { name: '{{date}}', description: '当前日期 (YYYY-MM-DD)' },
    { name: '{{datetime}}', description: '当前日期时间 (YYYY-MM-DD HH:mm:ss)' }
  ]

  const defaultPrompts: Prompt[] = [
    {
      id: 'default-1',
      name: '代码审查',
      category: '编程',
      content: '请帮我审查以下代码，并提供改进建议：\n\n{{user_input}}',
      description: '代码审查模板',
      isFavorite: false,
      useCount: 0,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      order: 0
    },
    {
      id: 'default-2',
      name: '文章总结',
      category: '写作',
      content: '请帮我总结以下文章的主要内容：\n\n{{user_input}}',
      description: '文章总结模板',
      isFavorite: false,
      useCount: 0,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      order: 1
    },
    {
      id: 'default-3',
      name: '翻译助手',
      category: '工具',
      content: '请将以下内容翻译成中文：\n\n{{user_input}}',
      description: '翻译助手模板',
      isFavorite: false,
      useCount: 0,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      order: 2
    }
  ]

  const filteredPrompts = computed(() => {
    let result = [...prompts.value]

    if (selectedCategory.value !== 'all') {
      if (selectedCategory.value === 'favorite') {
        result = result.filter((p) => p.isFavorite)
      } else {
        result = result.filter((p) => p.category === selectedCategory.value)
      }
    }

    if (searchKeyword.value) {
      const keyword = searchKeyword.value.toLowerCase()
      result = result.filter(
        (p) => p.name.toLowerCase().includes(keyword)
          || p.content.toLowerCase().includes(keyword)
          || p.description?.toLowerCase().includes(keyword)
      )
    }

    return result.sort((a, b) => a.order - b.order)
  })

  const selectedPrompt = computed(() => {
    if (!selectedPromptId.value) return null
    return prompts.value.find((p) => p.id === selectedPromptId.value) || null
  })

  const formatDate = (dateString?: string): string => {
    if (!dateString) return '从未使用'
    const date = new Date(dateString)
    return date.toLocaleString('zh-CN')
  }

  const savePrompts = (): void => {
    try {
      setConfigValue('prompts', prompts.value)
    } catch (error) {
      logger.error('保存 prompts 失败:', error)
      ElMessage.error('保存失败')
    }
  }

  const saveCategories = (): void => {
    try {
      setConfigValue('categories', categories.value)
    } catch (error) {
      logger.error('保存分类失败:', error)
      ElMessage.error('保存分类失败')
    }
  }

  const loadPrompts = (): void => {
    try {
      const stored = getConfigValue<Prompt[] | null>('prompts', null)
      if (stored) {
        prompts.value = stored
      } else {
        prompts.value = [...defaultPrompts]
        savePrompts()
      }
    } catch (error) {
      logger.error('加载 prompts 失败:', error)
      prompts.value = [...defaultPrompts]
    }

    try {
      const storedCategories = getConfigValue<string[] | null>('categories', null)
      if (storedCategories) {
        categories.value = storedCategories
      } else {
        const categorySet = new Set(prompts.value.map((p) => p.category))
        categories.value = Array.from(categorySet).sort()
        saveCategories()
      }
    } catch (error) {
      logger.error('加载分类失败:', error)
      const categorySet = new Set(prompts.value.map((p) => p.category))
      categories.value = Array.from(categorySet).sort()
    }
  }

  const savePrompt = (input: PromptFormInput): void => {
    if (input.id) {
      const index = prompts.value.findIndex((p) => p.id === input.id)
      if (index !== -1) {
        prompts.value[index] = {
          ...prompts.value[index],
          name: input.name,
          content: input.content,
          category: input.category,
          description: input.description,
          updatedAt: new Date().toISOString()
        }
      }
    } else {
      const newPrompt: Prompt = {
        id: `prompt-${Date.now()}`,
        name: input.name,
        content: input.content,
        category: input.category,
        description: input.description,
        isFavorite: false,
        useCount: 0,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        order: prompts.value.length
      }
      prompts.value.push(newPrompt)

      if (!categories.value.includes(input.category)) {
        categories.value.push(input.category)
        categories.value.sort()
        saveCategories()
      }
    }

    savePrompts()
    ElMessage.success('保存成功')
  }

  const deletePrompt = async(prompt: Prompt): Promise<void> => {
    try {
      await ElMessageBox.confirm(
        `确定要删除 prompt "${prompt.name}" 吗？`,
        '确认删除',
        {
          confirmButtonText: '确定',
          cancelButtonText: '取消',
          type: 'warning'
        }
      )

      const index = prompts.value.findIndex((p) => p.id === prompt.id)
      if (index !== -1) {
        prompts.value.splice(index, 1)
        savePrompts()

        if (selectedPromptId.value === prompt.id) {
          selectedPromptId.value = null
        }

        ElMessage.success('删除成功')
      }
    } catch (error) {
      if (error !== 'cancel') {
        logger.error('删除失败:', error)
        ElMessage.error('删除失败')
      }
    }
  }

  const selectPrompt = (prompt: Prompt): void => {
    selectedPromptId.value = prompt.id
  }

  const applyPrompt = (prompt: Prompt): void => {
    const userInput = options.getUserInput()
    applyPromptContent(prompt.content, { userInput, now: new Date() })

    prompt.useCount += 1
    prompt.lastUsedAt = new Date().toISOString()
    savePrompts()

    useHistory.value.unshift({
      timestamp: new Date().toISOString(),
      context: `使用了 "${prompt.name}"`
    })

    options.onApply(prompt, userInput)
    ElMessage.success('Prompt 已应用到输入框')
  }

  const markPromptUsed = (prompt: Prompt): void => {
    prompt.updatedAt = new Date().toISOString()
    savePrompts()
  }

  const createCategory = (name: string): boolean => {
    const newCategory = name.trim()
    if (categories.value.includes(newCategory)) {
      ElMessage.warning('该分类已存在')
      return false
    }

    categories.value.push(newCategory)
    categories.value.sort()
    saveCategories()
    return true
  }

  const deleteCategory = async(): Promise<void> => {
    if (selectedCategory.value === 'all' || selectedCategory.value === 'favorite') {
      return
    }

    const categoryToDelete = selectedCategory.value
    const promptsInCategory = prompts.value.filter((p) => p.category === categoryToDelete)

    if (promptsInCategory.length === 0) {
      const categoryIndex = categories.value.indexOf(categoryToDelete)
      if (categoryIndex !== -1) {
        categories.value.splice(categoryIndex, 1)
        saveCategories()
      }
      selectedCategory.value = 'all'
      ElMessage.success('分类已删除')
      return
    }

    if (promptsInCategory.length === 1) {
      const prompt = promptsInCategory[0]
      const index = prompts.value.findIndex((p) => p.id === prompt.id)
      if (index !== -1) {
        prompts.value.splice(index, 1)
        savePrompts()
      }
      const categoryIndex = categories.value.indexOf(categoryToDelete)
      if (categoryIndex !== -1) {
        categories.value.splice(categoryIndex, 1)
        saveCategories()
      }
      selectedCategory.value = 'all'
      if (selectedPromptId.value === prompt.id) {
        selectedPromptId.value = null
      }
      ElMessage.success('分类及其包含的 prompt 已删除')
    } else {
      try {
        await ElMessageBox.confirm(
          `该分类下有 ${promptsInCategory.length} 个 prompt，确定要删除分类及其包含的所有 prompt 吗？`,
          '确认删除',
          {
            confirmButtonText: '确定',
            cancelButtonText: '取消',
            type: 'warning'
          }
        )

        const promptIdsToDelete = promptsInCategory.map((p) => p.id)
        prompts.value = prompts.value.filter((p) => !promptIdsToDelete.includes(p.id))
        savePrompts()
        const categoryIndex = categories.value.indexOf(categoryToDelete)
        if (categoryIndex !== -1) {
          categories.value.splice(categoryIndex, 1)
          saveCategories()
        }
        selectedCategory.value = 'all'
        if (selectedPromptId.value && promptIdsToDelete.includes(selectedPromptId.value)) {
          selectedPromptId.value = null
        }
        ElMessage.success('分类及其包含的所有 prompt 已删除')
      } catch (error) {
        if (error !== 'cancel') {
          logger.error('删除分类失败:', error)
          ElMessage.error('删除分类失败')
        }
      }
    }
  }

  const toggleFavorite = (prompt: Prompt): void => {
    prompt.isFavorite = !prompt.isFavorite
    savePrompts()
  }

  const exportPrompts = (): void => {
    try {
      const data = JSON.stringify({
        prompts: prompts.value,
        categories: categories.value
      }, null, 2)
      const blob = new Blob([data], { type: 'application/json' })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `prompts-${new Date().toISOString().split('T')[0]}.json`
      a.click()
      URL.revokeObjectURL(url)
      ElMessage.success('导出成功')
    } catch (error) {
      logger.error('导出失败:', error)
      ElMessage.error('导出失败')
    }
  }

  const importPrompts = (importedData: unknown): void => {
    const parsed = parsePromptImport(importedData)
    if (!parsed) {
      ElMessage.error('导入文件格式错误')
      return
    }

    ElMessageBox.confirm(
      `确定要导入 ${parsed.prompts.length} 个 prompts 吗？这将覆盖现有的 prompts。`,
      '确认导入',
      {
        confirmButtonText: '确定',
        cancelButtonText: '取消',
        type: 'warning'
      }
    ).then(() => {
      prompts.value = parsed.prompts
      if (parsed.categories) {
        categories.value = parsed.categories
      } else {
        const categorySet = new Set(prompts.value.map((p) => p.category))
        categories.value = Array.from(categorySet).sort()
      }
      savePrompts()
      saveCategories()
      ElMessage.success('导入成功')
    }).catch(() => {
      ElMessage.info('已取消导入')
    })
  }

  const resetToDefault = async(): Promise<void> => {
    try {
      await ElMessageBox.confirm(
        '确定要重置为默认模板吗？这将删除所有自定义的 prompts。',
        '确认重置',
        {
          confirmButtonText: '确定',
          cancelButtonText: '取消',
          type: 'warning'
        }
      )

      prompts.value = [...defaultPrompts]
      const categorySet = new Set(prompts.value.map((p) => p.category))
      categories.value = Array.from(categorySet).sort()
      savePrompts()
      saveCategories()
      selectedPromptId.value = null
      ElMessage.success('重置成功')
    } catch (error) {
      if (error !== 'cancel') {
        logger.error('重置失败:', error)
        ElMessage.error('重置失败')
      }
    }
  }

  const sharePrompt = (prompt: Prompt): void => {
    const shareData = {
      name: prompt.name,
      content: prompt.content,
      category: prompt.category,
      description: prompt.description
    }

    const shareText = JSON.stringify(shareData, null, 2)

    if (navigator.clipboard) {
      navigator.clipboard.writeText(shareText).then(() => {
        ElMessage.success('Prompt 已复制到剪贴板')
      }).catch(() => {
        ElMessage.error('复制失败')
      })
    } else {
      const textarea = document.createElement('textarea')
      textarea.value = shareText
      document.body.appendChild(textarea)
      textarea.select()
      document.execCommand('copy')
      document.body.removeChild(textarea)
      ElMessage.success('Prompt 已复制到剪贴板')
    }
  }

  const reorderPrompts = (draggedId: string, targetId: string): void => {
    const draggedIndex = prompts.value.findIndex((p) => p.id === draggedId)
    const targetIndex = prompts.value.findIndex((p) => p.id === targetId)

    if (draggedIndex !== -1 && targetIndex !== -1) {
      const [removed] = prompts.value.splice(draggedIndex, 1)
      prompts.value.splice(targetIndex, 0, removed)

      prompts.value.forEach((p, index) => {
        p.order = index
      })

      savePrompts()
    }
  }

  return {
    prompts,
    categories,
    useHistory,
    selectedCategory,
    searchKeyword,
    selectedPromptId,
    availableVariables,
    filteredPrompts,
    selectedPrompt,
    loadPrompts,
    savePrompts,
    saveCategories,
    applyPrompt,
    deletePrompt,
    savePrompt,
    selectPrompt,
    createCategory,
    deleteCategory,
    toggleFavorite,
    markPromptUsed,
    importPrompts,
    resetToDefault,
    sharePrompt,
    exportPrompts,
    reorderPrompts,
    formatDate
  }
}
