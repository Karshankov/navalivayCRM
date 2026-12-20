<template>
  <div class="crm-co space-y-6" :class="{ 'crm-co--refreshing': loading && Boolean(data) }" data-test="crm-customers-overview">
    <!-- 1. Главный Hero-блок (в едином стиле с финансовым «Обзором») -->
    <section class="relative overflow-hidden rounded-3xl bg-gradient-to-r from-slate-900 via-blue-900 to-indigo-600 text-white shadow-2xl">
      <div class="relative z-10 p-6 sm:p-8">
        <div class="flex flex-col lg:flex-row gap-6 lg:gap-8">
          <!-- Левая колонка: 3 главные цифры -->
          <div class="flex-shrink-0 space-y-4" style="width: 100%; max-width: 286px;">
            <div class="mb-2">
              <div class="flex items-center gap-2">
                <h2 class="text-2xl sm:text-3xl font-extrabold text-white leading-tight capitalize">{{ periodTitle }}</h2>
                <span v-if="loading && data" class="inline-block h-2 w-2 rounded-full bg-white/80 animate-ping" title="Обновляем…"></span>
              </div>
              <p class="text-[10px] sm:text-[11px] uppercase tracking-wider text-white/60 mt-1">
                Новые клиенты и рефералы
              </p>
            </div>

            <button
              type="button"
              class="crm-co-kpi w-full rounded-2xl px-5 py-4 text-left cursor-pointer"
              :class="selectedMetric === 'newCustomers' ? 'crm-co-kpi--active' : 'crm-co-kpi--inactive'"
              data-test="kpi-new-customers"
              @click="selectedMetric = 'newCustomers'"
            >
              <div class="flex items-center justify-between gap-2">
                <p class="text-[0.65rem] font-bold uppercase tracking-[0.24em] text-white/80">Новые клиенты</p>
                <span
                  v-if="comparison && comparison.newCustomersDeltaPct != null"
                  class="crm-co-delta"
                  :class="deltaToneClass(comparison.newCustomersDeltaPct)"
                  :title="`Прошлый период: ${comparison.previousNewCustomers} шт.`"
                >
                  {{ formatDelta(comparison.newCustomersDeltaPct) }}
                </span>
              </div>
              <p class="mt-1.5 text-3xl sm:text-4xl font-bold text-white tracking-tight">
                <CountUp v-if="summary" :value="summary.newCustomers" :key="`${period}-${offset}-new`" />
                <span v-else>—</span>
              </p>
              <p v-if="summary" class="mt-1 text-[11px] text-white/70">
                Купили {{ summary.buyers }} ({{ summary.conversionRate }}%) · реф. {{ summary.referralCustomers }}
              </p>
            </button>

            <button
              type="button"
              class="crm-co-kpi w-full rounded-2xl px-5 py-4 text-left cursor-pointer"
              :class="selectedMetric === 'revenue' ? 'crm-co-kpi--active' : 'crm-co-kpi--inactive'"
              data-test="kpi-revenue"
              @click="selectedMetric = 'revenue'"
            >
              <div class="flex items-center justify-between gap-2">
                <p class="text-[0.65rem] font-bold uppercase tracking-[0.24em] text-white/80">Выручка новых</p>
                <span
                  v-if="comparison && comparison.revenueDeltaPct != null"
                  class="crm-co-delta"
                  :class="deltaToneClass(comparison.revenueDeltaPct)"
                  :title="`Прошлый период: ${formatCurrency(comparison.previousRevenue)}`"
                >
                  {{ formatDelta(comparison.revenueDeltaPct) }}
                </span>
              </div>
              <p class="mt-1.5 text-3xl sm:text-4xl font-bold text-white tracking-tight">
                <CountUpCurrency v-if="summary" :value="summary.revenue" :key="`${period}-${offset}-rev`" />
                <span v-else>—</span>
              </p>
              <p v-if="summary" class="mt-1 text-[11px] text-white/70">
                {{ summary.revenueSharePercent }}% от выручки · чек {{ formatCompactByn(summary.averageCheck) }}
              </p>
            </button>

            <button
              type="button"
              class="crm-co-kpi w-full rounded-2xl px-5 py-4 text-left cursor-pointer"
              :class="selectedMetric === 'profit' ? 'crm-co-kpi--active' : 'crm-co-kpi--inactive'"
              data-test="kpi-profit"
              @click="selectedMetric = 'profit'"
            >
              <div class="flex items-center justify-between gap-2">
                <p class="text-[0.65rem] font-bold uppercase tracking-[0.24em] text-white/80">Прибыль с новых</p>
                <span
                  v-if="comparison && comparison.profitDeltaPct != null"
                  class="crm-co-delta"
                  :class="deltaToneClass(comparison.profitDeltaPct)"
                  :title="`Прошлый период: ${formatCurrency(comparison.previousProfit)}`"
                >
                  {{ formatDelta(comparison.profitDeltaPct) }}
                </span>
              </div>
              <p class="mt-1.5 text-3xl sm:text-4xl font-bold text-white tracking-tight">
                <CountUpCurrency v-if="summary" :value="summary.profit" :key="`${period}-${offset}-prof`" />
                <span v-else>—</span>
              </p>
              <p v-if="summary && referrals" class="mt-1 text-[11px] text-white/70">
                Маржа {{ summary.marginPercent }}% · от реф. {{ formatCompactByn(referrals.profit) }}
              </p>
            </button>
          </div>

          <!-- Правая колонка: период + спокойный график -->
          <div class="flex-1 flex flex-col gap-4 min-w-0">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <div class="flex flex-wrap items-center gap-2">
                <button
                  v-for="option in periodOptions"
                  :key="option.value"
                  type="button"
                  class="rounded-xl px-4 py-2 text-xs font-bold uppercase tracking-wider transition-all duration-200 cursor-pointer"
                  :class="period === option.value ? 'bg-white text-blue-600 shadow-lg scale-105' : 'bg-white/15 text-white/90 hover:bg-white/25'"
                  @click="emit('update:period', option.value); emit('update:offset', 0)"
                >
                  {{ option.label }}
                </button>
              </div>
              <span class="text-[11px] font-semibold uppercase tracking-wider text-white/60">
                График: {{ metricLabel }}
              </span>
            </div>

            <!-- Произвольный диапазон дат -->
            <div v-if="period === 'custom'" class="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-3">
              <label class="flex items-center gap-2 text-xs font-semibold text-white/80">
                <span>с</span>
                <input
                  :value="customFrom"
                  type="date"
                  :max="customTo || undefined"
                  aria-label="Начало диапазона"
                  class="rounded-lg bg-white/10 px-3 py-1.5 text-xs text-white border border-white/20 focus:border-white/60 focus:outline-none"
                  @input="emit('update:customFrom', ($event.target as HTMLInputElement).value)"
                />
              </label>
              <label class="flex items-center gap-2 text-xs font-semibold text-white/80">
                <span>по</span>
                <input
                  :value="customTo"
                  type="date"
                  :min="customFrom || undefined"
                  aria-label="Конец диапазона"
                  class="rounded-lg bg-white/10 px-3 py-1.5 text-xs text-white border border-white/20 focus:border-white/60 focus:outline-none"
                  @input="emit('update:customTo', ($event.target as HTMLInputElement).value)"
                />
              </label>
              <span v-if="!customFrom || !customTo" class="text-[10px] uppercase tracking-wide text-white/50">
                выберите обе даты
              </span>
            </div>

            <!-- График в единой спокойной палитре -->
            <div class="flex-1 rounded-2xl bg-white/5 backdrop-blur-sm p-4 sm:p-5 border border-white/10 flex flex-col justify-between">
              <div v-if="chartPoints.length > 0" class="flex items-center justify-between gap-2 mb-2 text-[11px] text-white/65">
                <div v-if="selectedMetric === 'newCustomers'" class="flex items-center gap-3">
                  <span class="inline-flex items-center gap-1.5"><i class="w-2.5 h-2.5 rounded-sm bg-sky-300 inline-block"></i>Рефералы</span>
                  <span class="inline-flex items-center gap-1.5"><i class="w-2.5 h-2.5 rounded-sm bg-white/85 inline-block"></i>Прямые</span>
                </div>
                <span v-else>{{ comparison ? `Сравнение: ${comparison.label}` : '' }}</span>
                <span v-if="peakPoint" class="font-semibold text-white/85">
                  Пик {{ peakPoint.label }}: {{ formatMetricCompact(peakPoint[selectedMetric]) }}
                </span>
              </div>

              <div v-if="loading && !data" class="flex flex-col items-center justify-center h-60 gap-3">
                <div class="h-9 w-9 animate-spin rounded-full border-2 border-white/30 border-t-white"></div>
                <p class="text-xs text-white/60 font-medium">Загружаем аналитику…</p>
              </div>
              <div v-else-if="chartPoints.length > 0" class="space-y-2.5">
                <div class="relative h-56 sm:h-64 flex">
                  <div class="flex flex-col justify-between pr-2 pb-1 text-[10px] text-white/45 font-medium select-none w-10 text-right shrink-0">
                    <span>{{ formatMetricCompact(maxChartValue) }}</span>
                    <span>{{ formatMetricCompact(maxChartValue / 2) }}</span>
                    <span>0</span>
                  </div>

                  <div class="relative flex-1 flex items-end gap-1 pt-2">
                    <div class="pointer-events-none absolute inset-0 flex flex-col justify-between">
                      <div class="border-t border-dashed border-white/10"></div>
                      <div class="border-t border-dashed border-white/10"></div>
                      <div class="border-t border-white/15"></div>
                    </div>

                    <div
                      v-for="(point, idx) in chartPoints"
                      :key="point.key"
                      class="flex-1 h-full flex flex-col items-center justify-end group relative min-w-0 cursor-pointer"
                      @click="pinnedBarKey = pinnedBarKey === point.key ? null : point.key"
                    >
                      <div
                        class="crm-co-tooltip"
                        :class="[
                          tooltipAlignClass(idx, chartPoints.length),
                          { 'crm-co-tooltip--pinned': pinnedBarKey === point.key }
                        ]"
                      >
                        <div class="font-bold text-white mb-1">{{ point.label }}</div>
                        <div class="flex justify-between gap-4"><span>Новые:</span><b>{{ point.newCustomers }} шт.</b></div>
                        <div class="flex justify-between gap-4"><span>Рефералы:</span><b>{{ point.referrals }} шт.</b></div>
                        <div class="flex justify-between gap-4"><span>Выручка:</span><b>{{ formatCurrency(point.revenue) }}</b></div>
                        <div class="flex justify-between gap-4 text-emerald-300"><span>Прибыль:</span><b>{{ formatCurrency(point.profit) }}</b></div>
                      </div>

                      <div
                        v-if="selectedMetric === 'newCustomers'"
                        class="w-full max-w-[26px] rounded-t-lg overflow-hidden flex flex-col justify-end transition-all duration-300 group-hover:brightness-110"
                        :class="point.newCustomers <= 0 ? 'bg-white/12' : 'bg-white/85'"
                        :style="{ height: `${barHeightPercent(point)}%` }"
                      >
                        <div
                          v-if="point.referrals > 0 && point.newCustomers > 0"
                          class="w-full bg-sky-300"
                          :style="{ height: `${Math.round((point.referrals / point.newCustomers) * 100)}%` }"
                        ></div>
                      </div>

                      <div
                        v-else
                        class="w-full max-w-[26px] rounded-t-lg transition-all duration-300 group-hover:brightness-110"
                        :class="point[selectedMetric] <= 0 ? 'bg-white/12' : 'bg-gradient-to-t from-sky-300 to-white'"
                        :style="{ height: `${barHeightPercent(point)}%` }"
                      ></div>
                    </div>
                  </div>
                </div>

                <div class="flex items-center pl-10 gap-1 text-[10px] text-white/55 font-medium">
                  <span
                    v-for="(point, idx) in chartPoints"
                    :key="`lbl-${point.key}`"
                    class="flex-1 text-center truncate"
                  >
                    {{ shouldShowAxisLabel(idx, chartPoints.length) ? point.label : '' }}
                  </span>
                </div>
              </div>
              <div v-else class="flex items-center justify-center h-60 text-sm text-white/60">
                Нет данных за выбранный период
              </div>
            </div>

            <div v-if="period !== 'custom'" class="flex items-center justify-center gap-3 text-xs font-semibold uppercase tracking-wider text-white/90">
              <button
                type="button"
                class="rounded-lg bg-white/10 px-3 py-1.5 hover:bg-white/20 transition cursor-pointer"
                aria-label="Предыдущий период"
                @click="emit('update:offset', offset - 1)"
              >
                ←
              </button>
              <span class="px-2">{{ rangeLabel }}</span>
              <button
                type="button"
                class="rounded-lg bg-white/10 px-3 py-1.5 transition"
                :class="offset >= 0 ? 'opacity-40 cursor-not-allowed' : 'hover:bg-white/20 cursor-pointer'"
                :disabled="offset >= 0"
                aria-label="Следующий период"
                @click="offset < 0 && emit('update:offset', offset + 1)"
              >
                →
              </button>
            </div>
          </div>
        </div>
      </div>
    </section>

    <!-- 2. Компактная сводка «Сегодня и Этот месяц» (в 1 клик переключает период) -->
    <div v-if="data" class="grid grid-cols-1 md:grid-cols-2 gap-4" data-test="customers-quick-summary">
      <button
        type="button"
        class="crm-co-quick"
        :class="{ 'crm-co-quick--active': period === 'today' && offset === 0 }"
        @click="selectQuickPeriod('today')"
      >
        <div class="crm-co-quick__label-col">
          <span class="crm-co-quick__tag">Сегодня</span>
          <span class="crm-co-quick__sub">рефералов {{ data.quickSummary.today.referrals }}</span>
        </div>
        <div class="crm-co-quick__nums">
          <span class="crm-co-quick__big" data-test="quick-today-count">+{{ data.quickSummary.today.newCustomers }} <small>чел.</small></span>
          <span class="crm-co-quick__money">{{ formatCompactByn(data.quickSummary.today.revenue) }}</span>
          <span class="crm-co-quick__profit">+{{ formatCompactByn(data.quickSummary.today.profit) }}</span>
        </div>
      </button>

      <button
        type="button"
        class="crm-co-quick"
        :class="{ 'crm-co-quick--active': period === 'month' && offset === 0 }"
        @click="selectQuickPeriod('month')"
      >
        <div class="crm-co-quick__label-col">
          <span class="crm-co-quick__tag">Этот месяц</span>
          <span class="crm-co-quick__sub">рефералов {{ data.quickSummary.month.referrals }}</span>
        </div>
        <div class="crm-co-quick__nums">
          <span class="crm-co-quick__big" data-test="quick-month-count">+{{ data.quickSummary.month.newCustomers }} <small>чел.</small></span>
          <span class="crm-co-quick__money">{{ formatCompactByn(data.quickSummary.month.revenue) }}</span>
          <span class="crm-co-quick__profit">+{{ formatCompactByn(data.quickSummary.month.profit) }}</span>
        </div>
      </button>
    </div>

    <!-- 3. Детализация по вкладкам: Новые клиенты | Рефералы | Воронка -->
    <section v-if="data && summary && referrals" class="crm-co-card">
      <div class="crm-co-tabs-head">
        <div class="crm-co-tabs" role="tablist" aria-label="Раздел детализации">
          <button
            type="button"
            role="tab"
            :aria-selected="detailTab === 'customers'"
            class="crm-co-tab"
            :class="{ 'crm-co-tab--active': detailTab === 'customers' }"
            data-test="detail-tab-customers"
            @click="detailTab = 'customers'"
          >
            Новые клиенты
            <span>{{ summary.newCustomers }}</span>
          </button>
          <button
            type="button"
            role="tab"
            :aria-selected="detailTab === 'referrals'"
            class="crm-co-tab"
            :class="{ 'crm-co-tab--active': detailTab === 'referrals' }"
            data-test="detail-tab-referrals"
            @click="detailTab = 'referrals'"
          >
            Рефералы
            <span>{{ referrals.count }}</span>
          </button>
          <button
            type="button"
            role="tab"
            :aria-selected="detailTab === 'funnel'"
            class="crm-co-tab"
            :class="{ 'crm-co-tab--active': detailTab === 'funnel' }"
            data-test="detail-tab-funnel"
            @click="detailTab = 'funnel'"
          >
            Воронка
          </button>
        </div>

        <select
          v-if="detailTab === 'customers'"
          v-model="customerSort"
          aria-label="Сортировка новых клиентов"
          class="crm-co-select"
          data-test="customers-sort"
        >
          <option value="newest">Сначала новые</option>
          <option value="revenue">По выручке</option>
          <option value="profit">По прибыли</option>
        </select>
      </div>

      <!-- Вкладка 1: Новые клиенты -->
      <div v-if="detailTab === 'customers'" class="mt-4 space-y-3">
        <div class="flex flex-wrap items-center justify-between gap-2.5">
          <input
            v-model.trim="customerSearch"
            type="search"
            placeholder="Поиск по имени или @username…"
            aria-label="Поиск новых клиентов"
            class="crm-co-search"
            data-test="customers-search"
          />
          <div class="flex flex-wrap items-center gap-1.5">
            <button
              v-for="tab in customerFilterChips"
              :key="tab.value"
              type="button"
              class="crm-co-chip"
              :class="{ 'crm-co-chip--active': customerFilter === tab.value }"
              :data-test="`customers-filter-${tab.value}`"
              @click="customerFilter = tab.value"
            >
              {{ tab.label }} <span class="opacity-70">{{ tab.count }}</span>
            </button>
          </div>
        </div>

        <div v-if="filteredCustomers.length" class="crm-co-table-wrap">
          <table class="crm-co-table">
            <thead>
              <tr>
                <th>Клиент</th>
                <th>Источник</th>
                <th class="text-right">Заказы</th>
                <th class="text-right">Выручка</th>
                <th class="text-right">Прибыль</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="c in visibleCustomers" :key="c.id" data-test="recent-customer-row">
                <td>
                  <div class="font-semibold text-[#081b4b]">{{ c.name }}</div>
                  <div class="text-[11px] text-[#7584a7] flex items-center gap-2">
                    <button
                      v-if="c.username"
                      type="button"
                      class="crm-co-copy"
                      @click="copyUsername(c.username)"
                    >
                      {{ copiedKey === c.username ? '✓ Скопировано' : `@${c.username}` }}
                    </button>
                    <span>{{ formatShortDate(c.joinedAt) }}</span>
                  </div>
                </td>
                <td>
                  <span
                    class="crm-co-source"
                    :class="c.source === 'direct' ? 'crm-co-source--muted' : 'crm-co-source--blue'"
                  >
                    {{ sourceLabel(c) }}
                  </span>
                </td>
                <td class="text-right font-semibold text-[#081b4b]">{{ c.ordersCount }}</td>
                <td class="text-right whitespace-nowrap font-semibold text-[#081b4b]">
                  {{ c.ordersCount > 0 ? formatCurrency(c.revenue) : '—' }}
                </td>
                <td class="text-right whitespace-nowrap font-bold text-emerald-700">
                  {{ c.ordersCount > 0 ? formatCurrency(c.profit) : '—' }}
                </td>
              </tr>
            </tbody>
          </table>
          <div
            v-if="remainingCustomersCount > 0"
            class="flex items-center justify-between gap-3 border-t border-[#e8eef7] bg-[#f8fbff] px-4 py-2.5 text-xs text-[#64748b]"
          >
            <span>Показано {{ visibleCustomers.length }} из {{ filteredCustomers.length }}</span>
            <button
              type="button"
              data-test="customers-load-more"
              class="rounded-lg border border-[#d6e2f5] bg-white px-3.5 py-1.5 font-semibold text-[#185dff] transition hover:border-[#185dff] hover:bg-[#eef4ff]"
              @click="visibleCustomersLimit += CUSTOMERS_PAGE_SIZE"
            >
              Загрузить ещё ({{ Math.min(CUSTOMERS_PAGE_SIZE, remainingCustomersCount) }})
            </button>
          </div>
        </div>
        <p v-else class="crm-co-empty">По выбранному фильтру клиентов нет.</p>
      </div>

      <!-- Вкладка 2: Рефералы и пригласители -->
      <div v-else-if="detailTab === 'referrals'" class="mt-4 space-y-5" data-test="customers-referrals-card">
        <div class="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div class="crm-co-stat-box">
            <span>Пришло рефералов</span>
            <strong>{{ referrals.count }} чел.</strong>
            <small>Ссылка: {{ referrals.byLink }} · @username: {{ referrals.byUsername }} · купили {{ referrals.buyers }}</small>
          </div>
          <div class="crm-co-stat-box">
            <span>Выручка и прибыль</span>
            <strong>{{ formatCurrency(referrals.revenue) }}</strong>
            <small>Прибыль {{ formatCurrency(referrals.profit) }} ({{ referrals.ordersCount }} зак.)</small>
          </div>
          <div class="crm-co-stat-box crm-co-stat-box--accent">
            <span>Чистая прибыль после бонусов</span>
            <strong :class="referrals.netProfitAfterRewards >= 0 ? 'text-emerald-700' : 'text-[#081b4b]'">
              {{ formatCurrency(referrals.netProfitAfterRewards) }}
            </strong>
            <small>
              Бонусы: −{{ formatCurrency(referrals.rewardsPaidByn) }}
              <template v-if="referralRoiMultiplier"> · окупаемость ×{{ referralRoiMultiplier }}</template>
            </small>
          </div>
        </div>

        <p class="crm-co-note-line">
          Всего за период по всем рефералам (включая старых):
          <b>{{ formatCurrency(referrals.allReferralsRevenue) }}</b> выручка ·
          <b class="text-emerald-700">{{ formatCurrency(referrals.allReferralsProfit) }}</b> прибыль
          ({{ referrals.allReferralsOrdersCount }} зак.)
        </p>

        <div>
          <h4 class="text-sm font-bold text-[#081b4b] mb-2">Топ пригласителей</h4>
          <div v-if="data.topInviters.length" class="crm-co-table-wrap">
            <table class="crm-co-table">
              <thead>
                <tr>
                  <th>Пригласитель</th>
                  <th class="text-right">Привёл</th>
                  <th class="text-right">Выручка</th>
                  <th class="text-right">Прибыль</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="(inv, idx) in visibleTopInviters" :key="`${inv.inviterId || inv.username || idx}`">
                  <td>
                    <div class="flex items-center gap-2.5">
                      <span class="crm-co-rank">{{ idx + 1 }}</span>
                      <div>
                        <div class="font-semibold text-[#081b4b]">{{ inv.name }}</div>
                        <button
                          v-if="inv.username"
                          type="button"
                          class="crm-co-copy"
                          @click="copyUsername(inv.username)"
                        >
                          {{ copiedKey === inv.username ? '✓ Скопировано' : `@${inv.username}` }}
                        </button>
                      </div>
                    </div>
                  </td>
                  <td class="text-right whitespace-nowrap">
                    <b>{{ inv.invitedCount }}</b>
                    <span class="text-[11px] text-[#7584a7]"> ({{ inv.buyersCount }} куп.)</span>
                  </td>
                  <td class="text-right whitespace-nowrap font-semibold">{{ formatCurrency(inv.revenue) }}</td>
                  <td class="text-right whitespace-nowrap font-bold text-emerald-700">{{ formatCurrency(inv.profit) }}</td>
                </tr>
              </tbody>
            </table>
            <div
              v-if="remainingTopInvitersCount > 0"
              class="flex items-center justify-between gap-3 border-t border-[#e8eef7] bg-[#f8fbff] px-4 py-2.5 text-xs text-[#64748b]"
            >
              <span>Показано {{ visibleTopInviters.length }} из {{ data.topInviters.length }}</span>
              <button
                type="button"
                data-test="inviters-load-more"
                class="rounded-lg border border-[#d6e2f5] bg-white px-3.5 py-1.5 font-semibold text-[#185dff] transition hover:border-[#185dff] hover:bg-[#eef4ff]"
                @click="visibleInvitersLimit += CUSTOMERS_PAGE_SIZE"
              >
                Загрузить ещё ({{ Math.min(CUSTOMERS_PAGE_SIZE, remainingTopInvitersCount) }})
              </button>
            </div>
          </div>
          <p v-else class="crm-co-empty">За выбранный период приглашений ещё не было.</p>
        </div>
      </div>

      <!-- Вкладка 3: Воронка и источники -->
      <div v-else class="mt-4 space-y-5" data-test="customers-funnel-tab">
        <div class="space-y-3.5">
          <div>
            <div class="flex justify-between text-xs font-semibold text-[#233e70] mb-1.5">
              <span>1. Пришли за период</span>
              <strong class="text-[#081b4b]">{{ summary.newCustomers }} чел. · 100%</strong>
            </div>
            <div class="crm-co-bar"><span style="width: 100%"></span></div>
          </div>

          <div>
            <div class="flex justify-between text-xs font-semibold text-[#233e70] mb-1.5">
              <span>2. Сделали 1-й заказ</span>
              <strong class="text-[#081b4b]">{{ summary.buyers }} чел. · {{ summary.conversionRate }}%</strong>
            </div>
            <div class="crm-co-bar"><span :style="{ width: `${Math.min(100, summary.conversionRate)}%` }"></span></div>
          </div>

          <div>
            <div class="flex justify-between text-xs font-semibold text-[#233e70] mb-1.5">
              <span>3. Вернулись за повторным заказом</span>
              <strong class="text-[#081b4b]">{{ summary.repeatBuyers }} чел. · {{ summary.repeatRate }}% от купивших</strong>
            </div>
            <div class="crm-co-bar"><span :style="{ width: `${Math.min(100, summary.repeatRate)}%` }" class="crm-co-bar--green"></span></div>
          </div>
        </div>

        <div class="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div class="crm-co-stat-box">
            <span>По реф. ссылке</span>
            <strong>{{ summary.referralByLink }}</strong>
          </div>
          <div class="crm-co-stat-box">
            <span>По @username</span>
            <strong>{{ summary.referralByUsername }}</strong>
          </div>
          <div class="crm-co-stat-box">
            <span>Прямой вход</span>
            <strong>{{ summary.directCustomers }}</strong>
          </div>
          <div class="crm-co-stat-box">
            <span>Без заказов</span>
            <strong>{{ noOrderCount }}</strong>
          </div>
        </div>
      </div>
    </section>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, watch } from "vue";
