import { describe, it, expect } from 'vitest'
import { WebviewLoadQueue } from '../src/utils/webviewLoadQueue'

describe('WebviewLoadQueue', () => {
  it('限制并发并在释放后调度等待任务', async() => {
    const queue = new WebviewLoadQueue(2)
    const first = await queue.acquire()
    const second = await queue.acquire()

    let thirdGranted = false
    const thirdPromise = queue.acquire().then((release) => {
      thirdGranted = true
      return release
    })

    await Promise.resolve()
    expect(thirdGranted).toBe(false)

    first()
    const third = await thirdPromise
    expect(thirdGranted).toBe(true)

    // 重复释放不应多放出槽位
    first()
    let fourthGranted = false
    const fourthPromise = queue.acquire().then((release) => {
      fourthGranted = true
      return release
    })
    await Promise.resolve()
    expect(fourthGranted).toBe(false)

    second()
    const fourth = await fourthPromise
    expect(fourthGranted).toBe(true)

    third()
    fourth()
  })
})
