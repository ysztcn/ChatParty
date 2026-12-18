<template>
  <div class="unified-input">
    <el-card class="input-card">
      <div class="input-body">
        <!-- 智能体和Skill选择区 -->
        <div
          v-show="!layoutStore.inputAgentCollapsed"
          class="agent-skill-row"
        >
          <div class="agent-group">
            <AgentSelector />
            <SkillBar />
          </div>
          <div class="prompt-group">
            <el-button
              type="info"
              :icon="Document"
              size="small"
              :disabled="loggedInCount === 0"
              class="prompt-btn"
              data-testid="prompt-manager-button"
              @click="handleOpenPromptManager"
            >
              Prompt
            </el-button>
            <el-button
              type="warning"
              :icon="Lightning"
              size="small"
              :disabled="loggedInCount === 0 || !quickPrompt"
              :title="quickPrompt || '暂无快捷 Prompt'"
              class="prompt-btn"
              data-testid="quick-prompt-button"
              @click="handleApplyQuickPrompt"
            >
              快捷
            </el-button>
          </div>
          <div class="header-actions">
            <el-tag
              v-if="hasRespondingAI"
              type="warning"
              size="small"
              class="ai-status-tag"
            >
              {{ respondingAICount }} 个AI回答中
            </el-tag>
          </div>
        </div>

        <!-- 模型选择器 -->
        <div
          v-show="!layoutStore.inputModelCollapsed"
          class="model-selector"
        >
          <el-checkbox-group
            v-model="selectedProviders"
            class="provider-checkboxes"
            @change="handleProviderSelection"
          >
            <el-checkbox
              v-for="provider in sortedProviders"
              :key="provider.id"
              :label="provider.id"
              :disabled="provider.loadingState === 'loading'"
              class="provider-checkbox"
              draggable="true"
              @dragstart="handleDragStart($event, provider)"
              @dragover="handleDragOver($event)"
              @dragleave="handleDragLeave($event)"
              @drop="handleDrop($event, provider)"
              @dragend="handleDragEnd"
            >
              <div class="provider-option">
                <img
                  :src="provider.icon"
                  :alt="provider.name"
                  class="provider-icon-small"
                  @error="handleIconError"
                >
                <span class="provider-name">{{ provider.name }}</span>
                <el-tag
                  v-if="getProviderAIStatus(provider.id) === 'responding'"
                  type="warning"
                  size="small"
                  class="ai-status-tag"
                >
                  回答中
                </el-tag>
                <el-tag
                  v-else-if="provider.isLoggedIn && selectedProviders.includes(provider.id)"
                  type="success"
                  size="small"
                  class="status-tag"
                >
                  已选
                </el-tag>
                <el-icon
                  v-if="provider.loadingState === 'loading'"
                  class="loading-icon"
                >
                  <Loading />
                </el-icon>
              </div>
            </el-checkbox>
          </el-checkbox-group>
        </div>

        <div
          v-show="!layoutStore.inputContentCollapsed"
          class="input-content"
        >
          <div class="textarea-container">
            <el-input
              ref="textareaRef"
              v-model="currentMessage"
              type="textarea"
              :rows="minRows"
              :placeholder="inputPlaceholder"
              :disabled="loggedInCount === 0"
              class="message-input"
              data-testid="message-input"
              @keydown.enter.exact.prevent="handleSend"
              @keydown.ctrl.enter="handleSend"
              @keydown.meta.enter="handleSend"
              @input="handleInput"
              @focus="handleFocus"
              @blur="handleBlur"
            />
            <div
              class="textarea-resize-handle"
              title="拖拽调整大小"
              @mousedown="startResize"
              @touchstart="startResize"
            />
            <div
              class="textarea-expand-button"
              :title="isExpanded ? '收起输入框' : '全屏输入'"
              @click="toggleExpand"
            >
              <el-icon>{{ isExpanded ? 'Minus' : 'Plus' }}</el-icon>
            </div>
          </div>

          <div
            v-if="attachedFiles.length > 0"
            class="attached-files"
          >
            <el-tag
              v-for="(file, index) in attachedFiles"
              :key="index"
              closable
              size="small"
              :type="file.isText ? 'info' : 'warning'"
              @close="removeFile(index)"
            >
              {{ file.name }} ({{ formatFileSize(file.size) }})
            </el-tag>
          </div>

          <div class="input-actions">
            <div class="actions-left">
              <div class="action-group action-group-util">
                <el-button
                  :icon="Refresh"
                  size="small"
                  :disabled="hasSendingMessages"
                  data-testid="refresh-button"
                  @click="handleRefresh"
                >
                  刷新连接
                </el-button>
                <el-button
                  :icon="UploadFilled"
                  size="small"
                  :disabled="loggedInCount === 0 || hasSendingMessages"
                  title="发送文件到已登录的AI"
                  @click="triggerFileSelect"
                >
                  发送文件
                </el-button>
                <input
                  ref="fileInputRef"
                  type="file"
                  multiple
                  style="display:none"
                  accept=".pdf,.doc,.docx,.txt,.md,.csv,.json,.png,.jpg,.jpeg,.gif,.webp,.svg"
                  @change="handleFileInputChange"
                >
                <el-button
                  :icon="Delete"
                  size="small"
                  :disabled="!currentMessage"
                  data-testid="clear-button"
                  @click="handleClear"
                >
                  清空
                </el-button>
              </div>
              <div class="action-group action-group-analysis">
                <el-button
                  :type="discussionStore.isRunning ? 'danger' : 'success'"
                  size="small"
                  @click="handleDiscussionToggle"
                >
                  <el-icon :size="14">
                    <ChatLineRound />
                  </el-icon>
                  {{ discussionStore.isRunning ? '讨论中...' : '多模型讨论' }}
                </el-button>
                <el-button
                  type="info"
                  :icon="DocumentChecked"
                  :disabled="!canSummarize"
                  size="small"
                  title="总结各AI的回答"
                  data-testid="summary-button"
                  @click="handleSummary"
                >
                  总结
                </el-button>
                <el-button
                  type="success"
                  :icon="ScaleToOriginal"
                  :disabled="loggedInCount < 2"
                  size="small"
                  title="对比各AI的回答"
                  @click="handleComparison"
                >
                  对比
                </el-button>
              </div>
            </div>

            <div class="actions-right">
              <el-button
                type="success"
                :icon="Plus"
                :disabled="loggedInCount === 0"
                size="small"
                data-testid="new-chat-button"
                @click="handleNewChat"
              >
                新建对话
              </el-button>
              <el-button
                type="primary"
                :icon="Position"
                :loading="hasSendingMessages"
                size="small"
                :disabled="!currentMessage || loggedInCount === 0 || hasRespondingAI"
                data-testid="send-button"
                @click="handleSend"
              >
                发送到所有AI (Enter)
              </el-button>
            </div>
          </div>
        </div>
      </div>
    </el-card>

    <PromptManager
      v-model="promptManagerVisible"
      :user-input="currentMessage"
      @apply-prompt="handleApplyPrompt"
    />
  </div>
