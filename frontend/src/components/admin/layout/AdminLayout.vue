<template>
  <div
    class="admin-reference-navigation flex min-h-screen bg-gray-50 md:h-full md:min-h-0 md:overflow-hidden"
    :class="{
      'crm-orders-layout': isOrdersChatsWorkspace,
      'crm-unified-workspace': isOrdersChatsWorkspace,
    }"
  >
    <AdminSidebar
      v-if="!isFocusMode"
      v-model="innerValue"
      :tabs="tabs"
      :title="title"
      :main-active="mainActive"
      :crm-links="crmLinks"
      :reference-design="true"
      @lock="$emit('lock')"
    />

    <div class="flex-1 flex flex-col min-w-0 md:h-full md:min-h-0 md:overflow-hidden">
      <!-- Main content -->
      <main
        class="admin-layout-main flex-1 min-h-0 min-w-0 flex flex-col"
        :class="
          isOrdersChatsWorkspace
            ? 'p-0 overflow-hidden'
            : isOrdersReference
              ? 'p-4 sm:p-6 lg:p-8 pb-24 md:pb-24 md:overflow-y-auto'
              : 'p-4 sm:p-6 lg:p-8 pb-16 md:pb-0 md:overflow-y-auto'
        "
        :style="isOrdersChatsWorkspace ? undefined : 'scrollbar-gutter: stable'"
      >
        <slot />
      </main>
    </div>
  </div>

  <Teleport to="body">
    <!-- Плавающая панель фокуса слева внизу на страницах «Заказы» и «Чаты» -->
    <div
      v-if="isFocusMode"
      class="admin-focus-dock"
      data-focus-dock="true"
      role="navigation"
      aria-label="Быстрая навигация"
    >
      <button
        type="button"
        class="admin-focus-dock__menu"
        data-test="focus-dock-menu"
        aria-label="Открыть меню навигации"
        title="Меню разделов"
        @click="openMenu"
      >
        <Bars3Icon class="w-6 h-6" />
      </button>

      <button
        v-if="isOrdersChatsWorkspace && workspaceStore.mode !== 'expanded'"
        type="button"
        class="admin-focus-dock__switch md:hidden"
        data-test="focus-dock-chats"
        aria-label="Перейти в чаты"
        @click="workspaceStore.expandChats()"
      >
        <ChatBubbleOvalLeftEllipsisIcon class="w-5 h-5 text-slate-800 shrink-0" />
        <span>Чаты</span>
        <span
          v-if="messengerUnreadCount > 0"
          class="admin-focus-dock__badge"
          :class="messengerHasAlert ? 'admin-focus-dock__badge--red admin-focus-dock__badge--pulse' : 'admin-focus-dock__badge--blue'"
        >
          {{ messengerUnreadCount > 99 ? '99+' : messengerUnreadCount }}
        </span>
      </button>

      <button
        v-else-if="isOrdersChatsWorkspace && workspaceStore.mode === 'expanded'"
        type="button"
        class="admin-focus-dock__switch"
        data-test="focus-dock-orders"
        aria-label="Перейти к заказам"
        @click="workspaceStore.collapseToOrders({ suppressHover: true })"
      >
        <ClipboardDocumentCheckIcon class="w-5 h-5 text-slate-800 shrink-0" />
        <span>Заказы</span>
        <span
          v-if="newOrdersCount > 0"
          class="admin-focus-dock__badge admin-focus-dock__badge--red"
        >
          {{ newOrdersCount > 99 ? '99+' : newOrdersCount }}
        </span>
      </button>
    </div>

    <!-- Мобильная кнопка меню для остальных разделов (где нет focus dock) -->
    <button
      v-if="!isFocusMode"
      class="md:hidden fixed bottom-5 right-4 z-[70] flex h-14 w-14 items-center justify-center rounded-full bg-brand-dark text-white shadow-[0_18px_35px_rgba(15,23,42,0.28)] transition active:scale-95"
      @click="openMenu"
      aria-label="Открыть меню"
    >
      <Bars3Icon class="w-7 h-7" />
    </button>

    <!-- Выдвижное меню навигации (на десктопе — шторка слева, на мобильных — снизу) -->
    <div
      v-if="menuOpen"
      class="crm-reference-mobile-menu fixed inset-0 z-[80] flex flex-col justify-end md:flex-row md:justify-start"
      @keydown.esc="closeMenu"
    >
      <div class="absolute inset-0 bg-slate-900/40 backdrop-blur-sm" @click="closeMenu"></div>

      <div class="relative w-full px-3 pb-0 md:px-0 md:w-80 md:h-full">
        <div class="mx-auto flex w-full max-w-lg flex-col rounded-t-3xl border border-gray-100 bg-white shadow-2xl md:mx-0 md:h-full md:max-w-none md:rounded-none md:border-r md:border-y-0 md:border-l-0">
          <div class="flex items-center justify-between px-5 py-4 border-b border-gray-100 shrink-0">
            <span class="text-base font-semibold text-gray-900 inline-flex items-center gap-2">
              <span>Навигация</span>
              <BetaBadge />
            </span>
            <button
              type="button"
              class="inline-flex h-10 w-10 items-center justify-center rounded-full text-gray-500 transition-colors hover:bg-gray-100 hover:text-gray-700"
              @click="closeMenu"
              aria-label="Закрыть меню"
            >
              <XMarkIcon class="w-5 h-5" />
            </button>
          </div>

          <div class="max-h-[70vh] flex-1 overflow-y-auto px-1 pb-4 md:max-h-none">
            <section class="px-3 py-4">
              <p class="px-2 text-[11px] font-semibold uppercase tracking-[0.3em] text-gray-400">Основное</p>
              <div class="mt-3 space-y-2">
                <button
                  v-for="tab in tabs"
                  :key="tab.id"
                  type="button"
                  @click="selectMainTab(tab.id)"
                  :class="[
                    'sidebar-button sidebar-button--compact w-full touch-manipulation text-left text-sm font-semibold transition-all duration-200',
                    mainActive && innerValue === tab.id && !isOnCrmPage
                      ? 'sidebar-button--main-active'
                      : 'sidebar-button--default'
                  ]"
                >
                  <span class="sidebar-button__icon relative">
                    <component :is="tab.icon" class="w-5 h-5" />
                    <span
                      v-if="(tab.id === 'categories' || tab.id === 'catalog-v2') && incompleteGroupsHasAny"
                      class="absolute -top-1.5 -right-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-red-500 text-[11px] font-bold text-white shadow-lg"
                      :title="`Нужно дозаполнить: ${incompleteGroupsCount}`"
                      aria-label="Есть линейки с незаполненными данными"
                    >!</span>
                  </span>
                  <div class="flex flex-col items-start gap-0.5">
                    <span class="truncate text-left leading-tight text-slate-900">{{ tab.name }}</span>
                    <span v-if="tab.description" class="text-xs text-slate-500 leading-tight">{{ tab.description }}</span>
                  </div>
                </button>
              </div>
            </section>

            <section v-if="crmLinks.length" class="px-3 pb-2">
              <p class="px-2 text-[11px] font-semibold uppercase tracking-[0.3em] text-gray-400">CRM</p>
              <div class="mt-3 space-y-2">
                <RouterLink
                  v-for="link in crmLinks"
                  :key="link.id"
                  :to="link.to"
                  custom
                  v-slot="{ navigate, isActive }"
                >
                  <button
                    type="button"
                    class="sidebar-button sidebar-button--compact w-full touch-manipulation text-left text-sm font-semibold transition-all duration-200"
                    :class="isActive
                      ? 'sidebar-button--crm-active'
                      : 'sidebar-button--default'"
                    @click="navigateToCrm(navigate)"
                  >
                    <span class="sidebar-button__icon relative">
                      <component :is="link.icon" class="w-5 h-5" />
                      <!-- Badge for new orders -->
                      <span
                        v-if="link.id === 'crm-orders' && newOrdersCount > 0"
                        class="absolute -top-1.5 -right-1.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-red-500 px-1 text-[10px] font-bold text-white shadow-lg"
                      >
                        {{ newOrdersCount > 99 ? '99+' : newOrdersCount }}
                      </span>
                      <!-- Badge for unread Telegram messages -->
                      <span
                        v-if="link.id === 'crm-messages' && messengerUnreadCount > 0"
                        class="absolute -top-1.5 -right-1.5 flex h-5 min-w-5 items-center justify-center rounded-full px-1 text-[10px] font-bold text-white shadow-lg"
                        :class="messengerHasAlert ? 'bg-red-500 animate-pulse' : 'bg-blue-600'"
                      >
                        {{ messengerUnreadCount > 99 ? '99+' : messengerUnreadCount }}
                      </span>
                      <!-- Badge for pending reviews -->
                      <span
                        v-if="link.id === 'crm-reviews' && pendingReviewCount > 0"
                        class="absolute -top-1.5 -right-1.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-red-500 px-1 text-[10px] font-bold text-white shadow-lg"
                      >
                        {{ pendingReviewCount > 99 ? '99+' : pendingReviewCount }}
                      </span>
                      <!-- Indicator for low-stock product lines (Закупки) -->
                      <span
                        v-if="link.id === 'crm-procurements' && lowStockHasAny"
                        class="absolute -top-1.5 -right-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-red-500 text-[11px] font-bold text-white shadow-lg"
                        :title="`Заканчивающихся линеек: ${lowStockCount}`"
                        aria-label="Есть заканчивающиеся линейки"
                      >!</span>
                    </span>
                    <div class="flex flex-col items-start gap-0.5">
                      <span class="text-left leading-tight text-slate-900">{{ link.name }}</span>
                      <span class="text-xs text-slate-500 leading-tight">{{ link.description }}</span>
                    </div>
                  </button>
                </RouterLink>
              </div>
            </section>
          </div>

          <div class="border-t border-gray-100 px-5 py-4 shrink-0">
            <button
              type="button"
              @click="() => { $emit('lock'); closeMenu() }"
              class="sidebar-button sidebar-button--default sidebar-button--compact w-full flex items-center justify-start gap-4 text-left text-sm font-semibold transition-all duration-200"
              title="Заблокировать панель"
            >
              <span class="sidebar-button__icon">
                <LockClosedIcon class="w-5 h-5" />
              </span>
              <span class="text-slate-900">Блокировка</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  </Teleport>

  <MessengerDrawer v-if="!isOrdersChatsWorkspace" />
  <MessengerIncomingToasts />
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import {
  Bars3Icon,
  XMarkIcon,
  LockClosedIcon,
  ChatBubbleOvalLeftEllipsisIcon,
  ClipboardDocumentCheckIcon,
} from '@heroicons/vue/24/outline'
import { storeToRefs } from 'pinia'
import AdminSidebar from './AdminSidebar.vue'
import MessengerDrawer from '@/components/admin/messenger/MessengerDrawer.vue'
import MessengerIncomingToasts from '@/components/admin/messenger/MessengerIncomingToasts.vue'
import BetaBadge from '@/components/BetaBadge.vue'
import '@/styles/crm-orders-reference.css'
import { useCrmStore } from '@/stores/crm'
import { useAdminStore } from '@/stores/admin'
import { useMessengerStore } from '@/stores/messenger'
import { useOrdersChatsWorkspaceStore } from '@/stores/ordersChatsWorkspace'

