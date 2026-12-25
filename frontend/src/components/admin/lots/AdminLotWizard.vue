<template>
  <div class="lot-wizard">
    <!-- Шаговый индикатор -->
    <nav class="lw-stepper" aria-label="Шаги настройки лота">
      <button
        v-for="(stepItem, idx) in wizardSteps"
        :key="stepItem.id"
        type="button"
        class="lw-step-pill"
        :class="{
          'lw-step-pill--active': currentStep === idx,
          'lw-step-pill--done': currentStep > idx,
        }"
        @click="tryGoStep(idx)"
      >
        <span class="lw-step-num">{{ currentStep > idx ? '✓' : idx + 1 }}</span>
        <span class="lw-step-label">{{ stepItem.label }}</span>
      </button>
    </nav>

    <div class="lw-body">
      <!-- Основная форма шага -->
      <div class="lw-form">
        <!-- ШАГ 1: Основное и оформление -->
        <section v-if="currentStep === 0" class="lw-section">
          <h3 class="lw-heading">Шаг 1. Название, оформление и картинка</h3>

          <!-- Быстрые шаблоны для создания за 10 секунд -->
          <div v-if="!initialLot" class="lw-presets">
            <span class="lw-presets-label">Быстрый шаблон:</span>
            <div class="lw-presets-row">
              <button
                v-for="preset in quickPresets"
                :key="preset.id"
                type="button"
                class="lw-preset-btn"
                @click="applyPreset(preset)"
              >
                {{ preset.label }}
              </button>
            </div>
          </div>

          <div class="lw-grid-2">
            <label class="lw-field">
              <span>Название лота *</span>
              <textarea
                v-model="draft.title"
                rows="2"
                placeholder="Например: Снюс +&#10;пластинки"
                class="lw-input"
              ></textarea>
              <small>Перенос строки сохраняется на карточке в Mini App</small>
            </label>

            <label class="lw-field">
              <span>Бейдж сверху (кикер)</span>
              <input
                v-model="draft.kicker"
                type="text"
                placeholder="ЛОТ НЕДЕЛИ / ПОСТОЯННАЯ АКЦИЯ"
                class="lw-input"
              />
              <small>Короткий акцент над заголовком</small>
            </label>
          </div>

          <label class="lw-field">
            <span>Описание на карточке</span>
            <input
              v-model="draft.description"
              type="text"
              placeholder="Любой снюс и любые пластинки. Вкусы на выбор."
              class="lw-input"
            />
          </label>

          <div class="lw-grid-2">
            <label class="lw-field">
              <span>Текст кнопки</span>
              <input
                v-model="draft.cta_label"
                type="text"
                placeholder="Собрать / Выбрать устройство"
                class="lw-input"
              />
            </label>

            <div class="lw-field">
              <span>Цветовая тема карточки</span>
              <div class="lw-theme-row">
                <button
                  v-for="t in themeOptions"
                  :key="t.value"
                  type="button"
                  class="lw-theme-btn"
                  :class="{ 'lw-theme-btn--active': draft.theme === t.value }"
                  @click="draft.theme = t.value"
                >
                  <i class="lw-theme-dot" :style="{ background: t.color }"></i>
                  <span>{{ t.label }}</span>
                </button>
                <label
                  class="lw-theme-btn lw-theme-btn--custom"
                  :class="{ 'lw-theme-btn--active': isCustomTheme }"
                >
                  <i class="lw-theme-dot" :style="{ background: customThemeHex }"></i>
                  <span>Свой</span>
                  <input
                    type="color"
                    :value="customThemeHex"
                    class="lw-color-native"
                    aria-label="Выбрать свой цвет карточки"
                    @input="onCustomColorInput"
                  />
                </label>
              </div>
              <div v-if="isCustomTheme" class="lw-custom-color-bar">
                <div class="lw-swatches">
                  <button
                    v-for="hex in customSwatches"
                    :key="hex"
                    type="button"
                    class="lw-swatch"
                    :class="{ 'lw-swatch--active': draft.theme.toLowerCase() === hex.toLowerCase() }"
                    :style="{ background: hex }"
                    :aria-label="`Выбрать цвет ${hex}`"
                    @click="selectCustomColor(hex)"
                  />
                </div>
                <span class="lw-hex-badge">{{ customThemeHex.toUpperCase() }}</span>
              </div>
            </div>
          </div>

          <div class="lw-field">
            <span>Картинка для карточки лота (PNG / WebP)</span>
            <div class="lw-upload-box">
              <div v-if="draft.image_url" class="lw-upload-preview">
                <img :src="draft.image_url" alt="Картинка лота" />
                <button type="button" class="lw-btn lw-btn--danger-sm" @click="clearImage">
                  Убрать картинку
                </button>
              </div>
              <label class="lw-upload-trigger">
                <input
                  type="file"
                  accept="image/*"
                  class="sr-only"
                  :disabled="isUploadingImage"
                  @change="handleImageUpload"
                />
                <span>{{ isUploadingImage ? 'Загрузка…' : draft.image_url ? 'Заменить картинку' : 'Загрузить картинку' }}</span>
              </label>
            </div>

            <!-- Редактор позиции и масштаба картинки с мгновенным превью -->
            <div v-if="draft.image_url" class="lw-img-editor">
              <div class="lw-img-editor-head">
                <strong>Настройка картинки на карточке</strong>
                <button
                  type="button"
                  class="lw-img-reset"
                  :disabled="draft.image_scale === 1 && draft.image_offset_x === 0 && draft.image_offset_y === 0"
                  @click="resetImageTransform"
                >
                  Сбросить
                </button>
              </div>
              <div class="lw-img-controls">
                <label class="lw-slider-row">
                  <span>Масштаб</span>
                  <div class="lw-slider-wrap">
                    <button type="button" class="lw-nudge-btn" @click="nudgeScale(-0.1)">−</button>
                    <input
                      v-model.number="draft.image_scale"
                      type="range"
                      min="0.5"
                      max="2.2"
                      step="0.05"
                      class="lw-range"
                    />
                    <button type="button" class="lw-nudge-btn" @click="nudgeScale(0.1)">+</button>
                  </div>
                  <b>{{ Math.round(draft.image_scale * 100) }}%</b>
                </label>

                <label class="lw-slider-row">
                  <span>Влево / Вправо</span>
                  <div class="lw-slider-wrap">
                    <button type="button" class="lw-nudge-btn" @click="nudgeOffset('x', -4)">←</button>
                    <input
                      v-model.number="draft.image_offset_x"
                      type="range"
                      min="-60"
                      max="60"
                      step="1"
                      class="lw-range"
                    />
                    <button type="button" class="lw-nudge-btn" @click="nudgeOffset('x', 4)">→</button>
                  </div>
                  <b>{{ draft.image_offset_x > 0 ? `+${draft.image_offset_x}` : draft.image_offset_x }} px</b>
                </label>

                <label class="lw-slider-row">
                  <span>Вверх / Вниз</span>
                  <div class="lw-slider-wrap">
                    <button type="button" class="lw-nudge-btn" @click="nudgeOffset('y', -4)">↑</button>
                    <input
                      v-model.number="draft.image_offset_y"
                      type="range"
                      min="-60"
                      max="60"
                      step="1"
                      class="lw-range"
                    />
                    <button type="button" class="lw-nudge-btn" @click="nudgeOffset('y', 4)">↓</button>
                  </div>
                  <b>{{ draft.image_offset_y > 0 ? `+${draft.image_offset_y}` : draft.image_offset_y }} px</b>
                </label>
              </div>
            </div>
          </div>
        </section>

        <!-- ШАГ 2: Шаги сборки и участвующие товары -->
        <section v-else-if="currentStep === 1" class="lw-section">
          <div class="lw-section-head">
            <div>
              <h3 class="lw-heading">Шаг 2. Шаги сборки и участвующие товары</h3>
              <p class="lw-sub">Настрой, что клиент выбирает на каждом шаге (как при сборке комбо).</p>
            </div>
            <button type="button" class="lw-btn lw-btn--secondary" @click="addLotStep">
              + Добавить шаг
            </button>
          </div>

          <div class="lw-steps-list">
            <div
              v-for="(step, sIdx) in draft.steps"
              :key="step._uid"
              class="lw-step-card"
            >
              <div class="lw-step-card-head">
                <div class="lw-step-head-left">
                  <strong>Шаг {{ sIdx + 1 }}: {{ step.short_label || 'Без названия' }}</strong>
                  <span
                    v-if="step.targets.length > 0"
                    class="lw-step-stock-badge"
                    :class="stepAvailableStock(step) >= step.required_qty ? 'lw-step-stock-badge--ok' : 'lw-step-stock-badge--warn'"
                  >
                    {{
                      stepAvailableStock(step) >= step.required_qty
                        ? `✓ В наличии: ${stepAvailableStock(step)} шт.`
                        : `⚠ Остаток: ${stepAvailableStock(step)} шт. (нужно ${step.required_qty})`
                    }}
                  </span>
                </div>
                <div class="lw-step-card-actions">
                  <button
                    type="button"
                    class="lw-icon-btn"
                    :disabled="sIdx === 0"
                    title="Выше"
                    @click="moveStep(sIdx, -1)"
                  >↑</button>
                  <button
                    type="button"
                    class="lw-icon-btn"
                    :disabled="sIdx === draft.steps.length - 1"
                    title="Ниже"
                    @click="moveStep(sIdx, 1)"
                  >↓</button>
                  <button
                    type="button"
                    class="lw-icon-btn lw-icon-btn--danger"
                    :disabled="draft.steps.length <= 1"
                    title="Удалить шаг"
                    @click="removeStep(sIdx)"
                  >✕</button>
                </div>
              </div>

              <div class="lw-grid-3">
                <label class="lw-field">
                  <span>Короткое имя (в прогресс-баре) *</span>
                  <input v-model="step.short_label" type="text" placeholder="Устройство / Жидкость" class="lw-input" />
                </label>
                <label class="lw-field">
                  <span>Заголовок экрана *</span>
                  <input v-model="step.title" type="text" placeholder="Начнём с устройства" class="lw-input" />
                </label>
                <label class="lw-field">
                  <span>Сколько выбрать (шт.)</span>
                  <input v-model.number="step.required_qty" type="number" min="1" max="20" class="lw-input" />
                </label>
              </div>

              <label class="lw-field">
                <span>Подсказка под заголовком</span>
                <input v-model="step.subtitle" type="text" placeholder="Выбери модель и цвет / Выбери линейку и вкус" class="lw-input" />
              </label>

              <!-- Выбранные цели -->
              <div class="lw-targets-selected">
                <span class="lw-targets-title">Участвуют в этом шаге ({{ step.targets.length }}):</span>
                <div v-if="step.targets.length === 0" class="lw-targets-empty">
                  Пока ничего не выбрано — добавьте категории, линейки или товары ниже
                </div>
                <div v-else class="lw-chips">
                  <span
                    v-for="(t, tIdx) in step.targets"
                    :key="`${t.target_type}:${t.target_id}`"
                    class="lw-chip"
                    :class="`lw-chip--${t.target_type}`"
                  >
                    <small>{{ targetTypeBadge(t.target_type) }}</small>
                    <b>{{ resolveTargetLabel(t.target_type, t.target_id) }}</b>
                    <button type="button" @click="step.targets.splice(tIdx, 1)" aria-label="Удалить">×</button>
                  </span>
                </div>
              </div>

              <!-- Пикер категорий / линеек / товаров -->
              <div class="lw-picker">
                <div class="lw-picker-tabs">
                  <button
                    v-for="tab in pickerTabs"
                    :key="tab.value"
                    type="button"
                    class="lw-picker-tab"
                    :class="{ 'lw-picker-tab--active': step._pickerTab === tab.value }"
                    @click="step._pickerTab = tab.value"
                  >
                    {{ tab.label }}
                  </button>
                  <label class="lw-only-stock">
                    <input v-model="step._onlyInStock" type="checkbox" />
                    <span>В наличии</span>
                  </label>
                  <input
                    v-model="step._search"
                    type="search"
                    placeholder="Поиск…"
                    class="lw-picker-search"
                  />
                </div>

                <div class="lw-picker-list">
                  <button
                    v-for="opt in filteredPickerOptions(step)"
                    :key="`${step._pickerTab}:${opt.id}`"
                    type="button"
                    class="lw-picker-row"
                    :class="{ 'lw-picker-row--selected': hasTarget(step, pickerTargetType(step._pickerTab), opt.id) }"
                    @click="toggleTarget(step, pickerTargetType(step._pickerTab), opt.id)"
                  >
                    <span class="lw-picker-check">{{ hasTarget(step, pickerTargetType(step._pickerTab), opt.id) ? '✓' : '+' }}</span>
                    <span class="lw-picker-name">{{ opt.name }}</span>
                    <small v-if="opt.meta" class="lw-picker-meta">{{ opt.meta }}</small>
                  </button>
                  <div v-if="filteredPickerOptions(step).length === 0" class="lw-picker-empty">
                    Ничего не найдено
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        <!-- ШАГ 3: Цена, кэшбэк и запуск -->
        <section v-else class="lw-section">
          <h3 class="lw-heading">Шаг 3. Цена, кэшбэк и запуск</h3>

          <div class="lw-mode-grid lw-mode-grid--3">
            <button
              type="button"
              class="lw-mode-card"
              :class="{ 'lw-mode-card--active': draft.pricing_mode === 'fixed' }"
              @click="draft.pricing_mode = 'fixed'"
            >
              <strong>Фиксированная цена</strong>
              <span>Точная цена за весь лот, например «25 BYN»</span>
            </button>
            <button
              type="button"
              class="lw-mode-card"
              :class="{ 'lw-mode-card--active': draft.pricing_mode === 'discount_rub' }"
              @click="draft.pricing_mode = 'discount_rub'"
            >
              <strong>Скидка в BYN от суммы</strong>
              <span>Например: без лота 32 BYN → в лоте −5 BYN = 27 BYN</span>
            </button>
            <button
              type="button"
              class="lw-mode-card"
              :class="{ 'lw-mode-card--active': draft.pricing_mode === 'dynamic' }"
              @click="draft.pricing_mode = 'dynamic'"
            >
              <strong>По шагам (подарок / скидка)</strong>
              <span>Отдельное правило для каждого шага сборки</span>
            </button>
          </div>

          <div v-if="draft.pricing_mode === 'fixed'" class="lw-grid-2 lw-mt">
            <label class="lw-field">
              <span>Цена лота (BYN) *</span>
              <input v-model.number="draft.fixed_price" type="number" min="0" step="0.01" placeholder="25" class="lw-input" />
            </label>
            <label class="lw-field">
              <span class="lw-field-head-row">
                <span>Старая цена для зачёркивания (опц.)</span>
                <button
                  v-if="livePriceStats.hasRealPrices && livePriceStats.retailMax > 0"
                  type="button"
                  class="lw-autofill-btn"
                  @click="draft.old_price = livePriceStats.retailMax"
                >
                  Подставить {{ formatByn(livePriceStats.retailMax) }} BYN
                </button>
              </span>
              <input v-model.number="draft.old_price" type="number" min="0" step="0.01" placeholder="32" class="lw-input" />
            </label>
          </div>

          <div v-else-if="draft.pricing_mode === 'discount_rub'" class="lw-grid-2 lw-mt">
            <label class="lw-field">
              <span>Скидка от суммы лота (BYN) *</span>
              <input v-model.number="draft.discount_rub" type="number" min="0.01" step="0.01" placeholder="5" class="lw-input" />
              <small>Вычитается из суммарной цены всех выбранных товаров в лоте</small>
            </label>
            <div class="lw-discount-example">
              <span>На карточке в Mini App</span>
              <strong>Отобразится скидка −{{ formatByn(Number(draft.discount_rub || 0)) }} BYN</strong>
              <small>Применяется автоматически к сумме любых выбранных позиций</small>
            </div>
          </div>

          <div v-else class="lw-dynamic-steps lw-mt">
            <p class="lw-sub">Настройте правило цены для каждого шага:</p>
            <div v-for="(step, idx) in draft.steps" :key="step._uid" class="lw-dyn-row">
              <div class="lw-dyn-title">
                <strong>{{ idx + 1 }}. {{ step.short_label }}</strong>
                <small>{{ step.required_qty }} шт.</small>
              </div>
              <select v-model="step.step_pricing_mode" class="lw-input">
                <option value="catalog">По цене каталога</option>
                <option value="gift">В подарок (0 BYN)</option>
                <option value="fixed_price">Фиксированная цена шага (BYN)</option>
                <option value="discount_rub">Скидка на шаг (BYN)</option>
              </select>
              <input
                v-if="step.step_pricing_mode === 'fixed_price' || step.step_pricing_mode === 'discount_rub'"
                v-model.number="step.step_price_value"
                type="number"
                min="0"
                step="0.01"
                :placeholder="step.step_pricing_mode === 'discount_rub' ? '− BYN' : 'Цена BYN'"
                class="lw-input lw-dyn-val"
              />
              <input
                v-model="step.badge_label"
                type="text"
                :placeholder="step.step_pricing_mode === 'gift' ? 'В подарок' : step.step_pricing_mode === 'discount_rub' ? `−${step.step_price_value || 0} BYN` : 'Бейдж (опц.)'"
                class="lw-input lw-dyn-badge"
              />
            </div>
          </div>

          <!-- Живой расчёт реальных цен и выгоды клиента по товарам из каталога -->
          <div class="lw-calc-card" :class="{ 'lw-calc-card--warn': livePriceStats.isOverpriced }">
            <div class="lw-calc-head">
              <strong>Живой расчёт по выбранным товарам</strong>
              <span v-if="!livePriceStats.hasRealPrices" class="lw-calc-muted">
                Выберите товары на Шаге 2, чтобы увидеть реальную выгоду
              </span>
              <span v-else-if="livePriceStats.isOverpriced" class="lw-calc-badge lw-calc-badge--warn">
                Цена лота выше розницы!
              </span>
              <span v-else-if="livePriceStats.savingMax > 0" class="lw-calc-badge lw-calc-badge--ok">
                Выгода для клиента
              </span>
            </div>

            <div v-if="livePriceStats.hasRealPrices" class="lw-calc-grid">
              <div class="lw-calc-cell">
                <span>Без лота (каталог)</span>
                <strong>{{ formatRange(livePriceStats.retailMin, livePriceStats.retailMax) }} BYN</strong>
              </div>
              <div class="lw-calc-cell">
                <span>Цена в лоте</span>
                <strong>{{ formatRange(livePriceStats.lotMin, livePriceStats.lotMax) }} BYN</strong>
              </div>
              <div class="lw-calc-cell">
                <span>Экономия клиента</span>
                <strong
                  :class="livePriceStats.savingMin < 0 ? 'lw-calc-num--warn' : 'lw-calc-num--ok'"
                >
                  {{ formatSavingRange(livePriceStats.savingMin, livePriceStats.savingMax) }}
                </strong>
              </div>
            </div>
          </div>

          <div class="lw-cashback-box">
            <h4>Настройки кэшбэка для этого лота</h4>
            <label class="lw-check-row">
              <input v-model="draft.cashback_accrual_enabled" type="checkbox" />
              <span>
                <strong>Начислять кэшбэк за этот лот</strong>
                <small>Если выключено, при выдаче заказа кэшбэк на стоимость этого лота начисляться не будет</small>
              </span>
            </label>
            <label class="lw-check-row">
              <input v-model="draft.cashback_redemption_enabled" type="checkbox" />
              <span>
                <strong>Разрешить оплату (списание) кэшбэком</strong>
                <small>Если выключено, сумму этого лота нельзя будет оплатить накопленным кэшбэком в корзине</small>
              </span>
            </label>
            <label class="lw-check-row">
              <input v-model="draft.cashback_level_progress_enabled" type="checkbox" />
              <span>
                <strong>Учитывать сумму лота в прогрессе к уровню кэшбэка</strong>
                <small>Если выключено, покупка этого лота не приближает клиента к переходу на 2-й уровень</small>
              </span>
            </label>
          </div>

          <div class="lw-publish-box">
            <label class="lw-check-row">
              <input v-model="draft.is_active" type="checkbox" />
              <span>
                <strong>Опубликовать лот на витрине сразу</strong>
                <small>Показывается розничным клиентам, пока во всех шагах есть товары в наличии</small>
              </span>
            </label>
          </div>
        </section>

        <p v-if="validationError" class="lw-error" role="alert">{{ validationError }}</p>
      </div>

      <!-- Живое превью карточки лота -->
      <aside class="lw-preview-pane">
        <span class="lw-preview-caption">Предпросмотр карточки в Mini App</span>
        <div class="lw-preview-wrap">
          <LotsCarousel :lots="[previewLot]" />
        </div>
        <div class="lw-preview-steps">
          <div class="lw-preview-steps-head">
            <span class="lw-preview-caption">Предпросмотр шагов ({{ draft.steps.length }})</span>
            <small class="lw-preview-hint">Кликни по шагу</small>
          </div>
          <div class="lw-hdr-preview">
            <div class="lw-hdr-top">
              <span class="lw-hdr-cancel">Отмена</span>
              <span v-if="!draft.cashback_accrual_enabled" class="lw-hdr-cashback">
                <i>*</i> За этот лот кэшбэк не начисляется
              </span>
            </div>
            <div class="lw-hdr-scale">
              <button
                v-for="(s, idx) in draft.steps"
                :key="s._uid"
                type="button"
                class="lw-hdr-seg"
                :class="{
                  'lw-hdr-seg--done': idx < clampedPreviewStepIndex,
                  'lw-hdr-seg--active': idx === clampedPreviewStepIndex,
                  'lw-hdr-seg--upcoming': idx > clampedPreviewStepIndex,
                }"
                @click="previewStepIndex = idx"
              >
                <span class="lw-hdr-seg-text">{{ idx + 1 }}. {{ s.short_label || `Шаг ${idx + 1}` }}</span>
                <span class="lw-hdr-rail" aria-hidden="true"></span>
              </button>
            </div>
            <div class="lw-hdr-titles">
              <div
                v-for="(s, idx) in draft.steps"
                :key="`pt-${s._uid}`"
                class="lw-hdr-title"
                :class="{
                  'lw-hdr-title--active': idx === clampedPreviewStepIndex,
                  'lw-hdr-title--past': idx < clampedPreviewStepIndex,
                  'lw-hdr-title--future': idx > clampedPreviewStepIndex,
                }"
              >
                {{ s.title || s.short_label || `Шаг ${idx + 1}` }}
              </div>
            </div>
          </div>
        </div>
      </aside>
    </div>

    <!-- Футер мастера -->
    <footer class="lw-footer">
      <button type="button" class="lw-btn lw-btn--ghost" @click="$emit('cancel')">Отмена</button>
      <div class="lw-footer-right">
        <button
          v-if="currentStep > 0"
          type="button"
          class="lw-btn lw-btn--secondary"
          @click="currentStep -= 1; validationError = ''"
        >
          ← Назад
        </button>
        <button
          v-if="currentStep < wizardSteps.length - 1"
          type="button"
          class="lw-btn lw-btn--primary"
          @click="handleNextStep"
        >
          Далее →
        </button>
        <button
          v-else
          type="button"
          class="lw-btn lw-btn--primary"
          :disabled="isSaving"
          @click="handleSubmit"
        >
          {{ isSaving ? 'Сохранение…' : initialLot?.id ? 'Сохранить изменения' : 'Создать лот' }}
        </button>
      </div>
    </footer>
  </div>
