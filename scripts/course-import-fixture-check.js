const fs = require('fs');
const path = require('path');
const Module = require('module');
const iconv = require('iconv-lite');

const root = path.resolve(__dirname, '..');

const originalLoad = Module._load;
Module._load = function patchedLoad(request, parent, isMain) {
  if (
    request === 'expo-document-picker' ||
    request === 'expo-file-system/legacy' ||
    request === 'expo-image-picker' ||
    request === 'expo-sqlite' ||
    request === '@react-native-ml-kit/text-recognition'
  ) {
    return {};
  }
  if (request === 'react-native') {
    return { Platform: { OS: 'web' } };
  }
  return originalLoad.call(this, request, parent, isMain);
};

require.extensions['.ts'] = (module, filename) => {
  const ts = require('typescript');
  const source = fs.readFileSync(filename, 'utf8');
  const output = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      jsx: ts.JsxEmit.React,
      esModuleInterop: true,
    },
  }).outputText;
  module._compile(output, filename);
};

const { parseHtmlSpreadsheetCourses } = require(path.join(root, 'src/services/htmlSpreadsheetImport.ts'));
const {
  courseImportBlockReason,
  courseImportOptimizationCount,
  draftIsComplete,
  draftIsConfirmed,
  draftToCourse,
  removeDraftsById,
  parseCourseFileBytes,
  updateDraftFromEditedCourse,
} = require(path.join(root, 'src/services/courseImport.ts'));
const XLSX = require('xlsx');

const failures = [];

const lingnanHtml = `
  <html>
    <head><meta http-equiv="Content-Type" content="text/html; charset=gb18030" /></head>
    <body>
      <h1>广东岭南职业技术学院 班级课表</h1>
      <table>
        <tr>
          <th>节次</th><th>时间</th>
          <th>星期一</th><th>星期二</th><th>星期三</th><th>星期四</th><th>星期五</th><th>星期六</th><th>星期日</th>
        </tr>
        <tr>
          <td>1-2</td><td>08:15-09:55</td>
          <td>大学英语 3.0 李老师 [1-12]周 1-2节 A101</td>
          <td>体育 1.0 王老师 [1-12]周 3-4节 篮球 体育馆</td>
          <td></td><td></td><td></td><td></td><td></td>
        </tr>
      </table>
    </body>
  </html>
`;

const gb18030Bytes = iconv.encode(lingnanHtml, 'gb18030');
const lingnanDrafts = parseHtmlSpreadsheetCourses(gb18030Bytes);

if (lingnanDrafts.length !== 2) {
  failures.push(`expected 2 Lingnan drafts, got ${lingnanDrafts.length}`);
}
if (!lingnanDrafts.every((draft) => draft.sourceTemplate === 'lingnan-html-xls')) {
  failures.push('Lingnan GB18030 .xls drafts should preserve lingnan-html-xls source template');
}
if (parseCourseFileBytes(gb18030Bytes).length !== 2) {
  failures.push('file parser should route GB18030 HTML .xls into Lingnan preview drafts');
}

const genericHtml = Buffer.from(
  [
    '<table>',
    '<tr><th>name</th><th>week</th><th>section</th><th>location</th><th>teacher</th><th>week range</th></tr>',
    '<tr><td>Database</td><td>2</td><td>3-4</td><td>C301</td><td>Lin</td><td>1-16</td></tr>',
    '</table>',
  ].join('\n'),
  'utf8'
);
const htmlDrafts = parseCourseFileBytes(genericHtml);
if (htmlDrafts.length !== 1 || htmlDrafts[0].name !== 'Database' || htmlDrafts[0].source !== 'excel') {
  failures.push('generic UTF-8 .html table import should produce preview drafts');
}

const genericGbHtml = iconv.encode(
  [
    '<html><head><meta charset="gb18030" /></head><body><table>',
    '<tr><th>name</th><th>week</th><th>section</th><th>location</th><th>teacher</th><th>week range</th></tr>',
    '<tr><td>人工智能</td><td>2</td><td>5-6</td><td>C302</td><td>林老师</td><td>1-16</td></tr>',
    '</table></body></html>',
  ].join('\n'),
  'gb18030'
);
const gbHtmlDrafts = parseCourseFileBytes(genericGbHtml);
if (gbHtmlDrafts.length !== 1 || gbHtmlDrafts[0].name !== '人工智能' || gbHtmlDrafts[0].teacher !== '林老师') {
  failures.push('generic GB18030 .html table import should decode charset before preview');
}

