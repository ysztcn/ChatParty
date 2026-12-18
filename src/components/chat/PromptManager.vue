<template>
  <div class="prompt-manager">
    <el-dialog
      v-model="dialogVisible"
      title="Prompt 管理器"
      width="90%"
      :close-on-click-modal="false"
      class="prompt-manager-dialog"
    >
      <div class="prompt-manager-content">
        <div class="prompt-sidebar">
          <div class="sidebar-header">
            <el-input
              v-model="searchKeyword"
              placeholder="搜索 prompt..."
              :prefix-icon="Search"
              clearable
              class="search-input"
            />
            <el-button
              type="primary"
              :icon="Plus"
              @click="handleCreate"
            >
              新建 Prompt
            </el-button>
          </div>

          <div class="category-filter">
            <div class="category-header">
              <el-radio-group
                v-model="selectedCategory"
                size="small"
              >
                <el-radio-button label="all">
                  全部
                </el-radio-button>
                <el-radio-button label="favorite">
                  收藏
                </el-radio-button>
                <el-radio-button
                  v-for="category in categories"
                  :key="category"
                  :label="category"
                >
                  {{ category }}
                </el-radio-button>
              </el-radio-group>
              <div class="category-actions">
                <el-button
                  type="primary"
                  :icon="Plus"
                  size="small"
                  @click="handleCreateCategory"
                >
                  新建分类
                </el-button>
                <el-button
                  v-if="selectedCategory !== 'all' && selectedCategory !== 'favorite'"
                  type="danger"
                  :icon="Delete"
                  size="small"
                  @click="handleDeleteCategory"
                >
                  删除分类
                </el-button>
              </div>
            </div>
          </div>

          <div class="prompt-list">
            <div
              v-for="prompt in filteredPrompts"
              :key="prompt.id"
              class="prompt-item"
              :class="{ active: selectedPromptId === prompt.id }"
              draggable="true"
              @click="handleSelectPrompt(prompt)"
              @dblclick="handleApplyPrompt(prompt)"
              @dragstart="handleDragStart($event, prompt)"
              @dragover="handleDragOver($event)"
              @drop="handleDrop($event, prompt)"
            >
              <div class="prompt-item-header">
                <el-icon class="drag-handle">
                  <Rank />
                </el-icon>
                <span class="prompt-name">{{ prompt.name }}</span>
                <el-icon
                  class="favorite-icon"
                  :class="{ active: prompt.isFavorite }"
                  @click.stop="toggleFavorite(prompt)"
                >
                  <Star />
                </el-icon>
              </div>
              <div class="prompt-item-preview">
                {{ prompt.content.substring(0, 50) }}...
              </div>
              <div class="prompt-item-footer">
                <el-tag
                  size="small"
                  type="info"
                >
                  {{ prompt.category }}
                </el-tag>
                <el-tag
                  size="small"
                  type="success"
                >
                  {{ prompt.useCount }} 次使用
                </el-tag>
              </div>
            </div>
          </div>
        </div>

        <div class="prompt-main">
          <div
            v-if="selectedPrompt"
            class="prompt-detail"
          >
            <div class="detail-header">
              <h3>{{ selectedPrompt.name }}</h3>
              <div class="detail-actions">
                <el-button
                  type="primary"
                  :icon="Position"
                  @click="handleApplyPrompt(selectedPrompt)"
                >
                  应用到输入框
                </el-button>
                <el-button
                  :icon="Edit"
                  @click="handleEdit(selectedPrompt)"
                >
                  编辑
                </el-button>
                <el-button
                  :icon="Share"
                  @click="handleShare(selectedPrompt)"
                >
                  分享
                </el-button>
                <el-button
                  type="danger"
                  :icon="Delete"
                  @click="handleDelete(selectedPrompt)"
                >
                  删除
                </el-button>
              </div>
            </div>

            <div class="detail-meta">
              <el-tag>{{ selectedPrompt.category }}</el-tag>
              <el-tag type="info">
                创建于 {{ formatDate(selectedPrompt.createdAt) }}
              </el-tag>
              <el-tag type="success">
                使用次数: {{ selectedPrompt.useCount }}
              </el-tag>
              <el-tag type="warning">
                最后使用: {{ formatDate(selectedPrompt.lastUsedAt) }}
              </el-tag>
            </div>

            <div class="detail-content">
              <h4>Prompt 内容</h4>
              <div class="content-editor">
                <el-input
                  v-model="selectedPrompt.content"
                  type="textarea"
                  :rows="10"
                  placeholder="输入 prompt 内容，可以使用 {{user_input}} 作为替换符..."
                  @input="handleContentChange"
                />
              </div>
            </div>

            <div class="detail-variables">
              <h4>变量说明</h4>
              <div class="variables-list">
                <el-tag
                  v-for="variable in extractVariables(selectedPrompt.content)"
                  :key="variable"
                  class="variable-tag"
                  type="warning"
                >
                  {{ variable }}
                </el-tag>
                <span
                  v-if="extractVariables(selectedPrompt.content).length === 0"
                  class="no-variables"
                >
                  当前 prompt 中没有使用变量
                </span>
              </div>
            </div>

            <div class="detail-history">
              <h4>使用历史</h4>
              <el-timeline>
                <el-timeline-item
                  v-for="(history, index) in useHistory.slice(0, 5)"
                  :key="index"
                  :timestamp="formatDate(history.timestamp)"
                >
                  {{ history.context }}
                </el-timeline-item>
              </el-timeline>
            </div>
          </div>

          <div
            v-else
            class="prompt-empty"
          >
            <el-empty description="选择一个 prompt 查看详情" />
          </div>
        </div>
      </div>

      <template #footer>
        <div class="dialog-footer">
          <el-button @click="handleExport">
            导出配置
          </el-button>
          <el-button @click="handleImport">
            导入配置
          </el-button>
          <el-button @click="handleResetToDefault">
            重置为默认模板
          </el-button>
          <el-button
            type="primary"
            @click="dialogVisible = false"
          >
            关闭
          </el-button>
        </div>
      </template>
    </el-dialog>

    <PromptEditorDialog
      v-model="editDialogVisible"
      :prompt="editPrompt"
      :categories="categories"
      :variables="availableVariables"
      :default-category="editDefaultCategory"
      @saved="handleSaved"
    />

    <PromptCategoryDialog
      v-model="categoryDialogVisible"
      :existing-categories="categories"
      @saved="handleCategorySaved"
    />

    <input
      ref="fileInputRef"
      type="file"
      accept=".json"
      style="display: none"
      @change="handleFileImport"
    >
  </div>
