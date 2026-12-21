<template>
  <!-- Редактор обложки.
       Работают в окне, а смотрят на карточку: окно крупное, чтобы точно
       двигать, карточка — чтобы видеть результат у клиента. Обе берут
       один кадр из одного состояния, поэтому расходятся не могут. -->
  <div class="cover-preview">
    <!-- Крупное окно для настройки положения обложки. -->
    <div class="cover-editor" data-test="cover-editor">
      <div class="cover-editor__head">
        <span class="cover-editor__title">Кадр крупным планом</span>
        <span class="cover-editor__note">
          Тяните фото мышью в синей рамке или подправьте кнопками.
        </span>
      </div>

      <div class="cover-editor__body">
        <div class="cover-editor__stage">
          <div
            class="cover-editor__viewport"
            :data-liquid="liquid || undefined"
            :class="{ 'cover-editor__viewport--dragging': dragging }"
            data-test="cover-viewport"
            :style="liquidArtRatio ? { height: 'auto', aspectRatio: liquidArtRatio } : undefined"
            @pointerdown="startDrag"
            @pointermove="onDrag"
            @pointerup="endDrag"
            @pointercancel="endDrag"
          >
            <!-- Слой фото: увеличен, сдвинут и обрезан рамкой окна (без белого наплыва, 1-в-1 с карточкой). -->
            <div class="cover-editor__canvas">
              <ImageFade
                :key="src ?? undefined"
                :src="src"
                :alt="alt"
                :slot-width="liquid ? 88 : undefined"
                :slot-height="liquid ? 104 : undefined"
                :zoom="zoom / 100"
                :shift-x="shiftX"
                :shift-y="shiftY"
                :manual="manual"
              />
            </div>
            <!-- Направляющие по ширине: края видимой части и середина.
                 По ним фото центруют влево-вправо. -->
            <span class="cover-editor__guide-lines" aria-hidden="true">
              <i class="cover-editor__guide-line cover-editor__guide-line--left" />
              <i class="cover-editor__guide-line cover-editor__guide-line--center" />
              <i class="cover-editor__guide-line cover-editor__guide-line--right" />
            </span>
          </div>
        </div>

        <div class="cover-editor__controls">
          <div class="cover-editor__control-group">
            <div class="cover-editor__control-header">
              <span class="cover-editor__control-label">Размер</span>
              <span class="cover-editor__control-badge">{{ zoom }}%</span>
            </div>
            <div class="cover-editor__zoom-row">
              <button
                type="button"
                class="cover-editor__step-btn"
                data-test="cover-zoom-out"
                aria-label="Уменьшить на 5%"
                :disabled="zoom <= ZOOM_MIN"
                @click="stepZoom(-5)"
              >
                −
              </button>
              <input
                :value="zoom"
                type="range"
                min="60"
                max="400"
                step="1"
                class="cover-editor__slider"
                data-test="cover-zoom"
                aria-label="Размер обложки"
                @input="onZoomInput"
              />
              <button
                type="button"
                class="cover-editor__step-btn"
                data-test="cover-zoom-in"
                aria-label="Увеличить на 5%"
                :disabled="zoom >= ZOOM_MAX"
                @click="stepZoom(5)"
              >
                +
              </button>
            </div>
          </div>

          <div class="cover-editor__control-group">
            <div class="cover-editor__control-header">
              <span class="cover-editor__control-label">Положение</span>
              <span class="cover-editor__position-value">{{ positionLabel }}</span>
            </div>
            <div class="cover-editor__position">
              <!-- Точное положение стрелками + быстрый сброс в центр. -->
              <div class="cover-editor__nudge">
                <button
                  v-for="dir in nudgeDirections"
                  :key="dir.key"
                  type="button"
                  class="cover-editor__nudge-button"
                  :data-test="`cover-nudge-${dir.key}`"
                  :aria-label="dir.label"
                  :title="dir.label"
                  @click="nudge(dir.dx, dir.dy)"
                >
                  {{ dir.glyph }}
                </button>
                <button
                  type="button"
                  class="cover-editor__nudge-button cover-editor__nudge-center"
                  data-test="cover-center"
                  aria-label="Выровнять по центру"
                  title="Выровнять по центру"
                  :disabled="shiftX === 0 && shiftY === 0"
                  @click="centerPosition"
                >
                  •
                </button>
              </div>
              <div class="cover-editor__quick-actions">
                <button
                  type="button"
                  class="cover-editor__reset"
                  data-test="cover-reset"
                  :disabled="!manual"
                  :title="manual ? 'Вернуть автоматический кадр' : 'Кадр и так автоматический'"
                  @click="reset"
                >
                  Вернуть автомат
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- Карточка: собрана по составу настоящей (LiquidLineCard) — те же
         строки, шеврон справа и пилюля «Избранное». Это не украшение: от
         состава зависит высота карточки, а по высоте растянута область
         фото. Строкой меньше — и кадр обрежется иначе.

         Ширина задана жёстко (369px = телефон 393px минус отступы
         страницы), а не берётся от модалки. Иначе в узкой модалке
         название переносилось бы раньше, чем у покупателя, карточка
         вышла бы выше — и кадр разошёлся бы. На маленьких экранах
         превью масштабируется целиком, сохраняя внутренние размеры. -->
    <div class="cover-preview__result" :class="{ 'cover-preview__result--liquid': liquid }">
      <span class="cover-preview__result-title">Так увидит клиент</span>

      <!-- Три карточки подряд: сосед выше, ваша, сосед ниже. Настоящий
           состав карточки — от него зависит высота, а по высоте растянута
           область фото. Порядок и зазор те же, что в ленте, поэтому видно,
           как ваша обложка встаёт в ряд, а не отдельно от него. -->
      <div v-if="liquid" class="cover-preview__stage cover-preview__stage--feed cover-preview__stage--liquid">
        <div
          v-for="(entry, index) in liquidCards"
          v-show="entry"
          :key="index"
          :ref="index === 1 ? setLiquidPreview : undefined"
          :data-test="['neighbour-previous', 'preview-own', 'neighbour-next'][index]"
          :class="{ 'cover-preview__frame--own': index === 1 }"
          inert
        >
          <LiquidLineCard
            v-if="entry"
            :key="entry.id"
            :group-id="entry.id"
            :title="entry.name"
            :products="liquidProducts[entry.id] ?? []"
            :expanded="false"
            :cover-image="entry.coverImage"
            :cover-zoom="entry.coverZoom"
            :cover-shift="entry.coverShift"
            :cover-offset-y="entry.coverOffsetY"
            :cover-manual="entry.coverManual"
            :meta-label="entry.metaLabel"
            :meta-value="entry.metaValue"
            :subgroups="entry.children"
            cover-preview
          />
        </div>
      </div>
      <div v-else class="cover-preview__stage cover-preview__stage--feed">
        <!-- Сосед выше -->
        <div class="cover-preview__row">
          <div v-if="previous"
               class="cover-preview__frame"
               data-test="neighbour-previous">
            <div class="cover-preview__main">
              <div class="cover-preview__art">
                <ImageFade
                  :src="previous.coverImage"
                  :alt="previous.name"
                  :zoom="(previous.coverZoom ?? 100) / 100"
                  :shift-x="previous.coverShift ?? 0"
                  :shift-y="previous.coverOffsetY ?? 0"
                  :manual="previous.coverManual ?? false"
                />
              </div>
              <div class="cover-preview__info">
                <span class="cover-preview__title">{{ previous.name }}</span>
                <span v-if="meta" class="cover-preview__meta">{{ meta }}</span>
                <span class="cover-preview__reviews">★ 5,0 · 12 отзывов</span>
                <span class="cover-preview__favorite">Избранное</span>
              </div>
            </div>
            <div class="cover-preview__side">
              <span class="cover-preview__toggle" aria-hidden="true">⌄</span>
            </div>
          </div>
          <div v-else class="cover-preview__frame cover-preview__frame--empty">
            <span>Первая в списке</span>
          </div>
        </div>

        <!-- Ваша линейка -->
        <div class="cover-preview__row">
          <div class="cover-preview__frame cover-preview__frame--own"
               data-test="preview-own">
            <div class="cover-preview__main">
              <div class="cover-preview__art">
                <ImageFade
                  :src="src"
                  :alt="alt"
                  :zoom="zoom / 100"
                  :shift-x="shiftX"
                  :shift-y="shiftY"
                  :manual="manual"
                />
              </div>
              <div class="cover-preview__info">
                <span class="cover-preview__title">{{ title }}</span>
                <span v-if="meta" class="cover-preview__meta">{{ meta }}</span>
                <span class="cover-preview__reviews">★ 5,0 · 12 отзывов</span>
                <span class="cover-preview__favorite">Избранное</span>
              </div>
            </div>
            <div class="cover-preview__side">
              <span class="cover-preview__toggle" aria-hidden="true">⌄</span>
            </div>
          </div>
        </div>

        <!-- Сосед ниже -->
        <div class="cover-preview__row">
          <div v-if="next"
               class="cover-preview__frame"
               data-test="neighbour-next">
            <div class="cover-preview__main">
              <div class="cover-preview__art">
                <ImageFade
                  :src="next.coverImage"
                  :alt="next.name"
                  :zoom="(next.coverZoom ?? 100) / 100"
                  :shift-x="next.coverShift ?? 0"
                  :shift-y="next.coverOffsetY ?? 0"
                  :manual="next.coverManual ?? false"
                />
              </div>
              <div class="cover-preview__info">
                <span class="cover-preview__title">{{ next.name }}</span>
                <span v-if="meta" class="cover-preview__meta">{{ meta }}</span>
                <span class="cover-preview__reviews">★ 5,0 · 12 отзывов</span>
                <span class="cover-preview__favorite">Избранное</span>
              </div>
            </div>
            <div class="cover-preview__side">
              <span class="cover-preview__toggle" aria-hidden="true">⌄</span>
            </div>
          </div>
          <div v-else class="cover-preview__frame cover-preview__frame--empty">
            <span>Последняя в списке</span>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch, type ComponentPublicInstance } from "vue";
