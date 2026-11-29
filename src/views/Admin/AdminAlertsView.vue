<template>
  <div class="alerts-view">
    <header class="page-header">
      <div class="header-left">
        <p class="eyebrow">STAFF ALERT</p>
        <h1>업무 알림 문자</h1>
        <p class="description">
          진상 응대·손님 호출처럼 바로 알려야 할 일을 고른 직원에게 문자로
          보냅니다. 받는 번호는 직원 관리의 계정 정보에서 가져오고, 받을 사람은
          매번 직접 고릅니다.
        </p>
      </div>

      <div class="today-chip" :class="{ 'is-dry': messaging.dryRun }">
        {{ messagingChip }}
      </div>
    </header>

    <nav class="tab-bar">
      <button
        type="button"
        class="tab-button"
        :class="{ active: activeTab === 'send' }"
        @click="activeTab = 'send'"
      >
        알림 보내기
      </button>
      <button
        type="button"
        class="tab-button"
        :class="{ active: activeTab === 'history' }"
        @click="switchToHistory"
      >
        발송 이력
      </button>
    </nav>

    <p v-if="pageError" class="banner is-error">{{ pageError }}</p>
    <p v-if="pageNotice" class="banner is-success">{{ pageNotice }}</p>
    <p v-if="messaging.dryRun" class="banner is-warn">
      지금은 검수 모드예요. 보내기를 눌러도 실제 문자는 나가지 않습니다(서버
      MESSAGING_PROVIDER=solapi 설정 필요).
    </p>

    <section v-if="activeTab === 'send'" class="send-layout">
      <article class="panel-card">
        <div class="panel-head">
          <h2>무슨 일인가요?</h2>
          <p>
            상황을 고르면 기본 문구가 채워집니다. 필요하면 직접 고쳐 주세요.
          </p>
        </div>

        <div class="kind-grid">
          <button
            v-for="kind in ALERT_KINDS"
            :key="kind.value"
            type="button"
            class="kind-button"
            :class="{ active: form.kind === kind.value }"
            @click="selectKind(kind)"
          >
            <span class="kind-emoji">{{ kind.emoji }}</span>
            <strong>{{ kind.label }}</strong>
          </button>
        </div>

        <div class="field-grid">
          <label class="field">
            <span class="field-label">테이블 번호</span>
            <input
              v-model="form.tableNumber"
              type="number"
              min="1"
              max="99"
              placeholder="예: 12"
            />
            <small>1~10번은 바, 11~30번은 큰 테이블</small>
          </label>

          <label class="field">
            <span class="field-label">테이블 닉네임 (선택)</span>
            <input
              v-model="form.tableNickname"
              type="text"
              maxlength="30"
              placeholder="예: 빨간모자"
            />
            <small>주문서에 적힌 닉네임을 그대로 적으면 찾기 쉬워요.</small>
          </label>
        </div>

        <label class="field">
          <span class="field-label">알림 내용</span>
          <textarea
            v-model="form.message"
            rows="3"
            :maxlength="MAX_ALERT_MESSAGE"
            placeholder="예: 욕설·항의 중, 응대 주의"
          ></textarea>
          <small>{{ form.message.length }} / {{ MAX_ALERT_MESSAGE }}자</small>
        </label>

        <div class="field">
          <div class="recipient-head">
            <span class="field-label">받을 직원</span>
            <div class="recipient-actions">
              <button
                type="button"
                class="ghost-button"
                @click="selectAllRecipients"
              >
                전체 선택
              </button>
              <button
                type="button"
                class="ghost-button"
                @click="clearRecipients"
              >
                선택 해제
              </button>
              <button
                type="button"
                class="ghost-button"
                :disabled="recipientsLoading"
                @click="loadRecipients"
              >
                새로고침
              </button>
            </div>
          </div>

          <p v-if="recipientsLoading" class="empty-box">
            직원 목록을 불러오는 중...
          </p>
          <p v-else-if="!recipients.length" class="empty-box">
            재직 중인 직원이 없어요. 직원 관리에서 계정을 먼저 만들어 주세요.
          </p>

          <div v-else class="recipient-list">
            <label
              v-for="person in recipients"
              :key="person.id"
              class="recipient-item"
              :class="{ 'is-disabled': !person.hasPhone }"
            >
              <input
                v-model="form.recipientIds"
                type="checkbox"
                :value="person.id"
                :disabled="!person.hasPhone"
              />
              <span class="recipient-name">
                {{ person.name }}
                <em v-if="person.onDuty" class="on-duty">근무 중</em>
              </span>
              <span class="recipient-phone">
                {{ person.hasPhone ? person.phoneMasked : "연락처 없음" }}
              </span>
            </label>
          </div>

          <small>
            번호가 없는 직원은 선택할 수 없어요. 직원 관리 → 계정 수정에서
            전화번호를 넣어 주세요.
          </small>
        </div>
      </article>

      <aside class="panel-card preview-card">
        <div class="panel-head">
          <h2>보낼 문자</h2>
          <p>실제로 나가는 문구는 서버가 같은 형식으로 다시 만듭니다.</p>
        </div>

        <pre class="preview-text">{{ previewText }}</pre>

        <ul class="preview-meta">
          <li>
            <span>받는 사람</span>
            <strong>{{ form.recipientIds.length }}명</strong>
          </li>
          <li>
            <span>문자 종류</span>
            <strong>{{ previewSmsType }}</strong>
          </li>
          <li>
            <span>보낸 사람</span>
            <strong>{{ senderName || "-" }}</strong>
          </li>
        </ul>

        <p v-if="missingPhoneNames.length" class="preview-warn">
          연락처가 없어 건너뛸 직원: {{ missingPhoneNames.join(", ") }}
        </p>

        <button
          type="button"
          class="primary-button"
          :disabled="!canSend || sending"
          @click="askConfirm"
        >
          {{ sending ? "보내는 중..." : "알림 보내기" }}
        </button>

        <div v-if="confirming" class="confirm-box">
          <p>
            {{ form.recipientIds.length }}명에게 {{ previewSmsType }} 로
            보냅니다. 바로 발송될 거예요.
          </p>
          <div class="confirm-actions">
            <button
              type="button"
              class="primary-button"
              :disabled="sending"
              @click="submitSend"
            >
              지금 보내기
            </button>
            <button
              type="button"
              class="ghost-button"
              :disabled="sending"
              @click="confirming = false"
            >
              취소
            </button>
          </div>
        </div>

        <p class="preview-help">
          같은 테이블에는 1분에 한 번만 보낼 수 있어요. 하루 상한은 60건입니다.
        </p>
      </aside>
    </section>

    <section v-else class="stack">
      <article class="panel-card">
        <div class="panel-head row-head">
          <div>
            <h2>발송 이력</h2>
            <p>최근 30건까지 보여 줍니다. 실패한 건은 다시 보낼 수 있어요.</p>
          </div>
          <button
            type="button"
            class="ghost-button"
            :disabled="historyLoading"
            @click="loadHistory"
          >
            새로고침
          </button>
        </div>

        <p v-if="historyLoading" class="empty-box">이력을 불러오는 중...</p>
        <p v-else-if="!alerts.length" class="empty-box">
          아직 보낸 알림이 없어요.
        </p>

        <div v-else class="history-list">
          <article
            v-for="alert in alerts"
            :key="alert.id"
            class="history-card"
            :class="`is-${alert.level.toLowerCase()}`"
          >
            <div class="history-head">
              <div class="history-head-left">
                <span class="kind-chip">{{ alert.kindLabel }}</span>
                <strong>
                  {{
                    alert.tableNumber
                      ? `${alert.tableNumber}번 테이블`
                      : "테이블 미지정"
                  }}
                </strong>
                <span v-if="alert.tableNickname" class="nickname-chip">
                  {{ alert.tableNickname }}
                </span>
              </div>

              <div class="history-head-right">
                <span class="time-text">{{
                  formatAlertTime(alert.createdAt)
                }}</span>
                <button
                  type="button"
                  class="ghost-button"
                  :disabled="retryingId === alert.id"
                  @click="retry(alert)"
                >
                  {{ retryingId === alert.id ? "보내는 중..." : "재발송" }}
                </button>
              </div>
            </div>

            <p class="history-body">{{ alert.message }}</p>

            <div class="history-meta">
              <span>보낸 사람 {{ alert.createdByName || "-" }}</span>
              <span>성공 {{ alert.sentCount }}</span>
              <span v-if="alert.failedCount">실패 {{ alert.failedCount }}</span>
              <span v-if="alert.skippedCount"
                >건너뜀 {{ alert.skippedCount }}</span
              >
              <span v-if="alert.dryRun" class="dry-chip">검수 발송</span>
            </div>

            <ul class="recipient-status-list">
              <li
                v-for="person in alert.recipients"
                :key="person.id"
                :class="`is-${person.status.toLowerCase()}`"
              >
                <strong>{{ person.employeeName }}</strong>
                <span>{{ person.phone || "번호 없음" }}</span>
                <em>{{ recipientStatusLabel(person.status) }}</em>
                <small v-if="person.error">{{ person.error }}</small>
              </li>
            </ul>
          </article>
        </div>
      </article>
    </section>
  </div>
