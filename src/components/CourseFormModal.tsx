import type { ReactNode } from 'react';
import { useEffect, useState } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';

import { courseSections, sectionTime, weekDays } from '../constants/course';
import { courseColors, courseColorNames, theme } from '../constants/theme';
import type { Course, SchoolScheduleSection } from '../types/models';

interface CourseFormModalProps {
  visible: boolean;
  title: string;
  initialCourse: Course | null;
  sections?: SchoolScheduleSection[];
  onClose: () => void;
  onSave: (course: Course) => void;
}

export function CourseFormModal({
  visible,
  title,
  initialCourse,
  sections = courseSections,
  onClose,
  onSave,
}: CourseFormModalProps) {
  const [draft, setDraft] = useState<Course | null>(initialCourse);

  useEffect(() => {
    setDraft(initialCourse);
  }, [initialCourse, visible]);

  if (!draft) {
    return null;
  }

  function update(next: Partial<Course>) {
    setDraft((current) => (current ? { ...current, ...next } : current));
  }

  function updateSection(key: 'startSection' | 'endSection', value: number) {
    setDraft((current) => {
      if (!current) {
        return current;
      }

      const startSection = key === 'startSection' ? value : current.startSection;
      const endSection = Math.max(key === 'endSection' ? value : current.endSection, startSection);
      return {
        ...current,
        startSection,
        endSection,
        startTime: sectionTime(startSection, sections).startTime,
        endTime: sectionTime(endSection, sections).endTime,
      };
    });
  }

  function saveDraft() {
    if (!draft) {
      return;
    }

    const startWeek = Math.max(1, Number(draft.startWeek) || 1);
    const endWeek = Math.max(startWeek, Number(draft.endWeek) || startWeek);
    onSave({
      ...draft,
      name: draft.name.trim(),
      startWeek,
      endWeek,
      weekPattern: `${startWeek}-${endWeek}`,
    });
  }

  const canSave = draft.name.trim().length > 0;

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <View style={styles.screen}>
        <View style={styles.header}>
          <Pressable style={styles.headerButton} onPress={onClose}>
            <Text style={styles.headerButtonText}>取消</Text>
          </Pressable>
          <Text style={styles.headerTitle}>{title}</Text>
          <Pressable
            style={[styles.headerButton, !canSave && styles.disabledButton]}
            disabled={!canSave}
            onPress={saveDraft}
          >
            <Text style={styles.headerButtonText}>保存</Text>
          </Pressable>
        </View>

        <ScrollView contentContainerStyle={styles.content}>
          <Field label="课程名称">
            <TextInput
              value={draft.name}
              onChangeText={(name) => update({ name })}
              placeholder="例如 高等数学"
              placeholderTextColor={theme.colors.muted}
              style={styles.input}
            />
          </Field>

          <View style={styles.twoColumns}>
            <Field label="老师">
              <TextInput
                value={draft.teacher ?? ''}
                onChangeText={(teacher) => update({ teacher })}
                placeholder="可选"
                placeholderTextColor={theme.colors.muted}
                style={styles.input}
              />
            </Field>
            <Field label="教室">
              <TextInput
                value={draft.location ?? ''}
                onChangeText={(location) => update({ location })}
                placeholder="例如 A205"
                placeholderTextColor={theme.colors.muted}
                style={styles.input}
              />
            </Field>
          </View>

          <Field label="星期">
            <View style={styles.segmentRow}>
              {weekDays.map((day) => (
                <Pressable
                  key={day.value}
                  style={[styles.segment, draft.weekDay === day.value && styles.segmentActive]}
                  onPress={() => update({ weekDay: day.value })}
                >
                  <Text style={[styles.segmentText, draft.weekDay === day.value && styles.segmentTextActive]}>
                    {day.label}
                  </Text>
                </Pressable>
              ))}
            </View>
          </Field>

          <View style={styles.twoColumns}>
            <Field label="开始节">
              <SelectRow
                values={sections.map((item) => item.section)}
                selected={draft.startSection}
                onSelect={(value) => updateSection('startSection', value)}
              />
            </Field>
            <Field label="结束节">
              <SelectRow
                values={sections.map((item) => item.section)}
                selected={draft.endSection}
                onSelect={(value) => updateSection('endSection', value)}
              />
            </Field>
          </View>

          <Text style={styles.timeHint}>
            {draft.startTime} - {draft.endTime}
          </Text>

          <View style={styles.twoColumns}>
            <Field label="开始周">
              <TextInput
                value={String(draft.startWeek)}
                keyboardType="number-pad"
                onChangeText={(text) => update({ startWeek: Number(text) || 1 })}
                style={styles.input}
              />
            </Field>
            <Field label="结束周">
              <TextInput
                value={String(draft.endWeek)}
                keyboardType="number-pad"
                onChangeText={(text) => update({ endWeek: Number(text) || draft.startWeek })}
                style={styles.input}
              />
            </Field>
          </View>

          <Field label="颜色">
            <View style={styles.colorRow}>
              {courseColors.map((color) => (
                <Pressable
                  key={color}
                  accessibilityLabel={courseColorNames[color]}
                  style={[
                    styles.colorSwatch,
                    { backgroundColor: color },
                    draft.color === color && styles.colorActive,
                  ]}
                  onPress={() => update({ color })}
                />
              ))}
            </View>
          </Field>

          <View style={styles.switchRow}>
            <View>
              <Text style={styles.label}>课程提醒</Text>
              <Text style={styles.helper}>默认上课前 {draft.reminderMinutesBefore} 分钟</Text>
            </View>
            <Switch
              value={draft.reminderEnabled}
              onValueChange={(reminderEnabled) => update({ reminderEnabled })}
              trackColor={{ true: theme.colors.primary, false: theme.colors.border }}
              thumbColor="#FFFFFF"
            />
          </View>

          {draft.reminderEnabled ? (
            <Field label="提前提醒分钟">
              <TextInput
                value={String(draft.reminderMinutesBefore)}
                keyboardType="number-pad"
                onChangeText={(text) => update({ reminderMinutesBefore: Math.max(1, Number(text) || 10) })}
                style={styles.input}
              />
            </Field>
          ) : null}
        </ScrollView>
      </View>
    </Modal>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      {children}
    </View>
  );
}

