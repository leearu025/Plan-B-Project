// services/api.ts
// KTO / KMA 호출을 일원화. EXPO_PUBLIC_PROXY_URL 설정 시 프록시 서버 경유, 없으면 직접 호출.

const PROXY = process.env.EXPO_PUBLIC_PROXY_URL ?? '';
const KTO_KEY = process.env.EXPO_PUBLIC_KTO_KEY ?? '';
const KMA_KEY = process.env.EXPO_PUBLIC_KMA_KEY ?? '';

export const usingProxy = PROXY.length > 0;

const KTO_DIRECT = 'https://apis.data.go.kr/B551011/KorService2';
const KMA_DIRECT = 'https://apis.data.go.kr/1360000/VilageFcstInfoService_2.0';

function qs(params: Record<string, string>): string {
  const u = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && v !== '') u.append(k, v);
  }
  return u.toString();
}

/**
 * KTO TourAPI 4.0 URL 생성.
 * 직접 모드: 키 + 공통 파라미터 자동 부착.
 * 프록시 모드: 서버가 키와 공통 파라미터를 붙여줌.
 */
export function ktoUrl(endpoint: string, params: Record<string, string>): string {
  if (usingProxy) {
    return `${PROXY}/api/kto/${endpoint}?${qs(params)}`;
  }
  if (!KTO_KEY) {
    throw new Error('KTO 키가 없습니다. .env에 EXPO_PUBLIC_KTO_KEY를 설정하거나 EXPO_PUBLIC_PROXY_URL로 프록시를 사용하세요.');
  }
  const merged = {
    serviceKey: KTO_KEY,
    MobileOS: 'ETC',
    MobileApp: 'PlanB',
    _type: 'json',
    ...params,
  };
  return `${KTO_DIRECT}/${endpoint}?${qs(merged)}`;
}

/**
 * KMA 단기예보 조회서비스 URL 생성.
 */
export function kmaUrl(endpoint: string, params: Record<string, string>): string {
  if (usingProxy) {
    return `${PROXY}/api/kma/${endpoint}?${qs(params)}`;
  }
  if (!KMA_KEY) {
    throw new Error('KMA 키가 없습니다. .env에 EXPO_PUBLIC_KMA_KEY를 설정하거나 EXPO_PUBLIC_PROXY_URL로 프록시를 사용하세요.');
  }
  const merged = {
    serviceKey: KMA_KEY,
    dataType: 'JSON',
    ...params,
  };
  return `${KMA_DIRECT}/${endpoint}?${qs(merged)}`;
}