</template>

<script>
import { computed, onMounted, reactive, ref } from "vue";

import {
  ALERT_KINDS,
  MAX_ALERT_MESSAGE,
  alertKindOf,
  alertSmsTypeOf,
  composeAlertText,
  fetchAlerts,
  fetchAlertRecipients,
  formatAlertTime,
  retryAlert,
  sendAlert,
} from "@/lib/alerts.js";
import { staffAuthState } from "@/lib/staffAuth.js";

const RECIPIENT_STATUS_LABELS = {
  PENDING: "대기",
  SENT: "발송 완료",
  FAILED: "실패",
  SKIPPED: "건너뜀",
};

export default {
  name: "AdminAlertsView",
  setup() {
    const activeTab = ref("send");
    const recipients = ref([]);
    const recipientsLoading = ref(false);
    const messaging = ref({});
    const alerts = ref([]);
    const historyLoading = ref(false);
    const retryingId = ref("");
    const sending = ref(false);
    const confirming = ref(false);
    const pageError = ref("");
    const pageNotice = ref("");

    const form = reactive({
      kind: "COMPLAINT",
      level: "WARN",
      tableNumber: "",
      tableNickname: "",
      message: alertKindOf("COMPLAINT").message,
      recipientIds: [],
    });

    const senderName = computed(() => staffAuthState.employee?.name || "");

    const messagingChip = computed(() => {
      if (messaging.value.provider === "none") {
        return "발송 중지";
      }

      return messaging.value.dryRun ? "검수 모드" : "실제 발송";
    });

    const previewText = computed(() =>
      composeAlertText({
        kind: form.kind,
        level: form.level,
        tableNumber: form.tableNumber ? Number(form.tableNumber) : null,
        nickname: form.tableNickname,
        message: form.message,
        senderName: senderName.value,
      })
    );

    const previewSmsType = computed(() => alertSmsTypeOf(previewText.value));

    const missingPhoneNames = computed(() =>
      recipients.value
        .filter(
          (person) => !person.hasPhone && form.recipientIds.includes(person.id)
        )
        .map((person) => person.name)
    );

    const canSend = computed(
      () => form.message.trim().length >= 2 && form.recipientIds.length > 0
    );

    function recipientStatusLabel(status) {
      return RECIPIENT_STATUS_LABELS[status] || status;
    }

    function selectKind(kind) {
      const previous = alertKindOf(form.kind);
      const current = form.message.trim();

      form.kind = kind.value;
      form.level = kind.defaultLevel;

      // 직접 고쳐 쓴 문구는 건드리지 않습니다.
      if (!current || current === previous.message) {
        form.message = kind.message;
      }
    }

    function selectAllRecipients() {
      form.recipientIds = recipients.value
        .filter((person) => person.hasPhone)
        .map((person) => person.id);
    }

    function clearRecipients() {
      form.recipientIds = [];
    }

    async function loadRecipients() {
      recipientsLoading.value = true;

      try {
        const data = await fetchAlertRecipients();

        recipients.value = data.recipients;
        messaging.value = data.messaging || {};

        const availableIds = new Set(
          data.recipients
            .filter((person) => person.hasPhone)
            .map((person) => person.id)
        );

        form.recipientIds = form.recipientIds.filter((id) =>
          availableIds.has(id)
        );
      } catch (error) {
        pageError.value = error?.message || "직원 목록을 불러오지 못했어요.";
      } finally {
        recipientsLoading.value = false;
      }
    }

    async function loadHistory() {
      historyLoading.value = true;

      try {
        const data = await fetchAlerts({ limit: 30 });

        alerts.value = data.alerts;
      } catch (error) {
        pageError.value = error?.message || "발송 이력을 불러오지 못했어요.";
      } finally {
        historyLoading.value = false;
      }
    }

    function switchToHistory() {
      activeTab.value = "history";
      loadHistory();
    }

    function askConfirm() {
      pageError.value = "";
      pageNotice.value = "";
      confirming.value = true;
    }

    async function submitSend() {
      if (!canSend.value || sending.value) {
        return;
      }

      sending.value = true;
      pageError.value = "";
      pageNotice.value = "";

      try {
        const data = await sendAlert({
          kind: form.kind,
          level: form.level,
          tableNumber: form.tableNumber,
          tableNickname: form.tableNickname,
          message: form.message,
          recipientIds: form.recipientIds,
        });
        const result = data?.alert || {};
        const sent = Number(result.sentCount) || 0;
        const failed = Number(result.failedCount) || 0;
        const skipped = Number(result.skippedCount) || 0;
        const parts = [`${sent}명에게 보냈어요.`];

        if (failed > 0) {
          parts.push(`실패 ${failed}건`);
        }

        if (skipped > 0) {
          parts.push(`건너뜀 ${skipped}건`);
        }

        if (data?.messaging?.dryRun) {
          parts.push("검수 모드라 실제 문자는 나가지 않았어요.");
        }

        pageNotice.value = parts.join(" ");
        confirming.value = false;
        form.message = alertKindOf(form.kind).message;
      } catch (error) {
        pageError.value = error?.message || "알림을 보내지 못했어요.";
        confirming.value = false;
      } finally {
        sending.value = false;
      }
    }

    async function retry(alert) {
      if (!alert?.id || retryingId.value) {
        return;
      }

      retryingId.value = alert.id;
      pageError.value = "";
      pageNotice.value = "";

      try {
        const data = await retryAlert(alert.id);

        pageNotice.value = `재발송 완료: 성공 ${
          Number(data?.alert?.sentCount) || 0
        }건`;
        await loadHistory();
      } catch (error) {
        pageError.value = error?.message || "재발송에 실패했어요.";
      } finally {
        retryingId.value = "";
      }
    }

    onMounted(() => {
      loadRecipients();
    });

    return {
      ALERT_KINDS,
      MAX_ALERT_MESSAGE,
      activeTab,
      alerts,
      canSend,
      clearRecipients,
      confirming,
      form,
      formatAlertTime,
      historyLoading,
      loadHistory,
      loadRecipients,
      messaging,
      messagingChip,
      missingPhoneNames,
      pageError,
      pageNotice,
      previewSmsType,
      previewText,
      recipientStatusLabel,
      recipients,
      recipientsLoading,
      retry,
      retryingId,
      selectAllRecipients,
      selectKind,
      senderName,
      sending,
      submitSend,
      switchToHistory,
      askConfirm,
    };
  },
};
</script>