import CountUp from "@/components/CountUp.vue";
import CountUpCurrency from "@/components/CountUpCurrency.vue";
import type { CustomersOverviewPayload } from "@/stores/crm";
import { formatBusinessPeriodLabel, formatBusinessPeriodTitle } from "@/utils/businessTime";

type PeriodType = "today" | "month" | "year" | "custom";
type MetricKey = "newCustomers" | "revenue" | "profit";
type DetailTab = "customers" | "referrals" | "funnel";
type CustomerFilter = "all" | "referrals" | "buyers" | "no_orders";
type CustomerSort = "newest" | "revenue" | "profit";

const props = defineProps<{
  data: CustomersOverviewPayload | null;
  loading: boolean;
  period: PeriodType;
  offset: number;
  customFrom: string;
  customTo: string;
}>();

const emit = defineEmits<{
  "update:period": [value: PeriodType];
  "update:offset": [value: number];
  "update:customFrom": [value: string];
  "update:customTo": [value: string];
}>();

const periodOptions: Array<{ value: PeriodType; label: string }> = [
  { value: "today", label: "за день" },
  { value: "month", label: "за месяц" },
  { value: "year", label: "за год" },
  { value: "custom", label: "произвольный" },
];

const selectedMetric = ref<MetricKey>("newCustomers");
const detailTab = ref<DetailTab>("customers");
const CUSTOMERS_PAGE_SIZE = 10;
const customerFilter = ref<CustomerFilter>("all");
const customerSort = ref<CustomerSort>("newest");
const customerSearch = ref("");
const visibleCustomersLimit = ref(CUSTOMERS_PAGE_SIZE);
const visibleInvitersLimit = ref(CUSTOMERS_PAGE_SIZE);
const pinnedBarKey = ref<string | null>(null);
const copiedKey = ref<string | null>(null);