</template>

<script setup lang="ts">
import { computed, reactive, ref } from 'vue'
import LotsCarousel from '@/components/lots/LotsCarousel.vue'
import type { PublicLot } from '@/stores/lots'

export interface WizardTarget {
  target_type: 'category' | 'group' | 'product'
  target_id: string
}

interface WizardStep {
  id?: string
  _uid: string
  _pickerTab: 'category' | 'group' | 'product' | 'cross_sell'
  _search: string
  _onlyInStock: boolean
  short_label: string
  title: string
  subtitle: string
  required_qty: number
  step_pricing_mode: 'included' | 'catalog' | 'gift' | 'fixed_price' | 'discount_rub' | 'percent_discount'
  step_price_value: number
  badge_label: string
  targets: WizardTarget[]
}

const props = defineProps<{
  initialLot?: any | null
  categories: Array<{ id: string; name: string }>
  groups: Array<{ id: string; name: string; categoryId?: string; parentId?: string | null; parent_group_id?: string | null }>
  products: Array<{ id: string; title: string; priceRub?: number; stock?: number; categoryId?: string; groupId?: string; is_cross_sell?: number | boolean }>
  isSaving?: boolean
}>()

const emit = defineEmits<{
  (e: 'cancel'): void
  (e: 'submit', payload: any): void
}>()

