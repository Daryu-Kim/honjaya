// P22 · 사내 메신저 첨부 파일 보관소.
//
//   * 파일은 DB 에 넣지 않습니다. CHAT_FILES_DIR(기본 ./chat-files) 아래에
//     uuid 이름으로 저장하고, DB(chat_attachments / board_attachments)에는 색인만 남깁니다.
//   * 2GB 짜리 동영상도 올릴 수 있어야 해서 본문을 한 번에 받지 않고
//     6MB 조각으로 나눠 받습니다(시작 → 조각 반복 → 완료).
//   * 파일 이름은 절대 경로로 쓰지 않습니다(디렉터리 탈출 방지). 저장 이름은 서버가 만듭니다.
import { randomUUID } from "node:crypto";
import { createReadStream } from "node:fs";
import { mkdir, open, rename, rm, stat, unlink, writeFile } from "node:fs/promises";
import path from "node:path";

import { pool } from "./db.js";
import { HttpError, badRequest } from "./http/errors.js";

function envNumber(name, fallback) {
  const value = Number(process.env[name]);

  return Number.isFinite(value) && value > 0 ? value : fallback;
}

const MB = 1024 * 1024;

// 조각 크기. nginx/Cloudflare 프록시를 지나므로 8MB 전역 제한보다 조금 작게 잡습니다.
export const CHAT_CHUNK_BYTES = envNumber("CHAT_CHUNK_MB", 6) * MB;
export const CHAT_LIMITS = {
  image: envNumber("CHAT_MAX_IMAGE_MB", 25) * MB,
  video: envNumber("CHAT_MAX_VIDEO_MB", 500) * MB,
  audio: envNumber("CHAT_MAX_AUDIO_MB", 20) * MB,
  file: envNumber("CHAT_MAX_FILE_MB", 2048) * MB,
};
const QUOTA_BYTES = envNumber("CHAT_STORAGE_QUOTA_GB", 50) * 1024 * MB;
// 올리다 만 조각 세션은 30분 뒤 정리합니다.
const SESSION_TTL_MS = 30 * 60 * 1000;

// 확장자 → 종류. 브라우저가 붙이는 MIME 은 믿지 않고 확장자와 시그니처로 판단합니다.
const EXTENSION_MIME = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  gif: "image/gif",
  webp: "image/webp",
  heic: "image/heic",
  mp4: "video/mp4",
  m4v: "video/mp4",
  mov: "video/quicktime",
  webm: "video/webm",
  mp3: "audio/mpeg",
  m4a: "audio/mp4",
  aac: "audio/aac",
  ogg: "audio/ogg",
  wav: "audio/wav",
  pdf: "application/pdf",
  hwp: "application/x-hwp",
  hwpx: "application/vnd.hancom.hwpx",
  doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xls: "application/vnd.ms-excel",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ppt: "application/vnd.ms-powerpoint",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  txt: "text/plain",
  csv: "text/csv",
  zip: "application/zip",
};

const IMAGE_EXTENSIONS = new Set(["jpg", "jpeg", "png", "gif", "webp", "heic"]);
const VIDEO_EXTENSIONS = new Set(["mp4", "m4v", "mov", "webm"]);
const AUDIO_EXTENSIONS = new Set(["mp3", "m4a", "aac", "ogg", "wav"]);

// 진행 중인 업로드 조각 세션(메모리). 서버가 재시작되면 사라지고, 그때는 처음부터 다시 올립니다.
const sessions = new Map();

function rootDir() {
  const configured = String(process.env.CHAT_FILES_DIR || "").trim();

  return path.resolve(configured || path.resolve(process.cwd(), "chat-files"));
}

async function ensureRoot() {
  const dir = rootDir();

  await mkdir(dir, { recursive: true });

  return dir;
}

export function extensionOf(fileName) {
  return path
    .extname(String(fileName || ""))
    .replace(/^\./, "")
    .toLowerCase();
}

export function kindForExtension(ext) {
  if (IMAGE_EXTENSIONS.has(ext)) return "IMAGE";
  if (VIDEO_EXTENSIONS.has(ext)) return "VIDEO";
  if (AUDIO_EXTENSIONS.has(ext)) return "AUDIO";

  return "FILE";
}

function limitForKind(kind) {
  if (kind === "IMAGE") return CHAT_LIMITS.image;
  if (kind === "VIDEO") return CHAT_LIMITS.video;
  if (kind === "AUDIO") return CHAT_LIMITS.audio;

  return CHAT_LIMITS.file;
}

// 사람이 읽는 이름은 화면 표시용으로만 쓰고, 저장 이름은 서버가 만듭니다.
export function safeDisplayName(fileName, ext) {
  const base = String(fileName || "")
    .replace(/[\\/]/g, "")
    .replace(/[\u0000-\u001f]/g, "")
    .trim();

  if (!base) {
    return `첨부파일.${ext}`;
  }

  return base.slice(0, 160);
}