</template>

<script setup lang="ts">
import { logger } from '../../utils/logger'
import {
  computed, onMounted, onUnmounted, ref, nextTick
} from 'vue'
import {
  Position,
  Refresh,
  Delete,
  Loading,
  Plus,
  Document,
  Lightning,
  DocumentChecked,
  ChatLineRound,
  ScaleToOriginal,
  UploadFilled
} from '@element-plus/icons-vue'
import { ElMessage } from 'element-plus'
import { useChatStore, useLayoutStore } from '../../stores'
import AgentSelector from './AgentSelector.vue'
import SkillBar from './SkillBar.vue'
import { useDiscussionStore } from '../../stores/discussion'
import { discussionService } from '../../services/DiscussionService'
import { messageDispatcher } from '../../services/MessageDispatcher'
import { getConfigValue, setConfigValue } from '@/utils/configStorage'
import PromptManager from './PromptManager.vue'
import { useTextareaResize } from '../../composables/useTextareaResize'
import { useAttachment } from '../../composables/useAttachment'
import { useMessageSend } from '../../composables/useMessageSend'
import { useProviderSelection } from '../../composables/useProviderSelection'
import { StatusMonitorService } from '../../services/status/StatusMonitorService'

interface PromptTemplate {
  content: string
}

const chatStore = useChatStore()
const layoutStore = useLayoutStore()