const wizardSteps = [
  { id: 'basics', label: 'Название и вид' },
  { id: 'steps', label: 'Шаги и товары' },
  { id: 'pricing', label: 'Цена и запуск' },
]

const themeOptions = [
  { value: 'red' as const, label: 'Красный', color: '#ed1729' },
  { value: 'blue' as const, label: 'Синий', color: '#155be9' },
  { value: 'graphite' as const, label: 'Графит', color: '#24262c' },
]

const customSwatches = ['#7c3aed', '#059669', '#ea580c', '#db2777', '#0891b2', '#ca8a04']
const HEX_RE = /^#[0-9a-fA-F]{6}$/

const pickerTabs = [
  { value: 'category' as const, label: 'Категории' },
  { value: 'group' as const, label: 'Линейки' },
  { value: 'product' as const, label: 'Товары' },
  { value: 'cross_sell' as const, label: 'Вдруг пригодится' },
]

function pickerTargetType(tab: WizardStep['_pickerTab']): 'category' | 'group' | 'product' {
  return tab === 'cross_sell' ? 'product' : tab
}

let uidCounter = 1
function makeStep(seed?: any): WizardStep {
  return {
    id: seed?.id ? String(seed.id) : undefined,
    _uid: `ws_${uidCounter++}`,
    _pickerTab: 'group',
    _search: '',
    _onlyInStock: true,
    short_label: seed?.short_label || '',
    title: seed?.title || '',
    subtitle: seed?.subtitle || '',
    required_qty: Number(seed?.required_qty || 1),
    step_pricing_mode: seed?.step_pricing_mode || 'catalog',
    step_price_value: Number(seed?.step_price_value || 0),
    badge_label: seed?.badge_label || '',
    targets: Array.isArray(seed?.targets)
      ? seed.targets.map((t: any) => ({ target_type: t.target_type, target_id: t.target_id }))
      : [],
  }
}