const summary = computed(() => props.data?.summary ?? null);
const referrals = computed(() => props.data?.referrals ?? null);
const comparison = computed(() => props.data?.comparison ?? null);
const chartPoints = computed(() => props.data?.timeseries ?? []);

const noOrderCount = computed(() => {
  if (!summary.value) return 0;
  return Math.max(0, summary.value.newCustomers - summary.value.buyers);
});

const referralRoiMultiplier = computed(() => {
  if (!referrals.value || referrals.value.rewardsPaidByn <= 0 || referrals.value.profit <= 0) return null;
  return (referrals.value.profit / referrals.value.rewardsPaidByn).toFixed(1);
});

const periodTitle = computed(() => {
  if (props.period === "custom") {
    if (props.customFrom && props.customTo) return `${props.customFrom} — ${props.customTo}`;
    return "Произвольный период";
  }
  return formatBusinessPeriodTitle(props.period, props.offset);
});

const rangeLabel = computed(() => formatBusinessPeriodLabel(props.period, props.offset));

const metricLabel = computed(() => {
  if (selectedMetric.value === "revenue") return "Выручка новых";
  if (selectedMetric.value === "profit") return "Прибыль с новых";
  return "Новые клиенты";
});

const maxChartValue = computed(() => {
  let max = 0;
  for (const p of chartPoints.value) {
    const val = Number(p[selectedMetric.value] || 0);
    if (val > max) max = val;
  }
  return max;
});

