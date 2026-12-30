<template>
  <div class="cv2-root" data-test="catalog-v2-root">
    <!-- Шапка -->
    <header class="cv2-header">
      <h1 class="cv2-title">Каталог 2.0</h1>

      <div class="cv2-search">
        <MagnifyingGlassIcon class="h-4 w-4 shrink-0" aria-hidden="true" />
        <input
          v-model="searchQuery"
          type="search"
          :placeholder="isRestView ? 'Найти линейку или вкус' : 'Найти категорию, линейку или товар'"
          aria-label="Поиск по каталогу"
          data-test="catalog-v2-search"
        />
        <button
          v-if="searchQuery"
          type="button"
          class="cv2-btn cv2-btn--flat !p-1"
          aria-label="Очистить поиск"
          @click="searchQuery = ''"
        >
          <XMarkIcon class="h-4 w-4" />
        </button>
      </div>

      <div class="cv2-header-actions">
        <button type="button" class="cv2-btn" data-test="catalog-v2-tools-btn" @click="toolsModalOpen = true">
          Инструменты
        </button>
        <button
          v-if="!isRestView"
          type="button"
          class="cv2-btn cv2-btn--primary"
          data-test="catalog-v2-create-btn"
          @click="onCreateClick"
        >
          <PlusIcon class="h-4 w-4" />
          <span>{{ isCategoryOrGroupTarget ? 'Добавить линейку' : 'Добавить категорию' }}</span>
        </button>
      </div>
    </header>

    <!-- Хлебные крошки -->
    <nav
      v-if="!isSearching && breadcrumbs.length > 1"
      class="cv2-crumb"
      aria-label="Путь в каталоге"
      data-test="catalog-v2-breadcrumbs"
    >
      <template v-for="(crumb, idx) in breadcrumbs" :key="`${crumb.key}-${idx}`">
        <ChevronRightIcon v-if="idx > 0" class="cv2-crumb-sep" aria-hidden="true" />
        <button
          type="button"
          class="cv2-crumb-btn"
          :class="{ 'is-last': idx === breadcrumbs.length - 1 }"
          @click="navigateToTarget(crumb.target)"
        >
          {{ crumb.label }}
        </button>
      </template>
    </nav>

    <!-- Загрузка дерева -->
    <div v-if="loadingTree && !tree" class="cv2-section">
      <div class="cv2-empty-box">Загружаем каталог…</div>
    </div>

    <!-- Основной 2-колоночный каркас -->
    <div v-else class="cv2-layout">
      <CatalogV2TreeNav
        :categories="categories"
        :groups="groups"
        :target="target"
        :expanded-keys="expandedKeys"
        :active-category-ids="activePath.categoryIds"
        :active-group-ids="activePath.groupIds"
        :control-alert-count="controlAlertCount"
        :only-stock="onlyStock"
        :reordering-categories="reorderingCategories"
        :reordering-lineups="reorderingLineups"
        :reorder-category-id="reorderCategoryId"
        :order-save-status="orderSaveStatus"
        :can-start-lineup-order="canStartAnyLineupOrder"
        :saving-order="savingOrder"
        :day-tick="dayTick"
        @select-category="goToCategory"
        @select-group="goToGroup"
        @toggle-expand="toggleExpand"
        @select-rest="goToRest"
        @select-overview="goToOverview(0)"
        @select-control="goToControl"
        @select-buying="goToBuying"
        @update:only-stock="setOnlyStock"
        @open-category-options="categoryOptionsOpen = true"
        @open-photo="openPhotoModal"
        @save-category-order="saveCategoryOrder"
        @cancel-category-order="reorderingCategories = false"
        @start-lineup-order="startSidebarLineupOrder"
        @auto-save-lineup-order="autoSaveLineupOrder"
        @done-lineup-order="finishInlineLineupOrder"
      />

      <div class="min-w-0">
        <!-- 0. Остатки (v28) -->
        <CatalogV2RestView
          v-if="isRestView"
          :categories="categories"
          :groups="groups"
          :settings="restSettings"
          :search-query="searchQuery"
          @open-detail="openRestDetailModal"
          @open-settings="restSettingsModalOpen = true"
        />

        <!-- 1. Глобальный поиск -->
        <template v-else-if="isSearching">
          <div class="cv2-main-head">
            <h2>Поиск по каталогу</h2>
          </div>

          <CatalogV2NodeRows
            v-if="searchNodeRows.length"
            :rows="searchNodeRows"
            :day-tick="dayTick"
            @open="openRowItem"
            @menu="openRowMenu"
            @open-photo="openRowPhoto"
            @toggle-watch="toggleRowWatch"
          />

          <CatalogV2ProductsTable
            :items="itemsState.items"
            :checked-keys="checkedKeys"
            :show-lineup="true"
            :loading="itemsLoading"
            :has-more="itemsState.pagination.hasMore"
            :total="itemsState.pagination.total"
            :only-stock-empty="onlyStock"
            :sort-key="sortKey"
            :only-stock="onlyStock"
            :include-zero="includeZeroInLineup"
            :zero-stock-count="itemsState.stats.zeroStockCount ?? 0"
            :day-tick="dayTick"
            @toggle-row="toggleRow"
            @toggle-all="toggleAll"
            @clear-selection="clearSelection"
            @edit-item="openProductModal"
            @bulk="openBulkModal"
            @open-discount="openSingleDiscountModal"
            @open-bulk-discount="openBulkDiscountModal"
            @update:sort-key="onSortKeyChange"
            @toggle-include-zero="onToggleIncludeZero"
            @load-more="loadMoreItems"
            @show-all-stock="setOnlyStock(false)"
          />
        </template>

        <!-- 2. Тотальный контроль -->
        <CatalogV2TotalControlView
          v-else-if="target.type === 'control'"
          :categories="categories"
          :groups="groups"
          @inspect-group="openInspectModal"
        />

        <!-- 3. Закупки -->
        <CatalogV2BuyingView
          v-else-if="target.type === 'buying'"
          :groups="groups"
          :draft-map="buyingDraft"
          @inspect-group="openInspectModal"
          @open-photo="openPhotoModal"
          @update-draft="updateBuyingDraft"
          @clear-draft="clearBuyingDraft"
          @copy-draft="copyBuyingDraft"
        />

        <!-- 4. Все товары / Нужно дозаполнить -->
        <template v-else-if="target.type === 'overview'">
          <div class="cv2-tabs !mt-0">
            <button
              type="button"
              class="cv2-tab"
              :class="{ 'is-active': overviewTab === 0 }"
              data-test="catalog-v2-overview-tab-all"
              @click="goToOverview(0)"
            >
              Все товары
            </button>
            <button
              type="button"
              class="cv2-tab"
              :class="{ 'is-active': overviewTab === 1 }"
              data-test="catalog-v2-overview-tab-incomplete"
              @click="goToOverview(1)"
            >
              Нужно дозаполнить ({{ incompleteGroups.length }})
            </button>
          </div>

          <CatalogV2ProductsTable
            v-if="overviewTab === 0"
            :items="itemsState.items"
            :checked-keys="checkedKeys"
            :show-lineup="true"
            :loading="itemsLoading"
            :has-more="itemsState.pagination.hasMore"
            :total="itemsState.pagination.total"
            :only-stock-empty="onlyStock"
            :sort-key="sortKey"
            :only-stock="onlyStock"
            :include-zero="includeZeroInLineup"
            :zero-stock-count="itemsState.stats.zeroStockCount ?? 0"
            :day-tick="dayTick"
            @toggle-row="toggleRow"
            @toggle-all="toggleAll"
            @clear-selection="clearSelection"
            @edit-item="openProductModal"
            @bulk="openBulkModal"
            @open-discount="openSingleDiscountModal"
            @open-bulk-discount="openBulkDiscountModal"
            @update:sort-key="onSortKeyChange"
            @toggle-include-zero="onToggleIncludeZero"
            @load-more="loadMoreItems"
            @show-all-stock="setOnlyStock(false)"
          />

          <CatalogV2NodeRows
            v-else
            :rows="incompleteRows"
            :day-tick="dayTick"
            empty-text="Все линейки заполнены"
            @open="openRowItem"
            @menu="openRowMenu"
            @open-photo="openRowPhoto"
            @toggle-watch="toggleRowWatch"
          />
        </template>

        <!-- 5. Выбранная категория / родительская линейка / конечная линейка -->
        <template v-else>
          <!-- Линейка: новая шапка v20 (inline-редактирование + цены + новинка + ···) + strip11 -->
          <template v-if="target.type === 'group' && currentGroup">
            <CatalogV2GroupHeader
              :group="currentGroup"
              :category="currentCategory"
              :all-groups="groups"
              :can-reorder-children="canReorderCurrentChildren"
              :reordering-lineups="reorderingLineups"
              :saving-inline="savingInlineHeader"
              @open-photo="openPhotoModal"
              @open-retail-price="retailPriceGroupId = currentGroup.id"
              @open-new-badge="newBadgeGroupId = currentGroup.id"
              @open-settings="openLineupSettings(currentGroup.id)"
              @start-reorder="startInlineLineupOrder"
              @inline-update="handleGroupInlineUpdate"
            />

            <div class="cv2-strip11" data-test="catalog-v2-stats">
              <div>
                <small>Розница</small>
                <b>{{ currentStats.retailStock }}</b>
              </div>
              <div>
                <small>Склад</small>
                <b>{{ currentStats.warehouseStock }}</b>
              </div>
              <div class="cv2-strip11-divider">
                <small>Всего, шт.</small>
                <strong>{{ currentStats.totalStock }}</strong>
              </div>
              <div class="ml-auto text-right">
                <small>В наличии</small>
                <b>{{ currentStats.inStockCount }} из {{ currentStats.totalPositions }}</b>
              </div>
            </div>
          </template>

          <!-- Категория или «Без линейки»: стандартная шапка + плашка статистики -->
          <template v-else>
            <div class="cv2-main-head">
              <h2>{{ currentTitle }}</h2>

              <div class="ml-auto flex items-center gap-2">
                <button
                  v-if="canReorderCurrentChildren && !reorderingLineups"
                  type="button"
                  class="cv2-btn"
                  data-test="catalog-v2-inline-order-btn"
                  @click="startInlineLineupOrder"
                >
                  <ArrowsUpDownIcon class="h-4 w-4" />
                  <span>Порядок линеек</span>
                </button>
                <button
                  v-if="target.type !== 'ungrouped'"
                  type="button"
                  class="cv2-btn"
                  data-test="catalog-v2-node-settings-btn"
                  @click="openCurrentSettings"
                >
                  <AdjustmentsHorizontalIcon class="h-4 w-4" />
                  <span>Настройки</span>
                </button>
                <button
                  v-if="target.type !== 'ungrouped'"
                  type="button"
                  class="cv2-btn !px-3"
                  aria-label="Меню раздела"
                  @click="openCurrentMenu"
                >
                  <EllipsisHorizontalIcon class="h-4 w-4" />
                </button>
              </div>
            </div>

            <div class="cv2-stats" data-test="catalog-v2-stats">
              <span class="cv2-stats-item">
                Всего, шт.
                <b>{{ currentStats.totalStock }}</b>
              </span>
              <span class="cv2-stats-item">
                Розница
                <b>{{ currentStats.retailStock }}</b>
              </span>
              <span class="cv2-stats-item">
                Склад
                <b>{{ currentStats.warehouseStock }}</b>
              </span>
              <span class="cv2-stats-item ml-auto">
                В наличии
                <b>{{ currentStats.inStockCount }} из {{ currentStats.totalPositions }}</b>
              </span>
            </div>
          </template>

          <!-- Родительская линейка (порядок вкладок v20): вкладка 0 = Дочерние линейки, вкладка 1 = Товары -->
          <template v-if="target.type === 'group' && currentGroup?.hasChildren">
            <div class="cv2-tabs">
              <button
                type="button"
                class="cv2-tab"
                :class="{ 'is-active': nodeTab === 0 }"
                data-test="catalog-v2-parent-tab-lines"
                @click="switchNodeTab(0)"
              >
                Дочерние линейки ({{ childNodeRows.length }})
              </button>
              <button
                type="button"
                class="cv2-tab"
                :class="{ 'is-active': nodeTab === 1 }"
                data-test="catalog-v2-parent-tab-flavors"
                @click="switchNodeTab(1)"
              >
                Товары · {{ currentGroup.totalPositionCount }}
              </button>
            </div>

            <CatalogV2NodeRows
              v-if="nodeTab === 0"
              :rows="visibleChildNodeRows"
              :only-stock-empty="onlyStock && childNodeRows.length > 0 && visibleChildNodeRows.length === 0"
              :day-tick="dayTick"
              empty-text="В этом разделе пока нет линеек"
              @open="openRowItem"
              @menu="openRowMenu"
              @open-photo="openRowPhoto"
              @toggle-watch="toggleRowWatch"
              @show-all-stock="setOnlyStock(false)"
            />

            <CatalogV2ProductsTable
              v-else
              :items="itemsState.items"
              :checked-keys="checkedKeys"
              :show-lineup="true"
              :loading="itemsLoading"
              :has-more="itemsState.pagination.hasMore"
              :total="itemsState.pagination.total"
              :only-stock-empty="onlyStock"
              :sort-key="sortKey"
              :only-stock="onlyStock"
              :include-zero="includeZeroInLineup"
              :zero-stock-count="itemsState.stats.zeroStockCount ?? 0"
              :day-tick="dayTick"
              @toggle-row="toggleRow"
              @toggle-all="toggleAll"
              @clear-selection="clearSelection"
              @edit-item="openProductModal"
              @bulk="openBulkModal"
              @open-discount="openSingleDiscountModal"
              @open-bulk-discount="openBulkDiscountModal"
              @update:sort-key="onSortKeyChange"
              @toggle-include-zero="onToggleIncludeZero"
              @load-more="loadMoreItems"
              @show-all-stock="setOnlyStock(false)"
            />
          </template>

          <!-- Категория: вкладка 0 = Линейки + Порядок, вкладка 1 = Все товары -->
          <template v-else-if="target.type === 'category'">
            <div class="cv2-tabs">
              <button
                type="button"
                class="cv2-tab"
                :class="{ 'is-active': nodeTab === 0 }"
                data-test="catalog-v2-node-tab-lines"
                @click="switchNodeTab(0)"
              >
                Линейки
              </button>
              <button
                type="button"
                class="cv2-tab"
                :class="{ 'is-active': nodeTab === 1 }"
                data-test="catalog-v2-node-tab-products"
                @click="switchNodeTab(1)"
              >
                Все товары
              </button>
            </div>

            <CatalogV2NodeRows
              v-if="nodeTab === 0"
              :rows="visibleChildNodeRows"
              :only-stock-empty="onlyStock && childNodeRows.length > 0 && visibleChildNodeRows.length === 0"
              :day-tick="dayTick"
              empty-text="В этом разделе пока нет линеек"
              @open="openRowItem"
              @menu="openRowMenu"
              @open-photo="openRowPhoto"
              @toggle-watch="toggleRowWatch"
              @show-all-stock="setOnlyStock(false)"
            />

            <CatalogV2ProductsTable
              v-else
              :items="itemsState.items"
              :checked-keys="checkedKeys"
              :show-lineup="true"
              :loading="itemsLoading"
              :has-more="itemsState.pagination.hasMore"
              :total="itemsState.pagination.total"
              :only-stock-empty="onlyStock"
              :sort-key="sortKey"
              :only-stock="onlyStock"
              :include-zero="includeZeroInLineup"
              :zero-stock-count="itemsState.stats.zeroStockCount ?? 0"
              :day-tick="dayTick"
              @toggle-row="toggleRow"
              @toggle-all="toggleAll"
              @clear-selection="clearSelection"
              @edit-item="openProductModal"
              @bulk="openBulkModal"
              @open-discount="openSingleDiscountModal"
              @open-bulk-discount="openBulkDiscountModal"
              @update:sort-key="onSortKeyChange"
              @toggle-include-zero="onToggleIncludeZero"
              @load-more="loadMoreItems"
              @show-all-stock="setOnlyStock(false)"
            />
          </template>

          <!-- Конечная линейка или «Без линейки» -->
          <CatalogV2ProductsTable
            v-else
            :items="itemsState.items"
            :checked-keys="checkedKeys"
            :show-lineup="false"
            :loading="itemsLoading"
            :has-more="itemsState.pagination.hasMore"
            :total="itemsState.pagination.total"
            :only-stock-empty="onlyStock"
            :sort-key="sortKey"
            :only-stock="onlyStock"
            :include-zero="includeZeroInLineup"
            :zero-stock-count="itemsState.stats.zeroStockCount ?? 0"
            :day-tick="dayTick"
            @toggle-row="toggleRow"
            @toggle-all="toggleAll"
            @clear-selection="clearSelection"
            @edit-item="openProductModal"
            @bulk="openBulkModal"
            @open-discount="openSingleDiscountModal"
            @open-bulk-discount="openBulkDiscountModal"
            @update:sort-key="onSortKeyChange"
            @toggle-include-zero="onToggleIncludeZero"
            @load-more="loadMoreItems"
            @show-all-stock="setOnlyStock(false)"
          />
        </template>
      </div>
    </div>

    <!-- Модалка: Инструменты каталога -->
    <AdminModal
      :isOpen="toolsModalOpen"
      title="Инструменты каталога"
      size="sm"
      :showActions="false"
      @close="toolsModalOpen = false"
      @cancel="toolsModalOpen = false"
    >
      <div class="space-y-2">
        <button type="button" class="cv2-btn w-full !justify-start" @click="openWholesaleLinks">
          Оптовые ссылки
        </button>
        <button type="button" class="cv2-btn w-full !justify-start" @click="openLotsModal">
          Конструктор лотов
        </button>
        <button
          type="button"
          class="cv2-btn w-full !justify-start"
          @click="toolsModalOpen = false; goToOverview(0)"
        >
          Массовые операции
        </button>
      </div>
    </AdminModal>

    <!-- Модалка: Действия с категориями -->
    <AdminModal
      :isOpen="categoryOptionsOpen"
      title="Категории"
      size="sm"
      :showActions="false"
      @close="categoryOptionsOpen = false"
      @cancel="categoryOptionsOpen = false"
    >
      <div class="space-y-2">
        <button
          type="button"
          class="cv2-btn w-full !justify-start"
          @click="categoryOptionsOpen = false; openNodeCreator('category')"
        >
          Добавить категорию
        </button>
        <button
          v-if="canStartAnyLineupOrder"
          type="button"
          class="cv2-btn w-full !justify-start"
          data-test="catalog-v2-cat-menu-order-lineups"
          @click="categoryOptionsOpen = false; startSidebarLineupOrder()"
        >
          {{ currentCategory && canReorderCurrentCategoryLineups ? `Порядок линеек в «${currentCategory.name}»` : 'Порядок линеек' }}
        </button>
        <button
          v-if="categories.length >= 2"
          type="button"
          class="cv2-btn w-full !justify-start"
          data-test="catalog-v2-cat-menu-order-categories"
          @click="categoryOptionsOpen = false; startCategoryOrder()"
        >
          Порядок категорий
        </button>
        <button
          type="button"
          class="cv2-btn w-full !justify-start"
          @click="categoryOptionsOpen = false; goToOverview(1)"
        >
          Нужно дозаполнить ({{ incompleteGroups.length }})
        </button>
      </div>
    </AdminModal>

    <!-- Модалка: Что создать в категории -->
    <AdminModal
      :isOpen="createKindOpen"
      :title="`Добавить в категорию «${currentCategory?.name || ''}»`"
      size="sm"
      :showActions="false"
      @close="createKindOpen = false"
      @cancel="createKindOpen = false"
    >
      <div class="space-y-2">
        <button
          type="button"
          class="cv2-btn w-full !justify-start"
          @click="createKindOpen = false; openNodeCreator('line')"
        >
          Линейка с товарами
        </button>
        <button
          type="button"
          class="cv2-btn w-full !justify-start"
          @click="createKindOpen = false; openNodeCreator('parent')"
        >
          Родительская линейка
        </button>
      </div>
    </AdminModal>

    <!-- Модалка: Меню раздела (···) -->
    <AdminModal
      :isOpen="nodeMenuOpen"
      :title="nodeMenuTarget?.name || 'Раздел'"
      size="sm"
      :showActions="false"
      @close="nodeMenuOpen = false"
      @cancel="nodeMenuOpen = false"
    >
      <div v-if="nodeMenuTarget" class="space-y-2">
        <button
          type="button"
          class="cv2-btn w-full !justify-start"
          @click="nodeMenuOpen = false; openNodeEditorByTarget(nodeMenuTarget)"
        >
          Редактировать
        </button>
        <button
          v-if="nodeMenuTarget.nodeType === 'group'"
          type="button"
          class="cv2-btn w-full !justify-start"
          @click="nodeMenuOpen = false; openPhotoModal(nodeMenuTarget.id)"
        >
          Фото линейки
        </button>
        <button
          v-if="canReorderMenuTarget"
          type="button"
          class="cv2-btn w-full !justify-start"
          data-test="catalog-v2-menu-order-lineups"
          @click="nodeMenuOpen = false; startInlineOrderFromMenu(nodeMenuTarget)"
        >
          Изменить порядок линеек
        </button>
        <button
          type="button"
          class="cv2-btn w-full !justify-start"
          @click="copyNodePath(nodeMenuTarget)"
        >
          Скопировать путь
        </button>
        <button
          v-if="nodeMenuTarget.nodeType === 'category'"
          type="button"
          class="cv2-btn w-full !justify-start"
          @click="nodeMenuOpen = false; openCrossSell(nodeMenuTarget.id)"
        >
          Вдруг пригодится
        </button>
        <button
          v-if="canDeleteNode(nodeMenuTarget)"
          type="button"
          class="cv2-btn cv2-btn--danger w-full !justify-start"
          @click="deleteEmptyNode(nodeMenuTarget)"
        >
          Удалить
        </button>
        <p v-else class="pt-1 text-xs text-[#71819d]">
          Удаление доступно только для пустого раздела.
        </p>
      </div>
    </AdminModal>

    <!-- Редактор фото линейки (из catalog-v4.html + CoverPreview) -->
    <CatalogV2PhotoModal
      :is-open="photoModalOpen"
      :group="photoTargetGroup"
      :category="photoTargetCategory"
      :siblings="photoSiblings"
      :all-groups="groups"
      @close="photoModalOpen = false"
      @saved="handlePhotoSaved"
    />

    <!-- Редактор категории / линейки -->
    <CatalogV2NodeEditorModal
      :is-open="editorState.open"
      :node-type="editorState.nodeType"
      :editing-category="editorState.category"
      :editing-group="editorState.group"
      :initial-category-id="editorState.initialCategoryId"
      :initial-parent-id="editorState.initialParentId"
      :categories="categories"
      :groups="groups"
      :wholesale-tiers="wholesaleTiers"
      :significance-marks="significanceMarks"
      :path-label="editorPathLabel"
      @close="editorState.open = false"
      @saved="handleNodeSaved"
      @open-photo="openPhotoModal"
    />

    <!-- Быстрый редактор товара -->
    <CatalogV2ProductModal
      :is-open="productModalOpen"
      :item="editingItem"
      :categories="categories"
      :groups="groups"
      :path-label="editingItemPath"
      @close="productModalOpen = false"
      @saved="handleDataMutated('Товар сохранён')"
    />

    <!-- Карточка инспектора линейки (из Тотального контроля / Закупок) -->
    <CatalogV2InspectModal
      :is-open="inspectGroupId !== null"
      :group="inspectTargetGroup"
      :auth-headers="getAdminAuthHeaders()"
      @close="inspectGroupId = null"
      @toggle-watch="toggleGroupTotalControl"
      @open-group="openGroupFromInspect"
      @quick-move="openQuickMove"
    />

    <!-- Детальная карточка линейки в разделе «Остатки» -->
    <CatalogV2RestDetailModal
      :is-open="restDetailGroupId !== null"
      :group="restDetailGroup"
      :settings="restSettings"
      :from-mode="restDetailFromMode"
      :draft-qty="restDetailGroupId ? (buyingDraft[restDetailGroupId] || 0) : 0"
      :auth-headers="getAdminAuthHeaders()"
      :refresh-tick="restDetailRefreshTick"
      @close="restDetailGroupId = null"
      @open-group="openGroupFromRestDetail"
      @thresholds-saved="handleDataMutated"
      @quick-move="openQuickMoveFromRest"
      @update-draft="updateBuyingDraft"
    />

    <!-- Глобальные настройки раздела «Остатки» -->
    <CatalogV2RestSettingsModal
      :is-open="restSettingsModalOpen"
      :settings="restSettings"
      :auth-headers="getAdminAuthHeaders()"
      @close="restSettingsModalOpen = false"
      @saved="handleRestSettingsSaved"
    />

    <!-- Массовые операции -->
    <CatalogV2BulkModal
      :is-open="bulkModalOpen"
      :mode="bulkMode"
      :items="bulkModalItems"
      :categories="categories"
      :groups="groups"
      @close="closeBulkModal"
      @done="handleBulkDone"
    />

    <!-- Компактные настройки линейки v20 (···) -->
    <CatalogV2LineupSettingsModal
      :is-open="lineupSettingsGroupId !== null"
      :group="lineupSettingsGroup"
      :wholesale-tiers="wholesaleTiers"
      :significance-marks="significanceMarks"
      :auth-headers="getAdminAuthHeaders()"
      @close="lineupSettingsGroupId = null"
      @saved="handleDataMutated"
      @open-other-actions="openOtherActionsFromSettings"
    />

    <!-- Пометка «Новинка» -->
    <CatalogV2NewBadgeModal
      :is-open="newBadgeGroupId !== null"
      :group="newBadgeGroup"
      :auth-headers="getAdminAuthHeaders()"
      @close="newBadgeGroupId = null"
      @saved="handleDataMutated"
    />

    <!-- Массовое обновление розничной цены линейки -->
    <CatalogV2RetailPriceModal
      :is-open="retailPriceGroupId !== null"
      :group="retailPriceGroup"
      :auth-headers="getAdminAuthHeaders()"
      @close="retailPriceGroupId = null"
      @saved="handleDataMutated"
    />

    <!-- Индивидуальная или массовая скидка (%) -->
    <CatalogV2DiscountModal
      :is-open="discountModalItems.length > 0"
      :items="discountModalItems"
      :auth-headers="getAdminAuthHeaders()"
      @close="discountModalItems = []"
      @done="handleDiscountDone"
    />

    <!-- Вдруг пригодится -->
    <CatalogV2CrossSellModal
      :is-open="crossSellCategory !== null"
      :category="crossSellCategory"
      @close="crossSellCategory = null"
      @saved="handleDataMutated('Подборка «Вдруг пригодится» обновлена')"
    />

    <!-- Оптовые ссылки -->
    <AdminModal
      :isOpen="wholesaleModalOpen"
      title="Оптовые ссылки"
      description="Актуальные прайс-ссылки для оптовых клиентов."
      size="lg"
      :showActions="false"
      @close="wholesaleModalOpen = false"
      @cancel="wholesaleModalOpen = false"
    >
      <AdminWholesaleLinksPanel
        :links="adminStore.wholesaleLinks"
        :is-loading="wholesaleLoading"
      />
    </AdminModal>

    <!-- Конструктор лотов -->
    <AdminLotsModal
      :is-open="lotsModalOpen"
      @close="lotsModalOpen = false"
    />

    <div v-if="toastText" class="cv2-toast" role="status">
      {{ toastText }}
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import {
  AdjustmentsHorizontalIcon,
  ArrowsUpDownIcon,
  ChevronRightIcon,
  EllipsisHorizontalIcon,
  MagnifyingGlassIcon,
  PlusIcon,
  XMarkIcon,
} from '@heroicons/vue/24/outline'
import AdminModal from '@/components/AdminModal.vue'
import AdminWholesaleLinksPanel from '@/components/admin/AdminWholesaleLinksPanel.vue'
import AdminLotsModal from '@/components/admin/lots/AdminLotsModal.vue'
import { useAdminStore } from '@/stores/admin'
import { $fetch } from '@/utils/http'
import './catalog-v2.css'
import CatalogV2TreeNav from './CatalogV2TreeNav.vue'
import CatalogV2NodeRows, { type CatalogV2RowItem } from './CatalogV2NodeRows.vue'
import CatalogV2ProductsTable from './CatalogV2ProductsTable.vue'
import CatalogV2GroupHeader from './CatalogV2GroupHeader.vue'
import CatalogV2LineupSettingsModal from './CatalogV2LineupSettingsModal.vue'
import CatalogV2NewBadgeModal from './CatalogV2NewBadgeModal.vue'
import CatalogV2RetailPriceModal from './CatalogV2RetailPriceModal.vue'
import CatalogV2DiscountModal from './CatalogV2DiscountModal.vue'
import CatalogV2NodeEditorModal from './CatalogV2NodeEditorModal.vue'
import CatalogV2PhotoModal from './CatalogV2PhotoModal.vue'
import CatalogV2ProductModal from './CatalogV2ProductModal.vue'
import CatalogV2BulkModal from './CatalogV2BulkModal.vue'
import CatalogV2CrossSellModal from './CatalogV2CrossSellModal.vue'
import CatalogV2TotalControlView from './CatalogV2TotalControlView.vue'
import CatalogV2BuyingView from './CatalogV2BuyingView.vue'
import CatalogV2InspectModal from './CatalogV2InspectModal.vue'
import CatalogV2RestView from './CatalogV2RestView.vue'
import CatalogV2RestDetailModal from './CatalogV2RestDetailModal.vue'
import CatalogV2RestSettingsModal from './CatalogV2RestSettingsModal.vue'
import { resolveRestSettings, type CatalogV2RestMode } from './restUtils'
import type {
  CatalogV2BulkMode,
  CatalogV2Category,
  CatalogV2Group,
  CatalogV2Item,
  CatalogV2ItemsResponse,
  CatalogV2RestSettings,
  CatalogV2SortKey,
  CatalogV2Target,
  CatalogV2TreeResponse,
} from './types'