interface Tab { id: string; name: string; icon: any; description?: string }
interface SidebarLink { id: string; name: string; description: string; icon: any; to: string }

const props = withDefaults(defineProps<{
  modelValue: string
  tabs: Tab[]
  title?: string
  subtitle?: string
  mainActive?: boolean
  crmLinks?: SidebarLink[]
}>(), { title: 'НАВАЛИВАЙ Admin', subtitle: 'Админ-панель', mainActive: true, crmLinks: () => [] })

const emit = defineEmits<{ (e: 'update:modelValue', v: string): void; (e: 'lock'): void }>()

const crmStore = useCrmStore()
const adminStore = useAdminStore()
const messengerStore = useMessengerStore()
const workspaceStore = useOrdersChatsWorkspaceStore()
const { newOrdersCount, pendingReviewCount, lowStockHasAny, lowStockCount } = storeToRefs(crmStore)
const { incompleteGroupsHasAny, incompleteGroupsCount } = storeToRefs(adminStore)
const { totalUnreadCount: messengerUnreadCount, alertChatCount: messengerAlertCount } = storeToRefs(messengerStore)
const messengerHasAlert = computed(() => messengerAlertCount.value > 0)

onMounted(() => {
  // На не-чат страницах админки делаем только лёгкую инициализацию (счётчик + SSE без диалогов и Telegram RPC)
  void messengerStore.init({ lightweight: !isOrdersChatsWorkspace.value }).catch(() => {})
})

