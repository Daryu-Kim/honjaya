<template>
  <section class="notify-card">
    <header class="notify-head">
      <div>
        <p class="eyebrow">MESSENGER</p>
        <h2>메신저 알림</h2>
      </div>
      <span class="state-chip" :class="stateClass">{{ stateLabel }}</span>
    </header>

    <p class="notify-desc">{{ description }}</p>

    <ul class="notify-rules">
      <li>공지와 나를 태그한 메시지는 알림을 꺼도 도착합니다.</li>
      <li>
        대화방별로 “모든 메시지 / 나를 부를 때만 / 끄기”를 고를 수 있어요.
      </li>
      <li>아이폰은 홈 화면에 앱을 추가한 뒤에만 알림이 옵니다.</li>
    </ul>

    <div class="notify-actions">
      <button
        v-if="permission === 'default'"
        type="button"
        class="primary"
        :disabled="busy"
        @click="requestPermission"
      >
        {{ busy ? "확인 중…" : "알림 허용하기" }}
      </button>

      <template v-else-if="permission === 'granted'">
        <button
          type="button"
          class="primary"
          :disabled="busy"
          @click="testPush"
        >
          테스트 알림 보내기
        </button>
        <button type="button" class="ghost" :disabled="busy" @click="turnOff">
          알림 끄기
        </button>
      </template>

      <template v-else-if="permission === 'denied'">
        <button type="button" class="primary" @click="showGuide = true">
          다시 허용하는 방법
        </button>
        <button type="button" class="ghost" :disabled="busy" @click="recheck">
          상태 다시 확인
        </button>
      </template>

      <router-link v-else class="primary link-button" to="/admin/chat"
        >사내 메신저 열기</router-link
      >
    </div>

    <p v-if="message" class="notify-message" :class="{ error: isError }">
      {{ message }}
    </p>

    <div v-if="showGuide" class="guide">
      <p class="guide-title">브라우저가 알림을 막고 있어요</p>
      <ol class="guide-list">
        <li>주소창 왼쪽의 자물쇠(또는 ⓘ) 아이콘을 누릅니다.</li>
        <li>“알림” 항목을 <strong>허용</strong>으로 바꿉니다.</li>
        <li>이 페이지를 새로 고친 뒤 다시 “알림 허용하기”를 눌러 주세요.</li>
      </ol>
      <p class="guide-note">
        휴대폰이라면 설정 → 알림 → 브라우저(또는 설치한 앱)에서 알림을 켤 수
        있어요.
      </p>
      <button type="button" class="ghost" @click="showGuide = false">
        닫기
      </button>
    </div>
  </section>
</template>

<script>
import { computed, onMounted, ref } from "vue";

import { apiGet } from "@/lib/api.js";
import { pushToast } from "@/lib/toast.js";
import {
  disablePush,
  enablePush,
  pushPermission,
  pushSupported,
  sendTestPush,
} from "@/lib/push.js";

