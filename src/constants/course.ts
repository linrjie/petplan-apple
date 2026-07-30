import type { SchoolScheduleSection } from '../types/models';

export const weekDays = [
  { value: 1, label: '一' },
  { value: 2, label: '二' },
  { value: 3, label: '三' },
  { value: 4, label: '四' },
  { value: 5, label: '五' },
  { value: 6, label: '六' },
  { value: 7, label: '日' },
];

export const courseSections: SchoolScheduleSection[] = [
  { section: 1, startTime: '08:10', endTime: '08:50', period: 'morning' },
  { section: 2, startTime: '09:00', endTime: '09:40', period: 'morning' },
  { section: 3, startTime: '10:00', endTime: '10:40', period: 'morning' },
  { section: 4, startTime: '10:50', endTime: '11:30', period: 'morning' },
  { section: 5, startTime: '14:00', endTime: '14:40', period: 'afternoon' },
  { section: 6, startTime: '14:50', endTime: '15:30', period: 'afternoon' },
  { section: 7, startTime: '15:50', endTime: '16:30', period: 'afternoon' },
  { section: 8, startTime: '16:40', endTime: '17:20', period: 'afternoon' },
  { section: 9, startTime: '19:00', endTime: '19:40', period: 'evening' },
  { section: 10, startTime: '19:50', endTime: '20:30', period: 'evening' },
  { section: 11, startTime: '20:40', endTime: '21:20', period: 'evening' },
  { section: 12, startTime: '21:30', endTime: '22:10', period: 'evening' },
];

export function sectionTime(section: number, sections = courseSections) {
  return sections.find((item) => item.section === section) ?? sections[0] ?? courseSections[0];
}
