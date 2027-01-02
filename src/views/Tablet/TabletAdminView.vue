<template>
  <div class="tablet-admin-view">
    <header class="tablet-header">
      <div class="header-left">
        <p class="eyebrow">TABLET ADMIN</p>
        <h1>매장 운영 패널</h1>
      </div>

      <div class="header-right">
        <div class="header-summary">
          <span>{{ currentDateText }}</span>
        </div>
        <button
          type="button"
          class="header-logout"
          @click="prepaidSellModalOpen = true"
        >
          선불권 판매
        </button>
        <button
          type="button"
          class="header-logout"
          @click="giftSellModalOpen = true"
        >
          기프티콘 판매
        </button>
        <button type="button" class="header-logout" @click="handleStaffLogout">
          로그아웃
        </button>
      </div>
    </header>

    <section class="tab-section">
      <div class="tab-scroll">
        <button
          v-for="tab in tabList"
          :key="tab.key"
          type="button"
          class="tab-button"
          :class="{ active: activeTab === tab.key }"
          @click="activeTab = tab.key"
        >
          {{ tab.label }}
        </button>
      </div>
    </section>

    <section class="content-section">
      <!-- 테이블 현황 -->
      <div v-if="activeTab === 'tables'" class="tab-panel">
        <div class="panel-head">
          <h2>테이블 현황</h2>
          <p>최근 주문, 총 금액, 결제 상태를 확인할 수 있어요.</p>
        </div>

        <div v-if="isLoadingOrderSheets" class="empty-box">
          <p>테이블 정보를 불러오는 중이에요.</p>
        </div>

        <div v-else-if="tableLayoutList.length === 0" class="empty-box">
          <p>표시할 테이블이 없어요.</p>
        </div>

        <div v-else class="table-grid">
          <button
            v-for="table in tableLayoutList"
            :key="table.tableNumber"
            type="button"
            class="table-card"
            :class="{
              paid: table.paymentStatus === 'COMPLETED',
              'is-empty': !table.isOccupied,
            }"
            :disabled="!table.isOccupied"
            @click="selectTable(table)"
          >
            <div class="table-card-top">
              <div class="table-card-title">
                <strong>{{ table.tableLabel }}</strong>
                <span v-if="table.tableNickname" class="table-nickname">
                  {{ table.tableNickname }}
                </span>
              </div>
              <span v-if="table.isOccupied" class="status-badge">
                {{ convertOrderSheetStatusText(table.status) }}
              </span>
              <span v-else class="status-badge is-empty">손님 없음</span>
            </div>

            <div class="table-card-middle">
              <p class="table-location">{{ table.locationLabel }}</p>
              <p v-if="table.isOccupied" class="table-amount">
                {{ formatPrice(table.totalAmount) }}원
              </p>
              <p v-else class="table-amount is-empty">-</p>
              <div
                v-if="normalizeOrderSheetTags(table.internalTags).length > 0"
                class="table-tag-list"
              >
                <span
                  v-for="tag in normalizeOrderSheetTags(table.internalTags)"
                  :key="`${table.orderSheetId}-${tag}`"
                  class="table-tag"
                >
                  {{ tag }}
                </span>
              </div>
            </div>

            <div v-if="table.isOccupied" class="table-card-bottom">
              <div
                v-if="
                  table.latestOrderItemsPreview &&
                  table.latestOrderItemsPreview.length > 0
                "
                class="table-preview-list"
              >
                <span
                  v-for="(
                    preview, index
                  ) in table.latestOrderItemsPreview.slice(0, 5)"
                  :key="`${table.tableNumber}-${index}`"
                >
                  {{ preview.productName }} {{ preview.quantity }}개
                </span>
                <span
                  v-if="getHiddenPreviewCount(table) > 0"
                  class="more-preview"
                >
                  + {{ getHiddenPreviewCount(table) }}개
                </span>
              </div>

              <p v-else class="no-preview">주문 내역 없음</p>
            </div>
            <div v-else class="table-card-bottom">
              <p class="no-preview">주문이 들어오면 자동으로 표시돼요.</p>
            </div>
          </button>
        </div>

        <div class="maintenance-box">
          <div class="maintenance-head">
            <div>
              <h3>테이블 번호 통일 정리</h3>
              <p>
                예전에 01 형태로 저장된 테이블 번호를 1 형태로 한 번에 맞춰요.
                (주문서 · 주문 · 채팅 · 활성 키)
              </p>
            </div>

            <div class="maintenance-actions">
              <button
                type="button"
                class="ghost"
                :disabled="
                  isTableNumberCleanupScanning || isTableNumberCleanupRunning
                "
                @click="handleScanTableNumberCleanup"
              >
                {{ isTableNumberCleanupScanning ? "검사 중..." : "대상 검사" }}
              </button>
              <button
                type="button"
                :disabled="
                  isTableNumberCleanupScanning || isTableNumberCleanupRunning
                "
                @click="handleRunTableNumberCleanup"
              >
                {{ isTableNumberCleanupRunning ? "정리 중..." : "정리 실행" }}
              </button>
            </div>
          </div>

          <p v-if="tableNumberCleanupProgress" class="maintenance-progress">
            {{ tableNumberCleanupProgress }}
          </p>

          <div v-if="tableNumberCleanupScan" class="maintenance-summary">
            <strong>검사 결과: 총 {{ tableNumberCleanupScan.total }}건</strong>
            <ul>
              <li
                v-for="item in tableNumberCleanupScan.collections"
                :key="`scan-${item.key}`"
              >
                {{ item.label }} {{ item.count }}건
              </li>
            </ul>
          </div>

          <div v-if="tableNumberCleanupResult" class="maintenance-summary">
            <strong>
              정리 결과: 성공 {{ tableNumberCleanupSuccessCount }}건
              <template v-if="tableNumberCleanupResult.failed.length > 0">
                / 실패 {{ tableNumberCleanupResult.failed.length }}건
              </template>
            </strong>
            <ul v-if="tableNumberCleanupResult.updated.length > 0">
              <li
                v-for="item in tableNumberCleanupResult.updated"
                :key="`result-${item.key}`"
              >
                {{ item.label }} {{ item.count }}건
              </li>
            </ul>

            <div
              v-if="tableNumberCleanupResult.failed.length > 0"
              class="maintenance-fail"
            >
              <p>실패한 항목이에요. "다시 시도"를 누르면 재처리돼요.</p>
              <ul>
                <li
                  v-for="item in tableNumberCleanupResult.failed.slice(0, 20)"
                  :key="`fail-${item.collection}-${item.id}`"
                >
                  {{ item.label }} · {{ item.id }} — {{ item.reason }}
                </li>
              </ul>
              <button type="button" @click="handleRunTableNumberCleanup">
                다시 시도
              </button>
            </div>
          </div>
        </div>
      </div>

      <!-- 주문 탭 -->
      <div v-else-if="activeTab === 'orders'" class="tab-panel">
        <div class="panel-head">
          <h2>주문 관리</h2>
          <p>최근 주문을 확인하고 처리 상태를 바꿀 수 있어요.</p>
        </div>

        <div v-if="isLoadingOrders" class="empty-box">
          <p>주문 정보를 불러오는 중이에요.</p>
        </div>

        <div v-else-if="filteredOrderList.length === 0" class="empty-box">
          <p>진행 중인 주문이 없어요.</p>
        </div>

        <div v-else class="list-card-wrap">
          <article
            v-for="order in filteredOrderList"
            :key="order.id"
            class="list-card"
          >
            <div class="list-card-head">
              <div>
                <strong>{{
                  order.displayName || `No.${order.tableNumber}`
                }}</strong>
                <p>
                  <span v-if="order.guestNickname" class="order-guest-name">{{
                    order.guestNickname
                  }}</span>
                  {{ order.orderSheetId }}
                </p>
              </div>
              <span class="status-badge">
                {{ convertOrderStatusText(order.status) }}
              </span>
            </div>

            <div class="order-item-list">
              <div
                v-for="(item, index) in order.items || []"
                :key="`${order.id}-${item.productId}-${index}`"
                class="order-item-row"
              >
                <div class="order-item-left">
                  <strong>{{ item.productName }}</strong>
                  <span
                    >{{ formatPrice(item.unitPrice || 0) }}원 ×
                    {{ item.quantity }}개</span
                  >

                  <div
                    v-if="
                      item.selectedOptions && item.selectedOptions.length > 0
                    "
                    class="order-option-list"
                  >
                    <div
                      v-for="(option, optionIndex) in item.selectedOptions"
                      :key="`${order.id}-${index}-${optionIndex}`"
                      class="order-option-row"
                    >
                      <span>{{ option.groupName }}</span>
                      <span>{{ option.optionName }}</span>
                      <span>
                        {{
                          Number(option.additionalPrice || 0) > 0
                            ? `+${formatPrice(option.additionalPrice)}원`
                            : "+0원"
                        }}
                      </span>
                    </div>
                  </div>
                </div>

                <div class="order-item-right">
                  <strong>{{ formatPrice(item.totalPrice || 0) }}원</strong>
                  <button
                    type="button"
                    class="recipe-view-button"
                    @click="openRecipeModalByOrderItem(item)"
                  >
                    레시피 보기
                  </button>
                </div>
              </div>
            </div>

            <div v-if="order.requestMessage" class="request-message-box">
              <span>요청사항</span>
              <p>{{ order.requestMessage }}</p>
            </div>

            <div class="list-card-bottom">
              <strong>{{ formatPrice(order.totalPrice || 0) }}원</strong>

              <div class="action-row">
                <button
                  type="button"
                  @click="confirmOrderStatusChange(order, 'SERVED')"
                >
                  제공완료
                </button>
                <button
                  type="button"
                  class="danger"
                  @click="confirmOrderStatusChange(order, 'CANCELLED')"
                >
                  취소
                </button>
              </div>
            </div>
          </article>
        </div>
      </div>

      <!-- 레시피 탭 -->
      <div v-else-if="activeTab === 'recipes'" class="tab-panel">
        <div class="panel-head">
          <h2>레시피</h2>
          <p>메뉴를 선택해 레시피를 확인할 수 있어요.</p>
        </div>

        <div class="recipe-layout">
          <div class="recipe-menu-panel">
            <div class="recipe-search-box">
              <input
                v-model.trim="recipeKeyword"
                type="text"
                placeholder="메뉴명을 검색해주세요"
              />
            </div>

            <div class="category-filter-scroll">
              <button
                v-for="category in categoryFilterList"
                :key="`recipe-${category.id}`"
                type="button"
                class="category-filter-button"
                :class="{ active: selectedRecipeCategory === category.id }"
                @click="selectedRecipeCategory = category.id"
              >
                {{ category.name }}
              </button>
            </div>

            <div class="recipe-menu-list">
              <button
                v-for="product in filteredRecipeProductList"
                :key="product.id"
                type="button"
                class="recipe-menu-button"
                :class="{
                  active: recipeModalProduct?.id === product.id,
                  empty: !product.recipeInfo && !product.recipeText,
                }"
                @click="openRecipeModal(product)"
              >
                <div class="recipe-menu-button-left">
                  <strong>{{ product.productName }}</strong>
                  <p>{{ product.description || "설명 없음" }}</p>
                </div>

                <span class="recipe-badge">
                  {{
                    product.recipeInfo || product.recipeText
                      ? "레시피 있음"
                      : "레시피 없음"
                  }}
                </span>
              </button>
            </div>
          </div>
        </div>
      </div>

      <!-- 퀘스트 탭 -->
      <div v-else-if="activeTab === 'quests'" class="tab-panel">
        <div class="panel-head quest-panel-head">
          <div>
            <h2>손님 퀘스트</h2>
            <p>손님이 요청한 퀘스트 보상을 확인하고 지급 처리할 수 있어요.</p>
          </div>
          <button
            type="button"
            class="quest-refresh-button"
            :disabled="isLoadingQuestClaims"
            @click="loadQuestClaims()"
          >
            {{ isLoadingQuestClaims ? "불러오는 중…" : "새로고침" }}
          </button>
        </div>

        <div class="quest-summary-row">
          <div class="quest-summary-chip is-pending">
            <span>확인 대기</span>
            <strong>{{ questClaimSummary.pending }}</strong>
          </div>
          <div class="quest-summary-chip is-delivered">
            <span>지급 완료</span>
            <strong>{{ questClaimSummary.delivered }}</strong>
          </div>
          <div class="quest-summary-chip is-rejected">
            <span>거절</span>
            <strong>{{ questClaimSummary.rejected }}</strong>
          </div>
        </div>

        <p v-if="questClaimError" class="quest-claim-error">
          {{ questClaimError }}
        </p>

        <div
          v-if="isLoadingQuestClaims && questClaims.length === 0"
          class="empty-box"
        >
          <p>퀘스트 요청을 불러오는 중이에요.</p>
        </div>

        <div v-else-if="pendingQuestClaims.length === 0" class="empty-box">
          <p>지금 확인할 퀘스트 요청이 없어요.</p>
        </div>

        <div v-else class="quest-claim-list">
          <article
            v-for="claim in pendingQuestClaims"
            :key="claim.id"
            class="list-card quest-claim-card"
          >
            <div class="quest-claim-head">
              <div>
                <span class="quest-claim-table">
                  {{ questTableLabel(claim) }}
                </span>
                <strong>{{ claim.questTitle }}</strong>
              </div>
              <span
                class="quest-status-badge"
                :class="`is-${String(claim.status || '').toLowerCase()}`"
              >
                {{ QUEST_CLAIM_STATUS_LABELS[claim.status] || claim.status }}
              </span>
            </div>

            <div class="quest-claim-meta">
              <span v-if="claim.guestNickname">
                손님 표시명 · {{ claim.guestNickname }}
              </span>
              <span>요청 시각 · {{ formatQuestTime(claim.requestedAt) }}</span>
            </div>

            <div class="quest-claim-reward">
              <span>보상</span>
              <strong>{{ claim.rewardText }}</strong>
            </div>

            <div class="quest-claim-checks">
              <span :class="{ ok: claim.linkOpened }">
                {{
                  claim.linkOpened ? "링크 열람 확인됨" : "링크 열람 기록 없음"
                }}
              </span>
              <span v-if="claim.tableClaimCount >= 2" class="warn">
                오늘 이 테이블 요청 {{ claim.tableClaimCount }}건
              </span>
            </div>

            <div v-if="canRedeemQuest" class="action-row quest-claim-actions">
              <button
                type="button"
                :disabled="questClaimBusyId === claim.id"
                @click="handleDeliverQuestClaim(claim)"
              >
                {{ questClaimBusyId === claim.id ? "처리 중…" : "지급 완료" }}
              </button>
              <button
                type="button"
                class="danger"
                :disabled="questClaimBusyId === claim.id"
                @click="handleRejectQuestClaim(claim)"
              >
                거절
              </button>
            </div>
            <p v-else class="quest-claim-readonly">
              지급 처리 권한이 없어요. 매니저에게 요청해 주세요.
            </p>
          </article>
        </div>

        <div v-if="resolvedQuestClaims.length > 0" class="quest-history">
          <div class="quest-history-head">
            <h3>오늘 처리 내역</h3>
            <span>{{ resolvedQuestClaims.length }}건</span>
          </div>

          <div class="quest-claim-list">
            <article
              v-for="claim in resolvedQuestClaims"
              :key="`history-${claim.id}`"
              class="list-card quest-claim-card is-history"
            >
              <div class="quest-claim-head">
                <div>
                  <span class="quest-claim-table">
                    {{ questTableLabel(claim) }}
                  </span>
                  <strong>{{ claim.questTitle }}</strong>
                </div>
                <span
                  class="quest-status-badge"
                  :class="`is-${String(claim.status || '').toLowerCase()}`"
                >
                  {{ QUEST_CLAIM_STATUS_LABELS[claim.status] || claim.status }}
                </span>
              </div>

              <div class="quest-claim-meta">
                <span>보상 · {{ claim.rewardText }}</span>
                <span>
                  {{ formatQuestTime(claim.resolvedAt || claim.requestedAt) }}
                  <template v-if="claim.resolvedByName">
                    · {{ claim.resolvedByName }}
                  </template>
                </span>
              </div>

              <p
                v-if="claim.status === 'REJECTED' && claim.rejectReason"
                class="quest-claim-reason"
              >
                거절 사유 · {{ claim.rejectReason }}
              </p>
            </article>
          </div>
        </div>
      </div>
    </section>

    <!-- 테이블 상세 모달 -->
    <transition name="fade">
      <div
        v-if="selectedTable"
        class="modal-overlay"
        @click.self="closeTableModal"
      >
        <div class="modal-card table-detail-modal">
          <div class="modal-head">
            <div>
              <h3>{{ selectedTable.tableLabel }}</h3>
              <p>{{ selectedTable.orderSheetId || "열린 주문서 없음" }}</p>
            </div>
            <button type="button" class="close-button" @click="closeTableModal">
              ✕
            </button>
          </div>

          <div class="modal-section">
            <div class="modal-info-row">
              <span>총 금액</span>
              <strong>{{ formatPrice(selectedTable.totalAmount) }}원</strong>
            </div>
            <div class="modal-info-row">
              <span>결제 상태</span>
              <strong>{{
                convertPaymentStatusText(selectedTable.paymentStatus)
              }}</strong>
            </div>
            <div
              v-if="Number(selectedTable.paidAmount || 0) > 0"
              class="modal-info-row"
            >
              <span>결제된 금액</span>
              <strong>{{ formatPrice(selectedTable.paidAmount) }}원</strong>
            </div>
            <div
              v-if="
                selectedTable.paymentStatus === 'PARTIAL' &&
                Number(selectedTable.paidAmount || 0) > 0
              "
              class="modal-info-row"
            >
              <span>남은 금액</span>
              <strong
                >{{
                  formatPrice(tableRemainingAmount(selectedTable))
                }}원</strong
              >
            </div>
            <div class="modal-info-row">
              <span>닉네임</span>
              <div class="modal-nickname-row">
                <strong>{{
                  selectedTable.tableNickname || "설정 안 함"
                }}</strong>
                <button
                  type="button"
                  class="nickname-change-button"
                  @click="openTableNicknameModal(selectedTable)"
                >
                  변경
                </button>
              </div>
            </div>
          </div>

          <div
            v-if="
              normalizeOrderSheetTags(selectedTable.internalTags).length > 0
            "
            class="modal-section"
          >
            <h4>주문서 태그</h4>
            <div class="table-tag-list">
              <span
                v-for="tag in normalizeOrderSheetTags(
                  selectedTable.internalTags
                )"
                :key="`detail-${tag}`"
                class="table-tag"
              >
                {{ tag }}
              </span>
            </div>
          </div>

          <div v-if="canSendStaffAlert" class="modal-section">
            <h4>직원 알림</h4>
            <p class="table-alert-hint">
              진상 응대나 손님 호출처럼 바로 알려야 할 일을 직원들에게 문자로
              보냅니다.
            </p>
            <div class="table-alert-kind-row">
              <button
                v-for="kind in ALERT_KINDS"
                :key="`table-alert-${kind.value}`"
                type="button"
                class="table-alert-kind-button"
                @click="openTableAlertModal(selectedTable, kind.value)"
              >
                {{ kind.emoji }} {{ kind.label }}
              </button>
            </div>
          </div>

          <div class="modal-section">
            <h4>전체 주문 내용</h4>
            <div v-if="selectedTableOrders.length > 0" class="table-order-list">
              <article
                v-for="order in selectedTableOrders"
                :key="order.id"
                class="table-order-card"
              >
                <div class="table-order-head">
                  <div>
                    <strong>{{ formatDateTime(order.createdAt) }}</strong>
                    <p v-if="order.requestMessage">
                      {{ order.requestMessage }}
                    </p>
                  </div>
                  <div class="table-order-head-right">
                    <span class="status-badge">
                      {{ convertOrderStatusText(order.status) }}
                    </span>
                    <strong>{{ formatPrice(order.totalPrice || 0) }}원</strong>
                  </div>
                </div>

                <div class="order-item-list">
                  <div
                    v-for="(item, index) in order.items || []"
                    :key="`${order.id}-${item.productId}-${index}`"
                    class="order-item-row"
                  >
                    <div class="order-item-left">
                      <strong>{{ item.productName }}</strong>
                      <span>
                        {{ formatPrice(item.unitPrice || 0) }}원 x
                        {{ item.quantity }}개
                      </span>

                      <div
                        v-if="
                          item.selectedOptions &&
                          item.selectedOptions.length > 0
                        "
                        class="order-option-list"
                      >
                        <div
                          v-for="(option, optionIndex) in item.selectedOptions"
                          :key="`${order.id}-${index}-${optionIndex}`"
                          class="order-option-row"
                        >
                          <span>{{ option.groupName }}</span>
                          <span>{{ option.optionName }}</span>
                          <span>
                            {{
                              Number(option.additionalPrice || 0) > 0
                                ? `+${formatPrice(option.additionalPrice)}원`
                                : "+0원"
                            }}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div class="order-item-right">
                      <strong>{{ formatPrice(item.totalPrice || 0) }}원</strong>
                      <button
                        type="button"
                        class="recipe-view-button"
                        @click="openRecipeModalByOrderItem(item)"
                      >
                        레시피 보기
                      </button>
                    </div>
                  </div>
                </div>

                <div class="table-order-actions">
                  <button
                    type="button"
                    class="danger-small-button"
                    @click="confirmOrderStatusChange(order, 'CANCELLED')"
                  >
                    주문 취소
                  </button>
                </div>
              </article>
            </div>
            <p v-else class="modal-empty-text">주문 내역이 없어요.</p>
          </div>

          <div class="modal-action-grid">
            <button
              v-if="selectedTable.status === 'CLOSED'"
              type="button"
              class="activate-next-button"
              @click="activateNextOrderSheet"
            >
              다음 주문서 활성화
            </button>

            <button type="button" @click="openManualAddModal(selectedTable)">
              상품 임의 추가
            </button>

            <button
              type="button"
              @click="openOrderSheetTagModal(selectedTable)"
            >
              태그 관리
            </button>

            <button
              v-if="selectedTable.paymentStatus !== 'COMPLETED'"
              type="button"
              @click="openTablePaymentModal(selectedTable)"
            >
              결제 처리
            </button>

            <button
              v-else
              type="button"
              class="secondary-action"
              @click="finalizeTableCleanup(selectedTable)"
            >
              테이블 정리 완료
            </button>
          </div>
        </div>
      </div>
    </transition>

    <!-- 주문서 내부 태그 모달 -->
    <transition name="fade">
      <div
        v-if="orderSheetTagModalState.isOpen"
        class="modal-overlay"
        @click.self="closeOrderSheetTagModal"
      >
        <div class="modal-card order-sheet-tag-modal">
          <div class="modal-head">
            <div>
              <h3>주문서 태그 관리</h3>
              <p>{{ orderSheetTagModalState.displayName }}</p>
            </div>
            <button
              type="button"
              class="close-button"
              @click="closeOrderSheetTagModal"
            >
              ✕
            </button>
          </div>

          <div class="modal-section">
            <h4>기본 태그</h4>
            <div class="order-sheet-tag-preset-list">
              <button
                v-for="tag in orderSheetTagPresets"
                :key="tag"
                type="button"
                class="order-sheet-tag-button"
                :class="{ active: orderSheetTagModalState.tags.includes(tag) }"
                @click="toggleOrderSheetTag(tag)"
              >
                {{ tag }}
              </button>
            </div>
          </div>

          <div class="modal-section">
            <h4>직접 입력</h4>
            <div class="order-sheet-tag-input-row">
              <input
                v-model.trim="orderSheetTagModalState.customTag"
                type="text"
                maxlength="20"
                placeholder="태그명을 입력해주세요"
                @keyup.enter="addCustomOrderSheetTag"
              />
              <button
                type="button"
                class="quick-button"
                @click="addCustomOrderSheetTag"
              >
                추가
              </button>
            </div>
          </div>

          <div class="modal-section">
            <h4>선택된 태그</h4>
            <div
              v-if="orderSheetTagModalState.tags.length > 0"
              class="selected-order-sheet-tag-list"
            >
              <button
                v-for="tag in orderSheetTagModalState.tags"
                :key="`selected-${tag}`"
                type="button"
                class="selected-order-sheet-tag"
                @click="removeOrderSheetTag(tag)"
              >
                <span>{{ tag }}</span>
                <strong>✕</strong>
              </button>
            </div>
            <p v-else class="modal-empty-text">선택된 태그가 없어요.</p>
          </div>

          <button
            type="button"
            class="confirm-button"
            :disabled="orderSheetTagModalState.isSaving"
            @click="saveOrderSheetTags"
          >
            {{ orderSheetTagModalState.isSaving ? "저장 중..." : "태그 저장" }}
          </button>
        </div>
      </div>
    </transition>

    <!-- 닉네임 변경 모달 -->
    <transition name="fade">
      <div
        v-if="tableNicknameModalState.isOpen"
        class="modal-overlay"
        @click.self="closeTableNicknameModal"
      >
        <div class="modal-card table-nickname-modal">
          <div class="modal-head">
            <div>
              <h3>닉네임 변경</h3>
              <p>{{ tableNicknameModalState.displayName }}</p>
            </div>
            <button
              type="button"
              class="close-button"
              @click="closeTableNicknameModal"
            >
              ✕
            </button>
          </div>

          <div class="modal-section">
            <div class="order-sheet-tag-input-row">
              <input
                v-model.trim="tableNicknameModalState.nickname"
                type="text"
                placeholder="닉네임을 입력해주세요"
                @keyup.enter="saveTableNickname"
              />
            </div>
            <p class="table-nickname-modal-helper">
              한글 8자, 영문·숫자 16자까지 입력할 수 있어요. 비워두면 닉네임이
              삭제돼요.
            </p>
            <p
              v-if="tableNicknameModalError"
              class="table-nickname-modal-error"
            >
              {{ tableNicknameModalError }}
            </p>
          </div>

          <button
            type="button"
            class="confirm-button"
            :disabled="
              tableNicknameModalState.isSaving ||
              Boolean(tableNicknameModalError)
            "
            @click="saveTableNickname"
          >
            {{ tableNicknameModalState.isSaving ? "저장 중..." : "저장" }}
          </button>
        </div>
      </div>
    </transition>

    <!-- 직원 알림 모달 -->
    <transition name="fade">
      <div
        v-if="tableAlertModalState.isOpen"
        class="modal-overlay"
        @click.self="closeTableAlertModal"
      >
        <div class="modal-card table-alert-modal">
          <div class="modal-head">
            <div>
              <h3>직원 알림</h3>
              <p>
                {{ tableAlertModalState.tableLabel }}
                <template v-if="tableAlertModalState.nickname">
                  · {{ tableAlertModalState.nickname }}
                </template>
              </p>
            </div>
            <button
              type="button"
              class="close-button"
              @click="closeTableAlertModal"
            >
              ✕
            </button>
          </div>

          <div class="modal-section">
            <div class="table-alert-kind-row">
              <button
                v-for="kind in ALERT_KINDS"
                :key="`alert-kind-${kind.value}`"
                type="button"
                class="table-alert-kind-button"
                :class="{ active: tableAlertModalState.kind === kind.value }"
                @click="selectTableAlertKind(kind.value)"
              >
                {{ kind.emoji }} {{ kind.label }}
              </button>
            </div>

            <textarea
              v-model="tableAlertModalState.message"
              class="table-alert-message"
              rows="3"
              :maxlength="MAX_ALERT_MESSAGE"
              placeholder="예: 욕설·항의 중, 응대 주의"
            ></textarea>

            <div class="table-alert-recipient-head">
              <strong>받을 직원</strong>
              <button
                type="button"
                class="nickname-change-button"
                @click="toggleTableAlertAll"
              >
                {{ tableAlertAllSelected ? "선택 해제" : "전체 선택" }}
              </button>
            </div>

            <p
              v-if="tableAlertModalState.isLoadingRecipients"
              class="table-alert-hint"
            >
              직원 목록을 불러오는 중...
            </p>
            <div v-else class="table-alert-recipient-list">
              <label
                v-for="person in tableAlertModalState.recipients"
                :key="`alert-recipient-${person.id}`"
                class="table-alert-recipient"
                :class="{ 'is-disabled': !person.hasPhone }"
              >
                <input
                  v-model="tableAlertModalState.recipientIds"
                  type="checkbox"
                  :value="person.id"
                  :disabled="!person.hasPhone"
                />
                <span class="table-alert-recipient-name">{{
                  person.name
                }}</span>
                <span v-if="person.onDuty" class="table-alert-badge">
                  근무 중
                </span>
                <em>{{
                  person.hasPhone ? person.phoneMasked : "번호 없음"
                }}</em>
              </label>
            </div>

            <p class="table-alert-preview">{{ tableAlertPreviewText }}</p>
            <p class="table-alert-hint">
              {{ tableAlertSmsType }} ·
              {{ tableAlertModalState.recipientIds.length }}명에게 보냅니다.
            </p>
            <p
              v-if="tableAlertModalState.error"
              class="table-nickname-modal-error"
            >
              {{ tableAlertModalState.error }}
            </p>
          </div>

          <button
            type="button"
            class="confirm-button"
            :disabled="!tableAlertCanSend"
            @click="sendTableAlert"
          >
            {{
              tableAlertModalState.isSending
                ? "보내는 중..."
                : "알림 문자 보내기"
            }}
          </button>
        </div>
      </div>
    </transition>

    <!-- 레시피 모달 -->
    <transition name="fade">
      <div
        v-if="recipeModalProduct"
        class="modal-overlay"
        @click.self="closeRecipeModal"
      >
        <div class="modal-card recipe-modal">
          <div class="modal-head">
            <div>
              <h3>{{ selectedRecipeData?.productName }}</h3>
              <p v-if="selectedRecipeData?.description">
                {{ selectedRecipeData.description }}
              </p>
              <p v-else>레시피 상세</p>
            </div>

            <div class="modal-head-actions">
              <span class="status-badge">
                {{
                  selectedRecipeData?.hasStructuredRecipe ||
                  selectedRecipeData?.recipeText
                    ? "확인 가능"
                    : "미등록"
                }}
              </span>
              <button
                type="button"
                class="close-button"
                @click="closeRecipeModal"
              >
                ✕
              </button>
            </div>
          </div>

          <div
            v-if="
              selectedRecipeData?.hasStructuredRecipe ||
              selectedRecipeData?.recipeText
            "
            class="recipe-content"
          >
            <div
              v-if="selectedRecipeData?.ingredients?.length > 0"
              class="recipe-section-box"
            >
              <h4>재료</h4>

              <div class="recipe-ingredient-list">
                <div
                  v-for="(ingredient, index) in selectedRecipeData.ingredients"
                  :key="`${selectedRecipeData.productName}-ingredient-${index}`"
                  class="recipe-ingredient-row"
                >
                  <span class="ingredient-name">
                    {{ ingredient.name || "-" }}
                  </span>
                  <span class="ingredient-amount">
                    {{ ingredient.amount || "-" }}
                  </span>
                </div>
              </div>
            </div>

            <div
              v-if="selectedRecipeData?.steps?.length > 0"
              class="recipe-section-box"
            >
              <h4>제조 순서</h4>

              <div class="recipe-step-list">
                <div
                  v-for="(step, index) in selectedRecipeData.steps"
                  :key="`${selectedRecipeData.productName}-step-${index}`"
                  class="recipe-step-row"
                >
                  <span class="step-no">{{ index + 1 }}</span>
                  <p>{{ step }}</p>
                </div>
              </div>
            </div>

            <div
              v-if="selectedRecipeData?.tips?.length > 0"
              class="recipe-section-box"
            >
              <h4>참고사항</h4>

              <div class="recipe-tip-list">
                <div
                  v-for="(tip, index) in selectedRecipeData.tips"
                  :key="`${selectedRecipeData.productName}-tip-${index}`"
                  class="recipe-tip-row"
                >
                  <span>•</span>
                  <p>{{ tip }}</p>
                </div>
              </div>
            </div>

            <div
              v-if="selectedRecipeData?.recipeText"
              class="recipe-section-box"
            >
              <h4>레시피 메모</h4>
              <p class="recipe-free-text">
                {{ selectedRecipeData.recipeText }}
              </p>
            </div>
          </div>

          <div v-else class="empty-box compact">
            <p>등록된 레시피가 없어요.</p>
          </div>
        </div>
      </div>
    </transition>

    <!-- 결제 모달 -->
    <transition name="fade">
      <div
        v-if="paymentModalState.isOpen"
        class="modal-overlay"
        @click.self="closePaymentModal"
      >
        <div class="modal-card">
          <div class="modal-head">
            <div>
              <h3>직접 결제 처리</h3>
              <p>{{ paymentModalState.displayName }}</p>
            </div>
            <button
              type="button"
              class="close-button"
              @click="closePaymentModal"
            >
              ✕
            </button>
          </div>

          <div class="modal-section">
            <div class="modal-info-row">
              <span>주문서 번호</span>
              <strong>{{ paymentModalState.orderSheetId }}</strong>
            </div>
            <div class="modal-info-row">
              <span>주문 금액</span>
              <strong>{{ formatPrice(paymentModalState.amount) }}원</strong>
            </div>
            <div class="modal-info-row">
              <span>할인 합계</span>
              <strong>-{{ formatPrice(paymentDiscountTotal) }}원</strong>
            </div>
            <div v-if="paymentCouponDiscountTotal > 0" class="modal-info-row">
              <span>쿠폰 할인</span>
              <strong>-{{ formatPrice(paymentCouponDiscountTotal) }}원</strong>
            </div>
            <div v-if="paymentPointsUsed > 0" class="modal-info-row">
              <span>포인트 사용</span>
              <strong>-{{ formatPrice(paymentPointsUsed) }}P</strong>
            </div>
            <div class="modal-info-row">
              <span>최종 결제 금액</span>
              <strong
                >{{
                  formatPrice(paymentPayableAmount - paymentPointsUsed)
                }}원</strong
              >
            </div>
            <div v-if="paymentModalState.paidAmount > 0" class="modal-info-row">
              <span>이미 결제된 금액</span>
              <strong>{{ formatPrice(paymentModalState.paidAmount) }}원</strong>
            </div>
            <div class="modal-info-row">
              <span>이번 결제 필요 금액</span>
              <strong>{{ formatPrice(paymentDueAmount) }}원</strong>
            </div>
          </div>

          <div class="modal-section pay-display-section">
            <div class="section-title-row">
              <h4>손님 태블릿</h4>
              <div v-if="activePaymentRequest" class="section-action-row">
                <button
                  type="button"
                  class="quick-button"
                  :disabled="payDisplayRequestBusy"
                  @click="sendBillToCustomerTablet"
                >
                  다시 보내기
                </button>
                <button
                  type="button"
                  class="danger-small-button"
                  :disabled="payDisplayRequestBusy"
                  @click="cancelCustomerTabletRequest"
                >
                  취소
                </button>
              </div>
            </div>

            <p
              v-if="payDisplayRequestBusy && !activePaymentRequest"
              class="modal-empty-text"
            >
              손님 태블릿으로 계산서를 보내는 중이에요.
            </p>
            <template v-else-if="activePaymentRequest">
              <p
                v-if="activePaymentRequest.status === 'SENT'"
                class="modal-empty-text"
              >
                손님 태블릿에서 결제 수단을 고르는 중이에요.
              </p>
              <div v-else class="pay-display-selection">
                <p class="pay-display-selection-line">
                  <span>손님 선택</span>
                  <strong>
                    {{ activePaymentRequestMethodLabel }} ·
                    {{
                      formatPrice(payDisplayMethodAmount(activePaymentRequest))
                    }}원
                  </strong>
                </p>
                <p
                  v-if="activePaymentRequest.customerPhone"
                  class="pay-display-selection-line"
                >
                  <span>포인트 번호</span>
                  <strong>{{
                    formatPhoneInput(activePaymentRequest.customerPhone)
                  }}</strong>
                </p>
                <p
                  v-if="activePaymentRequest.pointsUsed > 0"
                  class="pay-display-selection-line"
                >
                  <span>포인트 사용</span>
                  <strong
                    >-{{
                      formatPrice(activePaymentRequest.pointsUsed)
                    }}P</strong
                  >
                </p>
                <p class="pay-display-selection-line">
                  <span>영수증</span>
                  <strong>자동 출력</strong>
                </p>
                <p class="pay-display-selection-line">
                  <span>현금영수증</span>
                  <strong>{{
                    payDisplayCashReceiptText(activePaymentRequest)
                  }}</strong>
                </p>
                <p
                  v-if="activePaymentRequest.customerNote"
                  class="pay-display-selection-line"
                >
                  <span>요청사항</span>
                  <strong>{{ activePaymentRequest.customerNote }}</strong>
                </p>
              </div>
            </template>
            <p v-else-if="!payDisplayRequestError" class="modal-empty-text">
              결제 처리를 누르면 손님 태블릿에 계산서가 자동으로 표시돼요.
            </p>

            <div
              v-if="payDisplayRequestError"
              class="pay-display-request-error"
            >
              <p>{{ payDisplayRequestError }}</p>
              <button
                type="button"
                class="quick-button"
                :disabled="
                  payDisplayRequestBusy || !paymentModalState.orderSheetId
                "
                @click="sendBillToCustomerTablet"
              >
                다시 시도
              </button>
            </div>
          </div>

          <div class="modal-section">
            <div class="section-title-row">
              <h4>할인</h4>
              <div class="section-action-row">
                <button
                  type="button"
                  class="quick-button"
                  @click="addPaymentDiscount('AMOUNT')"
                >
                  정액 할인
                </button>
                <button
                  type="button"
                  class="quick-button"
                  @click="addPaymentDiscount('PERCENT')"
                >
                  % 할인
                </button>
              </div>
            </div>

            <p
              v-if="paymentModalState.discounts.length === 0"
              class="modal-empty-text"
            >
              적용된 할인이 없어요.
            </p>

            <div v-else class="payment-edit-list">
              <div
                v-for="discount in paymentModalState.discounts"
                :key="discount.id"
                class="payment-edit-row discount-row"
              >
                <input
                  v-model.trim="discount.title"
                  type="text"
                  placeholder="할인명"
                />
                <select v-model="discount.type">
                  <option value="AMOUNT">정액</option>
                  <option value="PERCENT">%</option>
                </select>
                <input
                  v-model.number="discount.value"
                  type="number"
                  min="0"
                  :max="discount.type === 'PERCENT' ? 100 : undefined"
                  placeholder="값"
                />
                <button
                  type="button"
                  class="danger-small-button"
                  @click="removePaymentDiscount(discount.id)"
                >
                  삭제
                </button>
              </div>
            </div>
          </div>

          <div class="modal-section">
            <div class="section-title-row">
              <h4>재방문 쿠폰</h4>
            </div>

            <p v-if="!paymentCouponState.loaded" class="modal-empty-text">
              전화번호를 조회하면 보유 쿠폰을 확인할 수 있어요.
            </p>
            <p
              v-else-if="paymentCouponState.coupons.length === 0"
              class="modal-empty-text"
            >
              사용할 수 있는 쿠폰이 없어요.
            </p>

            <div v-else class="payment-edit-list">
              <label
                v-for="coupon in paymentCouponState.coupons"
                :key="coupon.id"
                class="coupon-row"
                :class="{ selected: paymentCouponIds.includes(coupon.id) }"
              >
                <input
                  type="checkbox"
                  :checked="paymentCouponIds.includes(coupon.id)"
                  :disabled="!isPaymentCouponSelectable(coupon)"
                  @change="togglePaymentCoupon(coupon.id)"
                />
                <span class="coupon-title">{{ coupon.title }}</span>
                <span class="coupon-meta">
                  {{ formatCouponDiscount(coupon) }}
                  <template v-if="Number(coupon.minAmount || 0) > 0">
                    · {{ formatPrice(coupon.minAmount) }}원 이상
                  </template>
                  · {{ formatCouponDate(coupon.expiresAt) }}까지
                </span>
              </label>
            </div>

            <p v-if="paymentCouponDiscountTotal > 0" class="modal-empty-text">
              쿠폰 {{ paymentSelectedCoupons.length }}장 ·
              {{ formatPrice(paymentCouponDiscountTotal) }}원 할인
            </p>
          </div>

          <div class="modal-section">
            <div class="section-title-row">
              <h4>포인트</h4>
              <div class="section-action-row">
                <button
                  type="button"
                  class="quick-button"
                  :disabled="paymentPointState.loading"
                  @click="lookupPaymentCustomer()"
                >
                  {{ paymentPointState.loading ? "조회 중..." : "조회" }}
                </button>
              </div>
            </div>

            <div class="payment-edit-row points-phone-row">
              <input
                :value="paymentModalState.customerPhone"
                type="tel"
                inputmode="numeric"
                maxlength="13"
                placeholder="고객 전화번호 (적립·사용)"
                @input="onPaymentPhoneInput"
                @keyup.enter="lookupPaymentCustomer()"
              />
            </div>

            <p v-if="!paymentPointState.loaded" class="modal-empty-text">
              전화번호를 입력하면 보유 포인트를 조회할 수 있어요. 입력하지
              않으면 포인트 적립은 되지 않아요.
            </p>
            <p
              v-else-if="paymentPointState.customerId"
              class="modal-empty-text"
            >
              {{ paymentPointState.name || "고객" }} · 보유
              {{ formatPrice(paymentPointState.balance) }}P
            </p>
            <p v-else class="modal-empty-text">
              처음 방문한 고객이에요. 결제하면 포인트가 적립돼요.
            </p>

            <p
              v-if="paymentPointState.expiringSoon.length > 0"
              class="modal-empty-text points-expiring-text"
            >
              곧 소멸:
              <template
                v-for="(lot, index) in paymentPointState.expiringSoon"
                :key="`expiring-${index}`"
              >
                <span v-if="index > 0"> · </span>
                {{ formatPrice(lot.points) }}P ({{
                  formatPointDate(lot.expiresAt)
                }})
              </template>
            </p>

            <div
              v-if="paymentPointState.loaded && paymentPointState.balance > 0"
              class="payment-edit-row points-use-row"
            >
              <input
                v-model.number="paymentPointInput"
                type="number"
                min="0"
                step="1000"
                placeholder="사용할 포인트"
                :disabled="Boolean(paymentPointsBlockedReason)"
              />
              <button
                type="button"
                class="quick-button"
                :disabled="paymentMaxUsablePoints <= 0"
                @click="applyMaxPaymentPoints"
              >
                최대
              </button>
            </div>

            <p v-if="paymentPointsBlockedReason" class="modal-empty-text">
              {{ paymentPointsBlockedReason }}
            </p>
            <p v-else-if="paymentPointsUsed > 0" class="modal-empty-text">
              {{ formatPrice(paymentPointsUsed) }}P 사용 · 결제 금액에서
              차감돼요.
            </p>
            <p
              v-else-if="paymentPointState.loaded && paymentMaxUsablePoints > 0"
              class="modal-empty-text"
            >
              최대 {{ formatPrice(paymentMaxUsablePoints) }}P까지 사용할 수
              있어요.
            </p>

            <p
              v-if="
                paymentPointsEarnPreview > 0 &&
                normalizePhoneNumber(paymentModalState.customerPhone).length >=
                  10
              "
              class="modal-empty-text points-earn-text"
            >
              이번 결제로 {{ formatPrice(paymentPointsEarnPreview) }}P 적립 예정
            </p>

            <label
              v-if="
                normalizePhoneNumber(paymentModalState.customerPhone).length >=
                10
              "
              class="consent-check"
            >
              <input
                v-model="paymentModalState.marketingConsent"
                type="checkbox"
              />
              <span>마케팅 수신 동의(이벤트·혜택 안내)</span>
            </label>
          </div>

          <div v-if="paymentDueAmount > 0" class="modal-section">
            <div class="section-title-row">
              <h4>결제 수단별 금액</h4>
              <div class="section-action-row">
                <button
                  type="button"
                  class="quick-button"
                  @click="addPaymentSplit('CARD')"
                >
                  카드 추가
                </button>
                <button
                  type="button"
                  class="quick-button"
                  @click="addPaymentSplit('CASH')"
                >
                  현금 추가
                </button>
                <button
                  type="button"
                  class="quick-button"
                  @click="addPaymentSplit('BANK')"
                >
                  계좌 추가
                </button>
                <button
                  type="button"
                  class="quick-button"
                  :disabled="paymentUsablePasses.length === 0"
                  @click="addPrepaidPaymentSplit"
                >
                  선불권 추가
                </button>
                <button
                  type="button"
                  class="quick-button"
                  @click="addGiftPaymentSplit"
                >
                  기프티콘 추가
                </button>
              </div>
            </div>

            <p
              v-if="
                paymentPrepaidState.loaded && paymentUsablePasses.length === 0
              "
              class="modal-empty-text"
            >
              사용할 수 있는 선불권이 없어요.
            </p>

            <div class="payment-edit-list">
              <div
                v-for="split in paymentModalState.paymentSplits"
                :key="split.id"
                class="payment-edit-row split-row"
              >
                <select v-model="split.method">
                  <option
                    v-for="option in paymentMethodOptions"
                    :key="option.value"
                    :value="option.value"
                  >
                    {{ option.label }}
                  </option>
                </select>
                <select
                  v-if="split.method === 'PREPAID'"
                  v-model="split.prepaidPassId"
                  class="split-pass-select"
                  @change="onPrepaidPassChange(split)"
                >
                  <option value="">선불권 선택</option>
                  <option
                    v-for="pass in paymentPrepaidState.passes"
                    :key="pass.id"
                    :value="pass.id"
                    :disabled="!pass.usable"
                  >
                    {{ prepaidPassLabel(pass) }}
                  </option>
                </select>
                <template v-else-if="split.method === 'GIFT_CERT'">
                  <input
                    v-model.trim="split.giftCode"
                    type="text"
                    maxlength="20"
                    placeholder="기프티콘 코드"
                    @change="onGiftCodeChange(split)"
                  />
                  <button
                    type="button"
                    class="quick-button"
                    @click="onGiftCodeChange(split)"
                  >
                    확인
                  </button>
                </template>
                <input
                  v-else
                  v-model.trim="split.payerLabel"
                  type="text"
                  maxlength="24"
                  placeholder="결제자 (선택)"
                />
                <input
                  v-model.number="split.amount"
                  type="number"
                  min="0"
                  placeholder="결제 금액"
                />
                <button
                  type="button"
                  class="quick-button"
                  @click="fillPaymentSplitRemaining(split)"
                >
                  남은 금액
                </button>
                <button
                  type="button"
                  class="danger-small-button"
                  :disabled="paymentModalState.paymentSplits.length <= 1"
                  @click="removePaymentSplit(split.id)"
                >
                  삭제
                </button>
                <input
                  v-if="
                    split.method !== 'PREPAID' && split.method !== 'GIFT_CERT'
                  "
                  v-model.trim="split.approvalNo"
                  type="text"
                  class="split-approval-input"
                  maxlength="30"
                  placeholder="승인번호 (선택 · 비우면 내부 결제번호 표시)"
                />
              </div>
            </div>

            <p v-if="paymentPrepaidUseSummary" class="modal-empty-text">
              {{ paymentPrepaidUseSummary }}
            </p>

            <div
              v-if="paymentGiftRows.length > 0"
              class="payment-gift-state-list"
            >
              <p
                v-for="row in paymentGiftRows"
                :key="row.splitId"
                class="modal-empty-text"
                :class="{ warning: !!row.warning }"
              >
                {{ row.text }}
              </p>
            </div>

            <div class="payment-balance-box">
              <div>
                <span>입력 합계</span>
                <strong>{{ formatPrice(paymentSplitTotal) }}원</strong>
              </div>
              <div :class="{ warning: paymentRemainingAmount !== 0 }">
                <span>남은 금액</span>
                <strong>{{ formatPrice(paymentRemainingAmount) }}원</strong>
              </div>
            </div>

            <p v-if="paymentRemainingAmount > 0" class="modal-empty-text">
              남은 금액을 비워두고 결제하면 일부 결제로 처리되고 주문서는 열린
              상태로 유지돼요.
            </p>
          </div>

          <div v-else class="modal-section">
            <p class="modal-empty-text">
              할인·포인트 적용으로 결제할 금액이 없어요. 결제 완료 처리하면 0원
              결제로 주문서가 마감돼요.
            </p>
          </div>

          <div class="modal-section">
            <div class="section-title-row">
              <h4>영수증</h4>
            </div>

            <div class="receipt-method-options">
              <label
                class="receipt-method-option"
                :class="{ active: paymentModalState.receiptMethod === 'PAPER' }"
              >
                <input
                  v-model="paymentModalState.receiptMethod"
                  type="radio"
                  value="PAPER"
                />
                <span>종이 영수증</span>
              </label>
              <label
                class="receipt-method-option"
                :class="{
                  active: paymentModalState.receiptMethod === 'ELECTRONIC',
                }"
              >
                <input
                  v-model="paymentModalState.receiptMethod"
                  type="radio"
                  value="ELECTRONIC"
                />
                <span>전자 영수증</span>
              </label>
            </div>

            <div
              v-if="paymentModalState.receiptMethod === 'ELECTRONIC'"
              class="electronic-receipt-fields"
            >
              <input
                v-model.trim="paymentModalState.receiptPhone"
                type="tel"
                inputmode="numeric"
                maxlength="13"
                placeholder="영수증 받을 휴대폰 번호"
              />
              <p class="modal-empty-text">
                결제 완료 후 영수증 이미지를 MMS로 발송해요.
              </p>
            </div>
          </div>

          <button type="button" class="confirm-button" @click="completePayment">
            {{
              paymentDueAmount <= 0
                ? "0원 결제 완료 처리"
                : paymentRemainingAmount > 0
                ? "일부 결제 처리"
                : "결제 완료 처리"
            }}
          </button>
        </div>
      </div>
    </transition>

    <!-- 결제 완료 확인 모달 -->
    <transition name="fade">
      <div
        v-if="paymentCompleteModalState.isOpen"
        class="modal-overlay"
        @click.self="closePaymentCompleteModal"
      >
        <div class="modal-card payment-complete-modal">
          <div class="payment-complete-icon">
            {{ paymentCompleteModalState.isPartial ? "💳" : "✅" }}
          </div>

          <div class="modal-head center">
            <div>
              <h3>
                {{
                  paymentCompleteModalState.isPartial
                    ? "일부 결제가 접수되었어요"
                    : "결제가 완료되었어요"
                }}
              </h3>
              <p>{{ paymentCompleteModalState.displayName }}</p>
            </div>
          </div>

          <div class="modal-section">
            <div class="modal-info-row">
              <span>결제 수단</span>
              <strong>
                {{
                  convertPaymentMethodText(
                    paymentCompleteModalState.paymentMethod
                  )
                }}
              </strong>
            </div>
            <div class="modal-info-row">
              <span>주문 금액</span>
              <strong
                >{{
                  formatPrice(paymentCompleteModalState.originalAmount)
                }}원</strong
              >
            </div>
            <div class="modal-info-row">
              <span>할인 합계</span>
              <strong
                >-{{
                  formatPrice(paymentCompleteModalState.discountTotal)
                }}원</strong
              >
            </div>
            <div
              v-if="paymentCompleteModalState.couponDiscountTotal > 0"
              class="modal-info-row"
            >
              <span>쿠폰 할인</span>
              <strong
                >-{{
                  formatPrice(paymentCompleteModalState.couponDiscountTotal)
                }}원</strong
              >
            </div>
            <div class="modal-info-row">
              <span>이번 결제 금액</span>
              <strong
                >{{ formatPrice(paymentCompleteModalState.amount) }}원</strong
              >
            </div>
            <div
              v-if="paymentCompleteModalState.pointsUsed > 0"
              class="modal-info-row"
            >
              <span>사용 포인트</span>
              <strong
                >-{{
                  formatPrice(paymentCompleteModalState.pointsUsed)
                }}P</strong
              >
            </div>
            <div
              v-if="paymentCompleteModalState.pointsEarned > 0"
              class="modal-info-row"
            >
              <span>적립 포인트</span>
              <strong
                >+{{
                  formatPrice(paymentCompleteModalState.pointsEarned)
                }}P</strong
              >
            </div>
            <div
              v-if="paymentCompleteModalState.pointsBalance !== null"
              class="modal-info-row"
            >
              <span>남은 포인트</span>
              <strong
                >{{
                  formatPrice(paymentCompleteModalState.pointsBalance)
                }}P</strong
              >
            </div>
            <div
              v-if="paymentCompleteModalState.isPartial"
              class="modal-info-row"
            >
              <span>남은 금액</span>
              <strong
                >{{
                  formatPrice(paymentCompleteModalState.remainingAmount)
                }}원</strong
              >
            </div>
          </div>

          <p
            v-if="paymentCompleteModalState.receiptNotice"
            class="modal-empty-text"
          >
            {{ paymentCompleteModalState.receiptNotice }}
          </p>

          <div
            v-if="paymentCompleteModalState.receiptMethod === 'ELECTRONIC'"
            class="modal-section"
          >
            <h4>전자 영수증</h4>
            <div class="modal-info-row">
              <span>받는 번호</span>
              <strong>{{ paymentCompleteModalState.receiptPhone }}</strong>
            </div>
            <div class="modal-info-row">
              <span>발송 상태</span>
              <strong>
                {{ electronicReceiptStatusLabel }}
              </strong>
            </div>
            <p
              v-if="paymentCompleteModalState.electronicReceipt?.dryRun"
              class="modal-empty-text"
            >
              테스트 발송 모드로 처리되었어요. 실제 문자는 발송되지 않았어요.
            </p>
            <p
              v-if="paymentCompleteModalState.electronicReceipt?.error"
              class="modal-empty-text warning"
            >
              {{ paymentCompleteModalState.electronicReceipt.error }}
            </p>
            <button
              v-if="
                paymentCompleteModalState.electronicReceipt?.deliveryStatus ===
                  'FAILED' &&
                !paymentCompleteModalState.electronicReceipt?.sending
              "
              type="button"
              class="quick-button"
              @click="retryElectronicReceipt"
            >
              전자 영수증 다시 보내기
            </button>
          </div>

          <div
            v-if="paymentCompleteModalState.paymentSplits.length > 0"
            class="modal-section"
          >
            <h4>결제 상세</h4>
            <div class="payment-complete-split-list">
              <div
                v-for="(
                  split, index
                ) in paymentCompleteModalState.paymentSplits"
                :key="`complete-split-${index}`"
                class="modal-info-row"
              >
                <span>
                  {{ convertPaymentMethodText(split.method) }}
                  <template v-if="split.payerLabel">
                    · {{ split.payerLabel }}
                  </template>
                </span>
                <strong>{{ formatPrice(split.amount) }}원</strong>
              </div>
            </div>
          </div>

          <button
            type="button"
            class="confirm-button"
            @click="closePaymentCompleteModal"
          >
            확인
          </button>
        </div>
      </div>
    </transition>

    <!-- 수동 상품 추가 모달 -->
    <transition name="fade">
      <div
        v-if="manualAddModalState.isOpen"
        class="modal-overlay"
        @click.self="closeManualAddModal"
      >
        <div class="modal-card manual-add-modal">
          <div class="modal-head">
            <div>
              <h3>상품 임의 추가</h3>
              <p>
                {{ manualAddModalState.displayName }} /
                {{ manualAddModalState.orderSheetId }}
              </p>
            </div>
            <button
              type="button"
              class="close-button"
              @click="closeManualAddModal"
            >
              ✕
            </button>
          </div>

          <div class="manual-add-layout">
            <div class="manual-product-panel">
              <div class="manual-custom-product">
                <div class="manual-custom-product-head">
                  <strong>커스텀 메뉴</strong>
                  <span>메뉴에 없는 상품</span>
                </div>

                <div class="manual-custom-product-form">
                  <input
                    v-model.number="manualAddModalState.customPrice"
                    type="number"
                    min="1"
                    step="1"
                    inputmode="numeric"
                    placeholder="금액 입력"
                    @keyup.enter="addManualCustomProduct"
                  />
                  <button
                    type="button"
                    class="quick-button"
                    @click="addManualCustomProduct"
                  >
                    추가
                  </button>
                </div>
              </div>

              <div class="manual-search-box">
                <input
                  v-model.trim="manualAddModalState.keyword"
                  type="text"
                  placeholder="상품명을 검색해주세요"
                />
              </div>

              <div class="category-filter-scroll">
                <button
                  v-for="category in categoryFilterList"
                  :key="`manual-${category.id}`"
                  type="button"
                  class="category-filter-button"
                  :class="{
                    active: manualAddModalState.categoryId === category.id,
                  }"
                  @click="manualAddModalState.categoryId = category.id"
                >
                  {{ category.name }}
                </button>
              </div>

              <div class="manual-product-list">
                <button
                  v-for="product in manualFilteredProductList"
                  :key="product.id"
                  type="button"
                  class="manual-product-button"
                  @click="selectManualProduct(product)"
                >
                  <div>
                    <strong>{{ product.productName }}</strong>
                    <p>{{ formatPrice(Number(product.basePrice || 0)) }}원</p>
                  </div>
                  <span v-if="product.optionGroups?.length > 0">옵션</span>
                </button>
              </div>
            </div>

            <div class="manual-cart-panel">
              <h4>추가 예정 상품</h4>

              <div
                v-if="manualAddModalState.cartItems.length === 0"
                class="empty-box compact"
              >
                <p>추가할 상품을 선택해주세요.</p>
              </div>

              <div v-else class="manual-cart-list">
                <div
                  v-for="item in manualAddModalState.cartItems"
                  :key="item.cartItemKey || item.cartItemId"
                  class="manual-cart-row"
                >
                  <div class="manual-cart-body">
                    <strong>{{ item.productName }}</strong>

                    <div
                      v-if="
                        item.selectedOptions && item.selectedOptions.length > 0
                      "
                      class="manual-cart-option-list"
                    >
                      <div
                        v-for="(option, optionIndex) in item.selectedOptions"
                        :key="`${item.cartItemKey}-${optionIndex}`"
                        class="manual-cart-option-row"
                      >
                        <span>{{ option.groupName }}</span>
                        <span>{{ option.optionName }}</span>
                        <span>
                          {{
                            Number(option.additionalPrice || 0) > 0
                              ? `+${formatPrice(option.additionalPrice)}원`
                              : "+0원"
                          }}
                        </span>
                      </div>
                    </div>

                    <p>
                      {{ formatPrice(manualUnitPriceOf(item)) }}원 ×
                      {{ item.quantity }}개
                    </p>
                  </div>

                  <div class="manual-cart-actions">
                    <button
                      type="button"
                      @click="
                        decreaseManualCartQuantity(
                          item.cartItemKey || item.cartItemId
                        )
                      "
                    >
                      -
                    </button>
                    <span>{{ item.quantity }}</span>
                    <button
                      type="button"
                      @click="
                        increaseManualCartQuantity(
                          item.cartItemKey || item.cartItemId
                        )
                      "
                    >
                      +
                    </button>
                    <button
                      type="button"
                      class="danger"
                      @click="
                        removeManualCartItem(
                          item.cartItemKey || item.cartItemId
                        )
                      "
                    >
                      삭제
                    </button>
                  </div>
                </div>
              </div>

              <div class="manual-cart-footer">
                <div class="manual-cart-total">
                  <span>{{ manualCartTotalCount }}개</span>
                  <strong>{{ formatPrice(manualCartTotalAmount) }}원</strong>
                </div>

                <button
                  type="button"
                  class="confirm-button"
                  :disabled="manualAddModalState.cartItems.length === 0"
                  @click="submitManualAddOrder"
                >
                  추가 완료
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </transition>

    <!-- 수동 옵션 선택 모달 -->
    <transition name="fade">
      <div
        v-if="manualOptionModalState.isOpen"
        class="modal-overlay"
        @click.self="closeManualOptionModal"
      >
        <div class="modal-card manual-option-modal">
          <div class="modal-head">
            <div>
              <h3>{{ manualOptionModalState.product?.productName }}</h3>
              <p>{{ manualOptionModalState.displayName }}</p>
            </div>
            <button
              type="button"
              class="close-button"
              @click="closeManualOptionModal"
            >
              ✕
            </button>
          </div>

          <div class="modal-section">
            <div class="modal-info-row">
              <span>기본 가격</span>
              <strong> {{ formatPrice(manualSheetBasePrice) }}원 </strong>
            </div>
          </div>

          <div
            v-for="group in manualSortedOptionGroups"
            :key="group.groupId"
            class="manual-option-group"
          >
            <div class="manual-option-group-head">
              <div>
                <h4>{{ group.groupName }}</h4>
                <p>
                  {{
                    group.isRequired
                      ? `필수 · 최소 ${group.minSelectCount}개`
                      : `선택 · 최대 ${group.maxSelectCount}개`
                  }}
                </p>
              </div>
              <span class="status-badge">
                {{ group.isMultiple ? "다중선택" : "단일선택" }}
              </span>
            </div>

            <div class="manual-option-button-list">
              <button
                v-for="option in getActiveOptions(group)"
                :key="option.optionId"
                type="button"
                class="manual-option-button"
                :class="{
                  selected: isManualOptionSelected(
                    group.groupId,
                    option.optionId
                  ),
                  soldout: option.isSoldOut,
                }"
                :disabled="option.isSoldOut"
                @click="toggleManualOption(group, option)"
              >
                <div>
                  <strong>{{ option.optionName }}</strong>
                  <p>
                    {{
                      Number(option.additionalPrice || 0) > 0
                        ? `+${formatPrice(option.additionalPrice)}원`
                        : "추가금액 없음"
                    }}
                  </p>
                </div>
              </button>
            </div>
          </div>

          <div
            v-if="manualOptionModalState.validationMessage"
            class="option-error-box"
          >
            {{ manualOptionModalState.validationMessage }}
          </div>

          <div class="manual-option-footer">
            <div class="quantity-controller">
              <button type="button" @click="decreaseManualOptionQuantity">
                -
              </button>
              <span>{{ manualOptionModalState.quantity }}</span>
              <button type="button" @click="increaseManualOptionQuantity">
                +
              </button>
            </div>

            <div class="manual-option-total">
              <span>총 금액</span>
              <strong>{{ formatPrice(manualOptionTotalPrice) }}원</strong>
            </div>

            <button
              type="button"
              class="confirm-button"
              @click="addManualOptionProductToCart"
            >
              담기
            </button>
          </div>
        </div>
      </div>
    </transition>

    <PrepaidSellModal
      :open="prepaidSellModalOpen"
      :default-phone="paymentModalState.customerPhone"
      @close="prepaidSellModalOpen = false"
    />

    <GiftSellModal
      :open="giftSellModalOpen"
      @close="giftSellModalOpen = false"
    />

    <div
      v-if="electronicReceiptRenderPayload"
      class="electronic-receipt-render-host"
      aria-hidden="true"
    >
      <div ref="electronicReceiptRef" style="display: inline-block">
        <ElectronicReceipt :payload="electronicReceiptRenderPayload" />
      </div>
    </div>
  </div>