export default {
  name: "ChatNotifyCard",
  setup() {
    const permission = ref("default");
    const busy = ref(false);
    const message = ref("");
    const isError = ref(false);
    const showGuide = ref(false);
    const subscriptionCount = ref(0);

    const stateLabel = computed(
      () =>
        ({
          granted: "켜짐",
          default: "꺼짐",
          denied: "차단됨",
          unsupported: "지원 안 함",
        }[permission.value] || "확인 중")
    );

    const stateClass = computed(() => `is-${permission.value}`);

    const description = computed(() => {
      if (permission.value === "granted") {
        return subscriptionCount.value > 0
          ? "알림이 켜져 있어요. 새 메시지가 오면 바로 알려 드립니다."
          : "브라우저 알림은 허용됐지만 이 기기 등록이 남아 있지 않아요. “테스트 알림”을 눌러 다시 등록해 보세요.";
      }

      if (permission.value === "denied") {
        return "브라우저가 이 사이트의 알림을 막고 있어요. 아래 안내대로 허용으로 바꾸면 다시 받을 수 있습니다.";
      }

      if (permission.value === "unsupported") {
        return "이 브라우저는 웹 알림을 지원하지 않아요. 크롬·엣지(PC) 또는 아이폰은 홈 화면에 추가한 앱에서 알림을 켤 수 있어요.";
      }

      return "알림을 허용하면 앱을 닫아 둬도 새 메시지를 알려 드려요. 언제든 다시 끌 수 있습니다.";
    });

    async function refresh() {
      permission.value = pushPermission();

      if (!pushSupported() || permission.value === "unsupported") {
        permission.value = "unsupported";
        return;
      }

      try {
        const status = await apiGet("/api/chat/push/status");

        subscriptionCount.value = Number(status?.subscriptionCount || 0);
      } catch {
        subscriptionCount.value = 0;
      }
    }

    async function requestPermission() {
      busy.value = true;
      message.value = "";

      try {
        const result = await enablePush();

        permission.value =
          result.state === "error" ? pushPermission() : result.state;
        message.value = result.message || "";
        isError.value = result.state === "error" || result.state === "denied";
        await refresh();

        if (result.state === "granted") {
          pushToast({
            title: "알림 켜짐",
            body: "이제 새 메시지를 바로 알려 드려요.",
          });
        }
      } catch (error) {
        message.value = error?.message || "알림을 켜지 못했어요.";
        isError.value = true;
      } finally {
        busy.value = false;
      }
    }

    async function testPush() {
      busy.value = true;
      message.value = "";
      isError.value = false;

      try {
        await sendTestPush();
        message.value =
          "테스트 알림을 보냈어요. 잠시 뒤 알림이 도착하는지 확인해 주세요.";
      } catch (error) {
        message.value = error?.message || "테스트 알림을 보내지 못했어요.";
        isError.value = true;
      } finally {
        await refresh();
        busy.value = false;
      }
    }

    async function turnOff() {
      busy.value = true;
      message.value = "";
      isError.value = false;

      try {
        await disablePush();
        message.value = "알림을 껐어요. 공지·태그 알림은 계속 받습니다.";
      } catch (error) {
        message.value = error?.message || "알림을 끄지 못했어요.";
        isError.value = true;
      } finally {
        await refresh();
        busy.value = false;
      }
    }

    async function recheck() {
      busy.value = true;

      try {
        await refresh();
        message.value =
          permission.value === "granted"
            ? "알림이 허용됐어요. “테스트 알림”으로 확인해 보세요."
            : "아직 차단 상태예요. 브라우저 설정에서 알림을 허용해 주세요.";
        isError.value = permission.value !== "granted";
      } finally {
        busy.value = false;
      }
    }

    onMounted(refresh);

    return {
      permission,
      busy,
      message,
      isError,
      showGuide,
      stateLabel,
      stateClass,
      description,
      requestPermission,
      testPush,
      turnOff,
      recheck,
    };
  },
};
</script>

<style scoped>
.notify-card {
  border: 1px solid rgba(255, 255, 255, 0.12);
  border-radius: 16px;
  padding: 16px;
  background: rgba(255, 255, 255, 0.04);
}

.notify-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 10px;
}

.eyebrow {
  margin: 0 0 2px;
  font-size: 10px;
  letter-spacing: 0.14em;
  color: rgba(255, 255, 255, 0.45);
}

.notify-head h2 {
  margin: 0;
  font-size: 15px;
  color: #f8fafc;
}

.state-chip {
  flex: none;
  border-radius: 999px;
  padding: 3px 9px;
  font-size: 10.5px;
  font-weight: 700;
  background: rgba(255, 255, 255, 0.08);
  color: rgba(255, 255, 255, 0.72);
}

.state-chip.is-granted {
  background: rgba(52, 211, 153, 0.16);
  color: #6ee7b7;
}

.state-chip.is-denied {
  background: rgba(248, 113, 113, 0.18);
  color: #fca5a5;
}

.notify-desc {
  margin: 10px 0 8px;
  font-size: 12.5px;
  line-height: 1.55;
  color: rgba(255, 255, 255, 0.72);
}

.notify-rules {
  margin: 0 0 12px;
  padding-left: 16px;
  font-size: 11.5px;
  line-height: 1.6;
  color: rgba(255, 255, 255, 0.6);
}

.notify-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.primary,
.ghost {
  border-radius: 10px;
  padding: 8px 14px;
  font-size: 12.5px;
  cursor: pointer;
}

.primary {
  border: 0;
  background: linear-gradient(135deg, #f5d58a 0%, #c8953d 60%, #a9762b 100%);
  color: #1b1115;
  font-weight: 700;
}

.link-button {
  display: inline-block;
  text-decoration: none;
}

.ghost {
  border: 1px solid rgba(255, 255, 255, 0.2);
  background: rgba(255, 255, 255, 0.04);
  color: rgba(255, 255, 255, 0.85);
}

.primary:disabled,
.ghost:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.notify-message {
  margin: 10px 0 0;
  font-size: 11.5px;
  color: #6ee7b7;
}

.notify-message.error {
  color: #fca5a5;
}

.guide {
  margin-top: 12px;
  border-radius: 12px;
  padding: 12px;
  background: rgba(255, 255, 255, 0.06);
}

.guide-title {
  margin: 0 0 6px;
  font-size: 12px;
  font-weight: 700;
  color: #f8fafc;
}

.guide-list {
  margin: 0 0 8px;
  padding-left: 16px;
  font-size: 11.5px;
  line-height: 1.6;
  color: rgba(255, 255, 255, 0.72);
}

.guide-note {
  margin: 0 0 10px;
  font-size: 11px;
  color: rgba(255, 255, 255, 0.6);
}
</style>
