<template>
  <button
    type="button"
    class="crm-bw-toggle"
    :class="{ 'crm-bw-toggle--on': enabled, 'crm-bw-toggle--busy': toggling }"
    :disabled="loading || toggling"
    :aria-pressed="enabled"
    data-test="orders-bad-weather-toggle"
    :title="tooltipText"
    @click="handleToggle"
  >
    <span class="crm-bw-icon" aria-hidden="true">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9">
        <path stroke-linecap="round" stroke-linejoin="round" fill="currentColor" fill-opacity="0.14" d="M6.8 14.5h10a3.5 3.5 0 0 0 .3-6.98 5 5 0 0 0-9.6-1.2A3.7 3.7 0 0 0 6.8 14.5Z" />
        <path stroke-linecap="round" d="M8.5 17.5l-1 3M12.5 17.5l-1 3M16.5 17.5l-1 3" />
      </svg>
    </span>
    <span class="crm-bw-text">Плохая погода</span>
    <span class="crm-bw-switch" aria-hidden="true">
      <span class="crm-bw-knob"></span>
    </span>
  </button>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { $fetch } from '@/utils/http'

const emit = defineEmits<{
  (e: 'toggled', payload: { enabled: boolean; message: string; recalculatedCount: number }): void
  (e: 'error', message: string): void
}>()

const loading = ref(true)
const toggling = ref(false)
const enabled = ref(false)
const preview = ref({ eligible_count: 0, total_discount_byn: 0 })

function formatByn(value: number): string {
  const n = Math.round(Number(value || 0) * 100) / 100
  return Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/\.00$/, '').replace(/(\.\d)0$/, '$1')
}

const tooltipText = computed(() => {
  if (enabled.value) {
    return 'Режим «Плохая погода» включён: автоскидки на новые розничные заказы и промо-экран в приложении. Нажмите, чтобы выключить.'
  }
  return 'Включить режим «Плохая погода»: автоскидки на розничные заказы, пересчёт активных заказов и промо-экран.'
})

async function fetchStatus() {
  try {
    const res = await $fetch<any>('/api/admin/crm/bad-weather')
    enabled.value = Boolean(res?.enabled)
    if (res?.preview) {
      preview.value = {
        eligible_count: Number(res.preview.eligible_count || 0),
        total_discount_byn: Number(res.preview.total_discount_byn || 0),
      }
    }
  } catch {
    // Тихо оставляем выключенным при ошибке загрузки статуса
  } finally {
    loading.value = false
  }
}

async function handleToggle() {
  if (toggling.value) return
  const nextEnabled = !enabled.value

  // Подгрузим свежее превью перед включением, чтобы показать актуальное число заказов
  if (nextEnabled) {
    try {
      const fresh = await $fetch<any>('/api/admin/crm/bad-weather')
      if (fresh?.preview) {
        preview.value = {
          eligible_count: Number(fresh.preview.eligible_count || 0),
          total_discount_byn: Number(fresh.preview.total_discount_byn || 0),
        }
      }
    } catch {
      /* noop */
    }

    const confirmText = preview.value.eligible_count > 0
      ? `Включить режим «Плохая погода»?\n\nАвтоматически пересчитаются активные заказы: ${preview.value.eligible_count} (скидка −${formatByn(preview.value.total_discount_byn)} BYN), и клиентам уйдёт сообщение в Telegram.`
      : 'Включить режим «Плохая погода»?\n\nВсе новые розничные заказы получат скидку, а в приложении откроется промо-экран.'

    if (!window.confirm(confirmText)) return
  }

  toggling.value = true
  try {
    const res = await $fetch<any>('/api/admin/crm/bad-weather/toggle', {
      method: 'POST',
      body: { enabled: nextEnabled },
    })
    enabled.value = Boolean(res?.enabled)
    if (res?.preview) {
      preview.value = {
        eligible_count: Number(res.preview.eligible_count || 0),
        total_discount_byn: Number(res.preview.total_discount_byn || 0),
      }
    }

    const applied = res?.applied
    const storyRes = res?.story_result
    const recalculatedCount = Number(applied?.recalculated_count || 0)
    const parts: string[] = []
    if (nextEnabled) {
      if (recalculatedCount > 0) {
        parts.push(`Плохая погода включена. Пересчитано заказов: ${recalculatedCount} (−${formatByn(applied.total_discount_byn)} BYN), уведомлений: ${applied.notified_count}.`)
      } else {
        parts.push('Плохая погода включена: автоскидки и промо-экран активны.')
      }
      if (storyRes?.published) {
        parts.push('История опубликована в Telegram-канал.')
      } else if (storyRes?.reason === 'already_active') {
        parts.push('Активная история уже есть в канале (дубль не публиковался).')
      } else if (storyRes && storyRes.reason && storyRes.reason !== 'disabled') {
        parts.push(`История не опубликована (${storyRes.reason}).`)
      }
    } else {
      parts.push('Плохая погода выключена. Уже применённые скидки на заказах сохранены.')
      if (storyRes?.deleted) {
        parts.push('История удалена из Telegram-канала.')
      }
    }
    const message = parts.join(' ')

    emit('toggled', { enabled: enabled.value, message, recalculatedCount })
  } catch (err: any) {
    emit('error', err?.data?.message || err?.message || 'Не удалось переключить «Плохую погоду»')
  } finally {
    toggling.value = false
  }
}

onMounted(() => {
  void fetchStatus()
})
</script>

<style scoped>
.crm-bw-toggle {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  height: 36px;
  padding: 0 12px;
  border-radius: 10px;
  border: 1px solid #e2e8f0;
  background: #ffffff;
  color: #334155;
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
  white-space: nowrap;
  transition: background-color 0.16s ease, border-color 0.16s ease, color 0.16s ease, box-shadow 0.16s ease;
}

.crm-bw-toggle:hover:not(:disabled) {
  border-color: #cbd5e1;
  background: #f8fafc;
}

.crm-bw-toggle--on {
  border-color: #ef4444;
  background: #fef2f2;
  color: #b91c1c;
  box-shadow: 0 0 0 2px rgba(239, 68, 68, 0.12);
}

.crm-bw-toggle--on:hover:not(:disabled) {
  background: #fee2e2;
  border-color: #dc2626;
}

.crm-bw-toggle:disabled {
  opacity: 0.65;
  cursor: wait;
}

.crm-bw-icon {
  display: inline-flex;
  width: 17px;
  height: 17px;
  color: #64748b;
  flex-shrink: 0;
}

.crm-bw-toggle--on .crm-bw-icon {
  color: #dc2626;
}

.crm-bw-switch {
  position: relative;
  width: 30px;
  height: 17px;
  border-radius: 999px;
  background: #cbd5e1;
  transition: background-color 0.16s ease;
  flex-shrink: 0;
}

.crm-bw-toggle--on .crm-bw-switch {
  background: #dc2626;
}

.crm-bw-knob {
  position: absolute;
  top: 2px;
  left: 2px;
  width: 13px;
  height: 13px;
  border-radius: 999px;
  background: #ffffff;
  box-shadow: 0 1px 2px rgba(15, 23, 42, 0.25);
  transition: transform 0.16s ease;
}

.crm-bw-toggle--on .crm-bw-knob {
  transform: translateX(13px);
}
</style>
