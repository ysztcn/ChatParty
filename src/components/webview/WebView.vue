<template>
  <div
    class="webview-wrapper"
    :class="{ loading: isLoading, error: hasError }"
  >
    <!-- 加载状态 -->
    <div
      v-if="isLoading"
      class="loading-overlay"
    >
      <el-icon class="loading-icon">
        <Loading />
      </el-icon>
      <p>正在加载 {{ provider.name }}...</p>
    </div>

    <!-- 错误状态 -->
    <div
      v-if="hasError"
      class="error-overlay"
    >
      <el-icon class="error-icon">
        <Warning />
      </el-icon>
      <p>{{ errorMessage }}</p>
      <el-button
        type="primary"
        @click="retry"
      >
        重试
      </el-button>
    </div>

    <!-- WebView容器 -->
    <div
      :id="webviewId"
      class="webview-container"
      :style="{
        visibility: hasError ? 'hidden' : 'visible',
        opacity: isLoading && isInitialLoad ? '0.5' : '1'
      }"
    />
  </div>
</template>

<script setup lang="ts">
import { logger } from '../../utils/logger'
import {
  ref, computed, onMounted, onUnmounted, watch
} from 'vue'
import { Loading, Warning } from '@element-plus/icons-vue'
import { ElMessage } from 'element-plus'
import type { AIProvider, LoginStatus } from '@/types'
import { getSendMessageScript } from '@/providers/scripts/send'
import { getLoginCheckScript } from '@/providers/scripts/loginCheck'
import { getProviderCapabilities, resolveOriginalProviderId } from '@/providers/registry'
import { getConfigValue } from '@/utils/configStorage'
import { webviewLoadQueue } from '@/utils/webviewLoadQueue'

// Props
interface Props {
  provider: AIProvider
  width?: number
  height?: number
  autoLoad?: boolean
}

const props = withDefaults(defineProps<Props>(), {
  width: 800,
  height: 600,
  autoLoad: true
})

// Emits
interface Emits {
  (e: 'ready'): void
  (e: 'loading', loading: boolean): void
  (e: 'error', error: string): void
  (e: 'login-status-changed', status: LoginStatus): void
  (e: 'title-changed', title: string): void
  (e: 'url-changed', url: string): void
}

const emit = defineEmits<Emits>()

// 响应式数据
const isLoading = ref(false)
const hasError = ref(false)
const errorMessage = ref('')
const webviewElement = ref<Electron.WebviewTag | null>(null)
const retryCount = ref(0)
const maxRetries = 3
const loginCheckTimer = ref<NodeJS.Timeout | null>(null)
const isInitialLoad = ref(true)
const currentUrl = ref('')

// 页面加载完成后的稳定期复查定时器：SPA 首屏渲染慢，首次检测会把已登录误判为未登录
const settleCheckTimers: ReturnType<typeof setTimeout>[] = []
const SETTLE_CHECK_DELAYS = [1000, 2500, 5000, 9000, 15000, 22000]
const SETTLE_FINAL_DELAY = 30000
const LOAD_SLOT_TIMEOUT_MS = 20000

// 加载队列槽位：加载完成/失败/超时后释放，让后续排队的 webview 开始加载
let releaseLoadSlot: (() => void) | null = null
let loadSlotTimer: ReturnType<typeof setTimeout> | null = null

const finishLoadSlot = (): void => {
  if (loadSlotTimer) {
    clearTimeout(loadSlotTimer)
    loadSlotTimer = null
  }
  if (releaseLoadSlot) {
    releaseLoadSlot()
    releaseLoadSlot = null
  }
}

// 计算属性
const webviewId = computed(() => `webview-${props.provider.id}`)

// 计算原始 providerId（处理 summary- 前缀）
const originalProviderId = computed(() => resolveOriginalProviderId(props.provider.id))

const capabilities = computed(() => getProviderCapabilities(originalProviderId.value))

// 计算 partition - 对于总结模型，使用原模型的 partition
const partition = computed(() => `persist:${originalProviderId.value}`)

