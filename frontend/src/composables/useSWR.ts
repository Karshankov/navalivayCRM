import { ref, type Ref } from 'vue'

interface CacheEntry<T> {
  data: T
  updatedAt: number
}

const swrCache = new Map<string, CacheEntry<unknown>>()
const inFlightRequests = new Map<string, Promise<unknown>>()

export interface UseSWROptions<T> {
  /** Cache freshness TTL in ms. Revalidation runs in background when stale. Default: 30_000. */
  ttlMs?: number
  /** Optional initial fallback data when cache is empty. */
  initialData?: T | null
  /** Fetch immediately on creation if stale/missing. Default: true. */
  immediate?: boolean
}

export interface UseSWRReturn<T> {
  data: Ref<T | null>
  error: Ref<Error | null>
  isValidating: Ref<boolean>
  revalidate: (options?: { force?: boolean }) => Promise<T | null>
  mutate: (next: T | null) => void
}

export function invalidateSWR(keyOrPrefix?: string): void {
  if (!keyOrPrefix) {
    swrCache.clear()
    return
  }
  for (const key of swrCache.keys()) {
    if (key === keyOrPrefix || key.startsWith(keyOrPrefix)) {
      swrCache.delete(key)
    }
  }
}

export function getSWRCached<T>(key: string): T | null {
  const entry = swrCache.get(key)
  return entry ? (entry.data as T) : null
}

/**
 * Lightweight stale-while-revalidate helper with zero external dependencies.
 * Returns cached value immediately, deduplicates in-flight requests per key,
 * and discards stale/cancelled responses.
 */
export function useSWR<T>(
  key: string | (() => string),
  fetcher: (signal: AbortSignal) => Promise<T>,
  options: UseSWROptions<T> = {},
): UseSWRReturn<T> {
  const ttlMs = options.ttlMs ?? 30_000
  const resolveKey = () => (typeof key === 'function' ? key() : key)

  const initialKey = resolveKey()
  const cached = swrCache.get(initialKey)
  const data = ref<T | null>(
    cached ? (cached.data as T) : (options.initialData ?? null),
  ) as Ref<T | null>
  const error = ref<Error | null>(null)
  const isValidating = ref(false)

  let localGen = 0
  let activeController: AbortController | null = null

  function mutate(next: T | null) {
    const k = resolveKey()
    localGen += 1
    data.value = next
    if (next === null) {
      swrCache.delete(k)
    } else {
      swrCache.set(k, { data: next, updatedAt: Date.now() })
    }
  }

  async function revalidate(opts?: { force?: boolean }): Promise<T | null> {
    const k = resolveKey()
    const entry = swrCache.get(k)
    if (entry && data.value !== entry.data) {
      data.value = entry.data as T
    }

    const isFresh = Boolean(entry && Date.now() - entry.updatedAt < ttlMs)
    if (!opts?.force && isFresh) {
      return entry!.data as T
    }

    const existing = inFlightRequests.get(k) as Promise<T> | undefined
    if (existing && !opts?.force) {
      isValidating.value = true
      const gen = ++localGen
      try {
        const result = await existing
        if (gen === localGen && resolveKey() === k) {
          data.value = result
          error.value = null
        }
        return result
      } catch (err) {
        if (gen === localGen) {
          error.value = err instanceof Error ? err : new Error(String(err))
        }
        return data.value
      } finally {
        if (gen === localGen) isValidating.value = false
      }
    }

    activeController?.abort()
    const controller = new AbortController()
    activeController = controller
    const gen = ++localGen
    isValidating.value = true

    const promise = fetcher(controller.signal)
      .then((result) => {
        swrCache.set(k, { data: result, updatedAt: Date.now() })
        if (gen === localGen && resolveKey() === k) {
          data.value = result
          error.value = null
        }
        return result
      })
      .catch((err) => {
        if (!controller.signal.aborted && gen === localGen) {
          error.value = err instanceof Error ? err : new Error(String(err))
        }
        throw err
      })
      .finally(() => {
        if (inFlightRequests.get(k) === promise) {
          inFlightRequests.delete(k)
        }
        if (gen === localGen) {
          isValidating.value = false
        }
      })

    inFlightRequests.set(k, promise)

    try {
      return await promise
    } catch {
      return data.value
    }
  }

  if (options.immediate !== false) {
    void revalidate()
  }

  return {
    data,
    error,
    isValidating,
    revalidate,
    mutate,
  }
}