const adminStore = useAdminStore()

const BUYING_DRAFT_STORAGE_KEY = 'catalog_v2_buying_draft_v1'

function loadInitialBuyingDraft(): Record<string, number> {
  if (typeof window === 'undefined') return {}
  try {
    const raw = window.localStorage.getItem(BUYING_DRAFT_STORAGE_KEY)
    if (!raw) return {}
    const parsed = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object') return {}
    const clean: Record<string, number> = {}
    for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
      const qty = Math.floor(Number(v))
      if (Number.isFinite(qty) && qty > 0) clean[k] = qty
    }
    return clean
  } catch {
    return {}
  }
}

const tree = ref<CatalogV2TreeResponse | null>(null)
const loadingTree = ref(false)
const target = ref<CatalogV2Target>({ type: 'overview' })
const expandedKeys = ref<Set<string>>(new Set())
const overviewTab = ref<0 | 1>(0)
const nodeTab = ref<0 | 1>(0)
const onlyStock = ref(true)
const sortKey = ref<CatalogV2SortKey>('default')
const includeZeroInLineup = ref(false)
const savingInlineHeader = ref(false)
const searchQuery = ref('')
const debouncedSearch = ref('')
const checkedKeys = ref<Set<string>>(new Set())
const buyingDraft = ref<Record<string, number>>(loadInitialBuyingDraft())
const inspectGroupId = ref<string | null>(null)
const restDetailGroupId = ref<string | null>(null)
const restDetailFromMode = ref<CatalogV2RestMode>('all')
const restDetailRefreshTick = ref(0)
const restReturnGroupId = ref<string | null>(null)
const restSettingsModalOpen = ref(false)
const bulkOverrideItems = ref<CatalogV2Item[] | null>(null)
const lineupSettingsGroupId = ref<string | null>(null)
const newBadgeGroupId = ref<string | null>(null)
const retailPriceGroupId = ref<string | null>(null)
const discountModalItems = ref<CatalogV2Item[]>([])
const dayTick = ref(0)

