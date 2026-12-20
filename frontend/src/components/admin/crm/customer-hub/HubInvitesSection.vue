<template>
  <section class="crm-hub-subsection" data-test="customer-hub-invites-section">
    <!-- Пригласивший — одной строкой: кто и когда, рядом действия. -->
    <div class="crm-hub-inviter-line">
      <p class="crm-hub-inviter-text" data-test="customer-hub-inviter-line">
        <template v-if="hub.inviter">
          <span class="crm-hub-inviter-label">Пригласил</span>
          <strong>{{ hub.inviter.username ? `@${hub.inviter.username}` : (inviterName || 'username не указан') }}</strong>
          <span v-if="invitedAt" class="crm-hub-inviter-date">· {{ invitedAt }}</span>
          <span v-if="hub.inviter.is_invite_banned" class="crm-hub-plate crm-hub-plate--danger">Приглашения запрещены</span>
        </template>
        <span v-else class="crm-note-hint">Пригласивший не указан</span>
      </p>
      <button
        type="button"
        class="crm-hub-btn"
        :disabled="disabled"
        data-test="customer-hub-inviter"
        @click="$emit('toggle-inviter')"
      >
        {{ hub.inviter ? (inviterExpanded ? 'Скрыть' : 'Действия') : 'Найти пригласившего' }}
      </button>
    </div>

    <div
      v-if="hub.inviter && inviterExpanded"
      class="crm-hub-inviter"
      data-test="customer-hub-inviter-panel"
    >
      <div class="crm-hub-inviter-identity">
        <div>
          <strong>{{ inviterName || 'Пригласивший' }}</strong>
          <span>@{{ hub.inviter.username || 'username не указан' }}</span>
        </div>
      </div>
      <p class="crm-note-hint">Действия ниже относятся к пригласившему, не к этому клиенту.</p>
      <div class="crm-hub-inviter-actions">
        <button type="button" :disabled="disabled || !hub.inviter?.username" @click="$emit('inviter-action', 'copy')">Скопировать username</button>
        <button type="button" :disabled="disabled || !hub.inviter?.customer_id" @click="$emit('inviter-action', 'message')">Написать</button>
        <button type="button" :disabled="disabled" @click="$emit('inviter-action', 'block')">Заблокировать</button>
        <button
          v-if="!hub.inviter?.is_invite_banned"
          type="button"
          class="crm-hub-inviter-danger"
          :disabled="disabled"
          @click="$emit('inviter-action', 'invite-ban')"
        >Запретить приглашать</button>
        <button
          v-else
          type="button"
          :disabled="disabled || !hub.inviter?.invite_ban_id"
          @click="$emit('inviter-action', 'remove-ban')"
        >Разрешить приглашать</button>
      </div>
    </div>

    <!-- Список приглашённых этим клиентом рефералов -->
    <div v-if="referrals.length" class="crm-hub-referrals-block" data-test="customer-hub-referrals-list">
      <div class="crm-hub-referrals-head">
        <span>Приглашённые клиенты ({{ referrals.length }})</span>
        <button type="button" class="crm-hub-btn" @click="referralsExpanded = !referralsExpanded">
          {{ referralsExpanded ? 'Свернуть' : 'Показать' }}
        </button>
      </div>
      <ul v-if="referralsExpanded" class="crm-hub-referrals-list">
        <li v-for="refItem in referrals" :key="refItem.customer_id" class="crm-hub-referral-row">
          <div class="crm-hub-referral-main">
            <button
              v-if="refItem.telegram_username || refItem.telegram_id"
              type="button"
              class="crm-hub-referral-link"
              @click="$emit('open-customer', refItem.telegram_username || refItem.telegram_id || '')"
            >
              {{ refItem.name }}
            </button>
            <strong v-else>{{ refItem.name }}</strong>
            <span class="crm-hub-referral-progress">
              <template v-if="refItem.reward_status === 'legacy'">
                Историческая связь
              </template>
              <template v-else>
                {{ formatByn(refItem.completed_amount_minor) }} / {{ formatByn(refItem.required_amount_minor) }} BYN ·
                {{ formatByn(refItem.reward_minor) }} BYN
              </template>
            </span>
          </div>
          <span
            class="crm-hub-plate"
            :class="
              refItem.reward_status === 'rewarded'
                ? 'crm-hub-plate--ok'
                : refItem.reward_status === 'legacy'
                  ? ''
                  : 'crm-hub-plate--warn'
            "
          >
            {{
              refItem.reward_status === 'rewarded'
                ? 'Начислено'
                : refItem.reward_status === 'legacy'
                  ? 'Ранее'
                  : 'В процессе'
            }}
          </span>
        </li>
      </ul>
    </div>

    <!-- Индивидуальные реферальные условия -->
    <div v-if="hub.customer && hub.referral_program" class="crm-hub-referral-terms" data-test="customer-hub-referral-terms">
      <div class="crm-hub-referrals-head">
        <span>
          Условия для будущих рефералов:
          <strong>
            {{ formatByn(hub.referral_program.effective_terms.required_amount_minor) }} BYN /
            {{ formatByn(hub.referral_program.effective_terms.reward_minor) }} BYN
          </strong>
          ({{ hub.referral_program.effective_terms.conditions_source === 'custom' ? 'индивидуальные' : 'общие' }})
        </span>
        <button type="button" class="crm-hub-btn" :disabled="disabled" @click="termsExpanded = !termsExpanded">
          {{ termsExpanded ? 'Скрыть' : 'Настроить' }}
        </button>
      </div>
      <form v-if="termsExpanded" class="crm-hub-terms-form" @submit.prevent="saveCustomTerms">
        <div class="crm-hub-terms-grid">
          <label>
            Сумма покупок, BYN
            <input v-model="customOrdersInput" type="number" min="0.01" step="0.01" placeholder="Общие" :disabled="savingTerms" />
          </label>
          <label>
            Кэшбэк, BYN
            <input v-model="customRewardBynInput" type="number" min="0.01" step="0.01" placeholder="Общие" :disabled="savingTerms" />
          </label>
        </div>
        <p class="crm-note-hint">Изменение применяется только к будущим рефералам этого клиента.</p>
        <p v-if="termsError" class="crm-note-error" role="alert">{{ termsError }}</p>
        <div class="crm-hub-terms-actions">
          <button type="submit" class="crm-hub-btn crm-hub-btn--primary" :disabled="savingTerms">
            {{ savingTerms ? 'Сохраняем…' : 'Сохранить' }}
          </button>
          <button
            v-if="hub.referral_program.effective_terms.conditions_source === 'custom'"
            type="button"
            class="crm-hub-btn"
            :disabled="savingTerms"
            @click="resetCustomTerms"
          >
            Сбросить к общим
          </button>
        </div>
      </form>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { hubErrorText, updateCustomerReferralTerms, type CustomerHubData } from '@/utils/crmCustomerHubApi'
