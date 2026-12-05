/**
 * Güvenli Basit HTML Biçimlendirici (Not Defteri & Görevler)
 * ----------------------------------------------------------
 * İzin verilen etiketler:
 *   <br>, <b>, <strong>, <i>, <em>, <u>, <s>, <del>, <strike>,
 *   <big>, <small>, <mark>, <sub>, <sup>, <code>, <hr>,
 *   <font color="..." size="...">, <span style="...">,
 *   <p>, <div>, <ul>, <ol>, <li>, <h1>..<h6>
 *
 * Tehlikeli tüm etiketler (<script>, <iframe>, <img>, olay dinleyicileri vb.)
 * tamamen engellenir (XSS güvenli).
 */

const ALLOWED_TAGS = new Set([
  'BR', 'B', 'STRONG', 'I', 'EM', 'U', 'S', 'DEL', 'STRIKE',
  'BIG', 'SMALL', 'MARK', 'SUB', 'SUP', 'CODE', 'HR',
  'FONT', 'SPAN', 'P', 'DIV', 'UL', 'OL', 'LI',
  'H1', 'H2', 'H3', 'H4', 'H5', 'H6'
]);

const DROP_ENTIRE_TAGS = new Set([
  'SCRIPT', 'STYLE', 'IFRAME', 'OBJECT', 'EMBED', 'SVG', 'MATH', 'TEMPLATE'
]);

const SAFE_COLOR_RE = /^(#[0-9a-fA-F]{3,8}|[a-zA-Z]{2,24}|rgba?\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}(?:\s*,\s*(?:0|1|0?\.\d+))?\s*\))$/;
const SAFE_SIZE_RE = /^(\d{1,3}(\.\d+)?(px|em|rem|%)|xx-small|x-small|small|medium|large|x-large|xx-large|smaller|larger)$/i;
const SAFE_WEIGHT_RE = /^(normal|bold|bolder|lighter|[1-9]00)$/i;
const SAFE_STYLE_RE = /^(normal|italic|oblique)$/i;
const SAFE_DECO_RE = /^(none|underline|line-through|overline)(\s+(underline|line-through|overline))*$/i;

const FONT_SIZE_MAP = {
  '1': '0.75em',
  '2': '0.88em',
  '3': '1em',
  '4': '1.18em',
  '5': '1.38em',
  '6': '1.65em',
  '7': '2em'
};

function sanitizeStyleAttribute(rawStyle) {
  const parts = String(rawStyle || '').split(';');
  const safe = [];

  for (const part of parts) {
    const colonIdx = part.indexOf(':');
    if (colonIdx === -1) continue;
    const prop = part.slice(0, colonIdx).trim().toLowerCase();
    const val = part.slice(colonIdx + 1).trim();
    if (!val || /url\s*\(|expression\s*\(|javascript:/i.test(val)) continue;

    if ((prop === 'color' || prop === 'background-color' || prop === 'background') && SAFE_COLOR_RE.test(val)) {
      safe.push(`${prop}:${val}`);
    } else if (prop === 'font-size' && SAFE_SIZE_RE.test(val)) {
      // Aşırı dev boyutları (örn. 999px) kartı bozmaması için sınırla
      const pxMatch = val.match(/^(\d+(?:\.\d+)?)px$/i);
      if (pxMatch) {
        const clamped = Math.max(8, Math.min(36, parseFloat(pxMatch[1])));
        safe.push(`font-size:${clamped}px`);
      } else {
        safe.push(`font-size:${val}`);
      }
    } else if (prop === 'font-weight' && SAFE_WEIGHT_RE.test(val)) {
      safe.push(`font-weight:${val}`);
    } else if (prop === 'font-style' && SAFE_STYLE_RE.test(val)) {
      safe.push(`font-style:${val}`);
    } else if (prop === 'text-decoration' && SAFE_DECO_RE.test(val)) {
      safe.push(`text-decoration:${val}`);
    }
  }

  return safe.join(';');
}

function cleanNode(node, outDoc) {
  if (node.nodeType === Node.TEXT_NODE) {
    return outDoc.createTextNode(node.nodeValue || '');
  }

  if (node.nodeType !== Node.ELEMENT_NODE) {
    return outDoc.createDocumentFragment();
  }

  const tag = node.tagName.toUpperCase();

  if (DROP_ENTIRE_TAGS.has(tag)) {
    return outDoc.createDocumentFragment();
  }

  // İzin verilmeyen etiketlerin yalnızca iç metnini güvenli şekilde koru
  if (!ALLOWED_TAGS.has(tag)) {
    const frag = outDoc.createDocumentFragment();
    for (const child of node.childNodes) {
      frag.appendChild(cleanNode(child, outDoc));
    }
    return frag;
  }

  // <font> etiketini modern ve esnek <span> etiketine çevir
  let outTag = tag === 'FONT' ? 'span' : tag.toLowerCase();
  const el = outDoc.createElement(outTag);

  const styles = [];
  if (tag === 'FONT') {
    const colorAttr = (node.getAttribute('color') || '').trim();
    if (colorAttr && SAFE_COLOR_RE.test(colorAttr)) {
      styles.push(`color:${colorAttr}`);
    }
    const sizeAttr = (node.getAttribute('size') || '').trim();
    if (sizeAttr && FONT_SIZE_MAP[sizeAttr]) {
      styles.push(`font-size:${FONT_SIZE_MAP[sizeAttr]}`);
    } else if (sizeAttr && SAFE_SIZE_RE.test(sizeAttr)) {
      styles.push(`font-size:${sizeAttr}`);
    }
  }

  const rawStyle = node.getAttribute('style');
  if (rawStyle) {
    const cleaned = sanitizeStyleAttribute(rawStyle);
    if (cleaned) styles.push(cleaned);
  }

  if (styles.length > 0) {
    el.setAttribute('style', styles.join(';'));
  }

  for (const child of node.childNodes) {
    el.appendChild(cleanNode(child, outDoc));
  }

  return el;
}

/**
 * Verilen metindeki basit HTML biçimlendirme etiketlerini güvenli HTML çıktısına çevirir.
 */
export function sanitizeRichText(raw) {
  const str = String(raw || '');
  if (!str) return '';

  // Hiç '<' yoksa hızlı yol (yalnızca HTML kaçışı)
  if (!str.includes('<')) {
    return str
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  try {
    const parser = new DOMParser();
    const parsed = parser.parseFromString(`<div>${str}</div>`, 'text/html');
    const sourceRoot = parsed.body.firstElementChild;
    if (!sourceRoot) return '';

    const container = document.createElement('div');
    for (const child of sourceRoot.childNodes) {
      container.appendChild(cleanNode(child, document));
    }
    return container.innerHTML;
  } catch {
    return str
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }
}

/**
 * Arama, Android bildirimi ve Google Takvim başlığı için HTML etiketlerini temizleyip sade metin döndürür.
 */
export function stripHtmlToPlainText(raw) {
  const str = String(raw || '');
  if (!str || !str.includes('<')) return str;

  try {
    const withNewlines = str.replace(/<\s*br\s*\/?>/gi, ' ');
    const parser = new DOMParser();
    const parsed = parser.parseFromString(`<div>${withNewlines}</div>`, 'text/html');
    const root = parsed.body.firstElementChild;
    if (!root) return str;
    root.querySelectorAll('script, style').forEach((n) => n.remove());
    return (root.textContent || '').replace(/\s+/g, ' ').trim();
  } catch {
    return str.replace(/<[^>]*>/g, '').trim();
  }
}