</template>

<script setup>
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from "vue";
import { useRouter } from "vue-router";
import { getBusinessDayStart } from "@/lib/businessDay";
import {
  fetchList,
  insertRow,
  newId,
  nowIso,
  subscribeTable,
  toTime,
  updateRow,
} from "@/lib/supabase";
import { runGlobalBusy } from "@/lib/globalBusy";
import {
  completeOrderSheetPayment,
  finalizeOrderSheetCleanup,
  getOrCreateOpenOrderSheet,
  getTableNicknameErrorMessage,
  normalizeTableNumber,
  updateOrderSheetNickname,
} from "@/lib/orderSheet";
import { recalculateOrderSheetTotals } from "@/lib/orderSheetTotals";
import {
  fetchUsableCoupons,
  getPaymentMethodLabel,
  PAYMENT_METHOD_OPTIONS as paymentMethodOptions,
} from "@/lib/payments";
import {
  DEFAULT_POINT_RULES,
  fetchCustomerPoints,
  fetchPointRules,
  formatPhoneInput,
  formatPointDate,
  maxUsablePoints,
  normalizePhoneNumber,
} from "@/lib/points";
import {
  computePassMaxUsable,
  fetchCustomerPrepaidPasses,
  formatPrepaidDate,
} from "@/lib/prepaid";
import {
  computeGiftUsable,
  formatGiftWon,
  lookupGiftCode,
  normalizeGiftCodeInput,
} from "@/lib/gifts";
import {
  isDemographicOrderSheetTag,
  normalizeOrderSheetTags,
} from "@/lib/orderSheetTags";
import {
  runLegacyTableNumberCleanup,
  scanLegacyTableNumbers,
} from "@/lib/tableNumberCleanup";
import {
  fetchTableMaster,
  subscribeTableMaster,
  tableLabelOf,
  zoneLabel,
} from "@/lib/tableMaster";
import { hasPermission, staffLogout, staffAuthState } from "@/lib/staffAuth.js";
import {
  ALERT_KINDS,
  alertKindOf,
  alertSmsTypeOf,
  composeAlertText,
  fetchAlertRecipients,
  MAX_ALERT_MESSAGE,
  sendAlert,
} from "@/lib/alerts";
import PrepaidSellModal from "@/components/tablet/PrepaidSellModal.vue";
import GiftSellModal from "@/components/tablet/GiftSellModal.vue";
import ElectronicReceipt from "@/components/receipt/ElectronicReceipt.vue";
import { renderReceiptImage } from "@/lib/receiptImage";
import {
  isValidMobilePhone,
  normalizeReceiptPhone,
  sendElectronicReceipt,
} from "@/lib/paymentReceipts";
import {
  QUEST_CLAIM_STATUS_LABELS,
  deliverQuestClaim,
  fetchQuestClaims,
  formatQuestTime,
  rejectQuestClaim,
} from "@/lib/quests.js";
import {
  cancelPayDisplayRequest,
  fetchPayDisplayRequests,
  getPayDisplayCashReceiptTypeLabel,
  sendPayDisplayRequest,
} from "@/lib/payDisplay";