<style scoped lang="scss">
.alerts-view {
  min-height: 100%;
  padding: 24px;
  color: #fff;
}

.page-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  margin-bottom: 20px;
}

.header-left {
  .eyebrow {
    margin: 0 0 6px;
    font-size: 12px;
    font-weight: 700;
    letter-spacing: 0.12em;
    color: rgba(255, 255, 255, 0.55);
  }

  h1 {
    margin: 0 0 8px;
    font-size: 32px;
    font-weight: 800;
  }

  .description {
    margin: 0;
    max-width: 720px;
    font-size: 14px;
    line-height: 1.6;
    color: rgba(255, 255, 255, 0.7);
  }
}

.today-chip {
  flex-shrink: 0;
  min-width: 132px;
  height: 48px;
  padding: 0 16px;
  border-radius: 14px;
  background: rgba(52, 211, 153, 0.18);
  color: #a7f3d0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 14px;
  font-weight: 800;

  &.is-dry {
    background: rgba(251, 191, 36, 0.18);
    color: #fde68a;
  }
}

.tab-bar {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-bottom: 18px;
}

.tab-button {
  height: 40px;
  padding: 0 16px;
  border-radius: 12px;
  border: 1px solid rgba(255, 255, 255, 0.12);
  background: rgba(255, 255, 255, 0.05);
  color: rgba(255, 255, 255, 0.72);
  font-size: 14px;
  font-weight: 700;
  cursor: pointer;

  &.active {
    border-color: rgba(199, 210, 254, 0.5);
    background: rgba(99, 102, 241, 0.28);
    color: #fff;
  }
}