const peakPoint = computed(() => {
  if (!chartPoints.value.length || maxChartValue.value <= 0) return null;
  let best = chartPoints.value[0];
  for (const p of chartPoints.value) {
    if (Number(p[selectedMetric.value] || 0) > Number(best[selectedMetric.value] || 0)) {
      best = p;
    }
  }
  return Number(best[selectedMetric.value] || 0) > 0 ? best : null;
});

function selectQuickPeriod(target: "today" | "month") {
  emit("update:period", target);
  emit("update:offset", 0);
}

function barHeightPercent(point: CustomersOverviewPayload["timeseries"][number]) {
  const val = Number(point[selectedMetric.value] || 0);
  if (val <= 0 || maxChartValue.value <= 0) return 3;
  return Math.max(8, Math.round((val / maxChartValue.value) * 100));
}

function tooltipAlignClass(index: number, total: number) {
  if (index <= 1) return "crm-co-tooltip--left";
  if (index >= total - 2) return "crm-co-tooltip--right";
  return "";
}

function shouldShowAxisLabel(index: number, total: number) {
  if (total <= 12) return true;
  if (total <= 24) return index % 3 === 0 || index === total - 1;
  return index % 5 === 0 || index === total - 1;
}

const customerFilterChips = computed(() => {
  const list = props.data?.recentCustomers ?? [];
  const refs = list.filter((c) => c.source === "referral_link" || c.source === "referral_username").length;
  const buyers = list.filter((c) => c.ordersCount > 0).length;
  const noOrders = list.filter((c) => c.ordersCount === 0).length;
  return [
    { value: "all" as const, label: "Все", count: list.length },
    { value: "referrals" as const, label: "Рефералы", count: refs },
    { value: "buyers" as const, label: "Купили", count: buyers },
    { value: "no_orders" as const, label: "Без заказов", count: noOrders },
  ];
});

