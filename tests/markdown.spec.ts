import { describe, expect, it } from 'vitest'
import { renderMarkdown } from '../src/utils/markdown'

describe('renderMarkdown', () => {
  it('空文本返回调用方指定的占位内容', () => {
    expect(renderMarkdown('', '<span class="empty-text">无内容</span>'))
      .toBe('<span class="empty-text">无内容</span>')
  })

  it('渲染标题、加粗与换行', () => {
    const html = renderMarkdown('# 标题\n\n**重点**\n第二行')
    expect(html).toContain('<h1')
    expect(html).toContain('<strong>重点</strong>')
    expect(html).toContain('<br>')
  })
})
