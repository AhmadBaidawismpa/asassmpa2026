import { deflateSync, inflateRawSync } from 'node:zlib';
import mammoth from 'mammoth';
import type { QuestionType } from '../types.ts';

export interface ParsedDocumentQuestion {
  kelas: string;
  mapel: string;
  tipe: QuestionType;
  pertanyaan: string;
  opsiA: string;
  opsiB: string;
  opsiC: string;
  opsiD: string;
  kunci: string;
  bobot: number;
}

export interface ExactDocumentParseResult {
  filename: string;
  format: string;
  rawText: string;
  rawHtml: string;
  questions: ParsedDocumentQuestion[];
}

// Cached pdfjs module loader so repeated uploads have zero import latency
let cachedPdfjsPromise: Promise<typeof import('pdfjs-dist/legacy/build/pdf.mjs')> | null = null;
function getPdfjs() {
  if (!cachedPdfjsPromise) {
    cachedPdfjsPromise = import('pdfjs-dist/legacy/build/pdf.mjs');
  }
  return cachedPdfjsPromise;
}

// Precompute CRC32 table for pure-JS lossless PNG encoding of PDF raster images
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Buffer): Buffer {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.allocUnsafe(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcInput = Buffer.concat([typeBuf, data]);
  const crcBuf = Buffer.allocUnsafe(4);
  crcBuf.writeUInt32BE(crc32(crcInput), 0);
  return Buffer.concat([lenBuf, crcInput, crcBuf]);
}

function encodePdfImageToPngDataUrl(imgObj: {
  width?: number;
  height?: number;
  kind?: number;
  data?: Uint8Array | Uint8ClampedArray;
}): string | null {
  const width = Number(imgObj?.width) || 0;
  const height = Number(imgObj?.height) || 0;
  const data = imgObj?.data;
  if (!data || width < 12 || height < 12 || width > 4500 || height > 4500) return null;

  const pixelCount = width * height;
  const kind = Number(imgObj?.kind) || 0;
  const bytesPerRow1bpp = Math.ceil(width / 8);
  let rgba: Buffer;

  // pdfjs ImageKind: 1 = GRAYSCALE_1BPP (packed 1 bit/pixel in v5+), 2 = RGB_24BPP, 3 = RGBA_32BPP
  if (kind === 3 || data.length === pixelCount * 4) {
    rgba = Buffer.from(data.buffer, data.byteOffset, pixelCount * 4);
  } else if (kind === 2 || data.length === pixelCount * 3) {
    rgba = Buffer.allocUnsafe(pixelCount * 4);
    for (let i = 0, j = 0; i < pixelCount; i++, j += 3) {
      const k = i * 4;
      rgba[k] = data[j];
      rgba[k + 1] = data[j + 1];
      rgba[k + 2] = data[j + 2];
      rgba[k + 3] = 255;
    }
  } else if (kind === 1 && data.length >= bytesPerRow1bpp * height && data.length < pixelCount) {
    // Decode packed 1-bit-per-pixel bitmap (MSB-first per row)
    rgba = Buffer.allocUnsafe(pixelCount * 4);
    for (let y = 0; y < height; y++) {
      const rowByteStart = y * bytesPerRow1bpp;
      const outRowStart = y * width * 4;
      for (let x = 0; x < width; x++) {
        const byte = data[rowByteStart + (x >> 3)];
        const bit = (byte >> (7 - (x & 7))) & 1;
        const v = bit ? 255 : 0;
        const k = outRowStart + x * 4;
        rgba[k] = v;
        rgba[k + 1] = v;
        rgba[k + 2] = v;
        rgba[k + 3] = 255;
      }
    }
  } else if (kind === 1 || data.length === pixelCount) {
    rgba = Buffer.allocUnsafe(pixelCount * 4);
    for (let i = 0; i < pixelCount; i++) {
      const v = data[i];
      const k = i * 4;
      rgba[k] = v;
      rgba[k + 1] = v;
      rgba[k + 2] = v;
      rgba[k + 3] = 255;
    }
  } else {
    return null;
  }

  const stride = width * 4;
  const rawScanlines = Buffer.allocUnsafe((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    const rowStart = y * (stride + 1);
    rawScanlines[rowStart] = 0;
    rgba.copy(rawScanlines, rowStart + 1, y * stride, (y + 1) * stride);
  }

  const ihdr = Buffer.allocUnsafe(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const idat = deflateSync(rawScanlines, { level: 3 });
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const png = Buffer.concat([sig, pngChunk('IHDR', ihdr), pngChunk('IDAT', idat), pngChunk('IEND', Buffer.alloc(0))]);
  return `data:image/png;base64,${png.toString('base64')}`;
}

// Fast built-in ZIP entry reader (zero extra deps) for DOCX OOXML equations, VML media & ODT files
function readZipEntries(buffer: Buffer, filterFn: (name: string) => boolean): Map<string, Buffer> {
  const entries = new Map<string, Buffer>();
  let eocdOffset = -1;
  const minOffset = Math.max(0, buffer.length - 65557);
  for (let i = buffer.length - 22; i >= minOffset; i--) {
    if (buffer.readUInt32LE(i) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset === -1) return entries;

  const cdOffset = buffer.readUInt32LE(eocdOffset + 16);
  const totalEntries = buffer.readUInt16LE(eocdOffset + 10);
  let ptr = cdOffset;

  for (let idx = 0; idx < totalEntries && ptr + 46 <= buffer.length; idx++) {
    if (buffer.readUInt32LE(ptr) !== 0x02014b50) break;
    const method = buffer.readUInt16LE(ptr + 10);
    const compSize = buffer.readUInt32LE(ptr + 20);
    const fileNameLen = buffer.readUInt16LE(ptr + 28);
    const extraLen = buffer.readUInt16LE(ptr + 30);
    const commentLen = buffer.readUInt16LE(ptr + 32);
    const localHeaderOffset = buffer.readUInt32LE(ptr + 42);
    const name = buffer.toString('utf8', ptr + 46, ptr + 46 + fileNameLen);
    ptr += 46 + fileNameLen + extraLen + commentLen;

    if (!filterFn(name) || localHeaderOffset + 30 > buffer.length) continue;
    if (buffer.readUInt32LE(localHeaderOffset) !== 0x04034b50) continue;

    const lhNameLen = buffer.readUInt16LE(localHeaderOffset + 26);
    const lhExtraLen = buffer.readUInt16LE(localHeaderOffset + 28);
    const dataStart = localHeaderOffset + 30 + lhNameLen + lhExtraLen;
    const compData = buffer.subarray(dataStart, dataStart + compSize);

    try {
      if (method === 0) {
        entries.set(name, Buffer.from(compData));
      } else if (method === 8) {
        entries.set(name, inflateRawSync(compData));
      }
    } catch {
      // Skip malformed entry
    }
  }

  return entries;
}

function decodeXmlEntities(str: string): string {
  return str
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_m, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_m, h) => String.fromCodePoint(Number.parseInt(h, 16)));
}

function normalizeDriveImgSrc(src: string): string {
  const clean = String(src || '').trim().replace(/\s+/g, '');
  if (!clean) return '';
  const fileMatch = clean.match(/https?:\/\/drive\.google\.com\/file\/d\/([a-zA-Z0-9_-]+)/i);
  if (fileMatch) return `https://lh3.googleusercontent.com/d/${fileMatch[1]}`;
  const paramMatch = clean.match(/https?:\/\/drive\.google\.com\/(?:open|uc|thumbnail)\?[^"'\s]*\bid=([a-zA-Z0-9_-]+)/i);
  if (paramMatch) return `https://lh3.googleusercontent.com/d/${paramMatch[1]}`;
  return clean;
}

const SAFE_HTML_TAG_NAMES =
  'img|table|thead|tbody|tfoot|tr|th|td|caption|colgroup|col|p|br|b|strong|i|em|u|s|sub|sup|ul|ol|li|div|span|blockquote|pre|code|h[1-6]';

function normalizeSmartQuotes(str: string): string {
  return str
    .replace(/&ldquo;|&rdquo;|[\u201C\u201D\u201E]/g, '"')
    .replace(/&lsquo;|&rsquo;|[\u2018\u2019\u201A]/g, "'");
}

// Decode literal HTML / Google Apps Script generated image codes & table markup across DOCX, PDF, TXT, CSV, JSON
function decodeAppsScriptAndRichMarkup(rawInput: string): string {
  let out = String(rawInput || '');
  if (!out) return '';

  // 0. If Word split an escaped <img ...> tag or base64 URI across paragraphs/line-breaks, heal it before unescaping
  out = out.replace(/&lt;img\b((?:(?!&gt;)[\s\S]){0,500000})&gt;/gi, (_m, inner: string) => {
    const healed = normalizeSmartQuotes(inner)
      .replace(/<\/?(?:p|div|span)\b[^>]*>/gi, ' ')
      .replace(/<br\s*\/?>/gi, ' ')
      .replace(/&quot;/g, '"')
      .replace(/&#39;|&apos;/g, "'")
      .replace(/&amp;/g, '&');
    return `<img${healed}>`;
  });

  // 1. Unescape HTML-encoded safe markup tags pasted or escaped inside Word/PDF (e.g. &lt;img src=&quot;...&quot;&gt;, &lt;table&gt;)
  const escapedTagRe = new RegExp(`&lt;(\\/?(?:${SAFE_HTML_TAG_NAMES}))\\b((?:(?!&gt;)[\\s\\S])*?)&gt;`, 'gi');
  out = out.replace(escapedTagRe, (_m, tag: string, attrs: string) => {
    const cleanAttrs = normalizeSmartQuotes(attrs)
      .replace(/<\/?(?:span|font)\b[^>]*>/gi, '')
      .replace(/&quot;/g, '"')
      .replace(/&#39;|&apos;/g, "'")
      .replace(/&amp;/g, '&');
    return `<${tag}${cleanAttrs}>`;
  });

  // 1b. Unwrap <p>/<div> wrappers that only surround structural table boundary tags (happens when multi-line <table> is pasted into Word)
  out = out.replace(
    /<(?:p|div)\b[^>]*>\s*(<\/?(?:table|thead|tbody|tfoot|tr|caption|colgroup)\b[^>]*>)\s*<\/(?:p|div)>/gi,
    '$1'
  );

  // 2. Collapse accidental line wraps & smart quotes inside <img ...> tags (e.g., long wrapped base64 data URI)
  out = out.replace(/<img\b([^>]*)>/gi, (_m, attrs: string) => {
    const fixedAttrs = normalizeSmartQuotes(attrs)
      .replace(/\bsrc\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/i, (_sm, rawVal: string) => {
        const quoted = rawVal.startsWith('"') || rawVal.startsWith("'");
        const q = quoted ? rawVal[0] : '"';
        const inner = (quoted ? rawVal.slice(1, -1) : rawVal).replace(/[\r\n\s]+/g, '');
        return `src=${q}${normalizeDriveImgSrc(inner)}${q}`;
      });
    return `<img${fixedAttrs}>`;
  });

  // 3. Convert Markdown image syntax ![alt](url_or_data_uri) and Google Sheets =IMAGE("url") -> <img>
  out = out
    .replace(/!\[([^\]]*)\]\(([^)\s]+)\)/g, (_m, alt: string, url: string) => {
      const normUrl = normalizeDriveImgSrc(url);
      return `<img src="${normUrl}" alt="${escapeHtmlBasic(alt || 'Gambar Soal')}" />`;
    })
    .replace(/=IMAGE\(\s*["'\u201C\u201D]([^"'\u201C\u201D]+)["'\u201C\u201D](?:\s*,\s*\d+)*\s*\)/gi, (_m, url: string) => {
      const normUrl = normalizeDriveImgSrc(url);
      return normUrl ? `<img src="${normUrl}" alt="Gambar Soal" />` : '';
    });

  // 4. Convert Google Apps Script / CBT custom image shortcodes into <img>
  //    Supports [IMG]...[/IMG], [IMG=...], [GAMBAR]...[/GAMBAR], [GAMBAR:...], [IMAGE:...], {{IMG:...}}, [[IMG:...]], <gambar>...</gambar>
  out = out
    .replace(/\[(?:IMG|GAMBAR|IMAGE)\]([\s\S]*?)\[\/(?:IMG|GAMBAR|IMAGE)\]/gi, (_m, src: string) => {
      const s = normalizeDriveImgSrc(src);
      return s ? `<img src="${s}" alt="Gambar Soal" />` : '';
    })
    .replace(/\[(?:IMG|GAMBAR|IMAGE)\s*[=:]\s*([^\]]+)\]/gi, (_m, src: string) => {
      const s = normalizeDriveImgSrc(src);
      return s ? `<img src="${s}" alt="Gambar Soal" />` : '';
    })
    .replace(/\{\{(?:IMG|GAMBAR|IMAGE)\s*:\s*([^}]+)\}\}/gi, (_m, src: string) => {
      const s = normalizeDriveImgSrc(src);
      return s ? `<img src="${s}" alt="Gambar Soal" />` : '';
    })
    .replace(/\[\[(?:IMG|GAMBAR|IMAGE)\s*:\s*([^\]]+)\]\]/gi, (_m, src: string) => {
      const s = normalizeDriveImgSrc(src);
      return s ? `<img src="${s}" alt="Gambar Soal" />` : '';
    })
    .replace(/<gambar\b[^>]*>([\s\S]*?)<\/gambar>/gi, (_m, src: string) => {
      const s = normalizeDriveImgSrc(src);
      return s ? `<img src="${s}" alt="Gambar Soal" />` : '';
    });

  // 5. Convert bare data:image/...;base64,... or bare Google Drive image URLs (outside existing HTML attributes) into <img>
  out = out.replace(
    /(^|[\s(>])((?:data:image\/(?:png|jpe?g|gif|webp|bmp|svg\+xml)(?:;[a-z0-9=_-]+)*;base64,[A-Za-z0-9+/=_-]{16,}|https?:\/\/(?:drive\.google\.com\/(?:file\/d\/[a-zA-Z0-9_-]+[^\s<"')]*|(?:open|uc|thumbnail)\?[^\s<"')]*\bid=[a-zA-Z0-9_-]+[^\s<"')]*)|lh3\.googleusercontent\.com\/d\/[a-zA-Z0-9_-]+[^\s<"')]*)))/gi,
    (full, prefix: string, url: string) => {
      if (prefix === '(' && out.includes(`](${url})`)) return full;
      const normUrl = normalizeDriveImgSrc(url);
      return `${prefix}<img src="${normUrl}" alt="Gambar Soal" />`;
    }
  );

  return out;
}

// Preserve valid Apps Script HTML tags (<img>, <table>, <b>, etc.) while escaping stray angle brackets in plain text
function escapePlainTextPreservingRichTags(line: string): string {
  const tagTokenRe = new RegExp(`<(\\/?(?:${SAFE_HTML_TAG_NAMES})(?:\\s[^>]*)?)>`, 'gi');
  let out = '';
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = tagTokenRe.exec(line)) !== null) {
    if (m.index > last) {
      out += escapeHtmlBasic(line.slice(last, m.index));
    }
    out += m[0];
    last = tagTokenRe.lastIndex;
  }
  if (last < line.length) {
    out += escapeHtmlBasic(line.slice(last));
  }
  return out;
}

// Convert Markdown / Pipe tables in plain text lines into clean HTML <table> blocks
function convertPipeTablesToHtml(lines: string[]): string[] {
  const out: string[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i].trim();
    // Look ahead: header row with "|" followed by separator row "| --- | --- |"
    if (
      line.includes('|') &&
      i + 1 < lines.length &&
      /^\|?(?:\s*:?-{2,}:?\s*\|)+\s*:?-{0,}:?\s*$/.test(lines[i + 1].trim())
    ) {
      const parseCells = (rowStr: string) =>
        rowStr
          .replace(/^\|/, '')
          .replace(/\|$/, '')
          .split('|')
          .map((c) => c.trim());

      const headers = parseCells(lines[i]);
      const rows: string[][] = [];
      let j = i + 2;
      while (j < lines.length && lines[j].includes('|') && lines[j].trim()) {
        rows.push(parseCells(lines[j]));
        j++;
      }

      const thead = `<thead><tr>${headers.map((h) => `<th>${escapePlainTextPreservingRichTags(h)}</th>`).join('')}</tr></thead>`;
      const tbody = `<tbody>${rows
        .map((r) => `<tr>${r.map((c) => `<td>${escapePlainTextPreservingRichTags(c)}</td>`).join('')}</tr>`)
        .join('')}</tbody>`;
      out.push(`<table>${thead}${tbody}</table>`);
      i = j;
      continue;
    }
    out.push(lines[i]);
    i++;
  }
  return out;
}

// Collapse multi-line <table>...</table> blocks in plain text/PDF lines into unified HTML blocks before block splitting
function extractPlainTextBlocksPreservingMarkup(rawInput: string): string[] {
  const decoded = decodeAppsScriptAndRichMarkup(rawInput).replace(/\r\n/g, '\n');

  // If the text contains HTML tables or block HTML tags from Apps Script, unify multi-line <table> blocks first
  const rawLines = decoded.split('\n');
  const mergedLines: string[] = [];
  let inHtmlTable = 0;
  let tableBuf: string[] = [];

  for (const rawLine of rawLines) {
    const trimmed = rawLine.trim();
    if (!trimmed) continue;

    const openMatches = (trimmed.match(/<table\b/gi) || []).length;
    const closeMatches = (trimmed.match(/<\/table>/gi) || []).length;

    if (inHtmlTable > 0 || openMatches > 0) {
      tableBuf.push(trimmed);
      inHtmlTable += openMatches - closeMatches;
      if (inHtmlTable <= 0) {
        inHtmlTable = 0;
        mergedLines.push(tableBuf.join(' '));
        tableBuf = [];
      }
      continue;
    }
    mergedLines.push(trimmed);
  }
  if (tableBuf.length > 0) {
    mergedLines.push(tableBuf.join(' '));
  }

  const withPipeTables = convertPipeTablesToHtml(mergedLines);
  const blocks: string[] = [];

  for (const item of withPipeTables) {
    if (/^<table\b/i.test(item)) {
      blocks.push(item);
      continue;
    }
    // Split if the line contains explicit <br> separators from Apps Script code
    const subParts = item.split(/<br\s*\/?>/gi).map((s) => s.trim()).filter(Boolean);
    for (const part of subParts) {
      blocks.push(escapePlainTextPreservingRichTags(part));
    }
  }

  return blocks;
}

// Lightweight recursive converter for Word OOXML math (<m:oMath>) -> clean LaTeX
function extractXmlChildContent(xml: string, tagName: string): string {
  const re = new RegExp(`<${tagName}\\b[^>]*>([\\s\\S]*?)</${tagName}>`, 'i');
  const m = xml.match(re);
  return m ? m[1] : '';
}

function ommlFragmentToLatex(xml: string): string {
  let out = xml;
  for (let pass = 0; pass < 8; pass++) {
    let changed = false;

    out = out.replace(/<m:f\b[^>]*>((?:(?!<m:f\b)[\s\S])*?)<\/m:f>/gi, (_m, inner: string) => {
      changed = true;
      const num = ommlFragmentToLatex(extractXmlChildContent(inner, 'm:num')).trim();
      const den = ommlFragmentToLatex(extractXmlChildContent(inner, 'm:den')).trim();
      return `\\frac{${num}}{${den}}`;
    });

    out = out.replace(/<m:sSup\b[^>]*>((?:(?!<m:sSup\b)[\s\S])*?)<\/m:sSup>/gi, (_m, inner: string) => {
      changed = true;
      const base = ommlFragmentToLatex(extractXmlChildContent(inner, 'm:e')).trim();
      const sup = ommlFragmentToLatex(extractXmlChildContent(inner, 'm:sup')).trim();
      return `${base}^{${sup}}`;
    });

    out = out.replace(/<m:sSub\b[^>]*>((?:(?!<m:sSub\b)[\s\S])*?)<\/m:sSub>/gi, (_m, inner: string) => {
      changed = true;
      const base = ommlFragmentToLatex(extractXmlChildContent(inner, 'm:e')).trim();
      const sub = ommlFragmentToLatex(extractXmlChildContent(inner, 'm:sub')).trim();
      return `${base}_{${sub}}`;
    });

    out = out.replace(/<m:sSubSup\b[^>]*>((?:(?!<m:sSubSup\b)[\s\S])*?)<\/m:sSubSup>/gi, (_m, inner: string) => {
      changed = true;
      const base = ommlFragmentToLatex(extractXmlChildContent(inner, 'm:e')).trim();
      const sub = ommlFragmentToLatex(extractXmlChildContent(inner, 'm:sub')).trim();
      const sup = ommlFragmentToLatex(extractXmlChildContent(inner, 'm:sup')).trim();
      return `${base}_{${sub}}^{${sup}}`;
    });

    out = out.replace(/<m:rad\b[^>]*>((?:(?!<m:rad\b)[\s\S])*?)<\/m:rad>/gi, (_m, inner: string) => {
      changed = true;
      const deg = ommlFragmentToLatex(extractXmlChildContent(inner, 'm:deg')).trim();
      const base = ommlFragmentToLatex(extractXmlChildContent(inner, 'm:e')).trim();
      return deg ? `\\sqrt[${deg}]{${base}}` : `\\sqrt{${base}}`;
    });

    out = out.replace(/<m:d\b[^>]*>((?:(?!<m:d\b)[\s\S])*?)<\/m:d>/gi, (_m, inner: string) => {
      changed = true;
      const begMatch = inner.match(/<m:begChr[^>]*m:val="([^"]*)"/i);
      const endMatch = inner.match(/<m:endChr[^>]*m:val="([^"]*)"/i);
      const beg = begMatch ? decodeXmlEntities(begMatch[1]) : '(';
      const end = endMatch ? decodeXmlEntities(endMatch[1]) : ')';
      const body = ommlFragmentToLatex(extractXmlChildContent(inner, 'm:e') || inner).trim();
      return `${beg}${body}${end}`;
    });

    if (!changed) break;
  }

  return decodeXmlEntities(
    out
      .replace(/<[^>]+>/g, '')
      .replace(/×/g, '\\times ')
      .replace(/÷/g, '\\div ')
      .replace(/≤/g, '\\le ')
      .replace(/≥/g, '\\ge ')
      .replace(/≠/g, '\\ne ')
      .replace(/±/g, '\\pm ')
      .replace(/∑/g, '\\sum ')
      .replace(/∫/g, '\\int ')
      .replace(/∞/g, '\\infty ')
      .replace(/π/g, '\\pi ')
      .replace(/α/g, '\\alpha ')
      .replace(/β/g, '\\beta ')
      .replace(/θ/g, '\\theta ')
      .replace(/\s+/g, ' ')
      .trim()
  );
}

