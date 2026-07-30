import type { Course, CourseImportWarning, SchoolScheduleProfile } from '../types/models';
import { courseSections, sectionTime } from '../constants/course';
import { courseColors } from '../constants/theme';
import { normalizeReminderMinutes } from './taskRules';

function numberInRange(value: unknown, min: number, max: number, fallback: number) {
  const number = Number(value);
  if (!Number.isInteger(number) || number < min || number > max) {
    return fallback;
  }

  return number;
}

function normalizeSchedulePeriod(value: unknown, fallback: 'morning' | 'afternoon' | 'evening') {
  return value === 'morning' || value === 'afternoon' || value === 'evening' ? value : fallback;
}

export function normalizeCourseTime(value: unknown) {
  const text = String(value ?? '').trim();
  const match = text.match(/^(\d{1,2}):(\d{2})$/);
  if (!match) {
    return null;
  }

  const hour = Number(match[1]);
  const minute = Number(match[2]);
  if (hour < 0 || hour > 23 || minute < 0 || minute > 59) {
    return null;
  }

  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

function courseTimeToMinutes(time: string) {
  const [hour, minute] = time.split(':').map(Number);
  return hour * 60 + minute;
}

export function normalizeCourseTimeRange(startTime: unknown, endTime: unknown) {
  const start = normalizeCourseTime(startTime);
  const end = normalizeCourseTime(endTime);
  if (!start || !end || courseTimeToMinutes(end) <= courseTimeToMinutes(start)) {
    return null;
  }

  return { startTime: start, endTime: end };
}

function normalizeWeekPattern(value: unknown, startWeek: number, endWeek: number) {
  const text = String(value ?? '').trim();
  if (!text) {
    return `${startWeek}-${endWeek}`;
  }

  const numbers = text.match(/\d+/g)?.map(Number) ?? [];
  if (numbers[0] === startWeek && (numbers[1] ?? numbers[0]) === endWeek) {
    return text;
  }

  return `${startWeek}-${endWeek}`;
}

function normalizeCourseSource(value: Course['source']) {
  return !value || value === 'manual' || value === 'MANUAL' ? 'manual' : 'IMPORT';
}

export function courseImportIdentity(course: Pick<Course, 'name' | 'weekDay' | 'startSection' | 'endSection' | 'startWeek' | 'endWeek'>) {
  return [
    course.name.trim(),
    course.weekDay,
    course.startSection,
    course.endSection,
    course.startWeek,
    course.endWeek,
  ].join('|');
}

export function courseHasTimeConflict(course: Course, courses: Course[]) {
  return courses.some(
    (item) =>
      item.id !== course.id &&
      item.weekDay === course.weekDay &&
      item.startSection <= course.endSection &&
      item.endSection >= course.startSection &&
      item.startWeek <= course.endWeek &&
      item.endWeek >= course.startWeek
  );
}

export function courseImportWarningsFor(course: Course, hasConflict = course.isConflict): CourseImportWarning[] {
  const warnings: CourseImportWarning[] = [];
  if (!course.teacher?.trim()) {
    warnings.push({ type: 'MISSING_TEACHER', message: '老师可补充' });
  }
  if (!course.location?.trim()) {
    warnings.push({ type: 'MISSING_LOCATION', message: '地点可补充' });
  }
  if (hasConflict) {
    warnings.push({ type: 'TIME_CONFLICT', message: '时间冲突' });
  }
  return warnings;
}

export function normalizeCourse(course: Course): Course {
  const source = normalizeCourseSource(course.source);
  const weekDay = numberInRange(course.weekDay, 1, 7, 1);
  const startSection = numberInRange(course.startSection, 1, 12, 1);
  const endSection = numberInRange(course.endSection, startSection, 12, startSection);
  const startWeek = Math.max(1, Number.isInteger(Number(course.startWeek)) ? Number(course.startWeek) : 1);
  const fallbackEndWeek = Math.max(startWeek, 16);
  const endWeek = Math.max(startWeek, Number.isInteger(Number(course.endWeek)) ? Number(course.endWeek) : fallbackEndWeek);
  const fallbackTimeRange = {
    startTime: sectionTime(startSection, courseSections).startTime,
    endTime: sectionTime(endSection, courseSections).endTime,
  };
  const timeRange = normalizeCourseTimeRange(course.startTime, course.endTime) ?? fallbackTimeRange;

  return {
    ...course,
    weekDay,
    startSection,
    endSection,
    startTime: timeRange.startTime,
    endTime: timeRange.endTime,
    startWeek,
    endWeek,
    color: course.color || courseColors[0],
    source,
    importStatus: course.importStatus ?? (source === 'IMPORT' ? 'IMPORTED' : null),
    importBatchId: course.importBatchId ?? null,
    isEdited: course.isEdited ?? source !== 'IMPORT',
    isConflict: course.isConflict ?? false,
    importWarnings: source === 'IMPORT' ? courseImportWarningsFor({ ...course, weekDay, startSection, endSection, startWeek, endWeek } as Course) : [],
    sourceTemplate: course.sourceTemplate ?? 'manual',
    rawText: course.rawText ?? null,
    groupId: course.groupId ?? null,
    isCandidate: course.isCandidate ?? false,
    campus: course.campus ?? null,
    weekPattern: normalizeWeekPattern(course.weekPattern, startWeek, endWeek),
    reminderMinutesBefore: normalizeReminderMinutes(course.reminderMinutesBefore),
  };
}

export function normalizeScheduleProfile(profile: SchoolScheduleProfile): SchoolScheduleProfile {
  const source =
    typeof profile === 'object' && profile !== null ? (profile as Partial<SchoolScheduleProfile>) : {};
  const sections = Array.isArray(source.sections) ? source.sections : [];
  const sectionByNumber = new Map(sections.map((section) => [Number(section.section), section]));
  return {
    id: source.id || 'default',
    name: source.name || '常用 12 节作息',
    updatedAt: source.updatedAt || new Date().toISOString(),
    sections: courseSections.map((fallbackSection) => {
      const section = sectionByNumber.get(fallbackSection.section);
      const timeRange = normalizeCourseTimeRange(section?.startTime, section?.endTime) ?? fallbackSection;
      return {
        ...fallbackSection,
        ...section,
        section: fallbackSection.section,
        startTime: timeRange.startTime,
        endTime: timeRange.endTime,
        period: normalizeSchedulePeriod(section?.period, fallbackSection.period),
      };
    }),
  };
}