// 组件事件
const emit = defineEmits<{(e: 'summary'): void
  (e: 'open-discussion'): void
  (e: 'open-comparison'): void
}>()

const {
  selectedProviders,
  sortedProviders,
  handleProviderSelection,
  handleDragStart,
  handleDragOver,
  handleDragLeave,
  handleDragEnd,
  handleDrop
} = useProviderSelection()

// Prompt 管理器
const promptManagerVisible = ref<boolean>(false)

// 快捷 Prompt 管理
const quickPrompt = ref<string>('')

// 讨论面板状态
const discussionStore = useDiscussionStore()

/**
 * 切换讨论面板 - 打开侧边栏讨论Tab
 */
const handleDiscussionToggle = (): void => {
  if (discussionStore.isRunning) {
    discussionService.stopDiscussion()
    return
  }
  emit('open-discussion')
}

// 默认 Prompt
const DEFAULT_PROMPT = '请帮我分析以下内容，并提供详细的建议和解决方案。'

// 输入框自动高度与拖拽调整
const {
  textareaRef,
  isExpanded,
  minRows,
  autoResize,
  handleInput,
  handleFocus,
  handleBlur,
  startResize,
  toggleExpand,
  savePreferredHeight,
  loadPreferredHeight
} = useTextareaResize()

const {
  attachedFiles,
  fileInputRef,
  triggerFileSelect,
  removeFile,
  handleFileInputChange,
  appendFileContentToMessage,
  sendBinaryFilesToWebViews,
  formatFileSize
} = useAttachment()

// AI 状态监控
const statusMonitor = new StatusMonitorService(() => chatStore.providers)
const { aiStatusMap } = statusMonitor

// 计算属性
const currentMessage = computed({
  get: () => chatStore.currentMessage,
  set: (value: string) => {
    chatStore.currentMessage = value
    // 自动调整高度
    nextTick(() => {
      autoResize()
    })
  }
})

// 处理图标加载错误
const handleIconError = (event: Event): void => {
  const img = event.target as HTMLImageElement
  img.src = '/icons/default.svg'
}

const getProviderAIStatus = (providerId: string) => statusMonitor.getProviderAIStatus(providerId)

const loggedInCount = computed(() => chatStore.loggedInCount)

const hasSendingMessages = computed(() => messageDispatcher.hasSendingMessages())

// AI状态相关计算属性
const hasRespondingAI = computed(() => Object.values(aiStatusMap.value).some((status) => status === 'responding'))

const respondingAICount = computed(() => Object.values(aiStatusMap.value).filter((status) => status === 'responding').length)

// 是否有AI已完成回答（用于判断是否可以总结）
const hasCompletedAI = computed(() => Object.values(aiStatusMap.value).some((status) => status === 'completed'))

// 是否可以进行总结（至少有一个AI已完成回答，且没有AI正在回答中）
const canSummarize = computed(
  () => hasCompletedAI.value && !hasRespondingAI.value && loggedInCount.value > 0
)

const inputPlaceholder = computed(() => {
  if (loggedInCount.value === 0) {
    return '请先登录至少一个AI网站...'
  }
  if (hasRespondingAI.value) {
    return 'AI正在回答中，请等待回答完成后再发送新消息...'
  }
  return '输入您的消息，将同时发送给所有已登录的AI...'
})

/**
 * 保存快捷 Prompt
 */
const saveQuickPrompt = (): void => {
  try {
    setConfigValue('quick-prompt', { content: quickPrompt.value })
  } catch (error) {
    logger.error('保存快捷 Prompt 失败:', error)
  }
}

/**
 * 加载快捷 Prompt
 */
