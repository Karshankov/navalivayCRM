import { afterEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { defineComponent } from 'vue'
import CustomerCashbackModal from '@/components/admin/CustomerCashbackModal.vue'

const store = vi.hoisted(() => ({ fetchCustomerCashback: vi.fn(), adjustCustomerCashback: vi.fn(), setCustomerCashbackLevel: vi.fn() }))
vi.mock('@/stores/crm', () => ({ useCrmStore: () => store }))
const modal = defineComponent({ props: ['isOpen'], template: '<div v-if="isOpen"><slot /></div>' })
const summary = { balanceMinor: 1250, yearSpentMinor: 0, level: 1, manualLevelOverride: null, rate: 3, frozen: false, nextLevelAt: 50000 }
const entry = (id: string) => ({ id, reason: 'manual_credit', delta_minor: 125, balance_after_minor: 125, note: '', created_at: '2026-01-01 10:00:00' })
afterEach(() => vi.resetAllMocks())

describe('История кэшбэка', () => {
  it('показывает следующую страницу и сохраняет предыдущую', async () => {
    store.fetchCustomerCashback.mockResolvedValueOnce({ summary, ledger: [entry('one')], nextCursor: 'page-two' }).mockResolvedValueOnce({ summary, ledger: [entry('two')], nextCursor: null })
    const w = mount(CustomerCashbackModal, { props: { isOpen: false, customerId: 'client' }, global: { stubs: { AdminModal: modal } } })
    await w.setProps({ isOpen: true }); await flushPromises()
    await w.findAll('button').find(button => button.text() === 'Показать ещё')!.trigger('click'); await flushPromises()
    expect(store.fetchCustomerCashback).toHaveBeenLastCalledWith('client', 'page-two')
    expect(w.findAll('.crm-cashback-customer__ledger-row')).toHaveLength(2)
    expect(w.text()).not.toContain('Показать ещё')
    w.unmount()
  })
  it('не показывает доступную к списанию сумму при заморозке', async () => {
    store.fetchCustomerCashback.mockResolvedValue({ summary: { ...summary, frozen: true }, ledger: [], nextCursor: null })
    const w = mount(CustomerCashbackModal, { props: { isOpen: false, customerId: 'client' }, global: { stubs: { AdminModal: modal } } })
    await w.setProps({ isOpen: true }); await flushPromises()
    expect(w.text()).toMatch(/Списать можно целыми рублями:\s*0,00/i)
    w.unmount()
  })
  it('повторяет сетевой запрос корректировки с тем же идентификатором', async () => {
    store.fetchCustomerCashback.mockResolvedValue({ summary, ledger: [], nextCursor: null })
    store.adjustCustomerCashback.mockRejectedValueOnce(new Error('Ошибка сети')).mockResolvedValueOnce({ summary })
    const w = mount(CustomerCashbackModal, { props: { isOpen: false, customerId: 'client' }, global: { stubs: { AdminModal: modal } } })
    await w.setProps({ isOpen: true }); await flushPromises()
    await w.get('#cashback-adjust-amount').setValue('1.25')
    await w.get('form').trigger('submit'); await flushPromises()
    await w.get('form').trigger('submit'); await flushPromises()
    const calls = store.adjustCustomerCashback.mock.calls
    expect(calls).toHaveLength(2)
    expect(calls[0]?.[1]).toBe(1.25)
    expect(calls[0]?.[3]).toBeTruthy()
    expect(calls[1]?.[3]).toBe(calls[0]?.[3])
    w.unmount()
  })
})
