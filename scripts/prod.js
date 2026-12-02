#!/usr/bin/env node

/**
 * 生产环境启动脚本
 * 启动应用但不显示Electron默认头部元素
 */

const { spawn } = require('child_process')
const path = require('path')

console.log('🚀 启动 ChatParty 生产环境...')
console.log('📝 提示: 使用 Ctrl+C 停止应用')
console.log('')

// 设置环境变量
process.env.NODE_ENV = 'production'

// 使用不同的输出目录避免文件锁定问题
// 注意：必须直接调用 vite.js。经 npm exec 传递时 --outDir 会被 npm 当作自身配置吞掉，
// 导致构建落到 dist/ 而不是 dist-prod，窗口加载到旧产物
console.log('📦 构建前端资源到临时目录...')
const viteBin = path.join(process.cwd(), 'node_modules', 'vite', 'bin', 'vite.js')
const viteBuild = spawn(process.execPath, [viteBin, 'build', '--outDir', 'dist-prod'], {
  stdio: 'inherit',
  cwd: process.cwd()
})

viteBuild.on('close', (code) => {
  if (code !== 0) {
    console.error('❌ 前端构建失败')
    process.exit(code)
  }

  console.log('✅ 前端构建完成')

  // 启动Electron应用
  // 注意：直接调用 electron.js。经 npm exec 时参数转发不稳定，且 shell:true 会有转义警告
  console.log('🔧 启动Electron应用...')
  const electronBin = path.join(process.cwd(), 'node_modules', 'electron', 'dist', 'electron.exe')
  const electronProcess = spawn(electronBin, ['.'], {
    stdio: 'inherit',
    cwd: process.cwd(),
    env: { ...process.env, VITE_OUT_DIR: 'dist-prod' }
  })

  // 处理进程退出
  process.on('SIGINT', () => {
    console.log('\n🛑 正在停止应用...')
    electronProcess.kill('SIGINT')
    process.exit(0)
  })

  electronProcess.on('close', (exitCode) => {
    console.log(`\n✅ 应用已停止 (退出码: ${exitCode})`)
    process.exit(exitCode)
  })
})
