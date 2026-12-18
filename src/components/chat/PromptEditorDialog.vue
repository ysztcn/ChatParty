<template>
  <el-dialog
    :model-value="modelValue"
    :title="isEditMode ? '编辑 Prompt' : '新建 Prompt'"
    width="60%"
    :close-on-click-modal="false"
    @update:model-value="handleVisibleChange"
  >
    <el-form
      ref="formRef"
      :model="formData"
      :rules="formRules"
      label-width="100px"
    >
      <el-form-item
        label="名称"
        prop="name"
      >
        <el-input
          v-model="formData.name"
          placeholder="输入 prompt 名称"
        />
      </el-form-item>

      <el-form-item
        label="分类"
        prop="category"
      >
        <el-select
          v-model="formData.category"
          placeholder="选择或输入分类"
          filterable
          allow-create
          @change="handleCategoryChange"
        >
          <el-option
            v-for="category in categories"
            :key="category"
            :label="category"
            :value="category"
          />
        </el-select>
      </el-form-item>

      <el-form-item
        label="内容"
        prop="content"
      >
        <el-input
          ref="contentTextareaRef"
          v-model="formData.content"
          type="textarea"
          :rows="12"
          placeholder="输入 prompt 内容，可以使用 {{user_input}} 作为替换符..."
        />
      </el-form-item>

      <el-form-item label="变量提示">
        <div class="variables-hint">
          <p>可用的变量：</p>
          <el-tag
            v-for="variable in variables"
            :key="variable.name"
            class="variable-hint-tag"
            @click="insertVariable(variable.name)"
          >
            {{ variable.name }} - {{ variable.description }}
          </el-tag>
        </div>
      </el-form-item>

      <el-form-item label="描述">
        <el-input
          v-model="formData.description"
          type="textarea"
          :rows="3"
          placeholder="输入 prompt 描述（可选）"
        />
      </el-form-item>
    </el-form>

    <template #footer>
      <el-button @click="closeDialog">
        取消
      </el-button>
      <el-button
        type="primary"
        @click="handleSave"
      >
        保存
      </el-button>
    </template>
  </el-dialog>
</template>

<script setup lang="ts">
import { logger } from '../../utils/logger'
import { ref, watch, nextTick } from 'vue'
import { type FormInstance, type FormRules } from 'element-plus'
import type { Prompt, PromptVariable } from '../../types/prompt'
import type { PromptFormInput } from '../../composables/usePromptLibrary'

const props = defineProps<{
  modelValue: boolean
  prompt: Prompt | null
  categories: string[]
  variables: PromptVariable[]
  defaultCategory?: string
}>()

const emit = defineEmits<{
  'update:modelValue': [value: boolean]
  saved: [input: PromptFormInput]
}>()

const formRef = ref<FormInstance>()
const contentTextareaRef = ref<{ textarea?: HTMLTextAreaElement }>()

const formData = ref<PromptFormInput>({
  id: '',
  name: '',
  content: '',
  category: '',
  description: ''
})

const formRules: FormRules = {
  name: [
    { required: true, message: '请输入 prompt 名称', trigger: 'blur' }
  ],
  content: [
    { required: true, message: '请输入 prompt 内容', trigger: 'blur' }
  ],
  category: [
    { required: true, message: '请选择或输入分类', trigger: 'change' }
  ]
}

const isEditMode = ref(false)

const fillForm = (): void => {
  if (props.prompt) {
    isEditMode.value = true
    formData.value = {
      id: props.prompt.id,
      name: props.prompt.name,
      content: props.prompt.content,
      category: props.prompt.category,
      description: props.prompt.description || ''
    }
  } else {
    isEditMode.value = false
    formData.value = {
      id: '',
      name: '',
      content: '',
      category: props.defaultCategory || props.categories[0] || '默认',
      description: ''
    }
  }
}

watch(() => props.modelValue, (visible) => {
  if (visible) {
    fillForm()
  }
})

watch(() => props.prompt, () => {
  if (props.modelValue) {
    fillForm()
  }
})

watch(() => props.defaultCategory, () => {
  if (props.modelValue) {
    fillForm()
  }
})

const handleVisibleChange = (value: boolean): void => {
  emit('update:modelValue', value)
}

const closeDialog = (): void => {
  emit('update:modelValue', false)
}

const handleCategoryChange = (value: string): void => {
  formData.value.category = value
}

const insertVariable = (variableName: string): void => {
  if (!contentTextareaRef.value) return

  const { textarea } = contentTextareaRef.value
  if (!textarea) return

  const start = textarea.selectionStart
  const end = textarea.selectionEnd
  const text = formData.value.content
  const before = text.substring(0, start)
  const after = text.substring(end)
  formData.value.content = `${before}${variableName}${after}`

  nextTick(() => {
    textarea.focus()
    textarea.selectionStart = start + variableName.length
    textarea.selectionEnd = start + variableName.length
  })
}

const handleSave = async(): Promise<void> => {
  if (!formRef.value) return

  try {
    await formRef.value.validate()
    emit('saved', { ...formData.value })
  } catch (error) {
    logger.debug('Prompt 表单校验未通过', error)
  }
}
</script>

<style scoped lang="css">
.variables-hint p {
  margin: 0 0 8px 0;
  color: var(--el-text-color-secondary);
}

.variables-hint .variable-hint-tag {
  margin: 4px;
  cursor: pointer;
  transition: all 0.3s;
}

.variables-hint .variable-hint-tag:hover {
  transform: translateY(-2px);
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.1);
}
</style>