</template>

<script setup lang="ts">
import { logger } from '../../utils/logger'
import {
  ref, computed, onMounted, watch
} from 'vue'
import {
  Search, Plus, Edit, Delete, Position, Share, Star, Rank
} from '@element-plus/icons-vue'
import { ElMessage } from 'element-plus'
import PromptEditorDialog from './PromptEditorDialog.vue'
import PromptCategoryDialog from './PromptCategoryDialog.vue'
import { usePromptLibrary, type PromptFormInput } from '../../composables/usePromptLibrary'
import { extractPromptVariables } from '../../utils/promptLibrary'
import type { Prompt } from '../../types/prompt'

const props = defineProps<{
  modelValue: boolean
  userInput?: string
}>()

const emit = defineEmits<{
  'update:modelValue': [value: boolean]
  'apply-prompt': [prompt: Prompt, userInput?: string]
}>()

const dialogVisible = computed({
  get: () => props.modelValue,
  set: (value: boolean) => emit('update:modelValue', value)
})

const editDialogVisible = ref(false)
const categoryDialogVisible = ref(false)
const editPrompt = ref<Prompt | null>(null)
const editDefaultCategory = ref<string | undefined>(undefined)
const fileInputRef = ref<HTMLInputElement>()
const draggedPrompt = ref<Prompt | null>(null)

