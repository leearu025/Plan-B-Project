import React, { useEffect, useMemo, useRef } from 'react';
import { StyleSheet, Text, View, SafeAreaView, ScrollView, TouchableOpacity, Platform } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import MapView, { Marker, Polyline, PROVIDER_GOOGLE, type Region } from 'react-native-maps';
import { useSchedule, type ScheduleItem } from '@/contexts/schedule-context';
import { useUserLocation } from '@/hooks/use-user-location';
import { rainLabel } from '@/services/weather';

// Cyber Concierge 다크맵 스타일 (Google Maps custom style)
const DARK_MAP_STYLE = [
  { elementType: 'geometry', stylers: [{ color: '#0a0a0a' }] },
  { elementType: 'labels.text.stroke', stylers: [{ color: '#0a0a0a' }] },
  { elementType: 'labels.text.fill', stylers: [{ color: '#888888' }] },
  { featureType: 'administrative.locality', elementType: 'labels.text.fill', stylers: [{ color: '#00ffcc' }] },
  { featureType: 'poi', elementType: 'labels.text.fill', stylers: [{ color: '#666666' }] },
  { featureType: 'poi.park', elementType: 'geometry', stylers: [{ color: '#1a2820' }] },
  { featureType: 'road', elementType: 'geometry', stylers: [{ color: '#1a1a1a' }] },
  { featureType: 'road', elementType: 'labels.text.fill', stylers: [{ color: '#555555' }] },
  { featureType: 'road.highway', elementType: 'geometry', stylers: [{ color: '#222' }] },
  { featureType: 'road.highway', elementType: 'labels.text.fill', stylers: [{ color: '#888888' }] },
  { featureType: 'transit', elementType: 'geometry', stylers: [{ color: '#1a1a1a' }] },
  { featureType: 'water', elementType: 'geometry', stylers: [{ color: '#0d1929' }] },
  { featureType: 'water', elementType: 'labels.text.fill', stylers: [{ color: '#1f4561' }] },
];

// 좌표 안전 파싱
function toCoord(mapx: string, mapy: string): { latitude: number; longitude: number } | null {
  const lon = parseFloat(mapx);
  const lat = parseFloat(mapy);
  if (isNaN(lat) || isNaN(lon)) return null;
  return { latitude: lat, longitude: lon };
}

// 일정의 모든 좌표를 감싸는 region 계산
function fitRegion(items: ScheduleItem[], userLat?: number, userLon?: number): Region | null {
  const coords: { latitude: number; longitude: number }[] = [];
  for (const it of items) {
    const a = toCoord(it.originalPlace.mapx, it.originalPlace.mapy);
    if (a) coords.push(a);
    if (it.planBPlace) {
      const b = toCoord(it.planBPlace.mapx, it.planBPlace.mapy);
      if (b) coords.push(b);
    }
  }
  if (userLat !== undefined && userLon !== undefined) coords.push({ latitude: userLat, longitude: userLon });
  if (coords.length === 0) return null;

  const lats = coords.map(c => c.latitude);
  const lons = coords.map(c => c.longitude);
  const minLat = Math.min(...lats), maxLat = Math.max(...lats);
  const minLon = Math.min(...lons), maxLon = Math.max(...lons);
  const padding = 1.4;

  return {
    latitude: (minLat + maxLat) / 2,
    longitude: (minLon + maxLon) / 2,
    latitudeDelta: Math.max(0.01, (maxLat - minLat) * padding),
    longitudeDelta: Math.max(0.01, (maxLon - minLon) * padding),
  };
}

const DEFAULT_REGION: Region = {
  latitude: 35.1796,   // 부산 중심
  longitude: 129.0756,
  latitudeDelta: 0.2,
  longitudeDelta: 0.2,
};

