<template>
  <Teleport to="body">
    <Transition
      name="cs-fade"
      @enter="onEnter"
      @after-leave="emit('after-leave')"
    >
      <div
        v-if="open"
        class="cs-overlay"
        role="dialog"
        aria-modal="true"
        aria-label="Поиск по вкусам"
      >
        <!-- Затемнение: фон уводим в тень и слегка размываем. -->
        <div class="cs-backdrop" aria-hidden="true" />

        <div ref="sheetRef" class="cs-sheet">
          <!-- Строка поиска: белая капсула поверх затемнения. Результатов
               здесь больше нет: с двух символов оверлей закрывается, и
               выдачу показывает сам каталог. Здесь только приглашение. -->
          <header ref="headRef" class="cs-head">
            <label class="cs-search">
              <svg class="cs-search__icon" viewBox="0 0 24 24" aria-hidden="true">
                <circle cx="10.5" cy="10.5" r="6.5" />
                <path d="m16 16 4.5 4.5" />
              </svg>
              <input
                ref="inputRef"
                v-model="query"
                class="cs-search__input"
                type="search"
                inputmode="search"
                autocomplete="off"
                autocapitalize="off"
                spellcheck="false"
                :aria-label="`Поиск по вкусам в разделе ${categoryName}`"
                data-test="overlay-search"
              />
            </label>
            <button type="button" class="cs-cancel" @click="requestClose">
              Отмена
            </button>
          </header>

          <div class="cs-body" @click.self="requestClose">
            <div class="cs-intro">
              <span class="cs-intro__badge" aria-hidden="true">
                <svg viewBox="0 0 24 24" fill="none">
                  <circle cx="10.5" cy="10.5" r="6.5" stroke="currentColor" stroke-width="1.7" />
                  <path d="m16 16 4.5 4.5" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" />
                </svg>
              </span>
              <p class="cs-intro__title">Поиск работает только по вкусам</p>
              <p class="cs-intro__sub">
                Начните вводить вкус — например, «малина», «мята» или «арбуз»
              </p>
            </div>
          </div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch } from "vue";

import { useCatalogStore, type Category } from "@/stores/catalog";
import { MIN_QUERY_LENGTH } from "@/utils/flavorSearch";

const props = withDefaults(
  defineProps<{ open: boolean; anchorTop?: number | null }>(),
  { open: false, anchorTop: null },
);

const emit = defineEmits<{
  (e: "close"): void;
  /** Оверлей полностью завершил анимацию закрытия. */
  (e: "after-leave"): void;
  /** Запрос стал поисковым (2+ символа): оверлей закрывается, каталог показывает выдачу. */
  (e: "search-started"): void;
}>();

const catalogStore = useCatalogStore();

const query = defineModel<string>({ default: "" });

/** Текущая категория — та, что открыта в каталоге под оверлеем. */
const selectedCategory = computed<Category | null>(() => {
  const slug = catalogStore.activeCategory;
  if (!slug) return null;
  return catalogStore.categories.find((c) => c.slug === slug) ?? null;
});

const categoryName = computed(() => selectedCategory.value?.name ?? "каталог");

/* Два символа — порог активации: оверлей закрывается, и каталог
   показывает выдачу. Клавиатура остаётся открытой, потому что фокус
   бесшовно переезжает в постоянное поле поиска в каталоге — там
   запрос можно дописывать и менять сколько угодно. */
const isSearching = computed(
  () => query.value.trim().length >= MIN_QUERY_LENGTH,
);

watch(isSearching, (searching) => {
  if (searching) emit("search-started");
});

/* ===== Открытие / закрытие ===== */
const inputRef = ref<HTMLInputElement | null>(null);
const sheetRef = ref<HTMLElement | null>(null);
const headRef = ref<HTMLElement | null>(null);

function onEnter() {
  if (!headRef.value || props.anchorTop == null) return;
  const targetTop = headRef.value.getBoundingClientRect().top;
  const dy = Math.round(props.anchorTop - targetTop);
  if (Math.abs(dy) <= 1) return;
  headRef.value.style.transition = "none";
  headRef.value.style.transform = `translateY(${dy}px)`;
  void headRef.value.offsetHeight;
  headRef.value.style.transition = "";
  headRef.value.style.transform = "";
}

function requestClose() {
  emit("close");
}

function onKeydown(event: KeyboardEvent) {
  if (event.key === "Escape") requestClose();
}

let previousOverflow = "";

watch(
  () => props.open,
  async (open) => {
    if (open) {
      previousOverflow = document.body.style.overflow;
      document.body.style.overflow = "hidden";
      document.addEventListener("keydown", onKeydown);
      await nextTick();
      inputRef.value?.focus();
    } else {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", onKeydown);
    }
  },
  { immediate: true },
);

onBeforeUnmount(() => {
  document.body.style.overflow = previousOverflow;
  document.removeEventListener("keydown", onKeydown);
});
</script>

<style scoped>
.cs-overlay {
  position: fixed;
  inset: 0;
  z-index: 1000;
  display: flex;
  flex-direction: column;
  font-family: "Montserrat", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
}

/* Затемнение с размытием — сквозь него проглядывает каталог. */
.cs-backdrop {
  position: absolute;
  inset: 0;
  background: rgba(12, 12, 15, 0.62);
  backdrop-filter: blur(10px) saturate(0.9);
  -webkit-backdrop-filter: blur(10px) saturate(0.9);
}

