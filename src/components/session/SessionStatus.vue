<template>
  <div class="session-status">
    <div class="session-header">
      <h3>登录状态</h3>
      <el-button
        size="small"
        :loading="isRefreshing"
        @click="refreshAllSessions"
      >
        刷新状态
      </el-button>
    </div>

    <div class="session-list">
      <div
        v-for="provider in providers"
        :key="provider.id"
        class="session-item"
        :class="{ 'logged-in': getStatus(provider) === 'logged-in' }"
      >
        <div class="provider-info">
          <img
            :src="provider.icon"
            :alt="provider.name"
            class="provider-icon"
          >
          <span class="provider-name">{{ provider.name }}</span>
        </div>

        <div class="session-actions">
          <el-tag
            :type="getTagType(provider)"
            size="small"
          >
            {{ getStatusText(provider) }}
          </el-tag>

          <el-button-group size="small">
            <el-button
              :loading="loadingStates[provider.id]"
              @click="checkSingleSession(provider.id)"
            >
              检查
            </el-button>

            <el-button
              type="danger"
              :loading="clearingStates[provider.id]"
              @click="clearSession(provider.id)"
            >
              清除
            </el-button>
          </el-button-group>
        </div>
      </div>
    </div>

    <div class="session-summary">
      <el-statistic
        title="已登录网站"
        :value="loggedInCount"
        :total="totalCount"
        :suffix="`/ ${totalCount}`"
      />
    </div>
  </div>
</template>

<script setup lang="ts">
import { logger } from '../../utils/logger'
import { ref, computed, onMounted } from 'vue'
import { ElMessage, ElNotification } from 'element-plus'
import type { AIProvider, LoginStatus } from '../../types'
import { useChatStore } from '../../stores'

interface Props {
  providers: AIProvider[]
}

const props = defineProps<Props>()
const chatStore = useChatStore()

const isRefreshing = ref(false)
const loadingStates = ref<Record<string, boolean>>({})
const clearingStates = ref<Record<string, boolean>>({})

const getStatus = (provider: AIProvider): LoginStatus => {
  if (provider.loginStatus) return provider.loginStatus
  return provider.isLoggedIn ? 'logged-in' : 'logged-out'
}

const getStatusText = (provider: AIProvider): string => {
  const status = getStatus(provider)
  if (status === 'logged-in') return '已登录'
  if (status === 'unverified') return '待验证'
  return '未登录'
}

const getTagType = (provider: AIProvider): 'success' | 'warning' | 'info' => {
  const status = getStatus(provider)
  if (status === 'logged-in') return 'success'
  if (status === 'unverified') return 'warning'
  return 'info'
}

const loggedInCount = computed(
  () => props.providers.filter((provider) => getStatus(provider) === 'logged-in').length
)
const totalCount = computed(() => props.providers.length)

const getProvider = (providerId: string): AIProvider | undefined =>
  props.providers.find((provider) => provider.id === providerId)

const checkSessionSilent = async(providerId: string): Promise<LoginStatus> => {
  if (!window.electronAPI) return 'logged-out'

  loadingStates.value[providerId] = true

  try {
    const result = await window.electronAPI.checkSession({ providerId })
    const current = getProvider(providerId)
    const currentStatus = current ? getStatus(current) : 'logged-out'

    // 分区有数据但页面尚未验证；已登录状态不降级
    const status: LoginStatus = result.hasCookies
      ? (currentStatus === 'logged-in' ? 'logged-in' : 'unverified')
      : 'logged-out'

    chatStore.updateProviderLoginStatus(providerId, status)
    return status
  } catch (error) {
    logger.error(`Failed to check session for ${providerId}:`, error)
    const current = getProvider(providerId)
    return current ? getStatus(current) : 'logged-out'
  } finally {
    loadingStates.value[providerId] = false
  }
}

const checkSingleSession = async(providerId: string): Promise<void> => {
  const status = await checkSessionSilent(providerId)
  const name = getProviderName(providerId)

  if (status === 'logged-in') {
    ElMessage.success(`${name} 会话有效`)
  } else if (status === 'unverified') {
    ElMessage.info(`${name} 有登录数据，等待页面验证`)
  } else {
    ElMessage.info(`${name} 未登录`)
  }
}

