// P16 — 근로계약서 첨부(주민등록증 사본·통장 사본) 암호화.
//
// 이 서버는 키를 환경변수로 주입하는 운영 환경이 아닙니다(과거 ARC_FIELD_KEY 를
// 넣지 못해 민감정보 화면이 잠긴 적이 있습니다). 그래서 키를 설정하지 않아도
// 동작해야 합니다.
//
//   * 키 파일: CONTRACT_KEY_FILE 또는 <cwd>/secure-keys/contract-field.key
//   * 파일이 없으면 32바이트 난수를 만들어 저장합니다(0600). 한 번 만들면 그대로 씁니다.
//   * 알고리즘: AES-256-GCM (기밀성 + 무결성). 저장 형식은
//       MAGIC("HJC1") | IV(12) | AUTH_TAG(16) | CIPHERTEXT
//   * 키 파일을 잃으면 기존 첨부는 복호화할 수 없습니다. 서버 백업 대상에 포함됩니다.
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";

import { HttpError } from "./http/errors.js";

const ALGORITHM = "aes-256-gcm";
const KEY_BYTES = 32;
const IV_BYTES = 12;
const TAG_BYTES = 16;
const MAGIC = Buffer.from("HJC1", "latin1");

let cachedKey = null;

export function contractKeyFile() {
  const configured = String(process.env.CONTRACT_KEY_FILE || "").trim();

  return configured
    ? path.resolve(configured)
    : path.resolve(process.cwd(), "secure-keys", "contract-field.key");
}

function assertKey(raw, file) {
  if (raw.length !== KEY_BYTES) {
    throw new HttpError(
      500,
      "HJ500",
      "계약서 암호화 키 파일이 손상되었습니다. 서버 관리자에게 문의해 주세요.",
      { file, bytes: raw.length }
    );
  }

  return raw;
}

/** 키를 읽거나, 없으면 만들어서 파일로 남깁니다. */
export function contractKey() {
  if (cachedKey) {
    return cachedKey;
  }

  const file = contractKeyFile();

  if (existsSync(file)) {
    cachedKey = assertKey(readFileSync(file), file);

    return cachedKey;
  }

  mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });

  const generated = randomBytes(KEY_BYTES);

  try {
    // 'wx' — 다른 요청이 먼저 만들었으면 덮어쓰지 않고 그 키를 씁니다.
    writeFileSync(file, generated, { mode: 0o600, flag: "wx" });
    cachedKey = generated;
  } catch (error) {
    if (error?.code === "EEXIST") {
      cachedKey = assertKey(readFileSync(file), file);
    } else {
      throw new HttpError(
        500,
        "HJ500",
        "계약서 암호화 키를 저장하지 못했습니다. 서버 저장 공간을 확인해 주세요.",
        { file, reason: error?.code || error?.message || "" }
      );
    }
  }

  return cachedKey;
}

/** 평문 Buffer → 암호문 Buffer(MAGIC|IV|TAG|CT). */
export function encryptBuffer(plain) {
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv(ALGORITHM, contractKey(), iv);
  const body = Buffer.concat([cipher.update(plain), cipher.final()]);

  return Buffer.concat([MAGIC, iv, cipher.getAuthTag(), body]);
}

/** 암호문 Buffer → 평문 Buffer. 키가 바뀌었거나 파일이 깨졌으면 500. */
export function decryptBuffer(payload) {
  const buffer = Buffer.isBuffer(payload) ? payload : Buffer.from(payload);

  if (
    buffer.length < MAGIC.length + IV_BYTES + TAG_BYTES ||
    !buffer.subarray(0, MAGIC.length).equals(MAGIC)
  ) {
    throw new HttpError(
      500,
      "HJ500",
      "암호화된 첨부 파일 형식이 아니에요. 다시 올려 주세요."
    );
  }

  const iv = buffer.subarray(MAGIC.length, MAGIC.length + IV_BYTES);
  const tag = buffer.subarray(
    MAGIC.length + IV_BYTES,
    MAGIC.length + IV_BYTES + TAG_BYTES
  );
  const body = buffer.subarray(MAGIC.length + IV_BYTES + TAG_BYTES);

  try {
    const decipher = createDecipheriv(ALGORITHM, contractKey(), iv);

    decipher.setAuthTag(tag);

    return Buffer.concat([decipher.update(body), decipher.final()]);
  } catch {
    throw new HttpError(
      500,
      "HJ500",
      "첨부 파일을 복호화하지 못했어요. 암호화 키 파일이 바뀌지 않았는지 확인해 주세요."
    );
  }
}

export function contractCryptoHealth() {
  const file = contractKeyFile();

  return {
    keyFile: file,
    keyPresent: existsSync(file),
  };
}
