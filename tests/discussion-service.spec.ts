import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { AIProvider } from '../src/types'
import type { DiscussionUtterance } from '../src/types/discussion'

interface MockSession {
  originalQuery: string
  config: {
    autoContinue: boolean
    roundDelay: number
    maxRounds: number
    participantIds: string[]
  }
  rounds: Array<{ roundNumber: number; utterances: DiscussionUtterance[]; status: string }>
  currentRound: number
  currentSpeakerIndex: number
  status: string
  error?: string
}

const mockState = vi.hoisted(() => {
  const state = {
    session: null as MockSession | null,
    utterances: [] as DiscussionUtterance[],
    store: null as unknown
  }

  state.store = {
    get isRunning() {
      return state.session?.status === 'running'
    },
    get session() {
      return state.session
    },
    config: { autoContinue: false, roundDelay: 0 },
    initSession(query: string, ids: string[], config: Partial<MockSession['config']>) {
      state.session = {
        originalQuery: query,
        config: { ...state.store.config, ...config, participantIds: ids } as MockSession['config'],
        rounds: [],
        currentRound: 0,
        currentSpeakerIndex: 0,
        status: 'idle'
      }
    },
    setSessionStatus(status: string, error?: string) {
      if (!state.session) return
      state.session.status = status
      if (error) state.session.error = error
    },
    setProgress() {
      // 测试不关心进度文案
    },
    addUtterance(utterance: DiscussionUtterance) {
      state.utterances.push(utterance)
    }
  }

  return state
})

vi.mock('../src/stores/discussion', () => ({
  useDiscussionStore: () => mockState.store
}))

vi.mock('../src/providers/scripts/extract', () => ({
  getLastMessageScript: () => 'extract'
}))

vi.mock('../src/providers/scripts/newChat', () => ({
  getNewChatScript: () => 'newchat'
}))

vi.mock('../src/utils/DiscussionPrompts', () => ({
  generateDiscussionPrompt: (_query: string, utterances: Array<{ content: string }>) => {
    return `PROMPT:${utterances.map((item) => item.content).join('|')}`
  }
}))

vi.mock('element-plus', () => ({
  ElMessage: { warning() {}, success() {}, error() {}, info() {} }
}))

import { DiscussionService } from '../src/services/DiscussionService'

const providers: AIProvider[] = [
  {
    id: 'p1',
    name: '模型1',
    url: 'https://example.com/1',
    icon: '',
    isLoggedIn: true,
    webviewId: 'webview-p1',
    isEnabled: true,
    loadingState: 'loaded'
  },
  {
    id: 'p2',
    name: '模型2',
    url: 'https://example.com/2',
    icon: '',
    isLoggedIn: true,
    webviewId: 'webview-p2',
    isEnabled: true,
    loadingState: 'loaded'
  }
]

describe('DiscussionService', () => {
  beforeEach(() => {
    mockState.session = null
    mockState.utterances = []
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('忽略基线旧回答并记录发送失败', async() => {
    const oldAnswer = '旧回答A'
    const newAnswer = '新回答A1'
    const prompts: Array<{ webviewId: string; message: string }> = []
    const sequences = new Map<string, string[]>([
      ['webview-p1', [oldAnswer, oldAnswer, oldAnswer, newAnswer]],
      ['webview-p2', ['']]
    ])

    const executeScript = vi.fn(async(webviewId: string, script: string) => {
      if (script === 'newchat') return { result: false }
      const sequence = sequences.get(webviewId) || ['']
      return { result: sequence.length > 1 ? sequence.shift() : sequence[0] }
    })

    vi.stubGlobal('window', {
      electronAPI: {
        executeScriptInWebView: executeScript,
        sendMessageToWebView: async(webviewId: string, message: string) => {
          prompts.push({ webviewId, message })
          return webviewId !== 'webview-p2'
        }
      }
    })

    const service = new DiscussionService()
    const promise = service.startDiscussion('话题', providers, 'sequential', 1)
    await vi.advanceTimersByTimeAsync(30000)
    const ok = await promise

    expect(ok).toBe(true)
    expect(mockState.utterances).toHaveLength(2)
    expect(mockState.utterances[0].content).toBe(newAnswer)
    expect(mockState.utterances[0].success).toBe(true)
    expect(mockState.utterances[1].content).toBe('[发送失败]')
    expect(mockState.utterances[1].success).toBe(false)
    expect(mockState.utterances[1].error).toBeTruthy()
    expect(prompts[1].message).toContain(newAnswer)
  })

  it('接受短回答，超时部分回答不标记成功', async() => {
    const shortSequences = new Map<string, string[]>([
      ['webview-p1', ['', '', '', 'OK']]
    ])
    let p2ExtractCount = 0

    const executeScript = vi.fn(async(webviewId: string, script: string) => {
      if (script === 'newchat') return { result: false }
      if (webviewId === 'webview-p2') {
        p2ExtractCount += 1
        if (p2ExtractCount <= 2) return { result: '' }
        return { result: `PARTIAL-${p2ExtractCount}` }
      }
      const sequence = shortSequences.get(webviewId) || ['']
      return { result: sequence.length > 1 ? sequence.shift() : sequence[0] }
    })

    vi.stubGlobal('window', {
      electronAPI: {
        executeScriptInWebView: executeScript,
        sendMessageToWebView: async() => true
      }
    })

    const service = new DiscussionService()
    const promise = service.startDiscussion('话题', providers, 'sequential', 1)
    await vi.advanceTimersByTimeAsync(220000)
    const ok = await promise

    expect(ok).toBe(true)
    expect(mockState.utterances).toHaveLength(2)
    expect(mockState.utterances[0].content).toBe('OK')
    expect(mockState.utterances[0].success).toBe(true)
    expect(mockState.utterances[1].success).toBe(false)
    expect(mockState.utterances[1].content.startsWith('PARTIAL-')).toBe(true)
  })
})
