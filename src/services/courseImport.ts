import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system/legacy';
import * as ImagePicker from 'expo-image-picker';
import { Platform } from 'react-native';
import TextRecognition, { TextRecognitionScript } from '@react-native-ml-kit/text-recognition';
import { Buffer } from 'buffer';
import * as XLSX from 'xlsx';

import { courseSections, sectionTime, weekDays } from '../constants/course';
import { courseColors } from '../constants/theme';
import { createCourseId } from '../lib/database';
import { courseImportWarningsFor, normalizeCourseTimeRange } from './courseRules';
import { decodeHtmlSpreadsheet, parseHtmlSpreadsheetCourses } from './htmlSpreadsheetImport';
import type { Course, CourseImportDraft } from '../types/models';

const MAX_IMPORT_FILE_BYTES = 10 * 1024 * 1024;

function createDraftId(source: 'excel' | 'image' | 'pdf') {
  return `${source}-draft-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

export function createImportBatchId() {
  return `course-import-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function parseWeekDay(value: unknown) {
  const text = String(value ?? '').trim();
  if (!text) {
    return null;
  }

  const number = Number(text.match(/[1-7]/)?.[0]);
  if (number >= 1 && number <= 7) {
    return number;
  }

  const map: Record<string, number> = {
    一: 1,
    二: 2,
    三: 3,
    四: 4,
    五: 5,
    六: 6,
    日: 7,
    天: 7,
    Mon: 1,
    Tue: 2,
    Wed: 3,
    Thu: 4,
    Fri: 5,
    Sat: 6,
    Sun: 7,
  };

  const match = Object.entries(map).find(([key]) => text.includes(key));
  return match?.[1] ?? null;
}

function parseSectionRange(value: unknown) {
  const text = String(value ?? '').trim();
  const numbers = text.match(/\d+/g)?.map(Number) ?? [];
  if (!numbers.length) {
    return null;
  }

  const startSection = numbers[0];
  const endSection = numbers[1] ?? startSection;
  if (startSection < 1 || startSection > 12 || endSection < startSection || endSection > 12) {
    return null;
  }

  return { startSection, endSection };
}

function parseWeekRange(value: unknown) {
  const text = String(value ?? '').trim();
  const numbers = text.match(/\d+/g)?.map(Number) ?? [];
  if (!numbers.length) {
    return { startWeek: 1, endWeek: 16 };
  }
  return {
    startWeek: numbers[0],
    endWeek: numbers[1] ?? numbers[0],
  };
}

function parseTimeRange(value: unknown) {
  const text = String(value ?? '').trim();
  const match = text.match(/(\d{1,2}:\d{2}).*?(\d{1,2}:\d{2})/);
  if (!match) {
    return null;
  }

  const timeRange = normalizeCourseTimeRange(match[1], match[2]);
  if (!timeRange) {
    return null;
  }

  return timeRange;
}

function pickHeader(row: string[], aliases: string[]) {
  const index = row.findIndex((cell) => aliases.some((alias) => cell.includes(alias)));
  return index >= 0 ? index : null;
}

function cleanCell(value: unknown) {
  return String(value ?? '').replace(/\s+/g, ' ').trim();
}

function inferLocation(lines: string[]) {
  return lines.find((line) => /楼|室|教室|A\d|B\d|C\d|D\d|Room/i.test(line)) ?? null;
}

function inferTeacher(lines: string[]) {
  return lines.find((line) => /老师|教授|讲师|teacher/i.test(line)) ?? null;
}

function draftFromParts(
  source: 'excel' | 'image' | 'pdf',
  parts: {
    name: string;
    teacher?: string | null;
    location?: string | null;
    weekDay?: number | null;
    sectionRange?: { startSection: number; endSection: number } | null;
    timeRange?: { startTime: string; endTime: string } | null;
    weekRange?: { startWeek: number; endWeek: number } | null;
    confidence?: number;
    reviewStatus?: CourseImportDraft['reviewStatus'];
    sourceImageUri?: string | null;
    ocrSummary?: string | null;
    sourceTemplate?: CourseImportDraft['sourceTemplate'];
    rawText?: string | null;
    groupId?: string | null;
    isCandidate?: boolean;
    campus?: string | null;
    weekPattern?: string | null;
  },
  index: number
): CourseImportDraft {
  const sectionRange = parts.sectionRange;
  const startTime = parts.timeRange?.startTime ?? (sectionRange ? sectionTime(sectionRange.startSection).startTime : null);
  const endTime = parts.timeRange?.endTime ?? (sectionRange ? sectionTime(sectionRange.endSection).endTime : null);
  const needsReview = !parts.name || !parts.weekDay || !sectionRange;

  return {
    id: createDraftId(source),
    source,
    name: parts.name,
    teacher: parts.teacher ?? null,
    location: parts.location ?? null,
    weekDay: parts.weekDay ?? null,
    startSection: sectionRange?.startSection ?? null,
    endSection: sectionRange?.endSection ?? null,
    startTime,
    endTime,
    startWeek: parts.weekRange?.startWeek ?? 1,
    endWeek: parts.weekRange?.endWeek ?? 16,
    color: courseColors[index % courseColors.length],
    confidence: parts.confidence ?? (needsReview ? 0.45 : 0.85),
    needsReview,
    reviewStatus: parts.reviewStatus ?? (source === 'image' || needsReview ? 'pending' : 'confirmed'),
    sourceImageUri: parts.sourceImageUri ?? null,
    ocrSummary: parts.ocrSummary ?? null,
    sourceTemplate: parts.sourceTemplate ?? (source === 'image' ? 'ocr-candidate' : 'generic-grid'),
    rawText: parts.rawText ?? null,
    groupId: parts.groupId ?? null,
    isCandidate: parts.isCandidate ?? source !== 'image',
    campus: parts.campus ?? null,
    weekPattern: parts.weekPattern ?? null,
  };
}

function parseHeaderTable(rows: string[][]) {
  const headerIndex = rows.findIndex((row) => row.some((cell) => /课程|星期|节|时间|地点/.test(cell)));
  if (headerIndex < 0) {
    return [];
  }

  const header = rows[headerIndex];
  const nameIndex = pickHeader(header, ['课程名称', '课程', '科目', 'name']);
  const weekDayIndex = pickHeader(header, ['星期', '周几', 'week']);
  const sectionIndex = pickHeader(header, ['节次', '节数', '第几节', 'section']);
  const timeIndex = pickHeader(header, ['时间', 'time']);
  const locationIndex = pickHeader(header, ['地点', '教室', 'location']);
  const teacherIndex = pickHeader(header, ['老师', '教师', 'teacher']);
  const weekRangeIndex = pickHeader(header, ['周数', '周次', 'week range']);

  if (nameIndex === null) {
    return [];
  }

  return rows.slice(headerIndex + 1).flatMap((row, index) => {
    const name = cleanCell(row[nameIndex]);
    if (!name) {
      return [];
    }

    const sectionRange = sectionIndex !== null ? parseSectionRange(row[sectionIndex]) : null;
    return [
      draftFromParts(
        'excel',
        {
          name,
          teacher: teacherIndex !== null ? cleanCell(row[teacherIndex]) : null,
          location: locationIndex !== null ? cleanCell(row[locationIndex]) : null,
          weekDay: weekDayIndex !== null ? parseWeekDay(row[weekDayIndex]) : null,
          sectionRange,
          timeRange: timeIndex !== null ? parseTimeRange(row[timeIndex]) : null,
          weekRange: weekRangeIndex !== null ? parseWeekRange(row[weekRangeIndex]) : null,
          sourceTemplate: 'generic-header',
        },
        index
      ),
    ];
  });
}

function parseFlexibleHeaderTable(rows: string[][], source: 'excel' | 'pdf' = 'excel') {
  const headerIndex = rows.findIndex((row) =>
    row.some((cell) => /课程|星期|节次|时间|地点|老师|name|week|section|time|location|teacher/i.test(cell))
  );
  if (headerIndex < 0) {
    return parseHeaderTable(rows);
  }

  const header = rows[headerIndex];
  const nameIndex = pickHeader(header, ['课程名称', '课程', '科目', 'name']);
  const weekDayIndex = pickHeader(header, ['星期', '周几', 'week']);
  const sectionIndex = pickHeader(header, ['节次', '节数', 'section']);
  const timeIndex = pickHeader(header, ['时间', 'time']);
  const locationIndex = pickHeader(header, ['地点', '教室', 'location']);
  const teacherIndex = pickHeader(header, ['老师', '教师', 'teacher']);
  const weekRangeIndex = pickHeader(header, ['周数', '周次', 'week range']);

  if (nameIndex === null) {
    return [];
  }

  return rows.slice(headerIndex + 1).flatMap((row, index) => {
    const name = cleanCell(row[nameIndex]);
    if (!name) {
      return [];
    }

    const sectionRange = sectionIndex !== null ? parseSectionRange(row[sectionIndex]) : null;
    return [
      draftFromParts(
        source,
        {
          name,
          teacher: teacherIndex !== null ? cleanCell(row[teacherIndex]) : null,
          location: locationIndex !== null ? cleanCell(row[locationIndex]) : null,
          weekDay: weekDayIndex !== null ? parseWeekDay(row[weekDayIndex]) : null,
          sectionRange,
          timeRange: timeIndex !== null ? parseTimeRange(row[timeIndex]) : null,
          weekRange: weekRangeIndex !== null ? parseWeekRange(row[weekRangeIndex]) : null,
          sourceTemplate: 'generic-header',
        },
        index
      ),
    ];
  });
}

function parseGridTable(rows: string[][]) {
  const weekHeaderIndex = rows.findIndex((row) => row.some((cell) => parseWeekDay(cell)));
  if (weekHeaderIndex < 0) {
    return [];
  }

  const header = rows[weekHeaderIndex];
  const weekColumns = header
    .map((cell, index) => ({ index, weekDay: parseWeekDay(cell) }))
    .filter((item): item is { index: number; weekDay: number } => Boolean(item.weekDay));

  return rows.slice(weekHeaderIndex + 1).flatMap((row, rowIndex) => {
    const sectionRange = parseSectionRange(row[0] ?? row[1] ?? rowIndex + 1);
    return weekColumns.flatMap(({ index, weekDay }, columnIndex) => {
      const text = cleanCell(row[index]);
      if (!text || text.length < 2) {
        return [];
      }

      const lines = text
        .split(/\\n|\/|；|;/)
        .map((line) => line.trim())
        .filter(Boolean);
      const name = lines[0];

      return [
        draftFromParts(
          'excel',
          {
            name,
            teacher: inferTeacher(lines),
            location: inferLocation(lines),
            weekDay,
            sectionRange,
            weekRange: parseWeekRange(text),
            sourceTemplate: 'generic-grid',
            rawText: text,
            groupId: `generic-${weekDay}-${sectionRange?.startSection ?? rowIndex}-${sectionRange?.endSection ?? rowIndex}`,
            isCandidate: true,
          },
          rowIndex + columnIndex
        ),
      ];
    });
  });
}

function sniffSpreadsheet(bytes: Buffer) {
  const firstNonWhitespace = bytes.findIndex((byte) => ![9, 10, 13, 32].includes(byte));
  const offset = firstNonWhitespace < 0 ? 0 : firstNonWhitespace;
  if (bytes[offset] === 0x25 && bytes[offset + 1] === 0x50 && bytes[offset + 2] === 0x44 && bytes[offset + 3] === 0x46) {
    return 'pdf';
  }
  if (bytes[offset] === 0x50 && bytes[offset + 1] === 0x4b) {
    return 'xlsx';
  }
  if (bytes[offset] === 0xd0 && bytes[offset + 1] === 0xcf && bytes[offset + 2] === 0x11 && bytes[offset + 3] === 0xe0) {
    return 'biff-xls';
  }
  const head = decodeAscii(bytes.subarray(offset, Math.min(bytes.length, offset + 256))).toLowerCase();
  if (head.includes('<!doctype') || head.includes('<html') || head.includes('<table')) {
    return 'html-xls';
  }
  if (head.includes(',')) {
    return 'csv';
  }
  return 'unknown';
}

function decodeAscii(bytes: Uint8Array) {
  let text = '';
  for (let index = 0; index < bytes.length; index += 1) {
    text += String.fromCharCode(bytes[index]);
  }
  return text;
}

function parseWorkbookRows(base64: string) {
  const workbook = XLSX.read(base64, { type: 'base64' });
  const sheet = workbook.Sheets[workbook.SheetNames[0]];
  const rows = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
    header: 1,
    blankrows: false,
    defval: '',
  });
  return rows.map((row) => row.map(cleanCell));
}