// Extract both OOXML math (<m:oMath>) AND any legacy VML <v:imagedata> / missed media images in DOCX
function extractDocxExtras(
  buffer: Buffer,
  mammothHtml: string
): {
  ommlAnnotations: Array<{ anchor: string; latexList: string[] }>;
  extraImages: Array<{ anchor: string; imgTag: string }>;
} {
  const entries = readZipEntries(
    buffer,
    (name) =>
      name === 'word/document.xml' ||
      name === 'word/_rels/document.xml.rels' ||
      name.startsWith('word/media/')
  );
  const docBuf = entries.get('word/document.xml');
  if (!docBuf) return { ommlAnnotations: [], extraImages: [] };

  const xml = docBuf.toString('utf8');
  const ommlAnnotations: Array<{ anchor: string; latexList: string[] }> = [];
  const extraImages: Array<{ anchor: string; imgTag: string }> = [];

  if (xml.includes('<m:oMath')) {
    for (const pm of xml.matchAll(/<w:p\b[^>]*>([\s\S]*?)<\/w:p>/gi)) {
      const pXml = pm[1];
      if (!pXml.includes('<m:oMath')) continue;
      const latexList: string[] = [];
      const stripped = pXml
        .replace(/<m:oMathPara\b[^>]*>[\s\S]*?<\/m:oMathPara>/gi, (m) => {
          const inner = m.match(/<m:oMath\b[^>]*>([\s\S]*?)<\/m:oMath>/i);
          const tex = ommlFragmentToLatex(inner ? inner[1] : m);
          if (tex) latexList.push(`$$${tex}$$`);
          return ' ';
        })
        .replace(/<m:oMath\b[^>]*>([\s\S]*?)<\/m:oMath>/gi, (_m, inner: string) => {
          const tex = ommlFragmentToLatex(inner);
          if (tex) latexList.push(`$${tex}$`);
          return ' ';
        });
      if (!latexList.length) continue;
      const anchor = decodeXmlEntities(stripped.replace(/<[^>]+>/g, ''))
        .replace(/\s+/g, ' ')
        .trim();
      ommlAnnotations.push({ anchor, latexList });
    }
  }

  // Recover any legacy VML <v:imagedata r:id="..."/> or <a:blip r:embed="..."> images mammoth omitted
  const relsBuf = entries.get('word/_rels/document.xml.rels');
  if (relsBuf && (xml.includes('<v:imagedata') || xml.includes('<w:txbxContent'))) {
    const relsXml = relsBuf.toString('utf8');
    const relMap = new Map<string, string>();
    for (const rm of relsXml.matchAll(/<Relationship\b[^>]*Id="([^"]+)"[^>]*Target="([^"]+)"/gi)) {
      relMap.set(rm[1], rm[2]);
    }
    for (const pm of xml.matchAll(/<w:p\b[^>]*>([\s\S]*?)<\/w:p>/gi)) {
      const pXml = pm[1];
      const ridMatches = [
        ...pXml.matchAll(/<v:imagedata\b[^>]*r:(?:id|pict)="([^"]+)"/gi),
        ...pXml.matchAll(/<a:blip\b[^>]*r:embed="([^"]+)"/gi),
      ];
      if (!ridMatches.length) continue;
      const anchor = decodeXmlEntities(pXml.replace(/<[^>]+>/g, ''))
        .replace(/\s+/g, ' ')
        .trim();
      for (const rm of ridMatches) {
        const target = relMap.get(rm[1]);
        if (!target) continue;
        const zipPath = target.startsWith('/') ? target.slice(1) : `word/${target.replace(/^\.\//, '')}`;
        const mediaBuf = entries.get(zipPath);
        if (!mediaBuf) continue;
        const ext = zipPath.split('.').pop()?.toLowerCase() || '';
        if (!['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp'].includes(ext)) continue;
        const b64 = mediaBuf.toString('base64');
        // Skip if mammoth already embedded this exact image
        if (mammothHtml.includes(b64.slice(0, 64))) continue;
        const mime = ext === 'jpg' ? 'image/jpeg' : `image/${ext}`;
        extraImages.push({
          anchor,
          imgTag: `<img src="data:${mime};base64,${b64}" alt="Gambar DOCX" />`,
        });
      }
    }
  }

  return { ommlAnnotations, extraImages };
}