const quickPresets = [
  {
    id: 'pod-gift',
    label: 'Под + жидкость в подарок',
    title: 'Под + жидкость\nв подарок',
    kicker: 'ПОСТОЯННАЯ АКЦИЯ',
    description: 'Выбираешь устройство — получаешь жидкость из подборки в подарок',
    theme: 'blue' as const,
    cta_label: 'Выбрать устройство',
    pricing_mode: 'dynamic' as const,
    fixed_price: null,
    steps: [
      { short_label: 'Устройство', title: 'Начнём с устройства', subtitle: 'Выбери модель и цвет', required_qty: 1, step_pricing_mode: 'catalog' },
      { short_label: 'Жидкость', title: 'Теперь выбери жидкость', subtitle: 'Выбери линейку и вкус из подборки', required_qty: 1, step_pricing_mode: 'gift', badge_label: 'В подарок' },
    ],
  },
  {
    id: 'combo-25',
    label: 'Комбо 1+1 за 25 BYN',
    title: 'Снюс +\nпластинки',
    kicker: 'ЛОТ НЕДЕЛИ',
    description: 'Любой снюс и любые пластинки. Вкусы на выбор.',
    theme: 'red' as const,
    cta_label: 'Собрать',
    pricing_mode: 'fixed' as const,
    fixed_price: 25,
    steps: [
      { short_label: 'Позиция 1', title: 'Выбери первую позицию', subtitle: 'Любой вкус из подборки', required_qty: 1, step_pricing_mode: 'included' },
      { short_label: 'Позиция 2', title: 'Выбери вторую позицию', subtitle: 'Любой вкус из подборки', required_qty: 1, step_pricing_mode: 'included' },
    ],
  },
  {
    id: 'two-plus-one',
    label: '2 жидкости + расходник (30 BYN)',
    title: '2 жидкости\n+ расходник',
    kicker: 'ВЫГОДНЫЙ ЛОТ',
    description: 'Два любых вкуса линейки + расходник из подборки',
    theme: 'graphite' as const,
    cta_label: 'Собрать',
    pricing_mode: 'fixed' as const,
    fixed_price: 30,
    steps: [
      { short_label: '2 жидкости', title: 'Выбери 2 жидкости', subtitle: 'Можно разные вкусы', required_qty: 2, step_pricing_mode: 'included' },
      { short_label: 'Расходник', title: 'Теперь выбери расходник', subtitle: 'Картридж или испаритель', required_qty: 1, step_pricing_mode: 'included' },
    ],
  },
]

function applyPreset(preset: (typeof quickPresets)[number]) {
  draft.title = preset.title
  draft.kicker = preset.kicker
  draft.description = preset.description
  draft.theme = preset.theme
  draft.cta_label = preset.cta_label
  draft.pricing_mode = preset.pricing_mode
  draft.fixed_price = preset.fixed_price ?? 25
  draft.steps = preset.steps.map((s) => makeStep(s))
}

const groupById = computed(() => {
  const map = new Map<string, (typeof props.groups)[number]>()
  for (const g of props.groups) map.set(g.id, g)
  return map
})

const categoryNameById = computed(() => {
  const map = new Map<string, string>()
  for (const c of props.categories) map.set(c.id, c.name)
  return map
})

/** Для каждой группы — множество её ID + ID всех дочерних подгрупп (бренды → модели). */
const groupDescendantsMap = computed(() => {
  const childrenByParent = new Map<string, string[]>()
  for (const g of props.groups) {
    const parentId = g.parentId ?? g.parent_group_id ?? null
    if (!parentId) continue
    const list = childrenByParent.get(parentId) || []
    list.push(g.id)
    childrenByParent.set(parentId, list)
  }

  const result = new Map<string, Set<string>>()
  for (const g of props.groups) {
    const set = new Set<string>([g.id])
    const queue = [g.id]
    while (queue.length > 0) {
      const cur = queue.shift()!
      for (const childId of childrenByParent.get(cur) || []) {
        if (!set.has(childId)) {
          set.add(childId)
          queue.push(childId)
        }
      }
    }
    result.set(g.id, set)
  }
  return result
})

function expandGroupIds(ids: Iterable<string>): Set<string> {
  const expanded = new Set<string>()
  for (const id of ids) {
    const desc = groupDescendantsMap.value.get(id)
    if (desc) {
      for (const d of desc) expanded.add(d)
    } else {
      expanded.add(id)
    }
  }
  return expanded
}

const directGroupStockMap = computed(() => {
  const map = new Map<string, number>()
  for (const p of props.products) {
    if (!p.groupId) continue
    map.set(p.groupId, (map.get(p.groupId) || 0) + Number(p.stock || 0))
  }
  return map
})

const totalGroupStockMap = computed(() => {
  const map = new Map<string, number>()
  for (const g of props.groups) {
    const desc = groupDescendantsMap.value.get(g.id)
    let sum = 0
    if (desc) {
      for (const id of desc) sum += directGroupStockMap.value.get(id) || 0
    } else {
      sum = directGroupStockMap.value.get(g.id) || 0
    }
    map.set(g.id, sum)
  }
  return map
})

const categoryStockMap = computed(() => {
  const map = new Map<string, number>()
  for (const p of props.products) {
    if (!p.categoryId) continue
    map.set(p.categoryId, (map.get(p.categoryId) || 0) + Number(p.stock || 0))
  }
  return map
})

function stepAvailableStock(step: WizardStep): number {
  const catIds = new Set(step.targets.filter((t) => t.target_type === 'category').map((t) => t.target_id))
  const grpIds = expandGroupIds(step.targets.filter((t) => t.target_type === 'group').map((t) => t.target_id))
  const prodIds = new Set(step.targets.filter((t) => t.target_type === 'product').map((t) => t.target_id))
  let total = 0
  for (const p of props.products) {
    const stock = Number(p.stock || 0)
    if (stock <= 0) continue
    if (
      prodIds.has(p.id) ||
      (p.groupId && grpIds.has(p.groupId)) ||
      (p.categoryId && catIds.has(p.categoryId))
    ) {
      total += stock
    }
  }
  return total
}

const initialSteps: WizardStep[] =
  Array.isArray(props.initialLot?.steps) && props.initialLot.steps.length > 0
    ? props.initialLot.steps.map((s: any) => makeStep(s))
    : [
        makeStep({ short_label: 'Шаг 1', title: 'Выбери первую позицию', subtitle: 'Выбери вариант из подборки', required_qty: 1, step_pricing_mode: 'catalog' }),
        makeStep({ short_label: 'Шаг 2', title: 'Выбери вторую позицию', subtitle: 'Выбери вариант из подборки', required_qty: 1, step_pricing_mode: 'gift', badge_label: 'В подарок' }),
      ]

const draft = reactive({
  title: props.initialLot?.title || '',
  kicker: props.initialLot?.kicker || 'ЛОТ НЕДЕЛИ',
  description: props.initialLot?.description || '',
  image_url: (props.initialLot?.image_url || null) as string | null,
  image_scale: Number(props.initialLot?.image_scale ?? 1),
  image_offset_x: Number(props.initialLot?.image_offset_x ?? 0),
  image_offset_y: Number(props.initialLot?.image_offset_y ?? 0),
  theme: (props.initialLot?.theme || 'red') as string,
  cta_label: props.initialLot?.cta_label || 'Собрать',
  pricing_mode: (props.initialLot?.pricing_mode || 'fixed') as 'fixed' | 'dynamic' | 'discount_rub',
  fixed_price: props.initialLot?.fixed_price ?? 25,
  discount_rub: props.initialLot?.discount_rub ?? 5,
  old_price: props.initialLot?.old_price ?? null as number | null,
  cashback_accrual_enabled: Boolean(props.initialLot?.cashback_accrual_enabled ?? false),
  cashback_redemption_enabled: Boolean(props.initialLot?.cashback_redemption_enabled ?? true),
  cashback_level_progress_enabled: Boolean(props.initialLot?.cashback_level_progress_enabled ?? true),
  is_active: Boolean(props.initialLot?.is_active ?? true),
  steps: initialSteps,
})

const customThemeHex = ref(HEX_RE.test(String(props.initialLot?.theme || '')) ? String(props.initialLot.theme) : '#7c3aed')
const isCustomTheme = computed(() => HEX_RE.test(String(draft.theme || '')))

function selectCustomColor(hex: string) {
  customThemeHex.value = hex
  draft.theme = hex
}

function onCustomColorInput(event: Event) {
  const value = (event.target as HTMLInputElement).value
  if (HEX_RE.test(value)) {
    selectCustomColor(value)
  }
}

function clearImage() {
  draft.image_url = null
  resetImageTransform()
}

function resetImageTransform() {
  draft.image_scale = 1
  draft.image_offset_x = 0
  draft.image_offset_y = 0
}

function nudgeScale(delta: number) {
  draft.image_scale = Math.round(Math.max(0.5, Math.min(2.2, Number(draft.image_scale || 1) + delta)) * 100) / 100
}

function nudgeOffset(axis: 'x' | 'y', delta: number) {
  if (axis === 'x') {
    draft.image_offset_x = Math.max(-60, Math.min(60, Math.round(Number(draft.image_offset_x || 0) + delta)))
  } else {
    draft.image_offset_y = Math.max(-60, Math.min(60, Math.round(Number(draft.image_offset_y || 0) + delta)))
  }
}