const reorderingCategories = ref(false)
const reorderingLineups = ref(false)
const reorderCategoryId = ref<string | null>(null)
const savingOrder = ref(false)
const orderSaveStatus = ref<'idle' | 'saving' | 'saved' | 'error'>('idle')
let orderSaveChain: Promise<void> = Promise.resolve()
let pendingOrderSaves = 0

const itemsLoading = ref(false)
const itemsState = reactive<CatalogV2ItemsResponse>({
  items: [],
  stats: { totalStock: 0, retailStock: 0, warehouseStock: 0, inStockCount: 0, totalPositions: 0, zeroStockCount: 0 },
  matchedNodes: [],
  pagination: { page: 1, limit: 100, total: 0, totalPages: 1, hasMore: false },
})

const toolsModalOpen = ref(false)
const categoryOptionsOpen = ref(false)
const createKindOpen = ref(false)
const nodeMenuOpen = ref(false)
const nodeMenuTarget = ref<{ nodeType: 'category' | 'group'; id: string; name: string; source: 'header' | 'row' } | null>(null)

const photoModalOpen = ref(false)
const photoTargetGroupId = ref<string | null>(null)

const productModalOpen = ref(false)
const editingItem = ref<CatalogV2Item | null>(null)

const bulkModalOpen = ref(false)
const bulkMode = ref<CatalogV2BulkMode>('transfer')