const loadQuickPrompt = (): void => {
  try {
    const stored = getConfigValue<{ content?: string } | null>('quick-prompt', null)
    if (stored?.content) {
      quickPrompt.value = stored.content
    } else {
      // 如果没有保存的快捷 Prompt，使用默认值
      quickPrompt.value = DEFAULT_PROMPT
      saveQuickPrompt()
    }
  } catch (error) {
    logger.error('加载快捷 Prompt 失败:', error)
    quickPrompt.value = DEFAULT_PROMPT
  }
}

const {
  handleSend,
  handleRefresh,
  bindDispatcherEvents,
  unbindDispatcherEvents
} = useMessageSend({
  currentMessage,
  attachedFiles,
  loggedInCount,
  appendFileContentToMessage,
  sendBinaryFilesToWebViews
})

/**
 * 清空输入
 */
const handleClear = (): void => {
  chatStore.clearCurrentMessage()
}

/**
 * 新建对话
 */
const handleNewChat = async(): Promise<void> => {
  if (loggedInCount.value === 0) {
    ElMessage.warning('请先登录至少一个AI网站')
    return
  }

  try {
    const { loggedInProviders } = chatStore
    const results = await messageDispatcher.sendNewChatScript(loggedInProviders.map((provider) => provider.id))

    const successCount = results.filter((result) => result.success).length
    const errorCount = results.filter((result) => !result.success).length

    if (errorCount === 0) {
      ElMessage.success(`新建对话请求已发送到 ${successCount} 个AI模型`)
    } else if (successCount > 0) {
      ElMessage.warning(`新建对话请求已发送到 ${successCount} 个AI模型，${errorCount} 个失败`)
    } else {
      ElMessage.error('新建对话请求发送失败')
    }
  } catch (error) {
    logger.error('Failed to create new chat:', error)
    ElMessage.error('新建对话失败')
  }
}

/**
 * 打开 Prompt 管理器
 */
const handleOpenPromptManager = (): void => {
  promptManagerVisible.value = true
}

/**
 * 应用 Prompt
 */