const currentStep = ref(0)
const previewStepIndex = ref(0)
const clampedPreviewStepIndex = computed(() =>
  Math.max(0, Math.min(draft.steps.length - 1, previewStepIndex.value)),
)
const validationError = ref('')
const isUploadingImage = ref(false)

function roundByn(v: number): number {
  return Math.round((Number(v || 0) + Number.EPSILON) * 100) / 100
}

function formatByn(v: number): string {
  const n = roundByn(v)
  return Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/\.00$/, '')
}

function formatRange(minVal: number, maxVal: number): string {
  const a = formatByn(minVal)
  const b = formatByn(maxVal)
  return a === b ? a : `${a}–${b}`
}

function formatSavingRange(minSave: number, maxSave: number): string {
  const lo = Math.min(minSave, maxSave)
  const hi = Math.max(minSave, maxSave)
  if (hi <= 0 && lo <= 0) {
    if (lo === 0 && hi === 0) return '0 BYN'
    return `+${formatRange(Math.abs(hi), Math.abs(lo))} BYN`
  }
  const a = formatByn(Math.max(0, lo))
  const b = formatByn(Math.max(0, hi))
  return a === b ? `−${a} BYN` : `−${a}…${b} BYN`
}

const livePriceStats = computed(() => {
  let retailMin = 0
  let retailMax = 0
  let dynamicMin = 0
  let dynamicMax = 0
  let hasRealPrices = false

  for (const step of draft.steps) {
    const catIds = new Set(step.targets.filter((t) => t.target_type === 'category').map((t) => t.target_id))
    const grpIds = expandGroupIds(step.targets.filter((t) => t.target_type === 'group').map((t) => t.target_id))
    const prodIds = new Set(step.targets.filter((t) => t.target_type === 'product').map((t) => t.target_id))
    const qty = Math.max(1, Number(step.required_qty || 1))

    const matched = props.products.filter((p) => {
      const price = Number(p.priceRub || 0)
      if (price <= 0) return false
      return (
        prodIds.has(p.id) ||
        (p.groupId && grpIds.has(p.groupId)) ||
        (p.categoryId && catIds.has(p.categoryId))
      )
    })
    const inStock = matched.filter((p) => Number(p.stock || 0) > 0)
    const pool = inStock.length > 0 ? inStock : matched
    if (pool.length === 0) continue

    hasRealPrices = true
    const prices = pool.map((p) => Number(p.priceRub || 0))
    const stepRetailMin = roundByn(Math.min(...prices) * qty)
    const stepRetailMax = roundByn(Math.max(...prices) * qty)
    retailMin = roundByn(retailMin + stepRetailMin)
    retailMax = roundByn(retailMax + stepRetailMax)

    if (step.step_pricing_mode === 'gift') {
      // 0 BYN
    } else if (step.step_pricing_mode === 'fixed_price') {
      const v = Math.max(0, Number(step.step_price_value || 0))
      dynamicMin = roundByn(dynamicMin + v)
      dynamicMax = roundByn(dynamicMax + v)
    } else if (step.step_pricing_mode === 'discount_rub') {
      const d = Math.max(0, Number(step.step_price_value || 0))
      dynamicMin = roundByn(dynamicMin + Math.max(0, stepRetailMin - d))
      dynamicMax = roundByn(dynamicMax + Math.max(0, stepRetailMax - d))
    } else {
      dynamicMin = roundByn(dynamicMin + stepRetailMin)
      dynamicMax = roundByn(dynamicMax + stepRetailMax)
    }
  }

  let lotMin = retailMin
  let lotMax = retailMax
  if (draft.pricing_mode === 'fixed') {
    const f = Math.max(0, Number(draft.fixed_price || 0))
    lotMin = roundByn(f)
    lotMax = roundByn(f)
  } else if (draft.pricing_mode === 'discount_rub') {
    const d = Math.max(0, Number(draft.discount_rub || 0))
    lotMin = roundByn(Math.max(0, retailMin - d))
    lotMax = roundByn(Math.max(0, retailMax - d))
  } else {
    lotMin = dynamicMin
    lotMax = dynamicMax
  }

  const savingMin = roundByn(retailMin - lotMin)
  const savingMax = roundByn(retailMax - lotMax)
  const isOverpriced = hasRealPrices && (lotMin > retailMin || lotMax > retailMax)

  return {
    hasRealPrices,
    retailMin,
    retailMax,
    lotMin,
    lotMax,
    savingMin,
    savingMax,
    isOverpriced,
  }
})

const previewLot = computed<PublicLot>(() => ({
  id: props.initialLot?.id || 'preview',
  title: draft.title || 'Название лота',
  kicker: draft.kicker || '',
  description: draft.description || 'Описание лота появится здесь',
  image_url: draft.image_url,
  image_scale: draft.image_scale,
  image_offset_x: draft.image_offset_x,
  image_offset_y: draft.image_offset_y,
  theme: draft.theme,
  cta_label: draft.cta_label || 'Собрать',
  pricing_mode: draft.pricing_mode,
  fixed_price: draft.pricing_mode === 'fixed' ? Number(draft.fixed_price || 0) : null,
  discount_rub: draft.pricing_mode === 'discount_rub' ? Number(draft.discount_rub || 0) : null,
  old_price: draft.pricing_mode === 'fixed' && draft.old_price ? Number(draft.old_price) : null,
  cashback_accrual_enabled: draft.cashback_accrual_enabled,
  cashback_redemption_enabled: draft.cashback_redemption_enabled,
  cashback_level_progress_enabled: draft.cashback_level_progress_enabled,
  is_active: draft.is_active,
  display_order: 0,
  steps: [],
}))

function addLotStep() {
  const num = draft.steps.length + 1
  draft.steps.push(
    makeStep({
      short_label: `Шаг ${num}`,
      title: `Выбери позицию ${num}`,
      subtitle: '',
      required_qty: 1,
      step_pricing_mode: 'catalog',
    }),
  )
}

function removeStep(index: number) {
  if (draft.steps.length <= 1) return
  draft.steps.splice(index, 1)
}

function moveStep(index: number, delta: -1 | 1) {
  const target = index + delta
  if (target < 0 || target >= draft.steps.length) return
  const [moved] = draft.steps.splice(index, 1)
  draft.steps.splice(target, 0, moved)
}

function targetTypeBadge(type: 'category' | 'group' | 'product') {
  if (type === 'category') return 'Кат.'
  if (type === 'group') return 'Лин.'
  return 'Тов.'
}

function resolveTargetLabel(type: 'category' | 'group' | 'product', id: string): string {
  if (type === 'category') return props.categories.find((c) => c.id === id)?.name || id
  if (type === 'group') return props.groups.find((g) => g.id === id)?.name || id
  return props.products.find((p) => p.id === id)?.title || id
}

function hasTarget(step: WizardStep, type: 'category' | 'group' | 'product', id: string): boolean {
  return step.targets.some((t) => t.target_type === type && t.target_id === id)
}

function toggleTarget(step: WizardStep, type: 'category' | 'group' | 'product', id: string) {
  const idx = step.targets.findIndex((t) => t.target_type === type && t.target_id === id)
  if (idx >= 0) {
    step.targets.splice(idx, 1)
  } else {
    step.targets.push({ target_type: type, target_id: id })
  }
}

function filteredPickerOptions(step: WizardStep): Array<{ id: string; name: string; meta?: string }> {
  const q = step._search.trim().toLowerCase()
  const hasProductsLoaded = props.products.length > 0
  const onlyInStock = step._onlyInStock && hasProductsLoaded
  if (step._pickerTab === 'category') {
    return props.categories
      .filter((c) => !q || c.name.toLowerCase().includes(q))
      .map((c) => {
        const stockSum = categoryStockMap.value.get(c.id) || 0
        return {
          id: c.id,
          name: c.name,
          meta: hasProductsLoaded ? `ост. ${stockSum} шт.` : 'загрузка…',
          stockSum,
        }
      })
      .filter((c) => !onlyInStock || c.stockSum > 0)
      .slice(0, 60)
  }
  if (step._pickerTab === 'group') {
    return props.groups
      .map((g) => {
        const stockSum = totalGroupStockMap.value.get(g.id) || 0
        const parentId = g.parentId ?? g.parent_group_id ?? null
        const parentName = parentId ? groupById.value.get(parentId)?.name || '' : ''
        const catName = g.categoryId ? categoryNameById.value.get(g.categoryId) || '' : ''
        const pathParts = [catName, parentName].filter(Boolean)
        const metaPrefix = pathParts.length ? `${pathParts.join(' › ')} · ` : ''
        return {
          id: g.id,
          name: g.name,
          searchHaystack: `${g.name} ${parentName} ${catName}`.toLowerCase(),
          meta: hasProductsLoaded ? `${metaPrefix}ост. ${stockSum}` : pathParts.join(' › '),
          stockSum,
        }
      })
      .filter((g) => (!q || g.searchHaystack.includes(q)) && (!onlyInStock || g.stockSum > 0))
      .slice(0, 80)
  }
  if (step._pickerTab === 'cross_sell') {
    return props.products
      .filter((p) => {
        if (!Number(p.is_cross_sell || 0)) return false
        if (onlyInStock && Number(p.stock || 0) <= 0) return false
        if (!q) return true
        return p.title.toLowerCase().includes(q)
      })
      .slice(0, 80)
      .map((p) => {
        const catName = p.categoryId ? categoryNameById.value.get(p.categoryId) || '' : ''
        return {
          id: p.id,
          name: p.title,
          meta: `${catName ? `${catName} · ` : ''}${p.priceRub ?? 0} BYN · ост. ${p.stock ?? 0}`,
        }
      })
  }
  return props.products
    .filter((p) => {
      if (onlyInStock && Number(p.stock || 0) <= 0) return false
      if (!q) return true
      const groupName = p.groupId ? groupById.value.get(p.groupId)?.name || '' : ''
      return p.title.toLowerCase().includes(q) || groupName.toLowerCase().includes(q)
    })
    .slice(0, 80)
    .map((p) => {
      const groupName = p.groupId ? groupById.value.get(p.groupId)?.name || '' : ''
      const tag = Number(p.is_cross_sell || 0) ? 'Вдруг пригодится' : groupName
      return {
        id: p.id,
        name: p.title,
        meta: `${tag ? `${tag} · ` : ''}${p.priceRub ?? 0} BYN · ост. ${p.stock ?? 0}`,
      }
    })
}

