// 영수증 ops → 1비트 래스터 이미지 → ESC/POS 바이트.
//
// Bixolon SRP-330II 에서 한글을 안정적으로 찍기 위해 텍스트 코드페이지 대신
// "이미지로 그려서 GS v 0 래스터 명령으로 보내는" 방식을 씁니다.
import { existsSync } from "node:fs";

import { createCanvas, GlobalFonts, loadImage } from "@napi-rs/canvas";

import { config } from "./config.js";

const REGULAR_FAMILY = "HonjayaReceipt";
const BOLD_FAMILY = "HonjayaReceiptBold";

// 컨테이너(Debian fonts-nanum), 일반 Linux(Noto CJK), Windows 개발 PC(맑은 고딕) 순으로 찾습니다.
const REGULAR_FONT_CANDIDATES = [
  config.fontPath,
  "/usr/share/fonts/truetype/nanum/NanumGothic.ttf",
  "/usr/share/fonts/truetype/nanum/NanumGothic-Regular.ttf",
  "/usr/share/fonts/truetype/noto/NotoSansCJK-Regular.ttc",
  "/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc",
  "C:\\Windows\\Fonts\\malgun.ttf",
  "C:\\Windows\\Fonts\\NanumGothic.ttf",
];

const BOLD_FONT_CANDIDATES = [
  config.fontBoldPath,
  "/usr/share/fonts/truetype/nanum/NanumGothicBold.ttf",
  "/usr/share/fonts/truetype/noto/NotoSansCJK-Bold.ttc",
  "/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc",
  "C:\\Windows\\Fonts\\malgunbd.ttf",
  "C:\\Windows\\Fonts\\NanumGothicBold.ttf",
];

// 512dots(72mm) 기준 좌우 24dots(약 3.4mm) 여백. 203dpi(576dots)에서도 여유 있게 들어갑니다.
const PADDING_X = 24;
const PADDING_TOP = 20;
const PADDING_BOTTOM = 36;
const MIN_FONT_PX = 12;
// 이 밝기보다 어두운 픽셀을 검정(1)으로 찍습니다. 열전사지에서 가늘게 보이지 않도록 약간 넉넉히 잡습니다.
const DARK_THRESHOLD = 180;

let fontState = null;
let logoLoadPromise = null;

function firstExisting(candidates) {
  for (const candidate of candidates) {
    if (candidate && existsSync(candidate)) {
      return candidate;
    }
  }

  return "";
}

export function ensureFonts() {
  if (fontState) {
    return fontState;
  }

  const regularPath = firstExisting(REGULAR_FONT_CANDIDATES);

  if (!regularPath) {
    throw new Error(
      "한글 글꼴을 찾지 못했어요. PRINT_FONT_PATH 로 글꼴 파일을 지정하거나 fonts-nanum 패키지를 설치하세요."
    );
  }

  if (!GlobalFonts.registerFromPath(regularPath, REGULAR_FAMILY)) {
    throw new Error(`한글 글꼴을 등록하지 못했어요: ${regularPath}`);
  }

  const boldCandidate = firstExisting(BOLD_FONT_CANDIDATES);
  const boldRegistered = boldCandidate
    ? Boolean(GlobalFonts.registerFromPath(boldCandidate, BOLD_FAMILY))
    : false;

  fontState = {
    regularPath,
    boldPath: boldRegistered ? boldCandidate : "",
    // 굵은 글꼴이 없으면 같은 글꼴에 외곽선을 덧그려 굵게 보이게 합니다.
    fauxBold: !boldRegistered,
  };

  return fontState;
}

export function loadLogo() {
  if (!logoLoadPromise) {
    logoLoadPromise =
      config.logoPath && existsSync(config.logoPath)
        ? loadImage(config.logoPath).catch((error) => {
            console.error(
              `[print-agent] 로고 이미지를 읽지 못했습니다: ${error?.message || error}`
            );
            return null;
          })
        : Promise.resolve(null);
  }

  return logoLoadPromise;
}

function fontSpec(px, bold) {
  const state = ensureFonts();
  const useBoldFamily = bold && !state.fauxBold;

  return `${Math.round(px)}px ${useBoldFamily ? BOLD_FAMILY : REGULAR_FAMILY}`;
}

function shouldFakeBold(bold) {
  return Boolean(bold && ensureFonts().fauxBold);
}

function measureText(ctx, value, px, bold) {
  ctx.font = fontSpec(px, bold);

  return ctx.measureText(String(value ?? "")).width;
}

function fitFontSize(ctx, value, maxWidth, startPx, bold) {
  let px = Math.round(startPx);

  while (px > MIN_FONT_PX && measureText(ctx, value, px, bold) > maxWidth) {
    px -= 1;
  }

  return px;
}

