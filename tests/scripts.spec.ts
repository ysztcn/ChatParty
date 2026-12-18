import { Script } from 'node:vm'
import { describe, expect, it } from 'vitest'
import { getLastMessageScript } from '../src/providers/scripts/extract'
import { getSendMessageScript } from '../src/providers/scripts/send'
import { getNewChatScript } from '../src/providers/scripts/newChat'
import { getLoginCheckScript } from '../src/providers/scripts/loginCheck'
import { getStatusMonitorScript } from '../src/providers/scripts/statusMonitor'
import { getFileUploadScript } from '../src/providers/scripts/upload'
import {
  PROVIDERS,
  getProviderCapabilities,
  getProviderDefinition,
  isProviderId,
  isSummaryProviderId,
  resolveOriginalProviderId
} from '../src/providers/registry'
import { PROVIDER_IDS } from '../src/providers/types'

const providerIds = PROVIDERS.map((provider) => provider.id)

const countOccurrences = (source: string, token: string): number =>
  source.split(token).length - 1

const uploadFile = {
  name: 'note.txt',
  mimeType: 'text/plain',
  base64: 'aGVsbG8='
}

const assertValidScript = (script: string): void => {
  expect(script.trim().length).toBeGreaterThan(0)
  expect(() => new Script(script)).not.toThrow()
}

describe('provider 脚本生成', () => {
  it.each(providerIds)('%s 的六类脚本均可生成且语法有效', (providerId) => {
    assertValidScript(getSendMessageScript(providerId, '你好，世界'))
    assertValidScript(getLastMessageScript(providerId))
    assertValidScript(getNewChatScript(providerId))
    assertValidScript(getLoginCheckScript(providerId))
    assertValidScript(getStatusMonitorScript(providerId))
    assertValidScript(getFileUploadScript(providerId, uploadFile))
  })

  it('发送脚本正确转义引号、换行和反斜杠', () => {
    const message = '单引号\' 双引号" 反斜杠\\ 换行\n制表\t结束'
    providerIds.forEach((providerId) => {
      assertValidScript(getSendMessageScript(providerId, message))
    })
  })
})

describe('provider 注册表', () => {
  it('包含 10 个内置 provider 且 id 唯一', () => {
    expect(PROVIDER_IDS).toHaveLength(10)
    expect(new Set(providerIds).size).toBe(10)
    expect([...providerIds].sort()).toEqual([...PROVIDER_IDS].sort())
    expect(providerIds).toEqual([
      'deepseek', 'doubao', 'qwen', 'kimi', 'grok',
      'glm', 'yuanbao', 'gemini', 'chatgpt', 'mimo'
    ])
  })

  it('统一解析 summary- 前缀并识别 provider', () => {
    expect(isSummaryProviderId('summary-deepseek')).toBe(true)
    expect(isSummaryProviderId('deepseek')).toBe(false)
    expect(resolveOriginalProviderId('summary-deepseek')).toBe('deepseek')
    expect(resolveOriginalProviderId('deepseek')).toBe('deepseek')
    expect(isProviderId('deepseek')).toBe(true)
    expect(isProviderId('summary-deepseek')).toBe(false)
    expect(isProviderId('copilot')).toBe(false)
    expect(getProviderDefinition('summary-deepseek')?.id).toBe('deepseek')
    expect(getProviderDefinition('copilot')).toBeUndefined()
    expect(getProviderDefinition('unknown')).toBeUndefined()
  })

  it('保留站点的会话伪装与监控能力完整', () => {
    expect(getProviderCapabilities('grok').sessionProfile).toBe('grok')
    expect(getProviderCapabilities('gemini').sessionProfile).toBe('gemini')
    expect(getProviderCapabilities('chatgpt').loginCheckViaSession).toBe(true)
    expect(getProviderCapabilities('chatgpt').skipStatusMonitoring).toBe(true)
  })

  it.each(providerIds)('%s 的提取脚本复用共享 helper 且只定义一次', (providerId) => {
    const script = getLastMessageScript(providerId)
    expect(countOccurrences(script, 'function htmlToMarkdown(')).toBe(1)
    expect(countOccurrences(script, 'function __getLastVisibleMessage(')).toBe(1)
  })

  it('未知 provider 保持原有回退行为', () => {
    expect(getLastMessageScript('unknown-provider')).toBe('')
    expect(getNewChatScript('unknown-provider').trim().length).toBeGreaterThan(0)
    expect(getSendMessageScript('unknown-provider', '测试').trim().length).toBeGreaterThan(0)
    expect(getLoginCheckScript('unknown-provider')).toBe('false')
    expect(getStatusMonitorScript('unknown-provider').trim().length).toBeGreaterThan(0)
    expect(getFileUploadScript('unknown-provider', uploadFile).trim().length).toBeGreaterThan(0)
  })
})