function stripTags(html: string): string {
  return html
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|tr|h[1-6])>/gi, '\n')
    .replace(/<t[dh][^>]*>/gi, ' | ')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .trim();
}

function escapeHtmlBasic(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function parseCSVLine(line: string, delimiterHint?: string): string[] {
  const out: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (c === '"' && line[i + 1] === '"' && inQuotes) {
      cur += '"';
      i++;
    } else if (c === '"') {
      inQuotes = !inQuotes;
    } else if (
      !inQuotes &&
      (delimiterHint ? c === delimiterHint : c === ',' || c === ';' || c === '\t')
    ) {
      out.push(cur);
      cur = '';
    } else {
      cur += c;
    }
  }
  out.push(cur);
  return out;
}

function normalizeTipe(raw: string, fallback: QuestionType): QuestionType {
  const s = raw.trim().toLowerCase();
  if (!s) return fallback;
  if (s.includes('komplek')) return 'PG_Komplek';
  if (s === 'bs' || s.includes('benar')) return 'BS';
  if (s.includes('uraian') || s.includes('essay') || s.includes('isian')) return 'Uraian Singkat';
  if (s === 'pg' || s.includes('pilihan')) return 'PG';
  return fallback;
}

// Convert Word / Google Docs / LibreOffice automatic <ol> lists into explicit numbered/lettered <p> elements
function normalizeHtmlOrderedLists(html: string): string {
  if (!/<ol\b/i.test(html)) return html;

  let out = html;
  const innermostOlRe = /<ol([^>]*)>((?:(?!<ol\b)[\s\S])*?)<\/ol>/gi;

  for (let pass = 0; pass < 5 && /<ol\b/i.test(out); pass++) {
    let changed = false;
    out = out.replace(innermostOlRe, (_full, attrs: string, inner: string) => {
      changed = true;
      const isAlpha =
        /type\s*=\s*["']?[aA]["']?/i.test(attrs) ||
        /list-style(?:-type)?\s*:\s*(?:upper|lower)-alpha/i.test(attrs);
      const startMatch = attrs.match(/start\s*=\s*["']?(\d+)["']?/i);
      let idx = startMatch ? Math.max(0, Number(startMatch[1]) - 1) : 0;

      return inner.replace(/<li[^>]*>([\s\S]*?)<\/li>/gi, (_m, liInner: string) => {
        idx++;
        const clean = liInner.trim();
        const plain = stripTags(clean);
        if (
          /^(?:(?:soal|no\.?)\s*)?\d+\s*[.)\]:]/i.test(plain) ||
          /^\(?[A-Da-d]\s*[.)\]]/.test(plain)
        ) {
          return `<p>${clean}</p>`;
        }
        if (isAlpha && idx >= 1 && idx <= 4) {
          const letter = String.fromCharCode(64 + idx);
          return `<p>${letter}. ${clean}</p>`;
        }
        return `<p>${idx}. ${clean}</p>`;
      });
    });
    if (!changed) break;
  }

  return out;
}

function multiplyMatrix(m1: number[], m2: number[]): number[] {
  return [
    m1[0] * m2[0] + m1[2] * m2[1],
    m1[1] * m2[0] + m1[3] * m2[1],
    m1[0] * m2[2] + m1[2] * m2[3],
    m1[1] * m2[2] + m1[3] * m2[3],
    m1[0] * m2[4] + m1[2] * m2[5] + m1[4],
    m1[1] * m2[4] + m1[3] * m2[5] + m1[5],
  ];
}