const filteredCustomers = computed(() => {
  let list = [...(props.data?.recentCustomers ?? [])];
  if (customerFilter.value === "referrals") {
    list = list.filter((c) => c.source === "referral_link" || c.source === "referral_username");
  } else if (customerFilter.value === "buyers") {
    list = list.filter((c) => c.ordersCount > 0);
  } else if (customerFilter.value === "no_orders") {
    list = list.filter((c) => c.ordersCount === 0);
  }

  const q = customerSearch.value.toLowerCase().replace(/^@+/, "");
  if (q) {
    list = list.filter(
      (c) =>
        c.name.toLowerCase().includes(q)
        || (c.username && c.username.toLowerCase().includes(q))
        || (c.inviterUsername && c.inviterUsername.toLowerCase().includes(q)),
    );
  }

  if (customerSort.value === "revenue") {
    list.sort((a, b) => b.revenue - a.revenue || b.profit - a.profit);
  } else if (customerSort.value === "profit") {
    list.sort((a, b) => b.profit - a.profit || b.revenue - a.revenue);
  }
  return list;
});

const visibleCustomers = computed(() =>
  filteredCustomers.value.slice(0, visibleCustomersLimit.value),
);

const remainingCustomersCount = computed(() =>
  Math.max(0, filteredCustomers.value.length - visibleCustomers.value.length),
);

