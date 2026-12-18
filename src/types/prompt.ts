export interface Prompt {
  id: string
  name: string
  content: string
  category: string
  description?: string
  isFavorite: boolean
  useCount: number
  createdAt: string
  updatedAt: string
  lastUsedAt?: string
  order: number
}

export interface UseHistory {
  timestamp: string
  context: string
}

export interface PromptVariable {
  name: string
  description: string
}
