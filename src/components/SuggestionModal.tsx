import { Lightbulb } from 'lucide-react-native';
import { useState } from 'react';
import { Alert, Modal, Pressable, Share, StyleSheet, Text, TextInput, View } from 'react-native';

import { theme } from '../constants/theme';
import { useAppData } from '../context/AppContext';
import type { SuggestionSource } from '../types/models';

interface SuggestionModalProps {
  visible: boolean;
  source?: SuggestionSource;
  onClose: () => void;
}

export function SuggestionModal({ visible, source, onClose }: SuggestionModalProps) {
  const { addFeedback, feedbackEntries } = useAppData();
  const [content, setContent] = useState('');

  async function submit() {
    if (!content.trim()) {
      return;
    }
    const entry = await addFeedback(content.trim(), source);
    setContent('');
    await Share.share({
      title: 'PetPlan 本地反馈',
      message: `PetPlan 本地反馈\n\n${entry.content}\n\n诊断摘要：\n${entry.diagnostics}`,
    });
  }

  return (
    <Modal visible={visible} animationType="fade" transparent onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.panel}>
          <View style={styles.iconWrap}>
            <Lightbulb size={28} color={theme.colors.primaryDark} />
          </View>
          <Text style={styles.title}>本地反馈</Text>
          <Text style={styles.body}>
            写下问题或建议后，会保存在本机，并附带课程数、任务数、完成率等诊断摘要用于导出。
          </Text>
          <Text style={styles.note}>
            当前入口来自{source === 'profile' ? '我的页' : '今日页'}，不会上传服务器。已保存 {feedbackEntries.length} 条。
          </Text>
          <TextInput
            value={content}
            onChangeText={setContent}
            placeholder="例如：课表导入后体育课太多，希望可以批量删除。"
            placeholderTextColor={theme.colors.muted}
            multiline
            style={styles.input}
          />
          <View style={styles.actions}>
            <Pressable style={styles.ghostButton} onPress={onClose}>
              <Text style={styles.ghostButtonText}>关闭</Text>
            </Pressable>
            <Pressable
              style={[styles.button, !content.trim() && styles.buttonDisabled]}
              disabled={!content.trim()}
              onPress={() => {
                submit().catch((error) => {
                  Alert.alert('导出失败', error instanceof Error ? error.message : '请稍后再试。');
                });
              }}
            >
              <Text style={styles.buttonText}>保存并导出</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(26, 41, 56, 0.24)',
    padding: theme.spacing.lg,
  },
  panel: {
    width: '100%',
    maxWidth: 360,
    borderRadius: theme.radius.lg,
    backgroundColor: theme.colors.surface,
    padding: theme.spacing.xl,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  iconWrap: {
    width: 58,
    height: 58,
    borderRadius: 29,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.colors.yellow,
    marginBottom: theme.spacing.md,
  },
  title: {
    fontSize: 19,
    fontWeight: '700',
    color: theme.colors.text,
    marginBottom: theme.spacing.sm,
  },
  body: {
    fontSize: 14,
    lineHeight: 21,
    textAlign: 'center',
    color: theme.colors.muted,
  },
  note: {
    marginTop: theme.spacing.md,
    fontSize: 12,
    color: theme.colors.muted,
  },
  input: {
    width: '100%',
    minHeight: 120,
    marginTop: theme.spacing.md,
    borderRadius: theme.radius.md,
    borderWidth: 1,
    borderColor: theme.colors.border,
    padding: theme.spacing.md,
    color: theme.colors.text,
    textAlignVertical: 'top',
  },
  actions: {
    width: '100%',
    marginTop: theme.spacing.lg,
    flexDirection: 'row',
    gap: theme.spacing.md,
  },
  ghostButton: {
    flex: 1,
    minHeight: 44,
    borderRadius: theme.radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.colors.surfaceBlue,
  },
  ghostButtonText: {
    color: theme.colors.primaryDark,
    fontSize: 15,
    fontWeight: '700',
  },
  button: {
    flex: 1,
    minHeight: 44,
    borderRadius: theme.radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.colors.primary,
  },
  buttonDisabled: {
    opacity: 0.45,
  },
  buttonText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
  },
});