.banner {
  margin: 0 0 16px;
  padding: 12px 16px;
  border-radius: 14px;
  font-size: 13px;
  line-height: 1.5;

  &.is-error {
    background: rgba(248, 113, 113, 0.18);
    color: #fecaca;
  }

  &.is-success {
    background: rgba(52, 211, 153, 0.18);
    color: #a7f3d0;
  }

  &.is-warn {
    background: rgba(251, 191, 36, 0.16);
    color: #fde68a;
  }
}

.send-layout {
  display: grid;
  grid-template-columns: minmax(0, 1.6fr) minmax(0, 1fr);
  gap: 16px;
  align-items: start;
}

.stack {
  display: grid;
  gap: 16px;
}

.panel-card {
  padding: 20px;
  border-radius: 22px;
  background: rgba(255, 255, 255, 0.08);
}

.panel-head {
  margin-bottom: 16px;

  h2 {
    margin: 0 0 6px;
    font-size: 18px;
    font-weight: 800;
  }

  p {
    margin: 0;
    font-size: 13px;
    line-height: 1.5;
    color: rgba(255, 255, 255, 0.62);
  }

  &.row-head {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 12px;
  }
}

.kind-grid {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: 10px;
  margin-bottom: 18px;
}

.kind-button {
  display: grid;
  gap: 6px;
  justify-items: center;
  padding: 12px 8px;
  border-radius: 16px;
  border: 1px solid rgba(255, 255, 255, 0.12);
  background: rgba(255, 255, 255, 0.04);
  color: rgba(255, 255, 255, 0.78);
  font-size: 13px;
  font-weight: 700;
  cursor: pointer;

  .kind-emoji {
    font-size: 20px;
  }

  &.active {
    border-color: rgba(199, 210, 254, 0.55);
    background: rgba(99, 102, 241, 0.28);
    color: #fff;
  }
}