const visibleTopInviters = computed(() =>
  (props.data?.topInviters ?? []).slice(0, visibleInvitersLimit.value),
);

const remainingTopInvitersCount = computed(() =>
  Math.max(0, (props.data?.topInviters?.length ?? 0) - visibleTopInviters.value.length),
);

watch([customerFilter, customerSort, customerSearch, () => props.data], () => {
  visibleCustomersLimit.value = CUSTOMERS_PAGE_SIZE;
});

watch(() => props.data, () => {
  visibleInvitersLimit.value = CUSTOMERS_PAGE_SIZE;
});

function copyUsername(username: string) {
  const text = `@${username.replace(/^@+/, "")}`;
  navigator.clipboard?.writeText(text).catch(() => null);
  copiedKey.value = username;
  window.setTimeout(() => {
    if (copiedKey.value === username) copiedKey.value = null;
  }, 1500);
}

function formatDelta(pct: number) {
  if (pct > 0) return `▲ +${pct}%`;
  if (pct < 0) return `▼ ${pct}%`;
  return "0%";
}

function deltaToneClass(pct: number) {
  if (pct > 0) return "crm-co-delta--up";
  if (pct < 0) return "crm-co-delta--down";
  return "crm-co-delta--flat";
}

function formatMetricCompact(value: number) {
  const n = Number(value || 0);
  if (selectedMetric.value === "newCustomers") return `${Math.round(n)}`;
  if (n >= 1000) return `${(n / 1000).toFixed(1)}k`;
  return `${Math.round(n)}`;
}

