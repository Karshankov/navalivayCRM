<template>
  <section
    v-if="lots.length > 0"
    class="lots-promo-section"
    aria-label="Акции и лоты"
  >
    <div class="lots-carousel-wrap">
      <button
        v-if="lots.length > 1 && canScrollLeft"
        type="button"
        class="lots-nav-arrow lots-nav-arrow--left"
        aria-label="Предыдущий лот"
        @click="scrollByCard(-1)"
      >
        ‹
      </button>

      <div
        ref="carouselRef"
        class="lots-carousel"
        @scroll.passive="handleScroll"
      >
        <article
          v-for="lot in lots"
          :key="lot.id"
          class="lot-deal"
          :class="themeClass(lot)"
          :style="themeStyle(lot)"
          @click="$emit('select', lot)"
        >
          <div class="lot-ribbon" aria-hidden="true"></div>
          <div class="lot-shine" aria-hidden="true"></div>

          <div class="lot-copy">
            <span v-if="lot.kicker" class="lot-kicker">{{ lot.kicker }}</span>
            <h3 class="lot-title">
              <template v-for="(line, idx) in splitLines(lot.title)" :key="idx">
                <br v-if="idx > 0" />
                {{ line }}
              </template>
            </h3>
            <p v-if="lot.description" class="lot-desc">{{ lot.description }}</p>
            <div
              v-if="lot.pricing_mode === 'fixed' && lot.old_price && lot.fixed_price !== null && lot.old_price > lot.fixed_price"
              class="lot-savings-row"
            >
              <span class="lot-old-price">{{ formatPrice(lot.old_price) }} <small>BYN</small></span>
              <span class="lot-savings-tag">−{{ formatPrice(lot.old_price - lot.fixed_price) }} BYN</span>
            </div>
          </div>

          <div class="lot-footer" :class="{ 'lot-footer--action': lot.pricing_mode === 'dynamic' }">
            <button
              v-if="lot.pricing_mode === 'fixed' && lot.fixed_price !== null"
              type="button"
              class="lot-cta lot-cta--price"
              @click.stop="$emit('select', lot)"
            >
              <span class="lot-cta-label">{{ lot.cta_label || 'Собрать' }}</span>
              <span class="lot-cta-price">
                {{ formatPrice(lot.fixed_price) }} <small>BYN</small>
              </span>
            </button>

            <button
              v-else-if="lot.pricing_mode === 'discount_rub' && lot.discount_rub"
              type="button"
              class="lot-cta lot-cta--price"
              @click.stop="$emit('select', lot)"
            >
              <span class="lot-cta-label">{{ lot.cta_label || 'Собрать' }}</span>
              <span class="lot-cta-price">
                −{{ formatPrice(lot.discount_rub) }} <small>BYN</small>
              </span>
            </button>

            <button
              v-else
              type="button"
              class="lot-cta"
              @click.stop="$emit('select', lot)"
            >
              <span>{{ lot.cta_label || 'Собрать' }}</span>
              <span class="lot-cta-arrow" aria-hidden="true">→</span>
            </button>
          </div>

          <div class="lot-art" aria-hidden="true">
            <img
              v-if="lot.image_url"
              :src="lot.image_url"
              :alt="lot.title"
              :style="artImageStyle(lot)"
              loading="eager"
              decoding="async"
            />
            <div v-else class="lot-art-fallback">
              <svg width="44" height="44" viewBox="0 0 24 24" fill="none">
                <path
                  d="M12 3l8 4.5v9L12 21l-8-4.5v-9L12 3z"
                  stroke="currentColor"
                  stroke-width="1.6"
                  stroke-linejoin="round"
                />
                <path d="M12 12l8-4.5M12 12v9M12 12L4 7.5" stroke="currentColor" stroke-width="1.6" />
              </svg>
            </div>
          </div>
        </article>
      </div>

      <button
        v-if="lots.length > 1 && canScrollRight"
        type="button"
        class="lots-nav-arrow lots-nav-arrow--right"
        aria-label="Следующий лот"
        @click="scrollByCard(1)"
      >
        ›
      </button>
    </div>

    <!-- Индикатор страниц при 2+ лотах (удобно видеть все 5+ лотов и перелистывать) -->
    <div v-if="lots.length > 1" class="lots-dots" role="tablist" aria-label="Навигация по лотам">
      <button
        v-for="(lot, idx) in lots"
        :key="lot.id"
        type="button"
        class="lots-dot"
        :class="{ 'lots-dot--active': idx === activeIndex }"
        :aria-label="`Показать лот ${idx + 1}: ${lot.title.replace(/\n/g, ' ')}`"
        :aria-selected="idx === activeIndex"
        role="tab"
        @click="scrollToIndex(idx)"
      />
    </div>
  </section>
