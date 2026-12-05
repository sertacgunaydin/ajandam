import { GOOGLE_CALENDAR_CONFIG, isGoogleClientIdValid } from './google-calendar-config.js';
import { stripHtmlToPlainText } from './richtext.js';

const CLIENT_ID_STORAGE = 'ajandam_gcal_client_id_v1';
const AUTOSYNC_STORAGE = 'ajandam_gcal_autosync_v1';
const WAS_CONNECTED_STORAGE = 'ajandam_gcal_was_connected_v1';
const TOKEN_STORAGE = 'ajandam_gcal_token_v1';
const GTASKS_LIST_ID_STORAGE = 'ajandam_gtasks_list_id_v1';

const CALENDAR_SCOPE = 'https://www.googleapis.com/auth/calendar.events';
const TASKS_SCOPE = 'https://www.googleapis.com/auth/tasks';
const GOOGLE_SCOPES = `${CALENDAR_SCOPE} ${TASKS_SCOPE}`;
const CALENDAR_API_BASE = 'https://www.googleapis.com/calendar/v3';
const TASKS_API_BASE = 'https://tasks.googleapis.com/tasks/v1';
const AJANDAM_DESC_MARKER = 'Haftalık Ajandam';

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

function parseCompletedFromSummary(rawSummary) {
  const trimmed = String(rawSummary || '').trim();
  if (/^[✓✔]\s*/.test(trimmed)) {
    return {
      completed: true,
      text: trimmed.replace(/^[✓✔]\s*/, '').trim()
    };
  }
  return {
    completed: false,
    text: trimmed
  };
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
    this.wasConnected = localStorage.getItem(WAS_CONNECTED_STORAGE) === 'true';
    this.accessToken = null;
    this.tokenExpiresAt = 0;
    this.grantedScope = '';
    this.tasksListId = localStorage.getItem(GTASKS_LIST_ID_STORAGE) || null;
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

  isExpiringSoon() {
    return Boolean(this.accessToken && Date.now() >= this.tokenExpiresAt - 5 * 60 * 1000);
  }

  hasConnectedBefore() {
    return this.wasConnected;
  }

  hasTasksPermission() {
    return this.isConnected() && String(this.grantedScope || '').includes('tasks');
  }

  restoreSessionToken() {
    try {
      // localStorage kullan: Android PWA arka plana gidince oturum silinmesin
      const raw = localStorage.getItem(TOKEN_STORAGE) || sessionStorage.getItem(TOKEN_STORAGE);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (parsed.accessToken && parsed.expiresAt && Date.now() < parsed.expiresAt - 15000) {
        this.accessToken = parsed.accessToken;
        this.tokenExpiresAt = parsed.expiresAt;
        this.grantedScope = parsed.scope || '';
        localStorage.setItem(TOKEN_STORAGE, raw);
      } else {
        localStorage.removeItem(TOKEN_STORAGE);
        sessionStorage.removeItem(TOKEN_STORAGE);
      }
    } catch {
      // ignore
    }
  }

  saveSessionToken(token, expiresInSeconds, scope = '') {
    this.accessToken = token;
    this.tokenExpiresAt = Date.now() + Number(expiresInSeconds || 3500) * 1000;
    this.grantedScope = scope || GOOGLE_SCOPES;
    this.wasConnected = true;
    localStorage.setItem(WAS_CONNECTED_STORAGE, 'true');
    try {
      const payload = JSON.stringify({
        accessToken: this.accessToken,
        expiresAt: this.tokenExpiresAt,
        scope: this.grantedScope
      });
      localStorage.setItem(TOKEN_STORAGE, payload);
    } catch {
      // ignore
    }
  }

  clearSessionToken({ forgetDevice = false } = {}) {
    this.accessToken = null;
    this.tokenExpiresAt = 0;
    this.grantedScope = '';
    if (forgetDevice) {
      this.wasConnected = false;
      this.tasksListId = null;
      localStorage.removeItem(WAS_CONNECTED_STORAGE);
      localStorage.removeItem(GTASKS_LIST_ID_STORAGE);
    }
    try {
      localStorage.removeItem(TOKEN_STORAGE);
      sessionStorage.removeItem(TOKEN_STORAGE);
    } catch {
      // ignore
    }
  }

  async ensureTokenFresh() {
    if (this.isConnected() && !this.isExpiringSoon()) {
      return { ok: true };
    }
    if (!this.isConfigured() || !this.wasConnected) {
      return { ok: false };
    }
    return this.connect({ silent: true });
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
        label: 'Bağlı',
        detail: `${this.getAccountHint()} takvimiyle çift yönlü bağlı (sarı · tam gün etkinlik).`
      };
    }
    return {
      state: 'disconnected',
      autoSync: this.autoSync,
      label: 'Bağlı Değil',
      detail: `${this.getAccountHint()} hesabıyla bağlanarak cihazlar arası senkronizasyonu başlat.`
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
      let settled = false;
      const finish = (val) => {
        if (settled) return;
        settled = true;
        resolve(val);
      };

      // Sessiz yenileme zaman aşımı (popup engellenirse takılmasın)
      if (silent) {
        setTimeout(() => finish({ ok: false, reason: 'Sessiz oturum yenilenemedi.' }), 6000);
      }

      try {
        this.tokenClient = window.google.accounts.oauth2.initTokenClient({
          client_id: this.clientId,
          scope: GOOGLE_SCOPES,
          hint: GOOGLE_CALENDAR_CONFIG.accountHint,
          callback: (resp) => {
            if (resp && resp.access_token) {
              this.saveSessionToken(resp.access_token, resp.expires_in, resp.scope || '');
              this.emitStatus();
              finish({ ok: true });
            } else {
              this.emitStatus();
              finish({
                ok: false,
                reason: resp?.error_description || resp?.error || 'Google oturumu açılamadı.'
              });
            }
          },
          error_callback: (err) => {
            this.emitStatus();
            finish({
              ok: false,
              reason: err?.message || 'Google giriş penceresi kapatıldı veya engellendi.'
            });
          }
        });

        this.tokenClient.requestAccessToken({
          prompt: silent ? '' : '',
          login_hint: GOOGLE_CALENDAR_CONFIG.accountHint
        });
      } catch (err) {
        finish({
          ok: false,
          reason: err?.message || 'Google yetkilendirmesi başlatılamadı.'
        });
      }
    });
  }

  disconnect() {
    // Yalnızca bu cihazdaki yerel oturumu temizle; diğer cihazlardaki Google iznini iptal etme!
    this.clearSessionToken({ forgetDevice: true });
    this.emitStatus();
  }

  buildEventPayload(task, dateKey, category = null) {
    const prefix = task.completed ? '✓ ' : '';
    const plainSummary = stripHtmlToPlainText(task.text) || task.text;
    const hasHtml = String(task.text || '').includes('<');
    return {
      summary: `${prefix}${plainSummary}`,
      description: 'Haftalık Ajandam uygulaması üzerinden senkronize edildi.',
      start: { date: dateKey },
      end: { date: nextDateKey(dateKey) },
      colorId: GOOGLE_CALENDAR_CONFIG.eventColorId, // "5" = Sarı (Banana)
      transparency: 'transparent',
      extendedProperties: {
        private: {
          ajandam: '1',
          ajandamTaskId: String(task.id || ''),
          ajandamRawText: hasHtml ? String(task.text).slice(0, 900) : '',
          ajandamCategoryId: category ? String(category.id || '') : '',
          ajandamCategoryName: category ? String(category.name || '') : '',
          ajandamCategoryColor: category ? String(category.color || '') : ''
        }
      }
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
        this.clearSessionToken({ forgetDevice: false });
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
      return { ok: false, status: 0, error: err?.message || 'İnternet bağlantısı yok.' };
    }
  }

  async upsertWeeklyTaskEvent(task, dateKey, { force = false, category = null } = {}) {
    if ((!force && !this.autoSync) || !this.isConnected()) {
      return { ok: false, skipped: true };
    }

    const calId = encodeURIComponent(GOOGLE_CALENDAR_CONFIG.calendarId);
    const payload = this.buildEventPayload(task, dateKey, category);

    if (task.gcalEventId) {
      const eventId = encodeURIComponent(task.gcalEventId);
      const patchRes = await this.apiFetch(`/calendars/${calId}/events/${eventId}`, {
        method: 'PATCH',
        body: JSON.stringify(payload)
      });
      if (patchRes.ok && patchRes.data?.id) {
        return {
          ok: true,
          eventId: patchRes.data.id,
          remoteUpdatedAt: patchRes.data.updated ? Date.parse(patchRes.data.updated) : Date.now()
        };
      }
      if (patchRes.status !== 404 && patchRes.status !== 410) {
        return patchRes;
      }
    }

    const postRes = await this.apiFetch(`/calendars/${calId}/events`, {
      method: 'POST',
      body: JSON.stringify(payload)
    });

    if (postRes.ok && postRes.data?.id) {
      return {
        ok: true,
        eventId: postRes.data.id,
        remoteUpdatedAt: postRes.data.updated ? Date.parse(postRes.data.updated) : Date.now()
      };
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
    if (res.ok || res.status === 404 || res.status === 410) {
      return { ok: true };
    }
    return res;
  }

  /**
   * Google Takvim'den Haftalık Ajandam'a ait tüm tam gün sarı etkinlikleri çeker.
   * Hem yeni etiketli (extendedProperties.private.ajandam === '1') hem de önceden eklenen
   * ("Haftalık Ajandam" açıklamalı) etkinlikleri yakalar.
   */
  async fetchAjandamEvents() {
    if (!this.isConnected()) {
      return { ok: false, error: 'Google Takvim oturumu açık değil.' };
    }

    const calId = encodeURIComponent(GOOGLE_CALENDAR_CONFIG.calendarId);
    const now = new Date();
    const minDate = new Date(now.getFullYear() - 1, now.getMonth(), 1);
    const maxDate = new Date(now.getFullYear() + 2, now.getMonth(), 1);

    const minDateKey = `${minDate.getFullYear()}-${String(minDate.getMonth() + 1).padStart(2, '0')}-01`;
    const maxDateKey = `${maxDate.getFullYear()}-${String(maxDate.getMonth() + 1).padStart(2, '0')}-01`;

    let pageToken = null;
    const matched = [];

    do {
      const params = new URLSearchParams({
        singleEvents: 'true',
        maxResults: '250',
        timeMin: minDate.toISOString(),
        timeMax: maxDate.toISOString()
      });
      if (pageToken) params.set('pageToken', pageToken);

      const res = await this.apiFetch(`/calendars/${calId}/events?${params.toString()}`);
      if (!res.ok) return res;

      const items = res.data?.items || [];
      for (const ev of items) {
        if (!ev || ev.status === 'cancelled') continue;
        if (!ev.start?.date) continue; // Yalnızca tam gün etkinlikler

        const isAjandamTagged = ev.extendedProperties?.private?.ajandam === '1';
        const hasDescMarker = typeof ev.description === 'string' && ev.description.includes(AJANDAM_DESC_MARKER);
        if (!isAjandamTagged && !hasDescMarker) continue;

        const { completed, text } = parseCompletedFromSummary(ev.summary);
        if (!text) continue;

        const priv = ev.extendedProperties?.private || {};
        const rawText =
          priv.ajandamRawText && stripHtmlToPlainText(priv.ajandamRawText) === text
            ? priv.ajandamRawText
            : text;
        matched.push({
          eventId: ev.id,
          taskId: priv.ajandamTaskId || null,
          categoryId: priv.ajandamCategoryId || null,
          categoryName: priv.ajandamCategoryName || null,
          categoryColor: priv.ajandamCategoryColor || null,
          dateKey: ev.start.date,
          text: rawText,
          completed,
          updatedAt: ev.updated ? Date.parse(ev.updated) : Date.now()
        });
      }

      pageToken = res.data?.nextPageToken || null;
    } while (pageToken);

    return {
      ok: true,
      events: matched,
      windowStart: minDateKey,
      windowEnd: maxDateKey
    };
  }

  /* ========================================================================
     Google Görevler (Google Tasks) — "Ajandam Notlar" Çift Yönlü Senkronizasyon
     ======================================================================== */

  async tasksApiFetch(path, options = {}) {
    if (!this.isConnected()) {
      return { ok: false, status: 401, error: 'Google oturumu açık değil.' };
    }
    try {
      const res = await fetch(`${TASKS_API_BASE}${path}`, {
        ...options,
        headers: {
          Authorization: `Bearer ${this.accessToken}`,
          'Content-Type': 'application/json',
          ...(options.headers || {})
        }
      });

      if (res.status === 401) {
        this.clearSessionToken({ forgetDevice: false });
        this.emitStatus();
        return { ok: false, status: 401, error: 'Google oturumu sona erdi. Tekrar bağlan.' };
      }

      if (res.status === 204 || res.status === 410) {
        return { ok: true, status: res.status, data: null };
      }

      const data = await res.json().catch(() => null);
      if (!res.ok) {
        const msg = data?.error?.message || `Google Tasks hatası (${res.status})`;
        return { ok: false, status: res.status, error: msg };
      }
      return { ok: true, status: res.status, data };
    } catch (err) {
      return { ok: false, status: 0, error: err?.message || 'İnternet bağlantısı yok.' };
    }
  }

  async ensureTasksListId() {
    if (!this.isConnected()) return { ok: false, error: 'Google oturumu açık değil.' };

    const targetTitle = (GOOGLE_CALENDAR_CONFIG.tasksListTitle || 'Ajandam Notlar').trim();

    if (this.tasksListId) {
      const check = await this.tasksApiFetch(`/users/@me/lists/${encodeURIComponent(this.tasksListId)}`);
      if (check.ok && check.data?.id) {
        return { ok: true, listId: check.data.id };
      }
      if (check.status === 403) {
        return check;
      }
      this.tasksListId = null;
      localStorage.removeItem(GTASKS_LIST_ID_STORAGE);
    }

    const listRes = await this.tasksApiFetch('/users/@me/lists?maxResults=100');
    if (!listRes.ok) return listRes;

    const lists = listRes.data?.items || [];
    const existing = lists.find(
      (l) => (l.title || '').trim().toLocaleLowerCase('tr-TR') === targetTitle.toLocaleLowerCase('tr-TR')
    );

    if (existing && existing.id) {
      this.tasksListId = existing.id;
      localStorage.setItem(GTASKS_LIST_ID_STORAGE, existing.id);
      return { ok: true, listId: existing.id };
    }

    const createRes = await this.tasksApiFetch('/users/@me/lists', {
      method: 'POST',
      body: JSON.stringify({ title: targetTitle })
    });
    if (!createRes.ok || !createRes.data?.id) return createRes;

    this.tasksListId = createRes.data.id;
    localStorage.setItem(GTASKS_LIST_ID_STORAGE, createRes.data.id);
    return { ok: true, listId: createRes.data.id };
  }

  async fetchNotesFromGoogleTasks() {
    if (!this.hasTasksPermission()) {
      return { ok: false, needsScope: true, error: 'Google Görevler izni için tekrar bağlan.' };
    }

    const listInfo = await this.ensureTasksListId();
    if (!listInfo.ok) return listInfo;

    const listId = encodeURIComponent(listInfo.listId);
    let pageToken = null;
    const notes = [];

    do {
      const params = new URLSearchParams({
        showCompleted: 'true',
        showHidden: 'true',
        maxResults: '100'
      });
      if (pageToken) params.set('pageToken', pageToken);

      const res = await this.tasksApiFetch(`/lists/${listId}/tasks?${params.toString()}`);
      if (!res.ok) return res;

      for (const item of res.data?.items || []) {
        if (!item || item.deleted) continue;
        const title = (item.title || '').trim();
        const content = (item.notes || '').trim();
        if (!title && !content) continue;
        notes.push({
          gtaskId: item.id,
          title,
          content,
          updatedAt: item.updated ? Date.parse(item.updated) : Date.now()
        });
      }

      pageToken = res.data?.nextPageToken || null;
    } while (pageToken);

    return { ok: true, notes };
  }

  async upsertNoteToGoogleTasks(note) {
    // Şifreli notlar kesinlikle Google Tasks'a gönderilmez!
    if (!note || note.locked) return { ok: false, skipped: true };
    if (!this.hasTasksPermission()) return { ok: false, skipped: true };

    const listInfo = await this.ensureTasksListId();
    if (!listInfo.ok) return listInfo;

    const listId = encodeURIComponent(listInfo.listId);
    const payload = {
      title: (note.title || 'Başlıksız Not').slice(0, 1024),
      notes: note.content || ''
    };

    if (note.gtaskId) {
      const patchRes = await this.tasksApiFetch(
        `/lists/${listId}/tasks/${encodeURIComponent(note.gtaskId)}`,
        { method: 'PATCH', body: JSON.stringify(payload) }
      );
      if (patchRes.ok && patchRes.data?.id) {
        return {
          ok: true,
          gtaskId: patchRes.data.id,
          remoteUpdatedAt: patchRes.data.updated ? Date.parse(patchRes.data.updated) : Date.now()
        };
      }
      if (patchRes.status !== 404 && patchRes.status !== 410) {
        return patchRes;
      }
    }

    const postRes = await this.tasksApiFetch(`/lists/${listId}/tasks`, {
      method: 'POST',
      body: JSON.stringify(payload)
    });
    if (postRes.ok && postRes.data?.id) {
      return {
        ok: true,
        gtaskId: postRes.data.id,
        remoteUpdatedAt: postRes.data.updated ? Date.parse(postRes.data.updated) : Date.now()
      };
    }
    return postRes;
  }

  async deleteNoteFromGoogleTasks(gtaskId) {
    if (!gtaskId || !this.hasTasksPermission()) return { ok: false, skipped: true };
    const listInfo = await this.ensureTasksListId();
    if (!listInfo.ok) return listInfo;

    const listId = encodeURIComponent(listInfo.listId);
    const res = await this.tasksApiFetch(
      `/lists/${listId}/tasks/${encodeURIComponent(gtaskId)}`,
      { method: 'DELETE' }
    );
    if (res.ok || res.status === 404 || res.status === 410) return { ok: true };
    return res;
  }
}
