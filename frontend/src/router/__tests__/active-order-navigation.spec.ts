import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  fetchOrder: vi.fn(),
  cart: { editingOrderId: '', clearOrderEdit: vi.fn() },
}))
vi.mock('@/utils/customerOrders', () => ({ fetchMyActiveOrder: mocks.fetchOrder }))
vi.mock('@/utils/startupAccess', () => ({ waitForStartupAccess: vi.fn().mockResolvedValue(undefined) }))
vi.mock('@/stores/cart', () => ({ useCartStore: () => mocks.cart }))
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
  })

  it('позволяет открыть каталог и вернуться на главную при сбое, не сбрасывая редактирование', async () => {
    mocks.fetchOrder.mockResolvedValueOnce(null)
    await router.push('/')
    mocks.cart.editingOrderId = 'order-1'
    mocks.fetchOrder.mockRejectedValue(new Error('network error'))
    await router.push('/category/zhidkosti')
    expect(router.currentRoute.value.name).toBe('category')
    await router.push('/p/example')
    expect(router.currentRoute.value.name).toBe('product')
    await router.push('/')
    expect(router.currentRoute.value.name).toBe('home')
    expect(mocks.cart.clearOrderEdit).not.toHaveBeenCalled()
  })

  it('не пропускает в оформление при сбое проверки', async () => {
    mocks.fetchOrder.mockRejectedValue(new Error('network error'))
    await router.push('/checkout')
    expect(router.currentRoute.value.name).toBe('my-order')
  })

  it('при подтверждённом активном заказе открывает его', async () => {
    mocks.fetchOrder.mockResolvedValue({ id: 'order-1', can_edit: true })
    await router.push('/category/zhidkosti')
    expect(router.currentRoute.value.name).toBe('my-order')
  })
})