const crossSellCategory = ref<CatalogV2Category | null>(null)
const wholesaleModalOpen = ref(false)
const wholesaleLoading = ref(false)
const lotsModalOpen = ref(false)

const editorState = reactive<{
  open: boolean
  nodeType: 'category' | 'parent' | 'line'
  category: CatalogV2Category | null
  group: CatalogV2Group | null
  initialCategoryId: string | null
  initialParentId: string | null
}>({
  open: false,
  nodeType: 'line',
  category: null,
  group: null,
  initialCategoryId: null,
  initialParentId: null,
})

const toastText = ref('')
let toastTimer: ReturnType<typeof setTimeout> | null = null
let searchTimer: ReturnType<typeof setTimeout> | null = null
let dayCheckTimer: ReturnType<typeof setInterval> | null = null
let lastMinskDay = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Europe/Minsk',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
}).format(new Date())
let initialized = false

const categories = computed(() => tree.value?.categories || [])
const groups = computed(() => tree.value?.groups || [])
const incompleteGroups = computed(() => tree.value?.incompleteGroups || [])
const wholesaleTiers = computed(() => tree.value?.wholesaleTiers || [])
const significanceMarks = computed(() => tree.value?.significanceMarks || [])
const restSettings = computed<CatalogV2RestSettings>(() => resolveRestSettings(tree.value?.restSettings))
const isRestView = computed(() => target.value.type === 'rest')
const isSearching = computed(() => !isRestView.value && debouncedSearch.value.length > 0)

const categoryMap = computed(() => new Map(categories.value.map((c) => [c.id, c])))
const groupMap = computed(() => new Map(groups.value.map((g) => [g.id, g])))

const activePath = computed(() => {
  const categoryIds = new Set<string>()
  const groupIds = new Set<string>()
  if (target.value.type === 'category') {
    categoryIds.add(target.value.id)
  } else if (target.value.type === 'ungrouped') {
    categoryIds.add(target.value.categoryId)
  } else if (target.value.type === 'group') {
    let cur: CatalogV2Group | undefined = groupMap.value.get(target.value.id)
    while (cur) {
      groupIds.add(cur.id)
      categoryIds.add(cur.categoryId)
      cur = cur.parentId ? groupMap.value.get(cur.parentId) : undefined
    }
  }
  return { categoryIds, groupIds }
})

const currentCategory = computed(() => {
  if (target.value.type === 'category') return categoryMap.value.get(target.value.id) || null
  if (target.value.type === 'ungrouped') return categoryMap.value.get(target.value.categoryId) || null
  if (target.value.type === 'group') {
    const grp = groupMap.value.get(target.value.id)
    return grp ? categoryMap.value.get(grp.categoryId) || null : null
  }
  return null
})

const currentGroup = computed(() => (
  target.value.type === 'group' ? groupMap.value.get(target.value.id) || null : null
))

const photoTargetGroup = computed(() => (
  photoTargetGroupId.value ? groupMap.value.get(photoTargetGroupId.value) || null : null
))

const photoTargetCategory = computed(() => (
  photoTargetGroup.value ? categoryMap.value.get(photoTargetGroup.value.categoryId) || null : null
))

