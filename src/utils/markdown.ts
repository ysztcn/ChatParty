import { marked } from 'marked'

/**
 * 渲染 Markdown，空文本返回调用方指定的占位 HTML
 */
export const renderMarkdown = (text: string, emptyHtml = ''): string => {
  if (!text) return emptyHtml
  try {
    return marked.parse(text, { breaks: true, gfm: true, async: false })
  } catch {
    return text.replace(/\n/g, '<br>')
  }
}