</template>

<script setup lang="ts">
import { nextTick, onMounted, ref, watch } from 'vue'
import type { PublicLot } from '@/stores/lots'

const props = defineProps<{
  lots: PublicLot[]
}>()

defineEmits<{
  (e: 'select', lot: PublicLot): void
}>()

const carouselRef = ref<HTMLElement | null>(null)
const activeIndex = ref(0)
const canScrollLeft = ref(false)
const canScrollRight = ref(false)

function updateScrollState() {
  const el = carouselRef.value
  if (!el) return
  const maxScroll = Math.max(0, el.scrollWidth - el.clientWidth)
  canScrollLeft.value = el.scrollLeft > 8
  canScrollRight.value = el.scrollLeft < maxScroll - 8

  const cards = Array.from(el.querySelectorAll<HTMLElement>('.lot-deal'))
  if (!cards.length) return
  const padLeft = 16
  let closestIdx = 0
  let minDiff = Infinity
  cards.forEach((card, idx) => {
    const diff = Math.abs(card.offsetLeft - padLeft - el.scrollLeft)
    if (diff < minDiff) {
      minDiff = diff
      closestIdx = idx
    }
  })
  activeIndex.value = closestIdx
}

function handleScroll() {
  updateScrollState()
}

function scrollToIndex(idx: number) {
  const el = carouselRef.value
  if (!el) return
  const cards = el.querySelectorAll<HTMLElement>('.lot-deal')
  const target = cards[idx]
  if (!target) return
  el.scrollTo({
    left: Math.max(0, target.offsetLeft - 16),
    behavior: 'smooth',
  })
}

function scrollByCard(delta: -1 | 1) {
  const nextIdx = Math.max(0, Math.min(props.lots.length - 1, activeIndex.value + delta))
  scrollToIndex(nextIdx)
}

onMounted(() => {
  nextTick(updateScrollState)
})

watch(
  () => props.lots.length,
  () => {
    nextTick(updateScrollState)
  },
)

const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/

function parseHexRgb(hex: string): [number, number, number] {
  const clean = hex.slice(1)
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ]
}

function shiftRgb(rgb: [number, number, number], factor: number): string {
  const [r, g, b] = rgb
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)))
  if (factor >= 0) {
    return `rgb(${clamp(r + (255 - r) * factor)}, ${clamp(g + (255 - g) * factor)}, ${clamp(b + (255 - b) * factor)})`
  }
  const f = 1 + factor
  return `rgb(${clamp(r * f)}, ${clamp(g * f)}, ${clamp(b * f)})`
}

function themeClass(lot: PublicLot) {
  if (lot.theme === 'blue') return 'lot-deal--blue'
  if (lot.theme === 'graphite') return 'lot-deal--graphite'
  if (HEX_COLOR_RE.test(String(lot.theme || ''))) return 'lot-deal--custom'
  return 'lot-deal--red'
}

function themeStyle(lot: PublicLot): Record<string, string> | undefined {
  const raw = String(lot.theme || '')
  if (!HEX_COLOR_RE.test(raw)) return undefined
  const rgb = parseHexRgb(raw)
  const [r, g, b] = rgb
  return {
    '--lot-accent': raw,
    '--lot-accent-light': shiftRgb(rgb, 0.22),
    '--lot-accent-dark': shiftRgb(rgb, -0.22),
    '--lot-accent-soft': `rgba(${r}, ${g}, ${b}, 0.11)`,
    '--lot-accent-glow': `rgba(${r}, ${g}, ${b}, 0.2)`,
  }
}

function artImageStyle(lot: PublicLot): Record<string, string> | undefined {
  const scale = Number(lot.image_scale ?? 1)
  const ox = Number(lot.image_offset_x ?? 0)
  const oy = Number(lot.image_offset_y ?? 0)
  if (scale === 1 && ox === 0 && oy === 0) return undefined
  return {
    transform: `translate(${ox}px, ${oy}px) scale(${scale})`,
    transformOrigin: 'center center',
  }
}