.cs-sheet {
  position: relative;
  z-index: 1;
  flex: 1;
  display: flex;
  flex-direction: column;
  min-height: 0;
  max-width: 1280px;
  width: 100%;
  box-sizing: border-box;
  margin: 0 auto;
  padding: calc(var(--app-safe-top, env(safe-area-inset-top, 0px)) + 22px) 16px 0;
}

/* ===== Строка поиска ===== */
.cs-head {
  display: flex;
  align-items: center;
  gap: 10px;
  flex: none;
  transition: transform 0.24s cubic-bezier(0.22, 1, 0.36, 1);
  will-change: transform;
}

.cs-search {
  position: relative;
  display: flex;
  align-items: center;
  gap: 10px;
  flex: 1;
  min-width: 0;
  height: 50px;
  padding: 0 15px;
  border: 1px solid #e5e8ef;
  border-radius: 16px;
  background: #ffffff;
  box-shadow: 0 10px 30px rgba(0, 0, 0, 0.25);
  transition: box-shadow 0.22s ease, border-color 0.22s ease;
}

.cs-search:focus-within {
  border-color: #e72a30;
}

.cs-search:focus-within .cs-search__icon {
  stroke: #d60b13;
}

.cs-search__icon {
  flex: none;
  width: 20px;
  height: 20px;
  fill: none;
  stroke: #99a1ad;
  stroke-width: 1.7;
}

.cs-search__input {
  width: 100%;
  min-width: 0;
  border: 0;
  background: none;
  color: #191919;
  font-family: inherit;
  font-size: 16px;
  outline: none;
}

.cs-search__input::-webkit-search-cancel-button {
  display: none;
}

.cs-cancel {
  flex: none;
  overflow: hidden;
  white-space: nowrap;
  max-width: 90px;
  padding: 0 4px;
  border: 0;
  background: none;
  color: #ffffff;
  font-family: inherit;
  font-size: 14px;
  font-weight: 600;
  cursor: pointer;
  opacity: 0.9;
  transition:
    opacity 0.22s cubic-bezier(0.22, 1, 0.36, 1),
    max-width 0.24s cubic-bezier(0.22, 1, 0.36, 1),
    margin-left 0.24s cubic-bezier(0.22, 1, 0.36, 1),
    padding 0.24s cubic-bezier(0.22, 1, 0.36, 1);
}

.cs-cancel:active {
  opacity: 0.6;
}

/* ===== Тело ===== */
.cs-body {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  -webkit-overflow-scrolling: touch;
  padding-bottom: calc(env(safe-area-inset-bottom, 0px) + 28px);
}

/* Начальный экран: надпись по центру затемнения. */
.cs-intro {
  min-height: 68vh;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 14px;
  padding: 24px 18px;
  text-align: center;
}

.cs-intro__badge {
  display: grid;
  place-items: center;
  width: 66px;
  height: 66px;
  margin-bottom: 4px;
  border-radius: 50%;
  background: rgba(255, 255, 255, 0.08);
  box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.16);
  color: #ffffff;
}

.cs-intro__badge svg {
  width: 30px;
  height: 30px;
}

.cs-intro__title {
  margin: 0;
  max-width: 15em;
  font-size: clamp(20px, 6vw, 26px);
  font-weight: 700;
  line-height: 1.2;
  letter-spacing: 0.01em;
  color: #ffffff;
  text-wrap: balance;
}

.cs-intro__sub {
  margin: 0;
  max-width: 20em;
  font-size: 13px;
  font-weight: 500;
  line-height: 1.45;
  color: rgba(255, 255, 255, 0.72);
}

/* ===== Переход ===== */
.cs-fade-enter-active,
.cs-fade-leave-active {
  transition: opacity 0.22s ease;
}

.cs-fade-enter-active .cs-backdrop,
.cs-fade-leave-active .cs-backdrop {
  transition: opacity 0.22s cubic-bezier(0.22, 1, 0.36, 1);
}

.cs-fade-enter-active .cs-intro,
.cs-fade-leave-active .cs-intro {
  transition:
    opacity 0.2s cubic-bezier(0.22, 1, 0.36, 1),
    transform 0.24s cubic-bezier(0.22, 1, 0.36, 1);
}

.cs-fade-enter-from .cs-backdrop,
.cs-fade-leave-to .cs-backdrop {
  opacity: 0;
}

.cs-fade-enter-from .cs-intro,
.cs-fade-leave-to .cs-intro {
  opacity: 0;
  transform: translateY(8px);
}

.cs-fade-enter-from .cs-cancel,
.cs-fade-leave-to .cs-cancel {
  opacity: 0;
  max-width: 0;
  margin-left: -10px;
  padding: 0;
}

.cs-fade-enter-from .cs-search,
.cs-fade-leave-to .cs-search {
  box-shadow: 0 0 0 rgba(0, 0, 0, 0);
}

@media (prefers-reduced-motion: reduce) {
  .cs-fade-enter-active,
  .cs-fade-leave-active,
  .cs-fade-enter-active .cs-backdrop,
  .cs-fade-leave-active .cs-backdrop,
  .cs-fade-enter-active .cs-intro,
  .cs-fade-leave-active .cs-intro,
  .cs-head,
  .cs-search,
  .cs-cancel {
    transition: none;
  }
}
</style>