function parseCsvRows(bytes: Buffer) {
  const text = bytes.toString('utf8');
  const workbook = XLSX.read(text, { type: 'string', raw: true });
  const sheet = workbook.Sheets[workbook.SheetNames[0]];
  const rows = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
    header: 1,
    blankrows: false,
    defval: '',
  });
  return rows.map((row) => row.map(cleanCell)).filter((row) => row.some(Boolean));
}

function decodeHtmlEntities(value: string) {
  return value
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'");
}

function parseHtmlRows(bytes: Buffer) {
  const html = decodeHtmlSpreadsheet(bytes);
  return [...html.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)]
    .map((rowMatch) =>
      [...rowMatch[1].matchAll(/<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]>/gi)]
        .map((cellMatch) =>
          cleanCell(
            decodeHtmlEntities(
              cellMatch[1]
                .replace(/<br\s*\/?>/gi, '\n')
                .replace(/<[^>]+>/g, ' ')
            )
          )
        )
        .filter(Boolean)
    )
    .filter((row) => row.some(Boolean));
}

function unescapePdfLiteral(value: string) {
  return value
    .replace(/\\([nrtbf()\\])/g, (_match, token: string) => {
      const map: Record<string, string> = { n: '\n', r: '\r', t: '\t', b: '\b', f: '\f', '(': '(', ')': ')', '\\': '\\' };
      return map[token] ?? token;
    })
    .replace(/\\(\d{1,3})/g, (_match, octal: string) => String.fromCharCode(parseInt(octal, 8)));
}

