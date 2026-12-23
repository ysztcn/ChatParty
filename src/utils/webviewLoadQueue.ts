/**
 * WebView 加载队列：限制同时加载的 AI 网站数量，避免启动时多个重型 SPA 争抢资源
 */
export type ReleaseLoadSlot = () => void

export class WebviewLoadQueue {
  private readonly maxConcurrent: number

  private activeCount = 0

  private readonly waiting: Array<() => void> = []

  constructor(maxConcurrent: number) {
    this.maxConcurrent = maxConcurrent
  }

  acquire(): Promise<ReleaseLoadSlot> {
    return new Promise((resolve) => {
      const grant = (): void => {
        this.activeCount += 1
        let released = false
        resolve(() => {
          if (released) return
          released = true
          this.activeCount -= 1
          this.drain()
        })
      }

      if (this.activeCount < this.maxConcurrent) {
        grant()
      } else {
        this.waiting.push(grant)
      }
    })
  }

  private drain(): void {
    while (this.activeCount < this.maxConcurrent && this.waiting.length > 0) {
      const next = this.waiting.shift()
      if (next) {
        next()
      }
    }
  }
}

export const webviewLoadQueue = new WebviewLoadQueue(2)