const photoSiblings = computed(() => {
  const grp = photoTargetGroup.value
  if (!grp) return []
  return groups.value
    .filter((g) => g.categoryId === grp.categoryId && (g.parentId || null) === (grp.parentId || null))
    .sort((a, b) => a.order - b.order)
})

const isCategoryOrGroupTarget = computed(() => (
  target.value.type === 'category' || target.value.type === 'group' || target.value.type === 'ungrouped'
))

const controlAlertCount = computed(() => (
  groups.value.filter((g) => g.totalControl && (g.controlRank ?? 4) < 4).length
))

const inspectTargetGroup = computed(() => (
  inspectGroupId.value ? groupMap.value.get(inspectGroupId.value) || null : null
))

const restDetailGroup = computed(() => (
  restDetailGroupId.value ? groupMap.value.get(restDetailGroupId.value) || null : null
))

const lineupSettingsGroup = computed(() => (
  lineupSettingsGroupId.value ? groupMap.value.get(lineupSettingsGroupId.value) || null : null
))

const newBadgeGroup = computed(() => (
  newBadgeGroupId.value ? groupMap.value.get(newBadgeGroupId.value) || null : null
))

const retailPriceGroup = computed(() => (
  retailPriceGroupId.value ? groupMap.value.get(retailPriceGroupId.value) || null : null
))

const rootCatalogTarget = computed<CatalogV2Target>(() => (
  categories.value.length > 0
    ? { type: 'category', id: categories.value[0].id }
    : { type: 'control' }
))

const breadcrumbs = computed(() => {
  if (target.value.type === 'overview' || target.value.type === 'rest') return []
  const list: Array<{ key: string; label: string; target: CatalogV2Target }> = [
    { key: 'root', label: 'Каталог', target: rootCatalogTarget.value },
  ]
  if (target.value.type === 'control') {
    list.push({ key: 'control', label: 'Тотальный контроль', target: { type: 'control' } })
  } else if (target.value.type === 'buying') {
    list.push({ key: 'buying', label: 'Закупки', target: { type: 'buying' } })
  } else if (target.value.type === 'category') {
    const cat = categoryMap.value.get(target.value.id)
    if (cat) list.push({ key: cat.id, label: cat.name, target: { type: 'category', id: cat.id } })
  } else if (target.value.type === 'ungrouped') {
    const cat = categoryMap.value.get(target.value.categoryId)
    if (cat) {
      list.push({ key: cat.id, label: cat.name, target: { type: 'category', id: cat.id } })
      list.push({ key: 'ungrouped', label: 'Без линейки', target: { type: 'ungrouped', categoryId: cat.id } })
    }
  } else if (target.value.type === 'group') {
    const chain: CatalogV2Group[] = []
    let cur = groupMap.value.get(target.value.id)
    while (cur) {
      chain.unshift(cur)
      cur = cur.parentId ? groupMap.value.get(cur.parentId) : undefined
    }
    const cat = chain[0] ? categoryMap.value.get(chain[0].categoryId) : null
    if (cat) list.push({ key: cat.id, label: cat.name, target: { type: 'category', id: cat.id } })
    for (const g of chain) {
      list.push({ key: g.id, label: g.name, target: { type: 'group', id: g.id } })
    }
  }
  return list
})

const currentTitle = computed(() => {
  if (target.value.type === 'category') return currentCategory.value?.name || 'Категория'
  if (target.value.type === 'ungrouped') return `${currentCategory.value?.name || ''} · Без линейки`
  if (target.value.type === 'group') return currentGroup.value?.name || 'Линейка'
  if (target.value.type === 'control') return 'Тотальный контроль'
  if (target.value.type === 'buying') return 'Закупки'
  if (target.value.type === 'rest') return 'Остатки'
  return 'Все товары'
})

const currentStats = computed(() => {
  if (target.value.type === 'category' && currentCategory.value) {
    const c = currentCategory.value
    return {
      totalStock: c.totalStock,
      retailStock: c.totalRetailStock,
      warehouseStock: c.totalWarehouseStock,
      inStockCount: c.inStockCount,
      totalPositions: c.totalPositionCount,
    }
  }
  if (target.value.type === 'ungrouped' && currentCategory.value) {
    const c = currentCategory.value
    return {
      totalStock: c.ungroupedRetailStock + c.ungroupedWarehouseStock,
      retailStock: c.ungroupedRetailStock,
      warehouseStock: c.ungroupedWarehouseStock,
      inStockCount: c.ungroupedInStockCount,
      totalPositions: c.ungroupedCount,
    }
  }
  if (target.value.type === 'group' && currentGroup.value) {
    const g = currentGroup.value
    return {
      totalStock: g.totalStock,
      retailStock: g.totalRetailStock,
      warehouseStock: g.totalWarehouseStock,
      inStockCount: g.inStockCount,
      totalPositions: g.totalPositionCount,
    }
  }
  return itemsState.stats
})

const childNodeRows = computed<CatalogV2RowItem[]>(() => {
  if (target.value.type === 'category') {
    const catId = target.value.id
    const cat = categoryMap.value.get(catId)
    const rows: CatalogV2RowItem[] = groups.value
      .filter((g) => g.categoryId === catId && !g.parentId)
      .map((g) => ({
        key: `group:${g.id}`,
        nodeType: 'group',
        id: g.id,
        categoryId: g.categoryId,
        name: g.name,
        subtitle: g.hasChildren
          ? `Дочерних линеек · ${g.childGroupCount}`
          : `Товаров · ${g.totalPositionCount}`,
        totalStock: g.totalStock,
        isParent: g.hasChildren,
        coverUrl: g.coverUrl,
        totalControl: g.totalControl,
        isNew: g.isNew,
        newUntilDate: g.newUntilDate ?? null,
      }))
    if (cat && cat.ungroupedCount > 0) {
      rows.push({
        key: `ungrouped:${cat.id}`,
        nodeType: 'ungrouped',
        id: cat.id,
        categoryId: cat.id,
        name: 'Без линейки',
        subtitle: `Товары без линейки · ${cat.ungroupedCount}`,
        totalStock: cat.ungroupedRetailStock + cat.ungroupedWarehouseStock,
        isParent: false,
        hideWatch: true,
        hideMenu: true,
      })
    }
    return rows
  }

  if (target.value.type === 'group') {
    const grpId = target.value.id
    return groups.value
      .filter((g) => g.parentId === grpId)
      .map((g) => ({
        key: `group:${g.id}`,
        nodeType: 'group',
        id: g.id,
        categoryId: g.categoryId,
        name: g.name,
        subtitle: g.hasChildren
          ? `Дочерних линеек · ${g.childGroupCount}`
          : `Товаров · ${g.totalPositionCount}`,
        totalStock: g.totalStock,
        isParent: g.hasChildren,
        coverUrl: g.coverUrl,
        totalControl: g.totalControl,
        isNew: g.isNew,
        newUntilDate: g.newUntilDate ?? null,
      }))
  }

  return []
})

const visibleChildNodeRows = computed<CatalogV2RowItem[]>(() => (
  onlyStock.value
    ? childNodeRows.value.filter((row) => row.totalStock > 0)
    : childNodeRows.value
))

type ReorderContainer = { kind: 'category' | 'group'; id: string }

function getReorderContainerForMenu(info: {
  nodeType: 'category' | 'group'
  id: string
  source: 'header' | 'row'
}): ReorderContainer | null {
  if (info.nodeType === 'category') {
    return { kind: 'category', id: info.id }
  }
  const grp = groupMap.value.get(info.id)
  if (!grp) return null
  if (info.source === 'header' && grp.hasChildren) {
    return { kind: 'group', id: grp.id }
  }
  return grp.parentId
    ? { kind: 'group', id: grp.parentId }
    : { kind: 'category', id: grp.categoryId }
}

function hasAnySortableScope(categoryId: string, rootParentId: string | null): boolean {
  const countsByParent = new Map<string, number>()
  const includedIds = new Set<string>()
  if (rootParentId) includedIds.add(rootParentId)

  let changed = true
  while (changed) {
    changed = false
    for (const g of groups.value) {
      if (g.categoryId !== categoryId) continue
      if (onlyStock.value && g.totalStock <= 0) continue
      const pid = g.parentId || null
      const inSubtree = rootParentId === null || (pid !== null && includedIds.has(pid))
      if (inSubtree && !includedIds.has(g.id)) {
        includedIds.add(g.id)
        changed = true
        const scopeKey = pid || 'root'
        countsByParent.set(scopeKey, (countsByParent.get(scopeKey) || 0) + 1)
      }
    }
  }

  for (const count of countsByParent.values()) {
    if (count >= 2) return true
  }
  return false
}

function canReorderContainer(container: ReorderContainer | null): boolean {
  if (!container) return false
  if (container.kind === 'category') {
    return hasAnySortableScope(container.id, null)
  }
  const grp = groupMap.value.get(container.id)
  if (!grp) return false
  return hasAnySortableScope(grp.categoryId, grp.id)
}

const canReorderMenuTarget = computed(() => (
  Boolean(nodeMenuTarget.value && canReorderContainer(getReorderContainerForMenu(nodeMenuTarget.value)))
))