export default function ExploreScreen() {
  const { schedule, isItemRainy } = useSchedule();
  const { location } = useUserLocation(true);
  const mapRef = useRef<MapView>(null);

  const initialRegion = useMemo(() =>
    fitRegion(schedule, location?.latitude, location?.longitude) ?? DEFAULT_REGION,
    [schedule.length, location?.latitude, location?.longitude]
  );

  useEffect(() => {
    if (!mapRef.current) return;
    const r = fitRegion(schedule, location?.latitude, location?.longitude);
    if (r) mapRef.current.animateToRegion(r, 600);
  }, [schedule.length, location?.latitude, location?.longitude]);

  // 웹 환경에서는 react-native-maps가 안 떠서 안내문 표시
  if (Platform.OS === 'web') {
    return (
      <SafeAreaView style={styles.container}>
        <StatusBar style="light" />
        <View style={styles.webFallback}>
          <Text style={styles.webFallbackTitle}>📱 지도는 모바일에서</Text>
          <Text style={styles.webFallbackText}>
            iOS 또는 Android Expo Go 앱에서{'\n'}이 화면을 확인해주세요.
          </Text>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar style="light" />

      <View style={styles.mapWrap}>
        <MapView
          ref={mapRef}
          style={styles.map}
          provider={Platform.OS === 'android' ? PROVIDER_GOOGLE : undefined}
          customMapStyle={DARK_MAP_STYLE}
          initialRegion={initialRegion}
          showsUserLocation={true}
          showsMyLocationButton={false}
          toolbarEnabled={false}
        >
          {schedule.map((item, idx) => {
            const showPlanB = isItemRainy(item) && item.planBPlace != null;
            const aCoord = toCoord(item.originalPlace.mapx, item.originalPlace.mapy);
            const bCoord = item.planBPlace ? toCoord(item.planBPlace.mapx, item.planBPlace.mapy) : null;

            return (
              <React.Fragment key={item.id}>
                {/* 원래 장소 핀 */}
                {aCoord && (
                  <Marker
                    coordinate={aCoord}
                    title={`${item.time} ${item.originalPlace.name}`}
                    description={item.originalPlace.label}
                  >
                    <View style={[styles.pin, showPlanB && styles.pinDimmed]}>
                      <Text style={styles.pinText}>{idx + 1}</Text>
                    </View>
                  </Marker>
                )}

                {/* Plan B 핀 */}
                {bCoord && (
                  <Marker
                    coordinate={bCoord}
                    title={`[Plan B] ${item.planBPlace!.name}`}
                    description={item.planBPlace!.label}
                  >
                    <View style={[styles.pinPlanB, showPlanB && styles.pinPlanBActive]}>
                      <Text style={styles.pinPlanBText}>B</Text>
                    </View>
                  </Marker>
                )}

                {/* 두 장소 사이 점선 */}
                {aCoord && bCoord && (
                  <Polyline
                    coordinates={[aCoord, bCoord]}
                    strokeColor={showPlanB ? '#FF4757' : '#444'}
                    strokeWidth={2}
                    lineDashPattern={[6, 6]}
                  />
                )}
              </React.Fragment>
            );
          })}
        </MapView>

        {/* 상단 헤더 오버레이 */}
        <View style={styles.headerOverlay} pointerEvents="box-none">
          <View style={styles.headerInner}>
            <Text style={styles.headerTitle}>MAP VIEW</Text>
            <Text style={styles.headerSub}>일정 {schedule.length}개</Text>
          </View>
        </View>

        {/* 하단 일정 요약 시트 */}
        {schedule.length > 0 && (
          <View style={styles.bottomSheet}>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.bottomScroll}>
              {schedule.map((item, idx) => {
                const isChanged = isItemRainy(item) && item.planBPlace != null;
                const display = isChanged ? item.planBPlace! : item.originalPlace;
                return (
                  <TouchableOpacity
                    key={item.id}
                    style={[styles.bottomCard, isChanged && styles.bottomCardRain]}
                    onPress={() => {
                      const c = toCoord(display.mapx, display.mapy);
                      if (c && mapRef.current) {
                        mapRef.current.animateToRegion({
                          latitude: c.latitude, longitude: c.longitude,
                          latitudeDelta: 0.02, longitudeDelta: 0.02,
                        }, 500);
                      }
                    }}
                  >
                    <Text style={[styles.bottomCardIdx, isChanged && styles.bottomCardIdxRain]}>
                      {idx + 1}. {item.time}
                    </Text>
                    <Text style={styles.bottomCardName} numberOfLines={1}>{display.name}</Text>
                    {item.weather && (
                      <Text style={[styles.bottomCardWeather, item.weather.isBadWeather && styles.bottomCardWeatherBad]}>
                        {rainLabel(item.weather.rainType)} · {item.weather.temperature.toFixed(0)}°C
                      </Text>
                    )}
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          </View>
        )}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#000' },
  mapWrap: { flex: 1, position: 'relative' },
  map: { ...StyleSheet.absoluteFillObject },

  headerOverlay: { position: 'absolute', top: 0, left: 0, right: 0 },
  headerInner: { backgroundColor: 'rgba(10, 10, 10, 0.85)', paddingHorizontal: 20, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: '#1a1a1a' },
  headerTitle: { color: '#FFF', fontSize: 16, fontWeight: '900', letterSpacing: 2 },
  headerSub: { color: '#00FFCC', fontSize: 11, marginTop: 2 },

  pin: { width: 36, height: 36, borderRadius: 18, backgroundColor: '#4DA8DA', justifyContent: 'center', alignItems: 'center', borderWidth: 2, borderColor: '#FFF' },
  pinDimmed: { backgroundColor: '#444', opacity: 0.6 },
  pinText: { color: '#FFF', fontWeight: '900', fontSize: 14 },
  pinPlanB: { width: 32, height: 32, borderRadius: 16, backgroundColor: '#666', justifyContent: 'center', alignItems: 'center', borderWidth: 2, borderColor: '#FFF' },
  pinPlanBActive: { backgroundColor: '#FF4757' },
  pinPlanBText: { color: '#FFF', fontWeight: '900', fontSize: 13 },

  bottomSheet: { position: 'absolute', bottom: 0, left: 0, right: 0, backgroundColor: 'rgba(10, 10, 10, 0.92)', borderTopWidth: 1, borderTopColor: '#1a1a1a', paddingTop: 12, paddingBottom: 20 },
  bottomScroll: { paddingHorizontal: 12, gap: 10 },
  bottomCard: { width: 180, backgroundColor: '#1A1A1A', padding: 12, borderRadius: 12, borderWidth: 1, borderColor: '#333' },
  bottomCardRain: { borderColor: '#FF4757', backgroundColor: '#2A1111' },
  bottomCardIdx: { color: '#4DA8DA', fontSize: 12, fontWeight: '900', marginBottom: 4 },
  bottomCardIdxRain: { color: '#FF4757' },
  bottomCardName: { color: '#FFF', fontSize: 14, fontWeight: 'bold' },
  bottomCardWeather: { color: '#00FFCC', fontSize: 11, marginTop: 6 },
  bottomCardWeatherBad: { color: '#FF8888' },

  webFallback: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 40 },
  webFallbackTitle: { color: '#FFF', fontSize: 22, fontWeight: '900', marginBottom: 16 },
  webFallbackText: { color: '#888', fontSize: 14, textAlign: 'center', lineHeight: 22 },
});