// 한글은 글자 단위로 폭이 일정하지 않아 한 글자씩 재면서 줄바꿈합니다.
// 가능하면 직전 공백 위치에서 끊어 단어가 어색하게 나뉘지 않게 합니다.
function wrapText(ctx, value, maxWidth, px, bold) {
  const lines = [];

  for (const paragraph of String(value ?? "").split(/\r?\n/)) {
    if (!paragraph) {
      lines.push("");
      continue;
    }

    let line = "";

    for (const char of paragraph) {
      const candidate = line + char;

      if (line && measureText(ctx, candidate, px, bold) > maxWidth) {
        const lastSpace = line.lastIndexOf(" ");

        if (char !== " " && lastSpace > 0 && line.length - lastSpace <= 16) {
          lines.push(line.slice(0, lastSpace));
          line = `${line.slice(lastSpace + 1)}${char}`;
        } else {
          lines.push(line);
          line = char === " " ? "" : char;
        }
      } else {
        line = candidate;
      }
    }

    lines.push(line);
  }

  return lines.length > 0 ? lines : [""];
}

function buildLayout(ops, widthDots, logoImage = null) {
  const measureCanvas = createCanvas(8, 8);
  const ctx = measureCanvas.getContext("2d");
  const contentWidth = widthDots - PADDING_X * 2;
  const commands = [];
  let y = PADDING_TOP;

  const pushText = (entry) => {
    commands.push({
      type: "text",
      text: entry.text,
      x: entry.x,
      y: entry.y,
      px: entry.px,
      bold: Boolean(entry.bold),
      align: entry.align || "left",
    });
  };

  for (const op of ops) {
    switch (op?.type) {
      case "logo": {
        if (!logoImage?.width || !logoImage?.height) {
          break;
        }

        const width = Math.max(
          32,
          Math.min(config.logoWidthDots, contentWidth, logoImage.width)
        );
        const height = Math.max(1, Math.round((width * logoImage.height) / logoImage.width));

        commands.push({
          type: "logo",
          image: logoImage,
          x: Math.round((widthDots - width) / 2),
          y,
          width,
          height,
        });
        y += height + 16;
        break;
      }

      case "title": {
        const px = 36;
        const lineHeight = Math.round(px * 1.32);
        const lines = wrapText(ctx, op.text, contentWidth, px, true);

        for (const line of lines) {
          pushText({ text: line, x: widthDots / 2, y, px, bold: true, align: "center" });
          y += lineHeight;
        }

        y += 8;
        break;
      }

      case "center": {
        const px = Math.max(MIN_FONT_PX, Number(op.size) || 20);
        const bold = Boolean(op.bold);
        const lineHeight = Math.round(px * 1.42);
        const lines = wrapText(ctx, op.text, contentWidth, px, bold);

        for (const line of lines) {
          pushText({ text: line, x: widthDots / 2, y, px, bold, align: "center" });
          y += lineHeight;
        }

        y += 3;
        break;
      }

      case "footer": {
        pushText({ text: op.text, x: widthDots / 2, y: y + 4, px: 21, bold: false, align: "center" });
        y += 36;
        break;
      }

      case "kv": {
        const label = String(op.label ?? "");
        const value = String(op.value ?? "");
        const bold = Boolean(op.bold);
        const basePx = Math.max(MIN_FONT_PX, Number(op.size) || 24);
        const px = fitFontSize(ctx, `${label}  ${value}`, contentWidth, basePx, bold);
        const lineHeight = Math.round(px * 1.42);

        pushText({ text: label, x: PADDING_X, y, px, bold, align: "left" });
        pushText({ text: value, x: widthDots - PADDING_X, y, px, bold, align: "right" });
        y += lineHeight;
        break;
      }

      case "note": {
        const px = 21;
        const lineHeight = 31;
        const centered = op.align === "center";
        const lines = wrapText(ctx, op.text, contentWidth, px, false);

        for (const line of lines) {
          pushText({
            text: line,
            x: centered ? widthDots / 2 : PADDING_X,
            y,
            px,
            bold: false,
            align: centered ? "center" : "left",
          });
          y += lineHeight;
        }

        y += 2;
        break;
      }

      case "item": {
        const px = 23;
        const lineHeight = 32;
        const amount = String(op.amount ?? "");
        const amountWidth = measureText(ctx, amount, px, false);
        const nameText = op.qty > 1 ? `${op.name} ×${op.qty}` : String(op.name ?? "");
        const nameMaxWidth = Math.max(80, contentWidth - amountWidth - 16);
        const nameLines = wrapText(ctx, nameText, nameMaxWidth, px, false);

        pushText({ text: nameLines[0] || "", x: PADDING_X, y, px, bold: false, align: "left" });
        pushText({ text: amount, x: widthDots - PADDING_X, y, px, bold: false, align: "right" });

        for (let index = 1; index < nameLines.length; index += 1) {
          y += lineHeight;
          pushText({ text: nameLines[index], x: PADDING_X, y, px, bold: false, align: "left" });
        }

        y += lineHeight;

        for (const option of op.options || []) {
          const optionPx = 20;
          const optionLineHeight = 28;
          const optionLines = wrapText(ctx, `· ${option}`, contentWidth - 16, optionPx, false);

          for (const line of optionLines) {
            pushText({ text: line, x: PADDING_X + 16, y, px: optionPx, bold: false, align: "left" });
            y += optionLineHeight;
          }
        }

        y += 8;
        break;
      }

      case "divider": {
        y += 10;
        commands.push({ type: "dash", y: y, height: 3 });
        y += 16;
        break;
      }

      case "space": {
        y += Math.max(0, Number(op.size) || 8);
        break;
      }

      default: {
        break;
      }
    }
  }

  return { commands, height: Math.ceil(y + PADDING_BOTTOM) };
}

