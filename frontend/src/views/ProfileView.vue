<template>
  <div class="profile-page profile-safe-area">
    <div class="profile-container">
      <ProfileOverview
        :name="!userStore.profile?.id && userStore.isLoading ? 'Загрузка...' : userStore.displayName"
        :photo-url="userStore.photoUrl"
        :total-orders="userStore.error && !userStore.profile?.id ? undefined : userStore.profile?.totalOrders"
        :referral-count="userStore.error && !userStore.profile?.id ? undefined : userStore.profile?.referral?.count"
        :cashback="userStore.profile?.cashback ?? null"
        @dialog-change="profileDialogOpen = $event"
      />

      <article
        v-if="wholesaleStore.isWholesale"
        class="wholesale-profile-card"
        :class="{ 'wholesale-profile-card--under-sheet': profileDialogOpen }"
        :inert="profileDialogOpen"
      >
        <div class="wholesale-profile-card__icon" aria-hidden="true">
          <svg width="36" height="36" viewBox="0 0 36 36" fill="none">
            <rect x="6" y="11" width="24" height="18" rx="3" stroke="#1F2933" stroke-width="1.8" />
            <path d="M11 11V8C11 6.34315 12.3431 5 14 5H22C23.6569 5 25 6.34315 25 8V11"
              stroke="#1F2933" stroke-width="1.8" stroke-linecap="round" />
            <path d="M6 18H30" stroke="#1F2933" stroke-width="1.8" />
          </svg>
        </div>
        <h2 class="wholesale-profile-card__title">Для оптовых клиентов</h2>
        <p class="wholesale-profile-card__text">
          Тут пока ничего нет, но мы добавим сюда полезный функционал.
        </p>
      </article>
    </div>
    <CashbackSpotlight :cancelled="profileDialogOpen" :ready="profileReady" />
  </div>
</template>

<script setup lang="ts">
import { onActivated, onMounted, ref } from "vue";
import CashbackSpotlight from "@/components/profile/CashbackSpotlight.vue";
import ProfileOverview from "@/components/profile/ProfileOverview.vue";
import { useUserStore } from "@/stores/user";
import { useWholesaleStore } from "@/stores/wholesale";

const userStore = useUserStore();
const wholesaleStore = useWholesaleStore();
const profileDialogOpen = ref(false);
const profileReady = ref(Boolean(userStore.profile));
let firstActivation = true;

onMounted(() => {
  if (userStore.profile && Date.now() - (userStore.lastFetchedAt || 0) < 30_000) {
    profileReady.value = true;
    return;
  }
  void userStore.fetchProfile().finally(() => { profileReady.value = true; });
});

onActivated(() => {
  if (firstActivation) {
    firstActivation = false;
    return;
  }
  if (userStore.profile && Date.now() - (userStore.lastFetchedAt || 0) < 30_000) {
    profileReady.value = true;
    return;
  }
  void userStore.fetchProfile().finally(() => { profileReady.value = true; });
});
</script>

<style scoped>
:global(body:has(.profile-page) .vape-smoke-container) {
  display: none;
}

.profile-page {
  min-height: calc(100dvh - var(--app-safe-top, 0px));
  background: #f4f5fa;
}

.profile-container {
  width: min(430px, 100%);
  margin: 0 auto;
  padding: 8px 15px calc(16px + var(--profile-safe-bottom));
  padding-left: calc(15px + var(--profile-safe-left));
  padding-right: calc(15px + var(--profile-safe-right));
  display: flex;
  flex-direction: column;
  gap: 20px;
  box-sizing: border-box;
}

.wholesale-profile-card {
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
  gap: 10px;
  padding: 28px 24px;
  border-radius: var(--customer-radius-card, 24px);
  background: var(--customer-surface, #ffffff);
  box-shadow: 0 4px 16px rgba(15, 23, 42, 0.06);
  transition: opacity .32s;
}

.wholesale-profile-card--under-sheet {
  opacity: 0;
}

.wholesale-profile-card__icon {
  width: 64px;
  height: 64px;
  border-radius: 18px;
  background: rgba(15, 23, 42, 0.06);
  display: flex;
  align-items: center;
  justify-content: center;
}

.wholesale-profile-card__title {
  font-family: 'Montserrat', sans-serif;
  font-weight: 700;
  font-size: 18px;
  color: var(--customer-ink, #191919);
  margin: 0;
}

.wholesale-profile-card__text {
  font-family: 'SF Pro Display', system-ui, sans-serif;
  font-size: 14px;
  color: var(--customer-muted, #5c6470);
  margin: 0;
  max-width: 280px;
  line-height: 1.4;
}

.wholesale-profile-card__hint {
  font-family: 'SF Pro Display', system-ui, sans-serif;
  font-size: 13px;
  color: #8a93a0;
  margin: 0;
  max-width: 280px;
  line-height: 1.4;
}

@media (prefers-reduced-motion: reduce) {
  .wholesale-profile-card {
    transition: none;
  }
}
</style>
