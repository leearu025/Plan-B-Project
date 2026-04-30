# Plan B 프록시 서버

KTO TourAPI 4.0 + 기상청 단기예보 조회서비스를 프록시하는 가벼운 Express 서버.
**클라이언트에서 API 키가 노출되는 것을 막기 위해** 이 서버가 키를 들고 외부 호출을 대신 수행합니다.

## 실행

```bash
cd server
npm install
cp .env.example .env
# .env 열어서 KTO_KEY, KMA_KEY 채우기 (Decoded 키)
npm start
```

서버는 기본적으로 `http://localhost:3000`에서 동작합니다.

## 클라이언트 연결

`plan-b-project` 루트의 `.env`에 한 줄 추가:

```
EXPO_PUBLIC_PROXY_URL=http://<서버_IP>:3000
```

- 로컬에서 Expo Go로 실행 중이라면 같은 Wi-Fi의 PC IP를 사용 (예: `http://192.168.0.10:3000`).
- `localhost`는 폰에서 PC를 가리키지 않으므로 사용 금지.
- 클라우드 배포 시(예: Railway, Fly.io, Render) 발급된 https URL로 교체.

`EXPO_PUBLIC_PROXY_URL`이 설정되면 클라이언트는 자동으로 프록시 모드로 동작하며, 이때 클라이언트 쪽 `EXPO_PUBLIC_KTO_KEY` / `EXPO_PUBLIC_KMA_KEY`는 더 이상 필요 없습니다.

## 보안

- API 호출 endpoint는 화이트리스트로 제한 (임의 endpoint 호출 차단).
- IP별 분당 60회 호출 제한 (`/server/index.js`의 `checkRate` 참조).
- CORS는 모든 도메인 허용 상태 — **운영에서는 자신의 앱 도메인으로 제한 필요**.

## 배포 옵션

가장 간단한 무료/저비용 옵션:
- [Railway](https://railway.app) — 깃 푸시 연동, 5분 내 배포
- [Render](https://render.com) — Free Web Service
- [Fly.io](https://fly.io) — `fly launch && fly deploy`

배포 후 환경변수에 `KTO_KEY` / `KMA_KEY`를 등록하면 됩니다.
