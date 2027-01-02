// 영수증 DOM 을 MMS 발송용 JPEG data URL 로 변환합니다.
function loadImage(src) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("영수증 이미지를 읽지 못했어요."));
    image.src = src;
  });
}

async function waitForImages(element) {
  const images = Array.from(element.querySelectorAll("img"));

  await Promise.all(
    images.map((image) => {
      if (image.complete && image.naturalWidth > 0) return Promise.resolve();

      return new Promise((resolve) => {
        image.addEventListener("load", resolve, { once: true });
        image.addEventListener("error", resolve, { once: true });
      });
    })
  );

  if (document.fonts?.ready) {
    await document.fonts.ready.catch(() => {});
  }
}

const MAX_MMS_IMAGE_HEIGHT = 1400;

function encodeJpegWithinLimit(image, maxBytes) {
  const widths = [900, 780, 660, 560, 480];
  const qualities = [0.9, 0.82, 0.74, 0.66, 0.58, 0.5];
  let lastDataUrl = "";

  for (const maxWidth of widths) {
    const scale = Math.min(
      1,
      maxWidth / image.naturalWidth,
      MAX_MMS_IMAGE_HEIGHT / image.naturalHeight
    );
    const width = Math.max(1, Math.round(image.naturalWidth * scale));
    const height = Math.max(1, Math.round(image.naturalHeight * scale));
    const canvas = document.createElement("canvas");

    canvas.width = width;
    canvas.height = height;

    const context = canvas.getContext("2d");

    if (!context) throw new Error("영수증 이미지를 만들지 못했어요.");

    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, width, height);
    context.drawImage(image, 0, 0, width, height);

    for (const quality of qualities) {
      const dataUrl = canvas.toDataURL("image/jpeg", quality);

      lastDataUrl = dataUrl;

      const base64 = dataUrl.split(",")[1] || "";
      const byteLength = Math.floor((base64.length * 3) / 4);

      if (byteLength <= maxBytes) return dataUrl;
    }
  }

  return lastDataUrl;
}

export async function renderReceiptImage(
  element,
  { maxBytes = 195 * 1024 } = {}
) {
  if (!element) {
    throw new Error("영수증 화면을 찾을 수 없어요.");
  }

  await waitForImages(element);

  const { toPng } = await import("html-to-image");
  const pngDataUrl = await toPng(element, {
    pixelRatio: 2,
    backgroundColor: "#ffffff",
    cacheBust: true,
  });
  const image = await loadImage(pngDataUrl);
  const jpegDataUrl = encodeJpegWithinLimit(image, maxBytes);

  if (!jpegDataUrl) {
    throw new Error("영수증 이미지를 만들지 못했어요.");
  }

  return jpegDataUrl;
}