const clearSession = async(providerId: string): Promise<void> => {
  if (!window.electronAPI) return

  clearingStates.value[providerId] = true

  try {
    const response = await window.electronAPI.clearSession({ providerId })

    if (response.success) {
      chatStore.updateProviderLoginStatus(providerId, 'logged-out')
      ElMessage.success(`${getProviderName(providerId)} 会话已清除`)
    } else {
      ElMessage.error(`清除 ${getProviderName(providerId)} 会话失败`)
    }
  } catch (error) {
    logger.error(`Failed to clear session for ${providerId}:`, error)
    ElMessage.error(`清除 ${getProviderName(providerId)} 会话失败`)
  } finally {
    clearingStates.value[providerId] = false
  }
}

const refreshAllSessions = async(): Promise<void> => {
  isRefreshing.value = true

  try {
    const results = await Promise.allSettled(
      props.providers.map((provider) => checkSessionSilent(provider.id))
    )

    const loggedIn: string[] = []
    const unverified: string[] = []
    const notLoggedIn: string[] = []
    const failed: string[] = []

    props.providers.forEach((provider, index) => {
      const result = results[index]
      if (result.status === 'rejected') {
        failed.push(provider.name)
        return
      }
      if (result.value === 'logged-in') {
        loggedIn.push(provider.name)
      } else if (result.value === 'unverified') {
        unverified.push(provider.name)
      } else {
        notLoggedIn.push(provider.name)
      }
    })

    const lines: string[] = []
    if (loggedIn.length > 0) {
      lines.push(
        `<div style="color:var(--el-color-success);margin:4px 0">✅ 已登录 (${loggedIn.length}): ${loggedIn.join('、')}</div>`
      )
    }
    if (unverified.length > 0) {
      lines.push(
        `<div style="color:var(--el-color-warning);margin:4px 0">🟡 待验证 (${unverified.length}): ${unverified.join('、')}</div>`
      )
    }
    if (notLoggedIn.length > 0) {
      lines.push(
        `<div style="color:var(--el-color-info);margin:4px 0">⚪ 未登录 (${notLoggedIn.length}): ${notLoggedIn.join('、')}</div>`
      )
    }
    if (failed.length > 0) {
      lines.push(
        `<div style="color:var(--el-color-danger);margin:4px 0">❌ 检测失败 (${failed.length}): ${failed.join('、')}</div>`
      )
    }

    ElNotification({
      title: `状态刷新完成 — ${loggedIn.length}/${props.providers.length} 已登录`,
      dangerouslyUseHTMLString: true,
      message: lines.join(''),
      type: failed.length > 0 ? 'warning' : 'success',
      duration: 5000,
      position: 'top-right'
    })
  } catch (error) {
    logger.error('Failed to refresh all sessions:', error)
    ElMessage.error('刷新会话状态失败')
  } finally {
    isRefreshing.value = false
  }
}

const getProviderName = (providerId: string): string => {
  const provider = getProvider(providerId)
  return provider?.name || providerId
}

const initializeStates = (): void => {
  props.providers.forEach((provider) => {
    loadingStates.value[provider.id] = false
    clearingStates.value[provider.id] = false
  })
}

onMounted(async() => {
  initializeStates()
  await Promise.allSettled(props.providers.map((provider) => checkSessionSilent(provider.id)))
})
</script>

<style scoped>
.session-status {
  padding: 16px;
  background: var(--el-bg-color);
  border-radius: 8px;
  border: 1px solid var(--el-border-color);
}

.session-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 16px;
}

.session-header h3 {
  margin: 0;
  color: var(--el-text-color-primary);
}

.session-item {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 12px;
  background: var(--el-bg-color-page);
  border-radius: 6px;
  border: 1px solid var(--el-border-color-lighter);
  margin-bottom: 8px;
  transition: all 0.3s ease;
}

.session-item:hover {
  border-color: var(--el-border-color);
}

.session-item.logged-in {
  border-color: var(--el-color-success-light-7);
  background: var(--el-color-success-light-9);
}

.provider-info {
  display: flex;
  align-items: center;
  gap: 8px;
}

.provider-icon {
  width: 20px;
  height: 20px;
  border-radius: 4px;
}

.provider-name {
  font-weight: 500;
  color: var(--el-text-color-primary);
}

.session-actions {
  display: flex;
  align-items: center;
  gap: 8px;
}

.session-summary {
  margin-top: 16px;
  padding-top: 16px;
  border-top: 1px solid var(--el-border-color-lighter);
  text-align: center;
}

:deep(.el-statistic__content) {
  font-size: 18px;
}

:deep(.el-statistic__number) {
  color: var(--el-color-primary);
}
</style>
