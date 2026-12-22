FROM node:22-bookworm-slim

WORKDIR /app

# 한글 래스터 렌더링에 쓸 나눔고딕(굵게 포함). 호스트 OS 에 한글 글꼴이 없어도 동작합니다.
RUN apt-get update \
  && apt-get install -y --no-install-recommends fonts-nanum fontconfig \
  && rm -rf /var/lib/apt/lists/*

COPY package.json package-lock.json ./
RUN npm ci --omit=dev

COPY src ./src
COPY assets ./assets

ENV NODE_ENV=production
ENV TZ=Asia/Seoul

# 외부 포트를 열지 않습니다. api 컨테이너로만 요청합니다.
CMD ["node", "src/index.js"]