async function extractPdfExact(buffer: Buffer): Promise<{
  text: string;
  html: string;
  blocks: string[];
}> {
  const pdfjs = await getPdfjs();
  const loadingTask = pdfjs.getDocument({
    data: new Uint8Array(buffer),
    useSystemFonts: true,
    disableFontFace: true,
    isOffscreenCanvasSupported: false,
    isImageDecoderSupported: false,
    verbosity: 0,
  } as Parameters<typeof pdfjs.getDocument>[0]);
  const doc = await loadingTask.promise;
  const OPS = pdfjs.OPS;

  const pageIndexes = Array.from({ length: doc.numPages }, (_, i) => i + 1);
  const pageResults = await Promise.all(
    pageIndexes.map(async (p) => {
      const page = await doc.getPage(p);
      const [content, opList] = await Promise.all([
        page.getTextContent(),
        page.getOperatorList().catch(() => null),
      ]);

      const positionedLines: Array<{ y: number; text: string }> = [];
      let currentLine = '';
      let lastY: number | null = null;
      let lineY: number | null = null;

      for (const item of content.items) {
        if (!('str' in item)) continue;
        const str = item.str;
        const y = Array.isArray(item.transform) ? item.transform[5] : null;
        if (lastY !== null && y !== null && Math.abs(y - lastY) > 4) {
          if (currentLine.trim()) {
            positionedLines.push({ y: lineY ?? lastY, text: currentLine.trimEnd() });
          }
          currentLine = str;
          lineY = y;
        } else {
          if (lineY === null && y !== null) lineY = y;
          currentLine +=
            (currentLine && str && !currentLine.endsWith(' ') && !str.startsWith(' ') ? ' ' : '') + str;
        }
        if (y !== null) lastY = y;
        if ('hasEOL' in item && item.hasEOL) {
          if (currentLine.trim()) {
            positionedLines.push({ y: lineY ?? lastY ?? 0, text: currentLine.trimEnd() });
          }
          currentLine = '';
          lastY = null;
          lineY = null;
        }
      }
      if (currentLine.trim()) {
        positionedLines.push({ y: lineY ?? lastY ?? 0, text: currentLine.trimEnd() });
      }

      const positionedImages: Array<{ y: number; imgTag: string }> = [];
      if (opList) {
        let ctm = [1, 0, 0, 1, 0, 0];
        const stack: number[][] = [];
        const seenNames = new Set<string>();

        const resolvePdfObj = (name: string) => {
          const resolvePool = (pool: typeof page.objs) =>
            new Promise<{ width?: number; height?: number; kind?: number; data?: Uint8Array } | null>(
              (resolve) => {
                const timer = setTimeout(() => resolve(null), 400);
                try {
                  pool.get(name, (resolved: unknown) => {
                    clearTimeout(timer);
                    resolve(
                      (resolved as { width?: number; height?: number; kind?: number; data?: Uint8Array }) ||
                        null
                    );
                  });
                } catch {
                  clearTimeout(timer);
                  resolve(null);
                }
              }
            );
          return Promise.resolve().then(async () => {
            if (page.objs.has(name)) return resolvePool(page.objs);
            if (page.commonObjs.has(name)) return resolvePool(page.commonObjs);
            return resolvePool(page.objs);
          });
        };

        for (let i = 0; i < opList.fnArray.length && positionedImages.length < 24; i++) {
          const fn = opList.fnArray[i];
          const args = opList.argsArray[i];

          if (fn === OPS.save) {
            stack.push([...ctm]);
          } else if (fn === OPS.restore) {
            ctm = stack.pop() || [1, 0, 0, 1, 0, 0];
          } else if (fn === OPS.transform && Array.isArray(args) && args.length >= 6) {
            ctm = multiplyMatrix(ctm, args as number[]);
          } else if (
            (fn === OPS.paintImageXObject ||
              fn === OPS.paintImageMaskXObject ||
              fn === OPS.paintImageXObjectRepeat) &&
            args?.[0]
          ) {
            const name = String(args[0]);
            if (seenNames.has(name)) continue;
            seenNames.add(name);
            const imgY = ctm[5] + Math.max(0, ctm[3]) * 0.5;
            try {
              const imgObj = await resolvePdfObj(name);
              if (imgObj) {
                const dataUrl = encodePdfImageToPngDataUrl(imgObj);
                if (dataUrl) {
                  positionedImages.push({
                    y: imgY,
                    imgTag: `<img src="${dataUrl}" alt="Gambar PDF halaman ${p}" />`,
                  });
                }
              }
            } catch {
              // Ignore unsupported image encodings
            }
          } else if (
            (fn === OPS.paintInlineImageXObject || fn === OPS.paintInlineImageXObjectGroup) &&
            args?.[0]
          ) {
            const imgY = ctm[5] + Math.max(0, ctm[3]) * 0.5;
            const dataUrl = encodePdfImageToPngDataUrl(
              args[0] as { width?: number; height?: number; kind?: number; data?: Uint8Array }
            );
            if (dataUrl) {
              positionedImages.push({
                y: imgY,
                imgTag: `<img src="${dataUrl}" alt="Gambar PDF halaman ${p}" />`,
              });
            }
          }
        }
      }

      // Check if text lines contain Apps Script multi-line <table> or <img ...> code
      const orderedLines = positionedLines.map((l, idx) => ({ ...l, idx }));
      const joinedPageText = orderedLines.map((l) => l.text).join('\n');
      const hasMarkupCode = /<(?:img|table)\b|&lt;(?:img|table)|\[(?:IMG|GAMBAR)/i.test(joinedPageText);

      const mergedItems: Array<{ y: number; order: number; kind: 'text' | 'img'; value: string }> = [];
      if (hasMarkupCode) {
        // Group multi-line <table>...</table> and broken <img> tags while keeping the starting line's true PDF Y coordinate
        const groupedLines: Array<{ y: number; text: string }> = [];
        let tableDepth = 0;
        let tableBuf: string[] = [];
        let tableStartY = 0;

        for (const l of orderedLines) {
          const decodedLine = decodeAppsScriptAndRichMarkup(l.text).trim();
          if (!decodedLine) continue;
          const opens = (decodedLine.match(/<table\b/gi) || []).length;
          const closes = (decodedLine.match(/<\/table>/gi) || []).length;
          if (tableDepth > 0 || opens > 0) {
            if (tableDepth === 0) tableStartY = l.y;
            tableBuf.push(decodedLine);
            tableDepth += opens - closes;
            if (tableDepth <= 0) {
              tableDepth = 0;
              groupedLines.push({ y: tableStartY, text: tableBuf.join(' ') });
              tableBuf = [];
            }
          } else {
            groupedLines.push({ y: l.y, text: decodedLine });
          }
        }
        if (tableBuf.length > 0) {
          groupedLines.push({ y: tableStartY, text: tableBuf.join(' ') });
        }

        let orderSeq = 0;
        for (const gl of groupedLines) {
          const blocks = extractPlainTextBlocksPreservingMarkup(gl.text);
          for (const blk of blocks) {
            mergedItems.push({ y: gl.y, order: orderSeq++, kind: 'text', value: blk });
          }
        }
        positionedImages.forEach((img, idx) =>
          mergedItems.push({ y: img.y, order: 10000 + idx, kind: 'img', value: img.imgTag })
        );
        mergedItems.sort((a, b) => (Math.abs(b.y - a.y) > 2 ? b.y - a.y : a.order - b.order));
      } else {
        orderedLines.forEach((l, idx) =>
          mergedItems.push({ y: l.y, order: idx, kind: 'text', value: l.text })
        );
        positionedImages.forEach((img, idx) =>
          mergedItems.push({ y: img.y, order: 10000 + idx, kind: 'img', value: img.imgTag })
        );
        mergedItems.sort((a, b) => (Math.abs(b.y - a.y) > 2 ? b.y - a.y : a.order - b.order));
      }

      return { pageNum: p, positionedLines, hasMarkupCode, mergedItems };
    })
  );

  const pageBlocks: string[] = [];
  const pageHtmlChunks: string[] = [];
  const plainPages: string[] = [];

  for (const pr of pageResults) {
    const pgText = pr.positionedLines.map((l) => l.text).join('\n');
    plainPages.push(pgText);

    const htmlParts: string[] = [];
    for (const item of pr.mergedItems) {
      if (item.kind === 'img') {
        pageBlocks.push(item.value);
        htmlParts.push(`<div class="my-2">${item.value}</div>`);
      } else if (pr.hasMarkupCode) {
        const cleanBlk = item.value.trim();
        if (cleanBlk) {
          pageBlocks.push(cleanBlk);
          htmlParts.push(cleanBlk.startsWith('<table') ? cleanBlk : `<p>${cleanBlk}</p>`);
        }
      } else {
        const escaped = escapeHtmlBasic(item.value.trim());
        if (escaped) {
          pageBlocks.push(escaped);
          htmlParts.push(`<p>${escaped}</p>`);
        }
      }
    }

    pageHtmlChunks.push(
      `<div class="doc-page mb-4"><div class="text-xs font-semibold text-slate-400 mb-1">Halaman ${pr.pageNum}</div>${htmlParts.join('')}</div>`
    );
  }

  return {
    text: plainPages.join('\n\n').trim(),
    html: pageHtmlChunks.join(''),
    blocks: pageBlocks,
  };
}

// Windows-1256 Arabic decoding table for bytes 0x80..0xFF in legacy RTF files
const WIN1256_EXTRA: Record<number, string> = {
  0x80: '€', 0x81: 'پ', 0x82: '‚', 0x83: 'ƒ', 0x84: '„', 0x85: '…', 0x86: '†', 0x87: '‡',
  0x88: 'ˆ', 0x89: '‰', 0x8a: 'ٹ', 0x8b: '‹', 0x8c: 'Œ', 0x8d: 'چ', 0x8e: 'ژ', 0x8f: 'ڈ',
  0x90: 'گ', 0x91: '‘', 0x92: '’', 0x93: '“', 0x94: '”', 0x95: '•', 0x96: '–', 0x97: '—',
  0x98: 'ک', 0x99: '™', 0x9a: 'ڑ', 0x9b: '›', 0x9c: 'œ', 0x9d: '\u200C', 0x9e: '\u200D', 0x9f: 'ں',
  0xa0: '\u00A0', 0xa1: '،', 0xa2: '¢', 0xa3: '£', 0xa4: '¤', 0xa5: '¥', 0xa6: '¦', 0xa7: '§',
  0xa8: '¨', 0xa9: '©', 0xaa: 'ھ', 0xab: '«', 0xac: '¬', 0xad: '\u00AD', 0xae: '®', 0xaf: '¯',
  0xb0: '°', 0xb1: '±', 0xb2: '²', 0xb3: '³', 0xb4: '´', 0xb5: 'µ', 0xb6: '¶', 0xb7: '·',
  0xb8: '¸', 0xb9: '¹', 0xba: '؛', 0xbb: '»', 0xbc: '¼', 0xbd: '½', 0xbe: '¾', 0xbf: '؟',
  0xc0: 'ہ', 0xc1: 'ء', 0xc2: 'آ', 0xc3: 'أ', 0xc4: 'ؤ', 0xc5: 'إ', 0xc6: 'ئ', 0xc7: 'ا',
  0xc8: 'ب', 0xc9: 'ة', 0xca: 'ت', 0xcb: 'ث', 0xcc: 'ج', 0xcd: 'ح', 0xce: 'خ', 0xcf: 'د',
  0xd0: 'ذ', 0xd1: 'ر', 0xd2: 'ز', 0xd3: 'س', 0xd4: 'ش', 0xd5: 'ص', 0xd6: 'ض', 0xd7: '×',
  0xd8: 'ط', 0xd9: 'ظ', 0xda: 'ع', 0xdb: 'غ', 0xdc: 'ـ', 0xdd: 'ف', 0xde: 'ق', 0xdf: 'ك',
  0xe0: 'à', 0xe1: 'ل', 0xe2: 'â', 0xe3: 'م', 0xe4: 'ن', 0xe5: 'ه', 0xe6: 'و', 0xe7: 'ç',
  0xe8: 'è', 0xe9: 'é', 0xea: 'ê', 0xeb: 'ë', 0xec: 'ى', 0xed: 'ي', 0xee: 'î', 0xef: 'ï',
  0xf0: 'ً', 0xf1: 'ٌ', 0xf2: 'ٍ', 0xf3: 'َ', 0xf4: 'ُ', 0xf5: 'ِ', 0xf6: 'ّ', 0xf7: '÷',
  0xf8: 'ْ', 0xf9: 'ù', 0xfa: 'û', 0xfb: 'ü', 0xfc: '\u200E', 0xfd: '\u200F', 0xfe: 'ے',
};

function extractRtfExact(buffer: Buffer): { text: string; htmlBlocks: string[] } {
  const src = buffer.toString('latin1');
  const isArabicCodepage = /\\ansicpg1256\b|\\fcharset178\b/i.test(src.slice(0, 4000));
  const outParts: Array<{ kind: 'text' | 'img'; value: string }> = [];
  let textBuf = '';

  const flushText = () => {
    if (textBuf) {
      outParts.push({ kind: 'text', value: textBuf });
      textBuf = '';
    }
  };

  let depth = 0;
  let skipGroupDepth = -1;
  let pictGroupDepth = -1;
  let pictMime = '';
  let pictHex = '';

  const skipDestinations = new Set([
    'fonttbl',
    'colortbl',
    'stylesheet',
    'info',
    'object',
    'header',
    'footer',
    'headerl',
    'headerr',
    'headerf',
    'footerl',
    'footerr',
    'footerf',
  ]);

  let ucSkip = 1;
  const ucStack: number[] = [];

  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (ch === '{') {
      depth++;
      ucStack.push(ucSkip);
      continue;
    }
    if (ch === '}') {
      if (pictGroupDepth === depth) {
        if ((pictMime === 'image/png' || pictMime === 'image/jpeg') && pictHex.length > 32) {
          const cleanHex = pictHex.replace(/[^0-9a-fA-F]/g, '');
          if (cleanHex.length >= 32) {
            const b64 = Buffer.from(cleanHex, 'hex').toString('base64');
            flushText();
            outParts.push({ kind: 'img', value: `<img src="data:${pictMime};base64,${b64}" alt="Gambar RTF" />` });
          }
        }
        pictGroupDepth = -1;
        pictMime = '';
        pictHex = '';
      }
      if (skipGroupDepth === depth) skipGroupDepth = -1;
      depth--;
      ucSkip = ucStack.pop() ?? 1;
      continue;
    }
    if (skipGroupDepth !== -1 && depth >= skipGroupDepth) continue;
    if (ch === '\r' || ch === '\n') continue;

    if (pictGroupDepth !== -1 && depth >= pictGroupDepth) {
      if (ch === '\\') {
        const ctrlMatch = src.slice(i + 1).match(/^([a-zA-Z]+)(-?\d+)? ?/);
        if (ctrlMatch) {
          const word = ctrlMatch[1];
          i += ctrlMatch[0].length;
          if (word === 'pngblip') pictMime = 'image/png';
          else if (word === 'jpegblip') pictMime = 'image/jpeg';
          continue;
        }
        i++;
        continue;
      }
      if (/[0-9a-fA-F]/.test(ch)) {
        pictHex += ch;
      }
      continue;
    }

    if (ch === '\\') {
      const next = src[i + 1] || '';
      if (next === '\\' || next === '{' || next === '}') {
        textBuf += next;
        i++;
        continue;
      }
      if (next === "'") {
        const hex = src.slice(i + 2, i + 4);
        const code = Number.parseInt(hex, 16);
        if (!Number.isNaN(code)) {
          textBuf += isArabicCodepage && WIN1256_EXTRA[code] ? WIN1256_EXTRA[code] : String.fromCharCode(code);
        }
        i += 3;
        continue;
      }
      if (next === '*') {
        skipGroupDepth = depth;
        i++;
        continue;
      }
      const ctrlMatch = src.slice(i + 1).match(/^([a-zA-Z]+)(-?\d+)? ?/);
      if (ctrlMatch) {
        const word = ctrlMatch[1];
        const param = ctrlMatch[2];
        i += ctrlMatch[0].length;
        if (word === 'pict') {
          pictGroupDepth = depth;
          pictMime = '';
          pictHex = '';
        } else if (skipDestinations.has(word)) {
          skipGroupDepth = depth;
        } else if (word === 'par' || word === 'line' || word === 'row') {
          textBuf += '\n';
        } else if (word === 'tab' || word === 'cell') {
          textBuf += ' ';
        } else if (word === 'uc' && param !== undefined) {
          ucSkip = Math.max(0, Number(param) || 0);
        } else if (word === 'u' && param !== undefined) {
          let code = Number(param);
          if (code < 0) code += 65536;
          textBuf += String.fromCharCode(code);
          let skipped = 0;
          while (skipped < ucSkip && i + 1 < src.length) {
            if (src[i + 1] === '\\' && src[i + 2] === "'") {
              i += 4;
            } else {
              i++;
            }
            skipped++;
          }
        }
        continue;
      }
      i++;
      continue;
    }
    textBuf += ch;
  }

  flushText();

  const htmlBlocks: string[] = [];
  const plainChunks: string[] = [];
  for (const part of outParts) {
    if (part.kind === 'img') {
      htmlBlocks.push(part.value);
    } else {
      plainChunks.push(part.value);
      htmlBlocks.push(...extractPlainTextBlocksPreservingMarkup(part.value));
    }
  }

  return {
    text: plainChunks.join('\n').replace(/\n{3,}/g, '\n\n').trim(),
    htmlBlocks,
  };
}

