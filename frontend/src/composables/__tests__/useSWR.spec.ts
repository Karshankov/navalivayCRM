import { beforeEach, describe, expect, it, vi } from 'vitest'
import { invalidateSWR, useSWR } from '../useSWR'

describe('useSWR', () => {
  beforeEach(() => {
    invalidateSWR()
  })

  it('returns cached data immediately and deduplicates concurrent in-flight requests', async () => {
    let resolveFetch!: (val: { count: number }) => void
    const fetcher = vi.fn(
      () =>
        new Promise<{ count: number }>((resolve) => {
          resolveFetch = resolve
        }),
    )

    const a = useSWR('test:key', fetcher, { ttlMs: 10_000 })
    const b = useSWR('test:key', fetcher, { ttlMs: 10_000 })

    expect(fetcher).toHaveBeenCalledTimes(1)
    resolveFetch({ count: 42 })
    await Promise.all([a.revalidate(), b.revalidate()])

    expect(a.data.value).toEqual({ count: 42 })
    expect(b.data.value).toEqual({ count: 42 })

    // Fresh cache hit does not trigger another fetch
    const c = useSWR('test:key', fetcher, { ttlMs: 10_000 })
    expect(c.data.value).toEqual({ count: 42 })
    expect(fetcher).toHaveBeenCalledTimes(1)
  })

  it('revalidates stale cache in background while keeping cached value visible', async () => {
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce({ v: 1 })
      .mockResolvedValueOnce({ v: 2 })

    const swr = useSWR('stale:key', fetcher, { ttlMs: 0, immediate: false })
    await swr.revalidate()
    expect(swr.data.value).toEqual({ v: 1 })

    const nextPromise = swr.revalidate({ force: true })
    // Cached value stays visible while revalidating
    expect(swr.data.value).toEqual({ v: 1 })
    await nextPromise
    expect(swr.data.value).toEqual({ v: 2 })
    expect(fetcher).toHaveBeenCalledTimes(2)
  })
})
