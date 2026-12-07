<template>
  <main class="delivery-settings">
    <header><h1>Доставка</h1><p>Настройки сообщений и реквизитов для Яндекс Доставки</p></header>
    <p v-if="loading" role="status">Загрузка…</p>
    <form v-else class="delivery-settings__form" @submit.prevent="save">
      <section>
        <h2>Заказ принят</h2>
        <label class="toggle"><input v-model="form.accepted_enabled" type="checkbox" /> Отправлять сообщение при оформлении заказа</label>
        <label>Текст сообщения<textarea v-model="form.accepted_text" maxlength="4000" rows="5" /></label>
      </section>
      <section>
        <h2>Заказ собран</h2>
        <label class="toggle"><input v-model="form.assembled_enabled" type="checkbox" /> Отправлять сообщение, когда заказ собран</label>
        <label>Текст сообщения<textarea v-model="form.assembled_text" maxlength="4000" rows="5" /></label>
        <label>Реквизиты для оплаты<textarea v-model="form.payment_details" maxlength="4000" rows="4" /></label>
        <p>Реквизиты добавятся в сообщение автоматически. Чтобы указать их место в тексте, используйте {payment_details}.</p>
      </section>
      <p v-if="error" class="error" role="alert">{{ error }}</p>
      <p v-if="saved" role="status">Настройки сохранены</p>
      <button type="submit" :disabled="saving">{{ saving ? 'Сохраняем…' : 'Сохранить' }}</button>
    </form>
  </main>
</template>
<script setup lang="ts">
import { onMounted, reactive, ref } from 'vue';
import { getCrmRequestHeaders } from '@/stores/crm';
const form = reactive({ accepted_enabled: false, accepted_text: '', assembled_enabled: false, assembled_text: '', payment_details: '' });
const loading = ref(true), saving = ref(false), saved = ref(false), error = ref('');
onMounted(async () => {
  try {
    const response = await fetch('/api/admin/crm/delivery-settings', { headers: getCrmRequestHeaders() });
    if (!response.ok) throw new Error('Не удалось загрузить настройки');
    Object.assign(form, await response.json());
  } catch (e) { error.value = e instanceof Error ? e.message : 'Ошибка загрузки'; }
  finally { loading.value = false; }
});
async function save() {
  if (saving.value) return;
  saving.value = true; saved.value = false; error.value = '';
  try {
    const response = await fetch('/api/admin/crm/delivery-settings', { method: 'PUT', headers: { ...getCrmRequestHeaders(), 'Content-Type': 'application/json' }, body: JSON.stringify(form) });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error === 'delivery_settings_incomplete' ? 'Заполните тексты включённых сообщений и реквизиты.' : data.error === 'delivery_settings_too_long' ? 'Текст сообщения вместе с реквизитами слишком длинный.' : 'Не удалось сохранить настройки');
    Object.assign(form, data); saved.value = true;
  } catch (e) { error.value = e instanceof Error ? e.message : 'Ошибка сохранения'; }
  finally { saving.value = false; }
}
</script>
<style scoped>
.delivery-settings { min-height: 100vh; padding: 28px; color: #081b4b; background: radial-gradient(ellipse at 60% 0%, #e7f1ff 0%, transparent 55%), #f6f9fc; font-family: Inter, sans-serif; }
header, .delivery-settings__form { max-width: 860px; margin: auto; } h1 { margin: 0; font-size: 37px; letter-spacing: -.04em; font-weight: 700; } header p, section p { color: #7584a7; font-size: 13px; }
section { margin: 18px 0; padding: 22px; background: white; border-radius: 19px; box-shadow: 0 12px 35px #20386908; } h2 { font-size: 17px; font-weight: 700; margin: 0 0 18px; }
label { display: grid; gap: 8px; margin: 14px 0; font-size: 13px; font-weight: 600; } label.toggle { display: flex; align-items: center; gap: 8px; } textarea { width: 100%; padding: 12px; border: 1px solid #dce6f4; border-radius: 12px; resize: vertical; font: inherit; } button { padding: 12px 20px; border: 0; border-radius: 12px; background: linear-gradient(100deg, #05b8ff, #185dff); color: white; font-weight: 700; cursor: pointer; } button:disabled { opacity: .6; } .error { color: #c62828; } @media (max-width: 700px) { .delivery-settings { padding: 18px; } h1 { font-size: 30px; } }
</style>
