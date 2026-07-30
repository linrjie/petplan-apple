import type { Course, StudyStats, Task } from '../types/models';
import { addDays, formatDateKey, startOfWeek } from '../utils/date';

export { companionMessage } from './companionRules';

function parseTimeMinutes(time?: string | null) {
  if (!time) {
    return null;
  }
  const [hour, minute] = time.split(':').map(Number);
  if (Number.isNaN(hour) || Number.isNaN(minute)) {
    return null;
  }
  return hour * 60 + minute;
}

function courseHours(course: Course) {
  const start = parseTimeMinutes(course.startTime);
  const end = parseTimeMinutes(course.endTime);
  if (start === null || end === null || end <= start) {
    return Math.max(1, course.endSection - course.startSection + 1) * 0.75;
  }
  return Math.round(((end - start) / 60) * 10) / 10;
}

function weekKeys(today: Date) {
  const start = startOfWeek(today);
  return Array.from({ length: 7 }, (_, index) => formatDateKey(addDays(start, index)));
}

function calculateStreak(tasks: Task[], today: Date) {
  const completedDays = new Set(tasks.filter((task) => task.completedAt).map((task) => task.plannedDate ?? task.date));
  let cursor = new Date(today);
  let streak = 0;

  for (let index = 0; index < 365; index += 1) {
    const key = formatDateKey(cursor);
    if (!completedDays.has(key)) {
      break;
    }
    streak += 1;
    cursor = addDays(cursor, -1);
  }

  return streak;
}

export function calculateStudyStats(tasks: Task[], courses: Course[], today = new Date()): StudyStats {
  const keys = weekKeys(today);
  const weekTasks = tasks.filter((task) => keys.includes(task.plannedDate ?? task.date));
  const completedTasks = weekTasks.filter((task) => task.status === 'completed' || task.completed);
  const taskHours = completedTasks.length;
  const courseHourMap = new Map<string, number>();

  courses.forEach((course) => {
    const hours = courseHours(course);
    courseHourMap.set(course.name, (courseHourMap.get(course.name) ?? 0) + hours);
  });

  const subjectHours = [...courseHourMap.entries()]
    .map(([subject, hours]) => ({ subject, hours: Math.round(hours * 10) / 10 }))
    .sort((a, b) => b.hours - a.hours)
    .slice(0, 6);
  const courseTotal = subjectHours.reduce((sum, item) => sum + item.hours, 0);
  const completionRate = weekTasks.length ? Math.round((completedTasks.length / weekTasks.length) * 100) : 0;

  return {
    weekTaskTotal: weekTasks.length,
    weekTaskCompleted: completedTasks.length,
    completionRate,
    streakDays: calculateStreak(tasks, today),
    weeklyStudyHours: Math.round((courseTotal + taskHours) * 10) / 10,
    courseHours: Math.round(courseTotal * 10) / 10,
    taskHours,
    subjectHours,
  };
}
