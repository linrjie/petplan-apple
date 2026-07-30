import { useMemo, useRef, useState } from 'react';
import { Animated, Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { theme } from '../constants/theme';
import { useAppData } from '../context/AppContext';
import {
  companionAchievementTitle,
  companionDisplayFromExperience,
  companionMessage,
  companionSuggestion,
  companionTapResponses,
} from '../services/companionRules';
import { formatDateKey, getWeekDay } from '../utils/date';

const companionImage = require('../../assets/companion/reference/blue-star-bunny.webp');

export function CompanionScreen() {
  const { companion, achievements, courses, tasks, stats } = useAppData();
  const [tapMessage, setTapMessage] = useState<string | null>(null);
  const lastTapTime = useRef(0);
  const bounce = useRef(new Animated.Value(1)).current;
  const todayKey = formatDateKey(new Date());
  const todayWeekDay = getWeekDay(new Date());
  const todayTasks = tasks.filter((task) => (task.plannedDate ?? task.date) === todayKey);
  const todayCourses = courses.filter((course) => course.weekDay === todayWeekDay);
  const display = companionDisplayFromExperience(companion.experience);
  const message = tapMessage ?? companionMessage(stats, todayTasks, todayCourses);
  const suggestion = companionSuggestion(stats, todayTasks, todayCourses);
  const completedToday = todayTasks.filter((task) => task.status === 'completed' || task.completed).length;
  const progressPercent = display.isMaxLevel ? 100 : Math.round((display.progress / display.progressMax) * 100);
  const achievementRows = useMemo(
    () =>
      achievements.map((achievement) => ({
        ...achievement,
        title: companionAchievementTitle(achievement.id, achievement.condition),
      })),
    [achievements]
  );

  function handleCompanionPress() {
    const now = Date.now();
    if (now - lastTapTime.current < 1000) {
      return;
    }
    lastTapTime.current = now;
    const nextMessage = companionTapResponses[Math.floor(Math.random() * companionTapResponses.length)];
    setTapMessage(nextMessage);
    Animated.sequence([
      Animated.spring(bounce, { toValue: 0.94, useNativeDriver: true }),
      Animated.spring(bounce, { toValue: 1, friction: 3, tension: 90, useNativeDriver: true }),
    ]).start();
  }

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Text style={styles.kicker}>伙伴</Text>
      <Text style={styles.title}>{companion.name}</Text>

      <View style={styles.hero}>
        <Pressable accessibilityRole="button" accessibilityLabel="点击星绒" onPress={handleCompanionPress}>
          <Animated.View style={{ transform: [{ scale: bounce }] }}>
            <Image source={companionImage} style={styles.image} />
          </Animated.View>
        </Pressable>
        <Text style={styles.message}>{message}</Text>
      </View>

      <View style={styles.statsRow}>
        <StatCard label="等级" value={display.label} />
        <StatCard label="成长值" value={display.progressLabel} />
        <StatCard label="连续学习" value={`${stats.streakDays || companion.streakDays}天`} />
      </View>

      <View style={styles.card}>
        <View style={styles.cardHeader}>
          <Text style={styles.cardTitle}>等级进度</Text>
          <Text style={styles.maxLabel}>{display.isMaxLevel ? 'MAX' : `${progressPercent}%`}</Text>
        </View>
        <View style={styles.progressTrack}>
          <View style={[styles.progressFill, { width: `${progressPercent}%` }]} />
        </View>
        <Text style={styles.cardText}>
          已累计 {display.experience} XP{display.isMaxLevel ? '，星绒已经满级啦。' : '，完成任务可以继续成长。'}
        </Text>
      </View>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>今日建议</Text>
        <Text style={styles.cardText}>{suggestion}</Text>
      </View>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>今天的陪伴状态</Text>
        <Text style={styles.cardText}>
          今天有 {todayCourses.length} 节课、{todayTasks.length} 个任务，已完成 {completedToday} 个。本周完成率 {stats.completionRate}%。
        </Text>
      </View>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>学习统计</Text>
        <Text style={styles.cardText}>
          本周学习约 {stats.weeklyStudyHours} 小时，其中课程 {stats.courseHours} 小时、完成任务 {stats.taskHours} 小时。
        </Text>
        {stats.subjectHours.map((item) => (
          <View key={item.subject} style={styles.subjectRow}>
            <Text style={styles.subjectName}>{item.subject}</Text>
            <Text style={styles.subjectHours}>{item.hours}h</Text>
          </View>
        ))}
      </View>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>成就</Text>
        {achievementRows.map((achievement) => (
          <View key={achievement.id} style={styles.achievement}>
            <View style={[styles.badge, achievement.unlocked && styles.badgeUnlocked]} />
            <View style={styles.achievementCopy}>
              <Text style={styles.achievementText}>{achievement.title}</Text>
              <Text style={styles.achievementMeta}>{achievement.unlocked ? '已解锁' : '继续积累就会亮起来'}</Text>
            </View>
          </View>
        ))}
      </View>
    </ScrollView>
  );
}