const workbook = XLSX.utils.book_new();
const worksheet = XLSX.utils.aoa_to_sheet([
  ['name', 'week', 'section', 'location', 'teacher', 'week range'],
  ['Operating Systems', '5', '7-8', 'D204', 'Wang', '1-12'],
]);
XLSX.utils.book_append_sheet(workbook, worksheet, 'schedule');
const xlsxBuffer = XLSX.write(workbook, { bookType: 'xlsx', type: 'buffer' });
const xlsxDrafts = parseCourseFileBytes(xlsxBuffer, xlsxBuffer.toString('base64'));
if (xlsxDrafts.length !== 1 || xlsxDrafts[0].name !== 'Operating Systems' || xlsxDrafts[0].source !== 'excel') {
  failures.push('.xlsx import should produce preview drafts through the file import path');
}

const csv = Buffer.from(
  [
    '课程名称,星期,节次,地点,老师,周数',
    '高等数学,1,1-2,A201,陈老师,1-16',
    '大学英语,3,3-4,B305,李老师,2-12',
  ].join('\n'),
  'utf8'
);
const csvDrafts = parseCourseFileBytes(csv);
if (csvDrafts.length !== 2 || csvDrafts.some((draft) => draft.source !== 'excel')) {
  failures.push('CSV import should parse into preview drafts through the file import path');
}
if (!csvDrafts.every(draftIsConfirmed)) {
  failures.push('complete file-import drafts should default to confirmed');
}

const quotedCsv = Buffer.from(
  [
    'name,week,section,location,teacher,week range',
    '"Database, Systems",2,3-4,"Room C, 301",Lin,1-16',
  ].join('\n'),
  'utf8'
);
const quotedCsvDrafts = parseCourseFileBytes(quotedCsv);
if (
  quotedCsvDrafts.length !== 1 ||
  quotedCsvDrafts[0].name !== 'Database, Systems' ||
  quotedCsvDrafts[0].location !== 'Room C, 301'
) {
  failures.push('quoted CSV import should preserve commas inside fields');
}

const pdfText = [
  '%PDF-1.4',
  '1 0 obj <<>> endobj',
  'stream',
  'BT',
  '(name week section location teacher week range) Tj',
  '(LinearAlgebra Tue 5-6 C102 Zhou 1-16) Tj',
  'ET',
  'endstream',
  '%%EOF',
].join('\n');
const pdfDrafts = parseCourseFileBytes(Buffer.from(pdfText, 'latin1'));
if (!pdfDrafts.length || pdfDrafts[0].source !== 'pdf') {
  failures.push('text PDF import should produce pdf preview drafts');
}
if (
  pdfDrafts[0]?.name !== 'LinearAlgebra' ||
  pdfDrafts[0]?.weekDay !== 2 ||
  pdfDrafts[0]?.startSection !== 5 ||
  pdfDrafts[0]?.endSection !== 6 ||
  pdfDrafts[0]?.location !== 'C102' ||
  pdfDrafts[0]?.teacher !== 'Zhou'
) {
  failures.push('text PDF preview drafts should preserve parsed course fields');
}

try {
  parseCourseFileBytes(Buffer.from('%PDF-1.4\n1 0 obj << /Subtype /Image >> endobj\n%%EOF', 'latin1'));
  failures.push('scanned/image PDF should ask the user to use image recognition');
} catch (error) {
  const message = error instanceof Error ? error.message : String(error);
  if (!message.includes('请改用图片识别')) {
    failures.push(`scanned/image PDF error should clearly mention image recognition, got: ${message}`);
  }
}

const pendingOcrDraft = {
  id: 'image-draft',
  source: 'image',
  name: '计算机基础',
  weekDay: 4,
  startSection: 7,
  endSection: 8,
  startWeek: 1,
  endWeek: 16,
  needsReview: false,
  reviewStatus: 'pending',
  rawText: 'raw ocr text',
  sourceImageUri: 'file://ocr-source.png',
  ocrSummary: 'ocr summary',
};
if (draftIsConfirmed(pendingOcrDraft)) {
  failures.push('OCR drafts should remain blocked until explicitly confirmed');
}
if (courseImportBlockReason([pendingOcrDraft]) !== null) {
  failures.push('direct import should allow complete OCR drafts and leave optimization for the course page');
}
if (courseImportOptimizationCount([pendingOcrDraft]) !== 1) {
  failures.push('pending OCR drafts should count as optimizable instead of blocked');
}
const remainingDrafts = removeDraftsById(
  [
    { ...pendingOcrDraft, id: 'draft-a', reviewStatus: 'confirmed' },
    { ...pendingOcrDraft, id: 'draft-b', reviewStatus: 'confirmed' },
    { ...pendingOcrDraft, id: 'draft-c', reviewStatus: 'confirmed' },
  ],
  ['draft-b', 'missing-draft']
);
if (remainingDrafts.map((draft) => draft.id).join(',') !== 'draft-a,draft-c') {
  failures.push('preview draft deletion should remove only selected draft ids');
}
try {
  draftToCourse(pendingOcrDraft, undefined, { requireComplete: true, requireConfirmed: true });
  failures.push('strict draft conversion should reject unconfirmed course candidates');
} catch (_error) {
  // Expected: final import must not convert unconfirmed drafts.
}