/**
 * 创建WebView元素
 */
const createWebView = async(): Promise<void> => {
  const container = document.getElementById(webviewId.value)
  if (!container) {
    logger.error(`WebView container not found: ${webviewId.value}`)
    return
  }

  // 限制同时加载的 webview 数量，避免启动时多个站点同时争抢 CPU/网络
  finishLoadSlot()
  releaseLoadSlot = await webviewLoadQueue.acquire()
  loadSlotTimer = setTimeout(finishLoadSlot, LOAD_SLOT_TIMEOUT_MS)

  // 等待队列期间组件可能已卸载
  if (!document.getElementById(webviewId.value)) {
    finishLoadSlot()
    return
  }

  // 清空容器
  container.innerHTML = ''

  // 创建webview元素
  const webview = document.createElement('webview') as Electron.WebviewTag
  webview.id = `${webviewId.value}-element`
  webview.src = props.provider.url
  webview.style.width = '100%'
  webview.style.height = '100%'
  webview.style.border = 'none'

  // 初始化URL状态
  currentUrl.value = props.provider.url
  isInitialLoad.value = true

  // 设置webview属性
  webview.setAttribute('nodeintegration', 'false')
  webview.setAttribute('websecurity', 'true')
  webview.setAttribute('allowpopups', 'true')
  webview.setAttribute('useragent', getUserAgent())
  webview.setAttribute('partition', partition.value)

  // 设置preload脚本
  if (window.electronAPI) {
    try {
      const preloadPath = await window.electronAPI.getPreloadPath('webview-preload.js')
      webview.setAttribute('preload', `file://${preloadPath}`)
    } catch (e) {
      logger.error('Failed to get preload path:', e)
    }
  }

  // 加载前先应用代理配置，避免页面先以其他出口IP完成加载与验证再切换代理
  await applyStoredProxy()

  // 绑定事件（在插入DOM前绑定，避免did-attach等早期事件在appendChild时触发而丢失）
  bindWebViewEvents(webview)

  // 添加到容器
  container.appendChild(webview)
  webviewElement.value = webview
}

/**
 * 获取用户代理字符串
 * Gemini与Grok使用固定UA，与主进程会话伪装一致；其他provider移除Electron标识
 */
const getUserAgent = (): string => {
  if (capabilities.value.sessionProfile === 'gemini') {
    return GEMINI_USER_AGENT
  }
  if (capabilities.value.sessionProfile === 'grok') {
    return GROK_USER_AGENT
  }
  const baseUA = navigator.userAgent
  return baseUA.replace(/Electron\/[\d.]+\s/, '')
}

/**
 * 加载前应用已保存的代理配置，与AICard代理对话框使用同一份存储
 */
interface StoredProxyConfig {
  enabled?: boolean
  protocol?: string
  address?: string
  port?: string
}

const applyStoredProxy = async(): Promise<void> => {
  if (!window.electronAPI) return

  const stored = getConfigValue<StoredProxyConfig | null>(
    `proxy-config-${originalProviderId.value}`,
    null
  )
  const config: StoredProxyConfig = stored ?? {
    enabled: false,
    protocol: 'http',
    address: '127.0.0.1',
    port: '7897'
  }

  const proxyRules = config.enabled
    ? `${config.protocol}://${config.address}:${config.port}`
    : 'direct://'

  await window.electronAPI.setProxy({
    webviewId: props.provider.webviewId,
    proxyRules,
    enabled: config.enabled === true
  })
}

/**
 * 绑定WebView事件
 */
/**
 * 主世界注入 UA 与 navigator.userAgentData 品牌修正
 * preload 运行在隔离世界，其修改无法到达页面；
 * UA声称Chrome但brands缺少Google Chrome会被Cloudflare Turnstile判定为自动化环境
 */
const GROK_USER_AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
// Gemini伪装为Windows Chrome 134，与SessionManager请求头伪装、主进程Emulation元数据保持一致
const GEMINI_USER_AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36'

