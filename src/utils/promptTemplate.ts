/**
 * 提示词模板占位符替换
 * 占位符格式为 {key}，值中的 $ 等字符不会被当作替换模式解析
 */
export const renderPromptTemplate = (template: string, values: Record<string, string>): string => {
  let result = template
  for (const [key, value] of Object.entries(values)) {
    const pattern = new RegExp(`\\{${key}\\}`, 'g')
    result = result.replace(pattern, () => value)
  }
  return result
}