import LiquidLineCard from "@/components/product/liquid/LiquidLineCard.vue";
import type { Product } from "@/stores/catalog";
import ImageFade from "@/components/product/ImageFade.vue";

const props = withDefaults(
  defineProps<{
    src: string | null;
    liquid?: boolean;
    groupId?: string;
    categorySlug?: string;
    children?: { id: string; name: string }[];
    title?: string;
    meta?: string;
    alt?: string;
    /** Размер фото в процентах: 100 — как вписалось в область. */
    zoom?: number;
    /** Сдвиг вбок в процентах видимой области: минус влево, плюс вправо. */
    shiftX?: number;
    /** Сдвиг по вертикали в процентах: минус вверх, плюс вниз. */
    shiftY?: number;
    /** Кадр настроен руками: автоподбор не применяется. */
    manual?: boolean;
    /** Линейка, которая показывается выше в ленте. Ориентир для центровки:
     *  по ней видно, на какой высоте стоит картинка у соседа. */
    previous?: CoverNeighbour | null;
    /** Линейка, которая показывается ниже в ленте. */
    next?: CoverNeighbour | null;
  }>(),
  {
    title: "Название линейки",
    meta: "Крепость 20 мг",
    alt: "",
    zoom: 100,
    shiftX: 0,
    shiftY: 0,
    manual: false,
    previous: null,
    next: null,
  },
);