const innerValue = ref(props.modelValue)
watch(() => props.modelValue, v => innerValue.value = v)
watch(innerValue, v => emit('update:modelValue', v))

const mainActive = computed(() => props.mainActive)
const crmLinks = computed(() => props.crmLinks || [])

const menuOpen = ref(false)
const route = useRoute()
const router = useRouter()
const isOnCrmPage = computed(() => route.path.includes('/crm'))
const isOrdersReference = computed(() => route.path.replace(/\/$/, '') === '/admin/crm/orders')
const isMessengerPage = computed(() => route.path.replace(/\/$/, '') === '/admin/crm/messages')
const isOrdersChatsWorkspace = computed(() => isOrdersReference.value || isMessengerPage.value)
const isFocusMode = computed(() => isOrdersChatsWorkspace.value)
const previousBodyOverflow = ref<string | null>(null)

const restoreBodyOverflow = () => {
  if (typeof document === 'undefined') return
  if (previousBodyOverflow.value !== null) {
    document.body.style.overflow = previousBodyOverflow.value
    previousBodyOverflow.value = null
  } else {
    document.body.style.overflow = ''
  }
}

const openMenu = () => {
  menuOpen.value = true
}

const closeMenu = () => {
  menuOpen.value = false
}

const selectMainTab = (tabId: string) => {
  if (isOnCrmPage.value) {
    const query = tabId === 'dashboard' ? {} : { tab: tabId }
    router.push({ path: '/admin', query }).then(() => {
      innerValue.value = tabId
    }).catch(() => {})
  } else {
    innerValue.value = tabId
  }
  closeMenu()
}