const UA_DATA_SPOOF_SCRIPT = `(() => {
  Object.defineProperty(navigator, 'userAgent', {
    get: () => '${GROK_USER_AGENT}',
    configurable: true
  })
  const original = navigator.userAgentData
  if (!original || original.brands.some((b) => b.brand === 'Google Chrome')) return
  const brands = [
    { brand: 'Not_A Brand', version: '8' },
    { brand: 'Chromium', version: '120' },
    { brand: 'Google Chrome', version: '120' }
  ]
  const fullVersionList = [
    { brand: 'Not_A Brand', version: '8.0.0.0' },
    { brand: 'Chromium', version: '120.0.6099.291' },
    { brand: 'Google Chrome', version: '120.0.6099.291' }
  ]
  const patched = {
    brands,
    mobile: original.mobile,
    platform: 'Windows',
    getHighEntropyValues: (hints) =>
      original.getHighEntropyValues(hints).then((values) => ({
        ...values,
        brands,
        platform: 'Windows',
        platformVersion: values.platformVersion || '10.0.0',
        uaFullVersion: values.uaFullVersion || '120.0.6099.291',
        ...(values.fullVersionList ? { fullVersionList } : {})
      }))
  }
  Object.defineProperty(navigator, 'userAgentData', { get: () => patched, configurable: true })
})()`

const bindWebViewEvents = (webview: Electron.WebviewTag): void => {
  // Grok：导航完成后在主世界注入UA与brands修正（webContents UA由主进程web-contents-created统一设置）
  if (capabilities.value.sessionProfile === 'grok') {
    webview.addEventListener('did-navigate', () => {
      webview.executeJavaScript(UA_DATA_SPOOF_SCRIPT).catch((e) => {
        logger.error(`UA spoof injection failed for ${props.provider.name}:`, e)
      })
    })
  }

  // 页面开始加载
  webview.addEventListener('did-start-loading', () => {
    const isSignificant = isInitialLoad.value

    // 只有在初始加载或URL发生重大变化时才显示加载状态
    if (isSignificant) {
      isLoading.value = true
      hasError.value = false
      emit('loading', true)
    }
  })

  // 页面加载完成
  webview.addEventListener('did-finish-load', () => {
    const newUrl = webview.src
    const wasInitialLoad = isInitialLoad.value

    // 更新当前URL
    currentUrl.value = newUrl

    const isSignificant = wasInitialLoad

    // 只有在初始加载或重大导航时才更新加载状态
    if (isSignificant) {
      isLoading.value = false
      hasError.value = false
      retryCount.value = 0
      emit('loading', false)
      emit('ready')
      finishLoadSlot()

      // 检查登录状态，并在首屏渲染完成后再复查几次（SPA 首屏渲染慢）
      // 首次检测按稳定期处理：分区已有数据的「待验证」不会被过早的未登录判定覆盖
      checkLoginStatus(true)
      scheduleSettleChecks()
      window.electronAPI?.send('startup-timing', {
        label: `webview-ready:${props.provider.id}`,
        elapsedMs: Math.round(performance.now())
      })

      // 设置定期检查登录状态（每60秒，页面不可见时跳过）
      if (!loginCheckTimer.value) {
        loginCheckTimer.value = setInterval(() => {
          if (webviewElement.value && !isLoading.value && document.visibilityState === 'visible') {
            checkLoginStatus()
          }
        }, 60 * 1000)
      }
    }

    // 标记初始加载完成
    isInitialLoad.value = false
  })

  // 页面加载失败
  webview.addEventListener('did-fail-load', (event) => {
    if (event.errorCode === -3) {
      finishLoadSlot()
      return // 用户取消加载，忽略
    }

    finishLoadSlot()
    isLoading.value = false
    hasError.value = true
    // errorMessage.value = `加载失败: ${event.errorDescription || '未知错误'}`
    emit('loading', false)
    // emit('error', errorMessage.value)
  })

  // 页面标题变化
  webview.addEventListener('page-title-updated', (event) => {
    emit('title-changed', event.title)
  })

  // URL变化
  webview.addEventListener('will-navigate', (event) => {
    emit('url-changed', event.url)
  })

  // 新窗口请求
  webview.addEventListener('new-window', (event) => {
    const { url } = event as Event & { url: string }
    // 在默认浏览器中打开新窗口
    if (window.electronAPI) {
      window.electronAPI.openExternal(url)
    }
  })

  // 控制台消息（用于调试）
  webview.addEventListener('console-message', (event) => {
    if (event.level === 0) {
      // 错误级别
      logger.error(`WebView Console [${props.provider.name}]:`, event.message)
    }
  })
}