/** Соседняя линейка в том виде, в каком она нужна направляющим. */
export interface CoverNeighbour {
  id: string;
  name: string;
  metaLabel?: string | null;
  metaValue?: string | null;
  children?: { id: string; name: string }[];
  coverImage: string | null;
  coverZoom: number | null;
  coverShift: number | null;
  coverOffsetY: number | null;
  coverManual: boolean | null;
}

const liquidCards = computed(() => [
  props.previous,
  {
    id: props.groupId ?? "",
    name: props.title,
    metaLabel: null,
    metaValue: props.meta,
    children: props.children,
    coverImage: props.src,
    coverZoom: props.zoom,
    coverShift: props.shiftX,
    coverOffsetY: props.shiftY,
    coverManual: props.manual,
  },
  props.next,
]);

const liquidProducts = ref<Record<string, Product[]>>({});
const liquidCategory = computed(() => props.liquid ? props.categorySlug : undefined);

watch(liquidCategory, async (slug, _, onCleanup) => {
  liquidProducts.value = {};
  if (!slug) return;
  const controller = new AbortController();
  onCleanup(() => controller.abort());

  const byGroup: Record<string, Product[]> = {};
  let offset = 0;
  try {
    while (!controller.signal.aborted) {
      const query = new URLSearchParams({ category: slug, limit: "1000", offset: String(offset) });
      const response = await fetch(`/api/products?${query}`, { signal: controller.signal });
      if (!response.ok) return;
      const { products, hasMore } = await response.json() as { products: Product[]; hasMore: boolean };
      for (const product of products) {
        if (product.groupId) (byGroup[product.groupId] ??= []).push(product);
      }
      if (!hasMore || !products.length) break;
      offset += products.length;
    }
    if (!controller.signal.aborted) liquidProducts.value = byGroup;
  } catch {
    // Обложку можно настроить без загруженной цены.
  }
}, { immediate: true });

