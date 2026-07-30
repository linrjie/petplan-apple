import { courseSections, sectionTime } from '../constants/course';
import { courseColors } from '../constants/theme';
import type { CourseImportDraft } from '../types/models';

function cleanText(value: string) {
  return value
    .replace(/&ensp;|&nbsp;|&#160;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/\u2002|\u00a0/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function stripTags(value: string) {
  return cleanText(value.replace(/<[^>]+>/g, ' '));
}

function matchAll(pattern: RegExp, text: string) {
  const matches: RegExpExecArray[] = [];
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(text))) {
    matches.push(match);
  }
  return matches;
}

function parseWeekRange(pattern: string) {
  const numbers = pattern.match(/\d+/g)?.map(Number) ?? [];
  if (!numbers.length) {
    return { startWeek: 1, endWeek: 16 };
  }
  return {
    startWeek: Math.min(...numbers),
    endWeek: Math.max(...numbers),
  };
}

function parseSectionRange(value: string) {
  const numbers = value.match(/\d+/g)?.map(Number) ?? [];
  const startSection = numbers[0] ?? 1;
  const endSection = numbers[1] ?? startSection;
  return { startSection, endSection };
}

function campusFromRest(rest: string) {
  return rest.match(/[\u4e00-\u9fa5]+校区/)?.[0] ?? null;
}

function removeTrailingCount(rest: string) {
  return rest.replace(/\s+\d+$/, '').trim();
}

function locationLooksLikePlace(text: string) {
  return /楼|室|馆|场|校区|Room|A\d|B\d|C\d|D\d/i.test(text);
}

function normalizeNameAndLocation(name: string, rest: string) {
  const withoutCount = removeTrailingCount(rest);
  const parts = withoutCount.split(/\s+/).filter(Boolean);
  if (name.startsWith('体育') && parts.length > 1 && !locationLooksLikePlace(parts[0])) {
    return {
      name: `${name}（${parts[0]}）`,
      location: parts.slice(1).join(' ') || withoutCount,
    };
  }
  return {
    name,
    location: withoutCount,
  };
}

function createDraftId(index: number) {
  return `lingnan-draft-${Date.now()}-${index}`;
}

function groupId(weekDay: number, startSection: number, endSection: number) {
  return `lingnan-${weekDay}-${startSection}-${endSection}`;
}

function rowCells(rowHtml: string) {
  return matchAll(/<(?:td|th)\b[^>]*>([\s\S]*?)<\/(?:td|th)>/gi, rowHtml).map((match) => match[1]);
}

function rowHtmls(tableHtml: string) {
  return matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi, tableHtml).map((match) => match[1]);
}

export function parseLingnanHtmlSchedule(html: string): CourseImportDraft[] {
  if (!/广东岭南职业技术学院/.test(html) || !/班级课表/.test(html)) {
    return [];
  }

  const tables = matchAll(/<table\b[^>]*>[\s\S]*?<\/table>/gi, html).map((match) => match[0]);
  const scheduleTable = tables.find((table) => /星期一/.test(table) && /星期日/.test(table));
  if (!scheduleTable) {
    return [];
  }

  const rows = rowHtmls(scheduleTable);
  const drafts: CourseImportDraft[] = [];
  const coursePattern = /^(.+?)\s+(\d+(?:\.\d+)?)\s+(\S+)\s+\[([^\]]+)\]周\s+(\d+(?:-\d+)?)节\s+(.+)$/;

  rows.slice(1).forEach((row, rowIndex) => {
    const cells = rowCells(row);
    const dayCells = cells.length >= 9 ? cells.slice(2) : cells.slice(1);

    dayCells.forEach((cell, dayIndex) => {
      const weekDay = dayIndex + 1;
      const lines = cell
        .split(/<br\s*\/?>/i)
        .map(stripTags)
        .filter(Boolean);

      lines.forEach((line) => {
        const match = line.match(coursePattern);
        if (!match) {
          return;
        }

        const [, rawName, , teacher, weekPattern, sectionText, rest] = match;
        const { startWeek, endWeek } = parseWeekRange(weekPattern);
        const { startSection, endSection } = parseSectionRange(sectionText);
        const { name, location } = normalizeNameAndLocation(rawName, rest);
        const startTime = sectionTime(startSection, courseSections).startTime;
        const endTime = sectionTime(endSection, courseSections).endTime;
        const index = drafts.length;

        drafts.push({
          id: createDraftId(index),
          source: 'excel',
          sourceTemplate: 'lingnan-html-xls',
          name,
          teacher,
          location,
          campus: campusFromRest(rest),
          weekDay,
          startSection,
          endSection,
          startTime,
          endTime,
          startWeek,
          endWeek,
          weekPattern,
          color: courseColors[index % courseColors.length],
          confidence: 0.94,
          needsReview: false,
          rawText: line,
          groupId: groupId(weekDay, startSection, endSection),
          isCandidate: true,
        });
      });
    });
  });

  return drafts;
}
