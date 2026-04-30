import { Tabs } from 'expo-router';

export default function TabLayout() {
  return (
    <Tabs
      screenOptions={{
        // 탭 바(하단 메뉴) 스타일 설정
        tabBarStyle: {
          backgroundColor: '#121212',
          borderTopColor: '#333',
        },
        tabBarActiveTintColor: '#4DA8DA', // 선택된 탭 아이콘 색상
        tabBarInactiveTintColor: '#A0A0A0', // 선택 안 된 탭 아이콘 색상
        
        // 헤더(상단 타이틀) 스타일 설정
        headerStyle: {
          backgroundColor: '#121212',
        },
        headerTintColor: '#ffffff',
        headerShadowVisible: false,
      }}
    >
      {/* 첫 번째 탭 (홈/메인 화면) */}
      <Tabs.Screen
        name="index"
        options={{
          title: 'Plan B', // 상단 헤더 이름
          tabBarLabel: '홈', // 하단 탭 이름
        }}
      />
      
      {/* 두 번째 탭 (explore.tsx 파일과 연결됨 - 지금은 무시하셔도 됩니다) */}
      <Tabs.Screen
        name="explore"
        options={{
          title: '지도 탐색',
          tabBarLabel: '지도',
        }}
      />
    </Tabs>
  );
}