function sourceLabel(c: CustomersOverviewPayload["recentCustomers"][number]) {
  if (c.source === "referral_link") return c.inviterUsername ? `Ссылка · @${c.inviterUsername}` : "Реф. ссылка";
  if (c.source === "referral_username") return c.inviterUsername ? `От @${c.inviterUsername}` : "Реферал";
  if (c.source === "staff") return "Сотрудник";
  return "Прямой";
}

function formatCurrency(value: number) {
  return `${new Intl.NumberFormat("ru-BY", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Number(value || 0))} BYN`;
}

function formatCompactByn(value: number) {
  return `${new Intl.NumberFormat("ru-BY", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(Number(value || 0))} BYN`;
}

function formatShortDate(value: string) {
  if (!value) return "";
  const raw = value.includes("T") ? value : `${value.replace(" ", "T")}Z`;
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return value;
  return new Intl.DateTimeFormat("ru-BY", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Europe/Minsk",
  }).format(d);
}
</script>

<style scoped>
.crm-co {
  font-family: Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Arial, sans-serif;
  transition: opacity 0.18s ease;
}

.crm-co--refreshing {
  opacity: 0.8;
}

.crm-co-kpi {
  transition: all 0.2s ease;
  border: 1px solid transparent;
}

.crm-co-kpi--active {
  background: rgba(255, 255, 255, 0.2);
  border-color: rgba(255, 255, 255, 0.35);
  box-shadow: 0 10px 24px rgba(0, 0, 0, 0.16);
}

.crm-co-kpi--inactive {
  background: rgba(255, 255, 255, 0.08);
  border-color: rgba(255, 255, 255, 0.12);
}

.crm-co-kpi--inactive:hover {
  background: rgba(255, 255, 255, 0.14);
}

.crm-co-delta {
  display: inline-flex;
  align-items: center;
  padding: 2px 7px;
  border-radius: 999px;
  font-size: 10px;
  font-weight: 700;
  white-space: nowrap;
}

.crm-co-delta--up {
  background: rgba(16, 185, 129, 0.25);
  color: #a7f3d0;
}

.crm-co-delta--down {
  background: rgba(255, 255, 255, 0.15);
  color: rgba(255, 255, 255, 0.85);
}

.crm-co-delta--flat {
  background: rgba(255, 255, 255, 0.12);
  color: rgba(255, 255, 255, 0.75);
}

.crm-co-tooltip {
  position: absolute;
  bottom: calc(100% + 8px);
  left: 50%;
  transform: translateX(-50%);
  background: #0f172a;
  color: #e2e8f0;
  font-size: 11px;
  line-height: 1.45;
  padding: 8px 11px;
  border-radius: 11px;
  white-space: nowrap;
  pointer-events: none;
  opacity: 0;
  z-index: 30;
  box-shadow: 0 12px 28px rgba(0, 0, 0, 0.35);
  border: 1px solid rgba(255, 255, 255, 0.14);
  transition: opacity 0.15s ease;
}

.crm-co-tooltip--left { left: 0; transform: none; }
.crm-co-tooltip--right { left: auto; right: 0; transform: none; }
.group:hover .crm-co-tooltip,
.crm-co-tooltip--pinned { opacity: 1; }

/* Compact Quick Row */
.crm-co-quick {
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  background: #ffffff;
  border: 1.5px solid #eaf0f9;
  border-radius: 16px;
  padding: 14px 18px;
  box-shadow: 0 8px 24px #20386908;
  cursor: pointer;
  transition: border-color 0.18s ease, box-shadow 0.18s ease;
}

.crm-co-quick:hover {
  border-color: #bfd7ff;
}

.crm-co-quick--active {
  border-color: #185dff;
  box-shadow: 0 10px 26px #185dff14;
}

.crm-co-quick__label-col {
  display: flex;
  flex-direction: column;
  text-align: left;
}

.crm-co-quick__tag {
  font-size: 13px;
  font-weight: 800;
  color: #081b4b;
}

.crm-co-quick__sub {
  font-size: 11px;
  color: #7584a7;
}

