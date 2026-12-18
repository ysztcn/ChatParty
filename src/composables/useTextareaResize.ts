import { logger } from '../utils/logger'
import { ref, onUnmounted } from 'vue'
import { getConfigValue, setConfigValue } from '../utils/configStorage'

interface TextareaInstance {
  $el: HTMLElement
}

interface TextareaMetrics {
  textarea: HTMLTextAreaElement
  lineHeight: number
  padding: number
}

const TEXTAREA_HEIGHT_CONFIG_KEY = 'textarea-preferred-height'

/**
 * 输入框自动高度、拖拽调整与偏好高度持久化
 */
export const useTextareaResize = () => {
  const textareaRef = ref<TextareaInstance | null>(null)
  const isExpanded = ref<boolean>(false)
  const isResizing = ref<boolean>(false)
  const minRows = ref<number>(3)
  const maxRows = ref<number>(8)
  const preferredHeight = ref<number | null>(null)
  const resizeStartY = ref<number>(0)
  const resizeStartHeight = ref<number>(0)

  /**
   * 获取 textarea 的行高与内边距（用于按像素控制高度）
   */
  const getTextareaMetrics = (): TextareaMetrics | null => {
    if (!textareaRef.value) return null
    const textarea = textareaRef.value.$el.querySelector('.el-textarea__inner') as HTMLTextAreaElement | null
    if (!textarea) return null
    const computedStyle = getComputedStyle(textarea)
    const lineHeight = parseFloat(computedStyle.lineHeight)
    const padding = parseFloat(computedStyle.paddingTop) + parseFloat(computedStyle.paddingBottom)
    if (!Number.isFinite(lineHeight) || lineHeight <= 0) return null
    return { textarea, lineHeight, padding }
  }

  /**
   * 计算指定行数对应的高度（像素）
   */
  const rowsToHeight = (lineHeight: number, padding: number, rows: number): number => lineHeight * rows + padding

  /**
   * 自动调整输入框高度
   * 直接写 DOM 高度、不修改响应式 rows，避免输入时触发组件更新导致输入框重新聚焦、光标抖动
   */
  const autoResize = (): void => {
    if (isResizing.value || isExpanded.value) return

    const metrics = getTextareaMetrics()
    if (!metrics) return

    const { textarea, lineHeight, padding } = metrics
    const minHeight = rowsToHeight(lineHeight, padding, minRows.value)
    const maxHeight = rowsToHeight(lineHeight, padding, maxRows.value)
    const contentHeight = textarea.scrollHeight

    const nextHeight = Math.max(minHeight, Math.min(maxHeight, contentHeight))
    textarea.style.height = `${nextHeight}px`
    textarea.style.overflowY = contentHeight > maxHeight ? 'auto' : 'hidden'
  }

  const handleInput = (): void => {
    autoResize()
  }

  const handleFocus = (): void => {
    // 聚焦时可以添加一些视觉反馈
  }

  const handleBlur = (): void => {
    savePreferredHeight()
  }

  /**
   * 开始调整大小
   */
  const startResize = (event: MouseEvent | TouchEvent): void => {
    if (isExpanded.value) return

    isResizing.value = true

    if (event instanceof MouseEvent) {
      resizeStartY.value = event.clientY
    } else {
      resizeStartY.value = event.touches[0].clientY
    }

    const metrics = getTextareaMetrics()
    if (metrics) {
      resizeStartHeight.value = metrics.textarea.offsetHeight
    }

    document.addEventListener('mousemove', resize)
    document.addEventListener('touchmove', resize)
    document.addEventListener('mouseup', stopResize)
    document.addEventListener('touchend', stopResize)

    event.preventDefault()
  }

  /**
   * 调整大小
   */
  const resize = (event: MouseEvent | TouchEvent): void => {
    if (!isResizing.value) return

    let currentY: number
    if (event instanceof MouseEvent) {
      currentY = event.clientY
    } else {
      currentY = event.touches[0].clientY
    }

    const metrics = getTextareaMetrics()
    if (!metrics) return

    const { textarea, lineHeight, padding } = metrics
    const deltaY = currentY - resizeStartY.value
    const minHeight = rowsToHeight(lineHeight, padding, minRows.value)
    const maxHeight = rowsToHeight(lineHeight, padding, maxRows.value)
    const nextHeight = Math.max(minHeight, Math.min(maxHeight, resizeStartHeight.value + deltaY))

    textarea.style.height = `${nextHeight}px`
    textarea.style.overflowY = nextHeight >= maxHeight ? 'auto' : 'hidden'

    resizeStartY.value = currentY
    resizeStartHeight.value = nextHeight
  }

  /**
   * 停止调整大小
   */
  const stopResize = (): void => {
    isResizing.value = false

    document.removeEventListener('mousemove', resize)
    document.removeEventListener('touchmove', resize)
    document.removeEventListener('mouseup', stopResize)
    document.removeEventListener('touchend', stopResize)

    savePreferredHeight()
  }

  /**
   * 切换全屏状态
   */
  const toggleExpand = (): void => {
    isExpanded.value = !isExpanded.value

    const metrics = getTextareaMetrics()
    if (metrics) {
      const { textarea, lineHeight, padding } = metrics
      if (isExpanded.value) {
        const maxHeight = rowsToHeight(lineHeight, padding, maxRows.value)
        textarea.style.height = `${maxHeight}px`
        textarea.style.overflowY = 'auto'
      } else {
        autoResize()
      }
    }

    savePreferredHeight()
  }

  /**
   * 保存用户偏好的高度
   */
  const savePreferredHeight = (): void => {
    const metrics = getTextareaMetrics()
    if (metrics) {
      preferredHeight.value = metrics.textarea.offsetHeight
      setConfigValue(TEXTAREA_HEIGHT_CONFIG_KEY, {
        height: preferredHeight.value,
        isExpanded: isExpanded.value
      })
    }
  }

  /**
   * 加载用户偏好的高度
   */
  const loadPreferredHeight = (): void => {
    try {
      const stored = getConfigValue<{ height?: number; isExpanded?: boolean } | null>(
        TEXTAREA_HEIGHT_CONFIG_KEY,
        null
      )
      if (!stored) return

      const { height, isExpanded: expanded } = stored
      preferredHeight.value = height ?? null
      isExpanded.value = expanded ?? false

      const metrics = getTextareaMetrics()
      if (!metrics) return

      const { textarea, lineHeight, padding } = metrics
      const maxHeight = rowsToHeight(lineHeight, padding, maxRows.value)
      if (expanded) {
        textarea.style.height = `${maxHeight}px`
        textarea.style.overflowY = 'auto'
      } else if (height) {
        const minHeight = rowsToHeight(lineHeight, padding, minRows.value)
        textarea.style.height = `${Math.max(minHeight, Math.min(maxHeight, height))}px`
      }
    } catch (error) {
      logger.error('加载用户偏好的高度失败:', error)
    }
  }

  onUnmounted(() => {
    document.removeEventListener('mousemove', resize)
    document.removeEventListener('touchmove', resize)
    document.removeEventListener('mouseup', stopResize)
    document.removeEventListener('touchend', stopResize)
  })

  return {
    textareaRef,
    isExpanded,
    isResizing,
    minRows,
    maxRows,
    preferredHeight,
    autoResize,
    handleInput,
    handleFocus,
    handleBlur,
    startResize,
    toggleExpand,
    savePreferredHeight,
    loadPreferredHeight
  }
}
