import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  fetchOrder: vi.fn(),
  cart: { editingOrderId: '', clearOrderEdit: vi.fn() },
  activeOrder: {
    order: null as { id: string; can_edit?: boolean } | null,
    status: 'ready' as 'idle' | 'loading' | 'ready' | 'error',
    checkedAt: 0,
  },
}))
vi.mock('@/utils/customerOrders', () => ({ fetchMyActiveOrder: mocks.fetchOrder }))
vi.mock('@/utils/startupAccess', () => ({ waitForStartupAccess: vi.fn().mockResolvedValue(undefined) }))
vi.mock('@/stores/cart', () => ({ useCartStore: () => mocks.cart }))
vi.mock('@/stores/activeOrder', () => ({ useActiveOrderStore: () => mocks.activeOrder }))
vi.mock('@/stores/admin', () => ({ useAdminStore: () => ({ isAuthenticated: false }) }))
vi.mock('@/views/HomeView.vue', () => ({ default: { template: '<div />' } }))
vi.mock('@/views/CategoryView.vue', () => ({ default: { template: '<div />' } }))
vi.mock('@/views/ProductView.vue', () => ({ default: { template: '<div />' } }))
vi.mock('@/views/MyOrderView.vue', () => ({ default: { template: '<div />' } }))
vi.mock('@/views/CheckoutView.vue', () => ({ default: { template: '<div />' } }))

import router from '../index'

describe('навигация при проверке активного заказа', () => {
  beforeEach(() => {
    mocks.fetchOrder.mockReset().mockResolvedValue(null)
    mocks.cart.editingOrderId = ''
    mocks.cart.clearOrderEdit.mockClear()
    mocks.activeOrder.order = null
    mocks.activeOrder.status = 'ready'
    mocks.activeOrder.checkedAt = Date.now()
  })

  it('guard не делает сетевых запросов при переходах по витрине', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch')
    await router.push('/')
    await router.push('/category/zhidkosti')
    await router.push('/p/example')
    await router.push('/')
    expect(mocks.fetchOrder).not.toHaveBeenCalled()
    expect(fetchSpy).not.toHaveBeenCalled()
    fetchSpy.mockRestore()
  })

  it('позволяет открыть каталог и вернуться на главную при сбое, не сбрасывая редактирование', async () => {
    await router.push('/')
    mocks.cart.editingOrderId = 'order-1'
    mocks.activeOrder.status = 'error'
    mocks.activeOrder.order = null
    await router.push('/category/zhidkosti')
    expect(router.currentRoute.value.name).toBe('category')
    await router.push('/p/example')
    expect(router.currentRoute.value.name).toBe('product')
    await router.push('/')
    expect(router.currentRoute.value.name).toBe('home')
    expect(mocks.cart.clearOrderEdit).not.toHaveBeenCalled()
  })

  it('не пропускает в оформление при сбое проверки', async () => {
    mocks.activeOrder.status = 'error'
    mocks.activeOrder.order = null
    await router.push('/checkout')
    expect(router.currentRoute.value.name).toBe('my-order')
  })

  it('при подтверждённом активном заказе открывает его', async () => {
    mocks.activeOrder.status = 'ready'
    mocks.activeOrder.order = { id: 'order-1', can_edit: true }
    await router.push('/category/zhidkosti')
    expect(router.currentRoute.value.name).toBe('my-order')
  })

  it('при редактировании своего активного заказа пропускает в каталог', async () => {
    mocks.activeOrder.status = 'ready'
    mocks.activeOrder.order = { id: 'order-1', can_edit: true }
    mocks.cart.editingOrderId = 'order-1'
    await router.push('/category/zhidkosti')
    expect(router.currentRoute.value.name).toBe('category')
  })
})