import type { HubInviterAction } from '../CustomerHubModal.vue'
import { formatHubDate } from './hubFormat'

const props = defineProps<{
  hub: CustomerHubData
  busy: boolean
  disabled: boolean
  inviterExpanded: boolean
}>()
const emit = defineEmits<{
  (e: 'inviter-action', action: HubInviterAction): void
  (e: 'toggle-inviter'): void
  (e: 'open-customer', query: string): void
  (e: 'referral-terms-updated'): void
}>()

const inviterName = computed(() =>
  [props.hub.inviter?.first_name, props.hub.inviter?.last_name].filter(Boolean).join(' '),
)
const invitedAt = computed(() => formatHubDate(props.hub.inviter?.invited_at, false))
const referrals = computed(() => props.hub.referral_program?.referrals ?? [])
const referralsExpanded = ref(false)
const termsExpanded = ref(false)
const customOrdersInput = ref('')
const customRewardBynInput = ref('')
const savingTerms = ref(false)
const termsError = ref('')

watch(
  () => props.hub.referral_program,
  (rp) => {
    customOrdersInput.value =
      rp?.custom_terms?.required_amount_minor != null ? String(rp.custom_terms.required_amount_minor / 100) : ''
    customRewardBynInput.value =
      rp?.custom_terms?.reward_minor != null ? String(rp.custom_terms.reward_minor / 100) : ''
    termsError.value = ''
  },
  { immediate: true },
)

function formatByn(minor?: number | null): string {
  const val = Number(minor || 0) / 100
  return Number.isInteger(val) ? String(val) : val.toFixed(2)
}

async function saveCustomTerms() {
  if (!props.hub.customer?.id || savingTerms.value) return
  termsError.value = ''
  const reqAmountMinor = customOrdersInput.value.trim() ? Math.round(Number(customOrdersInput.value) * 100) : null
  const rewardMinor = customRewardBynInput.value.trim() ? Math.round(Number(customRewardBynInput.value) * 100) : null
  if (reqAmountMinor !== null && (!Number.isInteger(reqAmountMinor) || reqAmountMinor <= 0)) {
    termsError.value = 'Сумма покупок должна быть больше 0'
    return
  }
  if (rewardMinor !== null && (!Number.isInteger(rewardMinor) || rewardMinor <= 0)) {
    termsError.value = 'Сумма кэшбэка должна быть больше 0'
    return
  }
  savingTerms.value = true
  try {
    await updateCustomerReferralTerms(props.hub.customer.id, {
      required_amount_minor: reqAmountMinor,
      reward_minor: rewardMinor,
    })
    termsExpanded.value = false
    emit('referral-terms-updated')
  } catch (err) {
    termsError.value = hubErrorText(err, 'Не удалось сохранить условия')
  } finally {
    savingTerms.value = false
  }
}

async function resetCustomTerms() {
  if (!props.hub.customer?.id || savingTerms.value) return
  savingTerms.value = true
  termsError.value = ''
  try {
    await updateCustomerReferralTerms(props.hub.customer.id, {
      required_amount_minor: null,
      reward_minor: null,
    })
    termsExpanded.value = false
    emit('referral-terms-updated')
  } catch (err) {
    termsError.value = hubErrorText(err, 'Не удалось сбросить условия')
  } finally {
    savingTerms.value = false
  }
}

</script>
