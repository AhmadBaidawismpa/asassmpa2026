import DOMPurify from 'dompurify';
import katex from 'katex';

export function escapeHtml(v: unknown): string {
  return String(v ?? '').replace(/[&<>"']/g, (c) => {
    const map: Record<string, string> = {
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;',
    };
    return map[c] || c;
  });
}

export function isSafeImageSrc(src: string): boolean {
  const s = String(src || '').trim();
  if (!s) return false;
  if (/^data:image\/(png|jpe?g|gif|webp|bmp|tiff?)(?:;[a-z0-9=_-]+)*;base64,[a-zA-Z0-9+/=\s_-]+$/i.test(s)) {
    return true;
  }
  if (s.startsWith('/')) return true;
  try {
    const u = new URL(s, window.location.origin);
    return u.protocol === 'https:' || u.protocol === 'http:';
  } catch {
    return false;
  }
}

export function normalizeGoogleDriveImageUrl(src: string): string {
  const s = String(src || '').trim();
  if (!s) return s;
  // Convert Google Drive share/view/uc links into direct image endpoint
  const fileMatch = s.match(/https?:\/\/drive\.google\.com\/file\/d\/([a-zA-Z0-9_-]+)/i);
  if (fileMatch) return `https://lh3.googleusercontent.com/d/${fileMatch[1]}`;
  const openOrUcMatch = s.match(/https?:\/\/drive\.google\.com\/(?:open|uc|thumbnail)\?[^"'\s]*\bid=([a-zA-Z0-9_-]+)/i);
  if (openOrUcMatch) return `https://lh3.googleusercontent.com/d/${openOrUcMatch[1]}`;
  return s;
}

function renderLatex(latex: string, displayMode: boolean): string {
  const clean = String(latex ?? '').trim();
  if (!clean) return '';
  try {
    return katex.renderToString(clean, {
      displayMode,
      throwOnError: false,
      strict: 'ignore',
    });
  } catch {
    return escapeHtml(clean);
  }
}

const ARABIC_CHAR_RE = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/;
const ARABIC_RUN_RE = /([\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF][\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF\s،؛؟ـ0-9\u0660-\u0669.()«»"':]*[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]|[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF])/g;

export function hasArabicText(text: string): boolean {
  return ARABIC_CHAR_RE.test(String(text || ''));
}

function escapeAndWrapArabic(plainSegment: string): string {
  const escaped = escapeHtml(plainSegment).replace(/\n/g, '<br />');
  if (!ARABIC_CHAR_RE.test(plainSegment)) {
    return escaped;
  }
  return escaped.replace(ARABIC_RUN_RE, '<span dir="rtl" lang="ar" class="arabic-text">$1</span>');
}

function formatMathInText(text: string): string {
  const src = String(text ?? '');
  if (
    !src.includes('$') &&
    !src.includes('\\(') &&
    !src.includes('\\[')
  ) {
    return escapeAndWrapArabic(src);
  }
  const rx = /(\$\$[\s\S]+?\$\$|\\\[[\s\S]+?\\\]|\\\([\s\S]+?\\\)|\$(?!\$)(?:\\.|[^$\n])+?\$(?!\$))/g;
  let res = '';
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = rx.exec(src)) !== null) {
    if (m.index > last) {
      res += escapeAndWrapArabic(src.slice(last, m.index));
    }
    const token = m[0];
    if (token.startsWith('$$') || token.startsWith('\\[')) {
      res += `<span class="block my-1.5">${renderLatex(token.slice(2, -2), true)}</span>`;
    } else if (token.startsWith('\\(')) {
      res += renderLatex(token.slice(2, -2), false);
    } else {
      res += renderLatex(token.slice(1, -1), false);
    }
    last = rx.lastIndex;
  }
  if (last < src.length) {
    res += escapeAndWrapArabic(src.slice(last));
  }
  return res;
}

export function renderMathAndRichHtml(raw: string): string {
  const str = String(raw ?? '');
  if (!str.trim()) return '';
  if (!/<\/?[a-z][\s\S]*>/i.test(str)) {
    return formatMathInText(str);
  }

  const sanitized = DOMPurify.sanitize(str, {
    ALLOWED_TAGS: [
      'p', 'br', 'b', 'strong', 'i', 'em', 'u', 's', 'sub', 'sup', 'ul', 'ol', 'li',
      'img', 'div', 'span', 'table', 'thead', 'tbody', 'tfoot', 'tr', 'th', 'td',
      'caption', 'colgroup', 'col', 'blockquote', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
      'pre', 'code',
    ],
    ALLOWED_ATTR: [
      'src', 'alt', 'style', 'class', 'width', 'height', 'dir', 'lang',
      'colspan', 'rowspan', 'border', 'cellpadding', 'cellspacing', 'span',
    ],
  });

  const doc = new DOMParser().parseFromString(sanitized, 'text/html');
  doc.querySelectorAll('img').forEach((img) => {
    const rawSrc = img.getAttribute('src') || '';
    const src = normalizeGoogleDriveImageUrl(rawSrc);
    if (!isSafeImageSrc(src)) {
      img.remove();
    } else {
      if (src !== rawSrc) img.setAttribute('src', src);
      img.setAttribute('referrerpolicy', 'no-referrer');
    }
  });

  const walker = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT);
  const textNodes: Text[] = [];
  let node: Node | null;
  while ((node = walker.nextNode())) {
    const val = node.nodeValue || '';
    if (
      val.includes('$') ||
      val.includes('\\(') ||
      val.includes('\\[') ||
      ARABIC_CHAR_RE.test(val)
    ) {
      const parentEl = node.parentElement;
      if (parentEl && parentEl.closest('.katex')) continue;
      textNodes.push(node as Text);
    }
  }
  for (const tn of textNodes) {
    const val = tn.nodeValue || '';
    const parentEl = tn.parentElement;
    // Skip re-wrapping if parent is already explicitly arabic-text
    if (parentEl?.classList.contains('arabic-text') && !val.includes('$') && !val.includes('\\(') && !val.includes('\\[')) {
      continue;
    }
    const span = doc.createElement('span');
    span.innerHTML = formatMathInText(val);
    const frag = doc.createDocumentFragment();
    while (span.firstChild) frag.appendChild(span.firstChild);
    tn.parentNode?.replaceChild(frag, tn);
  }

  return doc.body.innerHTML;
}

export function compressImageFile(file: File, maxWidth = 640, quality = 0.78): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Gagal membaca file gambar.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Format gambar tidak valid.'));
      img.onload = () => {
        let w = img.width || maxWidth;
        let h = img.height || maxWidth;
        if (w > maxWidth) {
          h = Math.round((h * maxWidth) / w);
          w = maxWidth;
        }
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas tidak tersedia.'));
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        const mime = file.type === 'image/png' ? 'image/png' : 'image/jpeg';
        resolve(canvas.toDataURL(mime, quality));
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

export function formatTanggalIndo(dateStr: string): {
  hari: string;
  tgl: string | number;
  bulan: string;
  tahun: string | number;
  full: string;
} {
  if (!dateStr) {
    return { hari: '..........', tgl: '....', bulan: '..........', tahun: '2026', full: '....................' };
  }
  const d = new Date(`${dateStr}T00:00:00`);
  if (Number.isNaN(d.getTime())) {
    return { hari: '..........', tgl: '....', bulan: '..........', tahun: '2026', full: dateStr };
  }
  const hariList = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
  const bulanList = [
    'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
    'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember',
  ];
  const tgl = d.getDate();
  const bulan = bulanList[d.getMonth()];
  const tahun = d.getFullYear();
  return {
    hari: hariList[d.getDay()],
    tgl,
    bulan,
    tahun,
    full: `${tgl} ${bulan} ${tahun}`,
  };
}

export function parseCSVLine(line: string): string[] {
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
    } else if ((c === ',' || c === ';') && !inQuotes) {
      out.push(cur);
      cur = '';
    } else {
      cur += c;
    }
  }
  out.push(cur);
  return out;
}
