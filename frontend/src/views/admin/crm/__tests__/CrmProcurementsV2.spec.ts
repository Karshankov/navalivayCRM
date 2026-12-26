import { beforeEach, describe, expect, it, vi } from "vitest";
import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import CrmProcurementsV2 from "@/views/admin/crm/CrmProcurementsV2.vue";
import { useCrmStore, type ProcurementV2Overview } from "@/stores/crm";
import { useAdminStore } from "@/stores/admin";

function makeOverview(): ProcurementV2Overview {
  return {
    settings: {
      redDays: 5,
      yellowDays: 14,
      salesWindowDays: 30,
      zoneMode: "combined",
      deadStockDays: 60,
    },
    summary: {
      activeCount: 2,
      redCount: 1,
      redLiveCount: 1,
      redDormantZeroCount: 0,
      yellowCount: 0,
      greenCount: 1,
      totalControlCount: 1,
      needsTransferCount: 1,
      missingRetailFlavorsCount: 1,
      missingRetailWarehouseUnits: 50,
      deadStockGroupsCount: 0,
      deadStockTotalValue: 0,
      pausedCount: 0,
      discontinuedCount: 0,
      draftProcurementsCount: 1,
      draftTransfersCount: 0,
      totalRetailUnits: 7,
      totalWarehouseUnits: 50,
      totalRetailCostValue: 56,
      totalWarehouseCostValue: 450,
      pendingItemKeysCount: 0,
    },
    cashBudget: { totalLiquidBalance: 4800, accounts: [] },
    suppliers: ["1vape"],
    categories: [{ id: "c1", name: "Жидкости" }],
    totalControl: [
      {
        id: "g_red",
        name: "PODONKI",
        categoryId: "c1",
        categoryName: "Жидкости",
        parentGroupId: null,
        parentGroupName: null,
        hasCoverImage: false,
        isSynthetic: false,
        totalControl: true,
        redThreshold: 25,
        yellowThreshold: 50,
        effectiveYellowThreshold: 50,
        recommendedRedThreshold: 20,
        recommendedYellowThreshold: 40,
        isDormantZero: false,
        supplyStatus: "active",
        supplyStatusNote: null,
        defaultSupplier: "1vape",
        lastSupplierName: "1vape",
        effectiveSupplier: "1vape",
        isPaused: false,
        pauseInfo: null,
        retailStock: 2,
        warehouseStock: 0,
        totalStock: 2,
        retailCostValue: 16,
        warehouseCostValue: 0,
        soldInWindow: 30,
        soldInDeadWindow: 30,
        dailySales: 1,
        daysLeft: 2,
        zone: "red",
        thresholdZone: "red",
        velocityZone: "red",
        zoneReasons: ["below_red_threshold", "low_days_left"],
        unconfigured: false,
        needsWarehouseTransfer: false,
        itemCount: 1,
        inStockRetailCount: 1,
        onlyWarehouseCount: 0,
        zeroRetailWarehouseUnits: 0,
        zeroTotalCount: 0,
        deadStockCount: 0,
        deadStockValue: 0,
        atRiskHits: [],
        pendingProcurementQty: 0,
        pendingProcurementNumbers: [],
        pendingTransferQty: 0,
        pendingTransferNumbers: [],
        previewItems: [],
      },
    ],
    groups: [
      {
        id: "g_red",
        name: "PODONKI",
        categoryId: "c1",
        categoryName: "Жидкости",
        parentGroupId: null,
        parentGroupName: null,
        hasCoverImage: false,
        isSynthetic: false,
        totalControl: true,
        redThreshold: 25,
        yellowThreshold: 50,
        effectiveYellowThreshold: 50,
        recommendedRedThreshold: 20,
        recommendedYellowThreshold: 40,
        isDormantZero: false,
        supplyStatus: "active",
        supplyStatusNote: null,
        defaultSupplier: "1vape",
        lastSupplierName: "1vape",
        effectiveSupplier: "1vape",
        isPaused: false,
        pauseInfo: null,
        retailStock: 2,
        warehouseStock: 0,
        totalStock: 2,
        retailCostValue: 16,
        warehouseCostValue: 0,
        soldInWindow: 30,
        soldInDeadWindow: 30,
        dailySales: 1,
        daysLeft: 2,
        zone: "red",
        thresholdZone: "red",
        velocityZone: "red",
        zoneReasons: ["below_red_threshold"],
        unconfigured: false,
        needsWarehouseTransfer: false,
        itemCount: 1,
        inStockRetailCount: 1,
        onlyWarehouseCount: 0,
        zeroRetailWarehouseUnits: 0,
        zeroTotalCount: 0,
        deadStockCount: 0,
        deadStockValue: 0,
        atRiskHits: [],
        pendingProcurementQty: 0,
        pendingProcurementNumbers: [],
        pendingTransferQty: 0,
        pendingTransferNumbers: [],
        previewItems: [],
      },
      {
        id: "g_wh",
        name: "CATSWILL",
        categoryId: "c1",
        categoryName: "Жидкости",
        parentGroupId: null,
        parentGroupName: null,
        hasCoverImage: false,
        isSynthetic: false,
        totalControl: false,
        redThreshold: 25,
        yellowThreshold: 45,
        effectiveYellowThreshold: 45,
        recommendedRedThreshold: 10,
        recommendedYellowThreshold: 20,
        isDormantZero: false,
        supplyStatus: "active",
        supplyStatusNote: null,
        defaultSupplier: null,
        lastSupplierName: null,
        effectiveSupplier: null,
        isPaused: false,
        pauseInfo: null,
        retailStock: 5,
        warehouseStock: 50,
        totalStock: 55,
        retailCostValue: 45,
        warehouseCostValue: 450,
        soldInWindow: 15,
        soldInDeadWindow: 15,
        dailySales: 0.5,
        daysLeft: 110,
        zone: "green",
        thresholdZone: "green",
        velocityZone: "green",
        zoneReasons: [],
        unconfigured: false,
        needsWarehouseTransfer: true,
        itemCount: 2,
        inStockRetailCount: 1,
        onlyWarehouseCount: 1,
        zeroRetailWarehouseUnits: 50,
        zeroTotalCount: 0,
        deadStockCount: 0,
        deadStockValue: 0,
        atRiskHits: [],
        pendingProcurementQty: 0,
        pendingProcurementNumbers: [],
        pendingTransferQty: 0,
        pendingTransferNumbers: [],
        previewItems: [],
      },
    ],
  };
}