const {
  categories,
  useHistory,
  selectedCategory,
  searchKeyword,
  selectedPromptId,
  availableVariables,
  filteredPrompts,
  selectedPrompt,
  loadPrompts,
  savePrompt,
  deletePrompt,
  selectPrompt,
  applyPrompt,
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
} = usePromptLibrary({
  getUserInput: () => props.userInput,
  onApply: (prompt, userInput) => emit('apply-prompt', prompt, userInput)
})

const extractVariables = extractPromptVariables

const handleCreate = (): void => {
  editPrompt.value = null
  editDefaultCategory.value = undefined
  editDialogVisible.value = true
}

const handleEdit = (prompt: Prompt): void => {
  editPrompt.value = prompt
  editDefaultCategory.value = undefined
  editDialogVisible.value = true
}

const handleSaved = (input: PromptFormInput): void => {
  savePrompt(input)
  editDialogVisible.value = false
}

const handleDelete = async(prompt: Prompt): Promise<void> => {
  await deletePrompt(prompt)
}

const handleSelectPrompt = (prompt: Prompt): void => {
  selectPrompt(prompt)
}

const handleApplyPrompt = (prompt: Prompt): void => {
  applyPrompt(prompt)
}

const handleContentChange = (): void => {
  if (selectedPrompt.value) {
    markPromptUsed(selectedPrompt.value)
  }
}

const handleCreateCategory = (): void => {
  categoryDialogVisible.value = true
}

const handleCategorySaved = (newCategory: string): void => {
  if (!createCategory(newCategory)) return

  editPrompt.value = null
  editDefaultCategory.value = newCategory
  editDialogVisible.value = true
  selectedCategory.value = newCategory
  ElMessage.success('分类创建成功，请创建第一个 prompt')
}

const handleDeleteCategory = async(): Promise<void> => {
  await deleteCategory()
}

const handleExport = (): void => {
  exportPrompts()
}

const handleImport = (): void => {
  if (fileInputRef.value) {
    fileInputRef.value.click()
  }
}

const handleFileImport = (event: Event): void => {
  const target = event.target as HTMLInputElement
  const file = target.files?.[0]

  if (file) {
    const reader = new FileReader()
    reader.onload = (e) => {
      try {
        const importedData = JSON.parse(e.target?.result as string)
        importPrompts(importedData)
      } catch (error) {
        logger.error('导入失败:', error)
        ElMessage.error('导入失败，文件格式错误')
      }
    }
    reader.readAsText(file)
  }

  if (target) {
    target.value = ''
  }
}

const handleResetToDefault = async(): Promise<void> => {
  await resetToDefault()
}

const handleShare = (prompt: Prompt): void => {
  sharePrompt(prompt)
}

const handleDragStart = (event: DragEvent, prompt: Prompt): void => {
  draggedPrompt.value = prompt
  if (event.dataTransfer) {
    event.dataTransfer.effectAllowed = 'move'
  }
}

const handleDragOver = (event: DragEvent): void => {
  event.preventDefault()
  if (event.dataTransfer) {
    event.dataTransfer.dropEffect = 'move'
  }
}

const handleDrop = (event: DragEvent, targetPrompt: Prompt): void => {
  event.preventDefault()

  if (draggedPrompt.value && draggedPrompt.value.id !== targetPrompt.id) {
    reorderPrompts(draggedPrompt.value.id, targetPrompt.id)
  }

  draggedPrompt.value = null
}

onMounted(() => {
  loadPrompts()
})

watch(() => props.modelValue, (newVal) => {
  if (newVal) {
    loadPrompts()
  }
})
</script>

<style scoped lang="css">
.prompt-manager :deep(.prompt-manager-dialog) .el-dialog__body {
  padding: 0;
}

.prompt-manager-content {
  display: flex;
  height: 600px;
  border-top: 1px solid var(--el-border-color);
}