function extractTextFromPdf(bytes: Buffer) {
  const text = bytes.toString('latin1');
  const literalMatches = [...text.matchAll(/\(([^()]*(?:\\.[^()]*)*)\)\s*Tj/g)];
  const arrayMatches = [...text.matchAll(/\[((?:\s*\([^()]*(?:\\.[^()]*)*\)\s*)+)\]\s*TJ/g)];
  const literals = literalMatches.map((match) => match[1]);
  for (const match of arrayMatches) {
    literals.push(...[...match[1].matchAll(/\(([^()]*(?:\\.[^()]*)*)\)/g)].map((item) => item[1]));
  }
  return literals.map(unescapePdfLiteral).join('\n');
}

function parsePdfDrafts(bytes: Buffer) {
  const text = extractTextFromPdf(bytes);
  const rows = text
    .split(/\r?\n/)
    .map((line) => cleanCell(line))
    .map((line) => line.split(/[\s,，\t]+/).map(cleanCell).filter(Boolean))
    .filter((row) => row.length > 0 && row[0].length > 1);
  const drafts = parseFlexibleHeaderTable(rows, 'pdf');
  return drafts.length
    ? drafts.map((draft) => ({ ...draft, source: 'pdf' as const, sourceTemplate: draft.sourceTemplate ?? 'generic-header' }))
    : parseGridTable(rows).map((draft) => ({ ...draft, source: 'pdf' as const, sourceTemplate: draft.sourceTemplate ?? 'generic-grid' }));
}

