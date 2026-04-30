// components/ai-briefing.tsx
// 계획서의 "AI 타이프라이터" UX 요구사항 구현.
// 일정에서 트리거된 우천/Plan B 상황을 자연어로 한 글자씩 타이핑.
// 메시지 내용이 바뀌면 처음부터 다시 타이핑.
import React, { useEffect, useState, useRef } from 'react';
import { StyleSheet, Text, View, ActivityIndicator, Animated, Easing } from 'react-native';

interface Props {
  message: string | null;       // null이면 컴포넌트 자체 숨김
  variant?: 'info' | 'alert';   // alert일 때 적색 강조
  charDelayMs?: number;          // 글자당 지연 (기본 32ms)
}

export function AIBriefing({ message, variant = 'info', charDelayMs = 32 }: Props) {
  const [displayed, setDisplayed] = useState<string>('');
  const [done, setDone] = useState<boolean>(false);
  const fade = useRef(new Animated.Value(0)).current;
  const cursor = useRef(new Animated.Value(1)).current;
  const messageKey = message ?? '';

  // 메시지가 바뀌면 처음부터 다시 타이핑
  useEffect(() => {
    if (!message) {
      setDisplayed('');
      setDone(false);
      return;
    }

    setDisplayed('');
    setDone(false);

    // 박스 페이드인
    Animated.timing(fade, { toValue: 1, duration: 240, useNativeDriver: true }).start();

    let i = 0;
    const id = setInterval(() => {
      i++;
      setDisplayed(message.slice(0, i));
      if (i >= message.length) {
        clearInterval(id);
        setDone(true);
      }
    }, charDelayMs);

    return () => clearInterval(id);
  }, [messageKey, charDelayMs, fade]);

  // 커서 깜빡이기 (타이핑 중에만)
  useEffect(() => {
    if (done) return;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(cursor, { toValue: 0, duration: 400, easing: Easing.linear, useNativeDriver: true }),
        Animated.timing(cursor, { toValue: 1, duration: 400, easing: Easing.linear, useNativeDriver: true }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [done, cursor]);

  if (!message) return null;

  const isAlert = variant === 'alert';

  return (
    <Animated.View style={[styles.box, isAlert && styles.boxAlert, { opacity: fade }]}>
      <View style={styles.row}>
        <View style={[styles.avatar, isAlert && styles.avatarAlert]}>
          <Text style={styles.avatarText}>{isAlert ? '!' : 'AI'}</Text>
        </View>
        <View style={styles.textWrap}>
          <Text style={[styles.label, isAlert && styles.labelAlert]}>
            {isAlert ? '경보 브리핑' : 'AI 비서'}
          </Text>
          <View style={styles.messageRow}>
            <Text style={[styles.message, isAlert && styles.messageAlert]}>
              {displayed}
            </Text>
            {!done && (
              <Animated.View style={[styles.cursor, isAlert && styles.cursorAlert, { opacity: cursor }]} />
            )}
            {!done && displayed.length === 0 && (
              <ActivityIndicator size="small" color={isAlert ? '#FF4757' : '#00FFCC'} style={{ marginLeft: 6 }} />
            )}
          </View>
        </View>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  box: {
    backgroundColor: '#0F2A1F',
    borderRadius: 14,
    padding: 14,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: '#00B894',
  },
  boxAlert: {
    backgroundColor: '#2A0F0F',
    borderColor: '#FF4757',
  },
  row: { flexDirection: 'row', gap: 12, alignItems: 'flex-start' },
  avatar: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#00B894',
    justifyContent: 'center',
    alignItems: 'center',
  },
  avatarAlert: { backgroundColor: '#FF4757' },
  avatarText: { color: '#FFF', fontWeight: '900', fontSize: 12 },
  textWrap: { flex: 1 },
  label: { color: '#00FFCC', fontSize: 11, fontWeight: 'bold', marginBottom: 4, letterSpacing: 1 },
  labelAlert: { color: '#FF8888' },
  messageRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap' },
  message: { color: '#FFF', fontSize: 14, lineHeight: 20, fontWeight: '500' },
  messageAlert: { color: '#FFF' },
  cursor: {
    width: 8,
    height: 16,
    backgroundColor: '#00FFCC',
    marginLeft: 2,
  },
  cursorAlert: { backgroundColor: '#FF8888' },
});
