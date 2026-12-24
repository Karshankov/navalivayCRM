<template>
  <div class="single-product-card">
    <div class="single-product-main">
      <!-- Изображение товара -->
      <div class="single-product-image-wrapper">
        <div v-if="productImage" class="single-product-image">
          <img :src="productImage" :alt="product.title" />
        </div>
        <div
          v-else
          class="single-product-image single-product-image-placeholder"
        >
          <svg
            width="32"
            height="32"
            viewBox="0 0 24 24"
            fill="none"
            stroke="#E6E9ED"
            stroke-width="1.5"
          >
            <rect x="3" y="3" width="18" height="18" rx="2" />
            <circle cx="8.5" cy="8.5" r="1.5" />
            <path d="M21 15l-5-5L5 21" />
          </svg>
        </div>
      </div>

      <!-- Информация о товаре -->
      <div class="single-product-info">
        <h3 class="single-product-title">
          {{ product.title || "Без названия" }}
        </h3>
        <p v-if="product.description" class="single-product-description">
          {{ product.description }}
        </p>
        <p v-if="showPrice" class="single-product-image-price">
          <span class="single-product-image-price-amount">{{ formattedPrice }}</span>
          <span class="single-product-image-price-currency">BYN</span>
        </p>
      </div>
    </div>

    <!-- Кнопки действий -->
    <div class="single-product-actions">
      <template v-if="quantity > 0">
        <button
          type="button"
          class="single-qty-btn single-qty-btn-minus"
          :class="{ 'is-first': quantity === 1 }"
          @click.stop="$emit('decrement')"
          aria-label="Убавить количество"
        >
          <MinusIcon class="single-qty-icon" />
        </button>
        <span class="single-qty-field">{{ quantity }}</span>
        <button
          type="button"
          class="single-qty-btn single-qty-btn-plus"
          :class="{ 'is-disabled': isAtStockLimit }"
          @click.stop="handleIncrement"
          aria-label="Добавить еще"
        >
          <PlusIcon class="single-qty-icon" />
        </button>
      </template>
      <button
        v-else
        type="button"
        class="single-qty-btn single-qty-btn-add"
        :class="{ 'is-disabled': !canAdd }"
        @click.stop="handleAdd"
        aria-label="Добавить в корзину"
      >
        <PlusIcon class="single-qty-icon" />
      </button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from "vue";
import { PlusIcon, MinusIcon } from "@heroicons/vue/24/outline";
import { hasPositivePrice } from "@/components/product/groupPrice";
import type { Product } from "@/stores/catalog";
import { useLotsStore } from "@/stores/lots";

const lotsStore = useLotsStore();

interface Props {
  product: Product;
  quantity?: number;
  reservedStock?: number;
}

const props = withDefaults(defineProps<Props>(), {
  quantity: 0,
  reservedStock: 0,
});

const emit = defineEmits<{
  (e: "add", event: MouseEvent): void;
  (e: "increment", event: MouseEvent): void;
  (e: "decrement"): void;
}>();

/** Родитель владеет добавлением и валидацией стока; карточка лишь
 *  пробрасывает событие вместе с источником для старта полёта. */
function handleAdd(event: MouseEvent) {
  emit("add", event);
}

function handleIncrement(event: MouseEvent) {
  emit("increment", event);
}

const productImage = computed(() => {
  // Для товаров с вариантами берём изображение первого варианта
  if (
    props.product.hasVariants &&
    props.product.variants?.length &&
    props.product.variants[0].images?.length
  ) {
    return props.product.variants[0].images[0];
  }

  if (props.product.images?.[0]) return props.product.images[0];
  if (props.product.links?.length) {
    for (const link of props.product.links) {
      const url = link.url?.toLowerCase() || "";
      if (url.match(/\.(jpg|jpeg|png|gif|webp|svg)(\?.*)?$/i)) {
        return link.url;
      }
    }
    return props.product.links[0]?.url || null;
  }
  return null;
});

const displayPriceRub = computed(() => {
  if (lotsStore.isCurrentStepGift) return 0;
  const price = Number(props.product.priceRub ?? 0);
  const oldPrice = Number(props.product.oldPriceRub ?? 0);
  if (lotsStore.isAssembling && oldPrice > price) {
    return oldPrice;
  }
  return price;
});

