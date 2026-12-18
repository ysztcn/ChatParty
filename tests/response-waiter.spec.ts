import { describe, expect, it, vi } from 'vitest'
import { waitForNewResponse } from '../src/services/webview/ResponseWaiter'

describe('waitForNewResponse', () => {
  it('忽略基线和 prompt，稳定后返回新回答', async() => {
    const outputs = ['旧回答', '新回答', '新回答', '新回答', '新回答']
    const extract = vi.fn(async() => outputs.length > 1 ? outputs.shift()! : outputs[0])

    const result = await waitForNewResponse({
      providerName: '模型1',
      baseline: '旧回答',
      sentPrompt: '提示词',
      extract,
      isAborted: () => false,
      pollIntervalMs: 5,
      stableMs: 15,
      timeoutMs: 1000
    })

    expect(result.success).toBe(true)
    expect(result.content).toBe('新回答')
  })

  it('超时保留部分内容但标记失败', async() => {
    let count = 0
    const extract = vi.fn(async() => {
      count += 1
      return `部分内容-${count}`
    })

    const result = await waitForNewResponse({
      providerName: '模型2',
      baseline: '',
      sentPrompt: '问题',
      extract,
      isAborted: () => false,
      pollIntervalMs: 5,
      stableMs: 1000,
      timeoutMs: 60
    })

    expect(result.success).toBe(false)
    expect(result.content.startsWith('部分内容-')).toBe(true)
    expect(result.error).toContain('超时')
  })

  it('中止时立即返回失败', async() => {
    const extract = vi.fn(async() => '新回答')

    const result = await waitForNewResponse({
      providerName: '模型1',
      baseline: '',
      sentPrompt: '',
      extract,
      isAborted: () => true,
      abortMessage: '讨论已中止',
      pollIntervalMs: 5,
      stableMs: 15,
      timeoutMs: 1000
    })

    expect(result.success).toBe(false)
    expect(result.content).toBe('')
    expect(result.error).toBe('讨论已中止')
    expect(extract).not.toHaveBeenCalled()
  })
})
