<script setup lang="ts">
import { computed, nextTick, ref, watch } from "vue";
import { shareReferralInvite } from "@/utils/referralShare";
import { useUserStore, type ReferralOverview } from "@/stores/user";

const props = defineProps<{
  open: boolean;
  initialCannotInviteReason?: string | null;
}>();

const emit = defineEmits<{
  close: [];
}>();

const userStore = useUserStore();
const panel = ref<HTMLElement | null>(null);
const referralData = ref<ReferralOverview | null>(null);
const inviteLinkUrl = ref("");
const invitePreparedMessageId = ref<string | null>(null);
const inviteShareText = ref<string | null>(null);
const inviteLinkLoading = ref(false);
const inviteLinkError = ref("");
const inviteCannotInviteReason = ref<string | null>(null);

async function loadReferralTermsIfNeeded() {
  if (referralData.value) return;
  try {
    referralData.value = await userStore.fetchReferralOverview();
  } catch {
    // fallback текст сработает без данных условий
  }
}

async function generateFreshInviteLink(options: { silent?: boolean } = {}) {
  if (!options.silent) {
    inviteLinkLoading.value = true;
    inviteLinkUrl.value = "";
    invitePreparedMessageId.value = null;
    inviteShareText.value = null;
  }
  inviteLinkError.value = "";
  inviteCannotInviteReason.value = null;
  try {
    const res = await userStore.createReferralInviteLink();
    inviteLinkUrl.value = res.url;
    invitePreparedMessageId.value = res.prepared_message_id ?? null;
    inviteShareText.value = res.share_text ?? null;
  } catch (err: any) {
    const code = err?.code;
    if (["program_disabled", "no_issued_order", "invite_banned", "customer_blocked"].includes(code)) {
      inviteCannotInviteReason.value = code;
    } else if (!options.silent) {
      inviteLinkError.value = err?.message || "Не удалось создать ссылку";
    }
  } finally {
    if (!options.silent) {
      inviteLinkLoading.value = false;
    }
  }
}

function handleShareInviteLink() {
  const url = inviteLinkUrl.value;
  if (!url) return;
  shareReferralInvite(
    {
      url,
      prepared_message_id: invitePreparedMessageId.value,
      share_text: inviteShareText.value,
    },
    () => {
      // Сразу под капотом меняем одноразовую ссылку на новую.
      void generateFreshInviteLink({ silent: true });
    },
  );
}

function formatByn(minor?: number | null): string {
  const val = Number(minor || 0) / 100;
  return val.toLocaleString("ru-RU", { minimumFractionDigits: 0, maximumFractionDigits: 2 });
}

function formatOrdersCount(count: number): string {
  const abs = Math.abs(Math.trunc(count));
  const mod100 = abs % 100;
  const mod10 = abs % 10;
  if (mod100 >= 11 && mod100 <= 19) return `${abs} заказов`;
  if (mod10 === 1) return `${abs} заказ`;
  if (mod10 >= 2 && mod10 <= 4) return `${abs} заказа`;
  return `${abs} заказов`;
}

const cannotInviteText = computed(() => {
  switch (inviteCannotInviteReason.value) {
    case "program_disabled":
      return "Реферальная программа временно приостановлена.";
    case "no_issued_order":
      return "Приглашать друзей можно после первого выданного заказа.";
    case "invite_banned":
    case "customer_blocked":
      return "Вы не можете приглашать друзей";
    default:
      return "";
  }
});

function handleKeydown(event: KeyboardEvent) {
  if (event.key === "Escape") {
    event.preventDefault();
    emit("close");
  }
}

watch(
  () => props.open,
  async (isOpen) => {
    if (!isOpen) return;
    if (props.initialCannotInviteReason) {
      inviteCannotInviteReason.value = props.initialCannotInviteReason;
      inviteLinkError.value = "";
      inviteLinkLoading.value = false;
    } else {
      void generateFreshInviteLink();
      void loadReferralTermsIfNeeded();
    }
    await nextTick();
    panel.value?.focus({ preventScroll: true });
  },
);
</script>

