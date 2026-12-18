<template>
  <el-dialog
    :model-value="modelValue"
    title="新建分类"
    width="400px"
    :close-on-click-modal="false"
    @update:model-value="handleVisibleChange"
  >
    <el-form
      ref="categoryFormRef"
      :model="categoryFormData"
      :rules="categoryFormRules"
      label-width="80px"
    >
      <el-form-item
        label="分类名称"
        prop="name"
      >
        <el-input
          v-model="categoryFormData.name"
          placeholder="输入分类名称"
          maxlength="20"
          show-word-limit
        />
      </el-form-item>
    </el-form>

    <template #footer>
      <el-button @click="closeDialog">
        取消
      </el-button>
      <el-button
        type="primary"
        @click="handleSaveCategory"
      >
        确定
      </el-button>
    </template>
  </el-dialog>
</template>

<script setup lang="ts">
import { logger } from '../../utils/logger'
import { ref, watch } from 'vue'
import { ElMessage, type FormInstance, type FormRules } from 'element-plus'

const props = defineProps<{
  modelValue: boolean
  existingCategories: string[]
}>()

const emit = defineEmits<{
  'update:modelValue': [value: boolean]
  saved: [name: string]
}>()

const categoryFormRef = ref<FormInstance>()

const categoryFormData = ref({
  name: ''
})

const categoryFormRules: FormRules = {
  name: [
    { required: true, message: '请输入分类名称', trigger: 'blur' },
    {
      min: 1, max: 20, message: '分类名称长度在 1 到 20 个字符', trigger: 'blur'
    }
  ]
}

watch(() => props.modelValue, (visible) => {
  if (visible) {
    categoryFormData.value.name = ''
  }
})

const handleVisibleChange = (value: boolean): void => {
  emit('update:modelValue', value)
}

const closeDialog = (): void => {
  emit('update:modelValue', false)
}

const handleSaveCategory = async(): Promise<void> => {
  if (!categoryFormRef.value) return

  try {
    await categoryFormRef.value.validate()
    const newCategory = categoryFormData.value.name.trim()

    if (props.existingCategories.includes(newCategory)) {
      ElMessage.warning('该分类已存在')
      return
    }

    emit('update:modelValue', false)
    emit('saved', newCategory)
  } catch (error) {
    logger.debug('分类表单校验未通过', error)
  }
}
</script>
