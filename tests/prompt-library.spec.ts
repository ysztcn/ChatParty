import { describe, expect, it } from 'vitest'
import {
  applyPromptContent,
  extractPromptVariables,
  parsePromptImport
} from '../src/utils/promptLibrary'

describe('promptLibrary', () => {
  it('提取并去重模板变量', () => {
    expect(extractPromptVariables('{{user_input}} 与 {{date}} 和 {{user_input}}'))
      .toEqual(['{{user_input}}', '{{date}}'])
  })

  it('替换输入、日期与时间变量', () => {
    const now = new Date('2026-12-18T08:00:00.000Z')
    const content = applyPromptContent('{{user_input}} {{date}} {{datetime}}', {
      userInput: '分析这个问题',
      now
    })
    expect(content).toContain('分析这个问题')
    expect(content).toContain('2026-12-18')
    expect(content).not.toContain('{{user_input}}')
    expect(content).not.toContain('{{date}}')
    expect(content).not.toContain('{{datetime}}')
  })

  it('兼容数组与对象两种导入格式', () => {
    expect(parsePromptImport([{ id: 'p1' }])).toEqual({ prompts: [{ id: 'p1' }] })
    expect(parsePromptImport({ prompts: [{ id: 'p1' }], categories: ['默认'] }))
      .toEqual({ prompts: [{ id: 'p1' }], categories: ['默认'] })
    expect(parsePromptImport({ prompts: 'invalid' })).toBeNull()
    expect(parsePromptImport(null)).toBeNull()
  })
})
