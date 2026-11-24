# damapan - 웹 당구 게임

## 배포된 버전 (즉시 플레이 가능)

**https://damapan.exijn.com/** — Ubuntu VPS(`inryeok-old`, 210.207.108.202)에 배포됨.
IP(http://210.207.108.202/)로도 계속 접속 가능(호환용으로 남겨둠, 인증서는 도메인 기준이라 경고가 뜸).

- `/opt/damapan` 에 소스 위치, `client`는 `npm run build` 정적 파일을 nginx가 서빙
- `server`는 systemd 서비스 `damapan-server` (포트 2567, nginx가 `/ws`로 리버스 프록시)
- DNS: 가비아(Gabia)에서 `damapan.exijn.com` A 레코드 → 210.207.108.202
- HTTPS: Let's Encrypt(certbot), damapan.exijn.com 전용 인증서, 만료 2027-02-22
  - **주의**: `certbot.timer`가 이 서버에서 비활성 상태(2026-10-21부터, 이번 작업과 무관하게 이미 꺼져 있었음) —
    자동 갱신이 되지 않으므로 만료 전에 수동 갱신하거나 타이머를 다시 켜야 함
    (`sudo systemctl enable --now certbot.timer`)
- 기존 Minecraft(Docker, 25565)와 기존 nginx `default` 사이트는 그대로 유지됨 (healthy 상태 확인됨)
- 주의: 인증 없음 — 방 코드를 아는 사람만 대전에 참가 가능하지만 URL 자체는 누구나 접근 가능.


## 1단계: 로컬 1인 연습 (4구 / 3구)

```
cd client
npm install
npm run dev
```

브라우저에서 http://localhost:5173/ 접속.

### 조작법
- ←→ : 조준 (coarse)
- Shift + ←→ : 미세 조준
- ↑↓ : 파워 조절
- W/S : 당점 상하 (팔로우/드로우)
- A/D : 당점 좌우 (잉글리시)
- X : 당점 초기화
- Space : 샷 (공이 멈출 때까지 재입력 불가)
- C : 카메라 전환 (탑뷰 / 수구 뒤 시점)
- R : 재시작

### 게임 시작 전 설정
- 모드: 4구 / 3구(쓰리쿠션)
- 각 플레이어 다마(목표 점수), 4구는 마무리 쿠션 조건(0~3)도 설정

경기 시작 시 두 수구가 대각선 양쪽 모서리에서 굴러와 서로 충돌 후 멈춘 위치가
실제 경기 시작 배치로 쓰입니다 (이 과정은 득점/파울에 포함되지 않음).

## 2단계: 1대1 온라인 대전

서버(WebSocket 기반 커스텀 프로토콜, `server/`)와 클라이언트를 함께 실행합니다.

```
# 터미널 1
cd server
npm install
npm run dev          # ws://localhost:2567 (REST 헬스체크: /health)

# 터미널 2
cd client
npm install
npm run dev           # http://localhost:5173
```

브라우저에서 http://localhost:5173/ 접속 후 "친구와 1대1 대전" 선택:
1. 한 명이 닉네임 입력 후 "새 방 만들기" → 방 코드/초대 링크 생성
2. 상대는 초대 링크로 접속하거나 닉네임+방 코드로 "참가하기"
3. 방장이 모드/다마/마무리 쿠션 조건 설정 → 둘 다 "준비 완료"를 누르면 자동 시작
4. 서버가 물리 시뮬레이션과 점수/턴을 확정하며, 두 브라우저에 동일한 결과가 보여집니다.
5. 카메라(탑뷰/수구 뒤 시점)는 각자 독립적으로 전환 가능합니다.

기본적으로 클라이언트는 `ws://<접속한 호스트>:2567/ws` 로 연결합니다.
다른 머신에서 접속할 경우 `client/.env` 에 `VITE_SERVER_URL=ws://<서버주소>:2567/ws` 를 설정하세요.

### 알려진 단순화 사항
- Colyseus 대신 자체 WebSocket 프로토콜 사용 (현재 npm에 배포된 colyseus.js 0.16 클라이언트가
  설치된 colyseus 서버 0.18의 프로토콜과 호환되지 않아 전환함)
- 재접속(reconnect) 미지원: 플레이 중 한쪽이 나가면 경기가 "종료" 상태로 처리됨
- 실시간 조준선/파워 동기화 없음 (샷이 발사된 순간부터 물리 결과만 동기화)