function SelectRow({
  values,
  selected,
  onSelect,
}: {
  values: number[];
  selected: number;
  onSelect: (value: number) => void;
}) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.numberRow}>
      {values.map((value) => (
        <Pressable
          key={value}
          style={[styles.numberPill, selected === value && styles.numberPillActive]}
          onPress={() => onSelect(value)}
        >
          <Text style={[styles.numberText, selected === value && styles.numberTextActive]}>{value}</Text>
        </Pressable>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: theme.colors.background,
  },
  header: {
    minHeight: 58,
    paddingHorizontal: theme.spacing.md,
    paddingTop: theme.spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: theme.colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border,
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: theme.colors.text,
  },
  headerButton: {
    minWidth: 58,
    minHeight: 38,
    alignItems: 'center',
    justifyContent: 'center',
  },
  disabledButton: {
    opacity: 0.45,
  },
  headerButtonText: {
    color: theme.colors.primaryDark,
    fontWeight: '700',
    fontSize: 15,
  },
  content: {
    padding: theme.spacing.lg,
    gap: theme.spacing.md,
  },
  field: {
    flex: 1,
    gap: theme.spacing.xs,
  },
  label: {
    color: theme.colors.text,
    fontWeight: '700',
    fontSize: 14,
  },
  helper: {
    color: theme.colors.muted,
    marginTop: 4,
    fontSize: 12,
  },
  input: {
    minHeight: 46,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.radius.md,
    backgroundColor: theme.colors.surface,
    paddingHorizontal: theme.spacing.md,
    color: theme.colors.text,
    fontSize: 15,
  },
  twoColumns: {
    flexDirection: 'row',
    gap: theme.spacing.md,
  },
  segmentRow: {
    flexDirection: 'row',
    gap: theme.spacing.xs,
  },
  segment: {
    flex: 1,
    minHeight: 40,
    borderRadius: theme.radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  segmentActive: {
    backgroundColor: theme.colors.primary,
    borderColor: theme.colors.primary,
  },
  segmentText: {
    color: theme.colors.muted,
    fontWeight: '700',
  },
  segmentTextActive: {
    color: '#FFFFFF',
  },
  numberRow: {
    gap: theme.spacing.xs,
  },
  numberPill: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  numberPillActive: {
    backgroundColor: theme.colors.primary,
    borderColor: theme.colors.primary,
  },
  numberText: {
    color: theme.colors.muted,
    fontWeight: '700',
  },
  numberTextActive: {
    color: '#FFFFFF',
  },
  timeHint: {
    color: theme.colors.muted,
    fontSize: 13,
    marginTop: -theme.spacing.xs,
  },
  colorRow: {
    flexDirection: 'row',
    gap: theme.spacing.md,
  },
  colorSwatch: {
    width: 42,
    height: 42,
    borderRadius: 21,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  colorActive: {
    borderWidth: 3,
    borderColor: theme.colors.primaryDark,
  },
  switchRow: {
    borderRadius: theme.radius.lg,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.border,
    padding: theme.spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
});
