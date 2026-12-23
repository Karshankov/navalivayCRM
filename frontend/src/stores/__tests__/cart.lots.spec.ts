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

  it('reconstructs lots and regular items separately in replaceItemsFromOrder', () => {
    const cart = useCartStore()
    cart.replaceItemsFromOrder([
      {
        id: 'oi_1',
        product_id: 'p_dev',
        product_title: 'XROS CUBE',
        base_product_title: 'XROS CUBE',
        variant_id: 'v_blue',
        variant_name: 'Glitter Blue',
        quantity: 1,
        price_per_unit: 60,
        discount_amount: 0,
        total_price: 60,
        total_cost: 30,
        lot_id: 'lot_combo',
        lot_instance_id: 'inst_abc',
        lot_title: 'Устройство + жидкость',
        lot_step_id: 'step_dev',
        lot_step_label: 'Устройство',
        lot_is_gift: false,
        lot_cashback_accrual: 0,
        lot_cashback_redemption: 1,
        lot_cashback_level_progress: 1,
        image: '/img/xros.png',
        cart_item: {
          productId: 'p_dev',
          title: 'XROS CUBE',
          priceRub: 60,
          quantity: 1,
          variantId: 'v_blue',
          variantName: 'Glitter Blue',
          image: '/img/xros.png',
        },
      },
      {
        id: 'oi_2',
        product_id: 'p_liq',
        product_title: 'Сочный персик',
        base_product_title: 'Сочный персик',
        variant_id: null,
        variant_name: null,
        quantity: 1,
        price_per_unit: 0,
        discount_amount: 0,
        total_price: 0,
        total_cost: 5,
        lot_id: 'lot_combo',
        lot_instance_id: 'inst_abc',
        lot_title: 'Устройство + жидкость',
        lot_step_id: 'step_liq',
        lot_step_label: 'Жидкость',
        lot_is_gift: true,
        lot_cashback_accrual: 0,
        lot_cashback_redemption: 1,
        lot_cashback_level_progress: 1,
        image: '/img/peach.png',
        cart_item: {
          productId: 'p_liq',
          title: 'Сочный персик',
          priceRub: 0,
          quantity: 1,
          image: '/img/peach.png',
        },
      },
      {
        id: 'oi_3',
        product_id: 'p_reg',
        product_title: 'Барбарисовые конфеты',
        quantity: 2,
        price_per_unit: 16,
        discount_amount: 0,
        total_price: 32,
        total_cost: 12,
        cart_item: {
          productId: 'p_reg',
          title: 'Барбарисовые конфеты',
          priceRub: 16,
          quantity: 2,
        },
      },
    ])

    expect(cart.items).toHaveLength(1)
    expect(cart.items[0].productId).toBe('p_reg')
    expect(cart.items[0].quantity).toBe(2)

    expect(cart.lots).toHaveLength(1)
    expect(cart.lots[0].instanceId).toBe('inst_abc')
    expect(cart.lots[0].lotId).toBe('lot_combo')
    expect(cart.lots[0].title).toBe('Устройство + жидкость')
    expect(cart.lots[0].priceRub).toBe(60)
    expect(cart.lots[0].selections).toHaveLength(2)
    expect(cart.lots[0].selections[0].stepLabel).toBe('Устройство')
    expect(cart.lots[0].selections[1].isGift).toBe(true)
    expect(cart.totalAmount).toBe(92)
  })
})