const canReorderCurrentCategoryLineups = computed(() => (
  Boolean(currentCategory.value && hasAnySortableScope(currentCategory.value.id, null))
))

const canStartAnyLineupOrder = computed(() => (
  categories.value.some((cat) => hasAnySortableScope(cat.id, null))
))

const canReorderCurrentChildren = computed(() => {
  if (target.value.type === 'category') {
    return hasAnySortableScope(target.value.id, null)
  }
  if (target.value.type === 'group' && currentGroup.value?.hasChildren) {
    return hasAnySortableScope(currentGroup.value.categoryId, currentGroup.value.id)
  }
  return false
})

const searchNodeRows = computed<CatalogV2RowItem[]>(() => (
  itemsState.matchedNodes.map((n) => {
    const grp = n.nodeType === 'group' ? groupMap.value.get(n.id) : null
    return {
      key: `${n.nodeType}:${n.id}`,
      nodeType: n.nodeType,
      id: n.id,
      categoryId: n.categoryId,
      name: n.name,
      subtitle: n.nodeType === 'category'
        ? `Категория · линеек ${n.childGroupCount}`
        : n.hasChildren
          ? `Дочерних линеек · ${n.childGroupCount}`
          : `Товаров · ${n.totalProductCount}`,
      totalStock: n.totalStock,
      isParent: n.nodeType === 'category' || n.hasChildren,
      coverUrl: n.coverUrl,
      totalControl: Boolean(grp?.totalControl),
      isNew: Boolean(grp?.isNew),
      newUntilDate: grp?.newUntilDate ?? null,
    }
  })
))

const fieldLabels: Record<string, string> = {
  description: 'Описание',
  min_stock: 'Мин. остаток',
  wholesale: 'Оптовые цены',
  strength_tier: 'Крепость',
}

const incompleteRows = computed<CatalogV2RowItem[]>(() => (
  incompleteGroups.value.map((inc) => {
    const grp = groupMap.value.get(inc.id)
    return {
      key: `group:${inc.id}`,
      nodeType: 'group',
      id: inc.id,
      categoryId: inc.categoryId,
      name: inc.name,
      subtitle: inc.missingFields.map((f) => fieldLabels[f] || f).join(' · '),
      totalStock: grp?.totalStock ?? 0,
      isParent: Boolean(grp?.hasChildren),
      coverUrl: grp?.coverUrl || null,
      totalControl: Boolean(grp?.totalControl),
      isNew: Boolean(grp?.isNew),
      newUntilDate: grp?.newUntilDate ?? null,
    }
  })
))

const selectedItems = computed(() => (
  itemsState.items.filter((item) => checkedKeys.value.has(item.rowKey))
))

const bulkModalItems = computed(() => (
  bulkOverrideItems.value ?? selectedItems.value
))

const editorPathLabel = computed(() => {
  if (editorState.nodeType === 'category') return 'Каталог'
  const catId = editorState.group?.categoryId || editorState.initialCategoryId
  const parentId = editorState.group ? editorState.group.parentId : editorState.initialParentId
  const parts = ['Каталог']
  if (catId && categoryMap.value.get(catId)) parts.push(categoryMap.value.get(catId)!.name)
  if (parentId && groupMap.value.get(parentId)) parts.push(groupMap.value.get(parentId)!.name)
  return parts.join(' / ')
})

const editingItemPath = computed(() => {
  if (!editingItem.value) return ''
  const parts = ['Каталог']
  if (editingItem.value.categoryName) parts.push(editingItem.value.categoryName)
  if (editingItem.value.groupName) parts.push(editingItem.value.groupName)
  return parts.join(' / ')
})

function getAdminAuthHeaders(): Record<string, string> {
  const tok = adminStore.token || (typeof window !== 'undefined' ? window.localStorage.getItem('admin_token') || '' : '')
  return tok ? { Authorization: `Bearer ${tok}` } : {}
}

function showToast(text: string) {
  toastText.value = text
  if (toastTimer) clearTimeout(toastTimer)
  toastTimer = setTimeout(() => {
    toastText.value = ''
  }, 2600)
}

function expandPathForCategory(catId: string) {
  const next = new Set(expandedKeys.value)
  next.add(`cat:${catId}`)
  expandedKeys.value = next
}

function expandPathForGroup(groupId: string) {
  const next = new Set(expandedKeys.value)
  let cur: CatalogV2Group | undefined = groupMap.value.get(groupId)
  while (cur) {
    next.add(`cat:${cur.categoryId}`)
    if (cur.hasChildren) next.add(`group:${cur.id}`)
    cur = cur.parentId ? groupMap.value.get(cur.parentId) : undefined
  }
  expandedKeys.value = next
}

function toggleExpand(key: string) {
  const next = new Set(expandedKeys.value)
  if (next.has(key)) next.delete(key)
  else next.add(key)
  expandedKeys.value = next
}

async function fetchTree() {
  loadingTree.value = true
  try {
    const data = await $fetch<CatalogV2TreeResponse>('/api/admin/catalog-v2/tree', {
      headers: getAdminAuthHeaders(),
    })
    tree.value = data
    if (!initialized) {
      initialized = true
      if (data.categories.length > 0) {
        const firstId = data.categories[0].id
        target.value = { type: 'category', id: firstId }
        expandPathForCategory(firstId)
      } else {
        target.value = { type: 'control' }
      }
    }
  } finally {
    loadingTree.value = false
  }
}

async function fetchItems(page = 1, append = false) {
  if (isRestView.value) return
  const q = debouncedSearch.value
  const isParent = target.value.type === 'group' && Boolean(currentGroup.value?.hasChildren)
  const shouldLoadItems =
    Boolean(q) ||
    (target.value.type === 'overview' && overviewTab.value === 0) ||
    target.value.type === 'ungrouped' ||
    (target.value.type === 'group' && !isParent) ||
    (isParent && nodeTab.value === 1) ||
    (target.value.type === 'category' && nodeTab.value === 1)

  if (!shouldLoadItems) return

  const params = new URLSearchParams()
  params.set('page', String(page))
  params.set('limit', target.value.type === 'group' && !q ? '500' : '100')
  const effectiveOnlyStock = onlyStock.value && !includeZeroInLineup.value
  if (effectiveOnlyStock) {
    params.set('onlyStock', 'true')
  }
  if (sortKey.value && sortKey.value !== 'default') {
    params.set('sort', sortKey.value)
  }
  if (q) {
    params.set('scope', 'all')
    params.set('search', q)
  } else if (target.value.type === 'overview') {
    params.set('scope', 'all')
  } else if (target.value.type === 'category') {
    params.set('scope', 'category')
    params.set('categoryId', target.value.id)
  } else if (target.value.type === 'ungrouped') {
    params.set('scope', 'ungrouped')
    params.set('categoryId', target.value.categoryId)
  } else if (target.value.type === 'group') {
    params.set('scope', 'group')
    params.set('groupId', target.value.id)
    params.set('includeChildren', 'true')
  } else {
    return
  }

  itemsLoading.value = true
  try {
    const res = await $fetch<CatalogV2ItemsResponse>(`/api/admin/catalog-v2/items?${params.toString()}`, {
      headers: getAdminAuthHeaders(),
    })
    itemsState.items = append ? [...itemsState.items, ...res.items] : res.items
    itemsState.stats = res.stats
    itemsState.matchedNodes = res.matchedNodes || []
    itemsState.pagination = res.pagination
  } finally {
    itemsLoading.value = false
  }
}

function clearSelection() {
  checkedKeys.value = new Set()
}

function toggleRow(rowKey: string, checked: boolean) {
  const next = new Set(checkedKeys.value)
  if (checked) next.add(rowKey)
  else next.delete(rowKey)
  checkedKeys.value = next
}

function toggleAll(rowKeys: string[], checked: boolean) {
  const next = new Set(checkedKeys.value)
  for (const key of rowKeys) {
    if (checked) next.add(key)
    else next.delete(key)
  }
  checkedKeys.value = next
}

function resetSearchImmediate() {
  if (searchTimer) {
    clearTimeout(searchTimer)
    searchTimer = null
  }
  searchQuery.value = ''
  debouncedSearch.value = ''
}

function resetTableSort() {
  sortKey.value = 'default'
  includeZeroInLineup.value = false
}

function goToCategory(id: string) {
  target.value = { type: 'category', id }
  expandPathForCategory(id)
  nodeTab.value = 0
  resetSearchImmediate()
  resetTableSort()
  reorderingLineups.value = false
  reorderingCategories.value = false
  clearSelection()
}

function goToGroup(id: string) {
  target.value = { type: 'group', id }
  expandPathForGroup(id)
  nodeTab.value = 0
  resetSearchImmediate()
  resetTableSort()
  reorderingLineups.value = false
  reorderingCategories.value = false
  clearSelection()
}

function goToOverview(tab: 0 | 1) {
  target.value = { type: 'overview' }
  overviewTab.value = tab
  resetSearchImmediate()
  resetTableSort()
  reorderingLineups.value = false
  reorderingCategories.value = false
  clearSelection()
}

function goToRest() {
  target.value = { type: 'rest' }
  resetSearchImmediate()
  resetTableSort()
  reorderingLineups.value = false
  reorderingCategories.value = false
  clearSelection()
}