const navigateToCrm = (navigate: (e?: MouseEvent) => unknown) => {
  void navigate()
  closeMenu()
}

function handleKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape' && menuOpen.value) {
    closeMenu()
  }
}

watch(menuOpen, (open) => {
  if (typeof document === 'undefined') return
  if (open) {
    previousBodyOverflow.value = document.body.style.overflow || null
    document.body.style.overflow = 'hidden'
    window.addEventListener('keydown', handleKeydown)
  } else {
    restoreBodyOverflow()
    window.removeEventListener('keydown', handleKeydown)
  }
})

watch(() => route.fullPath, () => {
  closeMenu()
})

onBeforeUnmount(() => {
  restoreBodyOverflow()
  if (typeof window !== 'undefined') {
    window.removeEventListener('keydown', handleKeydown)
  }
})
</script>

<style scoped>
.admin-focus-dock {
  position: fixed;
  left: 20px;
  bottom: max(20px, env(safe-area-inset-bottom, 20px));
  z-index: 70;
  display: inline-flex;
  align-items: center;
  gap: 12px;
}

.admin-focus-dock__menu {
  width: 50px;
  height: 50px;
  border: 0;
  border-radius: 999px;
  background: linear-gradient(135deg, #257dff 0%, #1463f3 100%);
  color: #ffffff;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  box-shadow: 0 10px 26px rgba(20, 99, 243, 0.34);
  transition: transform 0.16s ease, box-shadow 0.16s ease;
  touch-action: manipulation;
}

.admin-focus-dock__menu:hover {
  transform: translateY(-1px);
  box-shadow: 0 14px 30px rgba(20, 99, 243, 0.42);
}

.admin-focus-dock__menu:active {
  transform: scale(0.95);
}

.admin-focus-dock__switch {
  position: relative;
  height: 50px;
  padding: 0 20px 0 16px;
  border-radius: 999px;
  background: #ffffff;
  border: 1px solid rgba(15, 23, 42, 0.06);
  color: #111827;
  font-size: 14.5px;
  font-weight: 700;
  text-decoration: none;
  display: inline-flex;
  align-items: center;
  gap: 9px;
  box-shadow: 0 10px 28px rgba(15, 23, 42, 0.11);
  transition: transform 0.16s ease, box-shadow 0.16s ease, background-color 0.16s ease;
  touch-action: manipulation;
}

.admin-focus-dock__switch:hover {
  transform: translateY(-1px);
  background: #f8fafc;
  box-shadow: 0 14px 32px rgba(15, 23, 42, 0.15);
}

.admin-focus-dock__switch:active {
  transform: scale(0.96);
}

.admin-focus-dock__badge {
  position: absolute;
  top: -5px;
  right: -4px;
  min-width: 22px;
  height: 22px;
  padding: 0 6px;
  border-radius: 999px;
  color: #ffffff;
  font-size: 11px;
  font-weight: 800;
  line-height: 1;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border: 2px solid #ffffff;
  font-variant-numeric: tabular-nums;
}

.admin-focus-dock__badge--blue {
  background: #1463f3;
  box-shadow: 0 4px 10px rgba(20, 99, 243, 0.35);
}

.admin-focus-dock__badge--red {
  background: #ef4444;
  box-shadow: 0 4px 10px rgba(239, 68, 68, 0.35);
}

.admin-focus-dock__badge--pulse {
  animation: admin-dock-badge-pulse 1.25s ease-in-out infinite;
}

@keyframes admin-dock-badge-pulse {
  0%, 100% {
    transform: scale(1);
    box-shadow: 0 0 0 0 rgba(239, 68, 68, 0.65);
  }
  50% {
    transform: scale(1.1);
    box-shadow: 0 0 0 6px rgba(239, 68, 68, 0);
  }
}

@media (prefers-reduced-motion: reduce) {
  .admin-focus-dock__badge--pulse {
    animation: none;
  }
}

@media (max-width: 640px) {
  .admin-focus-dock {
    left: 14px;
    bottom: max(14px, env(safe-area-inset-bottom, 14px));
    gap: 10px;
  }

  .admin-focus-dock__menu {
    width: 46px;
    height: 46px;
  }

  .admin-focus-dock__switch {
    height: 46px;
    padding: 0 16px 0 14px;
    font-size: 13.5px;
  }
}
</style>
