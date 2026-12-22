import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const agentRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");

// 로컬 실행 편의용: server/print-agent/.env 가 있으면 읽어 process.env 를 채웁니다.
// 컨테이너에서는 docker compose 가 환경변수를 직접 넘기므로 .env 가 없어도 됩니다.
function loadEnvFile() {
  const file = process.env.ENV_FILE || resolve(agentRoot, ".env");

  if (!existsSync(file)) {
    return;
  }

  for (const line of readFileSync(file, "utf8").split(/\r?\n/)) {
    const trimmed = line.trim();

    if (!trimmed || trimmed.startsWith("#")) {
      continue;
    }

    const separator = trimmed.indexOf("=");

    if (separator <= 0) {
      continue;
    }

    const key = trimmed.slice(0, separator).trim();
    const value = trimmed
      .slice(separator + 1)
      .trim()
      .replace(/^['"]|['"]$/g, "");

    if (process.env[key] === undefined) {
      process.env[key] = value;
    }
  }
}

loadEnvFile();

function toInt(value, fallback, min, max) {
  const parsed = Number(value);

  if (!Number.isFinite(parsed)) {
    return fallback;
  }

  return Math.min(Math.max(Math.trunc(parsed), min), max);
}

function toCutMode(value) {
  const mode = String(value || "partial")
    .trim()
    .toLowerCase();

  return ["partial", "full", "none"].includes(mode) ? mode : "partial";
}

export const config = {
  apiUrl: String(process.env.PRINT_AGENT_API_URL || "http://127.0.0.1:3000")
    .trim()
    .replace(/\/+$/, ""),
  // api 의 onRequest 인증(apikey 헤더)을 통과하기 위한 값. ANON_KEY 를 그대로 넘깁니다.
  apiKey: String(process.env.PRINT_AGENT_API_KEY || "").trim(),
  token: String(process.env.PRINT_AGENT_TOKEN || "").trim(),
  device: String(process.env.PRINT_DEVICE || "/dev/usb/lp0").trim(),
  // 지정하면 장치 파일 대신 셸 명령으로 ESC/POS 바이트를 stdin 에 넘깁니다(테스트용).
  command: String(process.env.PRINT_COMMAND || "").trim(),
  // Bixolon SRP-330II 는 180dpi(7 dots/mm) · 최대 인쇄 폭 72mm → 512dots.
  // 203dpi(8 dots/mm) 프린터라면 PRINT_WIDTH_DOTS=576 으로 지정합니다.
  widthDots: toInt(process.env.PRINT_WIDTH_DOTS, 512, 256, 832),
  cut: toCutMode(process.env.PRINT_CUT),
  pollMs: toInt(process.env.PRINT_POLL_MS, 2500, 300, 60000),
  fontPath: String(process.env.PRINT_FONT_PATH || "").trim(),
  fontBoldPath: String(process.env.PRINT_FONT_BOLD_PATH || "").trim(),
  logoPath: String(process.env.PRINT_LOGO_PATH || resolve(agentRoot, "assets", "logo.png")).trim(),
  // 3인치(79mm) 512dots 기준 기본 260dots(약 37.1mm). 로고가 너무 크면 여백이 사라집니다.
  logoWidthDots: toInt(process.env.PRINT_LOGO_WIDTH_DOTS, 260, 96, 512),
};
