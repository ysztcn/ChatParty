import { logger } from './utils/logger'
import { createApp } from 'vue'
import { createPinia } from 'pinia'
import ElementPlus from 'element-plus'
import 'element-plus/dist/index.css'
import './styles/global.css'
import App from './App.vue'
import router from './router'

const app = createApp(App)
const pinia = createPinia()

app.use(pinia)
app.use(router)
app.use(ElementPlus, {
  // Element Plus 配置
  size: 'default',
  zIndex: 3000
})

window.addEventListener('error', (event) => {
  window.electronAPI?.send('renderer-runtime-error', {
    message: event.message,
    stack: event.error instanceof Error ? event.error.stack : ''
  })
})

window.addEventListener('unhandledrejection', (event) => {
  const { reason } = event
  window.electronAPI?.send('renderer-runtime-error', {
    message: reason instanceof Error ? reason.message : String(reason),
    stack: reason instanceof Error ? reason.stack ?? '' : ''
  })
})

try {
  app.mount('#app')
  // 先挂载壳层，配置存储在 App 内异步加载，避免白屏等待
  window.electronAPI?.send('startup-timing', {
    label: 'renderer-mounted',
    elapsedMs: Math.round(performance.now())
  })
} catch (error) {
  logger.error('应用初始化失败:', error)
}