const showPrice = computed(() => lotsStore.isCurrentStepGift || hasPositivePrice(displayPriceRub.value));

const formattedPrice = computed(() => {
  return displayPriceRub.value.toLocaleString("ru-RU");
});

const canAdd = computed(() => {
  if (props.product.isAvailable === false && props.reservedStock <= 0) return false;
  if (typeof props.product.stock === "number") {
    const stock = Math.max(props.product.stock, 0) + props.reservedStock;
    if (stock === 0) return false;
    return props.quantity < stock;
  }
  return true;
});

const isAtStockLimit = computed(() => {
  if (props.product.isAvailable === false && props.reservedStock <= 0) return true;
  if (typeof props.product.stock === "number") {
    const stock = Math.max(props.product.stock, 0) + props.reservedStock;
    if (stock === 0) return true;
    return props.quantity >= stock;
  }
  return false;
});
</script>

<style scoped>
/* Карточка одиночного / cross-sell товара — 1 в 1 с LiquidLineCard из ассортимента */
.single-product-card {
  background: #ffffff;
  border-radius: 20px;
  padding: 14px 16px 14px 12px;
  min-height: 87px;
  margin-bottom: 8px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  box-sizing: border-box;
}

.single-product-card:last-of-type {
  margin-bottom: 0;
}

.single-product-main {
  display: flex;
  align-items: center;
  gap: 8px;
  flex: 1;
  min-width: 0;
}

/* Изображение товара: чуть компактнее и сдвинуто влево, как обложка в ассортименте */
.single-product-image-wrapper {
  flex-shrink: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  margin-left: -4px;
}

.single-product-image {
  width: 92px;
  height: 102px;
  background: transparent;
  border: none;
  border-radius: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: visible;
  box-sizing: border-box;
  padding: 0;
}

.single-product-image img {
  width: 100%;
  height: 100%;
  object-fit: contain;
}

.single-product-image-placeholder {
  background: #fafafa;
  border-radius: 12px;
}

/* Цена снизу под описанием — 1 в 1 шрифт, вес и цвета из LiquidLineCard */
.single-product-image-price {
  margin: 4px 0 0;
  display: inline-flex;
  align-items: baseline;
  justify-content: flex-start;
  gap: 3px;
  font-family: "Montserrat", sans-serif;
  font-style: normal;
  white-space: nowrap;
}

.single-product-image-price-amount {
  font-size: 16.2px;
  font-weight: 700;
  line-height: 1.1;
  color: var(--customer-red-start, #f50302);
}

.single-product-image-price-currency {
  font-size: 10.8px;
  font-weight: 700;
  line-height: 1.1;
  color: #3a3a3a;
  opacity: 0.8;
}

/* Информация о товаре */
.single-product-info {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  justify-content: center;
  gap: 2px;
  min-width: 0;
  flex: 1;
}

.single-product-title {
  margin: 0;
  max-width: 100%;
  font-family: "Montserrat", sans-serif;
  font-style: normal;
  font-weight: 650;
  font-size: 16px;
  line-height: 20px;
  color: #3a3a3a;
  /* Длинные названия переносятся по словам целиком — без обрезки
     и без уменьшения шрифта. */
  overflow-wrap: break-word;
}

.single-product-description {
  margin: 0;
  font-family: "Montserrat", sans-serif;
  font-style: normal;
  font-weight: 500;
  font-size: 13.2px;
  line-height: 17px;
  color: #535b68;
}

/* Кнопки действий */
.single-product-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
}

.single-qty-btn {
  width: 40px;
  height: 40px;
  border-radius: 10px;
  border: none;
  background: #f1f3f7;
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  transition: background-color 120ms ease, opacity 120ms ease;
  flex-shrink: 0;
}

.single-qty-btn:hover:not(:disabled):not(.is-disabled) {
  background: #e6e9ed;
}

.single-qty-btn.is-disabled {
  opacity: 0.4;
  cursor: not-allowed;
}

.single-qty-btn.is-first {
  opacity: 0.4;
}

.single-qty-btn-minus {
  background: #f5f7fa;
}

