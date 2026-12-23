#!/usr/bin/env node

/**
 * 快速启动脚本（生产模式）
 * 源码未变化时跳过 Vite 构建，直接以生产模式启动 Electron
 * 加 --rebuild 可强制重新构建
 */

const { spawn, spawnSync } = require('child_process')
const fs = require('fs')
const path = require('path')
const electronPath = require('electron')

const root = process.cwd()
const outDir = 'dist-prod'
const stampPath = path.join(root, outDir, '.build-stamp')
const viteBin = path.join(root, 'node_modules', 'vite', 'bin', 'vite.js')
const sourceEntries = ['src', 'electron', 'public', 'index.html', 'vite.config.ts', 'package.json']

const getLatestMtime = (targetPath) => {
  const stat = fs.statSync(targetPath)
  if (!stat.isDirectory()) return stat.mtimeMs

  let latest = stat.mtimeMs
  for (const entry of fs.readdirSync(targetPath, { withFileTypes: true })) {
    if (entry.name.startsWith('.')) continue
    latest = Math.max(latest, getLatestMtime(path.join(targetPath, entry.name)))
  }
  return latest
}

const needsBuild = () => {
  if (process.argv.includes('--rebuild')) return true
  if (!fs.existsSync(stampPath)) return true
  if (!fs.existsSync(path.join(root, outDir, 'index.html'))) return true
  if (!fs.existsSync(path.join(root, 'dist-electron', 'main.js'))) return true

  const stampMtime = fs.statSync(stampPath).mtimeMs
  return sourceEntries.some((entry) => {
    const fullPath = path.join(root, entry)
    return fs.existsSync(fullPath) && getLatestMtime(fullPath) > stampMtime
  })
}

const build = () => {
  console.log('📦 检测到源码变化，构建前端与主进程资源...')
  const result = spawnSync(process.execPath, [viteBin, 'build', '--outDir', outDir], {
    stdio: 'inherit',
    cwd: root
  })
  if (result.status !== 0) {
    console.error('❌ 构建失败')
    process.exit(result.status || 1)
  }
  fs.writeFileSync(stampPath, `${new Date().toISOString()}\n`)
  console.log('✅ 构建完成')
}

if (needsBuild()) {
  build()
} else {
  console.log('⚡ 源码未变化，跳过构建')
}

console.log('🚀 启动 ChatParty...')
const electronProcess = spawn(electronPath, ['.'], {
  stdio: 'inherit',
  cwd: root,
  env: {
    ...process.env,
    NODE_ENV: 'production',
    VITE_OUT_DIR: outDir
  }
})

process.on('SIGINT', () => {
  electronProcess.kill('SIGINT')
})

electronProcess.on('close', (exitCode) => {
  process.exit(exitCode ?? 0)
})
