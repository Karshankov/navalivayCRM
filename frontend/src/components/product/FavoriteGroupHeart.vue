<template>
  <button
    v-if="visible"
    type="button"
    class="favorite-button"
    :disabled="!preview && (isPending || favoritesStore.isLoading || favoritesStore.isAuthError)"
    :aria-busy="isPending"
    :aria-pressed="isOn ? 'true' : 'false'"
    @click.stop.prevent="onToggle"
  >
    <svg class="favorite-button__heart" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path
        d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78L12 21.23l8.84-8.84a5.5 5.5 0 0 0 0-7.78Z"
      />
    </svg>
    <span>{{ isOn ? 'В избранном' : 'В избранное' }}</span>
  </button>
</template>

<script setup lang="ts">
import { computed, onMounted } from 'vue'
import { useFavoritesStore } from '@/stores/favorites'
import { useLotsStore } from '@/stores/lots'
import { FavoritesAuthError } from '@/utils/favoritesApi'
import { hasTelegramMiniAppUserContext } from '@/utils/telegramMiniAppContext'

const props = defineProps<{
  groupId: string
  preview?: boolean
}>()

const favoritesStore = useFavoritesStore()
const lotsStore = useLotsStore()

const visible = computed(() => !lotsStore.isAssembling && (props.preview || (Boolean(props.groupId) && hasTelegramMiniAppUserContext())))

const isOn = computed(() => favoritesStore.isGroupFavorite(props.groupId))

const isPending = computed(() => favoritesStore.isGroupTogglePending(props.groupId))

onMounted(() => {
  if (!props.preview && visible.value && !favoritesStore.isLoaded && !favoritesStore.isLoading) {
    void favoritesStore.fetchFavorites()
  }
})

async function onToggle() {
  if (props.preview || isPending.value || favoritesStore.isLoading || favoritesStore.isAuthError) return
  try {
    if (!favoritesStore.isLoaded && !(await favoritesStore.fetchFavorites())) {
      if (favoritesStore.isAuthError) return
      throw new Error('Не удалось загрузить избранное')
    }
    const nextOn = await favoritesStore.toggleFavoriteGroup(props.groupId)
    window.Telegram?.WebApp?.HapticFeedback?.notificationOccurred?.(
      nextOn ? 'success' : 'warning',
    )
  } catch (error) {
    if (error instanceof FavoritesAuthError) return
    window.Telegram?.WebApp?.HapticFeedback?.notificationOccurred?.('error')
    if (window.Telegram?.WebApp?.showAlert) {
      window.Telegram.WebApp.showAlert(
        'Не удалось сохранить избранное. Попробуйте ещё раз',
      )
    }
  }
}
</script>

<style scoped>
.favorite-button {
  position: relative;
  isolation: isolate;
  display: flex;
  box-sizing: border-box;
  width: auto;
  min-height: 24px;
  align-items: center;
  justify-content: flex-start;
  gap: 3px;
  padding: 0 4px;
  white-space: nowrap;
  border: 0;
  border-radius: 7px;
  background: transparent;
  color: #535b68;
  font: 600 11px/1.25 var(--customer-font-heading, "Montserrat", sans-serif);
  text-align: left;
  cursor: pointer;
  appearance: none;
  -webkit-tap-highlight-color: transparent;
  touch-action: manipulation;
  transition: color 145ms ease;
}

.favorite-button::before {
  content: "";
  position: absolute;
  inset: 0;
  z-index: -1;
  border-radius: inherit;
  background: var(--customer-red-gradient, linear-gradient(106.76deg, #f50302 -2.64%, #a90f0e 85.78%));
  opacity: 0;
  transform: scaleX(.82);
  transform-origin: right center;
  pointer-events: none;
  transition: opacity 150ms ease, transform 190ms cubic-bezier(.2, .8, .2, 1);
}

.favorite-button::after {
  content: "";
  position: absolute;
  inset: -5px 0 -15px;
}

.favorite-button[aria-pressed='true'] {
  color: #fff;
}

.favorite-button[aria-pressed='true']::before {
  opacity: 1;
  transform: scaleX(1);
}

.favorite-button__heart {
  display: block;
  width: 12px;
  height: 12px;
  flex: 0 0 12px;
  fill: none;
  stroke: currentColor;
  stroke-width: 2.5;
  stroke-linecap: round;
  stroke-linejoin: round;
  transition: transform 150ms ease-out;
}

.favorite-button[aria-pressed='true'] .favorite-button__heart {
  fill: currentColor;
}

.favorite-button:not(:disabled):active .favorite-button__heart {
  transform: scale(.88);
}

.favorite-button:focus-visible {
  outline: 2px solid #b92520;
  outline-offset: -2px;
}

.favorite-button:disabled {
  cursor: default;
}

.favorite-button:disabled:not([aria-busy='true']) {
  opacity: 0.65;
}

@media (prefers-reduced-motion: reduce) {
  .favorite-button,
  .favorite-button::before,
  .favorite-button__heart {
    transition: none;
  }

  .favorite-button:not(:disabled):active .favorite-button__heart {
    transform: none;
  }
}
</style>
