import { describe, it, expect, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import LotsCarousel from '../LotsCarousel.vue'
import type { PublicLot } from '@/stores/lots'

function makeLot(idx: number): PublicLot {
  return {
    id: `lot_${idx}`,
    title: `Лот #${idx}`,
    kicker: `АКЦИЯ ${idx}`,
    description: `Описание лота ${idx}`,
    image_url: null,
    theme: idx % 3 === 0 ? 'blue' : idx % 3 === 1 ? 'red' : 'graphite',
    cta_label: 'Собрать',
    pricing_mode: 'fixed',
    fixed_price: 20 + idx,
    old_price: null,
    cashback_accrual_enabled: false,
    cashback_redemption_enabled: true,
    cashback_level_progress_enabled: true,
    is_active: true,
    display_order: idx,
    steps: [],
  }
}

describe('LotsCarousel with 5 lots', () => {
  it('renders 5 cards in a horizontal scroll container with 5 pagination dots', async () => {
    const lots = [1, 2, 3, 4, 5].map(makeLot)
    const wrapper = mount(LotsCarousel, { props: { lots } })

    const cards = wrapper.findAll('.lot-deal')
    expect(cards.length).toBe(5)

    const dots = wrapper.findAll('.lots-dot')
    expect(dots.length).toBe(5)
    expect(dots[0].classes()).toContain('lots-dot--active')

    // Mock scrollTo on carousel container and click the 5th dot
    const carouselEl = wrapper.find('.lots-carousel').element as HTMLElement
    const scrollToSpy = vi.fn()
    carouselEl.scrollTo = scrollToSpy
    await dots[4].trigger('click')
    expect(scrollToSpy).toHaveBeenCalledTimes(1)

    // Clicking the 5th card emits select with lot_5
    await cards[4].trigger('click')
    expect(wrapper.emitted('select')?.[0]?.[0]).toEqual(lots[4])
  })
})