const router = useRouter();

async function handleStaffLogout() {
  await staffLogout();
  await router.replace("/staff/login");
}

const activeTab = ref("tables");

// 선불권 판매(발급) 모달 — 태블릿 상단 버튼에서 엽니다.
const prepaidSellModalOpen = ref(false);

// 기프티콘 판매(발급) 모달 — 태블릿 상단 버튼에서 엽니다.
const giftSellModalOpen = ref(false);

const selectedTable = ref(null);
const recipeModalProduct = ref(null);

const paymentModalState = ref({
  isOpen: false,
  orderSheetId: "",
  tableNumber: "",
  displayName: "",
  paymentMethod: "CARD",
  amount: 0,
  paidAmount: 0,
  discounts: [],
  paymentSplits: [],
  customerPhone: "",
  customerName: "",
  marketingConsent: false,
  receiptMethod: "PAPER",
  receiptPhone: "",
});

const paymentCompleteModalState = ref({
  isOpen: false,
  displayName: "",
  paymentMethod: "",
  amount: 0,
  originalAmount: 0,
  discountTotal: 0,
  alreadyPaidAmount: 0,
  isPartial: false,
  remainingAmount: 0,
  paymentSplits: [],
  pointsUsed: 0,
  pointsEarned: 0,
  pointsBalance: null,
  customerPhone: "",
  couponDiscountTotal: 0,
  couponTitles: [],
  receiptMethod: "PAPER",
  receiptPhone: "",
  receiptNotice: "",
  electronicReceipt: null,
});

const electronicReceiptRef = ref(null);
const electronicReceiptRenderPayload = ref(null);

const electronicReceiptStatusLabel = computed(() => {
  const receipt = paymentCompleteModalState.value.electronicReceipt;

  if (!receipt) return "대기";
  if (receipt.sending || receipt.deliveryStatus === "SENDING") {
    return "발송 중";
  }
  if (receipt.deliveryStatus === "SENT") return "발송 완료";
  if (receipt.deliveryStatus === "FAILED") return "발송 실패";

  return "발송 준비";
});

// 포인트는 직원이 고객 전화번호로 조회해서 적용합니다.
const paymentPointRules = ref({ ...DEFAULT_POINT_RULES });
const paymentPointInput = ref(0);
const paymentPointState = ref({
  loading: false,
  loaded: false,
  customerId: "",
  balance: 0,
  name: "",
  phone: "",
  expiringSoon: [],
});

// 재방문 쿠폰 — 전화번호 조회 시 사용 가능한 쿠폰을 함께 받아 옵니다.
const paymentCouponState = ref({
  loading: false,
  loaded: false,
  coupons: [],
});
const paymentCouponIds = ref([]);

// 선불권 — 전화번호 조회 시 보유 선불권을 함께 받아 옵니다.
const paymentPrepaidState = ref({
  loading: false,
  loaded: false,
  passes: [],
});

const orderSheetTagPresets = [
  "블로그체험단",
  "릴스체험단",
  "클립체험단",
  "워크인",
  "첫방문",
  "재방문",
  "지인",
  "진상",
];

const orderSheetTagModalState = ref({
  isOpen: false,
  orderSheetId: "",
  displayName: "",
  tags: [],
  customTag: "",
  isSaving: false,
});

const tableNicknameModalState = ref({
  isOpen: false,
  orderSheetId: "",
  displayName: "",
  nickname: "",
  isSaving: false,
});

const tableNicknameModalError = computed(() => {
  if (!tableNicknameModalState.value.isOpen) return "";

  return getTableNicknameErrorMessage(tableNicknameModalState.value.nickname);
});

// P17 — 테이블 상세에서 바로 보내는 직원 업무 알림(문자).
const tableAlertModalState = ref({
  isOpen: false,
  tableNumber: "",
  tableLabel: "",
  nickname: "",
  kind: "COMPLAINT",
  message: "",
  recipientIds: [],
  recipients: [],
  isLoadingRecipients: false,
  isSending: false,
  error: "",
});

const canSendStaffAlert = computed(() => hasPermission("alert.send"));

const tableAlertAllSelected = computed(() => {
  const selectable = tableAlertModalState.value.recipients.filter(
    (person) => person.hasPhone
  );

  return (
    selectable.length > 0 &&
    selectable.every((person) =>
      tableAlertModalState.value.recipientIds.includes(person.id)
    )
  );
});

const tableAlertPreviewText = computed(() =>
  composeAlertText({
    kind: tableAlertModalState.value.kind,
    tableNumber: tableAlertModalState.value.tableNumber,
    nickname: tableAlertModalState.value.nickname,
    message: tableAlertModalState.value.message,
    senderName: staffAuthState.employee?.name || "",
  })
);

const tableAlertSmsType = computed(() =>
  alertSmsTypeOf(tableAlertPreviewText.value)
);

const tableAlertCanSend = computed(() => {
  const state = tableAlertModalState.value;

  return (
    !state.isSending &&
    state.message.trim().length >= 2 &&
    state.recipientIds.length > 0
  );
});

const manualAddModalState = ref({
  isOpen: false,
  orderSheetId: "",
  tableNumber: "",
  displayName: "",
  cartItems: [],
  keyword: "",
  categoryId: "all",
  customPrice: "",
});

const manualOptionModalState = ref({
  isOpen: false,
  product: null,
  orderSheetId: "",
  tableNumber: "",
  displayName: "",
  selectedOptionMap: {},
  quantity: 1,
  validationMessage: "",
});

const tabList = computed(() => {
  const tabs = [
    { key: "tables", label: "테이블" },
    { key: "orders", label: "주문" },
    { key: "recipes", label: "레시피" },
  ];

  if (hasPermission("quest.redeem")) {
    tabs.push({ key: "quests", label: "퀘스트" });
  }

  return tabs;
});

const isTableNumberCleanupScanning = ref(false);
const isTableNumberCleanupRunning = ref(false);
const tableNumberCleanupScan = ref(null);
const tableNumberCleanupResult = ref(null);
const tableNumberCleanupProgress = ref("");

const tableNumberCleanupSuccessCount = computed(() =>
  (tableNumberCleanupResult.value?.updated || []).reduce(
    (acc, item) => acc + item.count,
    0
  )
);

const isLoadingOrderSheets = ref(true);
const isLoadingOrders = ref(true);
const isLoadingProducts = ref(true);

const orderSheetList = ref([]);
const orderList = ref([]);
const categoryList = ref([]);
const productList = ref([]);

const orderSoundSrc = "/audio/order-request.mp3"; // 나중에 경로 수정 가능
const paymentSoundSrc = "/audio/payment-request.mp3"; // 나중에 경로 수정 가능

let previousOrderIds = new Set();

let unsubscribeOrderSheets = null;
let unsubscribeTableMaster = null;

const tableMasterList = ref([]);
let unsubscribeOrders = null;
let unsubscribeCategories = null;
let unsubscribeProducts = null;

// 손님 결제 태블릿(P24) — 계산서 요청 목록.
const payDisplayRequests = ref([]);
const payDisplayRequestBusy = ref(false);
const payDisplayRequestError = ref("");
let payDisplayAppliedRequestId = "";
let pendingAutoSend = null;
let seenPayDisplaySelectedIds = new Set();
let hasLoadedPayDisplayRequests = false;
let unsubscribePayDisplayRequests = null;

const questClaims = ref([]);
const questClaimSummary = ref({ pending: 0, delivered: 0, rejected: 0 });
const isLoadingQuestClaims = ref(false);
const questClaimError = ref("");
const questClaimBusyId = ref("");
let questClaimPollTimer = null;

const canRedeemQuest = computed(() => hasPermission("quest.redeem"));

const pendingQuestClaims = computed(() =>
  questClaims.value.filter((claim) => claim.status === "PENDING")
);

const resolvedQuestClaims = computed(() =>
  questClaims.value.filter((claim) => claim.status !== "PENDING")
);

function questTableLabel(claim) {
  const number = String(claim?.tableNumber || "").trim();

  return number ? `${number}번 테이블` : "테이블 미지정";
}

async function loadQuestClaims({ silent = false } = {}) {
  if (!canRedeemQuest.value) {
    questClaims.value = [];
    questClaimSummary.value = { pending: 0, delivered: 0, rejected: 0 };
    return;
  }

  if (!silent) {
    isLoadingQuestClaims.value = true;
  }

  try {
    const result = await fetchQuestClaims();

    questClaims.value = Array.isArray(result?.claims) ? result.claims : [];
    questClaimSummary.value = result?.summary || {
      pending: 0,
      delivered: 0,
      rejected: 0,
    };
    questClaimError.value = "";
  } catch (error) {
    console.error("퀘스트 요청 조회 실패:", error);

    if (!silent) {
      questClaimError.value =
        error?.message || "퀘스트 요청을 불러오지 못했어요.";
    }
  } finally {
    isLoadingQuestClaims.value = false;
  }
}

function stopQuestClaimPolling() {
  if (questClaimPollTimer) {
    clearInterval(questClaimPollTimer);
    questClaimPollTimer = null;
  }
}

