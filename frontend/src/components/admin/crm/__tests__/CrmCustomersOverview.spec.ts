import { describe, expect, it } from "vitest";
import { mount } from "@vue/test-utils";
import CrmCustomersOverview from "../CrmCustomersOverview.vue";
import type { CustomersOverviewPayload } from "@/stores/crm";

function samplePayload(): CustomersOverviewPayload {
  return {
    period: "month",
    quickSummary: {
      today: { newCustomers: 4, referrals: 2, buyers: 3, revenue: 185, profit: 64 },
      month: { newCustomers: 42, referrals: 19, buyers: 31, revenue: 3120, profit: 1140 },
    },
    summary: {
      newCustomers: 42,
      directCustomers: 23,
      referralCustomers: 19,
      referralByLink: 14,
      referralByUsername: 5,
      buyers: 31,
      conversionRate: 73.8,
      repeatBuyers: 11,
      repeatRate: 35.5,
      ordersCount: 48,
      revenue: 3120,
      profit: 1140,
      averageCheck: 65,
      marginPercent: 36.5,
      totalShopRevenue: 12000,
      totalShopProfit: 4500,
      revenueSharePercent: 26,
    },
    referrals: {
      count: 19,
      byLink: 14,
      byUsername: 5,
      buyers: 15,
      conversionRate: 78.9,
      ordersCount: 22,
      revenue: 1560,
      profit: 580,
      rewardsPaidByn: 90,
      netProfitAfterRewards: 490,
      allReferralsRevenue: 4200,
      allReferralsProfit: 1510,
      allReferralsOrdersCount: 61,
    },
    timeseries: [
      { key: "2026-12-01", label: "1", newCustomers: 2, referrals: 1, revenue: 120, profit: 45 },
      { key: "2026-12-02", label: "2", newCustomers: 5, referrals: 3, revenue: 350, profit: 130 },
    ],
    topInviters: [
      {
        inviterId: "inv_1",
        username: "top_friend",
        name: "Иван",
        invitedCount: 6,
        buyersCount: 5,
        revenue: 620,
        profit: 230,
        rewardsByn: 30,
      },
    ],
    recentCustomers: [
      {
        id: "c_1",
        telegramId: "101",
        username: "ref_buyer",
        name: "Анна",
        joinedAt: "2026-12-19 09:00:00",
        source: "referral_link",
        inviterUsername: "top_friend",
        ordersCount: 2,
        revenue: 140,
        profit: 55,
      },
      {
        id: "c_2",
        telegramId: "102",
        username: "direct_no_order",
        name: "Олег",
        joinedAt: "2026-12-19 10:00:00",
        source: "direct",
        inviterUsername: null,
        ordersCount: 0,
        revenue: 0,
        profit: 0,
      },
    ],
  };
}

describe("CrmCustomersOverview", () => {
  it("рендерит быструю сводку, KPI, реферальную экономику и фильтрует таблицу новых клиентов", async () => {
    const wrapper = mount(CrmCustomersOverview, {
      props: {
        data: samplePayload(),
        loading: false,
        period: "month",
        offset: 0,
        customFrom: "",
        customTo: "",
      },
    });

    expect(wrapper.get('[data-test="quick-today-count"]').text()).toContain("+4");
    expect(wrapper.get('[data-test="quick-month-count"]').text()).toContain("+42");

    // Переключение метрики графика
    await wrapper.get('[data-test="kpi-profit"]').trigger("click");
    expect(wrapper.text()).toContain("График: Прибыль с новых");

    // Фильтрация новых клиентов
    expect(wrapper.findAll('[data-test="recent-customer-row"]')).toHaveLength(2);
    await wrapper.get('[data-test="customers-filter-referrals"]').trigger("click");
    expect(wrapper.findAll('[data-test="recent-customer-row"]')).toHaveLength(1);
    expect(wrapper.text()).toContain("Анна");
    expect(wrapper.text()).not.toContain("Олег");

    await wrapper.get('[data-test="customers-filter-buyers"]').trigger("click");
    expect(wrapper.findAll('[data-test="recent-customer-row"]')).toHaveLength(1);

    // Переключение на вкладку «Рефералы и бонусы»
    await wrapper.get('[data-test="detail-tab-referrals"]').trigger("click");
    expect(wrapper.get('[data-test="customers-referrals-card"]').text()).toContain("490");
    expect(wrapper.text()).toContain("Иван");
  });
});