function splitLines(text: string): string[] {
  return String(text || '').split('\n').filter(Boolean)
}

function formatPrice(val: number): string {
  const num = Number(val || 0)
  return Number.isInteger(num) ? String(num) : num.toFixed(2).replace(/\.00$/, '')
}
</script>

<style scoped>
.lots-promo-section {
  position: relative;
  margin: 0 -16px 8px;
  padding: 2px 0 4px;
  overflow: hidden;
  --lot-card-width: min(86vw, 368px);
  --lot-edge: 16px;
  --lot-pad: 15px;
}

.lots-carousel-wrap {
  position: relative;
}

.lots-carousel {
  display: flex;
  flex-wrap: nowrap;
  gap: 10px;
  align-items: stretch;
  overflow-x: auto;
  overflow-y: hidden;
  scroll-snap-type: x mandatory;
  overscroll-behavior-x: contain;
  -webkit-overflow-scrolling: touch;
  touch-action: pan-x pan-y;
  scrollbar-width: none;
  padding: 2px max(var(--lot-edge), calc(100% - var(--lot-card-width) - var(--lot-edge))) 8px var(--lot-edge);
  scroll-padding-left: var(--lot-edge);
  scroll-behavior: smooth;
}

.lots-carousel::-webkit-scrollbar {
  display: none;
}

.lots-nav-arrow {
  display: none;
}

@media (hover: hover) and (pointer: fine) {
  .lots-nav-arrow {
    position: absolute;
    top: 50%;
    transform: translateY(-50%);
    z-index: 12;
    width: 32px;
    height: 32px;
    border-radius: 50%;
    border: 1px solid rgba(15, 23, 42, 0.08);
    background: rgba(255, 255, 255, 0.92);
    color: #1f2430;
    font-size: 20px;
    line-height: 1;
    display: grid;
    place-items: center;
    cursor: pointer;
    box-shadow: 0 4px 12px rgba(15, 23, 42, 0.12);
    transition: transform 0.15s ease, background 0.15s ease;
  }
  .lots-nav-arrow:hover {
    background: #ffffff;
    transform: translateY(-50%) scale(1.06);
  }
  .lots-nav-arrow--left { left: 6px; }
  .lots-nav-arrow--right { right: 6px; }
}

.lots-dots {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  padding: 2px 0 4px;
}

.lots-dot {
  border: 0;
  padding: 0;
  width: 6px;
  height: 6px;
  border-radius: 999px;
  background: rgba(23, 24, 30, 0.16);
  cursor: pointer;
  transition: width 0.22s ease, background 0.22s ease;
}

.lots-dot--active {
  width: 18px;
  background: #ed1729;
}

.lot-deal {
  position: relative;
  flex: 0 0 var(--lot-card-width);
  min-height: 188px;
  padding: var(--lot-pad);
  scroll-snap-align: start;
  scroll-snap-stop: always;
  border-radius: 25px;
  background: #ffffff;
  overflow: hidden;
  box-shadow: 0 9px 24px rgba(30, 34, 43, 0.055), inset 0 0 0 1px rgba(25, 28, 34, 0.025);
  isolation: isolate;
  display: grid;
  column-gap: 9px;
  row-gap: 7px;
  grid-template-columns: minmax(0, 1fr) minmax(0, 43%);
  grid-template-rows: minmax(min-content, 1fr) auto;
  grid-template-areas:
    'copy art'
    'footer art';
  align-items: start;
  font-family: 'Montserrat', -apple-system, BlinkMacSystemFont, sans-serif;
  color: #131419;
  cursor: pointer;
  transition: transform 0.16s ease;
}

.lot-deal:active {
  transform: scale(0.988);
}

.lot-deal::before {
  content: '';
  position: absolute;
  inset: 0;
  z-index: -1;
  background:
    radial-gradient(circle at 91% 11%, rgba(255, 29, 53, 0.15), transparent 34%),
    radial-gradient(circle at 90% 100%, rgba(42, 102, 255, 0.1), transparent 39%);
}

.lot-deal--blue::before {
  background:
    radial-gradient(circle at 91% 11%, rgba(31, 101, 255, 0.19), transparent 35%),
    radial-gradient(circle at 88% 100%, rgba(255, 32, 55, 0.09), transparent 42%);
}