function startQuestClaimPolling() {
  stopQuestClaimPolling();

  if (!canRedeemQuest.value) {
    return;
  }

  // SSE 연결을 더 늘리지 않고, 퀘스트 탭을 보는 동안만 짧게 폴링합니다.
  questClaimPollTimer = setInterval(() => {
    if (document.visibilityState === "hidden") {
      return;
    }

    if (activeTab.value !== "quests") {
      return;
    }

    loadQuestClaims({ silent: true });
  }, 8000);
}

async function handleDeliverQuestClaim(claim) {
  if (!claim?.id || questClaimBusyId.value) {
    return;
  }

  const confirmed = window.confirm(
    `${questTableLabel(claim)} · ${claim.questTitle}\n보상: ${
      claim.rewardText
    }\n\n보상 지급을 완료 처리할까요?`
  );

  if (!confirmed) {
    return;
  }

  questClaimBusyId.value = claim.id;
  questClaimError.value = "";

  try {
    await deliverQuestClaim(claim.id);
    await loadQuestClaims({ silent: true });
  } catch (error) {
    console.error("퀘스트 지급 처리 실패:", error);
    const message = error?.message || "퀘스트 지급 처리에 실패했어요.";
    await loadQuestClaims({ silent: true });
    questClaimError.value = message;
  } finally {
    questClaimBusyId.value = "";
  }
}

async function handleRejectQuestClaim(claim) {
  if (!claim?.id || questClaimBusyId.value) {
    return;
  }

  const reason = window.prompt(
    `${questTableLabel(
      claim
    )} 퀘스트 요청을 거절할 사유를 입력해 주세요. (비워도 됩니다)`,
    ""
  );

  if (reason === null) {
    return;
  }

  questClaimBusyId.value = claim.id;
  questClaimError.value = "";

  try {
    await rejectQuestClaim(claim.id, reason.trim());
    await loadQuestClaims({ silent: true });
  } catch (error) {
    console.error("퀘스트 거절 처리 실패:", error);
    const message = error?.message || "퀘스트 거절 처리에 실패했어요.";
    await loadQuestClaims({ silent: true });
    questClaimError.value = message;
  } finally {
    questClaimBusyId.value = "";
  }
}

watch(activeTab, (tab) => {
  if (tab === "quests") {
    loadQuestClaims();
    startQuestClaimPolling();
  } else {
    stopQuestClaimPolling();
  }
});

const recipeKeyword = ref("");
const selectedRecipeCategory = ref("all");

const currentDateText = computed(() => {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${year}.${month}.${day}`;
});

function buildLatestSheetMap() {
  const latestMap = new Map();

  [...orderSheetList.value]
    .sort((a, b) => {
      const aTime = toTime(a.updatedAt);
      const bTime = toTime(b.updatedAt);
      return bTime - aTime;
    })
    .forEach((item) => {
      const tableNumber = normalizeTableNumber(item.tableNumber);
      if (!latestMap.has(tableNumber)) {
        latestMap.set(tableNumber, {
          ...item,
          tableNumber,
          displayName: tableNumber ? `No.${tableNumber}` : item.displayName,
        });
      }
    });

  return latestMap;
}

function decorateSheet(sheet, master) {
  const tableNumber = sheet.tableNumber;

  return {
    ...sheet,
    tableLabel: master ? tableLabelOf(master) : `${tableNumber}번 테이블`,
    locationLabel:
      sheet.locationLabel ||
      (master ? `${zoneLabel(master.zone)} · ${master.seatCapacity}석` : ""),
    zone: master?.zone || "",
    zoneLabel: master ? zoneLabel(master.zone) : "",
    seatCapacity: master?.seatCapacity ?? null,
    isOccupied: true,
  };
}

// 마스터(bar_tables)가 있으면 빈 테이블까지 전부 보여주고,
// 아직 마스터가 없는 예전 DB 라면 기존처럼 주문서 기준으로만 그립니다.
const tableLayoutList = computed(() => {
  const latestMap = buildLatestSheetMap();
  const masterList = tableMasterList.value;

  if (masterList.length === 0) {
    return [...latestMap.values()]
      .sort((a, b) => Number(a.tableNumber || 0) - Number(b.tableNumber || 0))
      .map((item) => ({
        ...item,
        tableLabel: `${item.tableNumber}번 테이블`,
        locationLabel: item.locationLabel || `테이블 ${item.tableNumber}`,
        isOccupied: true,
      }));
  }

  return masterList
    .filter((master) => {
      const key = normalizeTableNumber(master.tableNumber);

      // 손님이 앉아 있는 테이블은 비활성으로 바꿔도 숨기지 않습니다.
      return master.isActive !== false || latestMap.has(key);
    })
    .map((master) => {
      const sheet = latestMap.get(normalizeTableNumber(master.tableNumber));

      if (sheet) {
        return decorateSheet(sheet, master);
      }

      return {
        orderSheetId: "",
        tableNumber: normalizeTableNumber(master.tableNumber),
        tableLabel: tableLabelOf(master),
        locationLabel: `${zoneLabel(master.zone)} · ${master.seatCapacity}석`,
        zone: master.zone,
        zoneLabel: zoneLabel(master.zone),
        seatCapacity: master.seatCapacity,
        tableNickname: "",
        status: "",
        paymentStatus: "",
        totalAmount: 0,
        internalTags: [],
        latestOrderItemsPreview: [],
        isOccupied: false,
      };
    });
});

const recipeProductList = computed(() => {
  return [...productList.value]
    .filter((item) => item.isActive !== false)
    .sort((a, b) => Number(a.sortOrder ?? 0) - Number(b.sortOrder ?? 0));
});

const categoryFilterList = computed(() => {
  return categoryList.value
    .filter((item) => item.isActive !== false)
    .sort((a, b) => Number(a.sortOrder ?? 0) - Number(b.sortOrder ?? 0))
    .map((item) => ({
      id: item.id,
      name: item.name || "이름 없음",
    }));
});

function firstCategoryId() {
  return categoryFilterList.value[0]?.id || "all";
}

function syncSelectedRecipeCategory() {
  if (
    !categoryFilterList.value.some(
      (item) => item.id === selectedRecipeCategory.value
    )
  ) {
    selectedRecipeCategory.value = firstCategoryId();
  }
}

const filteredRecipeProductList = computed(() => {
  const keyword = String(recipeKeyword.value || "")
    .trim()
    .toLowerCase();

  return recipeProductList.value.filter((item) => {
    const matchCategory =
      selectedRecipeCategory.value === "all" ||
      getProductCategoryIds(item).includes(selectedRecipeCategory.value);

    if (!matchCategory) return false;
    if (!keyword) return true;

    return (
      String(item.productName || "")
        .toLowerCase()
        .includes(keyword) ||
      String(item.subtitle || "")
        .toLowerCase()
        .includes(keyword) ||
      String(item.description || "")
        .toLowerCase()
        .includes(keyword)
    );
  });
});

const filteredOrderList = computed(() => {
  return orderList.value.filter((order) => {
    const status = String(order.status || "");
    return status === "REQUESTED";
  });
});

const selectedTableOrders = computed(() => {
  const orderSheetId = String(selectedTable.value?.orderSheetId || "").trim();

  if (!orderSheetId) return [];

  return orderList.value
    .filter((order) => {
      if (String(order.orderSheetId || "") !== orderSheetId) return false;
      return String(order.status || "") !== "CANCELLED";
    })
    .sort((a, b) => {
      return (
        (convertToDate(a.createdAt)?.getTime() || 0) -
        (convertToDate(b.createdAt)?.getTime() || 0)
      );
    });
});

const selectedRecipeData = computed(() => {
  if (!recipeModalProduct.value) return null;

  const product = recipeModalProduct.value;
  const recipeInfo = product.recipeInfo || null;

  const normalizeIngredient = (item) => {
    if (typeof item === "string") {
      const text = item.trim();
      if (!text) return { name: "", amount: "" };
      const separator = text.includes(" - ")
        ? " - "
        : text.includes("-")
        ? "-"
        : null;
      if (separator) {
        const [name, amount] = text.split(separator).map((part) => part.trim());
        return { name: name || "", amount: amount || "" };
      }
      return { name: text, amount: "" };
    }

    if (item && typeof item === "object") {
      return {
        name: String(
          item.name || item.ingredient || item.title || item.text || ""
        ).trim(),
        amount: String(item.amount || item.quantity || item.value || "").trim(),
      };
    }

    return { name: String(item || "").trim(), amount: "" };
  };

  const ingredients = Array.isArray(recipeInfo?.ingredients)
    ? recipeInfo.ingredients.map(normalizeIngredient)
    : [];

  const steps = Array.isArray(recipeInfo?.steps)
    ? recipeInfo.steps
        .map((step) => String(step || "").trim())
        .filter((step) => step)
    : [];

  const tips = Array.isArray(recipeInfo?.tips)
    ? recipeInfo.tips
        .map((tip) => String(tip || "").trim())
        .filter((tip) => tip)
    : [];

  const hasStructuredRecipe =
    recipeInfo &&
    (String(recipeInfo.description || "").trim() ||
      ingredients.length > 0 ||
      steps.length > 0 ||
      tips.length > 0);

  return {
    productName: product.productName || "",
    description: String(recipeInfo?.description || "").trim(),
    ingredients,
    steps,
    tips,
    recipeText: String(product.recipeText || "").trim(),
    hasStructuredRecipe,
  };
});

const manualFilteredProductList = computed(() => {
  const keyword = String(manualAddModalState.value.keyword || "")
    .trim()
    .toLowerCase();
  const categoryId = manualAddModalState.value.categoryId || "all";

  return [...productList.value]
    .filter((item) => {
      if (item.isActive === false) return false;
      if (item.isDeleted === true) return false;
      if (item.isSoldOut === true) return false;
      if (Number(item.stock ?? 0) <= 0) return false;
      if (
        categoryId !== "all" &&
        !getProductCategoryIds(item).includes(categoryId)
      ) {
        return false;
      }

      if (!keyword) return true;

      return (
        String(item.productName || "")
          .toLowerCase()
          .includes(keyword) ||
        String(item.subtitle || "")
          .toLowerCase()
          .includes(keyword) ||
        String(item.description || "")
          .toLowerCase()
          .includes(keyword)
      );
    })
    .sort((a, b) => {
      const aOrder = Number(a.sortOrder ?? 0);
      const bOrder = Number(b.sortOrder ?? 0);
      if (aOrder !== bOrder) return aOrder - bOrder;
      return String(a.productName || "").localeCompare(
        String(b.productName || "")
      );
    });
});

const manualCartTotalCount = computed(() => {
  return manualAddModalState.value.cartItems.reduce(
    (acc, item) => acc + Number(item.quantity || 0),
    0
  );
});

const manualCartTotalAmount = computed(() => {
  return manualAddModalState.value.cartItems.reduce(
    (acc, item) => acc + manualUnitPriceOf(item) * Number(item.quantity || 0),
    0
  );
});

function manualUnitPriceOf(item) {
  return Number(item?.unitPrice || 0);
}

const manualSortedOptionGroups = computed(() => {
  if (!manualOptionModalState.value.product?.optionGroups) return [];

  return [...manualOptionModalState.value.product.optionGroups].sort(
    (a, b) => Number(a.sortOrder ?? 0) - Number(b.sortOrder ?? 0)
  );
});

const manualSelectedOptionsFlat = computed(() => {
  const result = [];

  for (const [groupId, options] of Object.entries(
    manualOptionModalState.value.selectedOptionMap || {}
  )) {
    for (const option of options) {
      result.push({
        groupId,
        groupName: option.groupName,
        optionId: option.optionId,
        optionName: option.optionName,
        additionalPrice: Number(option.additionalPrice || 0),
      });
    }
  }

  return result;
});

const manualSheetBasePrice = computed(() =>
  Number(manualOptionModalState.value.product?.basePrice || 0)
);

const manualOptionUnitPrice = computed(() => {
  if (!manualOptionModalState.value.product) return 0;

  const additional = manualSelectedOptionsFlat.value.reduce(
    (acc, item) => acc + Number(item.additionalPrice || 0),
    0
  );

  return manualSheetBasePrice.value + additional;
});

const manualOptionTotalPrice = computed(() => {
  return (
    manualOptionUnitPrice.value *
    Number(manualOptionModalState.value.quantity || 1)
  );
});

const paymentDiscountTotal = computed(() => {
  const originalAmount = Number(paymentModalState.value.amount || 0);

  const discountTotal = paymentModalState.value.discounts.reduce(
    (acc, discount) => {
      const value = Number(discount.value || 0);
      if (value <= 0) return acc;

      if (discount.type === "PERCENT") {
        return acc + Math.floor((originalAmount * Math.min(value, 100)) / 100);
      }

      return acc + value;
    },
    0
  );

  return Math.min(originalAmount, discountTotal);
});

const paymentPayableAmount = computed(() => {
  const originalAmount = Number(paymentModalState.value.amount || 0);
  const totalDiscount =
    paymentDiscountTotal.value + paymentCouponDiscountTotal.value;

  return Math.max(0, originalAmount - Math.min(originalAmount, totalDiscount));
});

// 선택한 쿠폰의 할인 금액 합계. 서버와 동일한 규칙으로 미리 계산해 보여 줍니다.
const paymentCouponDiscountTotal = computed(() =>
  paymentSelectedCoupons.value.reduce(
    (acc, coupon) =>
      acc +
      couponDiscountFor(coupon, Number(paymentModalState.value.amount || 0)),
    0
  )
);

const paymentSelectedCoupons = computed(() =>
  paymentCouponState.value.coupons.filter((coupon) =>
    paymentCouponIds.value.includes(coupon.id)
  )
);

// 서버(coupons.js)와 같은 계산: 정액은 그대로, 정률은 기준 금액의 %(내림).
function couponDiscountFor(coupon, baseAmount) {
  const base = Math.max(0, Number(baseAmount || 0));
  const value = Math.max(0, Number(coupon?.discountValue || 0));

  if (base <= 0 || value <= 0) return 0;

  return coupon?.discountType === "PERCENT"
    ? Math.min(base, Math.floor((base * Math.min(value, 100)) / 100))
    : Math.min(base, value);
}

// 쿠폰은 쿠폰별 최소 결제 금액 조건이 있어 금액에 못 미치면 선택할 수 없습니다.
function isPaymentCouponSelectable(coupon) {
  const minAmount = Number(coupon?.minAmount || 0);

  return (
    Number(paymentModalState.value.amount || 0) >= minAmount &&
    couponDiscountFor(coupon, paymentModalState.value.amount) > 0
  );
}

function togglePaymentCoupon(couponId) {
  const id = String(couponId || "");

  if (!id) return;

  paymentCouponIds.value = paymentCouponIds.value.includes(id)
    ? paymentCouponIds.value.filter((value) => value !== id)
    : [...paymentCouponIds.value, id];
}

function formatCouponDiscount(coupon) {
  const value = Number(coupon?.discountValue || 0);

  return coupon?.discountType === "PERCENT"
    ? `${value}% 할인`
    : `${formatPrice(value)}원 할인`;
}

function formatCouponDate(value) {
  if (!value) return "-";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return "-";

  return date.toLocaleDateString("ko-KR", {
    month: "2-digit",
    day: "2-digit",
  });
}

// 이미 부분 결제된 금액을 빼고, 이번에 받아야 할 금액입니다.
const paymentPointBalance = computed(() =>
  Number(paymentPointState.value.balance || 0)
);

// 이번 결제에 실제로 적용 가능한 포인트(보유 잔액·결제 금액·1,000P 단위 반영).
const paymentMaxUsablePoints = computed(() =>
  maxUsablePoints({
    balance: paymentPointBalance.value,
    paymentAmount: paymentPayableAmount.value,
    rules: paymentPointRules.value,
  })
);

const paymentPointsUsed = computed(() => {
  const requested = Math.floor(Number(paymentPointInput.value || 0));

  if (!Number.isFinite(requested) || requested <= 0) return 0;

  return Math.min(requested, paymentMaxUsablePoints.value);
});

// 포인트 사용 최소 결제 금액(기본 30,000원)을 넘지 않으면 사용할 수 없습니다.
const paymentPointsBlockedReason = computed(() => {
  const rules = paymentPointRules.value;

  if (paymentPointBalance.value <= 0) return "";
  if (paymentPayableAmount.value < Number(rules.redeemMinPayment || 0)) {
    return `포인트는 결제 금액 ${formatPrice(
      rules.redeemMinPayment
    )}원 이상부터 사용할 수 있어요.`;
  }

  if (paymentPointBalance.value < Number(rules.minRedeem || 1000)) {
    return `포인트는 ${formatPrice(
      rules.minRedeem
    )}P 이상 모이면 사용할 수 있어요.`;
  }

  return "";
});

const paymentPointsEarnPreview = computed(() => {
  const rate = Number(paymentPointRules.value.earnRate || 0);
  // 선불권·기프티콘 사용분은 판매 시점에 적립했으므로 적립 예정에서 제외합니다(서버와 동일 규칙).
  const earnable = paymentModalState.value.paymentSplits.reduce(
    (acc, split) => {
      if (split.method === "PREPAID" || split.method === "GIFT_CERT")
        return acc;

      return acc + Number(split.amount || 0);
    },
    0
  );

  return Math.floor(Math.max(0, earnable) * rate);
});

// 선불권 사용 조건(최소 결제 금액·사용 한도)을 판단할 때 쓰는 결제 금액.
// 서버가 쓰는 값과 같게 맞춥니다(할인·포인트 반영 후 금액).
const prepaidPaymentBase = computed(() =>
  Math.max(0, paymentPayableAmount.value - paymentPointsUsed.value)
);

const paymentDueAmount = computed(() => {
  return Math.max(
    0,
    paymentPayableAmount.value -
      paymentPointsUsed.value -
      Number(paymentModalState.value.paidAmount || 0)
  );
});

const paymentSplitTotal = computed(() => {
  return paymentModalState.value.paymentSplits.reduce((acc, split) => {
    return acc + Number(split.amount || 0);
  }, 0);
});

const paymentRemainingAmount = computed(() => {
  return paymentDueAmount.value - paymentSplitTotal.value;
});

const activePaymentRequest = computed(() => {
  if (!paymentModalState.value.isOpen) return null;

  const orderSheetId = String(paymentModalState.value.orderSheetId || "");

  if (!orderSheetId) return null;

  return (
    payDisplayRequests.value.find(
      (item) =>
        String(item.orderSheetId || "") === orderSheetId &&
        (item.status === "SENT" || item.status === "SELECTED")
    ) || null
  );
});

const activePaymentRequestMethodLabel = computed(() => {
  const method = activePaymentRequest.value?.selectedMethods?.[0]?.method || "";
  return method ? getPaymentMethodLabel(method) : "-";
});

function formatPrice(value) {
  return Number(value || 0).toLocaleString("ko-KR");
}

function tableRemainingAmount(table) {
  return Math.max(
    0,
    Number(table?.totalAmount || 0) - Number(table?.paidAmount || 0)
  );
}

function convertToDate(value) {
  const ms = toTime(value);
  return ms ? new Date(ms) : null;
}

function formatDateTime(value) {
  const date = convertToDate(value);
  if (!date) return "-";

  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  const hours = String(date.getHours()).padStart(2, "0");
  const minutes = String(date.getMinutes()).padStart(2, "0");

  return `${month}.${day} ${hours}:${minutes}`;
}

function convertOrderSheetStatusText(status) {
  if (status === "OPEN") return "이용중";
  if (status === "PAID") return "결제완료";
  if (status === "CLOSED") return "마감";
  return status || "알 수 없음";
}

function convertOrderStatusText(status) {
  if (status === "REQUESTED") return "주문접수";
  if (status === "SERVED") return "제공완료";
  if (status === "CANCELLED") return "취소";
  return "알 수 없음";
}

function convertPaymentStatusText(status) {
  if (status === "UNPAID") return "미결제";
  if (status === "PARTIAL") return "부분결제";
  if (status === "COMPLETED") return "결제완료";
  return status || "알 수 없음";
}

function convertPaymentMethodText(method) {
  if (method === "MIXED") return "여러 수단";
  return getPaymentMethodLabel(method);
}

function createPaymentDiscount(type = "AMOUNT") {
  return {
    id: `discount_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    title: "",
    type,
    value: 0,
  };
}

