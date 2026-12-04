/**
 * Not Defteri Renk Uyumu (Otomatik Çerçeve & Üst Şerit) ve Şifre Kilit Yardımcıları
 */

export const NOTE_COLOR_PRESETS = [
  { name: 'Kömür', bg: '#24262b' },
  { name: 'Kırmızı', bg: '#3b1d20' },
  { name: 'Turuncu', bg: '#3d2817' },
  { name: 'Sarı', bg: '#3a3318' },
  { name: 'Yeşil', bg: '#1d3321' },
  { name: 'Mavi', bg: '#1a2b3d' },
  { name: 'Mor', bg: '#2c1f3a' },
  { name: 'Bordo', bg: '#3a1e2e' }
];

function hexToRgb(hex) {
  const clean = String(hex || '#24262b').replace('#', '').trim();
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean;
  const num = parseInt(full, 16);
  if (Number.isNaN(num)) return { r: 36, g: 38, b: 43 };
  return {
    r: (num >> 16) & 255,
    g: (num >> 8) & 255,
    b: num & 255
  };
}

function rgbToHex(r, g, b) {
  const clamp = (v) => Math.max(0, Math.min(255, Math.round(v)));
  return (
    '#' +
    [clamp(r), clamp(g), clamp(b)]
      .map((v) => v.toString(16).padStart(2, '0'))
      .join('')
  );
}

function rgbToHsl(r, g, b) {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const d = max - min;
  let h = 0;
  const l = (max + min) / 2;
  const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));

  if (d !== 0) {
    if (max === rn) h = ((gn - bn) / d + (gn < bn ? 6 : 0)) * 60;
    else if (max === gn) h = ((bn - rn) / d + 2) * 60;
    else h = ((rn - gn) / d + 4) * 60;
  }
  return { h, s, l };
}

function hslToRgb(h, s, l) {
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;
  let rn = 0;
  let gn = 0;
  let bn = 0;

  if (h < 60) [rn, gn, bn] = [c, x, 0];
  else if (h < 120) [rn, gn, bn] = [x, c, 0];
  else if (h < 180) [rn, gn, bn] = [0, c, x];
  else if (h < 240) [rn, gn, bn] = [0, x, c];
  else if (h < 300) [rn, gn, bn] = [x, 0, c];
  else [rn, gn, bn] = [c, 0, x];

  return {
    r: Math.round((rn + m) * 255),
    g: Math.round((gn + m) * 255),
    b: Math.round((bn + m) * 255)
  };
}

function relativeLuminance({ r, g, b }) {
  const lin = (v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

/**
 * Seçilen arka plan rengine göre otomatik uyumlu çerçeve rengi,
 * ColorNote tarzı üst vurgu şeridi ve yüksek okunurluklu yazı rengi hesaplar.
 */
export function deriveNoteTheme(bgHex) {
  const rgb = hexToRgb(bgHex);
  const { h, s, l } = rgbToHsl(rgb.r, rgb.g, rgb.b);
  const lum = relativeLuminance(rgb);
  const isLightBg = lum > 0.42;

  // Çerçeve rengi: aynı tonda dengeli kontrast (koyu zeminde biraz daha aydınlık, açık zeminde koyu)
  const borderL = isLightBg ? Math.max(0.25, l - 0.18) : Math.min(0.68, l + 0.16);
  const borderS = s < 0.08 ? s : Math.min(0.85, s + 0.12);
  const borderRgb = hslToRgb(h, borderS, borderL);

  // Üst 4px şerit rengi: aynı tonda daha canlı vurgu (nötr gri ise uyumlu antrasit-gümüş)
  const accentS = s < 0.08 ? 0.06 : Math.min(0.92, Math.max(0.55, s + 0.25));
  const accentL = s < 0.08
    ? (isLightBg ? 0.35 : 0.56)
    : (isLightBg ? Math.max(0.32, l - 0.24) : Math.min(0.62, Math.max(0.46, l + 0.32)));
  const accentRgb = hslToRgb(h, accentS, accentL);

  return {
    bg: rgbToHex(rgb.r, rgb.g, rgb.b),
    border: rgbToHex(borderRgb.r, borderRgb.g, borderRgb.b),
    accent: rgbToHex(accentRgb.r, accentRgb.g, accentRgb.b),
    text: isLightBg ? '#16181c' : '#f2f4f8',
    textMuted: isLightBg ? '#3d424c' : '#c2c7d1',
    hueKey: s < 0.08 ? 999 : Math.round(h)
  };
}

export function generateSalt() {
  const bytes = new Uint8Array(8);
  if (window.crypto?.getRandomValues) {
    window.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export async function hashNotePassword(password, salt) {
  const input = `${salt}:${String(password)}`;
  if (window.crypto?.subtle) {
    const data = new TextEncoder().encode(input);
    const digest = await window.crypto.subtle.digest('SHA-256', data);
    return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
  }
  // Güvenli olmayan ortam (http fallback) için deterministik basit karma
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

export function sortNotesList(notes, sortMode = 'color') {
  const list = [...notes];
  if (sortMode === 'newest') {
    return list.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  }
  if (sortMode === 'title') {
    return list.sort((a, b) =>
      (a.title || a.content || '').localeCompare(b.title || b.content || '', 'tr-TR')
    );
  }
  // Varsayılan: Renge göre sırala (önce preset sırası, sonra renk tonu, sonra en yeni)
  const presetOrder = new Map(NOTE_COLOR_PRESETS.map((p, idx) => [p.bg.toLowerCase(), idx]));
  return list.sort((a, b) => {
    const aHex = (a.bgColor || '#24262b').toLowerCase();
    const bHex = (b.bgColor || '#24262b').toLowerCase();
    const aIdx = presetOrder.has(aHex) ? presetOrder.get(aHex) : 100 + deriveNoteTheme(aHex).hueKey;
    const bIdx = presetOrder.has(bHex) ? presetOrder.get(bHex) : 100 + deriveNoteTheme(bHex).hueKey;
    if (aIdx !== bIdx) return aIdx - bIdx;
    return (b.updatedAt || 0) - (a.updatedAt || 0);
  });
}