function normalizeBase64(value: string) {
  const marker = 'base64,';
  const markerIndex = value.indexOf(marker);
  return markerIndex >= 0 ? value.slice(markerIndex + marker.length) : value;
}

async function readDocumentAsBase64(asset: DocumentPicker.DocumentPickerAsset) {
  if (Platform.OS === 'web') {
    if (asset.base64) {
      return normalizeBase64(asset.base64);
    }
    if (asset.file) {
      const buffer = await asset.file.arrayBuffer();
      return Buffer.from(buffer).toString('base64');
    }
  }

  const base64 = await FileSystem.readAsStringAsync(asset.uri, {
    encoding: FileSystem.EncodingType.Base64,
  });
  return normalizeBase64(base64);
}

export function parseCourseFileBytes(bytes: Buffer, base64 = bytes.toString('base64')) {
  if (bytes.length > MAX_IMPORT_FILE_BYTES) {
    throw new Error('课程文件过大，请选择 10 MB 以内的文件。');
  }

  const kind = sniffSpreadsheet(bytes);

  if (kind === 'pdf') {
    const drafts = parsePdfDrafts(bytes);
    if (!drafts.length) {
      throw new Error('这个 PDF 没有读到可解析的课表文字。如果它是扫描图片型 PDF，请改用图片识别。');
    }
    return drafts;
  }

  if (kind === 'html-xls') {
    const lingnanDrafts = parseHtmlSpreadsheetCourses(bytes);
    if (lingnanDrafts.length) {
      return lingnanDrafts;
    }
    const rows = parseHtmlRows(bytes);
    const drafts = parseFlexibleHeaderTable(rows);
    return drafts.length ? drafts : parseGridTable(rows);
  }

  if (kind === 'csv') {
    const rows = parseCsvRows(bytes);
    const drafts = parseFlexibleHeaderTable(rows);
    return drafts.length ? drafts : parseGridTable(rows);
  }

  if (kind === 'xlsx' || kind === 'biff-xls' || kind === 'unknown') {
    const rows = parseWorkbookRows(base64);
    const drafts = parseFlexibleHeaderTable(rows);
    return drafts.length ? drafts : parseGridTable(rows);
  }

  return [];
}

