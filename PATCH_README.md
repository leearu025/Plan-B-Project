# 플랜 B 라우터 — 업데이트 패치 적용 가이드

이 패치는 기존 `plan-b-project`에 다음 기능을 추가합니다:

- 기상청 초단기실황 API 실시간 연동 + 좌표→격자 Lambert 변환
- GPS 기반 현재 위치 인식 + "내 주변" 검색
- Google Maps 다크 테마 지도 화면 (핀, Plan B 점선, 하단 카드 스크롤)
- 일정 영속성 (앱 재시작 후에도 유지) — AsyncStorage
- AI 타이프라이터 브리핑 (글자별 타이핑 + 깜빡이는 커서)
- 검색 디바운스 (350ms) — 키 입력마다 API 안 쏨
- API 프록시 서버 + 키 환경변수화

---

## 0. 적용 전 백업

먼저 기존 프로젝트를 백업해두세요. 덮어쓰는 파일이 있어요.

```bash
cp -r plan-b-project plan-b-project.backup
```

---

## 1. 파일 배치

`patch/` 안의 파일들을 프로젝트 루트에 동일한 경로로 복사합니다.

**새로 생기는 파일 (덮어쓸 게 없음)**
```
contexts/schedule-context.tsx     ← 새 폴더
hooks/use-user-location.ts
components/ai-briefing.tsx        ← 새 폴더
services/api.ts                   ← 새 폴더
services/weather.ts
server/                           ← 새 폴더 전체
```

**덮어쓰는 파일**
```
app/_layout.tsx                   ← ScheduleProvider 추가
app/(tabs)/index.tsx              ← 검색·날씨·AI 통합
app/(tabs)/explore.tsx            ← 지도 화면 신규
package.json                      ← 새 deps
app.json                          ← 위치 권한 추가
```

**환경변수 템플릿 (.env로 복사 후 키 채우기)**
```
.env.example                      ← .env로 복사
server/.env.example               ← server/.env로 복사
```

---

## 2. 의존성 설치

루트에서:

```bash
npm install
```

이 패치가 추가하는 패키지:
- `expo-location` — GPS 권한 + 좌표 조회
- `react-native-maps` — Google Maps
- `@react-native-async-storage/async-storage` — 일정 영속성

서버용 (한 번만):

```bash
cd server
npm install
cd ..
```

---

## 3. API 키 설정

### 3-A. 직접 호출 모드 (개발/시연용 — 가장 빠름)

루트의 `.env` 파일을 열고 키 두 개를 채웁니다:

```
EXPO_PUBLIC_KTO_KEY=공공데이터포털_KTO_Decoded_키
EXPO_PUBLIC_KMA_KEY=공공데이터포털_KMA_Decoded_키
```

> **중요**: 이전에 `index.tsx`에 평문으로 박혀 있던 KTO 키는 깃 히스토리에 남아 있을 수 있으니, 공공데이터포털에서 **폐기 후 재발급** 받으시는 것을 추천드립니다. KMA 키는 [공공데이터포털 - 단기예보 조회서비스](https://www.data.go.kr/data/15084084/openapi.do)에서 활용신청 → 일반 인증키(Decoded) 발급받으세요. 보통 1~2시간 안에 승인됩니다.

### 3-B. 프록시 모드 (배포용 권장)

`server/.env`에 키 두 개를 채우고 서버를 띄웁니다:

```bash
cd server
# server/.env 작성
npm start
```

그리고 루트 `.env`에 한 줄만 추가:

```
EXPO_PUBLIC_PROXY_URL=http://192.168.0.10:3000
```

(같은 Wi-Fi에 있는 PC IP. `localhost`는 폰에서 PC를 가리키지 않으므로 안 됨.)

이 모드에서는 클라이언트의 `EXPO_PUBLIC_KTO_KEY`/`EXPO_PUBLIC_KMA_KEY`는 무시됩니다.

---

## 4. .gitignore 보강

루트 `.gitignore`에 한 줄 추가:

```
.env
server/.env
```

(현재 `.env*.local`만 있어서 `.env`가 그대로 커밋됩니다.)

---

## 5. 실행

```bash
npx expo start --clear
```

`--clear` 플래그는 `.env` 변경사항을 Metro 번들러에 반영하기 위해 필요합니다.

---

## 6. 확인 체크리스트

- [ ] 앱 실행 시 위치 권한 요청 다이얼로그가 뜸
- [ ] 헤더에 GPS 좌표가 표시됨
- [ ] "주변" 버튼으로 내 위치 기반 관광지가 검색됨
- [ ] 키워드 검색에 350ms 디바운스가 걸림 (스피너 회전)
- [ ] 일정 추가 시 카드에 "맑음 · 18°C · 2.3m/s" 같은 칩이 뜸
- [ ] 일정이 있으면 상단에 AI 타이프라이터 메시지가 한 글자씩 나옴
- [ ] 🌧️ 폭우 모드로 전환 시 카드가 적색 + Plan B 장소로 바뀜
- [ ] 지도 탭에서 일정 핀이 다크맵에 표시됨
- [ ] 앱을 완전히 종료 후 재실행해도 일정이 유지됨

---

## 7. 트러블슈팅

**"KMA API 응답이 XML입니다" 에러**
→ 키가 미인증 상태이거나 호출 한도 초과. 공공데이터포털에서 활용 승인 상태 확인.

**지도가 빈 화면**
→ Android는 Google Maps API 키가 추가로 필요할 수 있음. 개발용은 키 없이도 워터마크와 함께 작동. 운영 빌드는 [react-native-maps 설치 가이드](https://github.com/react-native-maps/react-native-maps/blob/master/docs/installation.md) 참조.

**프록시 모드에서 "Network request failed"**
→ 폰과 PC가 같은 Wi-Fi에 있는지, PC 방화벽이 3000 포트를 막지 않는지 확인.

**"위치 권한이 거부되었습니다"**
→ 폰 설정 → 앱 → Expo Go → 권한 → 위치 허용. 그 후 앱 내 📍 버튼 탭.
