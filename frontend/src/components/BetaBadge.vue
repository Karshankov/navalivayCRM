<script setup lang="ts">
import { useSystemEnv } from '@/composables/useSystemEnv';

withDefaults(
  defineProps<{
    variant?: 'inline' | 'floating';
  }>(),
  {
    variant: 'inline',
  },
);

const { isBetaEnv } = useSystemEnv();
</script>

<template>
  <span
    v-if="isBetaEnv"
    class="beta-env-badge"
    :class="variant === 'floating' ? 'beta-env-badge--floating' : 'beta-env-badge--inline'"
    aria-label="Тестовое окружение BETA"
  >
    BETA
  </span>
</template>

<style scoped>
.beta-env-badge {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 2px 7px;
  border-radius: 999px;
  background: linear-gradient(135deg, #f59e0b 0%, #d97706 100%);
  color: #ffffff;
  font-size: 10px;
  font-weight: 800;
  letter-spacing: 0.08em;
  line-height: 1.25;
  text-transform: uppercase;
  box-shadow: 0 2px 6px rgba(217, 119, 6, 0.28);
  user-select: none;
}

.beta-env-badge--inline {
  margin-left: 6px;
  vertical-align: middle;
}

.beta-env-badge--floating {
  position: fixed;
  top: calc(max(var(--tg-content-safe-top, 0px), env(safe-area-inset-top, 0px)) + 8px);
  right: 10px;
  z-index: 9500;
  pointer-events: none;
  opacity: 0.92;
}
</style>