export async function pickAndParseFileCourses() {
  const result = await DocumentPicker.getDocumentAsync({
    type: [
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'application/vnd.ms-excel',
      'text/html',
      'text/csv',
      'application/pdf',
    ],
    copyToCacheDirectory: true,
    base64: true,
    multiple: false,
  });

  if (result.canceled || !result.assets.length) {
    return [];
  }

  const asset = result.assets[0];
  const base64 = await readDocumentAsBase64(asset);
  return parseCourseFileBytes(Buffer.from(base64, 'base64'), base64);
}

export const pickAndParseExcelCourses = pickAndParseFileCourses;

export async function pickAndParseImageCourses() {
  const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!permission.granted) {
    return [];
  }

  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    allowsMultipleSelection: false,
    quality: 1,
  });

  if (result.canceled || !result.assets.length) {
    return [];
  }

  if (Platform.OS === 'web') {
    return [
      draftFromParts(
        'image',
        {
          name: '请在手机开发构建中使用图片识别',
          confidence: 0.2,
          sourceTemplate: 'ocr-candidate',
        },
        0
      ),
    ];
  }

  const imageUri = result.assets[0].uri;
  const ocr = await TextRecognition.recognize(imageUri, TextRecognitionScript.CHINESE);
  const lines = ocr.text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 1 && !/^周?[一二三四五六日天]$/.test(line));

  return lines.slice(0, 12).map((line, index) => {
    const timeRange = parseTimeRange(line);
    const sectionRange = parseSectionRange(line);
    const weekDay = parseWeekDay(line);
    const name = line
      .replace(/第?\d+[-~至]?\d*节/g, '')
      .replace(/\d{1,2}:\d{2}.*?\d{1,2}:\d{2}/g, '')
      .replace(/周[一二三四五六日天]/g, '')
      .trim();

    return draftFromParts(
      'image',
      {
        name: name || line,
        teacher: inferTeacher([line]),
        location: inferLocation([line]),
        weekDay,
        sectionRange,
        timeRange,
        weekRange: parseWeekRange(line),
        confidence: weekDay && sectionRange ? 0.65 : 0.35,
        sourceTemplate: 'ocr-candidate',
        rawText: line,
        reviewStatus: 'pending',
        sourceImageUri: imageUri,
        ocrSummary: ocr.text.slice(0, 240),
        isCandidate: true,
      },
      index
    );
  });
}

