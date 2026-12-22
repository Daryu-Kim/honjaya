// 혼자야 영수증 출력 에이전트.
//
// api 의 /api/print-agent/jobs/claim 을 주기적으로 호출해 대기 중인 출력 작업을 받아
// 영수증을 래스터 이미지로 그린 뒤 ESC/POS 바이트로 프린터에 보냅니다.
// 결과는 /jobs/:id/complete 로 보고합니다.
import { config } from "./config.js";
import { ensureFonts, loadLogo, renderReceiptOps } from "./escpos.js";
import { sendToPrinter } from "./printer.js";
import { buildReceiptOps } from "./receipt.js";

let stopping = false;
let cancelSleep = null;

function log(message) {
  console.log(`[print-agent] ${message}`);
}

function logError(message) {
  console.error(`[print-agent] ${message}`);
}

function sleep(ms) {
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      cancelSleep = null;
      resolve();
    }, ms);

    cancelSleep = () => {
      clearTimeout(timer);
      cancelSleep = null;
      resolve();
    };
  });
}

function requestHeaders() {
  const headers = { "content-type": "application/json" };

  if (config.apiKey) {
    headers.apikey = config.apiKey;
  }

  if (config.token) {
    headers["x-print-agent-token"] = config.token;
  }

  return headers;
}

async function request(path, body) {
  const response = await fetch(`${config.apiUrl}${path}`, {
    method: "POST",
    headers: requestHeaders(),
    body: JSON.stringify(body ?? {}),
    signal: AbortSignal.timeout(15000),
  });

  let data = null;

  try {
    data = await response.json();
  } catch {
    data = null;
  }

  if (!response.ok) {
    const message = data?.message || data?.error?.message || `HTTP ${response.status}`;
    const error = new Error(message);

    error.status = response.status;
    throw error;
  }

  return data;
}

async function printJob(job) {
  const payload = { ...(job.payload || {}), kind: job.payload?.kind || job.kind };
  const ops = buildReceiptOps(payload);
  const rendered = await renderReceiptOps(ops, {
    widthDots: config.widthDots,
    cut: config.cut,
  });

  await sendToPrinter(rendered.bytes);

  log(
    `출력 완료: ${job.id} (${payload.kind}, ${payload.table?.label || "테스트"}, ` +
      `${rendered.widthDots}x${rendered.height}px, ${rendered.bytes.length}바이트)`
  );
}

async function tick() {
  const data = await request("/api/print-agent/jobs/claim", {});
  const job = data?.job || null;

  if (!job) {
    return false;
  }

  try {
    await printJob(job);
    await request(`/api/print-agent/jobs/${encodeURIComponent(job.id)}/complete`, { ok: true });
  } catch (error) {
    const message = String(error?.message || error || "출력 실패").slice(0, 300);

    logError(`출력 실패(${job.id}): ${message}`);

    try {
      await request(`/api/print-agent/jobs/${encodeURIComponent(job.id)}/complete`, {
        ok: false,
        error: message,
      });
    } catch (completeError) {
      logError(`실패 보고 전송 실패(${job.id}): ${completeError?.message || completeError}`);
    }
  }

  return true;
}

async function main() {
  const target = config.command ? `명령(${config.command})` : config.device;

  log(
    `시작: API=${config.apiUrl}, 출력=${target}, 폭=${config.widthDots}dots, 절단=${config.cut}, ` +
      `주기=${config.pollMs}ms`
  );

  if (!config.token) {
    logError("PRINT_AGENT_TOKEN 이 비어 있어요. server/.env 에 토큰을 넣은 뒤 다시 시작하세요.");
    logError("토큰이 없으면 api 가 출력 작업 요청을 503/401 로 거부합니다. 대기 상태로 멈춥니다.");

    while (!stopping) {
      await sleep(60000);
    }

    return;
  }

  try {
    const fonts = ensureFonts();

    log(
      `한글 글꼴 준비 완료: ${fonts.regularPath}` +
        (fonts.boldPath ? ` / 굵게: ${fonts.boldPath}` : " (굵게 글꼴 없음 - 외곽선 보정 사용)")
    );
  } catch (error) {
    logError(String(error?.message || error));
    process.exitCode = 1;
    return;
  }

  const logo = await loadLogo();

  if (logo) {
    log(
      `로고 준비 완료: ${config.logoPath} (${logo.width}x${logo.height}, ` +
        `출력 폭 ${Math.min(config.logoWidthDots, logo.width)}dots)`
    );
  } else {
    logError(`로고를 사용할 수 없어 로고 없이 출력합니다: ${config.logoPath}`);
  }

  let consecutiveErrors = 0;

  while (!stopping) {
    let hadJob = false;

    try {
      hadJob = await tick();
      consecutiveErrors = 0;
    } catch (error) {
      consecutiveErrors += 1;

      // 연결 실패는 로그가 넘치지 않도록 첫 회와 이후 30초 간격으로만 남깁니다.
      if (consecutiveErrors === 1 || consecutiveErrors % 6 === 0) {
        logError(`api 요청 실패: ${error?.message || error}`);
      }
    }

    if (!stopping && !hadJob) {
      await sleep(consecutiveErrors > 0 ? 5000 : config.pollMs);
    }
  }

  log("종료합니다.");
}

process.on("SIGINT", () => {
  stopping = true;
  cancelSleep?.();
});

process.on("SIGTERM", () => {
  stopping = true;
  cancelSleep?.();
});

main().catch((error) => {
  logError(`치명적 오류: ${error?.stack || error}`);
  process.exitCode = 1;
});
