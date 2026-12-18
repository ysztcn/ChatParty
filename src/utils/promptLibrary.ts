import type { Prompt } from '../types/prompt'

export interface ParsedPromptImport {
  prompts: Prompt[]
  categories?: string[]
}

export interface ApplyPromptOptions {
  userInput?: string
  now?: Date
}

/**
 * 提取 Prompt 模板中使用的变量并去重
 */
export const extractPromptVariables = (content: string): string[] => {
  const regex = /\{\{([^}]+)\}\}/g
  const variables: string[] = []
  let match = regex.exec(content)

  while (match !== null) {
    variables.push(`{{${match[1]}}}`)
    match = regex.exec(content)
  }

  return [...new Set(variables)]
}

/**
 * 用输入内容与当前时间替换 Prompt 模板变量
 */
export const applyPromptContent = (
  content: string,
  options: ApplyPromptOptions = {}
): string => {
  const { userInput, now = new Date() } = options
  let result = content

  if (userInput) {
    result = result.replace(/\{\{user_input\}\}/g, userInput)
  }

  const date = now.toISOString().split('T')[0]
  const datetime = now.toLocaleString('zh-CN', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false
  }).replace(/\//g, '-')
  result = result.replace(/\{\{date\}\}/g, date)
  result = result.replace(/\{\{datetime\}\}/g, datetime)
  return result
}

/**
 * 解析导入的 Prompt JSON 数据
 */
export const parsePromptImport = (data: unknown): ParsedPromptImport | null => {
  if (Array.isArray(data)) {
    return { prompts: data as Prompt[] }
  }

  if (typeof data === 'object' && data !== null && 'prompts' in data) {
    const record = data as { prompts?: unknown; categories?: unknown }
    if (Array.isArray(record.prompts)) {
      return {
        prompts: record.prompts as Prompt[],
        categories: Array.isArray(record.categories)
          ? record.categories as string[]
          : undefined
      }
    }
  }

  return null
}