<template>
  <Teleport to="body">
    <Transition name="profile-sheet" :duration="400">
      <div v-if="open" class="sheet-shell profile-safe-area sheet-shell--invite">
        <div class="sheet-mask" aria-hidden="true" @click="emit('close')"></div>
        <section
          ref="panel"
          class="sheet-panel"
          role="dialog"
          aria-modal="true"
          aria-labelledby="launch-invite-sheet-title"
          tabindex="-1"
          @keydown="handleKeydown"
        >
          <div class="sheet-grip" aria-hidden="true"><i></i></div>

          <header class="sheet-head">
            <h2 id="launch-invite-sheet-title">Пригласить друга</h2>
            <button type="button" class="sheet-close" aria-label="Закрыть" @click="emit('close')">×</button>
          </header>

          <div class="invite-content">
            <div class="invite-card">
              <div class="invite-plane" aria-hidden="true">
                <svg viewBox="0 0 88 76" fill="none">
                  <defs>
                    <linearGradient id="launch-inv-plane-top" x1="12" y1="10" x2="78" y2="38" gradientUnits="userSpaceOnUse">
                      <stop offset="0%" stop-color="#ff3b3b" />
                      <stop offset="100%" stop-color="#d80808" />
                    </linearGradient>
                    <linearGradient id="launch-inv-plane-side" x1="28" y1="30" x2="64" y2="58" gradientUnits="userSpaceOnUse">
                      <stop offset="0%" stop-color="#b80000" />
                      <stop offset="100%" stop-color="#7a0000" />
                    </linearGradient>
                    <radialGradient id="launch-inv-plane-shadow" cx="0.5" cy="0.5" r="0.5">
                      <stop offset="0%" stop-color="#000000" stop-opacity="0.16" />
                      <stop offset="100%" stop-color="#000000" stop-opacity="0" />
                    </radialGradient>
                  </defs>
                  <ellipse cx="44" cy="67" rx="22" ry="4.5" fill="url(#launch-inv-plane-shadow)" />
                  <path d="M74 10 10 34l22 8 42-32Z" fill="url(#launch-inv-plane-top)" />
                  <path d="M74 10 32 42l5 16 11-11 16 10L74 10Z" fill="url(#launch-inv-plane-side)" />
                  <path d="M74 10 48 47l16 10L74 10Z" fill="url(#launch-inv-plane-top)" />
                  <path d="m32 42 5 16 11-11-16-5Z" fill="#630000" />
                </svg>
              </div>
              <h3 class="invite-title">Вход по приглашению</h3>
              <template v-if="inviteCannotInviteReason">
                <p class="invite-desc">{{ cannotInviteText }}</p>
              </template>
              <template v-else-if="inviteLinkLoading && !inviteLinkUrl">
                <p class="invite-desc">Проверяем доступ и создаём ссылку…</p>
              </template>
              <template v-else-if="inviteLinkError && !inviteLinkUrl">
                <p class="invite-desc">{{ inviteLinkError }}</p>
                <button type="button" class="invite-share" :disabled="inviteLinkLoading" @click="generateFreshInviteLink()">
                  Попробовать снова
                </button>
              </template>
              <template v-else>
                <p v-if="referralData?.terms" class="invite-desc">
                  Друг сразу попадёт в приложение, а вы получите
                  <strong>{{ formatByn(referralData.terms.reward_minor) }} BYN</strong>
                  на баланс кэшбэка, как только он сделает покупок на сумму
                  <strong>{{ formatByn(referralData.terms.required_amount_minor) }} BYN</strong>
                  (по выданным заказам).
                </p>
                <p v-else class="invite-desc">
                  Друг сразу попадёт в приложение, а вы получите бонус на баланс кэшбэка после выполнения условий программы.
                </p>
                <button
                  type="button"
                  class="invite-share"
                  :disabled="inviteLinkLoading || !inviteLinkUrl"
                  @click="handleShareInviteLink"
                >
                  <svg aria-hidden="true" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.7" viewBox="0 0 24 24">
                    <path d="M12 16V3m-5 5 5-5 5 5M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6" />
                  </svg>
                  {{ inviteLinkLoading ? "Создаём ссылку…" : "Отправить приглашение" }}
                </button>
              </template>
            </div>
          </div>
        </section>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped src="./profileOverview.css"></style>
