import { defineStore } from 'pinia'
import { ref } from 'vue'
import { fetchMyActiveOrder, type CustomerActiveOrder } from '@/utils/customerOrders'

export type ActiveOrderStatus = 'idle' | 'loading' | 'ready' | 'error'

function isSameOrderSnapshot(
  a: CustomerActiveOrder | null,
  b: CustomerActiveOrder | null,
): boolean {
  if (a === b) return true
  if (!a || !b) return false
  return (
    a.id === b.id &&
    a.status === b.status &&
    a.audit_revision === b.audit_revision &&
    a.updated_at === b.updated_at &&
    a.can_edit === b.can_edit &&
    a.can_cancel === b.can_cancel &&
    a.final_amount === b.final_amount &&
    a.items?.length === b.items?.length
  )
}

export const useActiveOrderStore = defineStore('activeOrder', () => {
  const order = ref<CustomerActiveOrder | null>(null)
  const checkedAt = ref<number>(0)
  const status = ref<ActiveOrderStatus>('idle')

  let generation = 0
  let inFlight: Promise<CustomerActiveOrder | null> | null = null

  function setOrder(next: CustomerActiveOrder | null) {
    generation += 1
    if (!isSameOrderSnapshot(order.value, next)) {
      order.value = next
    }
    status.value = 'ready'
    checkedAt.value = Date.now()
  }

  function clearOrder() {
    setOrder(null)
  }

  function markError() {
    generation += 1
    status.value = 'error'
    checkedAt.value = Date.now()
  }

  function markPending() {
    generation += 1
    status.value = 'loading'
  }

  function reset() {
    generation += 1
    inFlight = null
    order.value = null
    status.value = 'idle'
    checkedAt.value = 0
  }

  async function refresh(options?: {
    force?: boolean
    timeoutMs?: number
    signal?: AbortSignal
    maxAgeMs?: number
  }): Promise<CustomerActiveOrder | null> {
    const maxAgeMs = options?.maxAgeMs ?? 10_000
    if (
      !options?.force &&
      status.value === 'ready' &&
      Date.now() - checkedAt.value < maxAgeMs
    ) {
      return order.value
    }

    if (inFlight && !options?.force) {
      return inFlight
    }

    const run = ++generation
    if (status.value === 'idle' || (options?.force && !order.value)) {
      status.value = 'loading'
    }

    const controller = new AbortController()
    const timeoutMs = options?.timeoutMs ?? 8000
    const timer =
      typeof window !== 'undefined'
        ? window.setTimeout(() => controller.abort(), timeoutMs)
        : null

    const onExternalAbort = () => controller.abort()
    if (options?.signal) {
      if (options.signal.aborted) {
        controller.abort()
      } else {
        options.signal.addEventListener('abort', onExternalAbort, { once: true })
      }
    }

    const promise = fetchMyActiveOrder(undefined, controller.signal)
      .then((fetched) => {
        if (run === generation) {
          if (!isSameOrderSnapshot(order.value, fetched)) {
            order.value = fetched
          }
          status.value = 'ready'
          checkedAt.value = Date.now()
        }
        return fetched
      })
      .catch((error) => {
        if (run === generation) {
          // Keep known active order state intact on transient wake errors;
          // only mark 'error' when we don't have a confirmed active order.
          if (!order.value) {
            status.value = 'error'
          }
          checkedAt.value = Date.now()
        }
        throw error
      })
      .finally(() => {
        if (timer !== null && typeof window !== 'undefined') {
          window.clearTimeout(timer)
        }
        if (options?.signal) {
          options.signal.removeEventListener('abort', onExternalAbort)
        }
        if (inFlight === promise) {
          inFlight = null
        }
      })

    inFlight = promise
    return promise
  }

  return {
    order,
    checkedAt,
    status,
    setOrder,
    clearOrder,
    markError,
    markPending,
    reset,
    refresh,
  }
})
