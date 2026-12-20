<template>
  <section class="compatibility-notice" aria-labelledby="compatibility-notice-title">
    <div class="compatibility-notice__card">
      <LottiePlayer src="/lottie/red-warning.json" :size="50" />
      <div class="compatibility-notice__content">
        <h2 class="compatibility-notice__title" id="compatibility-notice-title">Сначала уточните у нас</h2>
        <p class="compatibility-notice__text">Не обмениваем неподходящие расходники, выбранные без консультации. Сомневаетесь — напишите нам.</p>
      </div>
    </div>
  </section>
</template>

<script setup lang="ts">
import LottiePlayer from "@/components/LottiePlayer.vue";
</script>

<style scoped>
.compatibility-notice {
  width: 100%;
  color: #101010;
  font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Arial, sans-serif;
}

.compatibility-notice__card {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  align-items: center;
  gap: 6px;
  padding: 12px 14px;
  border-radius: 20px;
  background: #fff;
  box-shadow: 0 1px 4px rgb(17 24 39 / 4%);
}

.compatibility-notice__title {
  margin: 0 0 4px;
  font-size: 16px;
  font-weight: 700;
  line-height: 20px;
}

.compatibility-notice__text {
  margin: 0;
  color: #545c6a;
  font-size: 13px;
  line-height: 17px;
}
</style>
