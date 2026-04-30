// contexts/schedule-context.tsx
// 일정 상태를 탭 간 공유 + AsyncStorage 영속성.
// 앱 재시작 후에도 일정이 유지됨. 첫 마운트에서 로드, 변경 시마다 저장.
import React, { createContext, useContext, useState, useCallback, useEffect, ReactNode } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { WeatherSnapshot } from '@/services/weather';

export interface Place {
  id: string;
  name: string;
  category: string;
  label: string;
  mapx: string;
  mapy: string;
}

export interface ScheduleItem {
  id: string;
  time: string;
  originalPlace: Place;
  planBPlace: Place | null;
  weather: WeatherSnapshot | null;
  weatherError: string | null;
}

export type WeatherMode = 'sunny' | 'rain' | 'auto';

interface ScheduleContextValue {
  schedule: ScheduleItem[];
  weatherMode: WeatherMode;
  loaded: boolean;
  addItem: (item: ScheduleItem) => void;
  removeItem: (id: string) => void;
  updateAllWeather: (updates: Partial<ScheduleItem>[]) => void;
  setWeatherMode: (mode: WeatherMode) => void;
  isItemRainy: (item: ScheduleItem) => boolean;
  clearAll: () => void;
}

const Ctx = createContext<ScheduleContextValue | null>(null);

const STORAGE_KEY_SCHEDULE = '@planB:schedule:v1';
const STORAGE_KEY_MODE = '@planB:weatherMode:v1';

export function ScheduleProvider({ children }: { children: ReactNode }) {
  const [schedule, setSchedule] = useState<ScheduleItem[]>([]);
  const [weatherMode, setWeatherModeState] = useState<WeatherMode>('auto');
  const [loaded, setLoaded] = useState<boolean>(false);

  // 첫 마운트 시 디스크에서 로드
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [scheduleRaw, modeRaw] = await Promise.all([
          AsyncStorage.getItem(STORAGE_KEY_SCHEDULE),
          AsyncStorage.getItem(STORAGE_KEY_MODE),
        ]);
        if (cancelled) return;
        if (scheduleRaw) {
          try {
            const parsed = JSON.parse(scheduleRaw) as ScheduleItem[];
            if (Array.isArray(parsed)) setSchedule(parsed);
          } catch (e) {
            console.warn('schedule storage parse failed:', e);
          }
        }
        if (modeRaw === 'sunny' || modeRaw === 'rain' || modeRaw === 'auto') {
          setWeatherModeState(modeRaw);
        }
      } finally {
        if (!cancelled) setLoaded(true);
      }
    })();
    return () => { cancelled = true; };
  }, []);

  // 변경 시마다 저장 (loaded 이후에만 — 첫 빈 배열로 덮어쓰는 것 방지)
  useEffect(() => {
    if (!loaded) return;
    AsyncStorage.setItem(STORAGE_KEY_SCHEDULE, JSON.stringify(schedule)).catch(e => console.warn('save failed:', e));
  }, [schedule, loaded]);

  useEffect(() => {
    if (!loaded) return;
    AsyncStorage.setItem(STORAGE_KEY_MODE, weatherMode).catch(e => console.warn('save mode failed:', e));
  }, [weatherMode, loaded]);

  const addItem = useCallback((item: ScheduleItem) => {
    setSchedule(prev => [...prev, item].sort((a, b) => a.time.localeCompare(b.time)));
  }, []);

  const removeItem = useCallback((id: string) => {
    setSchedule(prev => prev.filter(i => i.id !== id));
  }, []);

  const updateAllWeather = useCallback((updates: Partial<ScheduleItem>[]) => {
    setSchedule(prev => prev.map((item, idx) => ({ ...item, ...(updates[idx] ?? {}) })));
  }, []);

  const setWeatherMode = useCallback((mode: WeatherMode) => {
    setWeatherModeState(mode);
  }, []);

  const isItemRainy = useCallback((item: ScheduleItem): boolean => {
    if (weatherMode === 'sunny') return false;
    if (weatherMode === 'rain') return true;
    return item.weather?.isBadWeather ?? false;
  }, [weatherMode]);

  const clearAll = useCallback(() => {
    setSchedule([]);
  }, []);

  return (
    <Ctx.Provider value={{ schedule, weatherMode, loaded, addItem, removeItem, updateAllWeather, setWeatherMode, isItemRainy, clearAll }}>
      {children}
    </Ctx.Provider>
  );
}

export function useSchedule(): ScheduleContextValue {
  const v = useContext(Ctx);
  if (!v) throw new Error('useSchedule must be used inside <ScheduleProvider>');
  return v;
}