.field-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 14px;
}

.field {
  display: block;
  margin-bottom: 16px;

  .field-label {
    display: block;
    margin-bottom: 8px;
    font-size: 13px;
    font-weight: 700;
    color: rgba(255, 255, 255, 0.75);
  }

  input,
  textarea {
    width: 100%;
    padding: 12px 14px;
    border-radius: 14px;
    border: 1px solid rgba(255, 255, 255, 0.14);
    background: rgba(15, 23, 42, 0.55);
    color: #fff;
    font-size: 14px;
    font-family: inherit;

    &::placeholder {
      color: rgba(255, 255, 255, 0.35);
    }
  }

  textarea {
    resize: vertical;
    min-height: 84px;
  }

  small {
    display: block;
    margin-top: 6px;
    font-size: 12px;
    color: rgba(255, 255, 255, 0.5);
  }
}

.recipient-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 10px;
}

.recipient-actions {
  display: flex;
  gap: 8px;
}

.recipient-list {
  display: grid;
  gap: 8px;
  margin-bottom: 10px;
}

.recipient-item {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 14px;
  border-radius: 14px;
  border: 1px solid rgba(255, 255, 255, 0.12);
  background: rgba(255, 255, 255, 0.04);
  cursor: pointer;

  input {
    width: 18px;
    height: 18px;
    accent-color: #6366f1;
  }

  .recipient-name {
    font-size: 14px;
    font-weight: 700;

    .on-duty {
      margin-left: 6px;
      padding: 2px 8px;
      border-radius: 999px;
      background: rgba(34, 211, 238, 0.2);
      color: #a5f3fc;
      font-size: 11px;
      font-style: normal;
      font-weight: 800;
    }
  }

  .recipient-phone {
    margin-left: auto;
    font-size: 13px;
    color: rgba(255, 255, 255, 0.6);
  }

  &.is-disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }
}

.preview-card {
  position: sticky;
  top: 16px;
}

.preview-text {
  margin: 0 0 14px;
  padding: 16px;
  border-radius: 16px;
  background: rgba(15, 23, 42, 0.6);
  border: 1px solid rgba(255, 255, 255, 0.1);
  font-family: inherit;
  font-size: 13px;
  line-height: 1.6;
  white-space: pre-wrap;
  word-break: break-all;
}

.preview-meta {
  display: grid;
  gap: 8px;
  margin: 0 0 14px;
  padding: 0;
  list-style: none;

  li {
    display: flex;
    align-items: center;
    justify-content: space-between;
    font-size: 13px;
    color: rgba(255, 255, 255, 0.66);

    strong {
      color: #fff;
      font-weight: 800;
    }
  }
}