function createPaymentSplit(method = "CARD", amount = 0, payerLabel = "") {
  return {
    id: `split_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    method,
    payerLabel,
    approvalNo: "",
    prepaidPassId: "",
    giftCode: "",
    amount: Number(amount || 0),
  };
}

function payDisplayCashReceiptText(request) {
  if (!request?.cashReceiptRequested) return "없음";

  const typeLabel = getPayDisplayCashReceiptTypeLabel(request.cashReceiptType);
  return `${typeLabel} ${request.cashReceiptNumber || ""}`.trim();
}

function payDisplayMethodAmount(request) {
  return Math.max(
    0,
    Number(request?.amount || 0) - Number(request?.pointsUsed || 0)
  );
}

// 손님이 고른 결제 수단·포인트를 결제 모달에 한 번만 반영합니다.
async function applyCustomerSelectionToPaymentModal(request) {
  if (!request || request.status !== "SELECTED") return;
  if (payDisplayAppliedRequestId === request.id) return;

  const modal = paymentModalState.value;

  if (!modal.isOpen) return;
  const modalOrderSheetId = String(modal.orderSheetId || "");

  if (modalOrderSheetId !== String(request.orderSheetId || "")) {
    return;
  }

  const method = request.selectedMethods?.[0]?.method || "";

  if (!paymentMethodOptions.some((option) => option.value === method)) {
    payDisplayAppliedRequestId = request.id;
    return;
  }

  payDisplayAppliedRequestId = request.id;

  const requestedPhone = normalizePhoneNumber(request.customerPhone || "");
  const requestedPoints = Math.max(
    0,
    Math.floor(Number(request.pointsUsed || 0))
  );

  if (requestedPhone) {
    paymentModalState.value.customerPhone = formatPhoneInput(requestedPhone);
  }

  if (requestedPhone && requestedPhone.length >= 10) {
    const lookedUp = await lookupPaymentCustomer({ silent: true });

    if (
      !paymentModalState.value.isOpen ||
      String(paymentModalState.value.orderSheetId || "") !== modalOrderSheetId
    ) {
      return;
    }

    if (lookedUp && requestedPoints > 0) {
      paymentPointInput.value = Math.min(
        requestedPoints,
        paymentMaxUsablePoints.value
      );
    }
  }

  if (paymentDueAmount.value <= 0) return;

  paymentModalState.value.paymentSplits = [
    createPaymentSplit(method, paymentDueAmount.value),
  ];
}

function getRepresentativePaymentMethod(paymentSplits) {
  const activeSplits = paymentSplits.filter(
    (split) => Number(split.amount || 0) > 0
  );
  const methodSet = new Set(activeSplits.map((split) => split.method));

  if (activeSplits.length === 0) return "DISCOUNT";
  if (methodSet.size === 1) return activeSplits[0]?.method || "CARD";
  return "MIXED";
}

function normalizePaymentDiscounts(discounts, originalAmount) {
  return discounts
    .map((discount) => {
      const type = discount.type === "PERCENT" ? "PERCENT" : "AMOUNT";
      const value = Math.max(0, Number(discount.value || 0));
      const discountAmount =
        type === "PERCENT"
          ? Math.floor(
              (Number(originalAmount || 0) * Math.min(value, 100)) / 100
            )
          : value;

      return {
        title: String(discount.title || "").trim(),
        type,
        value,
        discountAmount,
      };
    })
    .filter((discount) => discount.value > 0 && discount.discountAmount > 0);
}

function normalizePaymentSplits(paymentSplits) {
  return paymentSplits
    .map((split) => ({
      id: split.id,
      method: split.method || "CARD",
      payerLabel: String(split.payerLabel || "").trim(),
      approvalNo:
        split.method === "PREPAID" || split.method === "GIFT_CERT"
          ? ""
          : String(split.approvalNo || "")
              .trim()
              .slice(0, 30),
      prepaidPassId:
        split.method === "PREPAID" ? String(split.prepaidPassId || "") : "",
      giftCode:
        split.method === "GIFT_CERT"
          ? normalizeGiftCodeInput(split.giftCode)
          : "",
      amount: Number(split.amount || 0),
    }))
    .filter((split) => split.amount > 0);
}

function addPaymentDiscount(type = "AMOUNT") {
  paymentModalState.value.discounts.push(createPaymentDiscount(type));
}

function removePaymentDiscount(discountId) {
  paymentModalState.value.discounts = paymentModalState.value.discounts.filter(
    (discount) => discount.id !== discountId
  );
}

function addPaymentSplit(method = "CARD") {
  const amount = Math.max(0, paymentRemainingAmount.value);
  paymentModalState.value.paymentSplits.push(
    createPaymentSplit(method, amount)
  );
}

function removePaymentSplit(splitId) {
  paymentModalState.value.paymentSplits =
    paymentModalState.value.paymentSplits.filter(
      (split) => split.id !== splitId
    );
}

function fillPaymentSplitRemaining(split) {
  const otherTotal = paymentModalState.value.paymentSplits.reduce(
    (acc, item) => {
      if (item.id === split.id) return acc;
      return acc + Number(item.amount || 0);
    },
    0
  );

  split.amount = Math.max(0, paymentDueAmount.value - otherTotal);
}

function resetPaymentPointState() {
  paymentPointInput.value = 0;
  paymentPointState.value = {
    loading: false,
    loaded: false,
    customerId: "",
    balance: 0,
    name: "",
    phone: "",
    expiringSoon: [],
  };
}

function resetPaymentCouponState() {
  paymentCouponIds.value = [];
  paymentCouponState.value = {
    loading: false,
    loaded: false,
    coupons: [],
  };
}

function resetPaymentPrepaidState() {
  paymentPrepaidState.value = {
    loading: false,
    loaded: false,
    passes: [],
  };

  paymentModalState.value.paymentSplits =
    paymentModalState.value.paymentSplits.map((split) =>
      split.method === "PREPAID"
        ? { ...split, method: "CARD", prepaidPassId: "" }
        : split
    );
}

// 결제 화면에서 쓸 수 있는(지금 사용 가능한) 선불권만 남깁니다.
const paymentUsablePasses = computed(() =>
  (paymentPrepaidState.value.passes || []).filter((pass) => pass.usable)
);

function prepaidPassLabel(pass) {
  const balance = `${Number(pass.balance || 0).toLocaleString("ko-KR")}원`;

  return `${pass.planName || "선불권"} · 잔액 ${balance}${
    pass.expiresAt ? ` · ${formatPrepaidDate(pass.expiresAt)}까지` : ""
  }`;
}

// 선불권 줄에서 쓸 수 있는 최대 금액(결제 대상 금액 기준).
// 다른 결제 줄에 이미 배정된 금액은 빼고 계산해서 남은 금액을 넘지 않게 합니다.
function prepaidSplitCapacity(excludeSplitId = "") {
  const assignedToOthers = paymentModalState.value.paymentSplits.reduce(
    (acc, split) =>
      split.id === excludeSplitId ? acc : acc + Number(split.amount || 0),
    0
  );

  return Math.max(0, paymentDueAmount.value - assignedToOthers);
}

function prepaidSplitLimit(split) {
  const pass = (paymentPrepaidState.value.passes || []).find(
    (item) => item.id === split.prepaidPassId
  );

  return Math.min(
    computePassMaxUsable(pass, prepaidPaymentBase.value),
    prepaidSplitCapacity(split?.id || "")
  );
}

function addPrepaidPaymentSplit() {
  const pass = paymentUsablePasses.value[0];

  if (!pass) {
    alert("사용할 수 있는 선불권이 없어요.");
    return;
  }

  const split = createPaymentSplit("PREPAID", 0);

  split.prepaidPassId = pass.id;
  split.payerLabel = pass.code || "선불권";
  split.amount = prepaidSplitLimit({ id: split.id, prepaidPassId: pass.id });

  paymentModalState.value.paymentSplits.push(split);
}

// 선불권을 바꾸면 금액도 그 선불권 한도에 맞춰 다시 계산합니다.
function onPrepaidPassChange(split) {
  const pass = (paymentPrepaidState.value.passes || []).find(
    (item) => item.id === split.prepaidPassId
  );

  split.payerLabel = pass?.code || "선불권";
  split.amount = prepaidSplitLimit(split);
}

const paymentPrepaidUseSummary = computed(() => {
  const rows = paymentModalState.value.paymentSplits.filter(
    (split) => split.method === "PREPAID" && Number(split.amount || 0) > 0
  );

  if (rows.length === 0) return "";

  const total = rows.reduce((acc, split) => acc + Number(split.amount || 0), 0);

  return `선불권 ${formatPrice(
    total
  )}원 사용 · 남은 잔액은 다음 방문에 쓸 수 있어요.`;
});

// 기프티콘은 회원 귀속이 아니라 코드로 확인하므로, 줄마다 조회 결과를 보관합니다.
const paymentGiftState = ref({});

function resetPaymentGiftState() {
  paymentGiftState.value = {};
}

function addGiftPaymentSplit() {
  const split = createPaymentSplit(
    "GIFT_CERT",
    Math.max(0, paymentDueAmount.value)
  );

  paymentModalState.value.paymentSplits.push(split);
}

// 이 기프티콘으로 이번 결제에서 쓸 수 있는 최대 금액(남은 금액 기준).
// 액면가가 결제 금액보다 크면 남는 차액은 소멸합니다.
function giftSplitLimit(split) {
  const state = paymentGiftState.value[split?.id || ""] || {};
  const gift = state.gift || null;

  if (!gift || gift.blockedReason) return 0;

  const assignedToOthers = paymentModalState.value.paymentSplits.reduce(
    (acc, item) =>
      item.id === split?.id ? acc : acc + Number(item.amount || 0),
    0
  );
  const capacity = Math.max(0, paymentDueAmount.value - assignedToOthers);

  return Math.min(computeGiftUsable(gift, paymentDueAmount.value), capacity);
}

// 코드를 입력하면 서버에서 상태·액면가를 확인하고 금액을 자동으로 채웁니다.
async function onGiftCodeChange(split) {
  const code = normalizeGiftCodeInput(split.giftCode);

  split.giftCode = code;

  if (!code || code === "G-") {
    paymentGiftState.value = {
      ...paymentGiftState.value,
      [split.id]: { loading: false, gift: null, error: "" },
    };
    return;
  }

  paymentGiftState.value = {
    ...paymentGiftState.value,
    [split.id]: { loading: true, gift: null, error: "" },
  };

  try {
    const result = await lookupGiftCode(code);
    const gift = result?.gift || null;

    paymentGiftState.value = {
      ...paymentGiftState.value,
      [split.id]: { loading: false, gift, error: "" },
    };

    if (!gift) {
      split.amount = 0;
      return;
    }

    split.payerLabel = gift.code || code;
    split.amount = gift.blockedReason ? 0 : giftSplitLimit(split);
  } catch (error) {
    paymentGiftState.value = {
      ...paymentGiftState.value,
      [split.id]: {
        loading: false,
        gift: null,
        error: error?.message || "기프티콘을 확인하지 못했어요.",
      },
    };
    split.amount = 0;
  }
}

const paymentGiftRows = computed(() =>
  paymentModalState.value.paymentSplits
    .filter((split) => split.method === "GIFT_CERT")
    .map((split) => {
      const state = paymentGiftState.value[split.id] || {};
      const gift = state.gift || null;
      const code = split.giftCode || "";
      const amount = Number(split.amount || 0);

      if (state.loading) {
        return {
          splitId: split.id,
          text: `${code} 코드를 확인하는 중이에요.`,
          warning: false,
        };
      }

      if (state.error) {
        return { splitId: split.id, text: state.error, warning: true };
      }

      if (!gift) {
        return {
          splitId: split.id,
          text: code
            ? "코드를 확인하지 못했어요. [확인]을 다시 눌러 주세요."
            : "기프티콘 코드를 입력하고 [확인]을 눌러 주세요.",
          warning: code !== "",
        };
      }

      if (gift.blockedReason) {
        return {
          splitId: split.id,
          text: `${gift.code} · ${gift.statusLabel} · ${gift.blockedReason}`,
          warning: true,
        };
      }

      const faceValue = Number(gift.faceValue || 0);
      const remaining = Math.max(0, faceValue - amount);
      const parts = [
        `${gift.code} · ${gift.kindLabel} ${formatGiftWon(faceValue)}`,
      ];

      if (remaining > 0) {
        parts.push(`차액 ${formatGiftWon(remaining)}은 소멸돼요.`);
      }

      return {
        splitId: split.id,
        text: parts.join(" · "),
        warning: remaining > 0,
      };
    })
);

function onPaymentPhoneInput(event) {
  const formatted = formatPhoneInput(event.target.value);

  paymentModalState.value.customerPhone = formatted;

  if (event.target.value !== formatted) {
    event.target.value = formatted;
  }

  // 번호를 새로 입력하면 이전 조회 결과/사용 포인트·쿠폰은 초기화합니다.
  if (normalizePhoneNumber(formatted) !== paymentPointState.value.phone) {
    paymentPointState.value = {
      loading: false,
      loaded: false,
      customerId: "",
      balance: 0,
      name: "",
      phone: "",
      expiringSoon: [],
    };
    paymentPointInput.value = 0;
    paymentModalState.value.marketingConsent = false;
    resetPaymentCouponState();
    resetPaymentPrepaidState();
  }
}

async function lookupPaymentCustomer(options = {}) {
  const silent = options?.silent === true;
  const phone = normalizePhoneNumber(paymentModalState.value.customerPhone);

  if (phone.length < 10) {
    if (!silent) alert("고객 전화번호를 정확히 입력해 주세요.");
    return false;
  }

  paymentPointState.value = { ...paymentPointState.value, loading: true };
  paymentCouponState.value = { ...paymentCouponState.value, loading: true };
  paymentPrepaidState.value = { ...paymentPrepaidState.value, loading: true };

  try {
    const baseAmount = Number(paymentModalState.value.amount || 0);
    const [result, couponResult, prepaidResult] = await Promise.all([
      fetchCustomerPoints({ phone, historyLimit: 5 }),
      fetchUsableCoupons({ phone, baseAmount }).catch(() => ({ coupons: [] })),
      fetchCustomerPrepaidPasses({
        phone,
        paymentAmount: prepaidPaymentBase.value,
      }).catch(() => ({ passes: [] })),
    ]);

    paymentPointState.value = {
      loading: false,
      loaded: true,
      customerId: result?.customer?.id || "",
      balance: Number(result?.balance || 0),
      name: result?.customer?.name || "",
      phone: result?.customer?.phone || phone,
      expiringSoon: Array.isArray(result?.expiringSoon)
        ? result.expiringSoon
        : [],
    };

    paymentCouponState.value = {
      loading: false,
      loaded: true,
      coupons: Array.isArray(couponResult?.coupons) ? couponResult.coupons : [],
    };
    paymentCouponIds.value = [];

    paymentPrepaidState.value = {
      loading: false,
      loaded: true,
      passes: Array.isArray(prepaidResult?.passes) ? prepaidResult.passes : [],
    };

    paymentModalState.value.customerName = paymentPointState.value.name;
    paymentPointInput.value = 0;
    return true;
  } catch (error) {
    console.error("포인트 조회 실패:", error);
    resetPaymentPointState();
    resetPaymentCouponState();
    resetPaymentPrepaidState();
    if (!silent) alert(error?.message || "포인트를 조회하지 못했어요.");
    return false;
  }
}

function applyMaxPaymentPoints() {
  paymentPointInput.value = paymentMaxUsablePoints.value;
}

// 적립률/최소 사용 단위 같은 규칙은 서버 값을 그대로 씁니다.
async function loadPaymentPointRules() {
  try {
    const rules = await fetchPointRules();

    if (rules && typeof rules === "object") {
      paymentPointRules.value = { ...DEFAULT_POINT_RULES, ...rules };
    }
  } catch (error) {
    console.error("포인트 규칙 조회 실패:", error);
  }
}

function getHiddenPreviewCount(table) {
  const previewLength = Array.isArray(table.latestOrderItemsPreview)
    ? table.latestOrderItemsPreview.length
    : 0;

  return previewLength > 5 ? previewLength - 5 : 0;
}

function getActiveOptions(group) {
  return [...(group.options || [])]
    .filter((item) => item.isActive !== false)
    .sort((a, b) => Number(a.sortOrder ?? 0) - Number(b.sortOrder ?? 0));
}

function isProductSoldOut(product) {
  return product.isSoldOut === true || Number(product.stock ?? 0) <= 0;
}

function buildCartItemKey(productId, selectedOptions) {
  const optionKey = [...selectedOptions]
    .sort((a, b) => {
      const left = `${a.groupId}_${a.optionId}`;
      const right = `${b.groupId}_${b.optionId}`;
      return left.localeCompare(right);
    })
    .map((item) => `${item.groupId}:${item.optionId}`)
    .join("|");

  return `${productId}__${optionKey}`;
}

async function loadOrderSheets() {
  try {
    // Egress 절감: 전체 이력을 매번 받지 않고 최근 갱신된 주문서만 받습니다.
    // (테이블 카드는 "테이블별 최신 주문서"만 쓰므로 최근 400건이면 충분합니다.)
    orderSheetList.value = await fetchList("orderSheets", {
      order: ["updatedAt", "desc"],
      limit: 400,
    });
  } catch (error) {
    console.error("주문서 구독 실패:", error);
  } finally {
    isLoadingOrderSheets.value = false;
  }
}

async function loadPayDisplayRequests() {
  try {
    const list = await fetchPayDisplayRequests();
    const selectedIds = list
      .filter((item) => item.status === "SELECTED")
      .map((item) => item.id);

    if (hasLoadedPayDisplayRequests) {
      const hasNewSelection = selectedIds.some(
        (id) => !seenPayDisplaySelectedIds.has(id)
      );

      if (hasNewSelection) {
        playNotificationSound("payment");
      }
    }

    hasLoadedPayDisplayRequests = true;
    seenPayDisplaySelectedIds = new Set(selectedIds);
    payDisplayRequests.value = list;
    return list;
  } catch (error) {
    console.error("손님 태블릿 요청 조회 실패:", error);
    return null;
  }
}

function subscribePayDisplayRequests() {
  unsubscribePayDisplayRequests = subscribeTable(
    "payment_requests",
    loadPayDisplayRequests,
    { pollMs: 30000 }
  );
}

function subscribeOrderSheets() {
  unsubscribeOrderSheets = subscribeTable("orderSheets", loadOrderSheets);
}

function subscribeTableList() {
  const loadTableMaster = async () => {
    try {
      tableMasterList.value = await fetchTableMaster();
    } catch (error) {
      // 마스터를 못 읽어도 기존 주문서 기준 화면으로 계속 동작해야 합니다.
      console.error("테이블 목록 구독 실패:", error);
    }
  };

  unsubscribeTableMaster = subscribeTableMaster(loadTableMaster);
}

function playNotificationSound(type, options = {}) {
  try {
    const soundSrc = type === "order" ? orderSoundSrc : paymentSoundSrc;
    if (!soundSrc) return;

    const audio = new Audio(soundSrc);
    audio.preload = "auto";
    audio.play().catch((error) => {
      if (options.silent) return;
      console.warn("소리 재생 차단됨:", error);
    });
  } catch (error) {
    if (options.silent) return;
    console.error("알림음 재생 실패:", error);
  }
}

function subscribeOrders() {
  const loadOrders = async () => {
    try {
      // Egress 절감: 전체 주문 이력을 매번 받지 않고 이번 영업일 주문만 받습니다.
      const currentOrders = await fetchList("orders", {
        filters: [["createdAt", "gte", getBusinessDayStart().toISOString()]],
        order: ["createdAt", "desc"],
        limit: 1000,
      });
      const currentOrderIds = new Set(currentOrders.map((item) => item.id));

      if (!isLoadingOrders.value) {
        for (const id of currentOrderIds) {
          if (!previousOrderIds.has(id)) {
            playNotificationSound("order");
            break;
          }
        }
      }

      previousOrderIds = currentOrderIds;
      orderList.value = currentOrders;
    } catch (error) {
      console.error("주문 구독 실패:", error);
    } finally {
      isLoadingOrders.value = false;
    }
  };

  unsubscribeOrders = subscribeTable("orders", loadOrders);
}

function subscribeCategories() {
  const loadCategories = async () => {
    try {
      categoryList.value = await fetchList("categories", {
        order: ["sortOrder", "asc"],
      });
      syncSelectedRecipeCategory();
    } catch (error) {
      console.error("카테고리 구독 실패:", error);
    }
  };

  unsubscribeCategories = subscribeTable("categories", loadCategories);
}

function getProductCategoryIds(product) {
  if (Array.isArray(product.categoryIds) && product.categoryIds.length > 0) {
    return product.categoryIds.map((item) => String(item));
  }

  return product.categoryId ? [String(product.categoryId)] : [];
}

function subscribeProducts() {
  const loadProducts = async () => {
    try {
      productList.value = await fetchList("products", {
        filters: [["deletedAt", "is", null]],
        order: ["sortOrder", "asc"],
      });
    } catch (error) {
      console.error("상품 구독 실패:", error);
    } finally {
      isLoadingProducts.value = false;
    }
  };

  unsubscribeProducts = subscribeTable("products", loadProducts);
}

function selectTable(table) {
  selectedTable.value = table;
}

function closeTableModal() {
  selectedTable.value = null;
}

function findRecipeProductByOrderItem(item) {
  const productId = String(item?.productId || "").trim();
  const productName = String(item?.productName || "").trim();

  if (productId) {
    const foundById = productList.value.find(
      (product) => String(product.id || "") === productId
    );
    if (foundById) return foundById;
  }

  if (productName) {
    const foundByName = productList.value.find(
      (product) => String(product.productName || "").trim() === productName
    );
    if (foundByName) return foundByName;
  }

  return {
    id: productId || productName,
    productName: productName || "이름 없음",
    description: "",
    recipeInfo: null,
    recipeText: "",
  };
}

function openRecipeModal(product) {
  recipeModalProduct.value = product;
}

function openRecipeModalByOrderItem(item) {
  recipeModalProduct.value = findRecipeProductByOrderItem(item);
}

function closeRecipeModal() {
  recipeModalProduct.value = null;
}

function openOrderSheetTagModal(table) {
  if (!table.orderSheetId) return;

  orderSheetTagModalState.value = {
    isOpen: true,
    orderSheetId: table.orderSheetId,
    displayName: table.displayName || table.tableLabel || "",
    tags: normalizeOrderSheetTags(table.internalTags),
    customTag: "",
    isSaving: false,
  };
}

function closeOrderSheetTagModal() {
  orderSheetTagModalState.value = {
    isOpen: false,
    orderSheetId: "",
    displayName: "",
    tags: [],
    customTag: "",
    isSaving: false,
  };
}

function toggleOrderSheetTag(tag) {
  if (orderSheetTagModalState.value.tags.includes(tag)) {
    removeOrderSheetTag(tag);
    return;
  }

  orderSheetTagModalState.value.tags.push(tag);
}

function addCustomOrderSheetTag() {
  const tag = String(orderSheetTagModalState.value.customTag || "").trim();
  if (!tag) return;
  if (isDemographicOrderSheetTag(tag)) {
    orderSheetTagModalState.value.customTag = "";
    return;
  }

  if (!orderSheetTagModalState.value.tags.includes(tag)) {
    orderSheetTagModalState.value.tags.push(tag);
  }

  orderSheetTagModalState.value.customTag = "";
}

function removeOrderSheetTag(tag) {
  orderSheetTagModalState.value.tags =
    orderSheetTagModalState.value.tags.filter((item) => item !== tag);
}

async function saveOrderSheetTags() {
  const state = orderSheetTagModalState.value;
  if (!state.orderSheetId || state.isSaving) return;

  await runGlobalBusy(async () => {
    state.isSaving = true;

    try {
      const internalTags = normalizeOrderSheetTags(state.tags);

      await updateRow("orderSheets", state.orderSheetId, {
        internalTags,
        updatedAt: nowIso(),
      });

      if (selectedTable.value?.orderSheetId === state.orderSheetId) {
        selectedTable.value = {
          ...selectedTable.value,
          internalTags,
        };
      }

      closeOrderSheetTagModal();
    } catch (error) {
      console.error("주문서 태그 저장 실패:", error);
      alert("주문서 태그 저장 중 문제가 발생했어요.");
      state.isSaving = false;
    }
  }, "주문서 태그를 저장하는 중이에요.");
}

function openTableNicknameModal(table) {
  if (!table?.orderSheetId) return;

  tableNicknameModalState.value = {
    isOpen: true,
    orderSheetId: table.orderSheetId,
    displayName: table.displayName || table.tableLabel || "",
    nickname: table.tableNickname || "",
    isSaving: false,
  };
}

function closeTableNicknameModal() {
  tableNicknameModalState.value = {
    isOpen: false,
    orderSheetId: "",
    displayName: "",
    nickname: "",
    isSaving: false,
  };
}

async function saveTableNickname() {
  const state = tableNicknameModalState.value;
  if (!state.isOpen || !state.orderSheetId || state.isSaving) return;
  if (tableNicknameModalError.value) return;

  await runGlobalBusy(async () => {
    state.isSaving = true;

    try {
      const savedNickname = await updateOrderSheetNickname({
        orderSheetId: state.orderSheetId,
        nickname: state.nickname,
      });

      if (selectedTable.value?.orderSheetId === state.orderSheetId) {
        selectedTable.value = {
          ...selectedTable.value,
          tableNickname: savedNickname,
        };
      }

      closeTableNicknameModal();
    } catch (error) {
      console.error("닉네임 변경 실패:", error);
      alert("닉네임 변경 중 문제가 발생했어요.");
      state.isSaving = false;
    }
  }, "닉네임을 변경하는 중이에요.");
}

// P17 — 테이블 상세에서 바로 보내는 직원 업무 알림(문자).
function emptyTableAlertState() {
  return {
    isOpen: false,
    tableNumber: "",
    tableLabel: "",
    nickname: "",
    kind: "COMPLAINT",
    message: "",
    recipientIds: [],
    recipients: [],
    isLoadingRecipients: false,
    isSending: false,
    error: "",
  };
}

async function openTableAlertModal(table, kind = "COMPLAINT") {
  if (!canSendStaffAlert.value) return;

  if (!table?.tableNumber) {
    alert("테이블 번호를 알 수 없어 알림을 보낼 수 없어요.");
    return;
  }

  const kindInfo = alertKindOf(kind);

  tableAlertModalState.value = {
    ...emptyTableAlertState(),
    isOpen: true,
    tableNumber: String(table.tableNumber),
    tableLabel: table.tableLabel || "",
    nickname: table.tableNickname || "",
    kind: kindInfo.value,
    message: kindInfo.message,
    isLoadingRecipients: true,
  };

  try {
    const { recipients } = await fetchAlertRecipients();

    if (!tableAlertModalState.value.isOpen) return;

    tableAlertModalState.value.recipients = recipients;
  } catch (error) {
    console.error("알림 수신자 조회 실패:", error);
    tableAlertModalState.value.error = "직원 목록을 불러오지 못했어요.";
  } finally {
    tableAlertModalState.value.isLoadingRecipients = false;
  }
}

function closeTableAlertModal() {
  tableAlertModalState.value = emptyTableAlertState();
}

function selectTableAlertKind(kind) {
  const state = tableAlertModalState.value;
  const next = alertKindOf(kind);
  const previous = alertKindOf(state.kind);

  // 직접 고쳐 쓴 문구는 덮어쓰지 않습니다.
  if (!state.message.trim() || state.message === previous.message) {
    state.message = next.message;
  }

  state.kind = next.value;
}

function toggleTableAlertAll() {
  const state = tableAlertModalState.value;

  if (tableAlertAllSelected.value) {
    state.recipientIds = [];
    return;
  }

  state.recipientIds = state.recipients
    .filter((person) => person.hasPhone)
    .map((person) => person.id);
}

async function sendTableAlert() {
  const state = tableAlertModalState.value;

  if (!state.isOpen || !tableAlertCanSend.value) return;

  state.isSending = true;
  state.error = "";

  try {
    const data = await sendAlert({
      kind: state.kind,
      tableNumber: state.tableNumber,
      tableNickname: state.nickname,
      message: state.message.trim(),
      recipientIds: [...state.recipientIds],
    });
    const result = data?.alert || {};
    const sent = Number(result.sentCount) || 0;
    const failed = Number(result.failedCount) || 0;
    let doneMessage = `${sent}명에게 알림 문자를 보냈어요.`;

    if (failed > 0) {
      doneMessage += ` 실패 ${failed}건은 /admin/alerts 에서 다시 보낼 수 있어요.`;
    }

    if (data?.messaging?.dryRun) {
      doneMessage += " (검수 모드라 실제 문자는 나가지 않았어요)";
    }

    closeTableAlertModal();
    alert(doneMessage);
  } catch (error) {
    console.error("알림 문자 발송 실패:", error);
    state.error = error?.message || "알림 문자를 보내지 못했어요.";
    state.isSending = false;
  }
}

function openManualAddModal(table) {
  manualAddModalState.value = {
    isOpen: true,
    orderSheetId: table.orderSheetId || "",
    tableNumber: String(table.tableNumber || ""),
    displayName: table.displayName || `No.${table.tableNumber}`,
    cartItems: [],
    keyword: "",
    categoryId: firstCategoryId(),
    customPrice: "",
  };
}

function closeManualAddModal() {
  manualAddModalState.value = {
    isOpen: false,
    orderSheetId: "",
    tableNumber: "",
    displayName: "",
    cartItems: [],
    keyword: "",
    categoryId: "all",
    customPrice: "",
  };
}

function openManualOptionModal(product) {
  if (isProductSoldOut(product)) return;

  manualOptionModalState.value = {
    isOpen: true,
    product: JSON.parse(JSON.stringify(product)),
    orderSheetId: manualAddModalState.value.orderSheetId,
    tableNumber: manualAddModalState.value.tableNumber,
    displayName: manualAddModalState.value.displayName,
    selectedOptionMap: {},
    quantity: 1,
    validationMessage: "",
  };

  for (const group of manualOptionModalState.value.product.optionGroups || []) {
    const activeOptions = getActiveOptions(group);
    const defaultOptions = activeOptions.filter(
      (item) => item.isDefault === true
    );

    if (group.isMultiple) {
      manualOptionModalState.value.selectedOptionMap[group.groupId] =
        defaultOptions
          .filter((item) => item.isSoldOut !== true)
          .map((item) => ({
            ...item,
            groupName: group.groupName,
          }));
    } else {
      const defaultOne = defaultOptions.find((item) => item.isSoldOut !== true);
      manualOptionModalState.value.selectedOptionMap[group.groupId] = defaultOne
        ? [{ ...defaultOne, groupName: group.groupName }]
        : [];
    }
  }
}

function closeManualOptionModal() {
  manualOptionModalState.value = {
    isOpen: false,
    product: null,
    orderSheetId: "",
    tableNumber: "",
    displayName: "",
    selectedOptionMap: {},
    quantity: 1,
    validationMessage: "",
  };
}

function isManualOptionSelected(groupId, optionId) {
  const selected =
    manualOptionModalState.value.selectedOptionMap[groupId] || [];
  return selected.some((item) => item.optionId === optionId);
}

function toggleManualOption(group, option) {
  manualOptionModalState.value.validationMessage = "";

  const groupId = group.groupId;
  const selected = [
    ...(manualOptionModalState.value.selectedOptionMap[groupId] || []),
  ];
  const exists = selected.findIndex(
    (item) => item.optionId === option.optionId
  );

  if (group.isMultiple) {
    if (exists > -1) {
      selected.splice(exists, 1);
    } else {
      if (selected.length >= Number(group.maxSelectCount || 999)) {
        manualOptionModalState.value.validationMessage = `${group.groupName}은(는) 최대 ${group.maxSelectCount}개까지 선택할 수 있어요.`;
        return;
      }

      selected.push({
        ...option,
        groupName: group.groupName,
      });
    }
  } else {
    if (exists > -1) {
      manualOptionModalState.value.selectedOptionMap[groupId] = [];
      return;
    }

    manualOptionModalState.value.selectedOptionMap[groupId] = [
      {
        ...option,
        groupName: group.groupName,
      },
    ];
    return;
  }

  manualOptionModalState.value.selectedOptionMap[groupId] = selected;
}

function validateManualOptions() {
  if (!manualOptionModalState.value.product) return false;

  for (const group of manualSortedOptionGroups.value) {
    const activeOptions = getActiveOptions(group).filter(
      (item) => item.isSoldOut !== true
    );

    const selected =
      manualOptionModalState.value.selectedOptionMap[group.groupId] || [];
    const minSelectCount = Number(group.minSelectCount || 0);
    const maxSelectCount = Number(group.maxSelectCount || 0);

    if (group.isRequired && activeOptions.length === 0) {
      manualOptionModalState.value.validationMessage = `${group.groupName}에 선택 가능한 옵션이 없어요.`;
      return false;
    }

    if (group.isRequired && selected.length < minSelectCount) {
      manualOptionModalState.value.validationMessage = `${group.groupName} 항목을 선택해주세요.`;
      return false;
    }

    if (maxSelectCount > 0 && selected.length > maxSelectCount) {
      manualOptionModalState.value.validationMessage = `${group.groupName}은(는) 최대 ${maxSelectCount}개까지 선택할 수 있어요.`;
      return false;
    }

    if (!group.isMultiple && selected.length > 1) {
      manualOptionModalState.value.validationMessage = `${group.groupName}은(는) 하나만 선택할 수 있어요.`;
      return false;
    }
  }

  manualOptionModalState.value.validationMessage = "";
  return true;
}

function increaseManualOptionQuantity() {
  manualOptionModalState.value.quantity += 1;
}

function decreaseManualOptionQuantity() {
  if (manualOptionModalState.value.quantity <= 1) return;
  manualOptionModalState.value.quantity -= 1;
}

function addManualSimpleProduct(product) {
  const unitPrice = Number(product.basePrice || 0);

  const cartItem = {
    cartItemId: `manual_${Date.now()}_${Math.random()
      .toString(36)
      .slice(2, 7)}`,
    cartItemKey: buildCartItemKey(product.id, []),
    orderSheetId: manualAddModalState.value.orderSheetId,
    tableNumber: manualAddModalState.value.tableNumber,
    displayName: manualAddModalState.value.displayName,
    productId: product.id,
    productName: product.productName,
    basePrice: Number(product.basePrice || 0),
    imageUrl: product.imageUrl || "",
    quantity: 1,
    selectedOptions: [],
    unitPrice,
    totalPrice: unitPrice,
  };

  const foundIndex = manualAddModalState.value.cartItems.findIndex(
    (item) => item.cartItemKey === cartItem.cartItemKey
  );

  if (foundIndex > -1) {
    manualAddModalState.value.cartItems[foundIndex].quantity += 1;
    manualAddModalState.value.cartItems[foundIndex].totalPrice =
      Number(manualAddModalState.value.cartItems[foundIndex].unitPrice || 0) *
      Number(manualAddModalState.value.cartItems[foundIndex].quantity || 0);
  } else {
    manualAddModalState.value.cartItems.push(cartItem);
  }
}

function addManualCustomProduct() {
  const customPrice = Number(manualAddModalState.value.customPrice);

  if (!Number.isInteger(customPrice) || customPrice <= 0) {
    alert("커스텀 메뉴 금액을 1원 이상의 정수로 입력해주세요.");
    return;
  }

  const cartItemKey = `custom_manual_${customPrice}`;
  const found = manualAddModalState.value.cartItems.find(
    (item) => item.cartItemKey === cartItemKey
  );

  if (found) {
    found.quantity += 1;
    found.totalPrice =
      Number(found.unitPrice || 0) * Number(found.quantity || 0);
  } else {
    manualAddModalState.value.cartItems.push({
      cartItemId: `manual_custom_${Date.now()}_${Math.random()
        .toString(36)
        .slice(2, 7)}`,
      cartItemKey,
      orderSheetId: manualAddModalState.value.orderSheetId,
      tableNumber: manualAddModalState.value.tableNumber,
      displayName: manualAddModalState.value.displayName,
      productId: "custom",
      productName: "커스텀",
      basePrice: customPrice,
      imageUrl: "",
      quantity: 1,
      selectedOptions: [],
      unitPrice: customPrice,
      totalPrice: customPrice,
      isCustom: true,
    });
  }

  manualAddModalState.value.customPrice = "";
}

function addManualOptionProductToCart() {
  if (!manualOptionModalState.value.product) return;
  if (!validateManualOptions()) return;

  const selectedOptions = manualSelectedOptionsFlat.value;

  const cartItem = {
    cartItemId: `manual_${Date.now()}_${Math.random()
      .toString(36)
      .slice(2, 7)}`,
    cartItemKey: buildCartItemKey(
      manualOptionModalState.value.product.id,
      selectedOptions
    ),
    orderSheetId: manualOptionModalState.value.orderSheetId,
    tableNumber: manualOptionModalState.value.tableNumber,
    displayName: manualOptionModalState.value.displayName,
    productId: manualOptionModalState.value.product.id,
    productName: manualOptionModalState.value.product.productName,
    basePrice: Number(manualOptionModalState.value.product.basePrice || 0),
    imageUrl: manualOptionModalState.value.product.imageUrl || "",
    quantity: Number(manualOptionModalState.value.quantity || 1),
    selectedOptions,
    unitPrice: manualOptionUnitPrice.value,
    totalPrice: manualOptionTotalPrice.value,
  };

  const foundIndex = manualAddModalState.value.cartItems.findIndex(
    (item) => item.cartItemKey === cartItem.cartItemKey
  );

  if (foundIndex > -1) {
    manualAddModalState.value.cartItems[foundIndex].quantity +=
      cartItem.quantity;
    manualAddModalState.value.cartItems[foundIndex].totalPrice =
      Number(manualAddModalState.value.cartItems[foundIndex].unitPrice || 0) *
      Number(manualAddModalState.value.cartItems[foundIndex].quantity || 0);
  } else {
    manualAddModalState.value.cartItems.push(cartItem);
  }

  closeManualOptionModal();
}

function increaseManualCartQuantity(cartItemKey) {
  const found = manualAddModalState.value.cartItems.find(
    (item) => (item.cartItemKey || item.cartItemId) === cartItemKey
  );
  if (!found) return;

  found.quantity += 1;
  found.totalPrice = Number(found.unitPrice || 0) * Number(found.quantity || 0);
}

function decreaseManualCartQuantity(cartItemKey) {
  const found = manualAddModalState.value.cartItems.find(
    (item) => (item.cartItemKey || item.cartItemId) === cartItemKey
  );
  if (!found) return;

  found.quantity -= 1;

  if (found.quantity <= 0) {
    manualAddModalState.value.cartItems =
      manualAddModalState.value.cartItems.filter(
        (item) => (item.cartItemKey || item.cartItemId) !== cartItemKey
      );
  } else {
    found.totalPrice =
      Number(found.unitPrice || 0) * Number(found.quantity || 0);
  }
}

function removeManualCartItem(cartItemKey) {
  manualAddModalState.value.cartItems =
    manualAddModalState.value.cartItems.filter(
      (item) => (item.cartItemKey || item.cartItemId) !== cartItemKey
    );
}

async function submitManualAddOrder() {
  const state = manualAddModalState.value;
  if (!state.orderSheetId || state.cartItems.length === 0) return;

  await runGlobalBusy(async () => {
    try {
      const pricedItems = state.cartItems.map((item) => ({
        item,
        quantity: Number(item.quantity || 0),
        unitPrice: Number(item.unitPrice || 0),
      }));

      const orderItems = pricedItems.map(({ item, quantity, unitPrice }) => ({
        orderSheetId: state.orderSheetId,
        tableNumber: state.tableNumber,
        displayName: state.displayName,
        productId: item.productId,
        productName: item.productName,
        basePrice: Number(item.basePrice || 0),
        unitPrice,
        totalPrice: unitPrice * quantity,
        quantity,
        imageUrl: item.imageUrl || "",
        isCustom: item.isCustom === true,
        selectedOptions: Array.isArray(item.selectedOptions)
          ? item.selectedOptions.map((option) => ({
              groupId: option.groupId,
              groupName: option.groupName,
              optionId: option.optionId,
              optionName: option.optionName,
              additionalPrice: Number(option.additionalPrice || 0),
            }))
          : [],
      }));

      const totalCount = state.cartItems.reduce(
        (acc, item) => acc + Number(item.quantity || 0),
        0
      );

      const totalPrice = orderItems.reduce(
        (acc, item) => acc + Number(item.totalPrice || 0),
        0
      );

      await insertRow("orders", {
        id: newId(),
        orderSheetId: state.orderSheetId,
        tableNumber: state.tableNumber,
        displayName: state.displayName,
        requestMessage: "[직원 수동 추가]",
        items: orderItems,
        totalCount,
        totalPrice,
        status: "SERVED",
        createdAt: nowIso(),
        updatedAt: nowIso(),
      });

      await recalculateOrderSheetTotals(state.orderSheetId);

      closeManualAddModal();
      closeTableModal();
      alert("상품이 테이블에 추가되었어요.");
    } catch (error) {
      console.error("수동 상품 추가 실패:", error);
      alert("수동 상품 추가 중 문제가 발생했어요.");
    }
  }, "상품을 추가하는 중이에요.");
}

function selectManualProduct(product) {
  if (isProductSoldOut(product)) return;

  if (Array.isArray(product.optionGroups) && product.optionGroups.length > 0) {
    openManualOptionModal(product);
    return;
  }

  addManualSimpleProduct(product);
}

async function syncBillToCustomerTablet(
  orderSheetId,
  { force = false, expectedAmount = null } = {}
) {
  if (!orderSheetId) return;

  if (payDisplayRequestBusy.value) {
    if (!force) {
      pendingAutoSend = {
        orderSheetId: String(orderSheetId),
        expectedAmount,
      };
    }
    return;
  }

  const isModalOpenForSheet = () =>
    paymentModalState.value.isOpen &&
    String(paymentModalState.value.orderSheetId || "") === String(orderSheetId);

  payDisplayRequestBusy.value = true;
  payDisplayRequestError.value = "";

  try {
    const list = await loadPayDisplayRequests();

    if (!isModalOpenForSheet()) return;

    const existing = (list || payDisplayRequests.value).find(
      (item) =>
        String(item.orderSheetId || "") === String(orderSheetId) &&
        (item.status === "SENT" || item.status === "SELECTED")
    );

    if (existing && !force) {
      if (existing.status === "SELECTED") {
        applyCustomerSelectionToPaymentModal(existing);
        return;
      }

      if (
        expectedAmount === null ||
        Number(existing.amount || 0) === Number(expectedAmount)
      ) {
        return;
      }
    }

    await sendPayDisplayRequest(orderSheetId);
    await loadPayDisplayRequests();
  } catch (error) {
    console.error("손님 태블릿 계산서 전송 실패:", error);

    if (isModalOpenForSheet()) {
      payDisplayRequestError.value =
        error?.message || "손님 태블릿으로 계산서를 보내지 못했어요.";
    }
  } finally {
    payDisplayRequestBusy.value = false;

    const pending = pendingAutoSend;
    pendingAutoSend = null;

    if (
      pending &&
      paymentModalState.value.isOpen &&
      String(paymentModalState.value.orderSheetId || "") ===
        pending.orderSheetId
    ) {
      void syncBillToCustomerTablet(pending.orderSheetId, {
        force: false,
        expectedAmount: pending.expectedAmount,
      });
    }
  }
}

async function sendBillToCustomerTablet() {
  const orderSheetId = paymentModalState.value.orderSheetId;

  if (!orderSheetId) {
    alert("주문서가 아직 만들어지지 않았어요.");
    return;
  }

  await syncBillToCustomerTablet(orderSheetId, { force: true });
}

function autoSendBillToCustomerTablet(orderSheetId, expectedAmount) {
  void syncBillToCustomerTablet(orderSheetId, {
    force: false,
    expectedAmount,
  });
}

async function cancelCustomerTabletRequest() {
  if (payDisplayRequestBusy.value) return;

  const request = activePaymentRequest.value;

  if (!request) return;
  if (!window.confirm("손님 태블릿으로 보낸 계산서를 취소할까요?")) return;

  payDisplayRequestBusy.value = true;

  try {
    await runGlobalBusy(async () => {
      await cancelPayDisplayRequest(request.id);
      await loadPayDisplayRequests();
    }, "손님 태블릿 계산서 요청을 취소하는 중이에요.");
  } catch (error) {
    console.error("손님 태블릿 계산서 취소 실패:", error);
    alert(error?.message || "계산서 요청을 취소하지 못했어요.");
  } finally {
    payDisplayRequestBusy.value = false;
  }
}

function openTablePaymentModal(table) {
  const amount = Number(table.totalAmount || 0);
  const paidAmount = Number(table.paidAmount || 0);
  const dueAmount = Math.max(0, amount - paidAmount);

  resetPaymentPointState();
  resetPaymentCouponState();
  resetPaymentPrepaidState();
  resetPaymentGiftState();

  payDisplayAppliedRequestId = "";
  payDisplayRequestError.value = "";

  paymentModalState.value = {
    isOpen: true,
    orderSheetId: table.orderSheetId || "",
    tableNumber: table.tableNumber || "",
    displayName: table.displayName || `No.${table.tableNumber}`,
    paymentMethod: "CARD",
    amount,
    paidAmount,
    discounts: [],
    paymentSplits: [createPaymentSplit("CARD", dueAmount)],
    customerPhone: "",
    customerName: "",
    marketingConsent: false,
    receiptMethod: "PAPER",
    receiptPhone: "",
  };

  const openOrderSheetId = paymentModalState.value.orderSheetId;

  if (!openOrderSheetId) return;

  const selectedRequest = payDisplayRequests.value.find(
    (item) =>
      item.status === "SELECTED" &&
      String(item.orderSheetId || "") === String(openOrderSheetId)
  );

  if (selectedRequest) {
    applyCustomerSelectionToPaymentModal(selectedRequest);
  }

  if (dueAmount > 0) {
    autoSendBillToCustomerTablet(openOrderSheetId, dueAmount);
  }
}

function closePaymentModal() {
  resetPaymentPointState();
  resetPaymentCouponState();
  resetPaymentPrepaidState();
  resetPaymentGiftState();

  payDisplayAppliedRequestId = "";
  payDisplayRequestError.value = "";

  paymentModalState.value = {
    isOpen: false,
    orderSheetId: "",
    tableNumber: "",
    displayName: "",
    paymentMethod: "CARD",
    amount: 0,
    paidAmount: 0,
    discounts: [],
    paymentSplits: [],
    customerPhone: "",
    customerName: "",
    marketingConsent: false,
    receiptMethod: "PAPER",
    receiptPhone: "",
  };
}

function closePaymentCompleteModal() {
  paymentCompleteModalState.value = {
    isOpen: false,
    displayName: "",
    paymentMethod: "",
    amount: 0,
    originalAmount: 0,
    discountTotal: 0,
    alreadyPaidAmount: 0,
    isPartial: false,
    remainingAmount: 0,
    paymentSplits: [],
    pointsUsed: 0,
    pointsEarned: 0,
    pointsBalance: null,
    customerPhone: "",
    couponDiscountTotal: 0,
    couponTitles: [],
    receiptMethod: "PAPER",
    receiptPhone: "",
    electronicReceipt: null,
  };
  electronicReceiptRenderPayload.value = null;
}

async function deliverElectronicReceipt(receipt) {
  if (!receipt?.id || !receipt?.payload) return;

  receipt.sending = true;
  receipt.error = "";
  receipt.dryRun = false;

  try {
    electronicReceiptRenderPayload.value = receipt.payload;
    await nextTick();

    const imageDataUrl = await renderReceiptImage(electronicReceiptRef.value);
    const result = await sendElectronicReceipt({
      receiptId: receipt.id,
      imageDataUrl,
      phone: receipt.phone,
    });

    receipt.deliveryStatus = result?.receipt?.deliveryStatus || "SENT";
    receipt.dryRun = result?.dryRun === true;
  } catch (error) {
    console.error("전자 영수증 발송 실패:", error);
    receipt.deliveryStatus = "FAILED";
    receipt.error = error?.message || "전자 영수증 발송 중 문제가 발생했어요.";
  } finally {
    receipt.sending = false;
  }
}

async function retryElectronicReceipt() {
  const receipt = paymentCompleteModalState.value.electronicReceipt;

  if (!receipt || receipt.sending) return;

  await deliverElectronicReceipt(receipt);

  if (receipt.deliveryStatus === "SENT") {
    alert(
      receipt.dryRun
        ? "테스트 발송 모드로 전자 영수증을 처리했어요."
        : "전자 영수증을 다시 발송했어요."
    );
  }
}

async function completePayment() {
  const state = paymentModalState.value;
  if (!state.orderSheetId) return;

  await runGlobalBusy(async () => {
    try {
      // 결제 직전에 주문 합계를 다시 계산해, 그 사이 들어온 주문까지 반영합니다.
      const freshTotals = await recalculateOrderSheetTotals(state.orderSheetId);
      const originalAmount = Math.max(
        0,
        Number(freshTotals?.totalAmount ?? state.amount ?? 0)
      );
      const discounts = normalizePaymentDiscounts(
        state.discounts,
        originalAmount
      );
      const discountAmount = Math.min(
        originalAmount,
        discounts.reduce(
          (acc, discount) => acc + Number(discount.discountAmount || 0),
          0
        )
      );
      const couponIds = paymentCouponIds.value.filter((id) =>
        paymentCouponState.value.coupons.some((coupon) => coupon.id === id)
      );
      const couponDiscountAmount = paymentSelectedCoupons.value.reduce(
        (acc, coupon) => acc + couponDiscountFor(coupon, originalAmount),
        0
      );
      const payableAmount = Math.max(
        0,
        originalAmount -
          Math.min(originalAmount, discountAmount + couponDiscountAmount)
      );
      const alreadyPaidAmount = Number(state.paidAmount || 0);
      const pointsUsed = paymentPointsUsed.value;
      const customerPhone = normalizePhoneNumber(state.customerPhone);
      const dueAmount = Math.max(
        0,
        payableAmount - pointsUsed - alreadyPaidAmount
      );
      const receiptMethod =
        state.receiptMethod === "ELECTRONIC" ? "ELECTRONIC" : "PAPER";
      const receiptPhone =
        receiptMethod === "ELECTRONIC"
          ? normalizeReceiptPhone(state.receiptPhone)
          : "";
      const paymentSplits =
        dueAmount > 0 ? normalizePaymentSplits(state.paymentSplits) : [];
      const splitTotal = paymentSplits.reduce(
        (acc, split) => acc + Number(split.amount || 0),
        0
      );
      const paymentMethod =
        dueAmount <= 0
          ? "DISCOUNT"
          : getRepresentativePaymentMethod(paymentSplits);

      if (receiptMethod === "ELECTRONIC" && !isValidMobilePhone(receiptPhone)) {
        alert("전자 영수증을 받을 휴대폰 번호를 정확히 입력해 주세요.");
        return;
      }

      if (pointsUsed > 0) {
        const rules = paymentPointRules.value;
        const step = Number(rules.redeemStep || 1000);

        if (customerPhone.length < 10) {
          alert("포인트를 사용하려면 고객 전화번호를 입력해 주세요.");
          return;
        }

        if (
          pointsUsed < Number(rules.minRedeem || 1000) ||
          pointsUsed % step !== 0
        ) {
          alert(
            `포인트는 ${formatPrice(rules.minRedeem)}P 이상 ${formatPrice(
              step
            )}P 단위로 사용할 수 있어요.`
          );
          return;
        }
      }

      if (dueAmount > 0 && paymentSplits.length === 0) {
        alert("결제 수단별 금액을 1개 이상 입력해주세요.");
        return;
      }

      if (
        paymentSplits.some(
          (split) => split.method === "PREPAID" && !split.prepaidPassId
        )
      ) {
        alert("선불권 결제는 사용할 선불권을 선택해 주세요.");
        return;
      }

      if (
        paymentSplits.some((split) => split.method === "PREPAID") &&
        !customerPhone
      ) {
        alert("선불권을 사용하려면 고객 전화번호를 입력해 주세요.");
        return;
      }

      // 잔액/사용 한도 초과는 서버도 막지만 화면에서 먼저 알려 줍니다.
      for (const split of paymentSplits) {
        if (split.method !== "PREPAID") continue;

        const pass = (paymentPrepaidState.value.passes || []).find(
          (item) => item.id === split.prepaidPassId
        );

        if (!pass) {
          alert(
            "선택한 선불권을 찾을 수 없어요. 전화번호를 다시 조회해 주세요."
          );
          return;
        }

        const limit = computePassMaxUsable(pass, prepaidPaymentBase.value);

        if (split.amount > limit) {
          alert(
            `선불권은 이번 결제에서 ${formatPrice(
              limit
            )}원까지 사용할 수 있어요.`
          );
          return;
        }
      }

      if (
        paymentSplits.some(
          (split) => split.method === "GIFT_CERT" && !split.giftCode
        )
      ) {
        alert("기프티콘 결제는 사용할 기프티콘 코드를 입력해 주세요.");
        return;
      }

      // 코드 확인 없이 결제되면 어떤 기프티콘인지 알 수 없으므로 먼저 확인을 요구합니다.
      for (const split of paymentSplits) {
        if (split.method !== "GIFT_CERT") continue;

        const gift = paymentGiftState.value[split.id]?.gift || null;

        if (!gift) {
          alert(`${split.giftCode} 코드를 [확인]으로 먼저 조회해 주세요.`);
          return;
        }

        if (gift.blockedReason) {
          alert(`${gift.code} · ${gift.blockedReason}`);
          return;
        }

        if (split.amount > Number(gift.faceValue || 0)) {
          alert(
            `기프티콘 액면가(${formatPrice(
              gift.faceValue
            )}원)보다 많이 사용할 수 없어요.`
          );
          return;
        }
      }

      if (splitTotal > dueAmount) {
        alert(
          `결제 입력 합계가 남은 금액(${formatPrice(dueAmount)}원)보다 커요.`
        );
        return;
      }

      const isPartial = dueAmount > 0 && splitTotal < dueAmount;
      const remainingAfterPayment = Math.max(0, dueAmount - splitTotal);

      if (isPartial) {
        const confirmed = window.confirm(
          `일부만 결제할까요?\n이번 결제 ${formatPrice(
            splitTotal
          )}원 / 남은 금액 ${formatPrice(remainingAfterPayment)}원`
        );

        if (!confirmed) return;
      }

      const paymentResult = await completeOrderSheetPayment({
        orderSheetId: state.orderSheetId,
        tableNumber: state.tableNumber,
        originalAmount,
        discounts,
        paymentSplits,
        couponIds,
        close: !isPartial,
        customerPhone,
        customerName: state.customerName,
        marketingConsent: state.marketingConsent === true,
        pointsUsed,
        receiptMethod,
        receiptPhone,
      });

      const issuedElectronic =
        receiptMethod === "ELECTRONIC" &&
        Array.isArray(paymentResult?.electronicReceipts) &&
        paymentResult.electronicReceipts[0]
          ? paymentResult.electronicReceipts[0]
          : null;

      paymentCompleteModalState.value = {
        isOpen: true,
        displayName: state.displayName,
        paymentMethod,
        amount: splitTotal,
        originalAmount,
        discountTotal: discountAmount,
        couponDiscountTotal: couponDiscountAmount,
        couponTitles: paymentSelectedCoupons.value.map(
          (coupon) => coupon.title
        ),
        alreadyPaidAmount,
        isPartial,
        remainingAmount: remainingAfterPayment,
        paymentSplits,
        pointsUsed: Number(paymentResult?.pointsUsed || 0),
        pointsEarned: Number(paymentResult?.pointsEarned || 0),
        pointsBalance:
          paymentResult?.pointsBalance === undefined ||
          paymentResult?.pointsBalance === null
            ? null
            : Number(paymentResult.pointsBalance),
        customerPhone: paymentResult?.customer?.phone || customerPhone,
        receiptMethod: issuedElectronic ? "ELECTRONIC" : "PAPER",
        receiptPhone: issuedElectronic ? receiptPhone : "",
        receiptNotice:
          receiptMethod === "ELECTRONIC" && !issuedElectronic
            ? "일부 결제에서는 영수증이 발급되지 않아요. 남은 금액까지 결제 완료되면 전자 영수증을 받을 수 있어요."
            : "",
        electronicReceipt: issuedElectronic
          ? {
              id: issuedElectronic.id,
              orderSheetId: issuedElectronic.orderSheetId || state.orderSheetId,
              phone: issuedElectronic.phone || receiptPhone,
              deliveryStatus: issuedElectronic.deliveryStatus || "PENDING",
              payload: issuedElectronic.payload,
              sending: false,
              error: "",
              dryRun: false,
            }
          : null,
      };

      playNotificationSound("paymentComplete", { silent: true });
      closePaymentModal();

      if (paymentCompleteModalState.value.electronicReceipt) {
        await deliverElectronicReceipt(
          paymentCompleteModalState.value.electronicReceipt
        );
      }

      if (isPartial) {
        await loadOrderSheets();
        const refreshed = orderSheetList.value.find(
          (sheet) => sheet.orderSheetId === state.orderSheetId
        );

        if (refreshed && selectedTable.value) {
          selectedTable.value = {
            ...selectedTable.value,
            totalAmount: refreshed.totalAmount,
            paidAmount: refreshed.paidAmount,
            paymentStatus: refreshed.paymentStatus,
          };
        }
      } else {
        closeTableModal();
      }
    } catch (error) {
      console.error("결제 완료 처리 실패:", error);
      alert(error?.message || "결제 처리 중 문제가 발생했어요.");
    }
  }, "결제를 처리하는 중이에요.");
}

function confirmOrderStatusChange(order, nextStatus) {
  const label = nextStatus === "SERVED" ? "제공완료" : "취소";
  const tableName = order.displayName || `No.${order.tableNumber}`;
  const confirmed = window.confirm(`${tableName} 주문을 ${label} 처리할까요?`);

  if (!confirmed) return;

  updateOrderStatus(order, nextStatus);
}

async function updateOrderStatus(order, nextStatus) {
  await runGlobalBusy(async () => {
    try {
      await updateRow("orders", order.id, {
        status: nextStatus,
        updatedAt: nowIso(),
      });

      await recalculateOrderSheetTotals(order.orderSheetId);
    } catch (error) {
      console.error("주문 상태 변경 실패:", error);
      alert("주문 상태 변경 중 문제가 발생했어요.");
    }
  }, "주문 상태를 변경하는 중이에요.");
}

async function finalizeTableCleanup(table) {
  const confirmed = window.confirm(
    `${table.tableLabel} 테이블 정리를 완료할까요?`
  );

  if (!confirmed) return;

  await runGlobalBusy(async () => {
    try {
      await finalizeOrderSheetCleanup({
        orderSheetId: table.orderSheetId,
        tableNumber: table.tableNumber,
      });

      closeTableModal();
      alert("테이블 정리가 완료되었어요.");
    } catch (error) {
      console.error("테이블 정리 완료 처리 실패:", error);
      alert("테이블 정리 완료 처리 중 문제가 발생했어요.");
    }
  }, "테이블을 정리하는 중이에요.");
}

async function activateNextOrderSheet() {
  const table = selectedTable.value;
  if (!table) return;

  const tableNumber = normalizeTableNumber(table.tableNumber);
  if (!tableNumber) return;

  const confirmed = window.confirm(
    `${
      table.tableLabel || `${tableNumber}번 테이블`
    }의 다음 주문서를 새로 열어 활성화할까요?\n기존 마감 주문서 내역은 그대로 유지돼요.`
  );

  if (!confirmed) return;

  await runGlobalBusy(async () => {
    try {
      const result = await getOrCreateOpenOrderSheet(tableNumber);

      closeTableModal();
      alert(
        `${tableNumber}번 테이블의 다음 주문서(${result.orderSheetId})가 활성화되었어요.`
      );
    } catch (error) {
      console.error("다음 주문서 활성화 실패:", error);
      alert("다음 주문서 활성화 중 문제가 발생했어요.");
    }
  }, "다음 주문서를 활성화하는 중이에요.");
}

async function handleScanTableNumberCleanup() {
  if (isTableNumberCleanupScanning.value || isTableNumberCleanupRunning.value) {
    return;
  }

  const confirmed = window.confirm(
    "01 형태로 저장된 테이블 번호를 검사할까요?\n검사만 하고 데이터는 바뀌지 않아요."
  );

  if (!confirmed) return;

  isTableNumberCleanupScanning.value = true;
  tableNumberCleanupResult.value = null;

  try {
    const scanResult = await scanLegacyTableNumbers();
    tableNumberCleanupScan.value = scanResult;

    if (scanResult.total === 0) {
      alert("정리할 대상이 없어요. 테이블 번호가 이미 모두 통일되어 있어요.");
    } else {
      alert(
        `정리 대상 ${scanResult.total}건을 찾았어요.\n"정리 실행"을 누르면 1 형태로 통일돼요.`
      );
    }
  } catch (error) {
    console.error("테이블 번호 정리 검사 실패:", error);
    alert("검사 중 문제가 발생했어요.");
  } finally {
    isTableNumberCleanupScanning.value = false;
  }
}

async function handleRunTableNumberCleanup() {
  if (isTableNumberCleanupRunning.value || isTableNumberCleanupScanning.value) {
    return;
  }

  const scannedTotal = tableNumberCleanupScan.value?.total;
  const confirmed = window.confirm(
    scannedTotal
      ? `검사된 ${scannedTotal}건의 테이블 번호를 1 형태로 정리할까요?\n주문서 · 주문 · 채팅 · 활성 키가 대상이에요.`
      : "테이블 번호 일괄 정리를 실행할까요?\n주문서 · 주문 · 채팅 · 활성 키에서 01 형태를 1 형태로 바꿔요."
  );

  if (!confirmed) return;

  isTableNumberCleanupRunning.value = true;
  tableNumberCleanupProgress.value = "정리 대상을 모으는 중이에요.";
  tableNumberCleanupResult.value = null;

  try {
    const result = await runLegacyTableNumberCleanup({
      onProgress: ({ processed, total }) => {
        tableNumberCleanupProgress.value = `정리하는 중 ${processed} / ${total}건`;
      },
    });

    tableNumberCleanupResult.value = result;
    tableNumberCleanupScan.value = null;

    const successCount = result.updated.reduce(
      (acc, item) => acc + item.count,
      0
    );

    if (result.failed.length === 0) {
      alert(`테이블 번호 정리가 완료됐어요. (성공 ${successCount}건)`);
    } else {
      alert(
        `정리 작업이 끝났어요.\n성공 ${successCount}건 / 실패 ${result.failed.length}건\n아래 실패 목록을 확인하고 다시 시도해 주세요.`
      );
    }
  } catch (error) {
    console.error("테이블 번호 정리 실패:", error);
    alert("정리 중 문제가 발생했어요.");
  } finally {
    isTableNumberCleanupRunning.value = false;
    tableNumberCleanupProgress.value = "";
  }
}

watch(paymentDueAmount, (amount) => {
  if (!paymentModalState.value.isOpen) return;
  if (paymentModalState.value.paymentSplits.length !== 1) return;

  paymentModalState.value.paymentSplits[0].amount = amount;
});

watch(activePaymentRequest, (request) => {
  if (request?.status === "SELECTED") {
    applyCustomerSelectionToPaymentModal(request);
  }
});

onMounted(() => {
  subscribeTableList();
  subscribeOrderSheets();
  subscribeOrders();
  subscribeCategories();
  subscribeProducts();
  subscribePayDisplayRequests();
  loadPaymentPointRules();
});

onUnmounted(() => {
  stopQuestClaimPolling();
  if (unsubscribeOrderSheets) unsubscribeOrderSheets();
  if (unsubscribeTableMaster) unsubscribeTableMaster();
  if (unsubscribeOrders) unsubscribeOrders();
  if (unsubscribeCategories) unsubscribeCategories();
  if (unsubscribeProducts) unsubscribeProducts();
  if (unsubscribePayDisplayRequests) unsubscribePayDisplayRequests();
});
</script>

<style scoped lang="scss">
.tablet-admin-view {
  min-height: 100vh;
  padding: 20px;
  background: #0f172a;
  color: #fff;
  overflow-x: hidden;
}
.tablet-header,
.table-card-top,
.list-card-head,
.modal-head,
.list-card-bottom,
.modal-info-row,
.manual-option-group-head,
.manual-option-footer,
.manual-cart-footer {
  display: flex;
  justify-content: space-between;
  gap: 12px;
}
.tablet-header {
  align-items: flex-start;
  margin-bottom: 18px;
}
.header-left .eyebrow {
  margin: 0 0 6px;
  font-size: 12px;
  font-weight: 700;
  letter-spacing: 0.12em;
  color: rgba(255, 255, 255, 0.55);
}
.header-left h1 {
  margin: 0;
  font-size: 32px;
  font-weight: 800;
}
.header-summary {
  min-width: 140px;
  height: 48px;
  padding: 0 16px;
  border-radius: 14px;
  background: rgba(255, 255, 255, 0.08);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 14px;
  font-weight: 800;
}
.header-right {
  display: flex;
  align-items: center;
  gap: 10px;
}
.header-logout {
  height: 48px;
  padding: 0 18px;
  border-radius: 14px;
  border: 1px solid rgba(255, 255, 255, 0.18);
  background: transparent;
  color: rgba(255, 255, 255, 0.75);
  font-size: 14px;
  font-weight: 700;
  cursor: pointer;

  &:hover {
    background: rgba(255, 255, 255, 0.08);
    color: #fff;
  }
}
.tab-section {
  margin-bottom: 18px;
  min-width: 0;
}
.tab-scroll {
  display: flex;
  gap: 10px;
  overflow-x: auto;
  padding-bottom: 4px;
  max-width: 100%;
  -webkit-overflow-scrolling: touch;
  overscroll-behavior-x: contain;
}
.tab-scroll::-webkit-scrollbar {
  display: none;
}
.tab-button {
  height: 42px;
  padding: 0 16px;
  border: none;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.08);
  color: rgba(255, 255, 255, 0.78);
  font-size: 13px;
  font-weight: 700;
  cursor: pointer;
  white-space: nowrap;
}
.tab-button.active {
  background: #fff;
  color: #111827;
}
.content-section {
  min-height: calc(100vh - 160px);
}
.tab-panel {
  display: grid;
  gap: 16px;
}
.panel-head h2 {
  margin: 0 0 6px;
  font-size: 24px;
  font-weight: 800;
}
.panel-head p {
  margin: 0;
  font-size: 14px;
  color: rgba(255, 255, 255, 0.68);
}
.empty-box,
.list-card,
.recipe-card,
.modal-card {
  border-radius: 22px;
  background: rgba(255, 255, 255, 0.08);
}
.empty-box {
  min-height: 220px;
  display: flex;
  align-items: center;
  justify-content: center;
}
.empty-box p {
  margin: 0;
  font-size: 14px;
  color: rgba(255, 255, 255, 0.72);
}
.table-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 14px;
}
.maintenance-box {
  display: grid;
  gap: 12px;
  border-radius: 22px;
  background: rgba(255, 255, 255, 0.06);
  padding: 18px;
}
.maintenance-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  flex-wrap: wrap;
}
.maintenance-head h3 {
  margin: 0 0 6px;
  font-size: 17px;
  font-weight: 800;
}
.maintenance-head p {
  margin: 0;
  font-size: 13px;
  line-height: 1.6;
  color: rgba(255, 255, 255, 0.68);
}
.maintenance-actions {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
}
.maintenance-actions button {
  height: 38px;
  padding: 0 14px;
  border: none;
  border-radius: 12px;
  background: #fff;
  color: #111827;
  font-size: 13px;
  font-weight: 800;
  cursor: pointer;
}
.maintenance-actions button.ghost {
  background: rgba(255, 255, 255, 0.14);
  color: #fff;
}
.maintenance-actions button:disabled {
  opacity: 0.55;
  cursor: default;
}
.maintenance-progress {
  margin: 0;
  font-size: 13px;
  font-weight: 700;
  color: #bfdbfe;
}
.maintenance-summary {
  display: grid;
  gap: 6px;
  font-size: 13px;
  color: rgba(255, 255, 255, 0.8);
}
.maintenance-summary strong {
  font-size: 14px;
  font-weight: 800;
  color: #fff;
}
.maintenance-summary ul {
  display: grid;
  gap: 4px;
  margin: 0;
  padding-left: 18px;
  color: rgba(255, 255, 255, 0.72);
}
.maintenance-fail {
  display: grid;
  gap: 8px;
  border-radius: 14px;
  background: rgba(252, 165, 165, 0.12);
  padding: 12px;
  color: #fecaca;
}
.maintenance-fail p {
  margin: 0;
}
.maintenance-fail button {
  justify-self: start;
  height: 34px;
  padding: 0 12px;
  border: none;
  border-radius: 10px;
  background: #fff;
  color: #111827;
  font-size: 12px;
  font-weight: 800;
  cursor: pointer;
}
.table-card {
  border: none;
  border-radius: 22px;
  background: rgba(255, 255, 255, 0.08);
  color: #fff;
  padding: 16px;
  text-align: left;
  cursor: pointer;
  min-height: 220px;
  display: flex;
  flex-direction: column;
  gap: 14px;
}
.table-card.paid {
  outline: 2px solid rgba(52, 211, 153, 0.35);
}
.table-card.is-empty {
  background: rgba(255, 255, 255, 0.03);
  border: 1px dashed rgba(255, 255, 255, 0.14);
  cursor: default;
}
.table-card:disabled {
  opacity: 1;
  color: #fff;
}
.table-card.is-empty .table-card-title strong {
  color: rgba(255, 255, 255, 0.62);
}
.table-amount.is-empty {
  color: rgba(255, 255, 255, 0.35);
}
.status-badge.is-empty {
  background: rgba(255, 255, 255, 0.06);
  color: rgba(255, 255, 255, 0.55);
}
.status-badge {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 72px;
  height: 26px;
  padding: 0 10px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.12);
  font-size: 11px;
  font-weight: 800;
}
.table-card-top strong,
.list-card-head strong,
.manual-cart-body strong {
  font-size: 18px;
  font-weight: 800;
}
.table-card-title {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}
.table-nickname {
  max-width: 140px;
  overflow: hidden;
  padding: 3px 10px;
  border-radius: 999px;
  background: rgba(96, 165, 250, 0.18);
  color: #bfdbfe;
  font-size: 12px;
  font-weight: 800;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.table-location,
.list-card-head p,
.recipe-menu-button-left p,
.manual-product-button p,
.manual-option-button p {
  margin: 0;
  font-size: 12px;
  color: rgba(255, 255, 255, 0.62);
}
.order-guest-name {
  margin-right: 6px;
  font-weight: 800;
  color: #fcd34d;
}
.table-amount {
  margin: 0;
  font-size: 28px;
  font-weight: 800;
}
.table-tag-list {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 10px;
}
.table-tag {
  display: inline-flex;
  align-items: center;
  min-height: 24px;
  padding: 3px 8px;
  border: 1px solid rgba(250, 204, 21, 0.3);
  border-radius: 999px;
  background: rgba(250, 204, 21, 0.12);
  color: #fde68a;
  font-size: 11px;
  font-weight: 800;
}
.table-card-bottom {
  margin-top: auto;
}
.table-preview-list,
.table-order-list,
.order-item-list,
.list-card-wrap,
.recipe-menu-list,
.manual-product-list,
.manual-cart-list,
.manual-option-button-list {
  display: grid;
  gap: 10px;
}

.manual-product-list,
.manual-cart-list {
  overflow-y: auto;
  max-height: calc(70vh - 140px);
}

.manual-product-list::-webkit-scrollbar,
.manual-cart-list::-webkit-scrollbar {
  width: 8px;
}

.manual-product-list::-webkit-scrollbar-track,
.manual-cart-list::-webkit-scrollbar-track {
  background: rgba(255, 255, 255, 0.05);
  border-radius: 4px;
}

.manual-product-list::-webkit-scrollbar-thumb,
.manual-cart-list::-webkit-scrollbar-thumb {
  background: rgba(255, 255, 255, 0.2);
  border-radius: 4px;
}

.manual-product-list::-webkit-scrollbar-thumb:hover,
.manual-cart-list::-webkit-scrollbar-thumb:hover {
  background: rgba(255, 255, 255, 0.3);
}
.table-preview-list span {
  font-size: 12px;
  color: rgba(255, 255, 255, 0.76);
}
.table-order-card {
  padding: 14px;
  border-radius: 16px;
  background: rgba(255, 255, 255, 0.06);
}
.table-order-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 12px;
  padding-bottom: 12px;
  border-bottom: 1px solid rgba(255, 255, 255, 0.08);
}
.table-order-head strong {
  font-size: 14px;
  font-weight: 800;
}
.table-order-head p {
  margin: 6px 0 0;
  font-size: 12px;
  line-height: 1.5;
  color: rgba(255, 255, 255, 0.62);
  white-space: pre-wrap;
}
.table-order-head-right {
  display: grid;
  justify-items: end;
  gap: 8px;
  flex-shrink: 0;
}
.table-order-head-right > strong {
  font-size: 14px;
  font-weight: 800;
  color: #bfdbfe;
}
.table-order-actions {
  display: flex;
  justify-content: flex-end;
  margin-top: 12px;
  padding-top: 12px;
  border-top: 1px solid rgba(255, 255, 255, 0.08);
}
.more-preview {
  color: #bfdbfe;
  font-weight: 800;
}
.no-preview,
.modal-empty-text {
  margin: 0;
  font-size: 12px;
  color: rgba(255, 255, 255, 0.5);
}
.payment-gift-state-list {
  display: grid;
  gap: 4px;
  margin-top: 8px;
}
.payment-gift-state-list .modal-empty-text.warning {
  color: #fbbf24;
}
.list-card {
  padding: 16px;
}
.list-card-head {
  align-items: flex-start;
  margin-bottom: 14px;
}
.order-item-row {
  display: flex;
  justify-content: space-between;
  gap: 12px;
  padding: 12px;
  border-radius: 16px;
  background: rgba(255, 255, 255, 0.06);
}
.order-item-left {
  min-width: 0;
  flex: 1;
}
.order-item-left > span {
  display: block;
  font-size: 12px;
  color: rgba(255, 255, 255, 0.62);
}
.order-option-list,
.manual-cart-option-list {
  display: grid;
  gap: 4px;
  margin-top: 8px;
}
.order-option-row,
.manual-cart-option-row {
  display: grid;
  grid-template-columns: auto 1fr auto;
  gap: 8px;
  font-size: 12px;
}
.order-item-right,
.product-total {
  flex-shrink: 0;
  font-size: 14px;
  font-weight: 800;
}
.order-item-right {
  display: grid;
  justify-items: end;
  gap: 8px;
}
.recipe-view-button {
  height: 32px;
  padding: 0 12px;
  border: none;
  border-radius: 10px;
  background: rgba(255, 255, 255, 0.14);
  color: #fff;
  font-size: 12px;
  font-weight: 800;
  cursor: pointer;
}
.request-message-box {
  margin-top: 12px;
  padding: 12px 14px;
  border-radius: 16px;
  background: rgba(255, 255, 255, 0.06);
}
.request-message-box span {
  display: block;
  margin-bottom: 6px;
  font-size: 12px;
  color: rgba(255, 255, 255, 0.55);
}
.request-message-box p {
  margin: 0;
  font-size: 13px;
  line-height: 1.6;
  white-space: pre-wrap;
}
.list-card-bottom strong {
  font-size: 20px;
  font-weight: 800;
}
.action-row {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
}
.action-row button,
.modal-action-grid button,
.confirm-button,
.quick-button,
.send-button {
  height: 38px;
  padding: 0 14px;
  border: none;
  border-radius: 12px;
  background: #fff;
  color: #111827;
  font-size: 13px;
  font-weight: 800;
  cursor: pointer;
}
.action-row button.danger,
.manual-cart-actions .danger {
  background: rgba(252, 165, 165, 0.14);
  color: #fecaca;
}

.recipe-search-box input,
.manual-search-box input {
  min-height: 84px;
  resize: none;
  border: none;
  outline: none;
  border-radius: 16px;
  background: rgba(255, 255, 255, 0.1);
  color: #fff;
  padding: 14px;
  font-size: 14px;
  line-height: 1.6;
}
.recipe-search-box input,
.manual-search-box input {
  min-height: unset;
  height: 46px;
}
.category-filter-scroll {
  display: flex;
  gap: 8px;
  margin: 10px 0 12px;
  width: 100%;
  min-width: 0;
  overflow-x: scroll;
  overflow-y: hidden;
  padding: 0 2px 8px;
  max-width: 100%;
  -webkit-overflow-scrolling: touch;
  overscroll-behavior-x: contain;
  touch-action: pan-x;
}
.category-filter-button {
  flex: 0 0 auto;
  height: 34px;
  padding: 0 12px;
  border: none;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.08);
  color: rgba(255, 255, 255, 0.72);
  font-size: 12px;
  font-weight: 800;
  cursor: pointer;
  white-space: nowrap;
}
.category-filter-button.active {
  background: #fff;
  color: #111827;
}
.recipe-layout,
.manual-add-layout {
  display: grid;
  grid-template-columns: 1fr;
  gap: 16px;
  min-width: 0;
  width: 100%;
}
.recipe-menu-panel {
  min-width: 0;
  width: 100%;
  padding: 18px;
  border-radius: 22px;
  background: rgba(255, 255, 255, 0.08);
  overflow: hidden;
}
.manual-add-layout {
  grid-template-columns: 320px 1fr;
}
.recipe-card,
.manual-product-panel,
.manual-cart-panel,
.manual-option-group {
  min-height: 320px;
  padding: 18px;
}

.manual-product-panel,
.manual-cart-panel {
  display: flex;
  flex-direction: column;
  max-height: 70vh;
  overflow: hidden;
}

.manual-custom-product {
  margin-bottom: 12px;
  padding: 14px;
  border-radius: 16px;
  background: rgba(255, 255, 255, 0.08);
}

.manual-custom-product-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  margin-bottom: 10px;
}

.manual-custom-product-head strong {
  font-size: 14px;
  font-weight: 800;
}

.manual-custom-product-head span {
  font-size: 11px;
  color: rgba(255, 255, 255, 0.62);
}

.manual-custom-product-form {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: 8px;
}

.manual-custom-product-form input {
  width: 100%;
  min-width: 0;
  height: 42px;
  padding: 0 12px;
  border: none;
  outline: none;
  border-radius: 12px;
  background: rgba(255, 255, 255, 0.1);
  color: #fff;
  font-size: 14px;
}

.manual-product-panel .manual-product-list,
.manual-cart-panel .manual-cart-list {
  flex: 1;
  min-height: 0;
}
.recipe-card-head h3,
.modal-head h3 {
  margin: 0 0 8px;
  font-size: 24px;
  font-weight: 800;
}
.recipe-card-head p,
.modal-head p {
  margin: 0;
  font-size: 13px;
  color: rgba(255, 255, 255, 0.66);
}
.recipe-content {
  display: grid;
  gap: 14px;
}
.recipe-section-box {
  padding: 16px;
  border-radius: 16px;
  background: rgba(255, 255, 255, 0.06);
}
.recipe-section-box h4,
.manual-cart-panel h4,
.manual-option-group-head h4 {
  margin: 0 0 12px;
  font-size: 17px;
  font-weight: 800;
}
.recipe-ingredient-list,
.recipe-step-list,
.recipe-tip-list {
  display: grid;
  gap: 10px;
}
.recipe-ingredient-row {
  display: flex;
  justify-content: space-between;
  gap: 12px;
  padding: 10px 12px;
  border-radius: 12px;
  background: rgba(255, 255, 255, 0.05);
}
.recipe-step-row,
.recipe-tip-row {
  display: flex;
  align-items: flex-start;
  gap: 10px;
}
.recipe-step-row p,
.recipe-tip-row p,
.recipe-free-text {
  margin: 0;
  font-size: 14px;
  line-height: 1.7;
  white-space: pre-wrap;
}
.step-no {
  width: 24px;
  height: 24px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.12);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 12px;
  font-weight: 800;
  flex-shrink: 0;
}
.modal-overlay {
  position: fixed;
  inset: 0;
  background: rgba(2, 6, 23, 0.85);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 200;
  padding: 20px;
}
.modal-card {
  width: 100%;
  max-width: 760px;
  padding: 20px;
  background: rgba(15, 23, 42, 0.96);
  border-radius: 18px;
  box-shadow: 0 20px 60px rgba(0, 0, 0, 0.35);
  max-height: 90vh;
  overflow-y: auto;
}

.manual-add-modal {
  max-width: 1100px;
}

.table-detail-modal {
  max-width: 640px;
}
.modal-nickname-row {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}
.nickname-change-button {
  flex-shrink: 0;
  height: 30px;
  padding: 0 12px;
  border: 1px solid rgba(255, 255, 255, 0.22);
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.1);
  color: #fff;
  font-size: 12px;
  font-weight: 700;
  cursor: pointer;
}
.modal-section {
  margin-bottom: 16px;
}
.modal-info-row,
.modal-preview-row {
  align-items: center;
  padding: 10px 12px;
  border-radius: 14px;
  background: rgba(255, 255, 255, 0.06);
}
.modal-preview-list {
  display: grid;
  gap: 8px;
}
.close-button {
  width: 38px;
  height: 38px;
  border: none;
  border-radius: 12px;
  background: rgba(255, 255, 255, 0.1);
  color: #fff;
  font-size: 14px;
  font-weight: 800;
  cursor: pointer;
}
.modal-action-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 10px;
}
.modal-action-grid .activate-next-button {
  grid-column: 1 / -1;
  height: 48px;
  padding: 0 16px;
  background: linear-gradient(135deg, #34d399, #10b981);
  color: #052e16;
  font-size: 15px;
  box-shadow: 0 6px 16px rgba(16, 185, 129, 0.3);
}
.payment-method-grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 10px;
}
.payment-method-button {
  height: 48px;
  border: none;
  border-radius: 14px;
  background: rgba(255, 255, 255, 0.08);
  color: #fff;
  font-size: 14px;
  font-weight: 800;
  cursor: pointer;
}
.payment-method-button.active {
  background: #fff;
  color: #111827;
}
.section-title-row {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 12px;
}
.section-title-row h4 {
  margin: 0;
}
.section-action-row {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 8px;
}
.payment-edit-list,
.payment-complete-split-list {
  display: grid;
  gap: 10px;
}
.payment-edit-row {
  display: grid;
  gap: 8px;
  align-items: center;
  padding: 12px;
  border-radius: 14px;
  background: rgba(255, 255, 255, 0.06);
}
.payment-edit-row.discount-row {
  grid-template-columns: minmax(0, 1fr) 96px 120px auto;
}
.payment-edit-row.split-row {
  grid-template-columns: 108px minmax(0, 0.9fr) minmax(0, 1fr) auto auto;
}
.payment-edit-row.split-row .split-pass-select {
  min-width: 0;
}
.payment-edit-row.split-row .split-approval-input {
  grid-column: 1 / -1;
}
.payment-edit-row.points-phone-row {
  grid-template-columns: minmax(0, 1fr);
}
.payment-edit-row.points-use-row {
  grid-template-columns: minmax(0, 1fr) auto;
}
.points-expiring-text {
  color: rgba(253, 224, 71, 0.9);
}
.points-earn-text {
  color: rgba(134, 239, 172, 0.9);
}
.coupon-row {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  align-items: center;
  gap: 4px 10px;
  padding: 10px 12px;
  border-radius: 14px;
  background: rgba(255, 255, 255, 0.06);
  cursor: pointer;
}
.coupon-row.selected {
  background: rgba(99, 102, 241, 0.28);
  outline: 1px solid rgba(129, 140, 248, 0.7);
}
.coupon-row input {
  grid-row: span 2;
  width: 18px;
  height: 18px;
  accent-color: #6366f1;
  cursor: pointer;
}
.coupon-row input:disabled {
  cursor: not-allowed;
}
.coupon-row .coupon-title {
  font-size: 14px;
  font-weight: 700;
  color: #fff;
}
.coupon-row .coupon-meta {
  font-size: 12px;
  color: rgba(203, 213, 225, 0.85);
}
.consent-check {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 10px;
  font-size: 13px;
  font-weight: 600;
  color: rgba(226, 232, 240, 0.92);
  cursor: pointer;
}
.consent-check input {
  width: 16px;
  height: 16px;
  accent-color: #6366f1;
  cursor: pointer;
}
.payment-edit-row input,
.payment-edit-row select {
  width: 100%;
  min-width: 0;
  height: 38px;
  padding: 0 10px;
  border: none;
  outline: none;
  border-radius: 10px;
  background: rgba(255, 255, 255, 0.1);
  color: #fff;
  font-size: 13px;
}
.payment-edit-row option {
  color: #111827;
}
.danger-small-button {
  height: 38px;
  padding: 0 12px;
  border: none;
  border-radius: 10px;
  background: rgba(252, 165, 165, 0.14);
  color: #fecaca;
  font-size: 12px;
  font-weight: 800;
  cursor: pointer;
}
.danger-small-button:disabled {
  opacity: 0.4;
  cursor: not-allowed;
}
.payment-balance-box {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 10px;
  margin-top: 12px;
}
.payment-balance-box > div {
  padding: 12px;
  border-radius: 14px;
  background: rgba(255, 255, 255, 0.06);
}
.payment-balance-box span {
  display: block;
  margin-bottom: 6px;
  font-size: 12px;
  color: rgba(255, 255, 255, 0.62);
}
.payment-balance-box strong {
  font-size: 16px;
}
.payment-balance-box .warning strong {
  color: #fcd34d;
}
.payment-complete-modal {
  max-width: 480px;
  text-align: center;
}
.receipt-method-options {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 10px;
  margin-top: 10px;
}
.receipt-method-option {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  padding: 12px;
  border: 1px solid rgba(255, 255, 255, 0.16);
  border-radius: 12px;
  background: rgba(255, 255, 255, 0.04);
  cursor: pointer;
  font-weight: 700;
}
.receipt-method-option.active {
  border-color: rgba(246, 198, 106, 0.72);
  background: rgba(246, 198, 106, 0.14);
  color: #ffe3a8;
}
.receipt-method-option input {
  accent-color: #f6c66a;
}
.electronic-receipt-fields {
  margin-top: 12px;
}
.electronic-receipt-fields input {
  width: 100%;
  box-sizing: border-box;
  padding: 12px 14px;
  border: 1px solid rgba(255, 255, 255, 0.16);
  border-radius: 12px;
  background: rgba(255, 255, 255, 0.06);
  color: #ffffff;
  font-size: 15px;
}
.electronic-receipt-render-host {
  position: fixed;
  left: -10000px;
  top: 0;
  z-index: -1;
  pointer-events: none;
}
.order-sheet-tag-modal {
  max-width: 560px;
}
.table-nickname-modal {
  max-width: 480px;
}
.table-nickname-modal-helper {
  margin: 10px 0 0;
  font-size: 12px;
  line-height: 1.6;
  color: rgba(255, 255, 255, 0.62);
}
.table-nickname-modal-error {
  margin: 6px 0 0;
  font-size: 12px;
  font-weight: 800;
  color: #fca5a5;
}
.table-alert-modal {
  max-width: 520px;
}
.table-alert-hint {
  margin: 8px 0 0;
  font-size: 12px;
  line-height: 1.6;
  color: rgba(255, 255, 255, 0.62);
}
.table-alert-kind-row {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
.table-alert-kind-button {
  min-height: 38px;
  padding: 0 12px;
  border: 1px solid rgba(255, 255, 255, 0.14);
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.08);
  color: #fff;
  font-size: 13px;
  font-weight: 800;
  cursor: pointer;
}
.table-alert-kind-button.active {
  border-color: rgba(248, 113, 113, 0.72);
  background: rgba(248, 113, 113, 0.18);
  color: #fecaca;
}
.table-alert-message {
  width: 100%;
  margin-top: 10px;
  padding: 12px;
  border: 1px solid rgba(255, 255, 255, 0.14);
  border-radius: 14px;
  background: rgba(255, 255, 255, 0.06);
  color: #fff;
  font-size: 14px;
  line-height: 1.6;
  resize: vertical;
}
.table-alert-message:focus {
  outline: none;
  border-color: rgba(99, 102, 241, 0.72);
}
.table-alert-recipient-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  margin: 14px 0 8px;
}
.table-alert-recipient-head strong {
  font-size: 13px;
  color: rgba(255, 255, 255, 0.78);
}
.table-alert-recipient-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
  max-height: 200px;
  overflow-y: auto;
}
.table-alert-recipient {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 9px 12px;
  border: 1px solid rgba(255, 255, 255, 0.12);
  border-radius: 12px;
  background: rgba(255, 255, 255, 0.05);
  cursor: pointer;
}
.table-alert-recipient.is-disabled {
  opacity: 0.45;
  cursor: not-allowed;
}
.table-alert-recipient input {
  width: 18px;
  height: 18px;
  accent-color: #6366f1;
}
.table-alert-recipient-name {
  font-size: 14px;
  font-weight: 700;
}
.table-alert-recipient em {
  margin-left: auto;
  font-size: 12px;
  font-style: normal;
  color: rgba(255, 255, 255, 0.55);
}
.table-alert-badge {
  padding: 3px 8px;
  border-radius: 999px;
  background: rgba(52, 211, 153, 0.18);
  color: #a7f3d0;
  font-size: 11px;
  font-weight: 800;
}
.table-alert-preview {
  margin: 12px 0 0;
  padding: 12px;
  border-radius: 14px;
  border: 1px solid rgba(255, 255, 255, 0.1);
  background: rgba(15, 23, 42, 0.72);
  color: #e2e8f0;
  font-size: 13px;
  line-height: 1.6;
  white-space: pre-wrap;
}
.order-sheet-tag-preset-list,
.selected-order-sheet-tag-list {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
.order-sheet-tag-button,
.selected-order-sheet-tag {
  min-height: 38px;
  padding: 0 12px;
  border: 1px solid rgba(255, 255, 255, 0.14);
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.08);
  color: #fff;
  font-size: 13px;
  font-weight: 800;
  cursor: pointer;
}
.order-sheet-tag-button.active {
  border-color: rgba(250, 204, 21, 0.72);
  background: rgba(250, 204, 21, 0.16);
  color: #fde68a;
}
.selected-order-sheet-tag {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  border-color: rgba(250, 204, 21, 0.34);
  background: rgba(250, 204, 21, 0.12);
  color: #fde68a;
}
.selected-order-sheet-tag strong {
  color: #fecaca;
}
.order-sheet-tag-input-row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: 8px;
}
.order-sheet-tag-input-row input {
  width: 100%;
  min-width: 0;
  height: 42px;
  padding: 0 12px;
  border: none;
  outline: none;
  border-radius: 12px;
  background: rgba(255, 255, 255, 0.1);
  color: #fff;
  font-size: 14px;
}
.payment-complete-icon {
  width: 72px;
  height: 72px;
  margin: 0 auto 16px;
  border-radius: 24px;
  background: rgba(52, 211, 153, 0.18);
  color: #a7f3d0;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 34px;
}
.modal-head.center {
  justify-content: center;
  text-align: center;
}
.manual-add-modal {
  max-width: 1100px;
}
.manual-product-button,
.manual-option-button,
.recipe-menu-button {
  width: 100%;
  min-height: 48px;
  padding: 14px;
  border: none;
  border-radius: 16px;
  background: rgba(255, 255, 255, 0.08);
  color: #fff;
  text-align: left;
  cursor: pointer;
}
.recipe-menu-button,
.manual-product-button,
.manual-option-button {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  min-width: 0;
}
.recipe-menu-button-left {
  min-width: 0;
}
.recipe-menu-button-left strong,
.recipe-menu-button-left p {
  overflow-wrap: anywhere;
}
.recipe-menu-button-left p {
  white-space: pre-line;
}
.recipe-menu-button.active {
  background: #fff;
  color: #111827;
}
.recipe-menu-button.active p,
.recipe-menu-button.active .recipe-badge {
  color: rgba(17, 24, 39, 0.72);
}
.recipe-badge {
  flex-shrink: 0;
  max-width: 88px;
  text-align: right;
  font-size: 11px;
  font-weight: 800;
  color: #bfdbfe;
  white-space: nowrap;
}
.manual-product-button span,
.manual-option-button span {
  font-size: 11px;
  font-weight: 800;
  color: #bfdbfe;
}
.manual-option-button.selected {
  outline: 2px solid rgba(255, 255, 255, 0.28);
}
.manual-option-button.soldout {
  opacity: 0.5;
  cursor: not-allowed;
}
.manual-cart-row {
  padding: 12px;
  border-radius: 16px;
  background: rgba(255, 255, 255, 0.08);
}
.manual-cart-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 10px;
  flex-wrap: wrap;
}
.manual-cart-actions button,
.quantity-controller button {
  height: 34px;
  padding: 0 12px;
  border: none;
  border-radius: 10px;
  background: #fff;
  color: #111827;
  font-size: 12px;
  font-weight: 800;
  cursor: pointer;
}
.quantity-controller {
  display: flex;
  align-items: center;
  gap: 8px;
}
.quantity-controller span,
.manual-cart-actions span {
  min-width: 18px;
  text-align: center;
  font-size: 13px;
  font-weight: 800;
}
.compact {
  min-height: 120px;
}

.recipe-modal {
  max-width: 840px;
}

.modal-head-actions {
  display: flex;
  align-items: center;
  gap: 10px;
}

.modal-preview-row {
  display: flex;
  justify-content: space-between;
  gap: 12px;
  border: none;
  color: #fff;
  text-align: left;
  cursor: pointer;
}

.modal-preview-row:focus-visible,
.recipe-view-button:focus-visible {
  outline: 2px solid rgba(255, 255, 255, 0.5);
  outline-offset: 2px;
}

.fade-enter-active,
.fade-leave-active {
  transition: opacity 0.2s ease;
}
.fade-enter-from,
.fade-leave-to {
  opacity: 0;
}

.quest-panel-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
}

.quest-refresh-button {
  flex-shrink: 0;
  height: 40px;
  padding: 0 16px;
  border: 1px solid rgba(255, 255, 255, 0.2);
  border-radius: 12px;
  background: rgba(255, 255, 255, 0.1);
  color: #fff;
  font-size: 13px;
  font-weight: 800;
  cursor: pointer;
}

.quest-refresh-button:disabled {
  opacity: 0.55;
  cursor: default;
}

.quest-summary-row {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 12px;
}

.quest-summary-chip {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 14px 16px;
  border: 1px solid rgba(255, 255, 255, 0.1);
  border-radius: 18px;
  background: rgba(255, 255, 255, 0.06);
}

.quest-summary-chip span {
  font-size: 13px;
  color: rgba(255, 255, 255, 0.68);
}

.quest-summary-chip strong {
  font-size: 22px;
  font-weight: 800;
}

.quest-summary-chip.is-pending strong {
  color: #f5d58a;
}

.quest-summary-chip.is-delivered strong {
  color: #86efac;
}

.quest-summary-chip.is-rejected strong {
  color: #fecaca;
}

.quest-claim-error {
  margin: 0;
  padding: 12px 16px;
  border-radius: 14px;
  background: rgba(248, 113, 113, 0.16);
  color: #fecaca;
  font-size: 13px;
  font-weight: 700;
}

.quest-claim-list {
  display: grid;
  gap: 12px;
}

.quest-claim-card {
  display: grid;
  gap: 12px;
}

.quest-claim-card.is-history {
  background: rgba(255, 255, 255, 0.05);
}

.quest-claim-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
}

.quest-claim-head > div {
  min-width: 0;
  display: grid;
  gap: 4px;
}

.quest-claim-table {
  font-size: 12px;
  font-weight: 800;
  letter-spacing: 0.04em;
  color: #f5d58a;
}

.quest-claim-head strong {
  font-size: 17px;
  font-weight: 800;
  line-height: 1.35;
  word-break: break-word;
}

.quest-status-badge {
  flex-shrink: 0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 76px;
  height: 28px;
  padding: 0 12px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.12);
  font-size: 12px;
  font-weight: 800;
  white-space: nowrap;
}

.quest-status-badge.is-pending {
  background: rgba(245, 213, 138, 0.18);
  color: #f5d58a;
}

.quest-status-badge.is-delivered {
  background: rgba(134, 239, 172, 0.18);
  color: #86efac;
}

.quest-status-badge.is-rejected {
  background: rgba(252, 165, 165, 0.18);
  color: #fecaca;
}

.quest-claim-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 6px 16px;
  font-size: 12px;
  color: rgba(255, 255, 255, 0.62);
}

.quest-claim-reward {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 12px 14px;
  border-radius: 14px;
  background: rgba(245, 213, 138, 0.1);
}

.quest-claim-reward span {
  flex-shrink: 0;
  font-size: 12px;
  font-weight: 700;
  color: rgba(255, 255, 255, 0.6);
}

.quest-claim-reward strong {
  font-size: 15px;
  font-weight: 800;
  color: #f5d58a;
}

.quest-claim-checks {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.quest-claim-checks span {
  padding: 5px 10px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.08);
  color: rgba(255, 255, 255, 0.62);
  font-size: 12px;
  font-weight: 700;
}

.quest-claim-checks span.ok {
  background: rgba(134, 239, 172, 0.14);
  color: #86efac;
}

.quest-claim-checks span.warn {
  background: rgba(251, 191, 36, 0.18);
  color: #fbbf24;
}

.quest-claim-actions button {
  min-width: 120px;
  height: 44px;
  font-size: 14px;
}

.quest-claim-actions button:disabled {
  opacity: 0.55;
  cursor: default;
}

.quest-claim-readonly {
  margin: 0;
  font-size: 12px;
  color: rgba(255, 255, 255, 0.55);
}

.quest-claim-reason {
  margin: 0;
  font-size: 12px;
  color: #fecaca;
}

.quest-history {
  display: grid;
  gap: 12px;
  margin-top: 6px;
}

.quest-history-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.quest-history-head h3 {
  margin: 0;
  font-size: 17px;
  font-weight: 800;
}

.quest-history-head span {
  font-size: 13px;
  color: rgba(255, 255, 255, 0.6);
}

@media (max-width: 1280px) {
  .table-grid {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }

  .recipe-layout {
    grid-template-columns: 1fr;
  }
}
@media (max-width: 1100px) {
  .manual-add-layout {
    grid-template-columns: 1fr;
  }
}

@media (max-width: 960px) {
  .table-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 720px) {
  .tablet-admin-view {
    padding: 12px;
  }

  .tablet-header {
    flex-direction: column;
    align-items: stretch;
  }

  .header-summary {
    width: 100%;
  }

  .quest-panel-head {
    flex-direction: column;
    align-items: stretch;
  }

  .quest-refresh-button {
    width: 100%;
  }

  .quest-summary-row {
    grid-template-columns: 1fr;
  }

  .table-grid {
    grid-template-columns: 1fr;
  }

  .tab-panel,
  .recipe-layout,
  .recipe-menu-panel,
  .recipe-card,
  .manual-add-layout,
  .manual-product-panel,
  .manual-cart-panel {
    min-width: 0;
  }

  .list-card-head,
  .list-card-bottom,
  .table-order-head,
  .order-item-row,
  .modal-info-row,
  .manual-option-group-head,
  .manual-option-footer,
  .manual-cart-footer {
    flex-direction: column;
    align-items: stretch;
  }

  .order-item-right {
    justify-items: stretch;
  }

  .action-row button,
  .modal-action-grid button,
  .confirm-button,
  .quick-button,
  .send-button,
  .recipe-view-button {
    width: 100%;
  }

  .modal-overlay {
    align-items: flex-end;
    padding: 10px;
  }

  .modal-card {
    max-height: 92vh;
    border-radius: 22px;
    padding: 18px;
  }

  .modal-head {
    align-items: flex-start;
    gap: 14px;
    margin-bottom: 18px;
  }

  .modal-head > div:first-child {
    min-width: 0;
    display: grid;
    gap: 6px;
  }

  .modal-head-actions {
    width: 100%;
    justify-content: space-between;
  }

  .close-button {
    flex-shrink: 0;
  }

  .modal-section {
    margin-bottom: 18px;
  }

  .modal-section h4,
  .manual-cart-panel h4 {
    margin-bottom: 12px;
  }

  .modal-info-row,
  .modal-preview-row {
    gap: 8px;
    padding: 12px;
  }

  .modal-info-row + .modal-info-row,
  .modal-preview-row + .modal-preview-row,
  .manual-cart-row + .manual-cart-row,
  .manual-option-group + .manual-option-group {
    margin-top: 10px;
  }

  .modal-action-grid,
  .payment-method-grid {
    grid-template-columns: 1fr;
    gap: 10px;
  }

  .manual-add-layout {
    gap: 14px;
  }

  .manual-product-panel,
  .manual-cart-panel,
  .manual-option-group {
    padding: 14px;
  }

  .manual-search-box,
  .recipe-search-box {
    margin-bottom: 10px;
  }

  .manual-custom-product {
    padding: 12px;
  }

  .manual-custom-product-head {
    align-items: flex-start;
    flex-direction: column;
    gap: 4px;
  }

  .manual-custom-product-form {
    grid-template-columns: 1fr;
  }

  .order-sheet-tag-input-row {
    grid-template-columns: 1fr;
  }

  .manual-product-list,
  .manual-cart-list,
  .manual-option-button-list,
  .recipe-menu-list,
  .recipe-content {
    gap: 12px;
  }

  .manual-product-button,
  .manual-option-button,
  .recipe-menu-button {
    padding: 14px;
  }

  .manual-cart-row {
    padding: 14px;
  }

  .manual-cart-body {
    display: grid;
    gap: 8px;
  }

  .manual-cart-actions {
    gap: 8px;
    margin-top: 12px;
  }

  .manual-cart-footer,
  .manual-option-footer {
    gap: 12px;
    margin-top: 14px;
    padding-top: 14px;
    border-top: 1px solid rgba(246, 198, 106, 0.18);
  }

  .section-title-row {
    align-items: stretch;
    flex-direction: column;
  }

  .section-action-row {
    justify-content: stretch;
  }

  .section-action-row .quick-button,
  .payment-edit-row .quick-button,
  .danger-small-button {
    width: 100%;
  }

  .payment-edit-row.discount-row,
  .payment-edit-row.split-row,
  .payment-balance-box {
    grid-template-columns: 1fr;
  }

  .manual-cart-total,
  .manual-option-total {
    display: grid;
    gap: 4px;
  }

  .manual-option-group-head {
    gap: 10px;
    margin-bottom: 12px;
  }

  .option-error-box {
    margin-top: 12px;
    margin-bottom: 12px;
  }

  .quantity-controller {
    justify-content: center;
  }

  .recipe-menu-button,
  .manual-product-button,
  .manual-option-button {
    align-items: stretch;
    flex-direction: column;
  }

  .recipe-menu-button-left,
  .manual-product-button-left,
  .manual-option-button-left {
    min-width: 0;
  }

  .recipe-menu-button-left strong,
  .manual-product-button strong,
  .manual-option-button strong {
    overflow-wrap: anywhere;
  }

  .recipe-badge {
    align-self: flex-start;
    max-width: 100%;
    text-align: left;
  }
}

.header-right {
  display: flex;
  align-items: center;
  gap: 12px;
}

.pay-pairing-box {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 16px;
  padding: 12px 14px;
  border: 1px solid rgba(212, 175, 106, 0.45);
  border-radius: 12px;
  background: rgba(212, 175, 106, 0.1);
}

.pay-pairing-code {
  margin: 0;
  font-size: 28px;
  font-weight: 800;
  letter-spacing: 0.28em;
  color: #f1d18f;
}

.pay-pairing-error {
  margin: 0;
  font-size: 12px;
  font-weight: 700;
  line-height: 1.5;
  color: #fecaca;
}

.pay-display-request-error {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;

  p {
    margin: 0;
    font-size: 12px;
    font-weight: 700;
    line-height: 1.5;
    color: #fecaca;
  }
}

.pay-display-selection {
  display: grid;
  gap: 8px;
  padding: 12px 14px;
  border: 1px solid rgba(255, 255, 255, 0.12);
  border-radius: 12px;
  background: rgba(255, 255, 255, 0.04);
}

.pay-display-selection-line {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  margin: 0;
  font-size: 13px;
  color: rgba(255, 255, 255, 0.68);

  strong {
    font-size: 13px;
    text-align: right;
    color: #fff;
    overflow-wrap: anywhere;
  }
}
</style>