.prompt-sidebar {
  width: 320px;
  border-right: 1px solid var(--el-border-color);
  display: flex;
  flex-direction: column;
  background-color: var(--el-fill-color-light);
}

.sidebar-header {
  padding: 16px;
  border-bottom: 1px solid var(--el-border-color);
}

.search-input {
  margin-bottom: 12px;
}

.category-filter {
  padding: 8px 16px;
  border-bottom: 1px solid var(--el-border-color);
  overflow-x: auto;
}

.category-header {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.category-header :deep(.el-radio-group) {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}

.category-header :deep(.el-radio-button) {
  margin: 2px;
}

.category-actions {
  display: flex;
  gap: 8px;
  justify-content: flex-end;
}

.prompt-list {
  flex: 1;
  overflow-y: auto;
  padding: 8px;
}

.prompt-item {
  padding: 12px;
  margin-bottom: 8px;
  background-color: var(--el-bg-color);
  border: 1px solid var(--el-border-color);
  border-radius: 4px;
  cursor: pointer;
  transition: all 0.3s;
}

.prompt-item:hover {
  border-color: var(--el-color-primary);
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.1);
}

.prompt-item.active {
  border-color: var(--el-color-primary);
  background-color: var(--el-color-primary-light-9);
}

.prompt-item-header {
  display: flex;
  align-items: center;
  margin-bottom: 8px;
}

.drag-handle {
  margin-right: 8px;
  cursor: move;
  color: var(--el-text-color-secondary);
}

.prompt-name {
  flex: 1;
  font-weight: 500;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.favorite-icon {
  margin-left: 8px;
  color: var(--el-text-color-secondary);
  cursor: pointer;
  transition: color 0.3s;
}

.favorite-icon.active {
  color: var(--el-color-warning);
}

.favorite-icon:hover {
  color: var(--el-color-warning);
}

.prompt-item-preview {
  font-size: 12px;
  color: var(--el-text-color-secondary);
  margin-bottom: 8px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.prompt-item-footer {
  display: flex;
  gap: 4px;
  flex-wrap: wrap;
}

.prompt-main {
  flex: 1;
  overflow-y: auto;
  padding: 20px;
}

.prompt-detail .detail-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 16px;
  padding-bottom: 16px;
  border-bottom: 1px solid var(--el-border-color);
}

.prompt-detail .detail-header h3 {
  margin: 0;
  font-size: 20px;
}

.prompt-detail .detail-header .detail-actions {
  display: flex;
  gap: 8px;
}

.prompt-detail .detail-meta {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
  margin-bottom: 20px;
}

.prompt-detail .detail-content {
  margin-bottom: 20px;
}

.prompt-detail .detail-content h4 {
  margin: 0 0 12px 0;
  font-size: 16px;
}

.prompt-detail .detail-content .content-editor :deep(.el-textarea__inner) {
  font-family: 'Courier New', monospace;
  line-height: 1.6;
}

.prompt-detail .detail-variables {
  margin-bottom: 20px;
}

.prompt-detail .detail-variables h4 {
  margin: 0 0 12px 0;
  font-size: 16px;
}

.prompt-detail .detail-variables .variables-list {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
  min-height: 32px;
}

.prompt-detail .detail-variables .variables-list .no-variables {
  color: var(--el-text-color-secondary);
  font-size: 14px;
}

.prompt-detail .detail-history h4 {
  margin: 0 0 12px 0;
  font-size: 16px;
}

.prompt-empty {
  display: flex;
  align-items: center;
  justify-content: center;
  height: 100%;
}

.dialog-footer {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
}

@media (max-width: 768px) {
  .prompt-manager-content {
    flex-direction: column;
    height: 500px;
  }

  .prompt-sidebar {
    width: 100%;
    height: 200px;
    border-right: none;
    border-bottom: 1px solid var(--el-border-color);
  }

  .prompt-main {
    height: 300px;
  }
}
</style>