const handleApplyPrompt = (prompt: PromptTemplate, userInput?: string): void => {
  let { content } = prompt

  if (userInput) {
    content = content.replace(/\{\{user_input\}\}/g, userInput)
  }

  const now = new Date()
  const date = now.toISOString().split('T')[0]
  const datetime = now.toLocaleString('zh-CN', {
    year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false
  }).replace(/\//g, '-')
  content = content.replace(/\{\{date\}\}/g, date)
  content = content.replace(/\{\{datetime\}\}/g, datetime)

  chatStore.currentMessage = content
  promptManagerVisible.value = false

  // 同步更新快捷 Prompt - 保存原始模板（包含 {{user_input}}）
  quickPrompt.value = prompt.content
  saveQuickPrompt()
}

/**
 * 应用快捷 Prompt
 */
const handleApplyQuickPrompt = (): void => {
  if (!quickPrompt.value) {
    ElMessage.warning('暂无快捷 Prompt')
    return
  }

  let content = quickPrompt.value
  if (currentMessage.value) {
    content = content.replace(/\{\{user_input\}\}/g, currentMessage.value)
  }

  const now = new Date()
  const date = now.toISOString().split('T')[0]
  const datetime = now.toLocaleString('zh-CN', {
    year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false
  }).replace(/\//g, '-')
  content = content.replace(/\{\{date\}\}/g, date)
  content = content.replace(/\{\{datetime\}\}/g, datetime)

  chatStore.currentMessage = content
  ElMessage.success('已应用快捷 Prompt')
}

/**
 * 处理总结按钮点击
 */
const handleSummary = (): void => {
  if (!canSummarize.value) {
    if (hasRespondingAI.value) {
      ElMessage.warning('请等待AI回答完成后再进行总结')
    } else if (!hasCompletedAI.value) {
      ElMessage.warning('至少需要一个AI完成回答才能进行总结')
    }
    return
  }

  emit('summary')
}

/**
 * 处理对比按钮点击
 */
const handleComparison = (): void => {
  emit('open-comparison')
}

/**
 * 组件挂载时设置事件监听
 */
onMounted(() => {
  bindDispatcherEvents()
  statusMonitor.attachEvents()

  // 组件挂载后，加载用户偏好的高度
  nextTick(() => {
    loadPreferredHeight()
  })

  // 加载快捷 Prompt
  loadQuickPrompt()

  // 初始检查：为当前已登录的提供商启动AI状态监控
  statusMonitor.startMonitoringForLoggedInProviders()
})

/**
 * 组件卸载时清理事件监听
 */
onUnmounted(() => {
  unbindDispatcherEvents()

  // 保存用户偏好的高度
  savePreferredHeight()

  // 停止AI状态监控并移除事件监听
  statusMonitor.dispose()
})
</script>

<style scoped>
.unified-input {
  width: 100%;
  transition: all 0.3s ease;
}

.input-card {
  box-shadow: var(--el-box-shadow-light);
}

.input-body {
  transition: all 0.3s ease;
}

.agent-skill-row {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 4px 0;
  border-bottom: 1px solid var(--el-border-color-lighter);
  margin-bottom: 4px;
  flex-wrap: wrap;
}

.agent-group {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 3px 8px;
  background: var(--el-color-primary-light-9);
  border-radius: 8px;
  border: 1px solid var(--el-color-primary-light-8);
}

.prompt-group {
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 3px 8px;
  background: var(--el-color-warning-light-9);
  border-radius: 8px;
  border: 1px solid var(--el-color-warning-light-8);
}

.prompt-btn {
  font-size: 11px !important;
  border-radius: 12px !important;
  padding: 4px 8px !important;
}

.header-actions {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-left: auto;
}

.discussion-btn {
  display: flex;
  align-items: center;
  gap: 4px;
  font-size: 11px;
  border-radius: 16px;
  padding: 4px 10px;
}

/* 模型选择器标签 */
.selector-label {
  display: flex;
  align-items: center;
  gap: 4px;
  font-size: 12px;
  color: var(--el-text-color-secondary);
  margin-bottom: 8px;
  padding: 0 2px;
}

.selector-label .el-icon {
  color: var(--el-color-primary);
}

/* 模型选择器样式 */
.model-selector {
  margin-bottom: 16px;
  padding: 16px;
  background: #f8f9fa;
  border-radius: 12px;
  border: 1px solid #e9ecef;
}

.selector-header {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 12px;
}

.selector-icon {
  color: #007aff;
  font-size: 16px;
}

.selector-title {
  font-weight: 600;
  color: #1c1c1e;
  font-size: 14px;
}

.provider-checkboxes {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  align-items: center;
}

.provider-checkbox {
  margin: 0;
  min-height: auto;
  flex: 0 1 auto;
  min-width: 0;
}

.provider-option {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 4px 10px;
  background: var(--el-bg-color);
  border: 1.5px solid var(--el-border-color-lighter);
  border-radius: 16px;
  cursor: pointer;
  transition: all 0.2s ease;
  position: relative;
  overflow: hidden;
  white-space: nowrap;
}

.drag-handle {
  cursor: grab;
  color: #999;
  font-size: 16px;
  transition: color 0.2s;
  flex-shrink: 0;
}

.drag-handle:hover {
  color: #666;
}

.drag-handle:active {
  cursor: grabbing;
}

.provider-checkbox[draggable="true"] .drag-handle {
  cursor: grab;
}

.provider-checkbox[draggable="true"]:active .drag-handle {
  cursor: grabbing;
}

.provider-checkbox.dragging {
  opacity: 0.5;
}

.provider-checkbox.drag-over {
  border: 2px dashed #4a90e2;
  background: rgba(74, 144, 226, 0.1);
}

/* iOS风格复选框样式 */
:deep(.provider-checkbox .el-checkbox__input) {
  display: none;
}

:deep(.provider-checkbox .el-checkbox__label) {
  padding: 0;
  margin: 0;
}

/* iOS风格选中状态 */
:deep(.provider-checkbox.is-checked .provider-option) {
  background: var(--el-color-primary-light-9);
  border-color: var(--el-color-primary);
  color: var(--el-color-primary);
}

/* iOS风格悬停效果 */
.provider-option:hover {
  border-color: var(--el-color-primary-light-5);
  background: var(--el-color-primary-light-9);
}

/* iOS风格选中状态下的图标和文字 */
:deep(.provider-checkbox.is-checked .provider-option .provider-name) {
  color: var(--el-color-primary);
  font-weight: 600;
}

:deep(.provider-checkbox.is-checked .provider-option .status-tag) {
  background: var(--el-color-primary-light-8);
  border-color: var(--el-color-primary-light-5);
  color: var(--el-color-primary);
}

.provider-icon-small {
  width: 18px;
  height: 18px;
  border-radius: 50%;
  object-fit: contain;
}

.provider-name {
  font-weight: 500;
  color: var(--el-text-color-regular);
  font-size: 12px;
  flex: 1;
}

.status-tag {
  font-size: 11px;
  padding: 2px 6px;
  border-radius: 10px;
}

.ai-status-tag {
  font-size: 11px;
  padding: 2px 6px;
  border-radius: 10px;
  background: #f59e0b;
  border-color: #f59e0b;
  color: white;
}

.loading-icon {
  color: #8e8e93;
  animation: rotate 1s linear infinite;
}

:deep(.provider-checkbox.is-checked .provider-option .loading-icon) {
  color: rgba(255, 255, 255, 0.8);
}

/* 禁用状态样式 */
:deep(.provider-checkbox.is-disabled .provider-option) {
  opacity: 0.5;
  cursor: not-allowed;
}

:deep(.provider-checkbox.is-disabled .provider-option:hover) {
  transform: none;
  border-color: #e5e5ea;
  box-shadow: none;
}

/* 响应式布局优化 */
@media (max-width: 1200px) {
  .provider-option {
    padding: 3px 8px;
  }
}

@media (max-width: 768px) {
  .provider-checkboxes {
    gap: 4px;
  }

  .provider-option {
    padding: 3px 8px;
    gap: 4px;
  }

  .provider-icon-small {
    width: 16px;
    height: 16px;
  }

  .provider-name {
    font-size: 11px;
  }

  .status-tag {
    font-size: 10px;
    padding: 1px 4px;
  }
}

@media (max-width: 480px) {
  .provider-checkboxes {
    gap: 3px;
  }

  .provider-option {
    padding: 2px 6px;
    gap: 3px;
  }

  .provider-name {
    font-size: 10px;
  }
}

.input-content {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

/* 输入框容器样式 */
.textarea-container {
  position: relative;
  width: 100%;
  transition: all 0.3s ease;
}

.attached-files {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  padding: 6px 8px;
  background: var(--el-bg-color-page);
  border-radius: 4px;
  margin-top: 4px;
}

.message-input {
  width: 100%;
  transition: all 0.3s ease;
}

/* 调整大小手柄样式 */
.textarea-resize-handle {
  position: absolute;
  right: 8px;
  bottom: 8px;
  width: 16px;
  height: 16px;
  cursor: ns-resize;
  background-image:
    url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='16' height='16' viewBox='0 0 24 24' fill='none' stroke='%23909399' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpolyline points='6 9 12 15 18 9'%3E%3C/polyline%3E%3C/svg%3E");
  background-repeat: no-repeat;
  background-position: center;
  opacity: 0.5;
  transition: opacity 0.3s ease, transform 0.3s ease;
  z-index: 10;
  user-select: none;
}

.textarea-resize-handle:hover {
  opacity: 1;
  transform: scale(1.1);
}

/* 展开按钮样式 */
.textarea-expand-button {
  position: absolute;
  right: 8px;
  top: 8px;
  width: 28px;
  height: 28px;
  border-radius: 50%;
  background-color: rgba(255, 255, 255, 0.8);
  border: 1px solid #dcdfe6;
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  opacity: 0.6;
  transition: all 0.3s ease;
  z-index: 10;
  user-select: none;
  font-size: 14px;
  color: #606266;
}

.textarea-expand-button:hover {
  opacity: 1;
  background-color: #ffffff;
  border-color: var(--el-color-primary);
  color: var(--el-color-primary);
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.15);
}

.textarea-expand-button:active {
  transform: scale(0.95);
}

/* 输入框操作区域样式 */
.input-actions {
  display: flex;
  justify-content: space-between;
  align-items: center;
  transition: all 0.3s ease;
  flex-wrap: wrap;
  gap: 6px;
}

.actions-left,
.actions-right {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
  align-items: center;
}

.action-group {
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 3px 6px;
  border-radius: 8px;
}

.action-group-util {
  background: var(--el-fill-color-light);
  border: 1px solid var(--el-border-color-lighter);
}

.action-group-analysis {
  background: var(--el-color-success-light-9);
  border: 1px solid var(--el-color-success-light-8);
}

.actions-left .el-button,
.actions-right .el-button {
  font-size: 12px;
  padding: 6px 10px;
}

/* 输入框样式优化 */
:deep(.el-textarea) {
  position: relative;
  transition: all 0.3s ease;
}

:deep(.el-textarea__inner) {
  resize: none;
  line-height: 1.6;
  font-size: 14px;
  letter-spacing: 0.5px;
  transition: border-color 0.3s ease, box-shadow 0.3s ease;
  overflow-wrap: break-word;
  word-wrap: break-word;
  hyphens: auto;
  box-sizing: border-box;
  overflow-y: auto;
}

:deep(.el-textarea__inner:focus) {
  border-color: var(--el-color-primary);
  box-shadow: 0 0 0 2px rgba(48, 165, 255, 0.2);
}

/* 展开状态样式 */
.textarea-container.expanded :deep(.el-textarea__inner) {
  overflow-y: auto;
}

/* 调整大小状态样式 */
.textarea-container.resizing :deep(.el-textarea__inner) {
  cursor: ns-resize;
}

/* 响应式设计 */
@media (max-width: 768px) {
  .textarea-container {
    width: 100%;
  }

  .textarea-expand-button {
    width: 24px;
    height: 24px;
    font-size: 12px;
  }

  .textarea-resize-handle {
    width: 14px;
    height: 14px;
  }

  :deep(.el-textarea__inner) {
    font-size: 13px;
    line-height: 1.5;
  }
}

@media (max-width: 480px) {
  .textarea-container {
    width: 100%;
  }

  .input-actions {
    flex-direction: column;
    gap: 8px;
    align-items: stretch;
  }

  .actions-left,
  .actions-right {
    justify-content: center;
  }
}

/* 动画过渡效果 */
:deep(.el-textarea) {
  transition: height 0.3s ease, min-height 0.3s ease, max-height 0.3s ease;
}

:deep(.el-textarea__inner) {
  transition:
    height 0.3s ease,
    min-height 0.3s ease,
    max-height 0.3s ease,
    border-color 0.3s ease,
    box-shadow 0.3s ease;
}

/* 滚动条样式优化 */
:deep(.el-textarea__inner::-webkit-scrollbar) {
  width: 6px;
  height: 6px;
}

:deep(.el-textarea__inner::-webkit-scrollbar-track) {
  background: #f1f1f1;
  border-radius: 3px;
}

:deep(.el-textarea__inner::-webkit-scrollbar-thumb) {
  background: #c1c1c1;
  border-radius: 3px;
  transition: background 0.3s ease;
}

:deep(.el-textarea__inner::-webkit-scrollbar-thumb:hover) {
  background: #a8a8a8;
}

/* 触摸设备优化 */
@media (hover: none) and (pointer: coarse) {
  .textarea-resize-handle {
    width: 24px;
    height: 24px;
    opacity: 0.8;
  }

  .textarea-expand-button {
    width: 32px;
    height: 32px;
  }
}

@keyframes rotate {
  from {
    transform: rotate(0deg);
  }

  to {
    transform: rotate(360deg);
  }
}

/* 响应式设计 */
@media (max-width: 768px) {
  .provider-checkboxes {
    justify-content: center;
  }

  .model-selector {
    padding: 12px;
  }

  .provider-option {
    padding: 10px 12px;
  }
}
</style>