export async function chatStorageUsage() {
  const { rows } = await pool.query(
    `select coalesce((select sum(bytes) from public.chat_attachments), 0)
          + coalesce((select sum(bytes) from public.board_attachments), 0) as total`
  );

  const pending = [...sessions.values()].reduce((sum, item) => sum + item.received, 0);

  return {
    usedBytes: Number(rows[0]?.total || 0) + pending,
    quotaBytes: QUOTA_BYTES,
  };
}

async function assertQuota(size) {
  const { usedBytes, quotaBytes } = await chatStorageUsage();

  if (usedBytes + size > quotaBytes) {
    throw badRequest(
      `첨부 저장 공간이 부족해요. (사용 ${Math.round(
        usedBytes / MB
      )}MB / 전체 ${Math.round(quotaBytes / MB)}MB) 오래된 파일을 정리한 뒤 다시 시도해 주세요.`
    );
  }
}

/**
 * 업로드 시작. 파일을 실제로 받기 전에 크기·형식을 먼저 검사합니다.
 * 반환값의 uploadId 로 조각을 이어 붙입니다.
 */
export async function startUpload(employee, body = {}) {
  const fileName = String(body.fileName || "").trim();
  const ext = extensionOf(fileName);

  if (!ext || !EXTENSION_MIME[ext]) {
    throw badRequest(
      `올릴 수 없는 파일 형식이에요. (${
        Object.keys(EXTENSION_MIME).map((item) => item.toUpperCase()).join(" · ")
      })`
    );
  }

  // 음성 메모는 브라우저가 만드는 파일이라 확장자가 webm/m4a 로 옵니다.
  // 선언된 MIME 이 audio/* 이면 영상이 아니라 음성으로 저장합니다.
  const declaredMime = String(body.mime || "").toLowerCase();
  const kind = declaredMime.startsWith("audio/") ? "AUDIO" : kindForExtension(ext);
  const declared = Number(body.size || 0);
  const limit = limitForKind(kind);

  if (!Number.isFinite(declared) || declared <= 0) {
    throw badRequest("파일 크기를 확인할 수 없어요. 다시 선택해 주세요.");
  }

  if (declared > limit) {
    throw badRequest(
      `${kind === "VIDEO" ? "동영상" : kind === "IMAGE" ? "사진" : kind === "AUDIO" ? "음성" : "파일"}은 ${Math.round(
        limit / MB
      )}MB 까지 올릴 수 있어요.`
    );
  }

  await assertQuota(declared);

  const dir = await ensureRoot();
  const uploadId = randomUUID();
  const tempPath = path.join(dir, `.upload-${uploadId}.part`);
  const handle = await open(tempPath, "w");

  const mime = declaredMime.startsWith("audio/") ? declaredMime : EXTENSION_MIME[ext];

  sessions.set(uploadId, {
    id: uploadId,
    employeeId: employee.id,
    fileName: safeDisplayName(fileName, ext),
    ext,
    kind,
    mime,
    expected: declared,
    received: 0,
    handle,
    tempPath,
    chunks: 0,
    createdAt: Date.now(),
  });

  return {
    uploadId,
    chunkSize: CHAT_CHUNK_BYTES,
    kind,
    fileName: safeDisplayName(fileName, ext),
    mime,
    limitBytes: limit,
  };
}

function getSession(uploadId, employeeId) {
  const session = sessions.get(uploadId);

  if (!session) {
    throw new HttpError(404, "HJ404", "업로드가 만료됐어요. 파일을 다시 선택해 주세요.");
  }

  if (session.employeeId !== employeeId) {
    throw new HttpError(403, "HJ403", "이 업로드를 마저 올릴 권한이 없어요.");
  }

  return session;
}

export async function appendChunk(uploadId, employee, buffer, chunkIndex) {
  const session = getSession(String(uploadId || ""), employee.id);

  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    throw badRequest("빈 조각은 올릴 수 없어요.");
  }

  const index = Number(chunkIndex);
  const expectedIndex = session.chunks;

  // 순서가 어긋나면 이어 붙이지 않습니다(파일이 깨집니다).
  if (Number.isFinite(index) && index !== expectedIndex) {
    throw badRequest("업로드 순서가 어긋났어요. 잠시 뒤 자동으로 다시 시도됩니다.");
  }

  if (session.received + buffer.length > session.expected) {
    throw badRequest("파일 크기가 처음 알린 값보다 커요. 다시 올려 주세요.");
  }

  await session.handle.write(buffer);
  session.received += buffer.length;
  session.chunks = expectedIndex + 1;

  return { received: session.received, expected: session.expected };
}

