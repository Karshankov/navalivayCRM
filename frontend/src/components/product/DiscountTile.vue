<script setup lang="ts">
import { computed } from "vue";

const props = defineProps<{ count: number; active: boolean }>();
const emit = defineEmits<{ toggle: [] }>();
const pluralRules = new Intl.PluralRules("ru");
const productWords = { one: "товар", few: "товара" } as const;
const countLabel = computed(() => `${props.count} ${formatProductWord(props.count)}`);
const activeLabel = "Просмотр товаров со скидками";

function formatProductWord(count: number) {
  const form = pluralRules.select(count);
  return form === "one" || form === "few" ? productWords[form] : "товаров";
}
</script>

<template>
  <button
    type="button"
    class="discount-tile"
    :aria-pressed="active"
    :aria-label="active ? activeLabel : `Скидки, ${countLabel}`"
    @click="emit('toggle')"
  >
    <Transition name="discount-label" mode="out-in">
      <span v-if="!active" key="count" class="discount-label-row">
        <span class="discount-name">Скидки</span>
        <span class="discount-count">{{ countLabel }}</span>
      </span>
      <span v-else key="active" class="discount-active-label">{{ activeLabel }}</span>
    </Transition>
    <img class="discount-icon" src="/filters/discount-percent.png" alt="" width="76" height="71">
  </button>
</template>

<style scoped>
.discount-tile {
  box-sizing: border-box;
  position: relative;
  isolation: isolate;
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  max-width: 430px;
  height: 46px;
  margin: 0 auto;
  padding: 0 10px;
  overflow: hidden;
  border: 1px solid transparent;
  border-radius: 15px;
  background: #fff;
  color: #353638;
  font-family: var(--customer-font-heading, "Montserrat", sans-serif);
  text-align: left;
  cursor: pointer;
  touch-action: manipulation;
  -webkit-tap-highlight-color: transparent;
  transition: box-shadow .22s ease, color .2s ease, transform .18s ease;
}
.discount-tile::before {
  content: '';
  position: absolute;
  inset: 0;
  z-index: -1;
  background: radial-gradient(ellipse at 50% 104%, #e5e8ee85, transparent 63%);
  transition: opacity .24s ease;
}
.discount-tile[aria-pressed="true"] {
  color: #fff;
  background: linear-gradient(115deg, #ff2010 0%, #e4170c 43%, #a91e17 100%);
  box-shadow: 0 7px 19px -6px #df21144f, 0 3px 8px -4px #b819122e;
}
.discount-tile[aria-pressed="true"]::before {
  background: radial-gradient(ellipse at 4% -12%, #ffffff38, transparent 58%),
    radial-gradient(ellipse at 78% 130%, #ff806929, transparent 68%);
}
.discount-tile::after {
  content: '';
  position: absolute;
  inset: 0;
  border-radius: inherit;
  box-shadow: inset 0 1px 2px #ffffffd9;
  pointer-events: none;
}
.discount-tile[aria-pressed="true"]::after {
  box-shadow: inset 0 1px 0 #ffffff29, inset 0 -1px 1px #7d090c18;
}
.discount-tile:active {
  transform: scale(.98);
}
.discount-tile:focus-visible {
  outline: 3px solid #3986db;
  outline-offset: 3px;
}
.discount-name {
  font-size: 13px;
  font-weight: 600;
  line-height: 1.25;
  letter-spacing: 0.008em;
  white-space: nowrap;
}
.discount-label-row {
  display: inline-flex;
  align-items: center;
  gap: 10px;
}
.discount-active-label {
  max-width: calc(100% - 58px);
  font-size: 13px;
  font-weight: 600;
  line-height: 1.25;
}
.discount-label-enter-active,
.discount-label-leave-active {
  transition: opacity .16s ease, transform .16s ease;
}
.discount-label-enter-from {
  opacity: 0;
  transform: translateY(5px);
}
.discount-label-leave-to {
  opacity: 0;
  transform: translateY(-5px);
}
.discount-count {
  display: inline-flex;
  align-items: center;
  min-height: 24px;
  padding: 0 9px;
  border-radius: 7px;
  background: var(--customer-red-gradient, linear-gradient(106.76deg, #f50302 -2.64%, #a90f0e 85.78%));
  color: #fff;
  font-size: 11px;
  font-weight: 600;
  line-height: 1.25;
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
}
.discount-icon {
  position: absolute;
  right: -10px;
  top: -11px;
  width: 67px;
  height: 67px;
  object-fit: contain;
  pointer-events: none;
  mask-image: linear-gradient(to right, transparent, #000 35%);
  -webkit-mask-image: linear-gradient(to right, transparent, #000 35%);
  filter: drop-shadow(0 -1px 0 #ffffffb3) drop-shadow(0 3px 3px #25334718);
  transition: filter .24s ease;
}
.discount-tile[aria-pressed="true"] .discount-icon {
  filter: drop-shadow(0 -1px 0 #ffffffb3) drop-shadow(0 0 6px #ffffff23);
}

@media (max-width: 350px) {
  .discount-name {
    font-size: 12px;
  }

  .discount-count {
    font-size: 10px;
  }

  .discount-icon {
    width: 61px;
    right: 3px;
  }
}

@media (prefers-reduced-motion: reduce) {
  .discount-tile,
  .discount-tile::before,
  .discount-count,
  .discount-icon,
  .discount-label-enter-active,
  .discount-label-leave-active {
    transition: none;
  }
}
</style>