function extractOdtExact(buffer: Buffer): { text: string; html: string } {
  const entries = readZipEntries(buffer, (name) => name === 'content.xml' || name.startsWith('Pictures/'));
  const contentBuf = entries.get('content.xml');
  if (!contentBuf) {
    return { text: '', html: '' };
  }

  let xml = contentBuf.toString('utf8');
  const bodyMatch = xml.match(/<office:text\b[^>]*>([\s\S]*?)<\/office:text>/i);
  if (bodyMatch) xml = bodyMatch[1];

  xml = xml.replace(/<draw:image[^>]*xlink:href="([^"]+)"[^>]*\/?>/gi, (_m, href: string) => {
    const picBuf = entries.get(href) || entries.get(href.replace(/^\.\//, ''));
    if (!picBuf) return '';
    const ext = href.split('.').pop()?.toLowerCase() || 'png';
    const mime =
      ext === 'jpg' || ext === 'jpeg'
        ? 'image/jpeg'
        : ext === 'gif'
        ? 'image/gif'
        : ext === 'webp'
        ? 'image/webp'
        : 'image/png';
    return `<img src="data:${mime};base64,${picBuf.toString('base64')}" alt="Gambar ODT" />`;
  });

  const html = decodeAppsScriptAndRichMarkup(
    xml
      .replace(/<text:line-break\s*\/?>/gi, '<br />')
      .replace(/<text:s(?:\s+text:c="(\d+)")?\s*\/?>/gi, (_m, c) => ' '.repeat(Math.min(8, Number(c) || 1)))
      .replace(/<text:tab\s*\/?>/gi, ' ')
      .replace(/<text:h\b[^>]*>/gi, '<h3>')
      .replace(/<\/text:h>/gi, '</h3>')
      .replace(/<text:p\b[^>]*>/gi, '<p>')
      .replace(/<\/text:p>/gi, '</p>')
      .replace(/<text:list-item\b[^>]*>/gi, '<li>')
      .replace(/<\/text:list-item>/gi, '</li>')
      .replace(/<text:list\b[^>]*>/gi, '<ol>')
      .replace(/<\/text:list>/gi, '</ol>')
      .replace(/<table:table\b[^>]*>/gi, '<table>')
      .replace(/<\/table:table>/gi, '</table>')
      .replace(/<table:table-row\b[^>]*>/gi, '<tr>')
      .replace(/<\/table:table-row>/gi, '</tr>')
      .replace(/<table:table-cell\b[^>]*>/gi, '<td>')
      .replace(/<\/table:table-cell>/gi, '</td>')
      .replace(/<(?!\/?(?:p|h3|ol|li|table|tr|td|br|img)\b)[^>]+>/gi, '')
  );

  return {
    text: stripTags(html),
    html,
  };
}

function splitHtmlTopBlocks(html: string): string[] {
  const withAppsScript = decodeAppsScriptAndRichMarkup(html);
  const withLists = normalizeHtmlOrderedLists(withAppsScript);
  const normalized = withLists
    .replace(/\r\n/g, '\n')
    .replace(/<table(\b[^>]*)>/gi, '\n<table$1>')
    .replace(/<\/table>/gi, '</table>\n')
    .replace(/<(p|div|li|h[1-6]|tr)(\b[^>]*)?>/gi, '\n<$1$2>')
    .replace(/<\/(p|div|li|h[1-6]|tr)>/gi, '</$1>\n')
    .replace(/<br\s*\/?>/gi, '\n');

  const lines: string[] = [];
  let tableDepth = 0;
  let tableBuf: string[] = [];

  for (const rawLine of normalized.split('\n')) {
    const line = rawLine.trim();
    if (!line) continue;

    const openTables = (line.match(/<table\b/gi) || []).length;
    const closeTables = (line.match(/<\/table>/gi) || []).length;

    if (tableDepth > 0 || openTables > 0) {
      tableBuf.push(line);
      tableDepth += openTables - closeTables;
      if (tableDepth <= 0) {
        tableDepth = 0;
        lines.push(tableBuf.join(' '));
        tableBuf = [];
      }
      continue;
    }

    const unwrapped = line
      .replace(/^<(p|div|li|h[1-6])[^>]*>/i, '')
      .replace(/<\/(p|div|li|h[1-6])>$/i, '')
      .trim();
    if (unwrapped) lines.push(unwrapped);
  }
  if (tableBuf.length > 0) {
    lines.push(tableBuf.join(' '));
  }
  return lines;
}

function expandInlineOptionsIfPresent(block: string): string[] {
  if (/<table\b/i.test(block)) return [block];
  const plain = stripTags(block);
  if (/\s+[B-D][.)]\s+/.test(plain) && /(^|\s)A[.)]\s+/.test(plain)) {
    const parts = block
      .split(/(?=(?:^|\s)[A-D][.)]\s+)/g)
      .map((s) => s.trim())
      .filter(Boolean);
    if (parts.length >= 2) return parts;
  }
  return [block];
}

function stripLeadingPrefixClean(html: string, prefixPattern: RegExp): string {
  const stripped = html.replace(prefixPattern, '');
  return stripped.replace(/^\s*(?:<\/(?:strong|b|em|i|u|span)>\s*)+/gi, '').trim();
}

function cleanCellInnerHtml(rawHtml: string): string {
  return rawHtml
    .replace(/^\s*<(?:p|div)[^>]*>/i, '')
    .replace(/<\/(?:p|div)>\s*$/i, '')
    .replace(/<\/(?:p|div)>\s*<(?:p|div)[^>]*>/gi, '<br />')
    .trim();
}

// Depth-aware extraction of top-level <tr> and <t[dh]> cells so nested stimulus tables inside Word layout tables don't get corrupted
function extractTopLevelTableRows(tableHtml: string): Array<Array<{ html: string; plain: string }>> {
  const tokenRe = /<\/?(?:table|tr|td|th)\b[^>]*>/gi;
  const rows: Array<Array<{ html: string; plain: string }>> = [];
  let tableDepth = 0;
  let inRow = false;
  let currentCells: Array<{ html: string; plain: string }> = [];
  let cellStart = -1;
  let cellTag = '';
  let m: RegExpExecArray | null;

  while ((m = tokenRe.exec(tableHtml)) !== null) {
    const tagStr = m[0].toLowerCase();
    const isClose = tagStr.startsWith('</');
    const tagNameMatch = tagStr.match(/^<\/?([a-z]+)/);
    const tag = tagNameMatch ? tagNameMatch[1] : '';

    if (tag === 'table') {
      if (!isClose) tableDepth++;
      else tableDepth = Math.max(0, tableDepth - 1);
      continue;
    }
    if (tableDepth !== 1) continue;

    if (tag === 'tr') {
      if (!isClose) {
        inRow = true;
        currentCells = [];
      } else if (inRow) {
        if (currentCells.length > 0) rows.push(currentCells);
        inRow = false;
      }
    } else if ((tag === 'td' || tag === 'th') && inRow) {
      if (!isClose && cellStart === -1) {
        cellStart = m.index + m[0].length;
        cellTag = tag;
      } else if (isClose && tag === cellTag && cellStart !== -1) {
        const inner = cleanCellInnerHtml(tableHtml.slice(cellStart, m.index));
        currentCells.push({ html: inner, plain: stripTags(inner).trim() });
        cellStart = -1;
        cellTag = '';
      }
    }
  }
  return rows;
}