async function handleImageUpload(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  if (!file) return
  isUploadingImage.value = true
  validationError.value = ''
  try {
    const fd = new FormData()
    fd.append('files', file)
    const res = await fetch('/api/admin/upload', {
      method: 'POST',
      credentials: 'include',
      body: fd,
    })
    const data = await res.json()
    if (!res.ok) throw new Error(data?.error || 'Ошибка загрузки картинки')
    const url = Array.isArray(data?.urls) ? data.urls[0] : data?.url
    if (url) draft.image_url = url
  } catch (err: any) {
    validationError.value = err?.message || 'Не удалось загрузить картинку'
  } finally {
    isUploadingImage.value = false
    input.value = ''
  }
}

function validateStep(stepIdx: number): boolean {
  validationError.value = ''
  if (stepIdx === 0) {
    if (!draft.title.trim()) {
      validationError.value = 'Укажите название лота'
      return false
    }
  }
  if (stepIdx === 1) {
    for (let i = 0; i < draft.steps.length; i++) {
      const s = draft.steps[i]
      if (!s.short_label.trim()) {
        validationError.value = `Укажите короткое название для шага ${i + 1}`
        return false
      }
      if (!s.targets.length) {
        validationError.value = `Выберите хотя бы одну категорию, линейку или товар для шага «${s.short_label}»`
        return false
      }
    }
  }
  if (stepIdx === 2) {
    if (draft.pricing_mode === 'fixed' && (!Number.isFinite(Number(draft.fixed_price)) || Number(draft.fixed_price) < 0)) {
      validationError.value = 'Укажите корректную фиксированную цену лота'
      return false
    }
    if (draft.pricing_mode === 'discount_rub' && (!Number.isFinite(Number(draft.discount_rub)) || Number(draft.discount_rub) <= 0)) {
      validationError.value = 'Укажите корректную скидку в рублях (больше 0)'
      return false
    }
  }
  return true
}

function tryGoStep(targetIdx: number) {
  if (targetIdx <= currentStep.value) {
    currentStep.value = targetIdx
    validationError.value = ''
    return
  }
  for (let i = currentStep.value; i < targetIdx; i++) {
    if (!validateStep(i)) return
  }
  currentStep.value = targetIdx
}

function handleNextStep() {
  if (!validateStep(currentStep.value)) return
  currentStep.value += 1
}

function handleSubmit() {
  for (let i = 0; i < 3; i++) {
    if (!validateStep(i)) {
      currentStep.value = i
      return
    }
  }
  emit('submit', {
    title: draft.title.trim(),
    kicker: draft.kicker.trim(),
    description: draft.description.trim(),
    image_url: draft.image_url,
    image_scale: draft.image_scale,
    image_offset_x: draft.image_offset_x,
    image_offset_y: draft.image_offset_y,
    theme: draft.theme,
    cta_label: draft.cta_label.trim() || 'Собрать',
    pricing_mode: draft.pricing_mode,
    fixed_price: draft.pricing_mode === 'fixed' ? Number(draft.fixed_price || 0) : null,
    discount_rub: draft.pricing_mode === 'discount_rub' ? Number(draft.discount_rub || 0) : null,
    old_price: draft.pricing_mode === 'fixed' && draft.old_price ? Number(draft.old_price) : null,
    cashback_accrual_enabled: draft.cashback_accrual_enabled,
    cashback_redemption_enabled: draft.cashback_redemption_enabled,
    cashback_level_progress_enabled: draft.cashback_level_progress_enabled,
    is_active: draft.is_active,
    steps: draft.steps.map((s) => ({
      ...(s.id ? { id: s.id } : {}),
      short_label: s.short_label.trim(),
      title: s.title.trim() || s.short_label.trim(),
      subtitle: s.subtitle.trim(),
      required_qty: Math.max(1, Number(s.required_qty || 1)),
      step_pricing_mode: draft.pricing_mode === 'fixed' || draft.pricing_mode === 'discount_rub' ? 'included' : s.step_pricing_mode,
      step_price_value: Number(s.step_price_value || 0),
      badge_label: s.badge_label.trim(),
      targets: s.targets,
    })),
  })
}
</script>

<style scoped>
.lot-wizard {
  display: flex;
  flex-direction: column;
  gap: 16px;
  min-height: 100%;
}

.lw-stepper {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px;
}

.lw-step-pill {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 10px;
  border-radius: 12px;
  border: 1px solid #e5e7eb;
  background: #f9fafb;
  color: #6b7280;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
  text-align: left;
}

.lw-step-pill--active {
  border-color: #ed1729;
  background: #fff5f6;
  color: #111827;
}

.lw-step-pill--done {
  border-color: #d1fae5;
  background: #ecfdf5;
  color: #065f46;
}

.lw-step-num {
  width: 22px;
  height: 22px;
  border-radius: 7px;
  display: grid;
  place-items: center;
  background: #e5e7eb;
  color: #374151;
  font-size: 11px;
  font-weight: 800;
  flex: none;
}

.lw-step-pill--active .lw-step-num {
  background: #ed1729;
  color: #ffffff;
}

.lw-step-pill--done .lw-step-num {
  background: #10b981;
  color: #ffffff;
}

.lw-body {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 360px;
  gap: 18px;
  align-items: start;
}

