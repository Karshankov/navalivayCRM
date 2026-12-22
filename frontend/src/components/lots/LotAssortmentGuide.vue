<template>
  <Teleport to="body">
    <div v-if="visible" class="lot-guide-backdrop" @click="dismiss">
      <aside class="lot-guide-bubble" role="status" @click.stop>
        <strong>Лот уже в твоей корзине</strong>
        <p>Если нужно что-то ещё, можешь добрать в нашем ассортименте или перейти к оформлению.</p>
        <div class="lot-guide-actions">
          <button type="button" class="lot-guide-btn lot-guide-btn--primary" @click="openAssortment">
            В ассортимент
          </button>
          <button type="button" class="lot-guide-btn lot-guide-btn--ghost" @click="dismiss">
            Понятно
          </button>
        </div>
      </aside>
    </div>
  </Teleport>
</template>

<script setup lang="ts">
defineProps<{
  visible: boolean
}>()

const emit = defineEmits<{
  (e: 'dismiss'): void
  (e: 'open-assortment'): void
}>()

function dismiss() {
  emit('dismiss')
}

function openAssortment() {
  emit('dismiss')
  emit('open-assortment')
}
</script>

<style scoped>
.lot-guide-backdrop {
  position: fixed;
  inset: 0;
  z-index: 1100;
  background: rgba(22, 25, 35, 0.56);
  display: flex;
  align-items: flex-end;
  justify-content: center;
  padding: 20px 16px calc(28px + env(safe-area-inset-bottom, 0px));
  animation: lot-guide-fade 0.25s ease both;
}

.lot-guide-bubble {
  width: min(100%, 396px);
  background: #ffffff;
  border-radius: 20px;
  padding: 16px 18px;
  box-shadow: 0 12px 32px rgba(20, 23, 32, 0.22);
  font-family: 'Montserrat', -apple-system, BlinkMacSystemFont, sans-serif;
  animation: lot-guide-up 0.3s cubic-bezier(0.22, 0.84, 0.24, 1) both;
}

.lot-guide-bubble strong {
  display: block;
  color: #24262d;
  font-size: 15px;
  line-height: 1.3;
  font-weight: 800;
}

.lot-guide-bubble p {
  margin: 6px 0 14px;
  color: #686e7a;
  font-size: 12.5px;
  line-height: 1.45;
  font-weight: 500;
}

.lot-guide-actions {
  display: flex;
  align-items: center;
  gap: 8px;
}

.lot-guide-btn {
  border: 0;
  min-height: 36px;
  padding: 0 14px;
  border-radius: 11px;
  font-family: inherit;
  font-size: 12px;
  font-weight: 700;
  cursor: pointer;
}

.lot-guide-btn--primary {
  background: linear-gradient(135deg, #fb3848, #ed1729 60%, #d81022);
  color: #ffffff;
}

.lot-guide-btn--ghost {
  background: #f1f3f7;
  color: #4b505c;
}

@keyframes lot-guide-fade {
  from { opacity: 0; }
  to { opacity: 1; }
}

@keyframes lot-guide-up {
  from { opacity: 0; transform: translateY(12px); }
  to { opacity: 1; transform: none; }
}
</style>
