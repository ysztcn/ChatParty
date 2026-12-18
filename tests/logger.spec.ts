import {
  afterEach, describe, expect, it, vi
} from 'vitest'
import { logger } from '../src/utils/logger'

describe('logger', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('error 始终输出并带统一前缀', () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const error = new Error('boom')
    logger.error('加载失败', error)
    expect(errorSpy).toHaveBeenCalledWith('[ChatParty]', '加载失败', error)
  })

  it('debug 在开发环境输出', () => {
    const debugSpy = vi.spyOn(console, 'debug').mockImplementation(() => {})
    logger.debug('状态更新')
    expect(debugSpy).toHaveBeenCalledWith('[ChatParty]', '状态更新')
  })
})
