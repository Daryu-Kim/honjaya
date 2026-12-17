// 좌석 QR 생성·SVG 저장 도우미.
// QR은 고객 시작 화면(/?table=N)으로 연결됩니다.
import QRCode from "qrcode";

export const PUBLIC_APP_ORIGIN = "https://honjaya.vercel.app";

const MM_PER_PX = 25.4 / 96;
const SHEET_COLUMNS = 3;
const SHEET_WIDTH_MM = 210;
const SHEET_MARGIN_MM = 8;

const CARD_BACKGROUND = "#17131d";
const CARD_GOLD = "#d4af6a";
const CARD_QR_BORDER = "#c9a45c";

const SANS_FONT =
  "'Noto Sans KR', 'Malgun Gothic', 'Apple SD Gothic Neo', sans-serif";
const SERIF_FONT = "Georgia, 'Noto Serif KR', 'Nanum Myeongjo', serif";

function round(value, digits = 2) {
  const factor = 10 ** digits;

  return Math.round(value * factor) / factor;
}

export function resolvePublicOrigin() {
  if (typeof window === "undefined" || !window.location) {
    return PUBLIC_APP_ORIGIN;
  }

  const { hostname, origin, protocol } = window.location;
  const isLocal =
    hostname === "localhost" || hostname === "127.0.0.1" || hostname === "::1";

  if (!origin || protocol === "file:" || isLocal) {
    return PUBLIC_APP_ORIGIN;
  }

  return origin;
}

export function buildSeatEntryUrl(tableNumber, origin = resolvePublicOrigin()) {
  const base = String(origin || PUBLIC_APP_ORIGIN).replace(/\/+$/, "");

  return `${base}/?table=${encodeURIComponent(tableNumber)}`;
}

export function buildQrCode(text, options = {}) {
  const { errorCorrectionLevel = "M", margin = 2 } = options;
  const qr = QRCode.create(String(text), { errorCorrectionLevel });
  const { size, data } = qr.modules;
  const runs = [];

  for (let row = 0; row < size; row += 1) {
    let col = 0;

    while (col < size) {
      if (!data[row * size + col]) {
        col += 1;
        continue;
      }

      let end = col + 1;

      while (end < size && data[row * size + end]) {
        end += 1;
      }

      const startX = col + margin;
      const startY = row + margin;
      const length = end - col;

      runs.push(`M${startX} ${startY}h${length}v1h-${length}z`);
      col = end;
    }
  }

  const totalSize = size + margin * 2;

  return {
    size: totalSize,
    viewBox: `0 0 ${totalSize} ${totalSize}`,
    path: runs.join(""),
  };
}