const liquidArtRatio = ref("");
let artObserver: ResizeObserver | undefined;
function setLiquidPreview(element: Element | ComponentPublicInstance | null) {
  artObserver?.disconnect();
  const art = element instanceof HTMLElement
    ? element.querySelector<HTMLElement>(".liquid-line-art")
    : null;
  if (!art) return;
  const measure = () => {
    if (art.offsetWidth && art.offsetHeight) {
      liquidArtRatio.value = `${art.offsetWidth} / ${art.offsetHeight}`;
    }
  };
  measure();
  if (typeof ResizeObserver !== "undefined") {
    artObserver = new ResizeObserver(measure);
    artObserver.observe(art);
  }
}
onBeforeUnmount(() => artObserver?.disconnect());

const emit = defineEmits<{
  "update:zoom": [value: number];
  "update:shiftX": [value: number];
  "update:shiftY": [value: number];
  "update:manual": [value: boolean];
}>();

const dragging = ref(false);
/** Кадр трогали: подсказка в окне больше не нужна. */
const touched = ref(props.manual);

/** Шаг перемещения кнопками: мышью грубо, а тут ровно. */
const NUDGE_STEP = 2;

const nudgeDirections = [
  { key: "up", dx: 0, dy: -NUDGE_STEP, glyph: "↑", label: "Сдвинуть выше" },
  { key: "down", dx: 0, dy: NUDGE_STEP, glyph: "↓", label: "Сдвинуть ниже" },
  { key: "left", dx: -NUDGE_STEP, dy: 0, glyph: "←", label: "Сдвинуть левее" },
  { key: "right", dx: NUDGE_STEP, dy: 0, glyph: "→", label: "Сдвинуть правее" },
] as const;

/** Точка отсчёта перетаскивания: считаем от неё, а не от прошлого события,
 *  иначе мелкие прыжки указателя накапливают погрешность. */
const dragOrigin = ref({ x: 0, y: 0, shiftX: 0, shiftY: 0 });

/** Подпись положения словами: понять сдвиг без заглядывания в цифры. */
const positionLabel = computed(() => {
  const parts: string[] = [];
  if (props.shiftX === 0) parts.push("по центру");
  else parts.push(props.shiftX > 0 ? `${props.shiftX}% вправо` : `${-props.shiftX}% влево`);
  if (props.shiftY !== 0) {
    parts.push(props.shiftY > 0 ? `${props.shiftY}% вниз` : `${-props.shiftY}% вверх`);
  }
  return parts.join(", ");
});

/** Первое касание кадра переводит линейку в ручной режим: с этого момента
 *  автоподбор не участвует и в карточке будет ровно то, что в окне. */
function markManual() {
  if (!touched.value) touched.value = true;
  if (!props.manual) emit("update:manual", true);
}

function clampShift(value: number) {
  return Math.max(-100, Math.min(100, Math.round(value)));
}

/** Границы зума. Ниже фото разваливается на пиксели, выше — мыло. */
const ZOOM_MIN = 60;
const ZOOM_MAX = 400;

function clampZoom(value: number) {
  return Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, Math.round(value)));
}

function startDrag(event: PointerEvent) {
  const target = event.currentTarget as HTMLElement | null;
  if (!target || !props.src) return;
  dragging.value = true;
  target.setPointerCapture?.(event.pointerId);
  dragOrigin.value = {
    x: event.clientX,
    y: event.clientY,
    shiftX: props.shiftX,
    shiftY: props.shiftY,
  };
  markManual();
}

function onDrag(event: PointerEvent) {
  if (!dragging.value) return;
  const target = event.currentTarget as HTMLElement | null;
  if (!target) return;

  /* Переводим пиксели указателя в проценты области. Проценты те же, что
     хранит база, поэтому сохранённое значение не зависит от того, на
     каком экране сотрудник настраивал кадр. */
  const rect = target.getBoundingClientRect();
  const canvas = target.querySelector(".cover-editor__canvas");
  const width = (props.liquid ? canvas?.getBoundingClientRect().width : rect.width) || rect.width || 1;
  const height = rect.height || 1;

  const scaleFactor = Math.max(1, props.zoom / 100);
  const dx = ((event.clientX - dragOrigin.value.x) / width) * 100 * scaleFactor;
  const dy = ((event.clientY - dragOrigin.value.y) / height) * 100 * scaleFactor;

  emit("update:shiftX", clampShift(dragOrigin.value.shiftX + dx));
  emit("update:shiftY", clampShift(dragOrigin.value.shiftY + dy));
}

function endDrag(event: PointerEvent) {
  if (!dragging.value) return;
  dragging.value = false;
  const target = event.currentTarget as HTMLElement | null;
  target?.releasePointerCapture?.(event.pointerId);
}

