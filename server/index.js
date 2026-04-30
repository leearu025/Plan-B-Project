// server/index.js
// KTO TourAPI 4.0 + 기상청 단기예보 API 프록시 서버.
// 클라이언트에서 키를 노출하지 않기 위해 이 서버가 키를 들고 호출 후 응답을 그대로 전달.

const express = require('express');
const cors = require('cors');

const KTO_KEY = process.env.KTO_KEY;
const KMA_KEY = process.env.KMA_KEY;
const PORT = process.env.PORT || 3000;

if (!KTO_KEY || !KMA_KEY) {
  console.error('❌ KTO_KEY 또는 KMA_KEY 환경변수가 없습니다. .env 파일을 확인하세요.');
  process.exit(1);
}

const app = express();
app.use(cors());

const KTO_BASE = 'https://apis.data.go.kr/B551011/KorService2';
const KMA_BASE = 'https://apis.data.go.kr/1360000/VilageFcstInfoService_2.0';

// KTO 화이트리스트 - 임의 endpoint 호출 차단
const KTO_ALLOWED = new Set([
  'searchKeyword2',
  'locationBasedList2',
  'detailCommon2',
  'areaBasedList2',
]);

const KMA_ALLOWED = new Set([
  'getUltraSrtNcst',
  'getUltraSrtFcst',
  'getVilageFcst',
]);

// 간단한 IP별 호출 제한 (분당 60회)
const rateLimit = new Map(); // ip -> { count, resetAt }
function checkRate(req, res, next) {
  const ip = req.ip;
  const now = Date.now();
  const bucket = rateLimit.get(ip);
  if (!bucket || now > bucket.resetAt) {
    rateLimit.set(ip, { count: 1, resetAt: now + 60_000 });
    return next();
  }
  if (bucket.count >= 60) {
    return res.status(429).json({ error: 'rate limit exceeded' });
  }
  bucket.count++;
  next();
}

app.use(checkRate);

// 헬스체크
app.get('/health', (_req, res) => res.json({ ok: true, ts: Date.now() }));

// KTO 프록시
app.get('/api/kto/:endpoint', async (req, res) => {
  const { endpoint } = req.params;
  if (!KTO_ALLOWED.has(endpoint)) {
    return res.status(400).json({ error: 'endpoint not allowed' });
  }
  const params = new URLSearchParams({
    serviceKey: KTO_KEY,
    MobileOS: 'ETC',
    MobileApp: 'PlanB',
    _type: 'json',
    ...req.query,
  });
  const url = `${KTO_BASE}/${endpoint}?${params.toString()}`;
  try {
    const upstream = await fetch(url);
    const text = await upstream.text();
    res.set('Content-Type', upstream.headers.get('content-type') || 'application/json');
    res.status(upstream.status).send(text);
  } catch (e) {
    console.error('KTO proxy error:', e);
    res.status(502).json({ error: 'upstream failed', detail: e.message });
  }
});

// KMA 프록시
app.get('/api/kma/:endpoint', async (req, res) => {
  const { endpoint } = req.params;
  if (!KMA_ALLOWED.has(endpoint)) {
    return res.status(400).json({ error: 'endpoint not allowed' });
  }
  const params = new URLSearchParams({
    serviceKey: KMA_KEY,
    dataType: 'JSON',
    ...req.query,
  });
  const url = `${KMA_BASE}/${endpoint}?${params.toString()}`;
  try {
    const upstream = await fetch(url);
    const text = await upstream.text();
    res.set('Content-Type', upstream.headers.get('content-type') || 'application/json');
    res.status(upstream.status).send(text);
  } catch (e) {
    console.error('KMA proxy error:', e);
    res.status(502).json({ error: 'upstream failed', detail: e.message });
  }
});

app.listen(PORT, () => {
  console.log(`✅ Plan B 프록시 서버 시작: http://localhost:${PORT}`);
  console.log(`   허용된 KTO endpoint: ${[...KTO_ALLOWED].join(', ')}`);
  console.log(`   허용된 KMA endpoint: ${[...KMA_ALLOWED].join(', ')}`);
});