/**
 * 页面加载后安排多次复查：SPA 首屏渲染慢，一次性检测容易误判为未登录
 */
const clearSettleChecks = (): void => {
  settleCheckTimers.forEach((timer) => clearTimeout(timer))
  settleCheckTimers.length = 0
}

const scheduleSettleChecks = (): void => {
  clearSettleChecks()
  SETTLE_CHECK_DELAYS.forEach((delay) => {
    settleCheckTimers.push(setTimeout(() => { checkLoginStatus(true) }, delay))
  })
  settleCheckTimers.push(setTimeout(() => { checkLoginStatus(false) }, SETTLE_FINAL_DELAY))
}

/**
 * 检查登录状态
 */
const checkLoginStatus = async(settling = false): Promise<void> => {
  if (!webviewElement.value) return

  try {
    let status: LoginStatus = 'logged-out'

    if (capabilities.value.loginCheckViaSession) {
      // 会话检测型站点会检测频繁的脚本执行，改用主进程查询分区 Cookie 判断
      const result = await window.electronAPI.checkSession({ providerId: originalProviderId.value })
      status = result.hasCookies ? 'logged-in' : 'logged-out'
    } else {
      const loginCheckScript = getLoginCheckScript(originalProviderId.value)
      const result = await webviewElement.value.executeJavaScript(loginCheckScript)
      status = result ? 'logged-in' : 'logged-out'
    }

    if (status === 'logged-in') {
      // 已确认登录后停止后续稳定期复查，避免启动阶段重复注入脚本
      clearSettleChecks()
    }

    if (status !== props.provider.loginStatus) {
      // 稳定期内已标记「待验证」时，不因过早的未登录判定而闪回未登录，等复查确认
      if (settling && status === 'logged-out' && props.provider.loginStatus === 'unverified') return
      emit('login-status-changed', status)
    }
  } catch (error) {
    logger.warn(`Failed to check login status for ${props.provider.name}:`, error)
  }
}

/**
 * 页面可见性变化：后台定时器被节流，回到前台时立即复查登录状态
 */
const handleVisibilityChange = (): void => {
  if (document.visibilityState === 'visible' && !isLoading.value) {
    checkLoginStatus()
  }
}

/**
 * 分区已有数据但尚未验证时标记为待验证
 */
const markUnverifiedIfHasData = async(): Promise<void> => {
  if (!window.electronAPI) return
  const readLoginStatus = (): LoginStatus | undefined => props.provider.loginStatus
  if (readLoginStatus() === 'logged-in' || readLoginStatus() === 'unverified') return

  try {
    const result = await window.electronAPI.checkSession({ providerId: originalProviderId.value })
    // IPC 返回期间登录检测可能已更新状态，避免旧结果覆盖
    const currentStatus = readLoginStatus()
    if (currentStatus === 'logged-in' || currentStatus === 'unverified') return
    if (result.hasCookies) {
      emit('login-status-changed', 'unverified')
    }
  } catch (error) {
    logger.warn(`Failed to check session data for ${props.provider.name}:`, error)
  }
}

/**
 * 重试加载
 */
const retry = (): void => {
  if (retryCount.value >= maxRetries) {
    ElMessage.error(`${props.provider.name} 重试次数已达上限`)
    return
  }

  retryCount.value++
  hasError.value = false
  errorMessage.value = ''

  if (webviewElement.value) {
    webviewElement.value.reload()
  } else {
    createWebView()
  }
}