.crm-co-quick__nums {
  display: flex;
  align-items: baseline;
  gap: 14px;
  flex-wrap: wrap;
}

.crm-co-quick__big {
  font-size: 18px;
  font-weight: 800;
  color: #081b4b;
}

.crm-co-quick__big small {
  font-size: 12px;
  font-weight: 600;
  color: #7584a7;
}

.crm-co-quick__money {
  font-size: 14px;
  font-weight: 700;
  color: #233e70;
}

.crm-co-quick__profit {
  font-size: 14px;
  font-weight: 800;
  color: #059669;
}

/* Tabbed Details Card */
.crm-co-card {
  background: #ffffff;
  border: 1px solid #eaf0f9;
  border-radius: 22px;
  padding: 20px 22px;
  box-shadow: 0 12px 35px #20386908;
}

.crm-co-tabs-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
  padding-bottom: 14px;
  border-bottom: 1px solid #eef3fb;
}

.crm-co-tabs {
  display: inline-flex;
  background: #f4f7fd;
  border-radius: 13px;
  padding: 4px;
  gap: 4px;
}

.crm-co-tab {
  border: 0;
  background: transparent;
  color: #475569;
  border-radius: 10px;
  padding: 7px 14px;
  font-size: 13px;
  font-weight: 700;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  transition: all 0.15s ease;
}

.crm-co-tab span {
  font-size: 11px;
  font-weight: 800;
  color: #7584a7;
}

.crm-co-tab--active {
  background: #ffffff;
  color: #081b4b;
  box-shadow: 0 3px 10px rgba(8, 27, 75, 0.08);
}

.crm-co-tab--active span {
  color: #185dff;
}

.crm-co-select {
  border: 1px solid #dce8fa;
  border-radius: 10px;
  padding: 6px 10px;
  font-size: 12px;
  font-weight: 600;
  color: #233e70;
  background: #f8fbff;
  cursor: pointer;
}

.crm-co-search {
  flex: 1;
  min-width: 200px;
  border: 1px solid #dce8fa;
  border-radius: 11px;
  padding: 8px 12px;
  font-size: 13px;
  color: #081b4b;
  background: #ffffff;
  outline: none;
}

.crm-co-search:focus {
  border-color: #185dff;
}

.crm-co-chip {
  border: 1px solid #dce8fa;
  background: #f8fbff;
  color: #233e70;
  border-radius: 10px;
  padding: 5px 10px;
  font-size: 11px;
  font-weight: 700;
  cursor: pointer;
}

.crm-co-chip--active {
  background: #185dff;
  border-color: #185dff;
  color: #ffffff;
}

.crm-co-stat-box {
  background: #f8fbff;
  border: 1px solid #eaf0f9;
  border-radius: 14px;
  padding: 13px 15px;
}

.crm-co-stat-box--accent {
  background: #f4f9ff;
  border-color: #cfe2ff;
}

.crm-co-stat-box span {
  display: block;
  font-size: 11px;
  font-weight: 600;
  color: #7584a7;
}

.crm-co-stat-box strong {
  display: block;
  margin-top: 4px;
  font-size: 19px;
  font-weight: 800;
  color: #081b4b;
}

.crm-co-stat-box small {
  display: block;
  margin-top: 3px;
  font-size: 11px;
  color: #7584a7;
}

.crm-co-note-line {
  margin: 0;
  font-size: 12px;
  color: #64748b;
  background: #f8fafc;
  border: 1px dashed #dce6f4;
  border-radius: 12px;
  padding: 10px 14px;
}

.crm-co-note-line b {
  color: #081b4b;
}

.crm-co-bar {
  height: 8px;
  border-radius: 999px;
  background: #eef3fb;
  overflow: hidden;
}

.crm-co-bar span {
  display: block;
  height: 100%;
  border-radius: 999px;
  background: linear-gradient(90deg, #05b8ff, #185dff);
  transition: width 0.35s ease;
}

.crm-co-bar span.crm-co-bar--green {
  background: #10b981;
}

.crm-co-rank {
  width: 24px;
  height: 24px;
  border-radius: 8px;
  display: inline-grid;
  place-items: center;
  font-size: 11px;
  font-weight: 800;
  background: #edf5ff;
  color: #1759ed;
  flex-shrink: 0;
}

.crm-co-copy {
  border: 0;
  padding: 0;
  background: transparent;
  font-size: 11px;
  font-weight: 600;
  color: #1759ed;
  cursor: pointer;
}

.crm-co-copy:hover {
  text-decoration: underline;
}

.crm-co-table-wrap {
  overflow-x: auto;
}

.crm-co-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 13px;
}

.crm-co-table th {
  text-align: left;
  font-size: 11px;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: #8999b7;
  padding: 8px 8px;
  border-bottom: 1px solid #eaf0f9;
}

.crm-co-table td {
  padding: 10px 8px;
  border-bottom: 1px solid #f2f6fd;
  vertical-align: middle;
}

.crm-co-table tbody tr:last-child td {
  border-bottom: none;
}

.crm-co-source {
  display: inline-flex;
  align-items: center;
  padding: 3px 9px;
  border-radius: 8px;
  font-size: 11px;
  font-weight: 700;
  white-space: nowrap;
}

.crm-co-source--blue {
  background: #edf5ff;
  color: #1759ed;
}

.crm-co-source--muted {
  background: #f1f5f9;
  color: #64748b;
}

.crm-co-empty {
  border: 1px dashed #dce6f4;
  border-radius: 13px;
  padding: 20px;
  text-align: center;
  font-size: 13px;
  color: #7584a7;
  margin: 0;
}
</style>