function parseQuestionsFromBlocks(
  rawBlocks: string[],
  defaultKelas: string,
  defaultMapel: string,
  defaultTipe: QuestionType
): ParsedDocumentQuestion[] {
  const blocks: string[] = [];
  for (const b of rawBlocks) {
    blocks.push(...expandInlineOptionsIfPresent(b));
  }

  const questionStartRe = /^(?:(?:soal|no\.?)\s*)?(\d{1,3}|[\u0660-\u0669]{1,3})\s*[.)\]:]\s*(.*)$/is;
  const optionRe = /^\(?([A-Da-d])\s*[.)\]]\s*(.*)$/is;
  const kunciRe = /^(?:kunci(?:\s+jawaban)?|jawaban(?:\s+benar)?|kj)\s*[:=]\s*(.+)$/i;
  const tipeRe = /^(?:tipe(?:\s+soal)?|jenis(?:\s+soal)?)\s*[:=]\s*(.+)$/i;
  const bobotRe = /^(?:bobot|skor|poin)\s*[:=]\s*(\d+(?:\.\d+)?)/i;
  const answerKeySectionHeaderRe = /^(?:kunci\s+jawaban|daftar\s+kunci(?:\s+jawaban)?|pedoman\s+penskoran)\b/i;

  const parsed: ParsedDocumentQuestion[] = [];
  let inAnswerKeySection = false;
  let current: {
    pertanyaanParts: string[];
    opsiA: string;
    opsiB: string;
    opsiC: string;
    opsiD: string;
    kunci: string;
    tipeHint: string;
    bobot: number;
    lastOption: '' | 'A' | 'B' | 'C' | 'D';
    bsItems: string[];
  } | null = null;

  const flushCurrent = () => {
    if (!current) return;
    const pertanyaan = current.pertanyaanParts.join('<br />').trim();
    if (!pertanyaan) return;

    let tipe = normalizeTipe(current.tipeHint, defaultTipe);
    let opsiA = current.opsiA.trim();
    let opsiB = current.opsiB.trim();
    let opsiC = current.opsiC.trim();
    let opsiD = current.opsiD.trim();
    let kunci = current.kunci.trim();

    if (current.bsItems.length > 0) {
      tipe = 'BS';
      opsiA = current.bsItems[0] || '';
      opsiB = current.bsItems[1] || '';
      opsiC = current.bsItems[2] || '';
      opsiD = current.bsItems[3] || '';
      kunci = 'BS_TABLE';
    } else if (!opsiA && !opsiB && !opsiC && !opsiD) {
      if (!current.tipeHint) tipe = 'Uraian Singkat';
    } else {
      const cleanedKunci = kunci.toUpperCase().replace(/\s+/g, '');
      if (cleanedKunci.includes(',') || /^[A-D]{2,4}$/.test(cleanedKunci)) {
        tipe = 'PG_Komplek';
        kunci = cleanedKunci.includes(',') ? cleanedKunci : cleanedKunci.split('').join(',');
      } else if (/^[A-D]$/.test(cleanedKunci)) {
        if (!current.tipeHint) tipe = 'PG';
        kunci = cleanedKunci;
      }
    }

    parsed.push({
      kelas: defaultKelas,
      mapel: defaultMapel,
      tipe,
      pertanyaan,
      opsiA,
      opsiB,
      opsiC,
      opsiD,
      kunci,
      bobot: current.bobot || 1,
    });
  };

  for (const block of blocks) {
    const plain = stripTags(block).trim();
    const hasImage = /<img\b/i.test(block);
    if (!plain && !hasImage) continue;

    // Detect standalone Answer Key section at the end of exam documents
    if (parsed.length > 0 || current) {
      if (answerKeySectionHeaderRe.test(plain) && plain.length < 60 && !/<table\b/i.test(block)) {
        flushCurrent();
        current = null;
        inAnswerKeySection = true;
        continue;
      }
    }

    if (inAnswerKeySection) {
      const inlinePairs = [...plain.matchAll(/(?:^|\s)(\d{1,3})\s*[.):]\s*([A-Da-d](?:\s*,\s*[A-Da-d])*|\S+)/g)];
      for (const pair of inlinePairs) {
        const idx = Number(pair[1]) - 1;
        if (idx >= 0 && idx < parsed.length) {
          const val = pair[2].trim();
          const cleaned = val.toUpperCase().replace(/\s+/g, '');
          if (cleaned.includes(',') || /^[A-D]{2,4}$/.test(cleaned)) {
            parsed[idx].kunci = cleaned.includes(',') ? cleaned : cleaned.split('').join(',');
            parsed[idx].tipe = 'PG_Komplek';
          } else if (/^[A-D]$/.test(cleaned)) {
            parsed[idx].kunci = cleaned;
          } else {
            parsed[idx].kunci = val;
          }
        }
      }
      continue;
    }

    // Intelligent multi-purpose Table Inspector (supports nested tables!)
    if (/<table\b/i.test(block)) {
      const tableRows = extractTopLevelTableRows(block);

      // Pattern A: Structured Bank Soal Table with header row (Pertanyaan/Soal, Opsi A..D, Kunci, etc.)
      if (tableRows.length >= 2) {
        const headerCells = tableRows[0].map((c) => c.plain.toLowerCase());
        const findCol = (re: RegExp) => headerCells.findIndex((h) => re.test(h));
        const colPert = findCol(/^(?:pertanyaan|butir\s*soal|soal|question|teks\s*soal)$/);
        const colA = findCol(/^(?:opsi\s*a|pilihan\s*a|jawaban\s*a|a)$/);
        const colKunci = findCol(/^(?:kunci(?:\s*jawaban)?|jawaban(?:\s*benar)?|key)$/);

        if (colPert !== -1 && (colA !== -1 || colKunci !== -1)) {
          flushCurrent();
          current = null;
          const colKelas = findCol(/^kelas$/);
          const colMapel = findCol(/^(?:mapel|mata\s*pelajaran)$/);
          const colTipe = findCol(/^(?:tipe|jenis(?:\s*soal)?)$/);
          const colImg = findCol(/^(?:gambar|image|img|foto|media)$/);
          const colB = findCol(/^(?:opsi\s*b|pilihan\s*b|jawaban\s*b|b)$/);
          const colC = findCol(/^(?:opsi\s*c|pilihan\s*c|jawaban\s*c|c)$/);
          const colD = findCol(/^(?:opsi\s*d|pilihan\s*d|jawaban\s*d|d)$/);
          const colBobot = findCol(/^(?:bobot|skor|poin)$/);

          for (let r = 1; r < tableRows.length; r++) {
            const row = tableRows[r];
            let pertHtml = row[colPert]?.html || '';
            const imgHtml = colImg !== -1 ? row[colImg]?.html || '' : '';
            if (imgHtml && !pertHtml.includes(imgHtml)) {
              pertHtml = pertHtml ? `${pertHtml}<br />${imgHtml}` : imgHtml;
            }
            if (!pertHtml) continue;

            const opsiA = colA !== -1 ? row[colA]?.html || '' : '';
            const opsiB = colB !== -1 ? row[colB]?.html || '' : '';
            const opsiC = colC !== -1 ? row[colC]?.html || '' : '';
            const opsiD = colD !== -1 ? row[colD]?.html || '' : '';
            const kunciRaw = colKunci !== -1 ? row[colKunci]?.plain || '' : '';
            const tipeRaw = colTipe !== -1 ? row[colTipe]?.plain || '' : '';
            const bobotRaw = colBobot !== -1 ? Number(row[colBobot]?.plain) : 1;

            parsed.push({
              kelas: (colKelas !== -1 && row[colKelas]?.plain) || defaultKelas,
              mapel: (colMapel !== -1 && row[colMapel]?.plain) || defaultMapel,
              tipe: normalizeTipe(tipeRaw, !opsiA && !opsiB ? 'Uraian Singkat' : defaultTipe),
              pertanyaan: pertHtml,
              opsiA,
              opsiB,
              opsiC,
              opsiD,
              kunci: kunciRaw.trim(),
              bobot: Math.max(1, Number.isFinite(bobotRaw) ? bobotRaw : 1),
            });
          }
          continue;
        }
      }

      // Pattern B: Benar / Salah Statement Table (inside an active question or standalone)
      const extractedBs: string[] = [];
      for (const cells of tableRows) {
        if (cells.length < 2) continue;
        const last = cells[cells.length - 1].plain.toUpperCase();
        if (last === 'B' || last === 'S' || last === 'BENAR' || last === 'SALAH') {
          const stmt = cells.length >= 3 && /^\d+\.?$/.test(cells[0].plain) ? cells[1].html : cells[0].html;
          const stmtPlain = stripTags(stmt);
          if (stmtPlain && !/pernyataan/i.test(stmtPlain)) {
            extractedBs.push(`${stmt}|${last.startsWith('S') ? 'S' : 'B'}`);
          }
        } else if (cells.length >= 3) {
          const colB = cells[cells.length - 2].plain.trim();
          const colS = cells[cells.length - 1].plain.trim();
          const isMark = (v: string) => /^(?:[✓✔vVxX1*●•]|benar|salah|ya|b|s)$/i.test(v);
          if ((isMark(colB) && !colS) || (!colB && isMark(colS))) {
            const stmt = cells.length >= 4 && /^\d+\.?$/.test(cells[0].plain) ? cells[1].html : cells[0].html;
            const stmtPlain = stripTags(stmt);
            if (stmtPlain && !/pernyataan/i.test(stmtPlain)) {
              extractedBs.push(`${stmt}|${isMark(colS) ? 'S' : 'B'}`);
            }
          }
        }
      }
      if (extractedBs.length > 0 && current) {
        current.bsItems.push(...extractedBs.slice(0, 4));
        continue;
      }

      // Pattern C: Multi-column Option Layout Table (e.g., 2x2 grid "A. ... | B. ...", "C. ... | D. ...")
      const allCells = tableRows.flat().filter((c) => c.plain || /<img\b/i.test(c.html));
      const optionCells = allCells.filter((c) => optionRe.test(c.plain));
      if (current && optionCells.length >= 2 && optionCells.length >= Math.floor(allCells.length * 0.6)) {
        for (const cell of optionCells) {
          const om = cell.plain.match(optionRe);
          if (!om) continue;
          const letter = om[1].toUpperCase() as 'A' | 'B' | 'C' | 'D';
          const optHtml = stripLeadingPrefixClean(
            cell.html,
            /^\s*(?:<(?:strong|b|em|i|u|span)[^>]*>\s*)*\(?[A-Da-d]\s*[.)\]]\s*/i
          );
          const val = optHtml || om[2].trim();
          if (letter === 'A') current.opsiA = val;
          if (letter === 'B') current.opsiB = val;
          if (letter === 'C') current.opsiC = val;
          if (letter === 'D') current.opsiD = val;
          current.lastOption = letter;
        }
        continue;
      }

      // Pattern D: Word Layout Table containing numbered Questions (e.g. "No | Soal" or rows starting with 1., 2., ...)
      const numberedRowCount = tableRows.filter((row) => {
        if (!row.length) return false;
        const c0 = row[0].plain;
        return /^(?:(?:soal|no\.?)\s*)?\d{1,3}\.?$/i.test(c0) || questionStartRe.test(c0);
      }).length;
      const isNumberedLayoutTable =
        numberedRowCount >= 2 || (!current && numberedRowCount >= 1);

      if (isNumberedLayoutTable) {
        const innerBlocks: string[] = [];
        for (const row of tableRows) {
          const nonEmpty = row.filter((c) => c.plain || /<img\b/i.test(c.html));
          if (!nonEmpty.length) continue;
          const first = nonEmpty[0];
          if (/^(?:no\.?|nomor)$/i.test(first.plain)) continue;

          if (/^(?:(?:soal|no\.?)\s*)?(\d{1,3})\.?$/i.test(first.plain) && nonEmpty.length >= 2) {
            const num = first.plain.match(/\d{1,3}/)?.[0] || '1';
            const cellSubBlocks = splitHtmlTopBlocks(nonEmpty[1].html);
            if (cellSubBlocks.length > 0) {
              const firstPlain = stripTags(cellSubBlocks[0]).trim();
              if (questionStartRe.test(firstPlain)) {
                innerBlocks.push(...cellSubBlocks);
              } else {
                innerBlocks.push(`${num}. ${cellSubBlocks[0]}`, ...cellSubBlocks.slice(1));
              }
            } else {
              innerBlocks.push(`${num}. ${nonEmpty[1].html}`);
            }
            for (let k = 2; k < nonEmpty.length; k++) {
              innerBlocks.push(...splitHtmlTopBlocks(nonEmpty[k].html));
            }
          } else {
            for (const cell of nonEmpty) {
              innerBlocks.push(...splitHtmlTopBlocks(cell.html));
            }
          }
        }
        if (innerBlocks.length > 0) {
          flushCurrent();
          current = null;
          parsed.push(...parseQuestionsFromBlocks(innerBlocks, defaultKelas, defaultMapel, defaultTipe));
          continue;
        }
      }

      // Pattern E: Stimulus Data Table belonging to a Question (preserved 100% as HTML <table>!)
      if (!current) {
        current = {
          pertanyaanParts: [block],
          opsiA: '',
          opsiB: '',
          opsiC: '',
          opsiD: '',
          kunci: '',
          tipeHint: '',
          bobot: 1,
          lastOption: '',
          bsItems: [],
        };
      } else if (current.lastOption) {
        const key = `opsi${current.lastOption}` as 'opsiA' | 'opsiB' | 'opsiC' | 'opsiD';
        current[key] = current[key] ? `${current[key]}<br />${block}` : block;
      } else {
        current.pertanyaanParts.push(block);
      }
      continue;
    }

    const qMatch = plain.match(questionStartRe);
    const isStandaloneNum = Boolean(qMatch && !qMatch[2].trim() && !hasImage && /[.)\]:]$/.test(plain));
    if (qMatch && (qMatch[2].trim() || hasImage || isStandaloneNum)) {
      const htmlWithoutPrefix = stripLeadingPrefixClean(
        block,
        /^\s*(?:<(?:strong|b|em|i|u|span)[^>]*>\s*)*(?:(?:soal|no\.?)\s*)?(?:\d{1,3}|[\u0660-\u0669]{1,3})\s*[.)\]:]\s*/i
      );
      const initialBody = htmlWithoutPrefix || qMatch[2].trim();
      flushCurrent();
      current = {
        pertanyaanParts: initialBody ? [initialBody] : [],
        opsiA: '',
        opsiB: '',
        opsiC: '',
        opsiD: '',
        kunci: '',
        tipeHint: '',
        bobot: 1,
        lastOption: '',
        bsItems: [],
      };
      continue;
    }

    if (!current) continue;

    const kMatch = plain.match(kunciRe);
    if (kMatch) {
      current.kunci = kMatch[1].trim();
      current.lastOption = '';
      continue;
    }

    const tMatch = plain.match(tipeRe);
    if (tMatch) {
      current.tipeHint = tMatch[1].trim();
      current.lastOption = '';
      continue;
    }

    const bMatch = plain.match(bobotRe);
    if (bMatch) {
      current.bobot = Math.max(1, Number(bMatch[1]) || 1);
      current.lastOption = '';
      continue;
    }

    const oMatch = plain.match(optionRe);
    if (oMatch && (oMatch[2].trim() || hasImage)) {
      const letter = oMatch[1].toUpperCase() as 'A' | 'B' | 'C' | 'D';
      const optHtml = stripLeadingPrefixClean(
        block,
        /^\s*(?:<(?:strong|b|em|i|u|span)[^>]*>\s*)*\(?[A-Da-d]\s*[.)\]]\s*/i
      );
      const val = optHtml || oMatch[2].trim();
      if (letter === 'A') current.opsiA = val;
      if (letter === 'B') current.opsiB = val;
      if (letter === 'C') current.opsiC = val;
      if (letter === 'D') current.opsiD = val;
      current.lastOption = letter;
      continue;
    }

    // Continuation line (including standalone images or Apps Script codes directly under an option or question!)
    if (current.lastOption) {
      const key = `opsi${current.lastOption}` as 'opsiA' | 'opsiB' | 'opsiC' | 'opsiD';
      current[key] = current[key] ? `${current[key]}<br />${block}` : block;
    } else {
      current.pertanyaanParts.push(block);
    }
  }

  flushCurrent();
  return parsed;
}

