// services/weather.ts
// 기상청 단기예보 조회서비스 - 초단기실황(getUltraSrtNcst) 연동
import { kmaUrl } from './api';

/**
 * 위경도(WGS84) → 기상청 격자 좌표(nx, ny) 변환.
 * Lambert Conformal Conic projection. 기상청 공식 알고리즘.
 */
export function latLonToGrid(lat: number, lon: number): { nx: number; ny: number } {
  const RE = 6371.00877, GRID = 5.0;
  const SLAT1 = 30.0, SLAT2 = 60.0;
  const OLON = 126.0, OLAT = 38.0;
  const XO = 43, YO = 136;
  const DEGRAD = Math.PI / 180.0;
  const re = RE / GRID;
  const slat1 = SLAT1 * DEGRAD, slat2 = SLAT2 * DEGRAD;
  const olon = OLON * DEGRAD, olat = OLAT * DEGRAD;

  let sn = Math.tan(Math.PI * 0.25 + slat2 * 0.5) / Math.tan(Math.PI * 0.25 + slat1 * 0.5);
  sn = Math.log(Math.cos(slat1) / Math.cos(slat2)) / Math.log(sn);
  let sf = Math.tan(Math.PI * 0.25 + slat1 * 0.5);
  sf = (Math.pow(sf, sn) * Math.cos(slat1)) / sn;
  let ro = Math.tan(Math.PI * 0.25 + olat * 0.5);
  ro = (re * sf) / Math.pow(ro, sn);

  let ra = Math.tan(Math.PI * 0.25 + lat * DEGRAD * 0.5);
  ra = (re * sf) / Math.pow(ra, sn);
  let theta = lon * DEGRAD - olon;
  if (theta > Math.PI) theta -= 2.0 * Math.PI;
  if (theta < -Math.PI) theta += 2.0 * Math.PI;
  theta *= sn;

  const nx = Math.floor(ra * Math.sin(theta) + XO + 0.5);
  const ny = Math.floor(ro - ra * Math.cos(theta) + YO + 0.5);
  return { nx, ny };
}

/**
 * 초단기실황 base_date / base_time 계산.
 * 매시 정각 발표, 40분 이후 API 제공 시작 → 안전 마진 5분 (45분 기준).
 */
function getNcstBase(): { baseDate: string; baseTime: string } {
  const now = new Date();
  if (now.getMinutes() < 45) now.setHours(now.getHours() - 1);
  const pad = (n: number) => String(n).padStart(2, '0');
  const baseDate = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}`;
  const baseTime = `${pad(now.getHours())}00`;
  return { baseDate, baseTime };
}

export type RainType = 'none' | 'rain' | 'snow' | 'sleet' | 'shower';

export interface WeatherSnapshot {
  rainType: RainType;
  rainTypeCode: number;
  precipitation: number;
  temperature: number;
  windSpeed: number;
  humidity: number;
  isBadWeather: boolean;
  badReason: string | null;
  baseDate: string;
  baseTime: string;
  fetchedAt: number;
}

const PTY_MAP: Record<string, RainType> = {
  '0': 'none', '1': 'rain', '2': 'sleet', '3': 'snow',
  '5': 'shower', '6': 'shower', '7': 'snow',
};

const RAIN_TYPE_LABEL: Record<RainType, string> = {
  none: '맑음', rain: '비', snow: '눈', sleet: '비/눈', shower: '빗방울',
};

export function rainLabel(t: RainType): string {
  return RAIN_TYPE_LABEL[t];
}

const CACHE_TTL = 10 * 60 * 1000;
const cache = new Map<string, { data: WeatherSnapshot; ts: number }>();

export async function getCurrentWeather(lat: number, lon: number): Promise<WeatherSnapshot> {
  const { nx, ny } = latLonToGrid(lat, lon);
  const { baseDate, baseTime } = getNcstBase();
  const cacheKey = `${nx}_${ny}_${baseDate}_${baseTime}`;

  const cached = cache.get(cacheKey);
  if (cached && Date.now() - cached.ts < CACHE_TTL) return cached.data;

  const url = kmaUrl('getUltraSrtNcst', {
    numOfRows: '10',
    pageNo: '1',
    base_date: baseDate,
    base_time: baseTime,
    nx: String(nx),
    ny: String(ny),
  });

  const res = await fetch(url);
  const text = await res.text();

  if (text.trim().startsWith('<')) {
    throw new Error('KMA API 응답이 XML입니다. 키 또는 호출 한도 확인 필요.');
  }

  const json = JSON.parse(text);
  const items = json.response?.body?.items?.item;
  if (!Array.isArray(items)) {
    const msg = json.response?.header?.resultMsg ?? 'unknown error';
    throw new Error(`KMA 응답 데이터 없음: ${msg}`);
  }

  const get = (cat: string): string | null => {
    const found = items.find((it: any) => it.category === cat);
    return found ? String(found.obsrValue) : null;
  };

  const ptyRaw = get('PTY') ?? '0';
  const rainType = PTY_MAP[ptyRaw] ?? 'none';
  const precipitation = parseFloat(get('RN1') ?? '0') || 0;
  const temperature = parseFloat(get('T1H') ?? '0') || 0;
  const windSpeed = parseFloat(get('WSD') ?? '0') || 0;
  const humidity = parseFloat(get('REH') ?? '0') || 0;

  let badReason: string | null = null;
  if (rainType !== 'none') badReason = `${RAIN_TYPE_LABEL[rainType]} 감지`;
  else if (windSpeed >= 7) badReason = `강풍 ${windSpeed.toFixed(1)}m/s`;
  else if (temperature >= 33) badReason = `폭염 ${temperature.toFixed(0)}°C`;
  else if (temperature <= -12) badReason = `한파 ${temperature.toFixed(0)}°C`;

  const snapshot: WeatherSnapshot = {
    rainType,
    rainTypeCode: parseInt(ptyRaw, 10),
    precipitation, temperature, windSpeed, humidity,
    isBadWeather: badReason !== null,
    badReason,
    baseDate, baseTime,
    fetchedAt: Date.now(),
  };

  cache.set(cacheKey, { data: snapshot, ts: Date.now() });
  return snapshot;
}

export function clearWeatherCache(): void {
  cache.clear();
}