export function draftToCourse(
  draft: CourseImportDraft,
  sections = courseSections,
  options?: { requireComplete?: boolean; requireConfirmed?: boolean; importBatchId?: string }
): Course {
  if (options?.requireComplete && !draftIsComplete(draft)) {
    throw new Error('Course import draft must be complete before conversion.');
  }
  if (options?.requireConfirmed && !draftIsConfirmed(draft)) {
    throw new Error('Course import draft must be confirmed before conversion.');
  }

  const startSection = draft.startSection ?? 1;
  const endSection = draft.endSection ?? startSection;
  const sectionStartTime = sectionTime(startSection, sections).startTime;
  const sectionEndTime = sectionTime(endSection, sections).endTime;
  const timeRange = normalizeCourseTimeRange(draft.startTime, draft.endTime) ?? {
    startTime: sectionStartTime,
    endTime: sectionEndTime,
  };

  const course: Course = {
    id: createCourseId(),
    name: draft.name.trim() || '课程待补充',
    teacher: draft.teacher ?? null,
    location: draft.location ?? null,
    weekDay: draft.weekDay ?? 1,
    startSection,
    endSection,
    startTime: timeRange.startTime,
    endTime: timeRange.endTime,
    startWeek: draft.startWeek ?? 1,
    endWeek: draft.endWeek ?? 16,
    color: draft.color ?? courseColors[0],
    reminderEnabled: false,
    reminderMinutesBefore: 10,
    notificationId: null,
    source: 'IMPORT',
    importStatus: 'IMPORTED',
    importBatchId: options?.importBatchId ?? null,
    isEdited: false,
    isConflict: false,
    importWarnings: [],
    sourceTemplate: draft.sourceTemplate ?? null,
    rawText: draft.rawText ?? null,
    groupId:
      draft.groupId ??
      (draft.weekDay ? `${draft.source}-${draft.weekDay}-${startSection}-${endSection}` : null),
    isCandidate: false,
    campus: draft.campus ?? null,
    weekPattern: draft.weekPattern ?? `${draft.startWeek ?? 1}-${draft.endWeek ?? 16}`,
  };
  return {
    ...course,
    importWarnings: courseImportWarningsFor(course),
  };
}

export function updateDraftFromEditedCourse(draft: CourseImportDraft, course: Course): CourseImportDraft {
  return {
    ...draft,
    name: course.name,
    teacher: course.teacher,
    location: course.location,
    weekDay: course.weekDay,
    startSection: course.startSection,
    endSection: course.endSection,
    startTime: course.startTime,
    endTime: course.endTime,
    startWeek: course.startWeek,
    endWeek: course.endWeek,
    weekPattern: `${course.startWeek}-${course.endWeek}`,
    color: course.color,
    needsReview: false,
    reviewStatus: 'confirmed',
  };
}

export function removeDraftsById(drafts: CourseImportDraft[], idsToRemove: string[]) {
  const ids = new Set(idsToRemove);
  return drafts.filter((draft) => !ids.has(draft.id));
}

export function courseImportBlockReason(drafts: CourseImportDraft[]): 'incomplete' | null {
  if (drafts.some((draft) => !draftIsComplete(draft))) {
    return 'incomplete';
  }
  return null;
}

export function courseImportOptimizationCount(drafts: CourseImportDraft[]) {
  return drafts.filter((draft) => !draftIsComplete(draft) || draft.needsReview || !draftIsConfirmed(draft)).length;
}

export function legacyCourseImportBlockReason(drafts: CourseImportDraft[]): 'incomplete' | 'unconfirmed' | null {
  if (drafts.some((draft) => !draftIsComplete(draft))) {
    return 'incomplete';
  }
  if (drafts.some((draft) => !draftIsConfirmed(draft))) {
    return 'unconfirmed';
  }
  return null;
}

export function draftIsComplete(draft: CourseImportDraft) {
  const validWeekDay = Boolean(draft.weekDay && draft.weekDay >= 1 && draft.weekDay <= 7);
  const validSections = Boolean(
    draft.startSection &&
      draft.endSection &&
      draft.startSection >= 1 &&
      draft.startSection <= 12 &&
      draft.endSection >= draft.startSection &&
      draft.endSection <= 12
  );
  const validWeeks = Boolean(
    draft.startWeek &&
      draft.endWeek &&
      draft.startWeek >= 1 &&
      draft.endWeek >= draft.startWeek
  );

  return Boolean(
    draft.name.trim() &&
      validWeekDay &&
      validSections &&
      validWeeks
  );
}

export function draftIsConfirmed(draft: CourseImportDraft) {
  return draft.reviewStatus === 'confirmed';
}

export function courseSectionLabel(course: Pick<Course, 'startSection' | 'endSection'>) {
  return course.startSection === course.endSection
    ? `第 ${course.startSection} 节`
    : `第 ${course.startSection}-${course.endSection} 节`;
}

export function weekDayLabel(weekDay: number) {
  return weekDays.find((item) => item.value === weekDay)?.label ?? '一';
}
