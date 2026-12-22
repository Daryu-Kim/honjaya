# 혼자야 영수증 출력 에이전트 (print-agent)

손님 결제 태블릿에서 영수증을 요청하면 `print_jobs` 에 작업이 생기고,
이 에이전트가 매장 프린터(**Bixolon SRP-330II · 3인치(79mm) ESC/POS**)로 영수증을 출력합니다.

- 한글 출력을 안정적으로 하려고 텍스트 코드페이지 대신 **이미지(1비트 래스터) → `GS v 0`** 방식으로 보냅니다.
- 글꼴은 컨테이너 이미지에 들어 있는 **나눔고딕(fonts-nanum)** 을 씁니다. 호스트 PC 에 한글 글꼴을 설치할 필요가 없습니다.
- 매장 로고는 `assets/logo.png` 를 이미지 상단에 인쇄합니다. 로고 파일은 1비트 흑백으로 미리 processed 되어 선명하게 출력됩니다.
- 기본 `docker compose up -d --build` 에는 포함되지 않습니다(`profiles: ["print"]`). 프린터를 붙인 매장 노트북에서만 켜면 됩니다.

## 1. 준비 (매장 노트북 · Ubuntu)

1. 프린터를 USB 로 연결하고 전원을 켭니다.
2. 프린터 장치가 생겼는지 확인합니다.

   ```bash
   ls -l /dev/usb/lp0
   ```

   파일이 없으면 `usblp` 모듈을 올립니다.

   ```bash
   sudo modprobe usblp
   # 재부팅 후에도 유지
   echo usblp | sudo tee /etc/modules-load.d/usblp.conf
   ```

   > `ipp-usb` 서비스가 USB 프린터를 먼저 잡아가면 `/dev/usb/lp0` 이 안 생길 수 있습니다.
   > 그럴 때는 `sudo systemctl stop ipp-usb && sudo systemctl disable ipp-usb` 후 다시 확인하세요.

3. `server/.env` 에 토큰과 장치 경로를 추가합니다. (값은 예시이니 직접 만든 토큰을 넣으세요)

   ```bash
   cd /opt/honjaya/server
   echo "PRINT_AGENT_TOKEN=$(openssl rand -hex 32)" >> .env
   echo "PRINT_DEVICE=/dev/usb/lp0" >> .env
   ```

   `PRINT_AGENT_TOKEN` 은 **api 와 print-agent 가 같이 쓰는 비밀 토큰**입니다. 비어 있으면 `/api/print-agent/*` 가 503 으로 막힙니다.

4. api 를 다시 만들어 토큰을 반영합니다.

   ```bash
   docker compose up -d --build
   ```

5. print-agent 를 켭니다.

   ```bash
   docker compose --profile print up -d --build print-agent
   docker compose logs -f print-agent
   ```

   로그에 아래처럼 나오면 정상입니다.

   ```
   [print-agent] 시작: API=http://api:3000, 출력=/dev/usb/lp0, 폭=512dots, 절단=partial, 주기=2500ms
   [print-agent] 한글 글꼴 준비 완료: /usr/share/fonts/truetype/nanum/NanumGothic.ttf / 굵게: .../NanumGothicBold.ttf
   [print-agent] 로고 준비 완료: /app/assets/logo.png (300x403, 출력 폭 260dots)
   ```

6. 관리자 페이지 → **결제 태블릿**(`/admin/pay-display`) → **영수증 출력** → **테스트 출력** 버튼으로 한 장 찍어 봅니다.

## 2. 동작 방식

1. 에이전트가 2.5초마다 `POST /api/print-agent/jobs/claim` 으로 대기 작업을 가져갑니다.
2. 영수증을 그려 프린터(`/dev/usb/lp0`)로 보냅니다.
3. 성공하면 `complete { ok: true }` → 상태 `PRINTED`, 실패하면 실패 사유와 함께 `FAILED` 로 기록됩니다.
4. `PRINTING` 상태에서 2분 넘게 응답이 없으면 자동으로 다시 대기시킵니다(5회를 넘기면 `FAILED`).

