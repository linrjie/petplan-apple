import { NavigationContainer } from '@react-navigation/native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { BookOpen, CalendarDays, Heart, Home, UserRound } from 'lucide-react-native';
import { useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';

import { AppErrorBoundary } from './src/components/AppErrorBoundary';
import { SuggestionModal } from './src/components/SuggestionModal';
import { theme } from './src/constants/theme';
import { AppProvider, useAppData } from './src/context/AppContext';
import { CompanionScreen } from './src/screens/CompanionScreen';
import { CourseCalendarScreen } from './src/screens/CourseCalendarScreen';
import { PlanScreen } from './src/screens/PlanScreen';
import { ProfileScreen } from './src/screens/ProfileScreen';
import { TodayScreen } from './src/screens/TodayScreen';
import type { SuggestionSource } from './src/types/models';

type TabParamList = {
  Today: undefined;
  Plans: undefined;
  Courses: undefined;
  Companion: undefined;
  Profile: undefined;
};

const Tab = createBottomTabNavigator<TabParamList>();

function AppContent() {
  const { loading } = useAppData();
  const [suggestion, setSuggestion] = useState<{ visible: boolean; source?: SuggestionSource }>({
    visible: false,
  });

  if (loading) {
    return (
      <SafeAreaView style={styles.loading}>
        <ActivityIndicator color={theme.colors.primaryDark} size="large" />
        <Text style={styles.loadingText}>星绒正在整理今天的安排...</Text>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.app}>
      <NavigationContainer>
        <Tab.Navigator
          screenOptions={({ route }) => ({
            headerShown: false,
            tabBarActiveTintColor: theme.colors.primaryDark,
            tabBarInactiveTintColor: theme.colors.muted,
            tabBarStyle: styles.tabBar,
            tabBarLabelStyle: styles.tabLabel,
            tabBarIcon: ({ color, size }) => {
              const iconSize = size ?? 22;
              if (route.name === 'Today') {
                return <Home size={iconSize} color={color} />;
              }
              if (route.name === 'Plans') {
                return <BookOpen size={iconSize} color={color} />;
              }
              if (route.name === 'Courses') {
                return <CalendarDays size={iconSize} color={color} />;
              }
              if (route.name === 'Companion') {
                return <Heart size={iconSize} color={color} />;
              }
              return <UserRound size={iconSize} color={color} />;
            },
          })}
        >
          <Tab.Screen name="Today" options={{ title: '今日' }}>
            {() => <TodayScreen onSuggestion={() => setSuggestion({ visible: true, source: 'today' })} />}
          </Tab.Screen>
          <Tab.Screen name="Plans" component={PlanScreen} options={{ title: '计划' }} />
          <Tab.Screen name="Courses" component={CourseCalendarScreen} options={{ title: '课程' }} />
          <Tab.Screen name="Companion" component={CompanionScreen} options={{ title: '伙伴' }} />
          <Tab.Screen name="Profile" options={{ title: '我的' }}>
            {() => <ProfileScreen onSuggestion={() => setSuggestion({ visible: true, source: 'profile' })} />}
          </Tab.Screen>
        </Tab.Navigator>
      </NavigationContainer>

      <SuggestionModal
        visible={suggestion.visible}
        source={suggestion.source}
        onClose={() => setSuggestion({ visible: false })}
      />
      <StatusBar style="dark" />
    </SafeAreaView>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <AppErrorBoundary>
        <AppProvider>
          <AppContent />
        </AppProvider>
      </AppErrorBoundary>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  app: {
    flex: 1,
    backgroundColor: theme.colors.background,
  },
  loading: {
    flex: 1,
    backgroundColor: theme.colors.background,
    alignItems: 'center',
    justifyContent: 'center',
    gap: theme.spacing.md,
  },
  loadingText: {
    color: theme.colors.muted,
    fontWeight: '700',
  },
  tabBar: {
    minHeight: 66,
    paddingTop: 8,
    paddingBottom: 10,
    borderTopWidth: 1,
    borderTopColor: theme.colors.border,
    backgroundColor: '#FFFFFF',
  },
  tabLabel: {
    fontSize: 11,
    fontWeight: '800',
  },
});