.single-qty-btn-plus,
.single-qty-btn-add {
  background: #f5f7fa;
}

.single-qty-icon {
  width: 18px;
  height: 18px;
  color: var(--customer-ink, #191919);
  stroke-width: 2;
}

.single-qty-field {
  display: flex;
  justify-content: center;
  align-items: center;
  width: 40px;
  height: 40px;
  background: #ffffff;
  border: 1px solid #e6e9ed;
  border-radius: 12px;
  font-family:
    "SF Pro Display",
    -apple-system,
    BlinkMacSystemFont,
    sans-serif;
  font-style: normal;
  font-weight: 500;
  font-size: 16px;
  line-height: 19px;
  color: var(--customer-ink, #191919);
}

/* Адаптивные стили */
@media (max-width: 1024px) {
  .single-product-card {
    padding: 14px 16px 14px 12px;
  }

  .single-product-image {
    width: 92px;
    height: 102px;
    padding: 0;
  }

  .single-product-image img {
    max-width: 100%;
    max-height: 100%;
  }

  .single-product-title {
    font-size: 16px;
  }

  .single-qty-btn {
    width: 36px;
    height: 36px;
  }

  .single-qty-field {
    width: 36px;
    height: 36px;
    font-size: 15px;
  }
}

@media (max-width: 768px) {
  .single-product-card {
    padding: 14px 16px 14px 12px;
    border-radius: 20px;
    margin-bottom: 8px;
  }

  .single-product-main {
    gap: 8px;
  }

  .single-product-image {
    width: 92px;
    height: 102px;
    border-radius: 0;
    padding: 0;
  }

  .single-product-image img {
    max-width: 100%;
    max-height: 100%;
  }

  .single-product-info {
    gap: 2px;
  }

  .single-product-title {
    font-size: 16px;
    line-height: 20px;
  }

  .single-product-description {
    font-size: 13.2px;
    line-height: 17px;
  }

  .single-product-actions {
    gap: 6px;
  }

  .single-qty-btn {
    width: 34px;
    height: 34px;
  }

  .single-qty-field {
    width: 34px;
    height: 34px;
    font-size: 14px;
    border-radius: 10px;
  }

  .single-qty-icon {
    width: 16px;
    height: 16px;
  }
}

@media (max-width: 480px) {
  .single-product-card {
    padding: 14px 14px 14px 10px;
    border-radius: 20px;
  }

  .single-product-main {
    gap: 8px;
  }

  .single-product-image {
    width: 90px;
    height: 100px;
    border-radius: 0;
    padding: 0;
  }

  .single-product-image img {
    max-width: 100%;
    max-height: 100%;
  }

  .single-product-info {
    gap: 2px;
  }

  .single-product-title {
    font-size: 16px;
    line-height: 20px;
  }

  .single-product-description {
    font-size: 13.2px;
    line-height: 17px;
  }

  .single-product-actions {
    gap: 8px;
  }

  .single-qty-btn {
    width: 32px;
    height: 32px;
  }

  .single-qty-field {
    width: 32px;
    height: 32px;
    font-size: 13px;
    border-radius: 8px;
  }

  .single-qty-icon {
    width: 14px;
    height: 14px;
  }
}

@media (max-width: 360px) {
  .single-product-card {
    padding: 12px 12px 12px 8px;
    border-radius: 18px;
  }

  .single-product-main {
    gap: 7px;
  }

  .single-product-image {
    width: 82px;
    height: 92px;
    border-radius: 0;
    padding: 0;
  }

  .single-product-image img {
    max-width: 100%;
    max-height: 100%;
  }

  .single-product-title {
    font-size: 15px;
    line-height: 19px;
  }

  .single-product-description {
    font-size: 12.6px;
    line-height: 16px;
  }

  .single-product-image-price-amount {
    font-size: 15.2px;
  }

  .single-product-image-price-currency {
    font-size: 10.2px;
  }

  .single-product-actions {
    gap: 6px;
  }

  .single-qty-btn {
    width: 28px;
    height: 28px;
  }

  .single-qty-field {
    width: 28px;
    height: 28px;
    font-size: 12px;
    border-radius: 6px;
  }

  .single-qty-icon {
    width: 12px;
    height: 12px;
  }
}
</style>
