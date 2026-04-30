import { AIBriefing } from '@/components/ai-briefing';
import { useSchedule, type Place, type WeatherMode } from '@/contexts/schedule-context';
import { useUserLocation } from '@/hooks/use-user-location';
import { ktoUrl } from '@/services/api';
import { clearWeatherCache, getCurrentWeather, rainLabel, type WeatherSnapshot } from '@/services/weather';
import { StatusBar } from 'expo-status-bar';
import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  LayoutAnimation,
  Modal,
  Platform, SafeAreaView,
  ScrollView,
  StyleSheet, Text,
  TextInput, TouchableOpacity,
  UIManager,
  View
} from 'react-native';

if (Platform.OS === 'android' && UIManager.setLayoutAnimationEnabledExperimental) {
  UIManager.setLayoutAnimationEnabledExperimental(true);
}

const SEARCH_DEBOUNCE_MS = 350;
const MIN_SEARCH_LEN = 2;

export default function IndexScreen() {
  const { schedule, weatherMode, loaded, addItem, removeItem, updateAllWeather, setWeatherMode, isItemRainy } = useSchedule();
  const { location, loading: locLoading, refresh: refreshLocation, permissionDenied } = useUserLocation(true);

  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<Place[]>([]);
  const [selectedPlace, setSelectedPlace] = useState<Place | null>(null);
  const [timeText, setTimeText] = useState('');

  const [isSearching, setIsSearching] = useState(false);
  const [isAdding, setIsAdding] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [pickerVisible, setPickerVisible] = useState(false);
  const [pickerMode, setPickerMode] = useState<'hour' | 'minute'>('hour');
  const [selectedHour, setSelectedHour] = useState('');

  const labelFromContentTypeId = (id: string): string => {
    if (id === '12') return '관광지(야외)';
    if (id === '14') return '문화시설(실내)';
    if (id === '15') return '축제/행사';
    if (id === '28') return '레포츠(야외)';
    if (id === '32') return '숙박';
    if (id === '38') return '쇼핑몰';
    if (id === '39') return '음식점';
    return '기타';
  };

  // 디바운스된 키워드 검색 - 마지막 입력 후 350ms 동안 추가 입력이 없을 때만 호출
  useEffect(() => {
    if (selectedPlace) return; // 이미 선택된 상태면 검색 안 함
    if (searchQuery.length < MIN_SEARCH_LEN) {
      setSearchResults([]);
      setIsSearching(false);
      return;
    }
    if (searchQuery === '내 주변') return; // 주변 검색 직후

    setIsSearching(true);
    const timer = setTimeout(async () => {
      try {
        const url = ktoUrl('searchKeyword2', {
          numOfRows: '10', pageNo: '1', keyword: searchQuery,
        });
        const response = await fetch(url);
        const json = await response.json();
        const items = json.response?.body?.items?.item;
        if (items && items.length > 0) {
          setSearchResults(items.map((item: any) => ({
            id: item.contentid,
            name: item.title,
            category: item.contenttypeid,
            label: labelFromContentTypeId(item.contenttypeid),
            mapx: item.mapx,
            mapy: item.mapy,
          })));
        } else {
          setSearchResults([]);
        }
      } catch (e) {
        console.log('search err:', e);
      } finally {
        setIsSearching(false);
      }
    }, SEARCH_DEBOUNCE_MS);

    return () => clearTimeout(timer);
  }, [searchQuery, selectedPlace]);

  const onChangeSearch = (text: string) => {
    setSearchQuery(text);
    if (selectedPlace) setSelectedPlace(null);
  };

  // 내 주변 검색 (GPS 기반, 디바운스 우회)
  const searchNearby = async () => {
    if (!location) {
      Alert.alert('위치 필요', permissionDenied ? '설정에서 위치 권한을 허용해주세요.' : '아직 위치를 가져오는 중입니다.');
      return;
    }
    setSelectedPlace(null);
    setSearchQuery('내 주변');
    setIsSearching(true);
    try {
      const url = ktoUrl('locationBasedList2', {
        numOfRows: '15', pageNo: '1', arrange: 'S',
        mapX: String(location.longitude),
        mapY: String(location.latitude),
        radius: '3000',
      });
      const response = await fetch(url);
      const json = await response.json();
      const items = json.response?.body?.items?.item;
      if (items && items.length > 0) {
        setSearchResults(items.map((item: any) => ({
          id: item.contentid,
          name: item.title,
          category: item.contenttypeid,
          label: `${labelFromContentTypeId(item.contenttypeid)} · ${formatDist(item.dist)}`,
          mapx: item.mapx,
          mapy: item.mapy,
        })));
      }
    } catch (e) {
      console.log('nearby err:', e);
    } finally {
      setIsSearching(false);
    }
  };

  const formatDist = (raw: any): string => {
    const n = parseFloat(raw);
    if (isNaN(n)) return '';
    return n >= 1000 ? `${(n / 1000).toFixed(1)}km` : `${Math.round(n)}m`;
  };

  const fetchRealPlanB = async (mapx: string, mapy: string, targetCategoryId: string, planBLabel: string): Promise<Place | null> => {
    try {
      const url = ktoUrl('locationBasedList2', {
        numOfRows: '1', pageNo: '1', arrange: 'S',
        mapX: mapx, mapY: mapy, radius: '10000',
        contentTypeId: targetCategoryId,
      });
      const response = await fetch(url);
      const json = await response.json();
      const item = json.response?.body?.items?.item?.[0];
      if (item) {
        return {
          id: item.contentid + '_planB',
          name: `☔ [대체] ${item.title}`,
          category: item.contenttypeid,
          label: `${planBLabel} (거리: ${formatDist(item.dist)})`,
          mapx: item.mapx,
          mapy: item.mapy,
        };
      }
    } catch (e) { console.log('PlanB API 오류:', e); }
    return null;
  };

  const fetchWeatherForPlace = async (mapx: string, mapy: string): Promise<{ snap: WeatherSnapshot | null; err: string | null }> => {
    const lat = parseFloat(mapy);
    const lon = parseFloat(mapx);
    if (isNaN(lat) || isNaN(lon)) return { snap: null, err: '좌표 없음' };
    try {
      const snap = await getCurrentWeather(lat, lon);
      return { snap, err: null };
    } catch (e: any) {
      return { snap: null, err: e?.message ?? 'unknown' };
    }
  };

  const addSchedule = async () => {
    if (!selectedPlace || !timeText) {
      Alert.alert('알림', '장소와 시간을 모두 선택해주세요.');
      return;
    }
    setIsAdding(true);

    let planB: Place | null = null;
    if (selectedPlace.mapx) {
      if (['12', '15', '28'].includes(selectedPlace.category)) {
        planB = await fetchRealPlanB(selectedPlace.mapx, selectedPlace.mapy, '14', '실내 관람');
      } else if (selectedPlace.category === '39') {
        planB = await fetchRealPlanB(selectedPlace.mapx, selectedPlace.mapy, '38', '쇼핑/푸드코트');
      }
    }

    const { snap, err } = await fetchWeatherForPlace(selectedPlace.mapx, selectedPlace.mapy);

    LayoutAnimation.configureNext(LayoutAnimation.Presets.spring);
    addItem({
      id: Date.now().toString(),
      time: timeText,
      originalPlace: selectedPlace,
      planBPlace: planB,
      weather: snap,
      weatherError: err,
    });

    setSearchQuery(''); setSelectedPlace(null); setSearchResults([]); setTimeText('');
    setIsAdding(false);
  };

  const refreshAllWeather = async () => {
    if (schedule.length === 0) return;
    setIsRefreshing(true);
    clearWeatherCache();
    const updates = await Promise.all(schedule.map(async item => {
      const { snap, err } = await fetchWeatherForPlace(item.originalPlace.mapx, item.originalPlace.mapy);
      return { weather: snap, weatherError: err };
    }));
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    updateAllWeather(updates);
    setIsRefreshing(false);
  };

  const setMode = (m: WeatherMode) => {
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    setWeatherMode(m);
  };

  // AI 브리핑 메시지 결정 (모드 + 일정 + 날씨에 따라)
  const briefing = useMemo(() => {
    if (!loaded) return null;
    if (schedule.length === 0) return null;

    if (weatherMode === 'sunny') {
      return { msg: `맑음 모드입니다. 모든 일정 ${schedule.length}건 원안대로 진행됩니다.`, variant: 'info' as const };
    }
    if (weatherMode === 'rain') {
      const switched = schedule.filter(it => it.planBPlace).length;
      return { msg: `폭우 모드 시연 중입니다. ${switched}건의 일정이 Plan B로 전환되었습니다.`, variant: 'alert' as const };
    }
    // auto
    const bad = schedule.filter(isItemRainy);
    if (bad.length === 0) {
      return { msg: `현재 모든 일정 위치의 기상 상황은 양호합니다. 원안대로 진행하세요.`, variant: 'info' as const };
    }
    const reasons = Array.from(new Set(bad.map(it => it.weather?.badReason).filter(Boolean)));
    const reasonText = reasons.length > 0 ? reasons.join(', ') : '악천후';
    const swappable = bad.filter(it => it.planBPlace).length;
    if (swappable === bad.length) {
      return { msg: `${reasonText}이(가) 감지되었습니다. ${bad.length}건의 일정을 쾌적한 실내 대안으로 자동 전환했습니다.`, variant: 'alert' as const };
    }
    return { msg: `${reasonText}이(가) 감지되었습니다. ${swappable}/${bad.length}건은 Plan B로 전환되었고 나머지는 대안을 찾지 못했습니다.`, variant: 'alert' as const };
  }, [schedule, weatherMode, loaded, isItemRainy]);

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar style="light" />

      <View style={styles.weatherPanel}>
        <View style={styles.headerRow}>
          <View>
            <Text style={styles.headerText}>ROUTE PLANNER</Text>
            <Text style={styles.locText}>
              {locLoading ? '📍 위치 확인 중...'
                : location ? `📍 ${location.latitude.toFixed(3)}, ${location.longitude.toFixed(3)}`
                : permissionDenied ? '📍 위치 권한 거부됨'
                : '📍 위치 미확인'}
            </Text>
          </View>
          <View style={styles.headerBtns}>
            <TouchableOpacity style={styles.iconBtn} onPress={refreshLocation}>
              <Text style={styles.iconBtnText}>📍</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.iconBtn}
              onPress={refreshAllWeather}
              disabled={isRefreshing || schedule.length === 0}
            >
              {isRefreshing ? <ActivityIndicator color="#FFF" size="small" /> : <Text style={styles.iconBtnText}>↻</Text>}
            </TouchableOpacity>
          </View>
        </View>

        <View style={styles.weatherTab}>
          <TouchableOpacity onPress={() => setMode('auto')} style={[styles.tabBtn, weatherMode === 'auto' && styles.activeTabAuto]}>
            <Text style={styles.tabText}>🌐 실시간</Text>
          </TouchableOpacity>
          <TouchableOpacity onPress={() => setMode('sunny')} style={[styles.tabBtn, weatherMode === 'sunny' && styles.activeTab]}>
            <Text style={styles.tabText}>☀️ 맑음</Text>
          </TouchableOpacity>
          <TouchableOpacity onPress={() => setMode('rain')} style={[styles.tabBtn, weatherMode === 'rain' && styles.activeTabRain]}>
            <Text style={styles.tabText}>🌧️ 폭우</Text>
          </TouchableOpacity>
        </View>
      </View>

      <ScrollView style={styles.scroll} keyboardShouldPersistTaps="always">
        {/* AI 타이프라이터 브리핑 */}
        {briefing && <AIBriefing message={briefing.msg} variant={briefing.variant} />}

        <View style={styles.inputSection}>
          <View style={styles.searchRow}>
            <View style={{ flex: 1, position: 'relative' }}>
              <TextInput
                style={styles.mainInput}
                placeholder="목적지 검색 (예: 해운대)"
                placeholderTextColor="#666"
                value={searchQuery}
                onChangeText={onChangeSearch}
              />
              {isSearching && (
                <ActivityIndicator style={styles.searchSpinner} color="#00B894" size="small" />
              )}
            </View>
            <TouchableOpacity style={styles.nearbyBtn} onPress={searchNearby} disabled={!location}>
              <Text style={styles.nearbyBtnText}>주변</Text>
            </TouchableOpacity>
          </View>

          {searchResults.length > 0 && !selectedPlace && (
            <View style={styles.searchDropdown}>
              {searchResults.map(p => (
                <TouchableOpacity key={p.id} style={styles.searchItem} onPress={() => { setSelectedPlace(p); setSearchQuery(p.name); setSearchResults([]); }}>
                  <Text style={styles.whiteText} numberOfLines={1}>{p.name}</Text>
                  <Text style={styles.subText}>{p.label}</Text>
                </TouchableOpacity>
              ))}
            </View>
          )}

          <View style={styles.actionRow}>
            <TouchableOpacity style={styles.pickerBtn} onPress={() => { setPickerMode('hour'); setPickerVisible(true); }}>
              <Text style={timeText ? styles.pickerBtnTextActive : styles.pickerBtnText}>
                {timeText || '⏰ 시간 선택'}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity style={styles.addBtn} onPress={addSchedule} disabled={isAdding}>
              {isAdding ? <ActivityIndicator color="#000" /> : <Text style={styles.addBtnText}>추가</Text>}
            </TouchableOpacity>
          </View>
        </View>

        <View style={styles.timeline}>
          {!loaded && (
            <View style={styles.loadingWrap}>
              <ActivityIndicator color="#00B894" />
              <Text style={styles.loadingText}>일정 불러오는 중...</Text>
            </View>
          )}
          {loaded && schedule.length === 0 && <Text style={styles.emptyText}>아직 일정이 없습니다.</Text>}

          {loaded && schedule.map((item, idx) => {
            const isChanged = isItemRainy(item) && item.planBPlace != null;
            const displayPlace = isChanged ? item.planBPlace! : item.originalPlace;

            return (
              <View key={item.id} style={styles.cardWrapper}>
                <View style={styles.timeLineCol}>
                  <View style={[styles.dot, isChanged && styles.dotRain]} />
                  {idx !== schedule.length - 1 && <View style={styles.verticalLine} />}
                </View>
                <View style={[styles.card, isChanged && styles.cardRain]}>
                  <View style={styles.cardHeader}>
                    <Text style={[styles.cardTime, isChanged && styles.cardTimeRain]}>{item.time}</Text>
                    <TouchableOpacity onPress={() => removeItem(item.id)} hitSlop={10}>
                      <Text style={styles.deleteBtn}>×</Text>
                    </TouchableOpacity>
                  </View>
                  <Text style={[styles.cardTitle, isChanged && styles.cardTitleRain]}>{displayPlace.name}</Text>
                  <Text style={styles.cardTag}>{displayPlace.label}</Text>

                  {weatherMode === 'auto' && (
                    <View style={styles.weatherChipRow}>
                      {item.weather ? (
                        <View style={[styles.weatherChip, item.weather.isBadWeather && styles.weatherChipBad]}>
                          <Text style={styles.weatherChipText}>
                            {rainLabel(item.weather.rainType)} · {item.weather.temperature.toFixed(0)}°C · {item.weather.windSpeed.toFixed(1)}m/s
                          </Text>
                        </View>
                      ) : item.weatherError ? (
                        <View style={[styles.weatherChip, styles.weatherChipError]}>
                          <Text style={styles.weatherChipErrorText} numberOfLines={1}>날씨 조회 실패</Text>
                        </View>
                      ) : null}
                      {isChanged && item.weather?.badReason && (
                        <Text style={styles.reasonText}>{item.weather.badReason} → Plan B 활성</Text>
                      )}
                    </View>
                  )}
                </View>
              </View>
            );
          })}
        </View>
        <View style={{ height: 100 }} />
      </ScrollView>

      <Modal visible={pickerVisible} transparent animationType="fade">
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <Text style={styles.modalTitle}>{pickerMode === 'hour' ? '시간(Hour)' : '분(Minute)'}</Text>
            <ScrollView style={styles.gridScroll} bounces={false}>
              <View style={styles.grid}>
                {pickerMode === 'hour'
                  ? Array.from({ length: 24 }).map((_, i) => {
                    const h = i.toString().padStart(2, '0');
                    return (
                      <TouchableOpacity key={h} style={styles.gridItem} onPress={() => { setSelectedHour(h); setPickerMode('minute'); }}>
                        <Text style={styles.gridItemText}>{h}</Text>
                      </TouchableOpacity>
                    );
                  })
                  : Array.from({ length: 12 }).map((_, i) => {
                    const m = (i * 5).toString().padStart(2, '0');
                    return (
                      <TouchableOpacity key={m} style={styles.gridItem} onPress={() => {
                        setTimeText(`${selectedHour}:${m}`);
                        setPickerVisible(false);
                      }}>
                        <Text style={styles.gridItemText}>{m}</Text>
                      </TouchableOpacity>
                    );
                  })
                }
              </View>
            </ScrollView>
            <TouchableOpacity style={styles.cancelBtn} onPress={() => setPickerVisible(false)}>
              <Text style={styles.cancelBtnText}>닫기</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#000' },
  weatherPanel: { padding: 20, paddingTop: 40, backgroundColor: '#0A0A0A' },
  headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 15 },
  headerText: { color: '#FFF', fontSize: 22, fontWeight: '900', letterSpacing: 2 },
  locText: { color: '#888', fontSize: 11, marginTop: 4 },
  headerBtns: { flexDirection: 'row', gap: 8 },
  iconBtn: { width: 36, height: 36, borderRadius: 18, backgroundColor: '#1A1A1A', justifyContent: 'center', alignItems: 'center', borderWidth: 1, borderColor: '#333' },
  iconBtnText: { color: '#00FFCC', fontSize: 16, fontWeight: 'bold' },
  weatherTab: { flexDirection: 'row', backgroundColor: '#1A1A1A', borderRadius: 12, padding: 5 },
  tabBtn: { flex: 1, paddingVertical: 12, alignItems: 'center', borderRadius: 8 },
  activeTab: { backgroundColor: '#4DA8DA' },
  activeTabRain: { backgroundColor: '#FF4757' },
  activeTabAuto: { backgroundColor: '#00B894' },
  tabText: { color: '#FFF', fontWeight: 'bold', fontSize: 13 },

  scroll: { flex: 1, paddingHorizontal: 20, paddingTop: 20 },
  inputSection: { marginBottom: 30, zIndex: 10 },
  searchRow: { flexDirection: 'row', gap: 10, marginBottom: 10 },
  mainInput: { backgroundColor: '#1A1A1A', color: '#FFF', padding: 18, borderRadius: 12, fontSize: 16, borderWidth: 1, borderColor: '#333' },
  searchSpinner: { position: 'absolute', right: 14, top: 18 },
  nearbyBtn: { width: 70, backgroundColor: '#1A1A1A', justifyContent: 'center', alignItems: 'center', borderRadius: 12, borderWidth: 1, borderColor: '#00B894' },
  nearbyBtnText: { color: '#00FFCC', fontWeight: 'bold', fontSize: 13 },
  searchDropdown: { backgroundColor: '#1A1A1A', borderRadius: 12, marginBottom: 10, borderWidth: 1, borderColor: '#333', overflow: 'hidden' },
  searchItem: { padding: 15, borderBottomWidth: 1, borderBottomColor: '#333' },
  whiteText: { color: '#FFF', fontWeight: 'bold', fontSize: 15 },
  subText: { color: '#4DA8DA', fontSize: 12, marginTop: 4 },
  actionRow: { flexDirection: 'row', gap: 10 },
  pickerBtn: { flex: 1, backgroundColor: '#1A1A1A', justifyContent: 'center', alignItems: 'center', borderRadius: 12, height: 55, borderWidth: 1, borderColor: '#333' },
  pickerBtnText: { color: '#888', fontWeight: 'bold', fontSize: 16 },
  pickerBtnTextActive: { color: '#FFF', fontWeight: 'bold', fontSize: 18 },
  addBtn: { width: 80, backgroundColor: '#FFF', justifyContent: 'center', alignItems: 'center', borderRadius: 12 },
  addBtnText: { color: '#000', fontWeight: 'bold', fontSize: 16 },
  emptyText: { color: '#666', textAlign: 'center', marginTop: 40 },
  loadingWrap: { alignItems: 'center', marginTop: 40, gap: 8 },
  loadingText: { color: '#666', fontSize: 12 },

  timeline: { paddingLeft: 5 },
  cardWrapper: { flexDirection: 'row', marginBottom: 15 },
  timeLineCol: { width: 30, alignItems: 'center' },
  dot: { width: 14, height: 14, borderRadius: 7, backgroundColor: '#4DA8DA', marginTop: 20 },
  dotRain: { backgroundColor: '#FF4757' },
  verticalLine: { width: 2, flex: 1, backgroundColor: '#333', marginVertical: 5 },
  card: { flex: 1, backgroundColor: '#1A1A1A', padding: 20, borderRadius: 16, marginLeft: 10, borderWidth: 1, borderColor: '#333' },
  cardRain: { backgroundColor: '#2A1111', borderColor: '#FF4757' },
  cardHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 5 },
  cardTime: { color: '#4DA8DA', fontSize: 14, fontWeight: '900' },
  cardTimeRain: { color: '#FF4757' },
  deleteBtn: { color: '#666', fontSize: 24, fontWeight: 'bold', paddingHorizontal: 8 },
  cardTitle: { color: '#FFF', fontSize: 18, fontWeight: 'bold' },
  cardTitleRain: { color: '#FFF' },
  cardTag: { color: '#888', fontSize: 12, marginTop: 8 },

  weatherChipRow: { marginTop: 12, gap: 6 },
  weatherChip: { alignSelf: 'flex-start', backgroundColor: '#0F2A1F', paddingHorizontal: 10, paddingVertical: 5, borderRadius: 8, borderWidth: 1, borderColor: '#00B894' },
  weatherChipBad: { backgroundColor: '#2A0F0F', borderColor: '#FF4757' },
  weatherChipError: { backgroundColor: '#222', borderColor: '#555' },
  weatherChipText: { color: '#00FFCC', fontSize: 11, fontWeight: 'bold' },
  weatherChipErrorText: { color: '#999', fontSize: 11 },
  reasonText: { color: '#FF8888', fontSize: 11, fontStyle: 'italic' },

  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.8)', justifyContent: 'center', alignItems: 'center' },
  modalContent: { width: '85%', backgroundColor: '#1A1A1A', borderRadius: 20, padding: 20, borderWidth: 1, borderColor: '#333', maxHeight: '80%' },
  modalTitle: { color: '#FFF', fontSize: 18, fontWeight: 'bold', textAlign: 'center', marginBottom: 15 },
  gridScroll: { flexGrow: 0 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 10, paddingBottom: 10 },
  gridItem: { width: '22%', aspectRatio: 1, backgroundColor: '#333', justifyContent: 'center', alignItems: 'center', borderRadius: 10 },
  gridItemText: { color: '#FFF', fontSize: 18, fontWeight: 'bold' },
  cancelBtn: { marginTop: 15, backgroundColor: '#333', padding: 15, borderRadius: 12, alignItems: 'center' },
  cancelBtnText: { color: '#FFF', fontWeight: 'bold', fontSize: 16 },
});