describe("CrmProcurementsV2", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    window.localStorage.clear();
    vi.restoreAllMocks();
  });

  it("hides workspace behind license gate when locked and loads overview once unlocked", async () => {
    const crm = useCrmStore();
    crm.$patch({ profitUnlocked: false });
    const data = makeOverview();
    const fetchOverview = vi
      .spyOn(crm, "fetchProcurementV2Overview")
      .mockImplementation(async () => {
        crm.procurementV2Overview = data;
        return data;
      });

    const wrapper = mount(CrmProcurementsV2, {
      global: {
        stubs: {
          AdminStockTransferModal: true,
          AddLineupModal: true,
          StaffActorPrompt: true,
        },
      },
    });
    await flushPromises();
    expect(wrapper.find('[data-test="v2-license-gate"]').exists()).toBe(true);
    expect(fetchOverview).not.toHaveBeenCalled();

    crm.$patch({ profitUnlocked: true });
    vi.spyOn(crm, "fetchStaffSettings").mockResolvedValue({
      trackingEnabled: false,
      orderShiftRestrictionEnabled: false,
    });
    vi.spyOn(crm, "fetchProcurements").mockResolvedValue(undefined as any);
    vi.spyOn(crm, "fetchLowStockSummary").mockResolvedValue({ hasAny: false, count: 0 });
    vi.spyOn(crm, "fetchProcurementV2GroupItems").mockResolvedValue([]);

    await flushPromises();
    expect(fetchOverview).toHaveBeenCalledTimes(1);
    expect(wrapper.find('[data-test="v2-total-control-strip"]').exists()).toBe(true);
    expect(wrapper.find('[data-test="v2-lineup-list"]').text()).toContain("PODONKI");
    // Auto-selects first red lineup in right panel immediately
    expect(wrapper.find('[data-test="v2-lineup-detail"]').text()).toContain("PODONKI");
  });

  it("switches zones in split view, updates total control, and seeds warehouse transfer", async () => {
    const crm = useCrmStore();
    const admin = useAdminStore();
    admin.$patch({ categories: [{ id: "c1", name: "Жидкости", slug: "liq", order: 1 }] });
    crm.$patch({ profitUnlocked: true, procurements: [] });

    vi.spyOn(crm, "fetchStaffSettings").mockResolvedValue({
      trackingEnabled: false,
      orderShiftRestrictionEnabled: false,
    });
    const data = makeOverview();
    vi.spyOn(crm, "fetchProcurementV2Overview").mockImplementation(async () => {
      crm.procurementV2Overview = data;
      return data;
    });
    vi.spyOn(crm, "fetchProcurements").mockResolvedValue(undefined as any);
    vi.spyOn(crm, "fetchLowStockSummary").mockResolvedValue({ hasAny: false, count: 0 });
    vi.spyOn(crm, "fetchProcurementV2GroupItems").mockResolvedValue([
      {
        id: "p_wh",
        key: "p_wh",
        productId: "p_wh",
        variantId: null,
        isVariant: false,
        title: "Черника",
        variantName: null,
        label: "Черника",
        categoryId: "c1",
        categoryName: "Жидкости",
        subGroupId: "g_wh",
        subGroupName: null,
        groupName: "CATSWILL",
        retailStock: 0,
        warehouseStock: 50,
        totalStock: 50,
        companyStock: 50,
        priceRub: 17,
        costPrice: 9,
        lastProcurementCost: 9,
        soldInWindow: 15,
        soldInDeadWindow: 15,
        dailySales: 0.5,
        daysLeft: 100,
        speedTag: "normal",
        needsWarehouseTransfer: true,
        pendingProcurementQty: 0,
        pendingProcurementNumbers: [],
        pendingTransferQty: 0,
        pendingTransferNumbers: [],
        image: null,
      },
    ]);
    const updateSpy = vi.spyOn(crm, "updateProcurementV2Group").mockResolvedValue({ ok: true, group: {} });

    const wrapper = mount(CrmProcurementsV2, {
      global: {
        stubs: {
          AdminStockTransferModal: {
            template: '<div data-test="stub-transfer-modal" />',
            props: ["isOpen", "initialSource", "initialItems", "openInCreate"],
          },
          AddLineupModal: true,
          StaffActorPrompt: true,
        },
      },
    });
    await flushPromises();

    // PODONKI is auto-selected on mount
    await wrapper.get('[data-test="v2-toggle-total-control"]').trigger("click");
    await flushPromises();
    expect(updateSpy).toHaveBeenCalledWith("g_red", { totalControl: false });

    // Switch to Green zone -> CATSWILL is auto-selected
    await wrapper.get('[data-test="v2-filter-green"]').trigger("click");
    await flushPromises();
    expect(wrapper.find('[data-test="v2-lineup-detail"]').text()).toContain("CATSWILL");

    await wrapper.get('[data-test="v2-lineup-transfer-btn"]').trigger("click");
    await flushPromises();
    const transferStub = wrapper.getComponent('[data-test="stub-transfer-modal"]');
    expect(transferStub.props("isOpen")).toBe(true);
    expect(transferStub.props("initialSource")).toBe("warehouse");
    expect(transferStub.props("openInCreate")).toBe(true);
    expect(transferStub.props("initialItems")).toEqual([
      expect.objectContaining({
        productId: "p_wh",
        available: 50,
        quantity: 1,
      }),
    ]);
  });
});
