import { describe, it, expect, beforeEach } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { useCartStore } from '../cart'

describe('cart store lots support', () => {
  beforeEach(() => {
    localStorage.clear()
    setActivePinia(createPinia())
  })

  it('adds, updates, and removes lots and computes totals & cashback redemption base', () => {
    const cart = useCartStore()

    // Regular item: 20 BYN
    cart.addItem(
      {
        id: 'p_reg',
        categoryId: 'cat1',
        groupId: 'grp1',
        title: 'Regular Liquid',
        priceRub: 20,
        images: [],
      } as any,
      1,
    )

    // Lot 1: 100 BYN, cashbackRedemption = false
    const id1 = cart.addLot({
      lotId: 'lot_pod',
      title: 'Под + жидкость в подарок',
      kicker: 'ПОСТОЯННАЯ АКЦИЯ',
      priceRub: 100,
      cashbackAccrual: false,
      cashbackRedemption: false,
      cashbackLevelProgress: false,
      selections: [
        {
          stepId: 's1',
          stepLabel: 'Устройство',
          productId: 'p_dev',
          productTitle: 'XROS Pro',
          variantId: 'v_blk',
          variantName: 'Чёрный',
          quantity: 1,
          unitPriceRub: 100,
        },
        {
          stepId: 's2',
          stepLabel: 'Жидкость',
          productId: 'p_reg',
          productTitle: 'Regular Liquid',
          quantity: 1,
          unitPriceRub: 0,
          isGift: true,
        },
      ],
    })

    expect(cart.hasContent).toBe(true)
    expect(cart.totalItems).toBe(2) // 1 regular + 1 lot
    expect(cart.totalAmount).toBe(120)
    expect(cart.nonRedeemableLotsAmount).toBe(100)
    expect(cart.cashbackEligibleRedemptionTotal).toBe(20)
    // Combined reserved quantity for p_reg = 1 regular + 1 inside lot = 2
    expect(cart.getTotalReservedQuantity('p_reg', null)).toBe(2)
    // Excluding lot instance id1 when editing -> only 1 regular
    expect(cart.getTotalReservedQuantity('p_reg', null, id1)).toBe(1)

    // Update lot to allow cashback redemption and change price
    cart.updateLot(id1, {
      lotId: 'lot_pod',
      title: 'Под + жидкость в подарок',
      priceRub: 125,
      cashbackAccrual: false,
      cashbackRedemption: true,
      cashbackLevelProgress: true,
      selections: cart.lots[0].selections,
    })
    expect(cart.totalAmount).toBe(145)
    expect(cart.cashbackEligibleRedemptionTotal).toBe(145)

    // Remove lot
    cart.removeLot(id1)
    expect(cart.lots.length).toBe(0)
    expect(cart.totalAmount).toBe(20)
  })
})
