import { GOOGLE_CALENDAR_CONFIG, isGoogleClientIdValid } from './google-calendar-config.js';

const CLIENT_ID_STORAGE = 'ajandam_gcal_client_id_v1';
const AUTOSYNC_STORAGE = 'ajandam_gcal_autosync_v1';
const TOKEN_SESSION_STORAGE = 'ajandam_gcal_token_v1';

const CALENDAR_SCOPE = 'https://www.googleapis.com/auth/calendar.events';
const CALENDAR_API_BASE = 'https://www.googleapis.com/calendar/v3';

function nextDateKey(dateKey) {
  const [y, m, d] = dateKey.split('-').map(Number);
  const dt = new Date(y, m - 1, d + 1);
  const yy = dt.getFullYear();
  const mm = String(dt.getMonth() + 1).padStart(2, '0');
  const dd = String(dt.getDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

function toCompactDate(dateKey) {
  return dateKey.replace(/-/g, '');
}

/**
 * OAuth kurulumu yapılmadan önce bile tek tıkla Google Takvim'de tam gün etkinlik açmak için link üretir.
 */
export function buildGoogleCalendarTemplateUrl(taskText, dateKey) {
  const start = toCompactDate(dateKey);
  const end = toCompactDate(nextDateKey(dateKey));
  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: taskText,
    dates: `${start}/${end}`,
    details: 'Haftalık Ajandam üzerinden eklendi'
  });
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

export class GoogleCalendarSync {
  constructor({ onStatusChange } = {}) {
    this.onStatusChange = onStatusChange || (() => {});

    this.clientId = this.loadClientId();
    this.autoSync = this.loadAutoSync();
    this.accessToken = null;
    this.tokenExpiresAt = 0;
    this.tokenClient = null;
    this.gisLoaded = false;

    this.restoreSessionToken();
  }

  loadClientId() {
    const saved = (localStorage.getItem(CLIENT_ID_STORAGE) || '').trim();
    if (isGoogleClientIdValid(saved)) return saved;
    if (isGoogleClientIdValid(GOOGLE_CALENDAR_CONFIG.clientId)) {
      return GOOGLE_CALENDAR_CONFIG.clientId;
    }
    return saved || '';
  }

  setClientId(newClientId) {
    const clean = String(newClientId || '').trim();
    this.clientId = clean;
    if (clean) {
      localStorage.setItem(CLIENT_ID_STORAGE, clean);
    } else {
      localStorage.removeItem(CLIENT_ID_STORAGE);
    }
    this.tokenClient = null;
    this.emitStatus();
    return this.isConfigured();
  }

  getClientId() {
    return this.clientId;
  }

  getAccountHint() {
    return GOOGLE_CALENDAR_CONFIG.accountHint;
  }

  loadAutoSync() {
    const raw = localStorage.getItem(AUTOSYNC_STORAGE);
    return raw === null ? true : raw === 'true';
  }

  setAutoSync(enabled) {
    this.autoSync = Boolean(enabled);
    localStorage.setItem(AUTOSYNC_STORAGE, String(this.autoSync));
    this.emitStatus();
  }

  isConfigured() {
    return isGoogleClientIdValid(this.clientId);
  }

  isConnected() {
    return Boolean(this.accessToken && Date.now() < this.tokenExpiresAt - 15000);
  }

  restoreSessionToken() {
    try {
      const raw = sessionStorage.getItem(TOKEN_SESSION_STORAGE);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (parsed.accessToken && parsed.expiresAt && Date.now() < parsed.expiresAt - 15000) {
        this.accessToken = parsed.accessToken;
        this.tokenExpiresAt = parsed.expiresAt;
      } else {
        sessionStorage.removeItem(TOKEN_SESSION_STORAGE);
      }
    } catch {
      // ignore
    }
  }

  saveSessionToken(token, expiresInSeconds) {
    this.accessToken = token;
    this.tokenExpiresAt = Date.now() + Number(expiresInSeconds || 3500) * 1000;
    try {
      sessionStorage.setItem(
        TOKEN_SESSION_STORAGE,
        JSON.stringify({
          accessToken: this.accessToken,
          expiresAt: this.tokenExpiresAt
        })
      );
    } catch {
      // ignore
    }
  }

  clearSessionToken() {
    this.accessToken = null;
    this.tokenExpiresAt = 0;
    try {
      sessionStorage.removeItem(TOKEN_SESSION_STORAGE);
    } catch {
      // ignore
    }
  }

  getStatus() {
    if (!this.isConfigured()) {
      return {
        state: 'unconfigured',
        autoSync: this.autoSync,
        label: 'Kurulum Gerekli',
        detail: `Otomatik eşitleme için ücretsiz Google OAuth Client ID girin (${this.getAccountHint()}).`
      };
    }
    if (this.isConnected()) {
      return {
        state: 'connected',
        autoSync: this.autoSync,
        label: 'Bağlı (Sarı · Tam Gün)',
        detail: `${this.getAccountHint()} takvimine görevler otomatik olarak sarı renkli tam gün etkinliği eklenir.`
      };
    }
    return {
      state: 'disconnected',
      autoSync: this.autoSync,
      label: 'Bağlı Değil',
      detail: `${this.getAccountHint()} hesabıyla oturum açarak otomatik takvim eşitlemeyi başlat.`
    };
  }

  emitStatus() {
    this.onStatusChange(this.getStatus());
  }

  async ensureGisScript() {
    if (window.google?.accounts?.oauth2) {
      this.gisLoaded = true;
      return true;
    }

    return new Promise((resolve) => {
      const existing = document.querySelector('script[data-gis="true"]');
      if (existing) {
        existing.addEventListener('load', () => resolve(Boolean(window.google?.accounts?.oauth2)), { once: true });
        existing.addEventListener('error', () => resolve(false), { once: true });
        setTimeout(() => resolve(Boolean(window.google?.accounts?.oauth2)), 4000);
        return;
      }

      const script = document.createElement('script');
      script.src = 'https://accounts.google.com/gsi/client';
      script.async = true;
      script.defer = true;
      script.dataset.gis = 'true';
      script.onload = () => {
        this.gisLoaded = Boolean(window.google?.accounts?.oauth2);
        resolve(this.gisLoaded);
      };
      script.onerror = () => resolve(false);
      document.head.appendChild(script);
    });
  }

  async connect({ silent = false } = {}) {
    if (!this.isConfigured()) {
      return {
        ok: false,
        reason: 'Önce Google Cloud Console üzerinden aldığın ücretsiz Client ID bilgisini girmelisin.'
      };
    }

    const loaded = await this.ensureGisScript();
    if (!loaded || !window.google?.accounts?.oauth2) {
      return {
        ok: false,
        reason: 'Google giriş servisi yüklenemedi. İnternet bağlantını kontrol et.'
      };
    }

    return new Promise((resolve) => {
      try {
        this.tokenClient = window.google.accounts.oauth2.initTokenClient({
          client_id: this.clientId,
          scope: CALENDAR_SCOPE,
          hint: GOOGLE_CALENDAR_CONFIG.accountHint,
          callback: (resp) => {
            if (resp && resp.access_token) {
              this.saveSessionToken(resp.access_token, resp.expires_in);
              this.emitStatus();
              resolve({ ok: true });
            } else {
              this.emitStatus();
              resolve({
                ok: false,
                reason: resp?.error_description || resp?.error || 'Google oturumu açılamadı.'
              });
            }
          },
          error_callback: (err) => {
            this.emitStatus();
            resolve({
              ok: false,
              reason: err?.message || 'Google giriş penceresi kapatıldı veya engellendi.'
            });
          }
        });

        this.tokenClient.requestAccessToken({
          prompt: silent ? '' : 'consent',
          login_hint: GOOGLE_CALENDAR_CONFIG.accountHint
        });
      } catch (err) {
        resolve({
          ok: false,
          reason: err?.message || 'Google yetkilendirmesi başlatılamadı.'
        });
      }
    });
  }

  disconnect() {
    const token = this.accessToken;
    this.clearSessionToken();
    if (token && window.google?.accounts?.oauth2?.revoke) {
      try {
        window.google.accounts.oauth2.revoke(token, () => {});
      } catch {
        // ignore
      }
    }
    this.emitStatus();
  }

  buildEventPayload(task, dateKey) {
    const prefix = task.completed ? '✓ ' : '';
    return {
      summary: `${prefix}${task.text}`,
      description: 'Haftalık Ajandam uygulaması üzerinden senkronize edildi.',
      start: { date: dateKey },
      end: { date: nextDateKey(dateKey) },
      colorId: GOOGLE_CALENDAR_CONFIG.eventColorId, // "5" = Sarı (Banana)
      transparency: 'transparent'
    };
  }

  async apiFetch(path, options = {}) {
    if (!this.isConnected()) {
      return { ok: false, status: 401, error: 'Google Takvim oturumu açık değil.' };
    }

    try {
      const res = await fetch(`${CALENDAR_API_BASE}${path}`, {
        ...options,
        headers: {
          Authorization: `Bearer ${this.accessToken}`,
          'Content-Type': 'application/json',
          ...(options.headers || {})
        }
      });

      if (res.status === 401) {
        this.clearSessionToken();
        this.emitStatus();
        return { ok: false, status: 401, error: 'Google oturumu sona erdi. Tekrar bağlan.' };
      }

      if (res.status === 204 || res.status === 410) {
        return { ok: true, status: res.status, data: null };
      }

      const data = await res.json().catch(() => null);
      if (!res.ok) {
        return {
          ok: false,
          status: res.status,
          error: data?.error?.message || `Google Takvim hatası (${res.status})`
        };
      }

      return { ok: true, status: res.status, data };
    } catch (err) {
      return { ok: false, status: 0, error: err?.message || 'Ağ hatası' };
    }
  }

  async upsertWeeklyTaskEvent(task, dateKey) {
    if (!this.autoSync || !this.isConnected()) {
      return { ok: false, skipped: true };
    }

    const calId = encodeURIComponent(GOOGLE_CALENDAR_CONFIG.calendarId);
    const payload = this.buildEventPayload(task, dateKey);

    // Mevcut etkinlik varsa güncelle
    if (task.gcalEventId) {
      const eventId = encodeURIComponent(task.gcalEventId);
      const patchRes = await this.apiFetch(`/calendars/${calId}/events/${eventId}`, {
        method: 'PATCH',
        body: JSON.stringify(payload)
      });
      if (patchRes.ok && patchRes.data?.id) {
        return { ok: true, eventId: patchRes.data.id };
      }
      // Etkinlik Google Takvim'den manuel silindiyse (404/410) yeniden oluştur
      if (patchRes.status !== 404 && patchRes.status !== 410) {
        return patchRes;
      }
    }

    // Yeni tam gün sarı etkinlik oluştur
    const postRes = await this.apiFetch(`/calendars/${calId}/events`, {
      method: 'POST',
      body: JSON.stringify(payload)
    });

    if (postRes.ok && postRes.data?.id) {
      return { ok: true, eventId: postRes.data.id };
    }
    return postRes;
  }

  async deleteWeeklyTaskEvent(eventId) {
    if (!eventId || !this.isConnected()) {
      return { ok: false, skipped: true };
    }
    const calId = encodeURIComponent(GOOGLE_CALENDAR_CONFIG.calendarId);
    const encodedId = encodeURIComponent(eventId);
    const res = await this.apiFetch(`/calendars/${calId}/events/${encodedId}`, {
      method: 'DELETE'
    });
    // 404 veya 410 zaten silinmiş demektir
    if (res.ok || res.status === 404 || res.status === 410) {
      return { ok: true };
    }
    return res;
  }
}