@media (max-width: 960px) {
  .lw-body {
    grid-template-columns: 1fr;
  }
  .lw-stepper {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

.lw-section {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.lw-section-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
}

.lw-heading {
  margin: 0;
  font-size: 16px;
  font-weight: 700;
  color: #111827;
}

.lw-sub {
  margin: 4px 0 0;
  font-size: 12.5px;
  color: #6b7280;
}

.lw-grid-2 {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
}

.lw-grid-3 {
  display: grid;
  grid-template-columns: 1fr 1.3fr 110px;
  gap: 10px;
}

.lw-field {
  display: flex;
  flex-direction: column;
  gap: 5px;
  font-size: 12.5px;
  font-weight: 600;
  color: #374151;
}

.lw-field small {
  font-weight: 400;
  color: #6b7280;
  font-size: 11px;
}

.lw-input {
  width: 100%;
  border: 1px solid #d1d5db;
  border-radius: 10px;
  padding: 8px 11px;
  font-size: 13px;
  color: #111827;
  background: #ffffff;
  outline: none;
}

.lw-input:focus {
  border-color: #ed1729;
}

.lw-theme-row {
  display: flex;
  gap: 8px;
}

.lw-theme-btn {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  padding: 8px 10px;
  border-radius: 10px;
  border: 1px solid #d1d5db;
  background: #ffffff;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
}

.lw-theme-btn--active {
  border-color: #111827;
  background: #f3f4f6;
}

.lw-theme-dot {
  width: 12px;
  height: 12px;
  border-radius: 50%;
}

.lw-upload-box {
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 12px;
  border: 1px dashed #cbd5e1;
  border-radius: 12px;
  background: #f8fafc;
}

.lw-upload-preview {
  display: flex;
  align-items: center;
  gap: 10px;
}

.lw-upload-preview img {
  width: 64px;
  height: 64px;
  object-fit: contain;
  border-radius: 10px;
  background: #ffffff;
  border: 1px solid #e5e7eb;
}

.lw-upload-trigger {
  display: inline-flex;
  align-items: center;
  padding: 8px 14px;
  border-radius: 10px;
  background: #111827;
  color: #ffffff;
  font-size: 12.5px;
  font-weight: 600;
  cursor: pointer;
}

.lw-steps-list {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.lw-step-card {
  border: 1px solid #e5e7eb;
  border-radius: 14px;
  padding: 14px;
  background: #fafbfc;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.lw-step-card-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.lw-step-card-actions {
  display: flex;
  gap: 6px;
}

.lw-icon-btn {
  width: 28px;
  height: 28px;
  border-radius: 8px;
  border: 1px solid #d1d5db;
  background: #ffffff;
  cursor: pointer;
  font-weight: 700;
}

.lw-icon-btn:disabled {
  opacity: 0.4;
  cursor: default;
}

.lw-icon-btn--danger {
  color: #dc2626;
}

.lw-targets-selected {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.lw-targets-title {
  font-size: 12px;
  font-weight: 700;
  color: #374151;
}

.lw-targets-empty {
  font-size: 12px;
  color: #9ca3af;
}

.lw-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.lw-chip {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 4px 8px;
  border-radius: 999px;
  background: #eef2ff;
  color: #1e3a8a;
  font-size: 12px;
}

.lw-chip--category {
  background: #fef3c7;
  color: #92400e;
}

.lw-chip--product {
  background: #ecfdf5;
  color: #065f46;
}

.lw-chip small {
  font-size: 10px;
  opacity: 0.75;
  font-weight: 700;
}

.lw-chip button {
  border: 0;
  background: transparent;
  cursor: pointer;
  font-weight: 800;
  color: inherit;
  padding: 0 2px;
}

.lw-picker {
  border: 1px solid #e5e7eb;
  border-radius: 12px;
  background: #ffffff;
  overflow: hidden;
}

.lw-picker-tabs {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 8px;
  background: #f3f4f6;
  border-bottom: 1px solid #e5e7eb;
}

.lw-picker-tab {
  border: 0;
  padding: 5px 10px;
  border-radius: 8px;
  background: transparent;
  color: #4b5563;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
}

.lw-picker-tab--active {
  background: #ffffff;
  color: #111827;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.08);
}

.lw-picker-search {
  margin-left: auto;
  border: 1px solid #d1d5db;
  border-radius: 8px;
  padding: 5px 9px;
  font-size: 12px;
  width: 170px;
  background: #ffffff;
}

.lw-picker-list {
  max-height: 175px;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
}

.lw-picker-row {
  border: 0;
  border-bottom: 1px solid #f3f4f6;
  background: #ffffff;
  padding: 7px 10px;
  display: flex;
  align-items: center;
  gap: 8px;
  text-align: left;
  cursor: pointer;
  font-size: 12.5px;
}

.lw-picker-row:hover {
  background: #f9fafb;
}

.lw-picker-row--selected {
  background: #fff5f6;
}

.lw-picker-check {
  width: 20px;
  height: 20px;
  border-radius: 6px;
  display: grid;
  place-items: center;
  background: #f3f4f6;
  font-weight: 800;
  font-size: 11px;
  flex: none;
}

.lw-picker-row--selected .lw-picker-check {
  background: #ed1729;
  color: #ffffff;
}

.lw-picker-name {
  flex: 1;
  color: #111827;
  font-weight: 500;
}

.lw-picker-meta {
  color: #6b7280;
  font-size: 11px;
}

.lw-picker-empty {
  padding: 14px;
  text-align: center;
  font-size: 12px;
  color: #9ca3af;
}

.lw-mode-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
}

.lw-mode-card {
  border: 1.5px solid #e5e7eb;
  border-radius: 14px;
  padding: 12px;
  background: #ffffff;
  text-align: left;
  cursor: pointer;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.lw-mode-card--active {
  border-color: #ed1729;
  background: #fff5f6;
}

.lw-mode-card strong {
  font-size: 13px;
  color: #111827;
}

.lw-mode-card span {
  font-size: 11.5px;
  color: #6b7280;
}

.lw-mt {
  margin-top: 6px;
}

.lw-dynamic-steps {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.lw-dyn-row {
  display: grid;
  grid-template-columns: 140px 1fr 100px 120px;
  gap: 8px;
  align-items: center;
  padding: 8px 10px;
  border-radius: 10px;
  background: #f9fafb;
  border: 1px solid #e5e7eb;
}

.lw-dyn-title {
  display: flex;
  flex-direction: column;
  font-size: 12.5px;
}

.lw-dyn-title small {
  font-size: 11px;
  color: #6b7280;
}

.lw-cashback-box {
  margin-top: 8px;
  padding: 14px;
  border-radius: 14px;
  background: #f8fafc;
  border: 1px solid #e2e8f0;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.lw-cashback-box h4 {
  margin: 0;
  font-size: 13.5px;
  font-weight: 700;
  color: #111827;
}

.lw-check-row {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  cursor: pointer;
}

.lw-check-row input {
  margin-top: 3px;
  width: 16px;
  height: 16px;
  accent-color: #ed1729;
}

.lw-check-row span {
  display: flex;
  flex-direction: column;
  gap: 2px;
  font-size: 13px;
}

.lw-check-row small {
  font-size: 11.5px;
  color: #6b7280;
}

.lw-summary-card {
  border: 1px solid #e5e7eb;
  border-radius: 14px;
  background: #ffffff;
  overflow: hidden;
}

.lw-summary-row {
  display: flex;
  justify-content: space-between;
  gap: 12px;
  padding: 10px 14px;
  border-bottom: 1px solid #f3f4f6;
  font-size: 13px;
}

.lw-summary-row:last-child {
  border-bottom: 0;
}

.lw-summary-row span {
  color: #6b7280;
}

.lw-summary-row strong {
  color: #111827;
  text-align: right;
}

.lw-preview-pane {
  position: sticky;
  top: 0;
  padding: 14px;
  border-radius: 16px;
  background: #f1f4f9;
  border: 1px solid #e2e8f0;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.lw-preview-caption {
  font-size: 11.5px;
  font-weight: 700;
  color: #64748b;
  text-transform: uppercase;
  letter-spacing: 0.04em;
}

.lw-preview-wrap {
  width: 100%;
  max-width: 390px;
  margin: 0 auto;
  padding: 0 16px;
  box-sizing: border-box;
}

.lw-error {
  margin: 0;
  padding: 10px 12px;
  border-radius: 10px;
  background: #fef2f2;
  color: #b91c1c;
  font-size: 12.5px;
  font-weight: 600;
}

.lw-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-top: auto;
  padding: 12px 0 4px;
  border-top: 1px solid #e5e7eb;
  position: sticky;
  bottom: 0;
  background: #ffffff;
  z-index: 5;
}

.lw-footer-right {
  display: flex;
  gap: 8px;
}

.lw-btn {
  border: 0;
  border-radius: 10px;
  padding: 9px 16px;
  font-size: 13px;
  font-weight: 700;
  cursor: pointer;
}

.lw-btn--primary {
  background: linear-gradient(135deg, #fb3848, #ed1729 60%, #d81022);
  color: #ffffff;
}

.lw-btn--primary:disabled {
  opacity: 0.6;
  cursor: default;
}

.lw-btn--secondary {
  background: #f3f4f6;
  color: #111827;
}

.lw-btn--ghost {
  background: transparent;
  color: #6b7280;
}

.lw-btn--danger-sm {
  padding: 5px 10px;
  font-size: 11.5px;
  background: #fee2e2;
  color: #b91c1c;
}

.lw-presets {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 10px 12px;
  border-radius: 12px;
  background: #f8fafc;
  border: 1px solid #e2e8f0;
}

.lw-presets-label {
  font-size: 11.5px;
  font-weight: 700;
  color: #64748b;
}

.lw-presets-row {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.lw-preset-btn {
  border: 1px solid #cbd5e1;
  background: #ffffff;
  color: #1e293b;
  border-radius: 999px;
  padding: 5px 11px;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
}

.lw-preset-btn:hover {
  border-color: #ed1729;
  color: #ed1729;
  background: #fff5f6;
}

.lw-step-head-left {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.lw-step-stock-badge {
  font-size: 11px;
  font-weight: 700;
  padding: 2px 8px;
  border-radius: 999px;
}

.lw-step-stock-badge--ok {
  background: #dcfce7;
  color: #166534;
}

.lw-step-stock-badge--warn {
  background: #fef3c7;
  color: #92400e;
}

.lw-only-stock {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  margin-left: auto;
  font-size: 11.5px;
  font-weight: 600;
  color: #4b5563;
  cursor: pointer;
  white-space: nowrap;
}

.lw-only-stock input {
  accent-color: #ed1729;
}

.lw-preview-steps {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding-top: 8px;
  border-top: 1px solid #e2e8f0;
}

.lw-preview-pills {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.lw-preview-step-chip {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 4px 8px;
  border-radius: 9px;
  background: #ffffff;
  border: 1px solid #e2e8f0;
  font-size: 11.5px;
  color: #1f2937;
}

.lw-preview-step-chip i {
  font-style: normal;
  width: 17px;
  height: 17px;
  border-radius: 5px;
  background: #ed1729;
  color: #ffffff;
  display: grid;
  place-items: center;
  font-size: 10px;
  font-weight: 800;
}

.lw-preview-step-chip small {
  color: #6b7280;
  font-weight: 700;
}

/* Custom color picker */
.lw-theme-btn--custom {
  position: relative;
  overflow: hidden;
}

.lw-color-native {
  position: absolute;
  inset: 0;
  opacity: 0;
  width: 100%;
  height: 100%;
  cursor: pointer;
}

.lw-custom-color-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  margin-top: 6px;
  padding: 8px 10px;
  border-radius: 10px;
  background: #f8fafc;
  border: 1px solid #e2e8f0;
}

.lw-swatches {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}

.lw-swatch {
  width: 22px;
  height: 22px;
  border-radius: 999px;
  border: 2px solid #ffffff;
  box-shadow: 0 0 0 1px rgba(15, 23, 42, 0.16);
  cursor: pointer;
  padding: 0;
  transition: transform 0.12s ease;
}

.lw-swatch:hover {
  transform: scale(1.1);
}

.lw-swatch--active {
  box-shadow: 0 0 0 2px #111827;
}

.lw-hex-badge {
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 11px;
  font-weight: 700;
  color: #475569;
  padding: 2px 7px;
  border-radius: 6px;
  background: #ffffff;
  border: 1px solid #e2e8f0;
}

/* Image position & scale editor */
.lw-img-editor {
  margin-top: 8px;
  padding: 12px 14px;
  border-radius: 12px;
  background: #f8fafc;
  border: 1px solid #e2e8f0;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.lw-img-editor-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}

.lw-img-editor-head strong {
  font-size: 12px;
  font-weight: 700;
  color: #1f2937;
}

.lw-img-reset {
  border: 1px solid #d1d5db;
  background: #ffffff;
  color: #374151;
  border-radius: 8px;
  padding: 4px 10px;
  font-size: 11px;
  font-weight: 600;
  cursor: pointer;
}

.lw-img-reset:disabled {
  opacity: 0.45;
  cursor: default;
}

.lw-img-controls {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.lw-slider-row {
  display: grid;
  grid-template-columns: 112px minmax(0, 1fr) 54px;
  align-items: center;
  gap: 10px;
  font-size: 11.5px;
  font-weight: 600;
  color: #4b5563;
}

.lw-slider-row b {
  text-align: right;
  font-size: 11.5px;
  font-variant-numeric: tabular-nums;
  color: #111827;
}

.lw-slider-wrap {
  display: flex;
  align-items: center;
  gap: 6px;
}

.lw-nudge-btn {
  width: 24px;
  height: 24px;
  border-radius: 7px;
  border: 1px solid #d1d5db;
  background: #ffffff;
  color: #1f2937;
  font-size: 12px;
  font-weight: 700;
  cursor: pointer;
  display: grid;
  place-items: center;
  flex: none;
}

.lw-range {
  flex: 1;
  accent-color: #ed1729;
  cursor: pointer;
}

/* 3-column pricing mode & discount example */
.lw-mode-grid--3 {
  grid-template-columns: repeat(3, minmax(0, 1fr));
}

@media (max-width: 720px) {
  .lw-mode-grid--3 {
    grid-template-columns: 1fr;
  }
}

.lw-discount-example {
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: 4px;
  padding: 10px 14px;
  border-radius: 12px;
  background: #f0fdf4;
  border: 1px solid #bbf7d0;
}

.lw-discount-example span {
  font-size: 11px;
  font-weight: 700;
  text-transform: uppercase;
  color: #15803d;
}

.lw-discount-example strong {
  font-size: 13.5px;
  font-weight: 800;
  color: #14532d;
}

.lw-discount-example small {
  font-size: 11px;
  color: #166534;
}

/* Interactive live preview of LotAssemblyHeader */
.lw-preview-steps-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.lw-preview-hint {
  font-size: 10.5px;
  color: #94a3b8;
  font-weight: 600;
}

.lw-hdr-preview {
  padding: 12px 12px 10px;
  border-radius: 16px;
  background: #f5f7fa;
  border: 1px solid #e2e8f0;
  font-family: 'Montserrat', -apple-system, BlinkMacSystemFont, sans-serif;
  --p-curve: cubic-bezier(0.22, 0.74, 0.24, 1);
}

.lw-hdr-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 12px;
}

.lw-hdr-cancel {
  background: #eceef2;
  border-radius: 9px;
  color: #555863;
  font-size: 10px;
  font-weight: 700;
  min-height: 25px;
  padding: 0 9px;
  display: inline-flex;
  align-items: center;
  flex: none;
}

.lw-hdr-cashback {
  font-size: 9.5px;
  line-height: 1.25;
  font-weight: 500;
  color: #848993;
  text-align: right;
}

.lw-hdr-cashback i {
  font-style: normal;
  color: #d96373;
  font-weight: 700;
}

.lw-hdr-scale {
  display: flex;
  align-items: flex-end;
  gap: 4px;
  width: 100%;
  margin-bottom: 12px;
}

.lw-hdr-seg {
  border: 0;
  padding: 0;
  background: transparent;
  min-width: 0;
  display: flex;
  flex-direction: column;
  justify-content: flex-end;
  gap: 4px;
  flex: 1 1 0px;
  overflow: hidden;
  text-align: left;
  cursor: pointer;
  transition: flex-grow 500ms var(--p-curve), flex-basis 500ms var(--p-curve);
}

.lw-hdr-seg--done {
  flex-grow: 0;
  flex-shrink: 0;
  flex-basis: 24px;
}

.lw-hdr-seg-text {
  display: block;
  min-height: 13px;
  line-height: 13px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  font-size: 10px;
  font-weight: 650;
  color: #9297a1;
  transition: color 250ms ease, opacity 180ms ease;
}

.lw-hdr-seg--active .lw-hdr-seg-text {
  font-weight: 700;
  color: #34373e;
}

.lw-hdr-seg--done .lw-hdr-seg-text {
  opacity: 0;
  pointer-events: none;
}

.lw-hdr-rail {
  display: block;
  position: relative;
  height: 4px;
  border-radius: 9px;
  overflow: hidden;
  background: #e1e4e9;
  transition: background-color 230ms ease;
}

.lw-hdr-rail::after {
  content: "";
  position: absolute;
  inset: 0;
  background: linear-gradient(135deg, #fc3950, #df102f);
  border-radius: 9px;
  transform-origin: left;
  transform: scaleX(0);
  transition: transform 520ms var(--p-curve), opacity 220ms ease;
}

.lw-hdr-seg--active .lw-hdr-rail::after {
  transform: scaleX(1);
}

.lw-hdr-seg--done .lw-hdr-rail {
  background: #c8cdd6;
}

.lw-hdr-seg--done .lw-hdr-rail::after {
  transform: scaleX(1);
  opacity: 0;
}

.lw-hdr-titles {
  display: grid;
  overflow: hidden;
}

.lw-hdr-title {
  grid-area: 1 / 1;
  font-size: 16px;
  line-height: 1.15;
  letter-spacing: -0.45px;
  font-weight: 800;
  color: #353638;
  opacity: 0;
  transform: translate3d(18px, 0, 0);
  pointer-events: none;
  transition: opacity 280ms ease, transform 420ms var(--p-curve);
}

.lw-hdr-title--active {
  opacity: 1;
  transform: none;
  pointer-events: auto;
}

.lw-hdr-title--past {
  transform: translate3d(-18px, 0, 0);
}

/* Live price calculator & publish box on Step 3 */
.lw-field-head-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.lw-autofill-btn {
  border: 0;
  background: #eff6ff;
  color: #1d4ed8;
  border-radius: 7px;
  padding: 2px 8px;
  font-size: 11px;
  font-weight: 700;
  cursor: pointer;
  white-space: nowrap;
}

.lw-autofill-btn:hover {
  background: #dbeafe;
}

.lw-calc-card {
  padding: 13px 14px;
  border-radius: 14px;
  background: #f8fafc;
  border: 1px solid #e2e8f0;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.lw-calc-card--warn {
  background: #fef2f2;
  border-color: #fecaca;
}

.lw-calc-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
}

.lw-calc-head strong {
  font-size: 12.5px;
  font-weight: 700;
  color: #1f2937;
}

.lw-calc-muted {
  font-size: 11.5px;
  color: #64748b;
}

.lw-calc-badge {
  font-size: 11px;
  font-weight: 700;
  padding: 2px 9px;
  border-radius: 999px;
}

.lw-calc-badge--ok {
  background: #dcfce7;
  color: #15803d;
}

.lw-calc-badge--warn {
  background: #fee2e2;
  color: #b91c1c;
}

.lw-calc-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px;
}

@media (max-width: 640px) {
  .lw-calc-grid {
    grid-template-columns: 1fr;
  }
}

.lw-calc-cell {
  background: #ffffff;
  border: 1px solid #e5e7eb;
  border-radius: 10px;
  padding: 9px 11px;
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.lw-calc-cell span {
  font-size: 11px;
  color: #6b7280;
  font-weight: 600;
}

.lw-calc-cell strong {
  font-size: 14.5px;
  font-weight: 800;
  color: #111827;
  font-variant-numeric: tabular-nums;
}

.lw-calc-num--ok {
  color: #15803d !important;
}

.lw-calc-num--warn {
  color: #dc2626 !important;
}

.lw-publish-box {
  padding: 12px 14px;
  border-radius: 14px;
  background: #f8fafc;
  border: 1px solid #e2e8f0;
}
</style>