.preview-warn {
  margin: 0 0 12px;
  padding: 10px 12px;
  border-radius: 12px;
  background: rgba(251, 191, 36, 0.16);
  color: #fde68a;
  font-size: 12px;
  line-height: 1.5;
}

.preview-help {
  margin: 10px 0 0;
  font-size: 12px;
  line-height: 1.5;
  color: rgba(255, 255, 255, 0.45);
}

.primary-button {
  width: 100%;
  height: 48px;
  border: none;
  border-radius: 14px;
  background: linear-gradient(135deg, #6366f1, #22d3ee);
  color: #06121f;
  font-size: 15px;
  font-weight: 800;
  cursor: pointer;

  &:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }
}

.ghost-button {
  height: 34px;
  padding: 0 12px;
  border-radius: 10px;
  border: 1px solid rgba(255, 255, 255, 0.14);
  background: rgba(255, 255, 255, 0.05);
  color: rgba(255, 255, 255, 0.78);
  font-size: 12px;
  font-weight: 700;
  cursor: pointer;

  &:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }
}

.confirm-box {
  margin-top: 12px;
  padding: 14px;
  border-radius: 16px;
  background: rgba(248, 113, 113, 0.12);
  border: 1px solid rgba(248, 113, 113, 0.35);

  p {
    margin: 0 0 10px;
    font-size: 13px;
    line-height: 1.5;
    color: #fecaca;
  }
}

.confirm-actions {
  display: grid;
  gap: 8px;
}

.history-list {
  display: grid;
  gap: 12px;
}

.history-card {
  padding: 16px;
  border-radius: 18px;
  border: 1px solid rgba(255, 255, 255, 0.12);
  background: rgba(255, 255, 255, 0.04);

  &.is-warn {
    border-color: rgba(251, 146, 60, 0.4);
  }

  &.is-critical {
    border-color: rgba(248, 113, 113, 0.55);
    background: rgba(248, 113, 113, 0.08);
  }
}

.history-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 8px;
}

.history-head-left {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;

  strong {
    font-size: 15px;
    font-weight: 800;
  }
}

.history-head-right {
  display: flex;
  align-items: center;
  gap: 10px;
}

.kind-chip {
  padding: 4px 10px;
  border-radius: 999px;
  background: rgba(99, 102, 241, 0.28);
  color: #e0e7ff;
  font-size: 12px;
  font-weight: 800;
}

.nickname-chip {
  padding: 4px 10px;
  border-radius: 999px;
  background: rgba(34, 211, 238, 0.18);
  color: #a5f3fc;
  font-size: 12px;
  font-weight: 700;
}

.time-text {
  font-size: 12px;
  color: rgba(255, 255, 255, 0.5);
}

.history-body {
  margin: 0 0 10px;
  font-size: 14px;
  line-height: 1.5;
  color: rgba(255, 255, 255, 0.86);
}

.history-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  margin-bottom: 10px;
  font-size: 12px;
  color: rgba(255, 255, 255, 0.55);

  .dry-chip {
    padding: 2px 8px;
    border-radius: 999px;
    background: rgba(251, 191, 36, 0.18);
    color: #fde68a;
    font-weight: 700;
  }
}

.recipient-status-list {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin: 0;
  padding: 0;
  list-style: none;

  li {
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 6px 10px;
    border-radius: 999px;
    background: rgba(255, 255, 255, 0.06);
    font-size: 12px;
    color: rgba(255, 255, 255, 0.72);

    em {
      font-style: normal;
      font-weight: 800;
      color: #a7f3d0;
    }

    small {
      color: #fecaca;
    }

    &.is-failed em {
      color: #fecaca;
    }

    &.is-skipped em {
      color: #fde68a;
    }
  }
}

.empty-box {
  margin: 0;
  padding: 20px;
  border-radius: 16px;
  background: rgba(255, 255, 255, 0.05);
  font-size: 13px;
  color: rgba(255, 255, 255, 0.6);
  text-align: center;
}

@media (max-width: 1080px) {
  .send-layout {
    grid-template-columns: minmax(0, 1fr);
  }

  .preview-card {
    position: static;
  }

  .kind-grid {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
}

@media (max-width: 720px) {
  .field-grid {
    grid-template-columns: minmax(0, 1fr);
  }

  .kind-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
</style>