export async function parseDocumentExact(params: {
  filename: string;
  mimeType: string;
  buffer: Buffer;
  defaultKelas: string;
  defaultMapel: string;
  defaultTipe: QuestionType;
}): Promise<ExactDocumentParseResult> {
  const ext = params.filename.split('.').pop()?.toLowerCase() || 'txt';

  // Standalone image files uploaded directly (PNG, JPG, JPEG, WEBP, GIF, BMP)
  if (
    ['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp'].includes(ext) ||
    params.mimeType.startsWith('image/')
  ) {
    const mime = params.mimeType.startsWith('image/')
      ? params.mimeType
      : `image/${ext === 'jpg' ? 'jpeg' : ext}`;
    const imgHtml = `<img src="data:${mime};base64,${params.buffer.toString('base64')}" alt="${escapeHtmlBasic(params.filename)}" />`;
    return {
      filename: params.filename,
      format: ext.toUpperCase(),
      rawText: `[Gambar Soal: ${params.filename}]`,
      rawHtml: `<div class="space-y-2">${imgHtml}</div>`,
      questions: [
        {
          kelas: params.defaultKelas,
          mapel: params.defaultMapel,
          tipe: params.defaultTipe,
          pertanyaan: imgHtml,
          opsiA: '',
          opsiB: '',
          opsiC: '',
          opsiD: '',
          kunci: '',
          bobot: 1,
        },
      ],
    };
  }

  if (ext === 'csv' || ext === 'tsv') {
    const rawText = params.buffer.toString('utf8').replace(/^\uFEFF/, '');
    const lines = rawText.split(/\r?\n/).filter((l) => l.trim());
    const delimiter = ext === 'tsv' ? '\t' : undefined;
    const questions: ParsedDocumentQuestion[] = [];

    // Header-aware mapping for Google Sheets / Apps Script CSV exports
    let startRow = 0;
    let colMap: Record<string, number> | null = null;
    if (lines.length > 0) {
      const firstCols = parseCSVLine(lines[0], delimiter).map((c) => c.trim().toLowerCase());
      if (firstCols.some((c) => /pertanyaan|soal|question|kunci|jawaban/.test(c))) {
        startRow = 1;
        colMap = {
          kelas: firstCols.findIndex((c) => /^kelas$/.test(c)),
          mapel: firstCols.findIndex((c) => /^(?:mapel|mata\s*pelajaran)$/.test(c)),
          tipe: firstCols.findIndex((c) => /^(?:tipe|jenis)/.test(c)),
          pertanyaan: firstCols.findIndex((c) => /^(?:pertanyaan|butir\s*soal|soal|question|teks)/.test(c)),
          gambar: firstCols.findIndex((c) => /^(?:gambar|image|img|foto|media|url\s*gambar)/.test(c)),
          opsiA: firstCols.findIndex((c) => /^(?:opsi\s*a|pilihan\s*a|jawaban\s*a|a)$/.test(c)),
          opsiB: firstCols.findIndex((c) => /^(?:opsi\s*b|pilihan\s*b|jawaban\s*b|b)$/.test(c)),
          opsiC: firstCols.findIndex((c) => /^(?:opsi\s*c|pilihan\s*c|jawaban\s*c|c)$/.test(c)),
          opsiD: firstCols.findIndex((c) => /^(?:opsi\s*d|pilihan\s*d|jawaban\s*d|d)$/.test(c)),
          kunci: firstCols.findIndex((c) => /^(?:kunci|jawaban|key|answer)/.test(c)),
          bobot: firstCols.findIndex((c) => /^(?:bobot|skor|poin)/.test(c)),
        };
      }
    }

    for (let i = startRow; i < lines.length; i++) {
      const cols = parseCSVLine(lines[i], delimiter);
      if (cols.length < 2) continue;

      if (colMap && colMap.pertanyaan !== -1) {
        let pert = decodeAppsScriptAndRichMarkup(cols[colMap.pertanyaan]?.trim() || '');
        const imgCol = colMap.gambar !== -1 ? decodeAppsScriptAndRichMarkup(cols[colMap.gambar]?.trim() || '') : '';
        if (imgCol) {
          const imgTag = imgCol.includes('<img') ? imgCol : `<img src="${normalizeDriveImgSrc(imgCol)}" alt="Gambar Soal" />`;
          pert = pert ? `${pert}<br />${imgTag}` : imgTag;
        }
        questions.push({
          kelas: (colMap.kelas !== -1 && cols[colMap.kelas]?.trim()) || params.defaultKelas,
          mapel: (colMap.mapel !== -1 && cols[colMap.mapel]?.trim()) || params.defaultMapel,
          tipe: normalizeTipe(colMap.tipe !== -1 ? cols[colMap.tipe] || '' : '', params.defaultTipe),
          pertanyaan: pert,
          opsiA: colMap.opsiA !== -1 ? decodeAppsScriptAndRichMarkup(cols[colMap.opsiA]?.trim() || '') : '',
          opsiB: colMap.opsiB !== -1 ? decodeAppsScriptAndRichMarkup(cols[colMap.opsiB]?.trim() || '') : '',
          opsiC: colMap.opsiC !== -1 ? decodeAppsScriptAndRichMarkup(cols[colMap.opsiC]?.trim() || '') : '',
          opsiD: colMap.opsiD !== -1 ? decodeAppsScriptAndRichMarkup(cols[colMap.opsiD]?.trim() || '') : '',
          kunci: colMap.kunci !== -1 ? cols[colMap.kunci]?.trim() || '' : '',
          bobot: Math.max(1, colMap.bobot !== -1 ? Number(cols[colMap.bobot]) || 1 : 1),
        });
      } else if (cols.length >= 9) {
        questions.push({
          kelas: cols[0]?.trim() || params.defaultKelas,
          mapel: cols[1]?.trim() || params.defaultMapel,
          tipe: normalizeTipe(cols[2] || '', params.defaultTipe),
          pertanyaan: decodeAppsScriptAndRichMarkup(cols[3]?.trim() || ''),
          opsiA: decodeAppsScriptAndRichMarkup(cols[4]?.trim() || ''),
          opsiB: decodeAppsScriptAndRichMarkup(cols[5]?.trim() || ''),
          opsiC: decodeAppsScriptAndRichMarkup(cols[6]?.trim() || ''),
          opsiD: decodeAppsScriptAndRichMarkup(cols[7]?.trim() || ''),
          kunci: cols[8]?.trim() || '',
          bobot: Math.max(1, Number(cols[9]) || 1),
        });
      } else {
        questions.push({
          kelas: params.defaultKelas,
          mapel: params.defaultMapel,
          tipe: params.defaultTipe,
          pertanyaan: decodeAppsScriptAndRichMarkup(cols[0]?.trim() || ''),
          opsiA: decodeAppsScriptAndRichMarkup(cols[1]?.trim() || ''),
          opsiB: decodeAppsScriptAndRichMarkup(cols[2]?.trim() || ''),
          opsiC: decodeAppsScriptAndRichMarkup(cols[3]?.trim() || ''),
          opsiD: decodeAppsScriptAndRichMarkup(cols[4]?.trim() || ''),
          kunci: cols[5]?.trim() || '',
          bobot: Math.max(1, Number(cols[6]) || 1),
        });
      }
    }
    return {
      filename: params.filename,
      format: ext.toUpperCase(),
      rawText,
      rawHtml: `<pre style="white-space:pre-wrap">${escapeHtmlBasic(rawText)}</pre>`,
      questions: questions.filter((q) => q.pertanyaan),
    };
  }

  if (ext === 'json' || ext === 'js') {
    const rawText = params.buffer.toString('utf8').replace(/^\uFEFF/, '');
    const strippedJs = rawText.replace(/^\s*(?:export\s+default|const\s+\w+\s*=|let\s+\w+\s*=|var\s+\w+\s*=)\s*/, '').replace(/;\s*$/, '');
    const json = JSON.parse(strippedJs) as unknown;
    const arr = Array.isArray(json)
      ? json
      : typeof json === 'object' && json !== null
      ? ((json as { soal?: unknown[]; data?: unknown[]; questions?: unknown[] }).soal ||
          (json as { data?: unknown[] }).data ||
          (json as { questions?: unknown[] }).questions ||
          [])
      : [];

    const questions: ParsedDocumentQuestion[] = arr.map((item) => {
      if (Array.isArray(item)) {
        // Apps Script Spreadsheet getValues() 2D array export support
        return {
          kelas: params.defaultKelas,
          mapel: params.defaultMapel,
          tipe: params.defaultTipe,
          pertanyaan: decodeAppsScriptAndRichMarkup(String(item[0] || '')),
          opsiA: decodeAppsScriptAndRichMarkup(String(item[1] || '')),
          opsiB: decodeAppsScriptAndRichMarkup(String(item[2] || '')),
          opsiC: decodeAppsScriptAndRichMarkup(String(item[3] || '')),
          opsiD: decodeAppsScriptAndRichMarkup(String(item[4] || '')),
          kunci: String(item[5] || '').trim(),
          bobot: Math.max(1, Number(item[6]) || 1),
        };
      }
      const q = (item || {}) as Record<string, unknown>;
      let pert = decodeAppsScriptAndRichMarkup(
        String(q.pertanyaan || q.soal || q.question || q.teks || '')
      );
      const rawImg = String(q.gambar || q.image || q.img || q.foto || q.media || q.urlGambar || '').trim();
      if (rawImg) {
        const imgTag = rawImg.includes('<img')
          ? decodeAppsScriptAndRichMarkup(rawImg)
          : `<img src="${normalizeDriveImgSrc(rawImg)}" alt="Gambar Soal" />`;
        if (!pert.includes(imgTag)) pert = pert ? `${pert}<br />${imgTag}` : imgTag;
      }
      const rawTable = String(q.tabel || q.table || '').trim();
      if (rawTable && !pert.includes(rawTable)) {
        pert = pert ? `${pert}<br />${decodeAppsScriptAndRichMarkup(rawTable)}` : decodeAppsScriptAndRichMarkup(rawTable);
      }

      const optsArr = Array.isArray(q.options) ? q.options : [];
      return {
        kelas: String(q.kelas || params.defaultKelas),
        mapel: String(q.mapel || params.defaultMapel),
        tipe: normalizeTipe(String(q.tipe || q.jenis || ''), params.defaultTipe),
        pertanyaan: pert,
        opsiA: decodeAppsScriptAndRichMarkup(String(q.opsiA || q.opsi_a || q.pilihanA || q.a || optsArr[0] || '')),
        opsiB: decodeAppsScriptAndRichMarkup(String(q.opsiB || q.opsi_b || q.pilihanB || q.b || optsArr[1] || '')),
        opsiC: decodeAppsScriptAndRichMarkup(String(q.opsiC || q.opsi_c || q.pilihanC || q.c || optsArr[2] || '')),
        opsiD: decodeAppsScriptAndRichMarkup(String(q.opsiD || q.opsi_d || q.pilihanD || q.d || optsArr[3] || '')),
        kunci: String(q.kunci || q.jawaban || q.key || q.answer || '').trim(),
        bobot: Math.max(1, Number(q.bobot || q.skor) || 1),
      };
    });
    return {
      filename: params.filename,
      format: 'JSON',
      rawText,
      rawHtml: `<pre style="white-space:pre-wrap">${escapeHtmlBasic(rawText)}</pre>`,
      questions: questions.filter((q) => q.pertanyaan),
    };
  }

  if (ext === 'docx') {
    const htmlRes = await mammoth.convertToHtml(
      { buffer: params.buffer },
      {
        convertImage: mammoth.images.imgElement((image) =>
          image.read('base64').then((imageBuffer) => ({
            src: `data:${image.contentType};base64,${imageBuffer}`,
          }))
        ),
      }
    );
    let rawHtml = htmlRes.value || '';
    const { ommlAnnotations, extraImages } = extractDocxExtras(params.buffer, rawHtml);

    if (ommlAnnotations.length > 0) {
      let usedIdx = 0;
      rawHtml = rawHtml.replace(/<p\b[^>]*>([\s\S]*?)<\/p>/gi, (full, inner: string) => {
        if (usedIdx >= ommlAnnotations.length) return full;
        const plainP = stripTags(inner).replace(/\s+/g, ' ').trim();
        const ann = ommlAnnotations[usedIdx];
        if ((!ann.anchor && !plainP) || (ann.anchor && plainP.includes(ann.anchor.slice(0, 24)))) {
          usedIdx++;
          return `<p>${inner} ${ann.latexList.join(' ')}</p>`;
        }
        return full;
      });
    }

    if (extraImages.length > 0) {
      let imgIdx = 0;
      rawHtml = rawHtml.replace(/<p\b[^>]*>([\s\S]*?)<\/p>/gi, (full, inner: string) => {
        if (imgIdx >= extraImages.length) return full;
        const plainP = stripTags(inner).replace(/\s+/g, ' ').trim();
        const extra = extraImages[imgIdx];
        if (extra.anchor && plainP.includes(extra.anchor.slice(0, 24))) {
          imgIdx++;
          return `<p>${inner}<br />${extra.imgTag}</p>`;
        }
        return full;
      });
      while (imgIdx < extraImages.length) {
        rawHtml += `<p>${extraImages[imgIdx++].imgTag}</p>`;
      }
    }

    rawHtml = decodeAppsScriptAndRichMarkup(rawHtml);
    const rawText = stripTags(rawHtml);
    const blocks = splitHtmlTopBlocks(rawHtml);
    const questions = parseQuestionsFromBlocks(
      blocks,
      params.defaultKelas,
      params.defaultMapel,
      params.defaultTipe
    );
    return {
      filename: params.filename,
      format: 'DOCX',
      rawText,
      rawHtml,
      questions,
    };
  }

  if (ext === 'odt') {
    const { text, html } = extractOdtExact(params.buffer);
    const blocks = splitHtmlTopBlocks(html);
    const questions = parseQuestionsFromBlocks(
      blocks,
      params.defaultKelas,
      params.defaultMapel,
      params.defaultTipe
    );
    return {
      filename: params.filename,
      format: 'ODT',
      rawText: text,
      rawHtml: html,
      questions,
    };
  }

  if (ext === 'pdf' || params.mimeType === 'application/pdf') {
    const { text, html, blocks } = await extractPdfExact(params.buffer);
    const questions = parseQuestionsFromBlocks(
      blocks,
      params.defaultKelas,
      params.defaultMapel,
      params.defaultTipe
    );
    return {
      filename: params.filename,
      format: 'PDF',
      rawText: text,
      rawHtml: html,
      questions,
    };
  }

  if (ext === 'rtf') {
    const { text, htmlBlocks } = extractRtfExact(params.buffer);
    const questions = parseQuestionsFromBlocks(
      htmlBlocks,
      params.defaultKelas,
      params.defaultMapel,
      params.defaultTipe
    );
    return {
      filename: params.filename,
      format: 'RTF',
      rawText: text,
      rawHtml: `<div class="space-y-1">${htmlBlocks
        .map((b) => (b.startsWith('<img') || b.startsWith('<table') ? `<div class="my-1">${b}</div>` : `<p>${b}</p>`))
        .join('')}</div>`,
      questions,
    };
  }

  if (ext === 'html' || ext === 'htm' || ext === 'xhtml') {
    const rawHtmlRaw = params.buffer.toString('utf8').replace(/^\uFEFF/, '');
    const bodyMatch = rawHtmlRaw.match(/<body[^>]*>([\s\S]*?)<\/body>/i);
    const cleanedBody = (bodyMatch ? bodyMatch[1] : rawHtmlRaw)
      .replace(/<!--[\s\S]*?-->/g, '')
      .replace(/<(style|script|noscript)\b[^>]*>[\s\S]*?<\/\1>/gi, '');
    const innerHtml = decodeAppsScriptAndRichMarkup(cleanedBody);
    const rawText = stripTags(innerHtml);
    const blocks = splitHtmlTopBlocks(innerHtml);
    const questions = parseQuestionsFromBlocks(
      blocks,
      params.defaultKelas,
      params.defaultMapel,
      params.defaultTipe
    );
    return {
      filename: params.filename,
      format: 'HTML',
      rawText,
      rawHtml: innerHtml,
      questions,
    };
  }

  // Plain text / Markdown / Apps Script export fallback (supports embedded JSON/<img>/<table>/shortcodes!)
  const rawText = params.buffer.toString('utf8').replace(/^\uFEFF/, '');
  const trimmed = rawText.trim();
  if (
    (trimmed.startsWith('{') && trimmed.endsWith('}')) ||
    (trimmed.startsWith('[') && trimmed.endsWith(']'))
  ) {
    try {
      return await parseDocumentExact({
        ...params,
        filename: `${params.filename}.json`,
      });
    } catch {
      // Not valid JSON — continue verbatim text/markup parsing
    }
  }

  const blocks = extractPlainTextBlocksPreservingMarkup(rawText);
  const questions = parseQuestionsFromBlocks(
    blocks,
    params.defaultKelas,
    params.defaultMapel,
    params.defaultTipe
  );
  return {
    filename: params.filename,
    format: ext.toUpperCase(),
    rawText,
    rawHtml: `<div class="space-y-1">${blocks
      .map((b) => (b.startsWith('<table') || b.startsWith('<img') ? `<div class="my-1.5">${b}</div>` : `<p>${b}</p>`))
      .join('')}</div>`,
    questions,
  };
}
