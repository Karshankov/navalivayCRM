import { createRouter, createWebHistory, START_LOCATION } from "vue-router";
import { waitForStartupAccess } from "@/utils/startupAccess";
import { useAdminStore } from "@/stores/admin";
import { useCartStore } from "@/stores/cart";
import { useActiveOrderStore } from "@/stores/activeOrder";
import { useLotsStore } from "@/stores/lots";

const requireAdminAuth = (to: any, from: any, next: any) => {
  const adminStore = useAdminStore();
  if (!adminStore.isAuthenticated) {
    next("/admin");
  } else {
    next();
  }
};

const DYNAMIC_IMPORT_RELOAD_KEY = "navalivay_dynamic_import_reload";
const DYNAMIC_IMPORT_ERROR_PATTERNS = [
  /Failed to fetch dynamically imported module/i,
  /Importing a module script failed/i,
  /error loading dynamically imported module/i,
  /Unable to preload CSS/i,
];

function clearDynamicImportReloadGuard() {
  if (typeof window === "undefined") return;
  sessionStorage.removeItem(DYNAMIC_IMPORT_RELOAD_KEY);
}

function isDynamicImportError(error: unknown) {
  const message = error instanceof Error ? error.message : String(error ?? "");
  return DYNAMIC_IMPORT_ERROR_PATTERNS.some((pattern) => pattern.test(message));
}

function reloadRouteOnce(targetPath: string) {
  if (typeof window === "undefined") return false;

  const normalizedTargetPath = targetPath || window.location.pathname || "/";
  const previousAttempt = sessionStorage.getItem(DYNAMIC_IMPORT_RELOAD_KEY);

  if (previousAttempt === normalizedTargetPath) {
    sessionStorage.removeItem(DYNAMIC_IMPORT_RELOAD_KEY);
    return false;
  }

  sessionStorage.setItem(DYNAMIC_IMPORT_RELOAD_KEY, normalizedTargetPath);
  window.location.assign(normalizedTargetPath);
  return true;
}

const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  scrollBehavior(to, from, savedPosition) {
    if (!to.path.startsWith("/admin")) return false;
    if (savedPosition) return savedPosition;
    return { top: 0 };
  },
  routes: [
    {
      path: "/opt/:code/:secret",
      name: "wholesale-entry",
      component: () => import("../views/WholesaleEntryView.vue"),
      props: true,
    },
    {
      path: "/",
      name: "home",
      component: () => import("../views/HomeView.vue"),
    },
    {
      path: "/category/:slug",
      name: "category",
      component: () => import("../views/CategoryView.vue"),
      props: true,
    },
    {
      path: "/p/:id",
      name: "product",
      component: () => import("../views/ProductView.vue"),
      props: true,
    },
    {
      path: "/checkout",
      name: "checkout",
      component: () => import("../views/CheckoutView.vue"),
    },
    {
      path: "/my-order",
      name: "my-order",
      component: () => import("../views/MyOrderView.vue"),
    },
    {
      path: "/favorites",
      name: "favorites",
      component: () => import("../views/FavoritesView.vue"),
    },
    {
      path: "/profile",
      name: "profile",
      component: () => import("../views/ProfileView.vue"),
    },
    {
      // Страница оплаты картой удалена: правила оплаты картой открываются
      // из корзины при оформлении заказа. Старый путь /profile/card
      // перенаправляем на правила, чтобы не ломать сохранённые ссылки.
      path: "/profile/card",
      redirect: "/profile/card/rules",
    },
    {
      path: "/profile/card/rules",
      name: "card-payment-rules",
      component: () => import("../views/CardRulesView.vue"),
    },
    {
      path: "/profile/orders",
      name: "order-history",
      component: () => import("../views/OrderHistoryView.vue"),
    },
    {
      path: "/profile/orders/:orderId",
      name: "order-detail",
      component: () => import("../views/OrderDetailView.vue"),
      props: true,
    },
    {
      path: "/admin",
      name: "Admin",
      component: () => import("@/views/AdminView.vue"),
      children: [
        {
          path: "crm",
          redirect: { name: "CrmOrders" },
        },
        {
          path: "crm/orders",
          name: "CrmOrders",
          component: () => import("@/views/admin/crm/CrmOrdersChatsWorkspace.vue"),
          meta: { workspaceKey: "crm-orders-chats", initialChatsMode: "collapsed" },
          beforeEnter: requireAdminAuth,
        },
        {
          path: "crm/orders/archive",
          name: "CrmOrdersArchive",
          component: () => import("@/views/admin/crm/CrmOrdersArchive.vue"),
          beforeEnter: requireAdminAuth,
        },
        {
          path: "crm/orders/:id",
          name: "CrmOrderDetail",
          component: () => import("@/views/admin/crm/CrmOrderDetail.vue"),
          props: true,
          beforeEnter: requireAdminAuth,
        },
        {
          // Страница «Клиенты» перенесена в модалку «Клиент» на странице заказов.
          path: "crm/customers/:rest(.*)?",
          redirect: "/admin/crm/orders",
        },
        {
          path: "crm/procurements",
          name: "CrmProcurements",
          component: () => import("@/views/admin/crm/CrmProcurements.vue"),
          beforeEnter: requireAdminAuth,
        },
        {
          path: "crm/procurements-v2",
          name: "CrmProcurementsV2",
          component: () => import("@/views/admin/crm/CrmProcurementsV2.vue"),
          beforeEnter: requireAdminAuth,
        },
        {
          path: "crm/finances",
          name: "CrmFinances",
          component: () => import("@/views/admin/crm/CrmFinances.vue"),
          beforeEnter: requireAdminAuth,
        },
        {
          path: "crm/employees",
          name: "CrmEmployees",
          component: () => import("@/views/admin/crm/CrmEmployees.vue"),
          beforeEnter: requireAdminAuth,
        },
        {
          path: "crm/write-offs",
          name: "CrmWriteOffs",
          component: () => import("@/views/admin/crm/CrmWriteOffs.vue"),
          beforeEnter: requireAdminAuth,
        },
        {
          path: "crm/pos-sales",
          name: "CrmPosSales",
          component: () => import("@/views/admin/crm/CrmPosSales.vue"),
          beforeEnter: requireAdminAuth,
        },
        {
          path: "crm/message-templates",
          name: "CrmMessageTemplates",
          component: () => import("@/views/admin/crm/CrmMessageTemplates.vue"),
          beforeEnter: requireAdminAuth,
        },
        {
          path: "crm/delivery",
          name: "CrmDelivery",
          component: () => import("@/views/admin/crm/CrmDelivery.vue"),
          beforeEnter: requireAdminAuth,
        },
        {
          path: "crm/reviews",
          name: "CrmReviews",
          component: () => import("@/views/admin/crm/CrmReviews.vue"),
          beforeEnter: requireAdminAuth,
        },
        {
          path: "crm/cashback",
          name: "CrmCashback",
          component: () => import("@/views/admin/crm/CrmCashback.vue"),
          beforeEnter: requireAdminAuth,
        },
        {
          path: "crm/messages",
          name: "CrmMessages",
          component: () => import("@/views/admin/crm/CrmOrdersChatsWorkspace.vue"),
          meta: { workspaceKey: "crm-orders-chats", initialChatsMode: "expanded" },
          beforeEnter: requireAdminAuth,
        },
      ],
    },
    {
      path: "/:pathMatch(.*)*",
      name: "notFound",
      redirect: "/",
    },
  ],
});

