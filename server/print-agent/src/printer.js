// ESC/POS 바이트를 실제 프린터로 보냅니다.
//   * 기본: USB 프린터 장치(/dev/usb/lp0)에 직접 씁니다.
//   * PRINT_COMMAND 가 있으면 셸 명령의 stdin 으로 바이트를 넘깁니다(개발·테스트용).
import { spawn } from "node:child_process";
import { open } from "node:fs/promises";

import { config } from "./config.js";

function runCommand(command, bytes) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, { shell: true, windowsHide: true });
    let stderr = "";
    let settled = false;

    const finish = (error) => {
      if (settled) {
        return;
      }

      settled = true;

      if (error) {
        reject(error);
      } else {
        resolve();
      }
    };

    child.on("error", (error) => {
      finish(new Error(`출력 명령을 실행하지 못했어요: ${error.message}`));
    });
    child.stderr?.on("data", (chunk) => {
      if (stderr.length < 2000) {
        stderr += chunk.toString("utf8");
      }
    });
    child.on("close", (code) => {
      if (code === 0) {
        finish();
      } else {
        finish(new Error(stderr.trim() || `출력 명령이 코드 ${code} 로 끝났어요.`));
      }
    });

    child.stdin.on("error", () => {});
    child.stdin.end(bytes);
  });
}

export async function sendToPrinter(bytes) {
  if (config.command) {
    await runCommand(config.command, bytes);
    return;
  }

  let handle = null;

  try {
    handle = await open(config.device, "w");
  } catch (error) {
    throw new Error(`프린터 장치(${config.device})를 열지 못했어요: ${error.message}`);
  }

  try {
    let offset = 0;

    while (offset < bytes.length) {
      const { bytesWritten } = await handle.write(bytes, offset, bytes.length - offset);

      if (!bytesWritten) {
        throw new Error(`프린터(${config.device})로 데이터를 다 쓰지 못했어요.`);
      }

      offset += bytesWritten;
    }
  } finally {
    await handle.close().catch(() => {});
  }
}