function goToControl() {
  target.value = { type: 'control' }
  resetSearchImmediate()
  resetTableSort()
  reorderingLineups.value = false
  reorderingCategories.value = false
  clearSelection()
}

function goToBuying() {
  target.value = { type: 'buying' }
  resetSearchImmediate()
  resetTableSort()
  reorderingLineups.value = false
  reorderingCategories.value = false
  clearSelection()
}

function setOnlyStock(value: boolean) {
  onlyStock.value = value
  includeZeroInLineup.value = false
  clearSelection()
}

function onSortKeyChange(next: CatalogV2SortKey) {
  sortKey.value = next
}

function onToggleIncludeZero(next: boolean) {
  includeZeroInLineup.value = next
}

function navigateToTarget(nextTarget: CatalogV2Target) {
  if (nextTarget.type === 'rest') goToRest()
  else if (nextTarget.type === 'overview') goToOverview(0)
  else if (nextTarget.type === 'control') goToControl()
  else if (nextTarget.type === 'buying') goToBuying()
  else if (nextTarget.type === 'category') goToCategory(nextTarget.id)
  else if (nextTarget.type === 'group') goToGroup(nextTarget.id)
  else target.value = nextTarget
}

function switchNodeTab(tab: 0 | 1) {
  nodeTab.value = tab
  resetTableSort()
  reorderingLineups.value = false
  reorderingCategories.value = false
  clearSelection()
}

function openRowItem(row: CatalogV2RowItem) {
  if (row.nodeType === 'category') {
    goToCategory(row.id)
  } else if (row.nodeType === 'ungrouped' && row.categoryId) {
    target.value = { type: 'ungrouped', categoryId: row.categoryId }
    resetSearchImmediate()
    resetTableSort()
    reorderingLineups.value = false
    reorderingCategories.value = false
    clearSelection()
  } else {
    goToGroup(row.id)
  }
}

function openLineupSettings(groupId: string) {
  lineupSettingsGroupId.value = groupId
}

function openOtherActionsFromSettings(group: CatalogV2Group) {
  lineupSettingsGroupId.value = null
  nodeMenuTarget.value = {
    nodeType: 'group',
    id: group.id,
    name: group.name,
    source: currentGroup.value?.id === group.id ? 'header' : 'row',
  }
  nodeMenuOpen.value = true
}

function openRowMenu(row: CatalogV2RowItem) {
  if (row.nodeType === 'ungrouped') return
  if (row.nodeType === 'group') {
    openLineupSettings(row.id)
    return
  }
  nodeMenuTarget.value = { nodeType: row.nodeType, id: row.id, name: row.name, source: 'row' }
  nodeMenuOpen.value = true
}

async function handleGroupInlineUpdate(payload: {
  field: 'name' | 'metaValue' | 'strengthTier' | 'parent'
  value: string | null
}) {
  if (!currentGroup.value) return
  const grp = currentGroup.value
  const patch: Record<string, unknown> = {}
  if (payload.field === 'name') {
    if (!payload.value || payload.value === grp.name) return
    patch.name = payload.value
  } else if (payload.field === 'metaValue') {
    if ((payload.value || null) === (grp.metaValue || null)) return
    patch.metaValue = payload.value
  } else if (payload.field === 'strengthTier') {
    if ((payload.value || null) === (grp.strengthTier || null)) return
    patch.strengthTier = payload.value
  } else if (payload.field === 'parent') {
    const nextParentId = payload.value || null
    if (nextParentId === (grp.parentId || null)) return
    patch.parentId = nextParentId
  }

  savingInlineHeader.value = true
  try {
    await adminStore.updateCategoryGroup(grp.id, patch as any)
    await handleDataMutated('Изменения сохранены')
    if (payload.field === 'parent') {
      expandPathForGroup(grp.id)
    }
  } catch (err: any) {
    showToast(err?.data?.message || err?.message || 'Не удалось сохранить изменения')
  } finally {
    savingInlineHeader.value = false
  }
}

function openCurrentMenu() {
  if (target.value.type === 'category' && currentCategory.value) {
    nodeMenuTarget.value = {
      nodeType: 'category',
      id: currentCategory.value.id,
      name: currentCategory.value.name,
      source: 'header',
    }
    nodeMenuOpen.value = true
  } else if (target.value.type === 'group' && currentGroup.value) {
    nodeMenuTarget.value = {
      nodeType: 'group',
      id: currentGroup.value.id,
      name: currentGroup.value.name,
      source: 'header',
    }
    nodeMenuOpen.value = true
  }
}

function openPhotoModal(groupId: string) {
  photoTargetGroupId.value = groupId
  photoModalOpen.value = true
}

function openRowPhoto(row: CatalogV2RowItem) {
  if (row.nodeType !== 'group') return
  openPhotoModal(row.id)
}

function startSidebarLineupOrder(categoryId?: string | null) {
  reorderingCategories.value = false
  orderSaveStatus.value = 'idle'
  reorderCategoryId.value = categoryId || currentCategory.value?.id || categories.value[0]?.id || null
  reorderingLineups.value = true
}

function startInlineLineupOrder() {
  startSidebarLineupOrder(currentCategory.value?.id)
}

function startCurrentCategoryLineupOrder() {
  if (!currentCategory.value) return
  startSidebarLineupOrder(currentCategory.value.id)
}

function startCategoryOrder() {
  reorderingLineups.value = false
  reorderingCategories.value = true
}

function startInlineOrderFromMenu(info: { nodeType: 'category' | 'group'; id: string; source: 'header' | 'row' }) {
  const container = getReorderContainerForMenu(info)
  if (!container || !canReorderContainer(container)) return
  const catId = container.kind === 'category'
    ? container.id
    : (groupMap.value.get(container.id)?.categoryId || currentCategory.value?.id || null)
  startSidebarLineupOrder(catId)
}

async function saveCategoryOrder(reordered: Array<{ id: string; order: number }>) {
  savingOrder.value = true
  try {
    await adminStore.reorderCategories(reordered)
    reorderingCategories.value = false
    await handleDataMutated('Порядок категорий обновлён')
  } finally {
    savingOrder.value = false
  }
}

function applyOptimisticGroupOrder(reordered: Array<{ id: string; order: number }>) {
  if (!tree.value) return
  const map = new Map(reordered.map((item) => [item.id, item.order]))
  for (const g of tree.value.groups) {
    const nextOrder = map.get(g.id)
    if (nextOrder !== undefined) g.order = nextOrder
  }
  tree.value.groups.sort((a, b) => (a.order - b.order) || a.name.localeCompare(b.name, 'ru'))
}

function autoSaveLineupOrder(reordered: Array<{ id: string; order: number }>) {
  if (!reordered.length) return
  applyOptimisticGroupOrder(reordered)
  pendingOrderSaves += 1
  orderSaveStatus.value = 'saving'
  savingOrder.value = true

  orderSaveChain = orderSaveChain
    .then(async () => {
      await adminStore.reorderCategoryGroups(reordered)
    })
    .then(() => {
      pendingOrderSaves = Math.max(0, pendingOrderSaves - 1)
      if (pendingOrderSaves === 0) {
        savingOrder.value = false
        orderSaveStatus.value = 'saved'
      }
    })
    .catch(async (err) => {
      console.error('[catalog-v2] Auto-save lineup order failed:', err)
      pendingOrderSaves = Math.max(0, pendingOrderSaves - 1)
      savingOrder.value = false
      orderSaveStatus.value = 'error'
      showToast('Не удалось сохранить порядок линеек')
      await fetchTree()
    })
}

async function finishInlineLineupOrder() {
  reorderingLineups.value = false
  orderSaveStatus.value = 'idle'
  await orderSaveChain
  await fetchTree()
}

function onCreateClick() {
  if (!isCategoryOrGroupTarget.value) {
    openNodeCreator('category')
  } else {
    createKindOpen.value = true
  }
}

async function toggleGroupTotalControl(groupId: string) {
  const grp = groupMap.value.get(groupId)
  if (!grp) return
  const nextValue = !grp.totalControl
  try {
    await $fetch(`/api/admin/catalog-v2/groups/${encodeURIComponent(groupId)}/total-control`, {
      method: 'PATCH',
      headers: getAdminAuthHeaders(),
      body: { totalControl: nextValue },
    })
    grp.totalControl = nextValue
    await fetchTree()
    showToast(nextValue ? 'Добавлено в тотальный контроль' : 'Снято с контроля')
  } catch (err) {
    console.error('[catalog-v2] Failed to toggle total control:', err)
    showToast('Не удалось обновить статус контроля')
  }
}

function toggleRowWatch(row: CatalogV2RowItem) {
  if (row.nodeType !== 'group') return
  void toggleGroupTotalControl(row.id)
}

function openInspectModal(groupId: string) {
  inspectGroupId.value = groupId
}

function openGroupFromInspect(groupId: string) {
  inspectGroupId.value = null
  goToGroup(groupId)
}

function openQuickMove(item: CatalogV2Item) {
  inspectGroupId.value = null
  restReturnGroupId.value = null
  bulkOverrideItems.value = [item]
  bulkMode.value = 'transfer'
  bulkModalOpen.value = true
}

function openRestDetailModal(groupId: string, fromMode: CatalogV2RestMode) {
  restDetailFromMode.value = fromMode
  restDetailGroupId.value = groupId
}