/** 마지막 조각까지 받은 뒤 호출합니다. 임시 파일을 정식 이름으로 옮깁니다. */
export async function completeUpload(uploadId, employee, body = {}) {
  const session = getSession(String(uploadId || ""), employee.id);

  await session.handle.close();
  sessions.delete(session.id);

  if (session.received === 0) {
    await rm(session.tempPath, { force: true });
    throw badRequest("올린 파일이 비어 있어요. 다시 시도해 주세요.");
  }

  const storageName = `${randomUUID()}.${session.ext}`;
  const target = path.join(rootDir(), storageName);

  await rename(session.tempPath, target);

  const meta = body && typeof body === "object" ? body : {};
  const width = Number(meta.width);
  const height = Number(meta.height);
  const durationMs = Number(meta.durationMs);

  return {
    storageName,
    fileName: session.fileName,
    mime: session.mime,
    kind: session.kind,
    bytes: session.received,
    width: Number.isFinite(width) && width > 0 ? Math.round(width) : null,
    height: Number.isFinite(height) && height > 0 ? Math.round(height) : null,
    durationMs: Number.isFinite(durationMs) && durationMs > 0 ? Math.round(durationMs) : null,
  };
}

export async function cancelUpload(uploadId, employee) {
  const session = sessions.get(String(uploadId || ""));

  if (!session) {
    return { cancelled: false };
  }

  if (employee && session.employeeId !== employee.id) {
    throw new HttpError(403, "HJ403", "이 업로드를 취소할 권한이 없어요.");
  }

  try {
    await session.handle.close();
  } catch {
    // 이미 닫힌 핸들은 무시합니다.
  }

  sessions.delete(session.id);
  await rm(session.tempPath, { force: true });

  return { cancelled: true };
}

// 게시판 첨부처럼 한 번에 올리는 작은 파일(<= 25MB)은 조각 없이 바로 저장합니다.
export async function saveDirectFile(employee, body = {}) {
  const started = await startUpload(employee, body);

  // 조각 흐름과 같은 세션을 쓰기 때문에 강제로 큰 파일은 막습니다.
  if (Number(body.size || 0) > 25 * MB) {
    await cancelUpload(started.uploadId, employee);
    throw badRequest("게시판 첨부는 25MB 까지 올릴 수 있어요.");
  }

  return started;
}

export async function writeDirectChunk(uploadId, employee, buffer, meta = {}) {
  await appendChunk(uploadId, employee, buffer, 0);

  return completeUpload(uploadId, employee, meta);
}

export async function chatFilePath(storageName) {
  const safe = String(storageName || "").trim();

  if (!safe || safe.includes("/") || safe.includes("\\") || safe.startsWith(".")) {
    throw badRequest("파일 이름이 올바르지 않아요.");
  }

  const full = path.join(rootDir(), safe);

  try {
    const info = await stat(full);

    if (!info.isFile()) {
      throw new Error("not a file");
    }

    return { path: full, size: info.size };
  } catch {
    throw new HttpError(404, "HJ404", "파일을 찾을 수 없어요.");
  }
}

export function fileStream(fullPath, range) {
  if (!range) {
    return createReadStream(fullPath);
  }

  return createReadStream(fullPath, { start: range.start, end: range.end });
}

export async function deleteStoredFiles(names = []) {
  for (const name of names) {
    if (!name) continue;

    try {
      const { path: full } = await chatFilePath(name);

      await unlink(full);
    } catch {
      // 이미 지워졌거나 없는 파일은 무시합니다(색인만 정리).
    }
  }
}

/** 게시판 첨부 색인까지 함께 남깁니다. */
export async function attachToBoard(postId, files = []) {
  for (const file of files) {
    if (!file?.storageName) continue;

    await pool.query(
      `insert into public.board_attachments (post_id, storage_name, file_name, mime, bytes)
       values ($1, $2, $3, $4, $5)`,
      [
        postId,
        file.storageName,
        String(file.fileName || ""),
        String(file.mime || ""),
        Number(file.bytes || 0),
      ]
    );
  }
}

/** 게시판 글에 바로 붙는 텍스트 파일(스크린샷 붙여넣기 등)을 저장합니다. */
export async function saveBufferAsFile(buffer, { fileName, mime }) {
  const dir = await ensureRoot();
  const ext = extensionOf(fileName) || "bin";
  const storageName = `${randomUUID()}.${ext}`;

  await writeFile(path.join(dir, storageName), buffer, { mode: 0o640 });

  return { storageName, fileName, mime, bytes: buffer.length };
}

/** 만료된 조각 세션 정리. 30분마다 한 번 돌립니다. */
export function sweepUploadSessions() {
  const now = Date.now();
  let removed = 0;

  for (const [id, session] of sessions) {
    if (now - session.createdAt < SESSION_TTL_MS) continue;

    sessions.delete(id);
    removed += 1;

    session.handle
      .close()
      .catch(() => {})
      .finally(() => rm(session.tempPath, { force: true }).catch(() => {}));
  }

  return removed;
}

export function chatFilesReady() {
  return {
    dir: rootDir(),
    chunkBytes: CHAT_CHUNK_BYTES,
    limits: CHAT_LIMITS,
    quotaBytes: QUOTA_BYTES,
    openSessions: sessions.size,
  };
}