.lot-deal--graphite::before {
  background:
    radial-gradient(circle at 90% 12%, rgba(40, 42, 49, 0.12), transparent 35%),
    radial-gradient(circle at 91% 100%, rgba(42, 102, 255, 0.12), transparent 42%);
}

.lot-deal--custom::before {
  background:
    radial-gradient(circle at 91% 11%, var(--lot-accent-glow, rgba(237, 23, 41, 0.18)), transparent 36%),
    radial-gradient(circle at 88% 100%, var(--lot-accent-soft, rgba(237, 23, 41, 0.1)), transparent 42%);
}

.lot-ribbon {
  position: absolute;
  top: -46px;
  right: -30px;
  width: 172px;
  height: 97px;
  border-radius: 0 0 0 68px;
  background: linear-gradient(135deg, #ff3148, #e71931 58%, #c4001b);
  transform: rotate(-8deg);
  opacity: 0.97;
  pointer-events: none;
}

.lot-deal--blue .lot-ribbon {
  background: linear-gradient(135deg, #3b7eff, #155be9 58%, #0b3fc2);
}

.lot-deal--graphite .lot-ribbon {
  background: linear-gradient(135deg, #484a52, #24262c 60%, #121419);
}

.lot-deal--custom .lot-ribbon {
  background: linear-gradient(
    135deg,
    var(--lot-accent-light, #ff3148),
    var(--lot-accent, #e71931) 58%,
    var(--lot-accent-dark, #c4001b)
  );
}

.lot-shine {
  position: absolute;
  top: -30%;
  bottom: -30%;
  left: -55%;
  width: 30%;
  background: linear-gradient(90deg, transparent, rgba(255, 255, 255, 0.48), transparent);
  transform: skewX(-18deg);
  animation: lot-shine 5s ease-in-out infinite;
  pointer-events: none;
  z-index: 4;
}

.lot-copy {
  grid-area: copy;
  position: relative;
  min-width: 0;
  z-index: 3;
  align-self: start;
}

.lot-kicker {
  display: inline-flex;
  padding: 4px 7px;
  border-radius: 999px;
  background: #fff0f2;
  color: #de1930;
  font-size: 8.5px;
  line-height: 1.15;
  letter-spacing: 0.015em;
  font-weight: 800;
  max-width: 100%;
  text-transform: uppercase;
}

.lot-deal--blue .lot-kicker {
  background: #eaf1ff;
  color: #185ce8;
}

.lot-deal--graphite .lot-kicker {
  background: #eff0f2;
  color: #30333a;
}

.lot-deal--custom .lot-kicker {
  background: var(--lot-accent-soft, #fff0f2);
  color: var(--lot-accent-dark, #de1930);
}

.lot-title {
  margin: 7px 0 5px;
  font-size: 19px;
  line-height: 1.1;
  letter-spacing: -0.55px;
  font-weight: 800;
  color: #131419;
  overflow-wrap: break-word;
}

.lot-desc {
  margin: 0;
  font-size: 10.5px;
  line-height: 1.36;
  font-weight: 600;
  color: #6b7280;
  overflow-wrap: break-word;
}

.lot-savings-row {
  display: flex;
  align-items: baseline;
  gap: 6px;
  margin-top: 6px;
}

.lot-old-price {
  font-size: 11px;
  font-weight: 700;
  color: #777e8a;
  position: relative;
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
}

.lot-old-price small {
  font-size: 0.78em;
}

.lot-old-price::after {
  content: '';
  position: absolute;
  left: -1px;
  right: -1px;
  top: 50%;
  height: 1.5px;
  background: #d93649;
  border-radius: 2px;
  transform: rotate(-7deg);
}

.lot-savings-tag {
  font-size: 9.5px;
  font-weight: 700;
  color: #d92139;
}

.lot-footer {
  grid-area: footer;
  position: relative;
  min-width: 0;
  z-index: 6;
  align-self: end;
  display: grid;
  justify-items: start;
  gap: 6px;
}

.lot-cta {
  border: 0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 7px;
  min-height: 36px;
  width: max-content;
  max-width: 100%;
  padding: 0 12px;
  border-radius: 11px;
  background: linear-gradient(135deg, #fb3848, #ed1729 60%, #d81022);
  color: #ffffff;
  font-family: inherit;
  font-size: 11px;
  font-weight: 800;
  line-height: 1.12;
  box-shadow: 0 6px 15px rgba(237, 23, 41, 0.16);
  cursor: pointer;
  user-select: none;
  transition: transform 0.15s ease;
}

.lot-cta:active {
  transform: scale(0.965);
}

.lot-deal--blue .lot-cta {
  background: linear-gradient(135deg, #347aff, #155be9 60%, #0c43c8);
  box-shadow: 0 6px 15px rgba(21, 91, 233, 0.17);
}

.lot-deal--graphite .lot-cta {
  background: linear-gradient(145deg, #454751, #292b32 62%, #24262b);
  box-shadow: 0 5px 12px rgba(32, 34, 40, 0.12);
}

.lot-deal--custom .lot-cta {
  background: linear-gradient(
    135deg,
    var(--lot-accent-light, #fb3848),
    var(--lot-accent, #ed1729) 60%,
    var(--lot-accent-dark, #d81022)
  );
  box-shadow: 0 6px 15px var(--lot-accent-glow, rgba(237, 23, 41, 0.16));
}

.lot-cta-arrow {
  font-size: 13px;
  font-weight: 700;
}

.lot-cta--price {
  gap: 0;
  height: 36px;
  padding: 0 10px 0 11px;
  white-space: nowrap;
  box-shadow: 0 4px 11px rgba(32, 34, 40, 0.12);
}

.lot-cta-label {
  font-size: 11px;
  font-weight: 700;
  line-height: 1.15;
  letter-spacing: -0.12px;
}

.lot-cta-price {
  display: inline-flex;
  align-items: baseline;
  gap: 3px;
  padding-left: 9px;
  margin-left: 9px;
  border-left: 1px solid rgba(255, 255, 255, 0.31);
  font-size: 16px;
  line-height: 1.05;
  font-weight: 800;
  letter-spacing: -0.35px;
  font-variant-numeric: tabular-nums;
}

.lot-cta-price small {
  font-size: 9px;
  font-weight: 700;
  letter-spacing: 0;
}

.lot-art {
  grid-area: art;
  position: relative;
  width: 100%;
  height: 100%;
  max-height: 152px;
  min-width: 0;
  min-height: 0;
  align-self: center;
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 1;
  pointer-events: none;
  animation: lot-float 3.8s ease-in-out infinite;
}

.lot-art img {
  max-width: 100%;
  max-height: 100%;
  width: 100%;
  height: 100%;
  object-fit: contain;
  object-position: center center;
  filter: drop-shadow(0 8px 9px rgba(20, 22, 28, 0.12));
}

.lot-art-fallback {
  width: 78px;
  height: 78px;
  border-radius: 22px;
  background: rgba(25, 28, 34, 0.05);
  color: rgba(25, 28, 34, 0.35);
  display: grid;
  place-items: center;
}

@keyframes lot-float {
  0%, 100% { transform: translateY(0); }
  50% { transform: translateY(-3px); }
}

@keyframes lot-shine {
  0%, 74% { left: -55%; opacity: 0; }
  84% { opacity: 0.75; }
  100% { left: 125%; opacity: 0; }
}

@media (max-width: 380px) {
  .lots-promo-section {
    --lot-card-width: 88vw;
    --lot-edge: 12px;
    --lot-pad: 13px;
  }
  .lot-deal {
    column-gap: 8px;
  }
  .lot-title {
    font-size: 17.5px;
    letter-spacing: -0.45px;
  }
  .lot-desc {
    font-size: 10px;
  }
  .lot-kicker {
    font-size: 8px;
    padding: 4px 6px;
  }
  .lot-cta {
    font-size: 10.5px;
    height: 35px;
    min-height: 35px;
    padding: 0 10px;
  }
  .lot-cta--price {
    padding: 0 8px;
  }
  .lot-cta-label {
    font-size: 10px;
  }
  .lot-cta-price {
    padding-left: 7px;
    margin-left: 7px;
    font-size: 15px;
  }
  .lot-cta-price small {
    font-size: 8px;
  }
  .lot-ribbon {
    width: 153px;
    height: 90px;
    top: -43px;
    right: -29px;
  }
}

@media (prefers-reduced-motion: reduce) {
  .lots-carousel { scroll-behavior: auto; }
  .lot-art, .lot-shine { animation: none; }
  .lot-cta, .lot-deal { transition: none; }
}
</style>