function openGroupFromRestDetail(groupId: string) {
  restDetailGroupId.value = null
  restReturnGroupId.value = null
  goToGroup(groupId)
}

function openQuickMoveFromRest(item: CatalogV2Item) {
  restReturnGroupId.value = restDetailGroupId.value
  restDetailGroupId.value = null
  bulkOverrideItems.value = [item]
  bulkMode.value = 'transfer'
  bulkModalOpen.value = true
}

async function handleRestSettingsSaved() {
  restSettingsModalOpen.value = false
  await handleDataMutated('Настройки остатков сохранены')
}

function persistBuyingDraft(next: Record<string, number>) {
  buyingDraft.value = next
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(BUYING_DRAFT_STORAGE_KEY, JSON.stringify(next))
  } catch {
    // ignore storage quota errors
  }
}

function updateBuyingDraft(groupId: string, qty: number) {
  const next = { ...buyingDraft.value }
  if (qty <= 0) delete next[groupId]
  else next[groupId] = qty
  persistBuyingDraft(next)
  showToast(qty > 0 ? `В черновике · ${qty} шт.` : 'Убрано из черновика')
}

function clearBuyingDraft() {
  persistBuyingDraft({})
  showToast('Черновик очищен')
}

function copyBuyingDraft() {
  const lines = Object.entries(buyingDraft.value)
    .filter(([, qty]) => qty > 0)
    .map(([id, qty]) => `${groupMap.value.get(id)?.name || id} — ${qty} шт.`)
  if (!lines.length) return
  navigator.clipboard?.writeText(lines.join('\n')).catch(() => {})
  showToast('Список закупки скопирован')
}

function openNodeCreator(nodeType: 'category' | 'parent' | 'line') {
  editorState.nodeType = nodeType
  editorState.category = null
  editorState.group = null
  editorState.initialCategoryId = currentCategory.value?.id || categories.value[0]?.id || null
  editorState.initialParentId = nodeType === 'line' && currentGroup.value?.hasChildren
    ? currentGroup.value.id
    : nodeType === 'line' && currentGroup.value
      ? currentGroup.value.parentId
      : null
  editorState.open = true
}

function openCurrentSettings() {
  if (target.value.type === 'category' && currentCategory.value) {
    openNodeEditorByTarget({ nodeType: 'category', id: currentCategory.value.id })
  } else if (target.value.type === 'group' && currentGroup.value) {
    openNodeEditorByTarget({ nodeType: 'group', id: currentGroup.value.id })
  }
}

function openNodeEditorByTarget(info: { nodeType: 'category' | 'group'; id: string }) {
  if (info.nodeType === 'category') {
    const cat = categoryMap.value.get(info.id) || null
    editorState.nodeType = 'category'
    editorState.category = cat
    editorState.group = null
    editorState.initialCategoryId = null
    editorState.initialParentId = null
  } else {
    const grp = groupMap.value.get(info.id) || null
    editorState.nodeType = grp?.hasChildren ? 'parent' : 'line'
    editorState.category = null
    editorState.group = grp
    editorState.initialCategoryId = grp?.categoryId || null
    editorState.initialParentId = grp?.parentId || null
  }
  editorState.open = true
}

function copyNodePath(info: { nodeType: 'category' | 'group'; id: string }) {
  const parts = ['Каталог']
  if (info.nodeType === 'category') {
    const cat = categoryMap.value.get(info.id)
    if (cat) parts.push(cat.name)
  } else {
    const chain: CatalogV2Group[] = []
    let cur = groupMap.value.get(info.id)
    while (cur) {
      chain.unshift(cur)
      cur = cur.parentId ? groupMap.value.get(cur.parentId) : undefined
    }
    const cat = chain[0] ? categoryMap.value.get(chain[0].categoryId) : null
    if (cat) parts.push(cat.name)
    for (const g of chain) parts.push(g.name)
  }
  const text = parts.join(' / ')
  navigator.clipboard?.writeText(text).catch(() => {})
  nodeMenuOpen.value = false
  showToast(`Скопировано: ${text}`)
}

function canDeleteNode(info: { nodeType: 'category' | 'group'; id: string }) {
  if (info.nodeType === 'category') {
    const cat = categoryMap.value.get(info.id)
    return Boolean(cat && cat.childGroupCount === 0 && cat.totalProductCount === 0)
  }
  const grp = groupMap.value.get(info.id)
  return Boolean(grp && !grp.hasChildren && grp.totalProductCount === 0)
}

async function deleteEmptyNode(info: { nodeType: 'category' | 'group'; id: string; name: string }) {
  if (!canDeleteNode(info)) return
  if (!confirm(`Удалить пустой раздел «${info.name}»?`)) return
  nodeMenuOpen.value = false
  if (info.nodeType === 'category') {
    await adminStore.deleteCategory(info.id)
    if (target.value.type === 'category' && target.value.id === info.id) {
      navigateToTarget(rootCatalogTarget.value)
    }
  } else {
    const grp = groupMap.value.get(info.id)
    await adminStore.deleteCategoryGroup(info.id)
    if (target.value.type === 'group' && target.value.id === info.id) {
      if (grp?.parentId) goToGroup(grp.parentId)
      else if (grp?.categoryId) goToCategory(grp.categoryId)
      else navigateToTarget(rootCatalogTarget.value)
    }
  }
  await handleDataMutated('Раздел удалён')
}

function openCrossSell(categoryId: string) {
  crossSellCategory.value = categoryMap.value.get(categoryId) || null
}

async function openWholesaleLinks() {
  toolsModalOpen.value = false
  wholesaleModalOpen.value = true
  wholesaleLoading.value = true
  try {
    await adminStore.fetchWholesaleLinks()
  } finally {
    wholesaleLoading.value = false
  }
}

function openLotsModal() {
  toolsModalOpen.value = false
  lotsModalOpen.value = true
}

function openProductModal(item: CatalogV2Item) {
  editingItem.value = item
  productModalOpen.value = true
}

function openBulkModal(mode: CatalogV2BulkMode) {
  bulkOverrideItems.value = null
  bulkMode.value = mode
  bulkModalOpen.value = true
}

function openSingleDiscountModal(item: CatalogV2Item) {
  discountModalItems.value = [item]
}

function openBulkDiscountModal() {
  if (!selectedItems.value.length) return
  discountModalItems.value = [...selectedItems.value]
}

async function handleDiscountDone(message: string) {
  discountModalItems.value = []
  clearSelection()
  await handleDataMutated(message)
}

function closeBulkModal() {
  bulkModalOpen.value = false
  bulkOverrideItems.value = null
  if (restReturnGroupId.value) {
    restDetailGroupId.value = restReturnGroupId.value
    restReturnGroupId.value = null
  }
}

function loadMoreItems() {
  if (!itemsState.pagination.hasMore || itemsLoading.value) return
  void fetchItems(itemsState.pagination.page + 1, true)
}

async function handleNodeSaved(payload: { nodeType: 'category' | 'parent' | 'line'; id: string }) {
  if (payload.nodeType === 'category') {
    goToCategory(payload.id)
  } else {
    goToGroup(payload.id)
  }
  await handleDataMutated('Изменения сохранены')
}

async function handlePhotoSaved() {
  await handleDataMutated('Фото обновлено')
}

async function handleBulkDone(message: string) {
  bulkOverrideItems.value = null
  clearSelection()
  await handleDataMutated(message)
  if (restReturnGroupId.value) {
    restDetailGroupId.value = restReturnGroupId.value
    restReturnGroupId.value = null
    restDetailRefreshTick.value += 1
  }
}

async function handleDataMutated(message: string) {
  await Promise.all([
    fetchTree(),
    adminStore.fetchIncompleteGroupsSummary().catch(() => {}),
  ])
  await fetchItems(1, false)
  showToast(message)
}

watch(searchQuery, (val) => {
  clearSelection()
  if (val.trim().length > 0) {
    reorderingLineups.value = false
    reorderingCategories.value = false
  }
  if (searchTimer) clearTimeout(searchTimer)
  searchTimer = setTimeout(() => {
    debouncedSearch.value = val.trim()
  }, 200)
})

function checkMinskDayRollover() {
  const current = new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Europe/Minsk',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date())
  if (current !== lastMinskDay) {
    lastMinskDay = current
    dayTick.value += 1
    void fetchTree()
    void fetchItems(1, false)
  }
}

watch(
  [target, overviewTab, nodeTab, debouncedSearch, onlyStock, sortKey, includeZeroInLineup],
  () => {
    void fetchItems(1, false)
  },
  { deep: true },
)

onMounted(async () => {
  await fetchTree()
  await fetchItems(1, false)
  if (typeof window !== 'undefined') {
    dayCheckTimer = setInterval(checkMinskDayRollover, 15000)
    window.addEventListener('focus', checkMinskDayRollover)
  }
})

onBeforeUnmount(() => {
  if (toastTimer) clearTimeout(toastTimer)
  if (searchTimer) clearTimeout(searchTimer)
  if (dayCheckTimer) clearInterval(dayCheckTimer)
  if (typeof window !== 'undefined') {
    window.removeEventListener('focus', checkMinskDayRollover)
  }
})
</script>