/**
 * 刷新WebView
 */
const refresh = (): void => {
  if (webviewElement.value) {
    webviewElement.value.reload()
  }
}

/**
 * 导航到指定URL
 */
const navigateTo = (url: string): void => {
  if (webviewElement.value) {
    webviewElement.value.src = url
  }
}

/**
 * 执行JavaScript代码
 */
const executeScript = async(script: string): Promise<unknown> => {
  if (!webviewElement.value) {
    throw new Error('WebView not ready')
  }

  return webviewElement.value.executeJavaScript(script)
}

/**
 * 发送消息到WebView
 */
const sendMessage = async(message: string): Promise<void> => {
  if (!webviewElement.value) {
    throw new Error('WebView not ready')
  }

  try {
    const sendScript = getSendMessageScript(props.provider.id, message)
    const result = await webviewElement.value.executeJavaScript(sendScript)
    if (result !== true) {
      throw new Error('未找到输入框或发送按钮')
    }
  } catch (error) {
    logger.error(`Failed to send message to ${props.provider.name}:`, error)
    throw error
  }
}

/**
 * 销毁WebView
 */
const destroy = (): void => {
  finishLoadSlot()

  // 清除定时器
  if (loginCheckTimer.value) {
    clearInterval(loginCheckTimer.value)
    loginCheckTimer.value = null
  }
  clearSettleChecks()

  if (webviewElement.value) {
    const container = document.getElementById(webviewId.value)
    if (container) {
      container.innerHTML = ''
    }
    webviewElement.value = null
  }
}

/**
 * 手动创建WebView（用于按需加载）
 */
const create = async(): Promise<void> => {
  if (!webviewElement.value) {
    // 会话数据检查与页面加载并行，不阻塞首屏
    markUnverifiedIfHasData().catch((error) => {
      logger.warn(`Failed to check session data for ${props.provider.name}:`, error)
    })
    await createWebView()
  }
}

// 暴露方法给父组件
defineExpose({
  refresh,
  navigateTo,
  executeScript,
  sendMessage,
  destroy,
  checkLoginStatus,
  create
})

// 生命周期
onMounted(async() => {
  // 窗口从后台回到前台时立即复查一次：后台页面定时器会被节流，避免登录状态停留在旧值
  document.addEventListener('visibilitychange', handleVisibilityChange)

  if (props.autoLoad) {
    // 分区已有数据时并行标记待验证，不阻塞页面加载
    markUnverifiedIfHasData().catch((error) => {
      logger.warn(`Failed to check session data for ${props.provider.name}:`, error)
    })
    createWebView().catch((error) => {
      logger.error(`Failed to create webview for ${props.provider.name}:`, error)
    })
  }
})

onUnmounted(() => {
  document.removeEventListener('visibilitychange', handleVisibilityChange)
  destroy()
})

// 监听provider变化
watch(
  () => props.provider.url,
  (newUrl) => {
    if (webviewElement.value && newUrl) {
      navigateTo(newUrl)
    }
  }
)
</script>

<style scoped>
.webview-wrapper {
  position: relative;
  width: 100%;
  height: 100%;
  background: var(--el-bg-color-page);
}

.webview-container {
  width: 100%;
  height: 100%;
}

.loading-overlay,
.error-overlay {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  background: var(--el-bg-color-page);
  z-index: 10;
}

.loading-icon {
  font-size: 32px;
  color: var(--el-color-primary);
  animation: rotate 1s linear infinite;
  margin-bottom: 12px;
}

.error-icon {
  font-size: 32px;
  color: var(--el-color-danger);
  margin-bottom: 12px;
}

@keyframes rotate {
  from {
    transform: rotate(0deg);
  }
  to {
    transform: rotate(360deg);
  }
}

.loading-overlay p,
.error-overlay p {
  color: var(--el-text-color-secondary);
  margin-bottom: 16px;
}

.webview-wrapper.loading .webview-container {
  opacity: 0.5;
}

.webview-wrapper.error .webview-container {
  display: none;
}
</style>