function StatCard({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.statCard}>
      <Text style={styles.statValue}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: theme.colors.background,
  },
  content: {
    padding: theme.spacing.lg,
    paddingTop: 18,
    gap: theme.spacing.md,
  },
  kicker: {
    color: theme.colors.primaryDark,
    fontWeight: '800',
    fontSize: 13,
  },
  title: {
    color: theme.colors.text,
    fontSize: 30,
    fontWeight: '900',
  },
  hero: {
    borderRadius: theme.radius.lg,
    backgroundColor: theme.colors.surfaceBlue,
    borderWidth: 1,
    borderColor: theme.colors.border,
    alignItems: 'center',
    padding: theme.spacing.lg,
  },
  image: {
    width: 220,
    height: 220,
    borderRadius: 110,
  },
  message: {
    marginTop: theme.spacing.md,
    color: theme.colors.text,
    textAlign: 'center',
    lineHeight: 22,
    fontWeight: '700',
  },
  statsRow: {
    flexDirection: 'row',
    gap: theme.spacing.sm,
  },
  statCard: {
    flex: 1,
    minHeight: 82,
    borderRadius: theme.radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.border,
    paddingHorizontal: theme.spacing.sm,
  },
  statValue: {
    color: theme.colors.primaryDark,
    fontWeight: '900',
    fontSize: 18,
    textAlign: 'center',
  },
  statLabel: {
    marginTop: 6,
    color: theme.colors.muted,
    fontSize: 12,
  },
  card: {
    borderRadius: theme.radius.lg,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.border,
    padding: theme.spacing.lg,
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: theme.spacing.md,
  },
  cardTitle: {
    color: theme.colors.text,
    fontWeight: '900',
    fontSize: 17,
  },
  cardText: {
    marginTop: 8,
    color: theme.colors.muted,
    lineHeight: 21,
  },
  maxLabel: {
    color: theme.colors.primaryDark,
    fontWeight: '900',
  },
  progressTrack: {
    height: 10,
    borderRadius: 5,
    overflow: 'hidden',
    backgroundColor: theme.colors.surfaceBlue,
    marginTop: theme.spacing.md,
  },
  progressFill: {
    height: '100%',
    borderRadius: 5,
    backgroundColor: theme.colors.primary,
  },
  subjectRow: {
    minHeight: 36,
    marginTop: theme.spacing.sm,
    borderRadius: theme.radius.sm,
    backgroundColor: theme.colors.surfaceBlue,
    paddingHorizontal: theme.spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  subjectName: {
    flex: 1,
    color: theme.colors.text,
    fontWeight: '800',
  },
  subjectHours: {
    color: theme.colors.primaryDark,
    fontWeight: '900',
  },
  achievement: {
    minHeight: 46,
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.sm,
  },
  badge: {
    width: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: theme.colors.border,
  },
  badgeUnlocked: {
    backgroundColor: theme.colors.primary,
  },
  achievementCopy: {
    flex: 1,
  },
  achievementText: {
    color: theme.colors.text,
    fontWeight: '800',
  },
  achievementMeta: {
    color: theme.colors.muted,
    marginTop: 2,
    fontSize: 12,
  },
});
