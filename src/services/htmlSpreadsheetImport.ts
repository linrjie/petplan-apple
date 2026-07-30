import { Buffer } from 'buffer';

import { parseLingnanHtmlSchedule } from './lingnanScheduleParser';

function decodeAscii(bytes: Uint8Array) {
  let text = '';
  for (let index = 0; index < bytes.length; index += 1) {
    text += String.fromCharCode(bytes[index]);
  }
  return text;
}

function decodeWithTextDecoder(bytes: Uint8Array, encoding: string) {
  if (typeof TextDecoder === 'undefined') {
    throw new Error('当前环境不支持课表编码解码，请在浏览器或手机开发构建中重试。');
  }
  return new TextDecoder(encoding).decode(bytes);
}

function decodeGbSpreadsheet(bytes: Buffer) {
  const iconv = require('iconv-lite') as typeof import('iconv-lite');
  return iconv.decode(bytes, 'gb18030');
}

export function decodeHtmlSpreadsheet(bytes: Buffer) {
  const head = decodeAscii(bytes.subarray(0, Math.min(bytes.length, 2048)));
  const charset = head.match(/charset=["']?([\w-]+)/i)?.[1]?.toLowerCase();
  if (charset?.includes('gb')) {
    return decodeGbSpreadsheet(bytes);
  }
  return decodeWithTextDecoder(bytes, 'utf-8');
}

export function parseHtmlSpreadsheetCourses(bytes: Buffer) {
  const html = decodeHtmlSpreadsheet(bytes);
  return parseLingnanHtmlSchedule(html);
}