const visitLogger = typeof window !== "undefined" ? createVisitLogger() : null;

router.beforeEach(async (to, from) => {
  if (to.path.startsWith("/admin")) return;
  if (from !== START_LOCATION && from.path.startsWith("/admin")) {
    window.location.assign(to.fullPath);
    return false;
  } else if (from === START_LOCATION) await waitForStartupAccess();
  const cart = useCartStore();
  if (to.name === "my-order") {
    cart.clearOrderEdit();
    return;
  }
  const activeOrderStore = useActiveOrderStore();
  const active = activeOrderStore.order;

  if (activeOrderStore.status === "ready") {
    if (from === START_LOCATION && active && cart.editingOrderId) cart.clearOrderEdit();
    if (cart.editingOrderId && (!active || active.id !== cart.editingOrderId || !active.can_edit)) {
      cart.clearOrderEdit();
    }
  }

  if (active && cart.editingOrderId !== active.id) return { name: "my-order" };

  if (activeOrderStore.status === "error") {
    // A temporary network error must not send a shopper away from the catalog
    // or wipe an in-progress edit session for a known active order.
    if (to.name === "home" || to.name === "category" || to.name === "product") return;
    if (cart.editingOrderId && active && cart.editingOrderId === active.id) return;
    return { name: "my-order" };
  }
});

router.onError((error, to) => {
  const fallbackPath = typeof window !== "undefined" ? window.location.pathname : "/";
  const targetPath = to?.fullPath || fallbackPath;

  if (isDynamicImportError(error) && reloadRouteOnce(targetPath)) {
    return;
  }

  console.error("[router] Navigation error", error);
});

router.afterEach((to) => {
  clearDynamicImportReloadGuard();
  // Если пользователь покинул каталог (например, свайпом назад на главную или в корзину/профиль),
  // незавершённая сборка лота должна сбрасываться, чтобы повторный вход в «Наш ассортимент»
  // открывал обычный каталог, а не застрявший конструктор лота.
  if (to.name !== "category") {
    try {
      const lotsStore = useLotsStore();
      if (lotsStore.isAssembling) {
        lotsStore.resetAssembly();
      }
    } catch {
      /* Pinia may be mocked in isolated router tests */
    }
  }
});

if (visitLogger) {
  router.afterEach((to) => {
    visitLogger.log(to);
  });

  router.isReady().then(() => {
    clearDynamicImportReloadGuard();
    visitLogger.log(router.currentRoute.value);
  });
}

export default router;

function createVisitLogger() {
  let lastPath = "";
  let lastLoggedAt = 0;

  function shouldLog(path: string) {
    if (!path) return false;
    if (path.startsWith("/admin")) return false;
    const now = Date.now();
    if (path === lastPath && now - lastLoggedAt < 2000) return false;
    return true;
  }

  function resolveAction(path: string) {
    if (path === "/") return "view_home";
    if (path.startsWith("/p/")) return "view_product";
    if (path.startsWith("/category/")) return "view_category";
    return "view_page";
  }

  async function log(route: { fullPath: string }) {
    try {
      const fullPath = route.fullPath;
      if (!shouldLog(fullPath)) return;

      const telegramUser = window.Telegram?.WebApp?.initDataUnsafe?.user;
      if (!telegramUser?.id) return;

      const payload = {
        telegram_id: String(telegramUser.id),
        telegram_username: telegramUser.username ?? null,
        first_name: telegramUser.first_name ?? null,
        last_name: telegramUser.last_name ?? null,
        page_path: fullPath,
        action: resolveAction(fullPath),
      };

      const { withTelegramAuthHeaders } = await import("@/utils/telegramAuth");
      await fetch("/api/visits/log", {
        method: "POST",
        credentials: "include",
        headers: withTelegramAuthHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify(payload),
      });

      lastPath = fullPath;
      lastLoggedAt = Date.now();
    } catch (error) {
      console.warn("[visitLogger] Failed to log visit", error);
    }
  }

  return { log };
}