function onZoomInput(event: Event) {
  const value = Number((event.target as HTMLInputElement).value);
  emit("update:zoom", clampZoom(value));
  markManual();
}

function stepZoom(delta: number) {
  const next = clampZoom(props.zoom + delta);
  if (next !== props.zoom) emit("update:zoom", next);
  markManual();
}

function nudge(dx: number, dy: number) {
  emit("update:shiftX", clampShift(props.shiftX + dx));
  emit("update:shiftY", clampShift(props.shiftY + dy));
  markManual();
}

function centerPosition() {
  emit("update:shiftX", 0);
  emit("update:shiftY", 0);
  markManual();
}

/** Возврат к автоподбору: множитель 1 и без сдвига. */
function reset() {
  emit("update:zoom", 100);
  emit("update:shiftX", 0);
  emit("update:shiftY", 0);
  emit("update:manual", false);
  touched.value = false;
}
</script>

<style scoped>
.cover-preview {
  display: flex;
  flex-direction: column;
  gap: 14px;
}



/* Блок результата: карточка под окном. Отделён от редактора, чтобы
   взгляд сам находил ответ на вопрос «а как у клиента». */
.cover-preview__result {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.cover-preview__result-title {
  font-size: 12px;
  font-weight: 600;
  color: #6b7280;
}

/* Обёртка превью: держит настоящую ширину карточки независимо от того,
   сколько места даёт модалка. Если позволить превью сжиматься, длинное
   название перенесётся раньше, чем у покупателя: карточка станет выше,
   а вместе с ней вытянется область фото — и кадр разойдётся.
   369px = телефон 393px минус отступы страницы (12px с боков).

   max-width здесь НЕ ставим. Если разрешить сжатие, в узкой модалке
   карточка станет уже, название перенесётся в две строки, карточка
   вытянется — и кадр разойдётся с клиентским. Вместо сжатия превью
   целиком уменьшается через transform: внутренние размеры остаются
   настоящими, а на экран оно занимает меньше места. */
.cover-preview__stage {
  width: 369px;
}

/* Лента из трёх карточек. Зазор 10px — тот же, что между карточками в
   мини-аппе, поэтому ряд выглядит как настоящий, а не как подборка. */
.cover-preview__stage--feed {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 10px;
  border-radius: 16px;
  background: #f3f5f8;
  border: 1px solid #e5e7eb;
  box-sizing: content-box;
}

/* Одна строка ленты. Карточка занимает всю ширину 369px — ровно как у
   клиента на телефоне 393px.

   Подписей «выше/ниже» здесь НЕТ намеренно: сбоку они отнимали у карточки
   около 66px, длинное название переносилось на вторую строку, карточка
   становилась выше и растягивала область фото — выходило 76x144 вместо
   76x124, то есть превью начинало показывать не то, что видит покупатель.
   Название соседа и так написано в его карточке, а свою видно по синей
   рамке: отдельная подпись дублировала бы и врала бы в размерах. */
.cover-preview__row {
  display: flex;
  align-items: center;
}


/* Своя карточка обведена: в ряду из трёх иначе неясно, какую правят. */
.cover-preview__frame--own {
  box-shadow: 0 0 0 2px #0958ff;
}

/* Нет соседа — на месте карточки его размер с подписью. Так видно, что
   линейка крайняя, и ряд не теряет высоту. */
.cover-preview__frame--empty {
  display: grid;
  place-items: center;
  min-height: 124px;
  border-style: dashed;
  border-color: #d1d5db;
  color: #9ca3af;
  font-size: 11px;
}

/* Карточка в масштабе телефона: ширина мини-аппа, пропорции сохранены. */
.cover-preview__frame {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 16px 16px 16px 12px;
  border-radius: 20px;
  background: #ffffff;
  border: 1px solid #e6e9ed;
  overflow: clip;
}

/* Шапка карточки: ровно как .liquid-line-main в мини-аппе. */
.cover-preview__main {
  display: flex;
  align-items: center;
  gap: 7px;
  flex: 1;
  min-width: 0;
}

/* Боковой блок с шевроном: в мини-аппе он занимает 40px по высоте.
   Без него карточка в превью была бы ниже настоящей. */
.cover-preview__side {
  flex: 0 0 auto;
  display: flex;
  align-items: center;
}

.cover-preview__toggle {
  display: grid;
  place-items: center;
  width: 40px;
  height: 40px;
  border-radius: 999px;
  background: #f5f6f8;
  color: #6b7280;
  font-size: 16px;
  line-height: 1;
}

/* Область фото: те же габариты и то же поведение, что в мини-аппе. */
.cover-preview__art {
  position: relative;
  flex: 0 0 auto;
  align-self: stretch;
  width: 64px;
  min-height: 92px;
  margin-top: -16px;
  margin-bottom: -16px;
  margin-left: -3px;
  --image-fade-overflow: visible;
  --image-fade-crop-left: -9px;
  --image-fade-crop-right: 12px;
}

.cover-preview__art :deep(.image-fade) {
  width: 118.75%;
}

.cover-preview__info {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  justify-content: center;
  gap: 2px;
  min-width: 0;
  flex: 1;
  font-family: "Montserrat", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
}

.cover-preview__title {
  font-size: 16px;
  font-weight: 700;
  line-height: 20px;
  color: #3a3a3a;
  max-width: 100%;
  overflow-wrap: break-word;
}

.cover-preview__meta {
  font-size: 13.2px;
  font-weight: 400;
  line-height: 17px;
  color: #aab2bd;
}

.cover-preview__reviews {
  margin-top: 1px;
  min-height: 14px;
  font-size: 12px;
  font-weight: 400;
  line-height: 14px;
  color: #0273f5;
}

/* Пилюля «Избранное»: в мини-аппе она есть у каждого покупателя с
   Telegram-контекстом и добавляет карточке 30px высоты. Без неё
   карточка в превью была бы ниже настоящей, а область фото — уже. */
.cover-preview__favorite {
  display: inline-flex;
  align-items: center;
  margin-top: 2px;
  min-height: 30px;
  padding: 6px 14px;
  border-radius: 999px;
  border: 1px solid #e6e9ed;
  background: #ffffff;
  font-size: 13px;
  font-weight: 500;
  line-height: 18px;
  color: #3a3a3a;
  white-space: nowrap;
}

.cover-preview__hint {
  margin: 0;
  font-size: 11px;
  color: #6b7280;
}

/* --- Окно редактора ---
   Оформление повторяет поля самой формы линейки: те же скругления
   (rounded-lg — 8px), рамки border-gray-200 и подписи text-gray-500/700.
   Клиентская палитра выше относится к превью карточки: оно намеренно
   копирует мини-апп и живёт по его правилам. */

.cover-editor {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 12px;
  border-radius: 8px;
  background: #f9fafb;
  border: 1px solid #e5e7eb;
}

/* Шапка окна: что это за поверхность и что в ней значит рамка. */
.cover-editor__head {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 4px 8px;
}

.cover-editor__title {
  font-size: 13px;
  font-weight: 600;
  color: #111827;
}

.cover-editor__note {
  font-size: 12px;
  color: #6b7280;
}

/* Окно и управление рядом: двигаешь фото и тут же тянешься к ползунку,
   не перескакивая взглядом через полкарточки. */
.cover-editor__body {
  display: flex;
  align-items: flex-start;
  gap: 16px;
}

.cover-editor__stage {
  position: relative;
  display: grid;
  place-items: center;
  padding: 14px;
  border-radius: 8px;
  /* Шахматка: видно, где кончается картинка, а где пусто вокруг. */
  background-color: #eef1f5;
  background-image:
    linear-gradient(45deg, #e2e7ee 25%, transparent 25%, transparent 75%, #e2e7ee 75%),
    linear-gradient(45deg, #e2e7ee 25%, transparent 25%, transparent 75%, #e2e7ee 75%);
  background-size: 16px 16px;
  background-position: 0 0, 8px 8px;
}

/* Видимая зона: те же пропорции, что у области фото в карточке клиента.
   Область растянута по высоте карточки и выходит 76x124 (замерено в
   браузере, не по min-height) — пропорция 0.6129. Окно ровно вдвое
   крупнее: 152x248. Пропорции важнее размера, потому что от них зависит
   кадр: пока в окне был квадрат 141x171, сотрудник видел другую обрезку,
   чем покупатель. */
.cover-editor__viewport {
  position: relative;
  /* Пропорции совпадают с областью фото у покупателя (76x92):
     иначе сотрудник настраивает одну обрезку, а видит человек другую. */
  width: 152px;
  height: 184px;
  overflow: hidden;
  border-radius: 8px;
  background: #ffffff;
  box-shadow: 0 0 0 2px #0958ff;
  cursor: grab;
  touch-action: none;
  user-select: none;
}

.cover-editor__viewport--dragging {
  cursor: grabbing;
}

/* Направляющие по ширине: края видимой части и середина. Лежат поверх
   фото и нажатий не перехватывают — иначе мешали бы тянуть кадр.
   По ним фото центруют влево-вправо: видно, симметрично ли объект стоит
   и не уехала ли композиция к краю. */
.cover-editor__guide-lines {
  position: absolute;
  inset: 0;
  pointer-events: none;
  /* Выше слоя фото. У белого наплыва внутри фото z-index: 1, и он создаёт
     слой, который иначе накрыл бы линии: по разметке блок линий идёт
     после фото, но порядок разметки уступает ненулевому z-index. Замерено
     в браузере — в точке линии лежал canvas, а не сама линия. */
  z-index: 2;
}

.cover-editor__guide-line {
  position: absolute;
  top: 0;
  bottom: 0;
  width: 0;
  border-left: 1px dashed rgba(9, 88, 255, 0.55);
}

.cover-editor__guide-line--left {
  left: 0;
}

.cover-editor__guide-line--right {
  right: 0;
}

/* Середина — сплошная и чуть плотнее: это главная ось центровки. */
.cover-editor__guide-line--center {
  left: 50%;
  border-left: 1px solid #0958ff;
}

/* Слой фото: тот же компонент и та же геометрия, что в мини-аппе. */
.cover-editor__canvas {  position: absolute;
  inset: 0;
}

/* Управление — столбиком справа от окна: подписи читаются сверху вниз,
   руками ни за что не задеваешь. */
.cover-editor__controls {
  display: flex;
  flex-direction: column;
  align-items: stretch;
  gap: 14px;
  flex: 1;
  min-width: 0;
}

.cover-editor__control-group {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.cover-editor__control-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.cover-editor__control-label {
  flex-shrink: 0;
  font-size: 12px;
  font-weight: 500;
  color: #6b7280;
  white-space: nowrap;
}

.cover-editor__control-badge {
  font-size: 12px;
  font-weight: 600;
  color: #111827;
  font-variant-numeric: tabular-nums;
}

.cover-editor__zoom-row {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
}

.cover-editor__step-btn {
  width: 28px;
  height: 28px;
  flex-shrink: 0;
  display: grid;
  place-items: center;
  border-radius: 8px;
  border: 1px solid #d1d5db;
  background: #ffffff;
  color: #374151;
  font-size: 15px;
  font-weight: 600;
  line-height: 1;
  cursor: pointer;
  transition: border-color 120ms ease, background-color 120ms ease, color 120ms ease;
}

.cover-editor__step-btn:hover:not(:disabled) {
  border-color: #9ca3af;
  background: #f3f4f6;
  color: #111827;
}

.cover-editor__step-btn:disabled {
  opacity: 0.4;
  cursor: default;
}

.cover-editor__slider {
  flex: 1;
  min-width: 80px;
  accent-color: #0958ff;
  cursor: pointer;
}

.cover-editor__position {
  display: flex;
  align-items: center;
  gap: 14px;
  flex-wrap: wrap;
}

/* Крестовина 3×3 с кнопкой «По центру» в середине. */
.cover-editor__nudge {
  display: grid;
  grid-template-areas:
    ". up ."
    "left center right"
    ". down .";
  gap: 4px;
}

.cover-editor__nudge-button {
  width: 30px;
  height: 30px;
  display: grid;
  place-items: center;
  border-radius: 8px;
  border: 1px solid #d1d5db;
  background: #ffffff;
  color: #374151;
  font-size: 13px;
  line-height: 1;
  cursor: pointer;
  transition: border-color 120ms ease, background-color 120ms ease, color 120ms ease;
}

.cover-editor__nudge-button:hover:not(:disabled) {
  border-color: #9ca3af;
  background: #f3f4f6;
  color: #111827;
}

.cover-editor__nudge-button:disabled {
  opacity: 0.4;
  cursor: default;
}

.cover-editor__nudge-button:focus-visible {
  outline: 2px solid #0958ff;
  outline-offset: 1px;
}

.cover-editor__nudge-button:nth-child(1) { grid-area: up; }
.cover-editor__nudge-button:nth-child(2) { grid-area: down; }
.cover-editor__nudge-button:nth-child(3) { grid-area: left; }
.cover-editor__nudge-button:nth-child(4) { grid-area: right; }
.cover-editor__nudge-center {
  grid-area: center;
  font-size: 16px;
  color: #0958ff;
}

.cover-editor__quick-actions {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.cover-editor__position-value {
  font-size: 11px;
  color: #6b7280;
  font-variant-numeric: tabular-nums;
}

.cover-editor__reset {
  flex-shrink: 0;
  padding: 7px 12px;
  border-radius: 8px;
  border: 1px solid #d1d5db;
  background: #ffffff;
  font-size: 12px;
  font-weight: 500;
  color: #374151;
  cursor: pointer;
  transition: border-color 120ms ease, background-color 120ms ease, color 120ms ease;
}

.cover-editor__reset:hover:not(:disabled) {
  border-color: #9ca3af;
  background: #f3f4f6;
  color: #111827;
}

.cover-editor__reset:disabled {
  opacity: 0.45;
  cursor: default;
}

/* До 640px модалка формы ещё во всю ширину экрана и места мало: управление
   встаёт в столбец, а окно уменьшается. Порог совпадает с точкой, где
   модалка становится широкой (sm:max-w-lg) — иначе на 480..640px строка
   управления ломалась бы на две. */
@media (max-width: 640px) {
  /* Окно и управление встают друг под друга: рядом им уже тесно, и
     подписи с ползунком начали бы наползать. Порядок сохраняем —
     сверху окно, под ним управление, как на большом экране. */
  .cover-editor__body {
    flex-direction: column;
    align-items: stretch;
    gap: 12px;
  }

  .cover-editor__controls {
    flex-direction: column;
    align-items: stretch;
  }

  .cover-editor__position {
    justify-content: space-between;
  }

  .cover-editor__viewport {
    /* Те же пропорции 76:124, масштаб 1.4: 76*1.4 = 106.4, 124*1.4 = 173.6. */
    width: 106px;
    height: 128px;
  }
}

/* Совсем узкие экраны: окно ещё меньше, чтобы не упиралось в края. */
@media (max-width: 400px) {
  .cover-editor__stage {
    padding: 10px;
  }

  .cover-editor__viewport {
    /* Пропорции держим те же, масштаб 1.2: 76*1.2 = 91.2, 92*1.2 = 110.4. */
    width: 91px;
    height: 110px;
  }

  .cover-editor__position-value {
    min-width: 0;
  }
}

/* Превью шире модалки на телефоне. Уменьшаем его целиком, а не сжимаем
   содержимое: сжатие поменяло бы перенос строк и высоту карточки, а
   значит и обрезку фото. Масштаб сохраняет карточку 1в1 — она просто
   показывается меньше, как уменьшенный снимок экрана.

   Масштаб 0.75 подобран по самой узкой цели: 369 * 0.75 = 276.75, а это
   меньше 280 — ширины контента модалки на телефоне 360px. На 375px и
   393px остаётся запас. Обёртка получает усечённую высоту, иначе под
   превью осталась бы пустая полоса: высота карточки после масштаба
   составляет примерно 0.75 от исходной. */
@media (max-width: 640px) {
  .cover-preview__stage {
    transform: scale(0.75);
    transform-origin: left top;
  }

  .cover-preview__result {
    /* transform не влияет на разметку: сама обёртка осталась бы во всю
       высоту ленты и под уменьшенной картинкой зияла бы пустая полоса.
       Обрезаем обёртку по размерам после масштаба.

       Высота — для ТРЁХ карточек: 126 (одна карточка) + 10 (зазор) + 126 +
       10 + 126 = 398, после scale(0.75) это 298.5. Подпись лежит вне
       уменьшаемой части, поэтому складываем её с уже уменьшенной лентой,
       а не умножаем целиком: 17 + 4 + 298.5 = 319.5.

       Ширину берём с запасом к 369 * 0.75 = 276.75. Впритык правый край
       карточки (шеврон) срезался бы от одного округления. */
    max-width: 279px;
    max-height: 320px;
    overflow: hidden;
  }
}
/* Ширина карточки ленты при экране 393px и полях по 10px. */
.cover-preview__stage--liquid {
  width: 373px;
  gap: 8px;
}

.cover-preview__stage--liquid > div {
  border-radius: 20px;
}

@media (max-width: 640px) {
  .cover-preview__result--liquid {
    max-width: none;
    max-height: none;
    overflow: visible;
  }

  .cover-preview__stage--liquid {
    transform: none;
    zoom: 0.73;
  }
}
.cover-editor__viewport[data-liquid] {
  width: 128px;
}

.cover-editor__viewport[data-liquid] .cover-editor__canvas {
  right: auto;
  width: 118.75%;
}

@media (max-width: 640px) {
  .cover-editor__viewport[data-liquid] {
    width: 89px;
  }
}

@media (max-width: 400px) {
  .cover-editor__viewport[data-liquid] {
    width: 77px;
  }
}
</style>
