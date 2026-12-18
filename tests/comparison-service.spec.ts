import {
  describe, expect, it, vi
} from 'vitest'
import type { AIProvider } from '../src/types'
import { collectComparisonResponses } from '../src/services/ComparisonService'

const mocks = vi.hoisted(() => ({
  supportsLastMessage: vi.fn(),
  getLastMessage: vi.fn()
}))

vi.mock('../src/services/webview/WebViewClient', () => ({
  webViewClient: {
    supportsLastMessage: mocks.supportsLastMessage,
    getLastMessage: mocks.getLastMessage
  }
}))

const createProvider = (id: string, name: string): AIProvider => ({
  id,
  name,
  url: 'https://example.com',
  icon: '',
  isLoggedIn: true,
  webviewId: `webview-${id}`,
  isEnabled: true,
  loadingState: 'loaded'
})

describe('collectComparisonResponses', () => {
  it('按顺序收集回答并报告进度，失败项保留在结果中', async() => {
    mocks.supportsLastMessage.mockImplementation((id: string) => id !== 'qwen')
    mocks.getLastMessage
      .mockResolvedValueOnce('回答一')
      .mockRejectedValueOnce(new Error('提取失败'))

    const providers = [
      createProvider('deepseek', 'DeepSeek'),
      createProvider('qwen', '通义千问'),
      createProvider('kimi', 'Kimi')
    ]
    const progress: number[] = []
    const started: string[] = []

    const responses = await collectComparisonResponses(providers, {
      onProviderStart: (provider) => {
        started.push(provider.id)
      },
      onResponse: (_response, value) => {
        progress.push(value)
      }
    })

    expect(started).toEqual(['deepseek', 'qwen', 'kimi'])
    expect(progress).toEqual([33, 67, 100])
    expect(responses).toHaveLength(3)
    expect(responses[0]).toMatchObject({ providerId: 'deepseek', content: '回答一', success: true })
    expect(responses[1]).toMatchObject({ providerId: 'qwen', success: false })
    expect(responses[2]).toMatchObject({ providerId: 'kimi', success: false })
  })
})
