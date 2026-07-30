import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system/legacy';
import { Buffer } from 'buffer';
import { Bell, Database, Download, Info, Lightbulb, RotateCcw, ShieldCheck, Trash2 } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { Alert, Platform, Pressable, ScrollView, Share, StyleSheet, Text, View } from 'react-native';

import { theme } from '../constants/theme';
import { useAppData } from '../context/AppContext';
import type { PetPlanBackup } from '../lib/database';
import { ensureNotificationPermission } from '../services/notifications';

const MAX_BACKUP_FILE_BYTES = 5 * 1024 * 1024;

export function ProfileScreen({ onSuggestion }: { onSuggestion: () => void }) {
  const { courses, tasks, plans, appSettings, updateAppSettings, testTaskReminder, exportBackup, restoreBackup, clearAllData } = useAppData();

  async function handleExport() {
    try {
      const backup = await exportBackup();
      const text = JSON.stringify(backup, null, 2);
      if (Platform.OS === 'web') {
        await Share.share({ message: text });
        return;
      }

      const path = `${FileSystem.documentDirectory}petplan-v4-backup-${backup.exportedAt.slice(0, 10)}.json`;
      await FileSystem.writeAsStringAsync(path, text, { encoding: FileSystem.EncodingType.UTF8 });
      await Share.share({
        title: 'PetPlan 备份',
        message: `PetPlan 备份已生成：${path}`,
        url: path,
      });
    } catch (error) {
      Alert.alert('导出失败', error instanceof Error ? error.message : '请稍后再试。');
    }
  }

  async function handleNotificationPermission() {
    try {
      const granted = await ensureNotificationPermission();
      Alert.alert(granted ? '通知已开启' : '通知未开启', granted ? '课程和任务提醒可以正常安排。' : '请在系统设置中允许 PetPlan 通知。');
    } catch (error) {
      Alert.alert('权限检查失败', error instanceof Error ? error.message : '请稍后再试。');
    }
  }

  async function setDefaultReminderMode(defaultReminderMode: 'NORMAL' | 'ALARM') {
    try {
      await updateAppSettings({ defaultReminderMode });
      Alert.alert('默认提醒已更新', defaultReminderMode === 'ALARM' ? '新任务默认使用闹钟提醒。' : '新任务默认使用普通提醒。');
    } catch (error) {
      Alert.alert('设置失败', error instanceof Error ? error.message : '请稍后再试。');
    }
  }

  async function handleTestReminder() {
    try {
      const notificationId = await testTaskReminder();
      Alert.alert(
        notificationId ? '测试提醒已发送' : '测试提醒未发送',
        notificationId ? `当前模式：${appSettings.defaultReminderMode === 'ALARM' ? '闹钟提醒' : '普通提醒'}` : '请确认系统通知权限已开启。'
      );
    } catch (error) {
      Alert.alert('测试失败', error instanceof Error ? error.message : '请稍后再试。');
    }
  }

  async function readPickedText(asset: DocumentPicker.DocumentPickerAsset) {
    if (Platform.OS === 'web' && asset.file) {
      return asset.file.text();
    }
    return FileSystem.readAsStringAsync(asset.uri, { encoding: FileSystem.EncodingType.UTF8 });
  }

  async function handleRestore() {
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: 'application/json',
        copyToCacheDirectory: true,
        multiple: false,
      });
      if (result.canceled || !result.assets.length) {
        return;
      }
      const asset = result.assets[0];
      if (asset.size != null && asset.size > MAX_BACKUP_FILE_BYTES) {
        throw new Error('备份文件过大，请选择 5 MB 以内的 PetPlan 备份。');
      }
      const text = await readPickedText(asset);
      if (Buffer.byteLength(text, 'utf8') > MAX_BACKUP_FILE_BYTES) {
        throw new Error('备份文件过大，请选择 5 MB 以内的 PetPlan 备份。');
      }
      await restoreBackup(JSON.parse(text) as PetPlanBackup);
      Alert.alert('恢复完成', '本地数据已从备份恢复，提醒会按当前任务和课程重新安排。');
    } catch (error) {
      Alert.alert('恢复失败', error instanceof Error ? error.message : '请选择 PetPlan JSON 备份文件。');
    }
  }

  function handleClear() {
    Alert.alert('清空本地数据', '这会清空课程、任务、计划、反馈和伙伴状态，并保留一份初始数据。', [
      { text: '取消', style: 'cancel' },
      {
        text: '清空',
        style: 'destructive',
        onPress: async () => {
          try {
            await clearAllData();
            Alert.alert('已清空', 'PetPlan 已恢复到初始本地状态。');
          } catch (error) {
            Alert.alert('清空失败', error instanceof Error ? error.message : '请稍后再试。');
          }
        },
      },
    ]);
  }

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Text style={styles.kicker}>我的</Text>
      <Text style={styles.title}>设置</Text>

      <Pressable style={styles.suggestionCard} onPress={onSuggestion}>
        <View style={styles.suggestionIcon}>
          <Lightbulb size={24} color={theme.colors.primaryDark} />
        </View>
        <View style={styles.itemTextWrap}>
          <Text style={styles.itemTitle}>建议反馈</Text>
          <Text style={styles.itemSubtitle}>本地保存，可附诊断摘要导出给开发者。</Text>
        </View>
      </Pressable>

      <View style={styles.statsCard}>
        <Text style={styles.sectionTitle}>本机数据</Text>
        <View style={styles.statsRow}>
          <Stat label="课程" value={courses.length} />
          <Stat label="任务" value={tasks.length} />
          <Stat label="计划" value={plans.length} />
        </View>
      </View>

      <View style={styles.list}>
        <View style={styles.item}>
          <View style={styles.itemIcon}>
            <Bell size={20} color={theme.colors.primaryDark} />
          </View>
          <View style={styles.itemTextWrap}>
            <Text style={styles.itemTitle}>默认提醒模式</Text>
            <Text style={styles.itemSubtitle}>
              {appSettings.defaultReminderMode === 'ALARM' ? '当前默认：闹钟提醒' : '当前默认：普通提醒'}
            </Text>
            <View style={styles.modeRow}>
              <Pressable
                style={[styles.modeButton, appSettings.defaultReminderMode === 'NORMAL' && styles.modeButtonActive]}
                onPress={() => setDefaultReminderMode('NORMAL')}
              >
                <Text style={[styles.modeButtonText, appSettings.defaultReminderMode === 'NORMAL' && styles.modeButtonTextActive]}>
                  普通提醒
                </Text>
              </Pressable>
              <Pressable
                style={[styles.modeButton, appSettings.defaultReminderMode === 'ALARM' && styles.modeButtonActive]}
                onPress={() => setDefaultReminderMode('ALARM')}
              >
                <Text style={[styles.modeButtonText, appSettings.defaultReminderMode === 'ALARM' && styles.modeButtonTextActive]}>
                  闹钟提醒
                </Text>
              </Pressable>
            </View>
          </View>
        </View>
        <SettingItem
          icon={<Bell size={20} color={theme.colors.primaryDark} />}
          title="测试提醒"
          subtitle="立即发送一条本机通知，用来检查权限、声音、震动和锁屏显示。"
          onPress={handleTestReminder}
        />
        <SettingItem
          icon={<Bell size={20} color={theme.colors.primaryDark} />}
          title="通知权限"
          subtitle="课程和任务提醒会在创建、编辑、完成、延期后重新同步。"
          onPress={handleNotificationPermission}
        />
        <SettingItem
          icon={<Download size={20} color={theme.colors.primaryDark} />}
          title="导出备份"
          subtitle="导出课程、任务、计划、反馈和设置，便于换机前保存。"
          onPress={handleExport}
        />
        <SettingItem
          icon={<RotateCcw size={20} color={theme.colors.primaryDark} />}
          title="恢复备份"
          subtitle="选择 PetPlan JSON 备份文件恢复本地数据。"
          onPress={handleRestore}
        />
        <SettingItem
          icon={<Database size={20} color={theme.colors.primaryDark} />}
          title="数据管理"
          subtitle="所有核心数据保存在本机，不包含账号、云同步和社区功能。"
        />
        <SettingItem
          icon={<ShieldCheck size={20} color={theme.colors.primaryDark} />}
          title="隐私说明"
          subtitle="建议反馈和备份由你主动导出，应用不会自动上传个人数据。"
        />
        <SettingItem
          icon={<Info size={20} color={theme.colors.primaryDark} />}
          title="关于 PetPlan"
          subtitle="陪伴式学习管理工具 V4 正式定稿版。"
        />
        <SettingItem
          danger
          icon={<Trash2 size={20} color={theme.colors.danger} />}
          title="清空本地数据"
          subtitle="用于重新开始，执行前会取消已安排提醒。"
          onPress={handleClear}
        />
      </View>
    </ScrollView>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <View style={styles.statItem}>
      <Text style={styles.statValue}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