관리자 화면의 영수증 출력 목록에서 실패한 작업은 **다시 출력**, 대기 중인 작업은 **취소**할 수 있습니다.

## 3. 환경변수

| 변수 | 기본값(compose) | 설명 |
| --- | --- | --- |
| `PRINT_AGENT_API_URL` | `http://api:3000` | api 주소 |
| `PRINT_AGENT_API_KEY` | `${ANON_KEY}` | api 의 `apikey` 헤더 인증 값 |
| `PRINT_AGENT_TOKEN` | `${PRINT_AGENT_TOKEN}` | 에이전트 인증 토큰(필수) |
| `PRINT_DEVICE` | `/dev/usb/lp0` | USB 프린터 장치 경로 |
| `PRINT_WIDTH_DOTS` | `512` | 가로 도트 수. SRP-330II(180dpi·72mm)는 `512`, 203dpi 프린터는 `576` |
| `PRINT_LOGO_PATH` | `/app/assets/logo.png` | 영수증 상단 로고 이미지 경로(비우면 로고 없이 출력) |
| `PRINT_LOGO_WIDTH_DOTS` | `260` | 로고 출력 가로 폭(도트, 96~512). 260이면 약 37.1mm(180dpi 기준) |
| `PRINT_CUT` | `partial` | 용지 절단: `partial`(부분) / `full`(전체) / `none`(안 함) |
| `PRINT_POLL_MS` | `2500` | 대기 작업 확인 주기(ms) |
| `PRINT_COMMAND` | (비움) | 지정하면 장치 대신 셸 명령의 stdin 으로 ESC/POS 바이트를 넘깁니다(로컬 테스트용) |
| `PRINT_FONT_PATH` | (비움) | 직접 지정할 한글 글꼴 파일(.ttf) |
| `PRINT_FONT_BOLD_PATH` | (비움) | 직접 지정할 굵은 글꼴 파일(.ttf) |

## 4. 문제 해결

| 증상 | 확인할 것 |
| --- | --- |
| 로그에 `api 요청 실패: ... 401` / `503` | api 와 print-agent 의 `PRINT_AGENT_TOKEN` 이 같은지 확인 후 둘 다 재시작 |
| `프린터 장치(/dev/usb/lp0)를 열지 못했어요` | USB 연결, `ls -l /dev/usb/lp0`, `modprobe usblp`, `ipp-usb` 종료 여부 |
| 글자가 한쪽으로 치우치거나 잘림 | 프린터 해상도 확인 후 `.env` 의 `PRINT_WIDTH_DOTS` 를 맞춘 뒤 print-agent 재시작 (SRP-330II 180dpi = `512`, 203dpi = `576`) |
| 로고가 인쇄되지 않음 | `assets/logo.png` 포함 여부와 `PRINT_LOGO_PATH` 확인 후 이미지 재빌드 |
| 출력이 되는데 한글이 네모(□)로 나옴 | 이미지 재빌드(`docker compose --profile print build --no-cache print-agent`) 후 재시작 |
| 프린터가 용지를 자르지 않음 | `PRINT_CUT=full` 또는 `none` 으로 바꿔 확인 |
| 계속 `PENDING` 으로만 남음 | print-agent 가 켜져 있는지(`docker compose ps`), 토큰이 설정되어 있는지 확인 |

> `deploy/auto-deploy.sh` 의 자동 배포는 `docker compose up -d --build` 만 실행하므로
> **print-agent 는 자동으로 재빌드되지 않습니다.** print-agent 코드가 바뀌면 위 5번 명령을 직접 실행하세요.

## 5. Docker 없이 로컬에서 실행 (선택)

```bash
cd server/print-agent
npm ci
PRINT_AGENT_API_URL=http://127.0.0.1:3000 PRINT_AGENT_TOKEN=... npm start
```

Windows 로컬에서는 `PRINT_DEVICE=NUL` 로 지정하면 프린터 없이 claim → 렌더링 → 보고 흐름만 확인할 수 있습니다.
