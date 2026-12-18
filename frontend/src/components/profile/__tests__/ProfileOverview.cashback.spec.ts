import { describe, expect, it } from 'vitest'
import { mount, RouterLinkStub } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import ProfileOverview from '@/components/profile/ProfileOverview.vue'
import RezonanceCheckout from '@/components/rezonance/RezonanceCheckout.vue'

describe('ProfileOverview cashback card', () => {
  it('renders level 1 progress bar and remaining amount', () => {
    setActivePinia(createPinia())
    const wrapper = mount(ProfileOverview, {
      props: {
        name: 'Тест',
        photoUrl: null,
        cashback: {
          balanceMinor: 2063,
          lifetimeSpentMinor: 32500,
          yearSpentMinor: 32500,
          level: 1,
          manualLevelOverride: null,
          rate: 3,
          maxRate: 3,
          nextLevelRate: 5,
          frozen: false,
          nextLevelAt: 50000,
          minRedemptionMinor: 100,
          maxRedemptionPercent: 50,
          redeemableMinor: 2000,
        },
      },
      global: { stubs: { RouterLink: RouterLinkStub, teleport: true } },
    })

    expect(wrapper.text()).toContain('Кэшбэк 3%')
    expect(wrapper.text()).toContain('До кэшбэка 5% осталось потратить')
    expect(wrapper.text()).toContain('175 BYN')
    expect(wrapper.find('.cashback-track-fill').attributes('style')).toContain('width: 65%')
    expect(wrapper.find('.cashback-tier-summary').exists()).toBe(false)
    wrapper.unmount()
  })

  it('renders level 2 collapsed by default and expands order tiers on click', async () => {
    setActivePinia(createPinia())
    const wrapper = mount(ProfileOverview, {
      props: {
        name: 'Тест',
        photoUrl: null,
        cashback: {
          balanceMinor: 2063,
          lifetimeSpentMinor: 62000,
          yearSpentMinor: 62000,
          level: 2,
          manualLevelOverride: null,
          rate: 5,
          maxRate: 10,
          nextLevelRate: null,
          frozen: false,
          nextLevelAt: null,
          orderTiers: [
            { min_order_byn: 0, rate: 5 },
            { min_order_byn: 100, rate: 7 },
            { min_order_byn: 250, rate: 10 },
          ],
          minRedemptionMinor: 100,
          maxRedemptionPercent: 50,
          redeemableMinor: 2000,
        },
      },
      global: { stubs: { RouterLink: RouterLinkStub, teleport: true } },
    })

    expect(wrapper.text()).toContain('Кэшбэк 5%')
    expect(wrapper.text()).toContain('Кэшбэк до 10% за заказ')
    expect(wrapper.find('.cashback-track').exists()).toBe(false)
    expect(wrapper.find('.cashback-tiers-panel').exists()).toBe(false)

    const toggle = wrapper.get('.cashback-tier-toggle')
    expect(toggle.text()).toContain('Подробнее')
    expect(toggle.attributes('aria-expanded')).toBe('false')

    await toggle.trigger('click')
    expect(toggle.text()).toContain('Свернуть')
    expect(toggle.attributes('aria-expanded')).toBe('true')
    expect(wrapper.find('.cashback-tiers-panel').exists()).toBe(true)
    expect(wrapper.text()).toContain('Кэшбэк зависит от суммы заказа')
    expect(wrapper.text()).toContain('Заказ до 100 BYN')
    expect(wrapper.text()).toContain('Заказ на 100–249 BYN')
    expect(wrapper.text()).toContain('Заказ от 250 BYN')
    wrapper.unmount()
  })
})

describe('RezonanceCheckout level 2 order tiers', () => {
  it('computes rate and reward from payableTotal and orderTiers on level 2', async () => {
    const wrapper = mount(RezonanceCheckout, {
      props: {
        stage: 'method',
        redeem: false,
        cashback: {
          balanceMinor: 500,
          level: 2,
          rate: 5,
          frozen: false,
          orderTiers: [
            { min_order_byn: 0, rate: 5 },
            { min_order_byn: 100, rate: 7 },
            { min_order_byn: 250, rate: 10 },
          ],
        },
        cashbackRedeemableByn: 5,
        cashbackAppliedByn: 0,
        payableTotal: 150,
        items: [{ productId: 'p1', productTitle: 'Test', priceRub: 150, quantity: 1 }],
        cartTotal: 150,
        payment: 'cash',
        delivery: false,
        cardAvailable: false,
        busy: false,
        disabled: false,
        hasDetails: true,
        detailsRequest: 0,
        submitLabel: 'Оформить заказ',
        canIncrement: () => true,
      },
      global: { stubs: { teleport: true } },
    })

    expect(wrapper.get('.rz-reward').text()).toContain('7%')
    expect(wrapper.get('.rz-reward').text()).toContain('+10,50 BYN')

    await wrapper.setProps({ payableTotal: 260 })
    expect(wrapper.get('.rz-reward').text()).toContain('10%')
    expect(wrapper.get('.rz-reward').text()).toContain('+26,00 BYN')

    await wrapper.setProps({ payableTotal: 80 })
    expect(wrapper.get('.rz-reward').text()).toContain('5%')
    expect(wrapper.get('.rz-reward').text()).toContain('+4,00 BYN')

    wrapper.unmount()
  })
})