function SettingItem({
  icon,
  title,
  subtitle,
  danger,
  onPress,
}: {
  icon: ReactNode;
  title: string;
  subtitle: string;
  danger?: boolean;
  onPress?: () => void;
}) {
  const content = (
    <>
      <View style={[styles.itemIcon, danger && styles.itemIconDanger]}>{icon}</View>
      <View style={styles.itemTextWrap}>
        <Text style={[styles.itemTitle, danger && styles.dangerText]}>{title}</Text>
        <Text style={styles.itemSubtitle}>{subtitle}</Text>
      </View>
    </>
  );

  if (onPress) {
    return (
      <Pressable style={styles.item} onPress={onPress}>
        {content}
      </Pressable>
    );
  }

  return <View style={styles.item}>{content}</View>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: theme.colors.background },
  content: { padding: theme.spacing.lg, paddingTop: 18, gap: theme.spacing.md },
  kicker: { color: theme.colors.primaryDark, fontWeight: '800', fontSize: 13 },
  title: { color: theme.colors.text, fontSize: 30, fontWeight: '900' },
  suggestionCard: {
    minHeight: 92,
    borderRadius: theme.radius.lg,
    backgroundColor: theme.colors.yellow,
    borderWidth: 1,
    borderColor: theme.colors.border,
    padding: theme.spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.md,
  },
  suggestionIcon: {
    width: 52,
    height: 52,
    borderRadius: 26,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FFFFFF',
  },
  statsCard: {
    borderRadius: theme.radius.lg,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.border,
    padding: theme.spacing.md,
    gap: theme.spacing.md,
  },
  sectionTitle: { color: theme.colors.text, fontWeight: '900', fontSize: 16 },
  statsRow: { flexDirection: 'row', gap: theme.spacing.sm },
  statItem: {
    flex: 1,
    minHeight: 66,
    borderRadius: theme.radius.md,
    backgroundColor: theme.colors.surfaceBlue,
    alignItems: 'center',
    justifyContent: 'center',
  },
  statValue: { color: theme.colors.primaryDark, fontWeight: '900', fontSize: 22 },
  statLabel: { color: theme.colors.muted, marginTop: 2, fontSize: 12 },
  list: { gap: theme.spacing.sm },
  item: {
    minHeight: 76,
    borderRadius: theme.radius.md,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.border,
    padding: theme.spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.md,
  },
  itemIcon: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.colors.surfaceBlue,
  },
  itemIconDanger: { backgroundColor: '#FFF0F2' },
  itemTextWrap: { flex: 1 },
  itemTitle: { color: theme.colors.text, fontWeight: '900', fontSize: 16 },
  dangerText: { color: theme.colors.danger },
  itemSubtitle: { color: theme.colors.muted, marginTop: 4, lineHeight: 19 },
  modeRow: { flexDirection: 'row', gap: theme.spacing.sm, marginTop: theme.spacing.sm },
  modeButton: {
    minHeight: 36,
    borderRadius: theme.radius.sm,
    borderWidth: 1,
    borderColor: theme.colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: theme.spacing.md,
    backgroundColor: theme.colors.surface,
  },
  modeButtonActive: {
    borderColor: theme.colors.primary,
    backgroundColor: theme.colors.surfaceBlue,
  },
  modeButtonText: { color: theme.colors.muted, fontWeight: '800' },
  modeButtonTextActive: { color: theme.colors.primaryDark },
});