const editedDraft = updateDraftFromEditedCourse(pendingOcrDraft, {
  ...draftToCourse({ ...pendingOcrDraft, reviewStatus: 'confirmed' }, undefined, { requireComplete: true }),
  name: 'Edited Computer Basics',
  startWeek: 2,
  endWeek: 12,
});
if (!draftIsConfirmed(editedDraft) || editedDraft.needsReview) {
  failures.push('editing and saving an OCR draft should automatically confirm it');
}
if (editedDraft.weekPattern !== '2-12') {
  failures.push('editing and saving an OCR draft should refresh weekPattern from edited weeks');
}
if (editedDraft.rawText !== pendingOcrDraft.rawText || editedDraft.sourceImageUri !== pendingOcrDraft.sourceImageUri || editedDraft.ocrSummary !== pendingOcrDraft.ocrSummary) {
  failures.push('editing and saving an OCR draft should preserve original OCR evidence');
}

const invalidSectionDraft = {
  ...pendingOcrDraft,
  id: 'invalid-section-draft',
  reviewStatus: 'confirmed',
  endSection: 13,
};
if (draftIsComplete(invalidSectionDraft)) {
  failures.push('course drafts with out-of-range sections should remain incomplete');
}
if (courseImportBlockReason([invalidSectionDraft, pendingOcrDraft]) !== 'incomplete') {
  failures.push('final import should block incomplete drafts before checking confirmation state');
}
if (courseImportOptimizationCount([invalidSectionDraft, pendingOcrDraft]) !== 2) {
  failures.push('incomplete and pending drafts should count as optimizable');
}

const invalidWeekRangeDraft = {
  ...pendingOcrDraft,
  id: 'invalid-week-range-draft',
  reviewStatus: 'confirmed',
  startWeek: 16,
  endWeek: 1,
};
if (draftIsComplete(invalidWeekRangeDraft)) {
  failures.push('course drafts with reversed week ranges should remain incomplete');
}
try {
  draftToCourse(invalidWeekRangeDraft, undefined, { requireComplete: true });
  failures.push('strict draft conversion should reject incomplete course candidates');
} catch (_error) {
  // Expected: final import must not convert incomplete drafts.
}

const invalidTimeDraft = {
  ...pendingOcrDraft,
  id: 'invalid-time-draft',
  reviewStatus: 'confirmed',
  startTime: '99:99',
  endTime: 'bad',
};
const invalidTimeCourse = draftToCourse(invalidTimeDraft, undefined, { requireComplete: true });
if (invalidTimeCourse.startTime !== '15:50' || invalidTimeCourse.endTime !== '17:20') {
  failures.push('course draft conversion should ignore invalid custom times and use section times');
}

const reversedTimeCourse = draftToCourse(
  {
    ...pendingOcrDraft,
    id: 'reversed-time-draft',
    reviewStatus: 'confirmed',
    startTime: '17:20',
    endTime: '15:50',
  },
  undefined,
  { requireComplete: true }
);
if (reversedTimeCourse.startTime !== '15:50' || reversedTimeCourse.endTime !== '17:20') {
  failures.push('course draft conversion should ignore reversed custom times and use section times');
}

const confirmedCourse = draftToCourse(
  { ...pendingOcrDraft, id: 'confirmed-candidate', reviewStatus: 'confirmed', isCandidate: true },
  undefined,
  { requireComplete: true, requireConfirmed: true }
);
if (confirmedCourse.isCandidate) {
  failures.push('confirmed import drafts should become saved courses rather than preview candidates');
}
if (confirmedCourse.reminderEnabled) {
  failures.push('imported courses should keep reminders disabled by default');
}
if (confirmedCourse.source !== 'IMPORT' || confirmedCourse.importStatus !== 'IMPORTED') {
  failures.push('imported courses should use the formal IMPORT/imported data model');
}
if (!confirmedCourse.importWarnings.some((warning) => warning.type === 'MISSING_LOCATION')) {
  failures.push('imported courses missing location should keep a weak optimization warning');
}
if (courseImportBlockReason([{ ...pendingOcrDraft, reviewStatus: 'confirmed' }]) !== null) {
  failures.push('direct import should allow complete and confirmed course drafts');
}

if (failures.length) {
  console.error('PetPlan course import fixture check failed:');
  for (const failure of failures) {
    console.error(`- ${failure}`);
  }
  process.exit(1);
}

console.log('PetPlan course import fixture check passed.');