function drawLayout(commands, widthDots, height) {
  const canvas = createCanvas(widthDots, height);
  const ctx = canvas.getContext("2d");

  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, widthDots, height);
  ctx.textBaseline = "top";
  ctx.fillStyle = "#000000";
  ctx.strokeStyle = "#000000";
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";

  for (const command of commands) {
    if (command.type === "logo") {
      ctx.drawImage(command.image, command.x, command.y, command.width, command.height);
      continue;
    }

    if (command.type === "dash") {
      const right = widthDots - PADDING_X;

      for (let x = PADDING_X; x < right; x += 13) {
        ctx.fillRect(x, command.y, Math.min(8, right - x), command.height);
      }

      continue;
    }

    if (command.type === "text") {
      ctx.font = fontSpec(command.px, command.bold);
      ctx.textAlign = command.align;

      if (shouldFakeBold(command.bold)) {
        ctx.lineWidth = Math.max(0.5, command.px / 18);
        ctx.strokeText(command.text, command.x, command.y);
      }

      ctx.fillText(command.text, command.x, command.y);
    }
  }

  return canvas;
}

function rasterizeCanvas(canvas) {
  const width = canvas.width;
  const height = canvas.height;
  const bytesPerRow = Math.ceil(width / 8);
  const pixels = canvas.getContext("2d").getImageData(0, 0, width, height).data;
  const bitmap = Buffer.alloc(bytesPerRow * height);

  for (let y = 0; y < height; y += 1) {
    const rowStart = y * bytesPerRow;

    for (let x = 0; x < width; x += 1) {
      const offset = (y * width + x) * 4;
      const alpha = pixels[offset + 3] / 255;
      const luminance =
        ((pixels[offset] * 299 + pixels[offset + 1] * 587 + pixels[offset + 2] * 114) / 1000) *
          alpha +
        255 * (1 - alpha);

      if (luminance < DARK_THRESHOLD) {
        bitmap[rowStart + (x >> 3)] |= 0x80 >> (x & 7);
      }
    }
  }

  return { bitmap, bytesPerRow, height };
}

export function buildEscPos(raster, { cut = "partial", chunkRows = 1024 } = {}) {
  const { bitmap, bytesPerRow, height } = raster;
  // ESC @ 초기화 + GS L 0 0 으로 왼쪽 여백을 0으로 명시합니다.
  const parts = [Buffer.from([0x1b, 0x40]), Buffer.from([0x1d, 0x4c, 0x00, 0x00])];

  // 프린터 래스터 버퍼 한계를 넘지 않도록 1024줄씩 나눠 보냅니다.
  for (let offset = 0; offset < height; offset += chunkRows) {
    const rows = Math.min(chunkRows, height - offset);

    parts.push(
      Buffer.from([
        0x1d, 0x76, 0x30, 0x00, // GS v 0 — 래스터 비트맵
        bytesPerRow & 0xff,
        (bytesPerRow >> 8) & 0xff,
        rows & 0xff,
        (rows >> 8) & 0xff,
      ])
    );
    parts.push(bitmap.subarray(offset * bytesPerRow, (offset + rows) * bytesPerRow));
  }

  parts.push(Buffer.from([0x1b, 0x64, 0x03])); // ESC d 3 — 3줄 피드

  if (cut === "partial") {
    parts.push(Buffer.from([0x1d, 0x56, 0x42, 0x00])); // GS V B 0 — 부분 절단
  } else if (cut === "full") {
    parts.push(Buffer.from([0x1d, 0x56, 0x41, 0x00])); // GS V A 0 — 전체 절단
  }

  return Buffer.concat(parts);
}

export async function renderReceiptOps(
  ops,
  { widthDots = config.widthDots, cut = config.cut } = {}
) {
  ensureFonts();

  const logoImage = await loadLogo();
  const dotWidth = Math.max(256, Math.floor(Number(widthDots) / 8) * 8);
  const layout = buildLayout(ops, dotWidth, logoImage);
  const canvas = drawLayout(layout.commands, dotWidth, layout.height);
  const raster = rasterizeCanvas(canvas);

  return {
    canvas,
    widthDots: dotWidth,
    height: layout.height,
    bytes: buildEscPos(raster, { cut }),
  };
}
