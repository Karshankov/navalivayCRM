import { beforeEach, describe, expect, it, vi } from "vitest";
import { mount, flushPromises } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import OrderIssueModal from "@/components/admin/crm/OrderIssueModal.vue";
import { useCrmStore, type Order } from "@/stores/crm";

function makeOrder(overrides: Partial<Order> = {}): Order {
  return {
    id: "ord_issue_1",
    order_number: 21800,
    customer_id: "cust_1",
    customer_name: "Иван Иванов",
    status: "completed",
    delivery_type: "pickup",
    payment_type: null,
    total_amount: 50,
    discount_amount: 0,
    discount_percent: 0,
    additional_cost: 0,
    final_amount: 50,
    items: [],
    ...overrides,
  } as Order;
}

describe("OrderIssueModal: change calculator alongside discount and surcharge", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    const store = useCrmStore();
    store.cashAccounts = [
      { id: "acc_main", name: "Основная касса", balance: 100, is_default: 1 } as any,
    ];
    vi.spyOn(store, "fetchCashAccounts").mockResolvedValue(store.cashAccounts);
  });

  it.each([false, true])(
    "shows discount, surcharge and cash change calculator together and recalculates live (topmost=%s)",
    async (topmost) => {
      const wrapper = mount(OrderIssueModal, {
        props: {
          isOpen: true,
          order: makeOrder({ final_amount: 50 }),
          topmost,
        },
        global: {
          stubs: {
            Teleport: true,
            AdminModal: {
              template: "<div><slot /></div>",
            },
          },
        },
      });
      await flushPromises();

      expect(wrapper.find('[data-test="issue-price-adjust"]').exists()).toBe(true);
      expect(wrapper.find('[data-test="issue-discount-input"]').exists()).toBe(true);
      expect(wrapper.find('[data-test="issue-surcharge-input"]').exists()).toBe(true);
      expect(wrapper.find('[data-test="change-calculator"]').exists()).toBe(true);

      const receivedInput = wrapper.get('[data-test="change-calculator"] input');
      await receivedInput.setValue("60");
      expect(wrapper.get('[data-test="change-due"]').text()).toContain("10");

      // Applying 5 BYN discount drops total to 45 BYN -> change becomes 15 BYN.
      await wrapper.get('[data-test="issue-discount-input"]').setValue("5");
      expect(wrapper.get('[data-test="issue-payment-amount"]').text()).toContain("45");
      expect(wrapper.get('[data-test="change-due"]').text()).toContain("15");

      // Adding 20 BYN surcharge raises total to 65 BYN -> shortfall 5 BYN.
      await wrapper.get('[data-test="issue-surcharge-input"]').setValue("20");
      expect(wrapper.get('[data-test="issue-payment-amount"]').text()).toContain("65");
      expect(wrapper.get('[data-test="change-shortfall"]').text()).toContain("5");

      // Switching to card hides change calculator but preserves discount & surcharge.
      await wrapper.get('[data-test="issue-payment-card"]').trigger("click");
      expect(wrapper.find('[data-test="change-calculator"]').exists()).toBe(false);
      expect(wrapper.find('[data-test="issue-price-adjust"]').exists()).toBe(true);
    },
  );
});