function escapeXml(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function buildCardSvg(card, layout) {
  const { x, y, width, height } = layout;
  const centerX = x + width / 2;
  const radius = Math.min(width, height) * 0.055;
  const paddingY = height * 0.075;
  const brandFont = height * 0.066;
  const labelFont = height * 0.05;
  const zoneFont = height * 0.03;
  const brandHeight = brandFont * 1.2;
  const labelHeight = labelFont * 1.25;
  const zoneHeight = zoneFont * 1.3;
  const qrBoxSize = Math.min(width * 0.68, height * 0.56);
  const freeSpace =
    height -
    paddingY * 2 -
    (brandHeight + qrBoxSize + labelHeight + zoneHeight);
  const gap = Math.max(freeSpace / 3, height * 0.015);

  let cursor = y + paddingY;
  const brandY = cursor + brandFont * 0.92;
  cursor += brandHeight + gap;

  const boxX = centerX - qrBoxSize / 2;
  const boxY = cursor;
  const boxPadding = qrBoxSize * 0.1;
  const qrScale = (qrBoxSize - boxPadding * 2) / card.qrSize;
  cursor += qrBoxSize + gap;

  const labelY = cursor + labelFont * 0.95;
  cursor += labelHeight + gap;

  const zoneY = cursor + zoneFont * 0.95;

  return [
    `<rect x="${round(x)}" y="${round(y)}" width="${round(
      width
    )}" height="${round(height)}" rx="${round(
      radius
    )}" fill="${CARD_BACKGROUND}"/>`,
    `<text x="${round(centerX)}" y="${round(
      brandY
    )}" text-anchor="middle" fill="#ffffff" font-family="${SANS_FONT}" font-size="${round(
      brandFont
    )}" font-weight="800" letter-spacing="${round(
      brandFont * 0.22
    )}">혼자야</text>`,
    `<rect x="${round(boxX)}" y="${round(boxY)}" width="${round(
      qrBoxSize
    )}" height="${round(qrBoxSize)}" rx="${round(
      qrBoxSize * 0.08
    )}" fill="#ffffff" stroke="${CARD_QR_BORDER}" stroke-width="${round(
      qrBoxSize * 0.012
    )}"/>`,
    `<path d="${card.qrPath}" transform="translate(${round(
      boxX + boxPadding
    )} ${round(boxY + boxPadding)}) scale(${round(
      qrScale,
      4
    )})" fill="#111111" shape-rendering="crispEdges"/>`,
    `<text x="${round(centerX)}" y="${round(
      labelY
    )}" text-anchor="middle" fill="${CARD_GOLD}" font-family="${SERIF_FONT}" font-size="${round(
      labelFont
    )}" font-weight="600" letter-spacing="${round(
      labelFont * 0.16
    )}">— ${escapeXml(card.tableNumber)}번 자리 —</text>`,
    `<text x="${round(centerX)}" y="${round(
      zoneY
    )}" text-anchor="middle" fill="#ffffff" fill-opacity="0.74" font-family="${SANS_FONT}" font-size="${round(
      zoneFont
    )}" letter-spacing="${round(zoneFont * 0.2)}">${escapeXml(
      card.zoneLabel
    )}</text>`,
  ].join("\n    ");
}

export function buildSeatSheetSvg({
  cards,
  cardHeightCm = 8,
  gapPx = 40,
  columns = SHEET_COLUMNS,
} = {}) {
  const list = Array.isArray(cards) ? cards.filter(Boolean) : [];
  const count = Math.max(list.length, 1);
  const cardHeight = Number(cardHeightCm) > 0 ? Number(cardHeightCm) * 10 : 80;
  const gap = Math.max(Number(gapPx) || 0, 0) * MM_PER_PX;
  const usableWidth = SHEET_WIDTH_MM - SHEET_MARGIN_MM * 2;
  const cardWidth = (usableWidth - gap * (columns - 1)) / columns;
  const rows = Math.ceil(count / columns);
  const sheetHeight =
    SHEET_MARGIN_MM * 2 + rows * cardHeight + Math.max(rows - 1, 0) * gap;
  const parts = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    `<svg xmlns="http://www.w3.org/2000/svg" width="${SHEET_WIDTH_MM}mm" height="${round(
      sheetHeight
    )}mm" viewBox="0 0 ${SHEET_WIDTH_MM} ${round(sheetHeight)}">`,
    `  <rect width="${SHEET_WIDTH_MM}" height="${round(
      sheetHeight
    )}" fill="#ffffff"/>`,
  ];

  list.forEach((card, index) => {
    const row = Math.floor(index / columns);
    const column = index % columns;
    const x = SHEET_MARGIN_MM + column * (cardWidth + gap);
    const y = SHEET_MARGIN_MM + row * (cardHeight + gap);
    const layout = { x, y, width: cardWidth, height: cardHeight };

    parts.push(`  <g>\n    ${buildCardSvg(card, layout)}\n  </g>`);
  });

  parts.push("</svg>");

  return parts.join("\n");
}

export function downloadSvgFile(filename, svgText) {
  if (typeof document === "undefined") return;

  const blob = new Blob([svgText], {
    type: "image/svg+xml;charset=utf-8",
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");

  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();

  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
