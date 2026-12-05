import { AgendaStorage } from './storage.js';
import { PinNotificationManager } from './notifications.js';
import { GoogleCalendarSync } from './google-calendar.js';
import {
  NOTE_COLOR_PRESETS,
  deriveNoteTheme,
  generateSalt,
  hashNotePassword,
  sortNotesList
} from './notes.js';
import { sanitizeRichText, stripHtmlToPlainText } from './richtext.js';

const DAY_NAMES = [
  'Pazartesi',
  'Salı',
  'Çarşamba',
  'Perşembe',
  'Cuma',
  'Cumartesi',
  'Pazar'
];

const MONTH_SHORT = [
  'Oca', 'Şub', 'Mar', 'Nis', 'May', 'Haz',
  'Tem', 'Ağu', 'Eyl', 'Eki', 'Kas', 'Ara'
];

const MONTH_FULL = [
  'Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran',
  'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'
];

/* ==========================================================================
   Tarih Yardımcıları (Yerel Saat Dilimi Güvenli)
   ========================================================================== */

function pad2(n) {
  return String(n).padStart(2, '0');
}

function formatDateKey(date) {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

function parseDateKey(key) {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d);
}

function formatMonthKey(year, monthIndex) {
  return `${year}-${pad2(monthIndex + 1)}`;
}

function parseMonthKey(key) {
  const [y, m] = key.split('-').map(Number);
  return { year: y, month: m - 1 };
}

function getMondayOfWeek(date) {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const day = (d.getDay() + 6) % 7; // Pzt=0 ... Paz=6
  d.setDate(d.getDate() - day);
  return d;
}

function addDays(date, days) {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  d.setDate(d.getDate() + days);
  return d;
}

function formatShortDate(date) {
  return `${date.getDate()} ${MONTH_SHORT[date.getMonth()]}`;
}

function formatFullTurkishDate(date) {
  const dayIndex = (date.getDay() + 6) % 7;
  return `${DAY_NAMES[dayIndex]} · ${date.getDate()} ${MONTH_SHORT[date.getMonth()]} ${date.getFullYear()}`;
}

function formatMonthLabel(year, monthIndex) {
  return `${MONTH_FULL[monthIndex]} ${year}`;
}

function generateId(prefix = 't') {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/* ==========================================================================
   Uygulama Durumu & DOM Referansları
   ========================================================================== */

const el = {
  headerYear: document.getElementById('header-year'),
  btnCalendar: document.getElementById('btn-calendar'),
  btnSearch: document.getElementById('btn-search'),
  btnPrevWeek: document.getElementById('btn-prev-week'),
  btnNextWeek: document.getElementById('btn-next-week'),
  btnTodayPill: document.getElementById('btn-today-pill'),
  btnLogoFocusToday: document.getElementById('btn-logo-focus-today'),
  btnNotes: document.getElementById('btn-notes'),
  btnMonthlyPlan: document.getElementById('btn-monthly-plan'),
  btnMenu: document.getElementById('btn-menu'),
  syncDot: document.getElementById('sync-dot'),
  weekProgressTrack: document.getElementById('week-progress-track'),
  weekProgressFill: document.getElementById('week-progress-fill'),

  ptrIndicator: document.getElementById('ptr-indicator'),
  ptrText: document.getElementById('ptr-text'),

  weekViewport: document.getElementById('week-viewport'),
  weekGrid: document.getElementById('week-grid'),

  // Aylık Plan Drawer
  monthlyView: document.getElementById('monthly-view'),
  btnCloseMonthly: document.getElementById('btn-close-monthly'),
  btnPrevMonthPlan: document.getElementById('btn-prev-month-plan'),
  btnNextMonthPlan: document.getElementById('btn-next-month-plan'),
  monthlyPlanLabel: document.getElementById('monthly-plan-label'),
  btnAddMonthlyTask: document.getElementById('btn-add-monthly-task'),
  monthlyTaskBody: document.getElementById('monthly-task-body'),
  btnToggleCountdownForm: document.getElementById('btn-toggle-countdown-form'),
  countdownForm: document.getElementById('countdown-form'),
  countdownTitleInput: document.getElementById('countdown-title-input'),
  countdownDateInput: document.getElementById('countdown-date-input'),
  monthlyCountdownsList: document.getElementById('monthly-countdowns-list'),
  monthlyReportPct: document.getElementById('monthly-report-pct'),
  monthlyReportSummary: document.getElementById('monthly-report-summary'),
  monthlyReportBarFill: document.getElementById('monthly-report-bar-fill'),
  monthlyReportCategories: document.getElementById('monthly-report-categories'),
  monthlyNotesInput: document.getElementById('monthly-notes-input'),
  monthlyNoteStatus: document.getElementById('monthly-note-status'),

  // Not Defteri Drawer & Modalları
  notesView: document.getElementById('notes-view'),
  btnCloseNotes: document.getElementById('btn-close-notes'),
  btnSyncNotesGtasks: document.getElementById('btn-sync-notes-gtasks'),
  btnNewNote: document.getElementById('btn-new-note'),
  notesSortSelect: document.getElementById('notes-sort-select'),
  notesSearchInput: document.getElementById('notes-search-input'),
  notesGrid: document.getElementById('notes-grid'),

  noteModal: document.getElementById('note-modal'),
  noteModalCard: document.getElementById('note-modal-card'),
  noteModalTitle: document.getElementById('note-modal-title'),
  btnCloseNoteModal: document.getElementById('btn-close-note-modal'),
  noteForm: document.getElementById('note-form'),
  noteReadView: document.getElementById('note-read-view'),
  noteReadTitle: document.getElementById('note-read-title'),
  noteReadContent: document.getElementById('note-read-content'),
  noteEditFields: document.getElementById('note-edit-fields'),
  noteTitleInput: document.getElementById('note-title-input'),
  noteContentInput: document.getElementById('note-content-input'),
  noteColorSwatches: document.getElementById('note-color-swatches'),
  noteCustomColor: document.getElementById('note-custom-color'),
  btnNoteLockToggle: document.getElementById('btn-note-lock-toggle'),
  noteLockBtnLabel: document.getElementById('note-lock-btn-label'),
  notePasswordPanel: document.getElementById('note-password-panel'),
  notePasswordInput: document.getElementById('note-password-input'),
  notePasswordHint: document.getElementById('note-password-hint'),
  btnDeleteNote: document.getElementById('btn-delete-note'),
  btnCancelNote: document.getElementById('btn-cancel-note'),
  btnEditNote: document.getElementById('btn-edit-note'),
  btnSaveNote: document.getElementById('btn-save-note'),

  noteUnlockModal: document.getElementById('note-unlock-modal'),
  unlockNoteTitle: document.getElementById('unlock-note-title'),
  btnCloseUnlock: document.getElementById('btn-close-unlock'),
  noteUnlockForm: document.getElementById('note-unlock-form'),
  unlockPasswordInput: document.getElementById('unlock-password-input'),
  unlockErrorMsg: document.getElementById('unlock-error-msg'),
  btnCancelUnlock: document.getElementById('btn-cancel-unlock'),

  // Arama
  searchOverlay: document.getElementById('search-overlay'),
  searchInput: document.getElementById('search-input'),
  searchResults: document.getElementById('search-results'),
  btnCloseSearch: document.getElementById('btn-close-search'),

  // Takvim Modalı
  calendarModal: document.getElementById('calendar-modal'),
  btnCalPrev: document.getElementById('btn-cal-prev'),
  btnCalNext: document.getElementById('btn-cal-next'),
  calMonthTitle: document.getElementById('cal-month-title'),
  btnCalToday: document.getElementById('btn-cal-today'),
  btnCloseCalendar: document.getElementById('btn-close-calendar'),
  calDaysGrid: document.getElementById('cal-days-grid'),

  // Görev Modalı
  taskModal: document.getElementById('task-modal'),
  taskModalTitle: document.getElementById('task-modal-title'),
  btnTaskDatePicker: document.getElementById('btn-task-date-picker'),
  taskModalSubtitle: document.getElementById('task-modal-subtitle'),
  btnCloseTask: document.getElementById('btn-close-task'),
  taskForm: document.getElementById('task-form'),
  taskReadBox: document.getElementById('task-read-box'),
  taskEditFields: document.getElementById('task-edit-fields'),
  taskTextInput: document.getElementById('task-text-input'),
  taskCategoryPills: document.getElementById('task-category-pills'),
  btnTaskPinToggle: document.getElementById('btn-task-pin-toggle'),
  btnTaskRepeatToggle: document.getElementById('btn-task-repeat-toggle'),
  taskRepeatBtnLabel: document.getElementById('task-repeat-btn-label'),
  taskRepeatPanel: document.getElementById('task-repeat-panel'),
  repeatTypeSelect: document.getElementById('repeat-type-select'),
  repeatMonthdayRow: document.getElementById('repeat-monthday-row'),
  repeatMonthdayInput: document.getElementById('repeat-monthday-input'),
  repeatCountRow: document.getElementById('repeat-count-row'),
  repeatCountInput: document.getElementById('repeat-count-input'),
  repeatCountUnit: document.getElementById('repeat-count-unit'),
  repeatDeleteConfirm: document.getElementById('repeat-delete-confirm'),
  btnDeleteSingle: document.getElementById('btn-delete-single'),
  btnDeleteSeries: document.getElementById('btn-delete-series'),
  btnDeleteTask: document.getElementById('btn-delete-task'),
  btnCancelTask: document.getElementById('btn-cancel-task'),
  btnEditTask: document.getElementById('btn-edit-task'),
  btnSaveTask: document.getElementById('btn-save-task'),

  // Ayarlar & Senkronizasyon Modalı
  settingsModal: document.getElementById('settings-modal'),
  btnCloseSettings: document.getElementById('btn-close-settings'),
  categoriesCountBadge: document.getElementById('categories-count-badge'),
  settingsCategoriesList: document.getElementById('settings-categories-list'),
  newCatColor: document.getElementById('new-cat-color'),
  newCatName: document.getElementById('new-cat-name'),
  btnAddCategory: document.getElementById('btn-add-category'),
  fontSizeBadge: document.getElementById('font-size-badge'),
  btnFontDec: document.getElementById('btn-font-dec'),
  fontSizeInput: document.getElementById('font-size-input'),
  btnFontInc: document.getElementById('btn-font-inc'),
  btnFontReset: document.getElementById('btn-font-reset'),
  gcalStatusBadge: document.getElementById('gcal-status-badge'),
  gcalStatusDesc: document.getElementById('gcal-status-desc'),
  gcalClientIdInput: document.getElementById('gcal-client-id-input'),
  btnSaveGcalClient: document.getElementById('btn-save-gcal-client'),
  gcalAutosyncCheckbox: document.getElementById('gcal-autosync-checkbox'),
  btnGcalConnect: document.getElementById('btn-gcal-connect'),
  btnGcalDisconnect: document.getElementById('btn-gcal-disconnect'),
  btnGcalSyncAll: document.getElementById('btn-gcal-sync-all'),
  notifPermissionBadge: document.getElementById('notif-permission-badge'),
  pinnedTasksList: document.getElementById('pinned-tasks-list'),
  btnRefreshPinned: document.getElementById('btn-refresh-pinned'),
  btnUnpinAll: document.getElementById('btn-unpin-all'),
  firebaseStatusBadge: document.getElementById('firebase-status-badge'),
  firebaseStatusDesc: document.getElementById('firebase-status-desc'),
  syncKeyInput: document.getElementById('sync-key-input'),
  btnSaveSyncKey: document.getElementById('btn-save-sync-key'),
  btnExportJson: document.getElementById('btn-export-json'),
  inputImportJson: document.getElementById('input-import-json'),
  btnInstallPwa: document.getElementById('btn-install-pwa'),

  toast: document.getElementById('toast'),
  toastMessage: document.getElementById('toast-message'),
  toastActionBtn: document.getElementById('toast-action-btn')
};

const FONT_SIZE_STORAGE = 'ajandam_font_size_v1';
const DEFAULT_FONT_SIZE = 13;

const today = new Date();
let activeWeekMonday = getMondayOfWeek(today);
let focusedDayKey = null; // Tıklanan gün tam ekran odak modu ("YYYY-MM-DD" | null)
let calendarCursor = { year: today.getFullYear(), month: today.getMonth() };
let monthlyCursor = { year: today.getFullYear(), month: today.getMonth() };

let editingContext = null; // { scope, dateKey, targetDateKey, taskId, isPinned, selectedCategoryId }
let editingNoteContext = null; // { noteId, bgColor, wantLocked, existingPassHash, existingPassSalt }
let unlockingNoteId = null;
let notesSortMode = localStorage.getItem('ajandam_notes_sort_v1') || 'color';
let calendarMode = 'navigate'; // 'navigate' | 'pick-task-date'
let calendarSelectedKey = null;
let isDraggingTask = false;
let suppressNextTaskClick = false;
let deferredInstallPrompt = null;
let toastTimer = null;
let toastActionHandler = null;
let noteSaveTimer = null;
let lastAutoSyncAt = 0;

const notifier = new PinNotificationManager();

const gcal = new GoogleCalendarSync({
  onStatusChange: (status) => {
    updateGcalStatusUI(status);
  }
});

const storage = new AgendaStorage({
  onRemoteUpdate: () => {
    renderAll();
    showToast('Bulut verileri güncellendi');
  },
  onStatusChange: (status) => {
    updateSyncStatusUI(status);
  }
});

/* ==========================================================================
   Toast & Yardımcı UI Fonksiyonları
   ========================================================================== */

function applyFontSize(px, { save = true } = {}) {
  const num = Math.max(10, Math.min(22, Math.round(Number(px) || DEFAULT_FONT_SIZE)));
  document.documentElement.style.setProperty('--task-font-size', `${num}px`);
  if (el.fontSizeInput) el.fontSizeInput.value = String(num);
  if (el.fontSizeBadge) el.fontSizeBadge.textContent = `${num}px`;
  if (save) {
    try {
      localStorage.setItem(FONT_SIZE_STORAGE, String(num));
    } catch {
      // ignore
    }
  }
  return num;
}

function loadSavedFontSize() {
  try {
    const raw = localStorage.getItem(FONT_SIZE_STORAGE);
    if (raw) return applyFontSize(parseInt(raw, 10), { save: false });
  } catch {
    // ignore
  }
  return applyFontSize(DEFAULT_FONT_SIZE, { save: false });
}

function showToast(message, duration = 2400, { actionLabel = null, onAction = null } = {}) {
  el.toastMessage.textContent = message;
  toastActionHandler = typeof onAction === 'function' ? onAction : null;

  if (actionLabel && toastActionHandler) {
    el.toastActionBtn.textContent = actionLabel;
    el.toastActionBtn.classList.remove('hidden');
    el.toast.classList.add('has-action');
  } else {
    el.toastActionBtn.classList.add('hidden');
    el.toast.classList.remove('has-action');
  }

  el.toast.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    el.toast.classList.add('hidden');
    el.toast.classList.remove('has-action');
    toastActionHandler = null;
  }, duration);
}

function updateSyncStatusUI(status) {
  el.syncDot.className = 'sync-dot';
  if (status.mode === 'synced' || gcal.isConnected()) el.syncDot.classList.add('synced');
  else if (status.mode === 'syncing' || status.mode === 'connecting') el.syncDot.classList.add('syncing');
  else if (status.mode === 'error') el.syncDot.classList.add('error');
  el.syncDot.title = gcal.isConnected() ? `${status.label} · Google Takvim Bağlı` : status.label;

  el.firebaseStatusBadge.textContent = status.label;
  el.firebaseStatusBadge.className = 'status-pill';
  if (status.mode === 'synced') el.firebaseStatusBadge.classList.add('ok');
  else if (status.mode === 'syncing' || status.mode === 'connecting') el.firebaseStatusBadge.classList.add('warn');
  else if (status.mode === 'error') el.firebaseStatusBadge.classList.add('err');

  el.firebaseStatusDesc.textContent = status.detail;
}

function updateGcalStatusUI(status) {
  if (!el.gcalStatusBadge) return;
  el.gcalStatusBadge.textContent = status.label;
  el.gcalStatusBadge.className = 'status-pill';
  if (status.state === 'connected') el.gcalStatusBadge.classList.add('ok');
  else if (status.state === 'disconnected') el.gcalStatusBadge.classList.add('warn');

  el.gcalStatusDesc.textContent = status.detail;

  const connected = status.state === 'connected';
  el.btnGcalConnect.classList.toggle('hidden', connected);
  el.btnGcalDisconnect.classList.toggle('hidden', !connected);
  el.gcalAutosyncCheckbox.checked = Boolean(status.autoSync);

  if (typeof storage !== 'undefined') {
    updateSyncStatusUI(storage.getStatus());
  }
}

let isSyncingNow = false;

async function syncWeeklyTaskToGcal(dateKey, taskId) {
  if (!gcal.autoSync) return;
  if (!gcal.isConnected()) {
    if (gcal.hasConnectedBefore()) {
      const fresh = await gcal.ensureTokenFresh();
      if (!fresh.ok) return;
    } else {
      return;
    }
  }
  const list = [...getTasksList('weekly', dateKey)];
  const idx = list.findIndex((t) => t.id === taskId);
  if (idx === -1) return;

  const res = await gcal.upsertWeeklyTaskEvent(list[idx], dateKey, {
    category: getCategoryById(list[idx].categoryId)
  });
  if (res.ok && res.eventId) {
    const freshList = [...getTasksList('weekly', dateKey)];
    const freshIdx = freshList.findIndex((t) => t.id === taskId);
    if (freshIdx !== -1) {
      const changed =
        freshList[freshIdx].gcalEventId !== res.eventId ||
        (res.remoteUpdatedAt && freshList[freshIdx].updatedAt !== res.remoteUpdatedAt);
      if (changed) {
        freshList[freshIdx] = {
          ...freshList[freshIdx],
          gcalEventId: res.eventId,
          updatedAt: res.remoteUpdatedAt || freshList[freshIdx].updatedAt
        };
        setTasksList('weekly', dateKey, freshList);
        renderAll();
      }
    }
  } else if (!res.skipped && res.error) {
    showToast(`Google Takvim: ${res.error}`, 3400);
  }
}

/**
 * Çift Yönlü Google Takvim Senkronizasyonu (Telefon <-> Google Takvim <-> Bilgisayar)
 */
async function performTwoWayGcalSync({ allowInteractiveConnect = true, quietIfNoChange = false } = {}) {
  if (isSyncingNow) return { ok: false, busy: true };

  if (!gcal.isConfigured()) {
    if (allowInteractiveConnect) {
      showToast('Önce Google OAuth Client ID girip kaydetmelisin.', 3400);
      el.gcalClientIdInput.focus();
    }
    return { ok: false, reason: 'unconfigured' };
  }

  if (!gcal.isConnected()) {
    if (!allowInteractiveConnect && !gcal.hasConnectedBefore()) {
      return { ok: false, reason: 'not_connected' };
    }
    const conn = await gcal.connect({ silent: !allowInteractiveConnect });
    if (!conn.ok) {
      if (allowInteractiveConnect) {
        showToast(conn.reason, 3600);
      }
      return { ok: false, reason: conn.reason };
    }
  }

  isSyncingNow = true;
  if (el.btnGcalSyncAll) {
    el.btnGcalSyncAll.disabled = true;
    el.btnGcalSyncAll.textContent = 'Senkronize ediliyor...';
  }

  try {
    const fetchRes = await gcal.fetchAjandamEvents();
    if (!fetchRes.ok) {
      showToast(`Google Takvim: ${fetchRes.error || 'Eşitlenemedi'}`, 3500);
      return { ok: false, reason: fetchRes.error };
    }

    const { events, windowStart, windowEnd } = fetchRes;
    const state = storage.getState();
    const weekly = state.weeklyTasks || (state.weeklyTasks = {});

    const remoteEventIds = new Set(events.map((ev) => ev.eventId));
    let pulledCount = 0;
    let updatedCount = 0;
    let removedCount = 0;
    let pushedCount = 0;
    let dirty = false;

    const findLocalMatch = (ev) => {
      // 1. Önce gcalEventId veya ajandamTaskId ile tüm günlerde ara
      for (const [dKey, list] of Object.entries(weekly)) {
        if (!Array.isArray(list)) continue;
        for (let i = 0; i < list.length; i++) {
          const t = list[i];
          if (t.gcalEventId === ev.eventId || (ev.taskId && t.id === ev.taskId)) {
            return { dateKey: dKey, index: i, task: t };
          }
        }
      }
      // 2. Aynı gün ve aynı metinle eşleştir (önceki sürümden kalanlar için tekilleştirme)
      const sameDayList = weekly[ev.dateKey];
      if (Array.isArray(sameDayList)) {
        const normRemote = ev.text.toLocaleLowerCase('tr-TR');
        for (let i = 0; i < sameDayList.length; i++) {
          const t = sameDayList[i];
          if (!t.gcalEventId && (t.text || '').trim().toLocaleLowerCase('tr-TR') === normRemote) {
            return { dateKey: ev.dateKey, index: i, task: t };
          }
        }
      }
      return null;
    };

    const tasksToPush = [];

    const resolveRemoteCategoryId = (ev) => {
      if (!ev.categoryId && !ev.categoryName) return null;
      const cats = getCategories();
      if (ev.categoryId) {
        const byId = cats.find((c) => c.id === ev.categoryId);
        if (byId) {
          if (ev.categoryColor && byId.color !== ev.categoryColor) {
            byId.color = ev.categoryColor;
            dirty = true;
          }
          if (ev.categoryName && byId.name !== ev.categoryName) {
            byId.name = ev.categoryName;
            dirty = true;
          }
          return byId.id;
        }
      }
      if (ev.categoryName) {
        const norm = ev.categoryName.trim().toLocaleLowerCase('tr-TR');
        const byName = cats.find((c) => c.name.trim().toLocaleLowerCase('tr-TR') === norm);
        if (byName) return byName.id;
      }
      // Kategori bu cihazda henüz yoksa otomatik oluştur
      const newCat = {
        id: ev.categoryId || generateId('cat'),
        name: (ev.categoryName || 'Kategori').trim().slice(0, 28),
        color: /^#[0-9a-fA-F]{6}$/.test(ev.categoryColor || '') ? ev.categoryColor : '#7cb342'
      };
      cats.push(newCat);
      dirty = true;
      return newCat.id;
    };

    // A) Uzak Google Takvim etkinliklerini içeri çek / birleştir
    for (const ev of events) {
      const remoteCatId = resolveRemoteCategoryId(ev);
      const match = findLocalMatch(ev);
      if (!match) {
        if (!Array.isArray(weekly[ev.dateKey])) weekly[ev.dateKey] = [];
        weekly[ev.dateKey].push({
          id: ev.taskId || generateId('w'),
          text: ev.text,
          completed: ev.completed,
          categoryId: remoteCatId,
          pinned: false,
          gcalEventId: ev.eventId,
          createdAt: ev.updatedAt,
          updatedAt: ev.updatedAt
        });
        pulledCount++;
        dirty = true;
        continue;
      }

      const localTask = match.task;
      if (localTask.gcalEventId !== ev.eventId) {
        localTask.gcalEventId = ev.eventId;
        dirty = true;
      }

      // Etkinlik Google Takvim'de başka güne taşındıysa yerelde de taşı
      if (match.dateKey !== ev.dateKey) {
        weekly[match.dateKey].splice(match.index, 1);
        if (weekly[match.dateKey].length === 0) delete weekly[match.dateKey];
        if (!Array.isArray(weekly[ev.dateKey])) weekly[ev.dateKey] = [];
        weekly[ev.dateKey].push(localTask);
        updatedCount++;
        dirty = true;
      }

      const localCatId = localTask.categoryId || null;
      const remoteHasCatMeta = Boolean(ev.categoryId || ev.categoryName);
      const catDiffers = remoteHasCatMeta ? localCatId !== remoteCatId : Boolean(localCatId);

      const contentDiffers =
        localTask.text !== ev.text ||
        Boolean(localTask.completed) !== Boolean(ev.completed) ||
        catDiffers;

      if (contentDiffers) {
        const localTime = localTask.updatedAt || 0;
        // Uzak etkinlikte henüz kategori verisi yoksa (eski kayıt), yerel kategoriyi kaybetmeden yukarı gönder
        if (!remoteHasCatMeta && localCatId && localTask.text === ev.text && Boolean(localTask.completed) === Boolean(ev.completed)) {
          tasksToPush.push({ dateKey: ev.dateKey, task: localTask });
        } else if (ev.updatedAt >= localTime) {
          localTask.text = ev.text;
          localTask.completed = ev.completed;
          if (remoteHasCatMeta) {
            localTask.categoryId = remoteCatId;
          }
          localTask.updatedAt = ev.updatedAt;
          if (localTask.completed && localTask.pinned) {
            localTask.pinned = false;
            notifier.unpinTask(localTask.id);
          }
          updatedCount++;
          dirty = true;
        } else {
          tasksToPush.push({ dateKey: ev.dateKey, task: localTask });
        }
      }
    }

    // B) Başka cihazda / Google Takvim'de silinmiş olanları yerelden kaldır + henüz gönderilmemişleri topla
    for (const [dKey, list] of Object.entries(weekly)) {
      if (!Array.isArray(list)) continue;
      for (let i = list.length - 1; i >= 0; i--) {
        const task = list[i];
        if (task.gcalEventId) {
          if (dKey >= windowStart && dKey <= windowEnd && !remoteEventIds.has(task.gcalEventId)) {
            if (task.pinned) notifier.unpinTask(task.id);
            list.splice(i, 1);
            removedCount++;
            dirty = true;
          }
        } else {
          tasksToPush.push({ dateKey: dKey, task });
        }
      }
      if (list.length === 0) delete weekly[dKey];
    }

    // C) Yerelde yeni veya daha güncel olan görevleri Google Takvim'e gönder
    for (const item of tasksToPush) {
      const upRes = await gcal.upsertWeeklyTaskEvent(item.task, item.dateKey, {
        force: true,
        category: getCategoryById(item.task.categoryId)
      });
      if (upRes.ok && upRes.eventId) {
        item.task.gcalEventId = upRes.eventId;
        if (upRes.remoteUpdatedAt) item.task.updatedAt = upRes.remoteUpdatedAt;
        pushedCount++;
        dirty = true;
      }
    }

    if (dirty) {
      storage.commit();
      renderAll();
    }

    const totalChanges = pulledCount + pushedCount + updatedCount + removedCount;
    if (totalChanges > 0) {
      const parts = [];
      if (pulledCount > 0) parts.push(`${pulledCount} alındı`);
      if (pushedCount > 0) parts.push(`${pushedCount} gönderildi`);
      if (updatedCount > 0) parts.push(`${updatedCount} güncellendi`);
      if (removedCount > 0) parts.push(`${removedCount} silindi`);
      showToast(`Senkronize edildi (${parts.join(', ')})`);
    } else if (!quietIfNoChange) {
      showToast('Tüm görevler güncel');
    }

    return { ok: true, pulledCount, pushedCount, updatedCount, removedCount };
  } finally {
    isSyncingNow = false;
    if (el.btnGcalSyncAll) {
      el.btnGcalSyncAll.disabled = false;
      el.btnGcalSyncAll.textContent = 'Şimdi Senkronize Et';
    }
  }
}

async function backgroundAutoSync() {
  if (isSyncingNow || !gcal.isConfigured()) return;
  const now = Date.now();
  if (now - lastAutoSyncAt < 25000) return;

  if (!gcal.isConnected()) {
    if (!gcal.hasConnectedBefore()) return;
    const fresh = await gcal.ensureTokenFresh();
    if (!fresh.ok) return;
  } else if (gcal.isExpiringSoon()) {
    await gcal.ensureTokenFresh();
  }

  lastAutoSyncAt = Date.now();
  await performTwoWayGcalSync({ allowInteractiveConnect: false, quietIfNoChange: true });
  if (gcal.hasTasksPermission()) {
    await performTwoWayNotesGtasksSync({ allowInteractiveConnect: false, quietIfNoChange: true });
  }
}

async function performManualRefreshSync() {
  if (gcal.isConnected()) {
    await performTwoWayGcalSync({ allowInteractiveConnect: false, quietIfNoChange: false });
    return;
  }

  if (gcal.isConfigured() && gcal.hasConnectedBefore()) {
    const res = await performTwoWayGcalSync({ allowInteractiveConnect: false, quietIfNoChange: false });
    if (!res.ok) {
      showToast("Google Takvim oturumu yenilenemedi; 3 nokta menüsünden tekrar bağlan.", 3400);
    }
    return;
  }

  if (storage.firebaseReady) {
    await storage.pushToCloud();
    renderAll();
    showToast('Bulut verileri yenilendi');
    return;
  }

  renderAll();
  showToast("Senkronizasyon için 3 nokta menüsünden Google Takvim'e bağlan.", 3200);
}

/* ==========================================================================
   Görev Verisi Erişim Yardımcıları
   ========================================================================== */

function getTasksList(scope, dateKey) {
  const state = storage.getState();
  const bucket = scope === 'monthly' ? state.monthlyTasks : state.weeklyTasks;
  if (!Array.isArray(bucket[dateKey])) {
    return [];
  }
  return bucket[dateKey];
}

function setTasksList(scope, dateKey, tasks) {
  const state = storage.getState();
  const bucket = scope === 'monthly' ? state.monthlyTasks : state.weeklyTasks;
  if (tasks.length === 0) {
    delete bucket[dateKey];
  } else {
    bucket[dateKey] = tasks;
  }
  storage.commit();
}

function getAllPinnedEntries() {
  const state = storage.getState();
  const pinned = [];

  for (const [dateKey, list] of Object.entries(state.weeklyTasks || {})) {
    if (!Array.isArray(list)) continue;
    const dateObj = parseDateKey(dateKey);
    const label = formatFullTurkishDate(dateObj);
    for (const task of list) {
      if (task.pinned && !task.completed) {
        pinned.push({ scope: 'weekly', dateKey, label, task });
      }
    }
  }

  for (const [monthKey, list] of Object.entries(state.monthlyTasks || {})) {
    if (!Array.isArray(list)) continue;
    const { year, month } = parseMonthKey(monthKey);
    const label = `${formatMonthLabel(year, month)} · Aylık Plan`;
    for (const task of list) {
      if (task.pinned && !task.completed) {
        pinned.push({ scope: 'monthly', dateKey: monthKey, label, task });
      }
    }
  }

  return pinned;
}

function getLabelForContext(scope, dateKey) {
  if (scope === 'monthly') {
    const { year, month } = parseMonthKey(dateKey);
    return `${formatMonthLabel(year, month)} · Aylık Plan`;
  }
  return formatFullTurkishDate(parseDateKey(dateKey));
}

function getNotificationLabel(scope, dateKey) {
  if (scope === 'monthly') {
    const { month } = parseMonthKey(dateKey);
    return MONTH_FULL[month];
  }
  return formatShortDate(parseDateKey(dateKey));
}

/* ==========================================================================
   Kategoriler & Tekrarlama Yardımcıları
   ========================================================================== */

function getCategories() {
  const state = storage.getState();
  if (!Array.isArray(state.categories)) state.categories = [];
  return state.categories;
}

function getCategoryById(catId) {
  if (!catId) return null;
  return getCategories().find((c) => c.id === catId) || null;
}

function daysInMonth(year, monthIndex) {
  return new Date(year, monthIndex + 1, 0).getDate();
}

function getRecurrenceSummaryLabel(rec) {
  if (!rec || !rec.type || rec.type === 'none') return 'Tekrarla';
  if (rec.type === 'daily') return 'Her gün';
  if (rec.type === 'weekly') return 'Her hafta';
  if (rec.type === 'monthly') return `Her ayın ${rec.dayOfMonth}. günü`;
  if (rec.type === 'yearly') return 'Her yıl';
  return 'Tekrarla';
}

function generateRecurrenceDateKeys(baseDateKey, rec) {
  const count = Math.max(2, Math.min(36, parseInt(rec.count, 10) || 12));
  const base = parseDateKey(baseDateKey);
  const dates = [];

  if (rec.type === 'daily') {
    for (let i = 0; i < count; i++) {
      dates.push(formatDateKey(addDays(base, i)));
    }
    return dates;
  }

  if (rec.type === 'weekly') {
    for (let i = 0; i < count; i++) {
      dates.push(formatDateKey(addDays(base, i * 7)));
    }
    return dates;
  }

  if (rec.type === 'monthly') {
    const targetDay = Math.max(1, Math.min(31, parseInt(rec.dayOfMonth, 10) || base.getDate()));
    // Seçilen gün içinde bulunulan ayda henüz geçmediyse bu aydan, geçtiyse gelecek aydan başlat
    let startMonthOffset = targetDay < base.getDate() ? 1 : 0;
    for (let i = 0; i < count; i++) {
      const mTotal = base.getMonth() + startMonthOffset + i;
      const y = base.getFullYear() + Math.floor(mTotal / 12);
      const m = ((mTotal % 12) + 12) % 12;
      const clampedDay = Math.min(targetDay, daysInMonth(y, m));
      dates.push(formatDateKey(new Date(y, m, clampedDay)));
    }
    return dates;
  }

  if (rec.type === 'yearly') {
    const m = base.getMonth();
    const d = base.getDate();
    for (let i = 0; i < count; i++) {
      const y = base.getFullYear() + i;
      const clampedDay = Math.min(d, daysInMonth(y, m));
      dates.push(formatDateKey(new Date(y, m, clampedDay)));
    }
    return dates;
  }

  return [baseDateKey];
}

/* ==========================================================================
   Haftalık Görünüm Render
   ========================================================================== */

function createTaskElement(task, scope, dateKey) {
  const row = document.createElement('div');
  const category = getCategoryById(task.categoryId);
  row.className = `task-item${task.completed ? ' completed' : ''}${category ? ' has-category' : ''}`;
  if (category) {
    row.style.setProperty('--cat-color', category.color);
  }
  row.dataset.taskId = task.id;
  row.dataset.scope = scope;
  row.dataset.dateKey = dateKey;

  const checkBtn = document.createElement('button');
  checkBtn.type = 'button';
  checkBtn.className = 'task-check-btn';
  checkBtn.setAttribute('aria-label', task.completed ? 'Tamamlanmadı olarak işaretle' : 'Tamamlandı olarak işaretle');
  checkBtn.innerHTML = `
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <polyline points="20 6 9 17 4 12"></polyline>
    </svg>
  `;

  checkBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    toggleTaskComplete(scope, dateKey, task.id);
  });

  const textEl = document.createElement('span');
  textEl.className = 'task-text rich-text';
  textEl.innerHTML = sanitizeRichText(task.text);

  row.appendChild(checkBtn);
  row.appendChild(textEl);

  if (task.recurrenceGroupId || (task.recurrence && task.recurrence.type !== 'none')) {
    const repIcon = document.createElement('span');
    repIcon.className = 'task-repeat-indicator';
    repIcon.title = getRecurrenceSummaryLabel(task.recurrence);
    repIcon.innerHTML = `
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <polyline points="17 1 21 5 17 9"></polyline>
        <path d="M3 11V9a4 4 0 0 1 4-4h14"></path>
        <polyline points="7 23 3 19 7 15"></polyline>
        <path d="M21 13v2a4 4 0 0 1-4 4H3"></path>
      </svg>
    `;
    row.appendChild(repIcon);
  }

  if (scope === 'weekly' && task.gcalEventId) {
    const gcalDot = document.createElement('span');
    gcalDot.className = 'task-gcal-dot';
    gcalDot.title = "Google Takvim'de sarı tam gün etkinliği olarak kayıtlı";
    row.appendChild(gcalDot);
  }

  if (task.pinned && !task.completed) {
    const pinIcon = document.createElement('span');
    pinIcon.className = 'task-pin-indicator';
    pinIcon.title = 'Bildirim ekranına sabitli';
    pinIcon.innerHTML = '<img src="./icons/bjk-logo.png" alt="Sabitli" class="task-pin-logo" />';
    row.appendChild(pinIcon);
  }

  row.addEventListener('click', (e) => {
    e.stopPropagation();
    if (suppressNextTaskClick) return;
    openTaskModal({ scope, dateKey, taskId: task.id });
  });

  return row;
}

function renderWeek(animationClass = '') {
  const todayKey = formatDateKey(new Date());
  const currentMondayKey = formatDateKey(getMondayOfWeek(new Date()));
  const activeMondayKey = formatDateKey(activeWeekMonday);

  // Üst bardaki aktif yıl (Perşembe günü ISO yılı temsil eder)
  const thursday = addDays(activeWeekMonday, 3);
  el.headerYear.textContent = String(thursday.getFullYear());

  // Farklı haftadaysak "Bugün" kısa yolunu göster
  el.btnTodayPill.classList.toggle('hidden', activeMondayKey === currentMondayKey);

  el.weekGrid.innerHTML = '';
  el.weekGrid.classList.remove('slide-left', 'slide-right');

  // Odak modundaki gün aktif haftada değilse odak modunu temizle
  const weekStartKey = formatDateKey(activeWeekMonday);
  const weekEndKey = formatDateKey(addDays(activeWeekMonday, 6));
  if (focusedDayKey && (focusedDayKey < weekStartKey || focusedDayKey > weekEndKey)) {
    focusedDayKey = null;
  }
  el.weekGrid.classList.toggle('focus-mode', Boolean(focusedDayKey));

  if (animationClass) {
    // Reflow tetikle
    void el.weekGrid.offsetWidth;
    el.weekGrid.classList.add(animationClass);
  }

  let weekTotalTasks = 0;
  let weekCompletedTasks = 0;

  for (let i = 0; i < 7; i++) {
    const date = addDays(activeWeekMonday, i);
    const dateKey = formatDateKey(date);
    const isToday = dateKey === todayKey;
    const isSunday = i === 6;
    const isFocused = focusedDayKey === dateKey;
    const tasks = getTasksList('weekly', dateKey);

    weekTotalTasks += tasks.length;
    for (const t of tasks) {
      if (t.completed) weekCompletedTasks++;
    }

    const card = document.createElement('article');
    card.className = `day-card${isSunday ? ' day-sunday' : ''}${isToday ? ' is-today' : ''}${isFocused ? ' is-focused' : ''}`;
    card.dataset.dateKey = dateKey;

    const header = document.createElement('div');
    header.className = 'day-card-header is-focusable';
    header.title = isFocused ? 'Haftalık görünüme dönmek için tıkla' : 'Bu günü tam ekran açmak için tıkla';
    header.addEventListener('click', (e) => {
      e.stopPropagation();
      toggleFocusDay(dateKey);
    });

    const titleGroup = document.createElement('div');
    titleGroup.className = 'day-title-group';

    if (isFocused) {
      const backChip = document.createElement('span');
      backChip.className = 'focus-back-chip';
      backChip.textContent = '← Hafta';
      titleGroup.appendChild(backChip);
    }

    const nameSpan = document.createElement('span');
    nameSpan.className = 'day-name';
    nameSpan.textContent = DAY_NAMES[i];
    titleGroup.appendChild(nameSpan);

    if (isToday) {
      const bm = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      bm.setAttribute('class', 'today-bookmark');
      bm.setAttribute('viewBox', '0 0 24 24');
      bm.setAttribute('fill', 'currentColor');
      bm.setAttribute('aria-label', 'Bugün');
      bm.innerHTML = '<path d="M6 3a2 2 0 0 0-2 2v16l8-4 8 4V5a2 2 0 0 0-2-2H6z"/>';
      titleGroup.appendChild(bm);
    }

    const dateSpan = document.createElement('span');
    dateSpan.className = 'day-date';
    dateSpan.textContent = formatShortDate(date);

    header.appendChild(titleGroup);
    header.appendChild(dateSpan);

    const body = document.createElement('div');
    body.className = `day-card-body${tasks.length > 0 ? ' has-tasks' : ''}`;
    body.setAttribute('role', 'region');
    body.setAttribute('aria-label', `${DAY_NAMES[i]} görevleri`);

    if (tasks.length > 0) {
      for (const task of tasks) {
        body.appendChild(createTaskElement(task, 'weekly', dateKey));
      }
      const filler = document.createElement('div');
      filler.className = 'day-empty-filler';
      filler.title = 'Yeni görev eklemek için tıkla';
      body.appendChild(filler);
    }

    body.addEventListener('click', () => {
      openTaskModal({ scope: 'weekly', dateKey, taskId: null });
    });

    card.appendChild(header);
    card.appendChild(body);
    el.weekGrid.appendChild(card);
  }

  // Üst menü altındaki 2px kırmızı haftalık ilerleme çizgisini güncelle
  const pct = weekTotalTasks > 0 ? Math.round((weekCompletedTasks / weekTotalTasks) * 100) : 0;
  if (el.weekProgressFill && el.weekProgressTrack) {
    el.weekProgressFill.style.width = `${pct}%`;
    el.weekProgressTrack.setAttribute('aria-valuenow', String(pct));
    el.weekProgressTrack.title = `Haftalık ilerleme: ${weekCompletedTasks}/${weekTotalTasks} (%${pct})`;
  }
}

/* ==========================================================================
   Aylık Planlar Bağımsız Sayfası
   ========================================================================== */

function openMonthlyPlan() {
  const thursday = addDays(activeWeekMonday, 3);
  monthlyCursor = { year: thursday.getFullYear(), month: thursday.getMonth() };
  renderMonthlyPlan();
  el.monthlyView.classList.remove('hidden');
  el.monthlyView.setAttribute('aria-hidden', 'false');
}

function closeMonthlyPlan() {
  el.monthlyView.classList.add('hidden');
  el.monthlyView.setAttribute('aria-hidden', 'true');
}

function renderMonthlyPlan() {
  const monthKey = formatMonthKey(monthlyCursor.year, monthlyCursor.month);
  el.monthlyPlanLabel.textContent = formatMonthLabel(monthlyCursor.year, monthlyCursor.month);

  const tasks = getTasksList('monthly', monthKey);
  el.monthlyTaskBody.innerHTML = '';
  el.monthlyTaskBody.classList.toggle('has-tasks', tasks.length > 0);

  if (tasks.length > 0) {
    for (const task of tasks) {
      el.monthlyTaskBody.appendChild(createTaskElement(task, 'monthly', monthKey));
    }
    const filler = document.createElement('div');
    filler.className = 'day-empty-filler';
    filler.title = 'Yeni aylık hedef eklemek için tıkla';
    el.monthlyTaskBody.appendChild(filler);
  }

  const notes = storage.getState().monthlyNotes?.[monthKey] || '';
  if (document.activeElement !== el.monthlyNotesInput) {
    el.monthlyNotesInput.value = notes;
  }
  el.monthlyNoteStatus.textContent = 'Otomatik kaydedilir';

  renderMonthlyCountdowns();
  renderMonthlyReport();
}

function getCountdowns() {
  const state = storage.getState();
  if (!Array.isArray(state.countdowns)) state.countdowns = [];
  return state.countdowns;
}

function renderMonthlyCountdowns() {
  const list = [...getCountdowns()].sort((a, b) => a.dateKey.localeCompare(b.dateKey));
  el.monthlyCountdownsList.innerHTML = '';

  if (list.length === 0) {
    el.monthlyCountdownsList.innerHTML = '<p class="empty-hint">Önemli gün eklemek için "+ Ekle" butonuna bas.</p>';
    return;
  }

  const now = new Date();
  const todayMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();

  for (const cd of list) {
    const targetDate = parseDateKey(cd.dateKey);
    const diffDays = Math.round((targetDate.getTime() - todayMidnight) / 86400000);

    let badgeText = '';
    let badgeClass = 'countdown-pill';
    if (diffDays === 0) {
      badgeText = 'Bugün!';
      badgeClass += ' urgent';
    } else if (diffDays > 0) {
      badgeText = `${diffDays} gün kaldı`;
      if (diffDays <= 3) badgeClass += ' urgent';
    } else {
      badgeText = `${Math.abs(diffDays)} gün geçti`;
      badgeClass += ' past';
    }

    const row = document.createElement('div');
    row.className = 'countdown-item';

    const meta = document.createElement('div');
    meta.className = 'countdown-meta';

    const titleEl = document.createElement('span');
    titleEl.className = 'countdown-title';
    titleEl.textContent = cd.title;

    const dateEl = document.createElement('span');
    dateEl.className = 'countdown-date';
    dateEl.textContent = formatFullTurkishDate(targetDate);

    meta.appendChild(titleEl);
    meta.appendChild(dateEl);

    const right = document.createElement('div');
    right.className = 'countdown-right';

    const pill = document.createElement('span');
    pill.className = badgeClass;
    pill.textContent = badgeText;

    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'cat-delete-btn';
    delBtn.title = 'Geri sayımı sil';
    delBtn.setAttribute('aria-label', `${cd.title} geri sayımını sil`);
    delBtn.innerHTML = `
      <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
        <line x1="18" y1="6" x2="6" y2="18"></line>
        <line x1="6" y1="6" x2="18" y2="18"></line>
      </svg>
    `;
    delBtn.addEventListener('click', () => {
      const removed = { ...cd };
      const state = storage.getState();
      state.countdowns = getCountdowns().filter((item) => item.id !== cd.id);
      storage.commit();
      renderMonthlyCountdowns();
      showToast('Önemli gün silindi', 4800, {
        actionLabel: 'Geri Al',
        onAction: () => {
          storage.getState().countdowns.push(removed);
          storage.commit();
          renderMonthlyCountdowns();
          showToast('Geri alındı');
        }
      });
    });

    right.appendChild(pill);
    right.appendChild(delBtn);

    row.appendChild(meta);
    row.appendChild(right);
    el.monthlyCountdownsList.appendChild(row);
  }
}

function renderMonthlyReport() {
  const monthKey = formatMonthKey(monthlyCursor.year, monthlyCursor.month);
  const prefix = `${monthKey}-`;
  const state = storage.getState();

  const allTasks = [];
  for (const [dk, list] of Object.entries(state.weeklyTasks || {})) {
    if (!dk.startsWith(prefix) || !Array.isArray(list)) continue;
    for (const t of list) allTasks.push(t);
  }
  for (const t of state.monthlyTasks?.[monthKey] || []) {
    allTasks.push(t);
  }

  const total = allTasks.length;
  const done = allTasks.filter((t) => t.completed).length;
  const pending = total - done;
  const pct = total > 0 ? Math.round((done / total) * 100) : 0;

  el.monthlyReportPct.textContent = `%${pct} tamamlandı`;
  el.monthlyReportBarFill.style.width = `${pct}%`;

  el.monthlyReportSummary.innerHTML = `
    <div class="report-stat-box">
      <span class="report-stat-val">${total}</span>
      <span class="report-stat-lbl">Toplam</span>
    </div>
    <div class="report-stat-box">
      <span class="report-stat-val done">${done}</span>
      <span class="report-stat-lbl">Tamamlanan</span>
    </div>
    <div class="report-stat-box">
      <span class="report-stat-val pending">${pending}</span>
      <span class="report-stat-lbl">Bekleyen</span>
    </div>
  `;

  el.monthlyReportCategories.innerHTML = '';
  if (total === 0) {
    el.monthlyReportCategories.innerHTML = '<p class="empty-hint">Bu ay için henüz görev kaydı yok.</p>';
    return;
  }

  // Kategori dağılımını hesapla
  const catStats = new Map();
  for (const t of allTasks) {
    const cat = getCategoryById(t.categoryId);
    const key = cat ? cat.id : '__none__';
    if (!catStats.has(key)) {
      catStats.set(key, {
        name: cat ? cat.name : 'Kategorisiz',
        color: cat ? cat.color : '#737780',
        total: 0,
        done: 0
      });
    }
    const entry = catStats.get(key);
    entry.total++;
    if (t.completed) entry.done++;
  }

  const sorted = Array.from(catStats.values()).sort((a, b) => b.total - a.total);
  for (const s of sorted) {
    const sharePct = Math.round((s.total / total) * 100);
    const row = document.createElement('div');
    row.className = 'report-cat-row';
    row.style.setProperty('--cat-color', s.color);
    row.innerHTML = `
      <div class="report-cat-head">
        <span class="report-cat-name">
          <span class="cat-pill-dot"></span>
          <span>${escapeHtml(s.name)}</span>
        </span>
        <span class="report-cat-count">${s.done}/${s.total} (%${sharePct})</span>
      </div>
      <div class="report-cat-bar">
        <div class="report-cat-bar-fill" style="width: ${sharePct}%"></div>
      </div>
    `;
    el.monthlyReportCategories.appendChild(row);
  }
}

/* ==========================================================================
   Görev CRUD & Bildirim Sabitleme
   ========================================================================== */

function applyInstantTaskMetaUpdate({ categoryId, isPinned, moveToDateKey } = {}) {
  if (!editingContext || !editingContext.taskId) return;
  const { scope, dateKey: curDateKey, taskId } = editingContext;
  const origList = [...getTasksList(scope, curDateKey)];
  const idx = origList.findIndex((t) => t.id === taskId);
  if (idx === -1) return;

  const prevTask = origList[idx];
  const updated = {
    ...prevTask,
    updatedAt: Date.now()
  };
  if (categoryId !== undefined) updated.categoryId = categoryId;
  if (isPinned !== undefined) updated.pinned = Boolean(isPinned) && !prevTask.completed;

  const finalDateKey = scope === 'weekly' && moveToDateKey ? moveToDateKey : curDateKey;
  const moved = finalDateKey !== curDateKey;

  if (moved) {
    origList.splice(idx, 1);
    setTasksList(scope, curDateKey, origList);
    setTasksList(scope, finalDateKey, [...getTasksList(scope, finalDateKey), updated]);
    editingContext.dateKey = finalDateKey;
    editingContext.targetDateKey = finalDateKey;
    el.taskModalSubtitle.textContent = getLabelForContext(scope, finalDateKey);
  } else {
    origList[idx] = updated;
    setTasksList(scope, curDateKey, origList);
  }

  renderAll();

  if (scope === 'weekly') {
    syncWeeklyTaskToGcal(finalDateKey, updated.id);
  }

  if (moved) {
    showToast(`Görev ${formatShortDate(parseDateKey(finalDateKey))} tarihine taşındı`);
    flashDayCard(finalDateKey);
    if (updated.pinned && !updated.completed) {
      notifier.pinTask({
        task: updated,
        scope,
        dateKey: finalDateKey,
        label: getNotificationLabel(scope, finalDateKey)
      });
    }
  } else if (isPinned !== undefined) {
    if (updated.pinned) {
      notifier
        .pinTask({
          task: updated,
          scope,
          dateKey: finalDateKey,
          label: getNotificationLabel(scope, finalDateKey)
        })
        .then((res) => {
          if (!res.ok) {
            const list = [...getTasksList(scope, finalDateKey)];
            const i = list.findIndex((t) => t.id === updated.id);
            if (i !== -1) {
              list[i] = { ...list[i], pinned: false };
              setTasksList(scope, finalDateKey, list);
              if (editingContext && editingContext.taskId === updated.id) {
                editingContext.isPinned = false;
                updatePinToggleUI();
              }
              renderAll();
            }
            showToast(res.reason, 3600);
          } else {
            showToast('Görev bildirim ekranına sabitlendi');
          }
        });
    } else if (prevTask.pinned) {
      notifier.unpinTask(updated.id);
      showToast('Bildirim sabitlemesi kaldırıldı');
    }
  }
}

function renderTaskCategoryPills() {
  if (!editingContext) return;
  const cats = getCategories();
  const selectedId = editingContext.selectedCategoryId || null;

  el.taskCategoryPills.innerHTML = '';

  const noneBtn = document.createElement('button');
  noneBtn.type = 'button';
  noneBtn.className = `cat-pill${!selectedId ? ' active' : ''}`;
  noneBtn.style.setProperty('--cat-color', '#737780');
  noneBtn.innerHTML = '<span class="cat-pill-dot"></span><span>Yok</span>';
  noneBtn.addEventListener('click', () => {
    if (!editingContext) return;
    editingContext.selectedCategoryId = null;
    renderTaskCategoryPills();
    if (editingContext.mode === 'read' && editingContext.taskId) {
      applyInstantTaskMetaUpdate({ categoryId: null });
    }
  });
  el.taskCategoryPills.appendChild(noneBtn);

  for (const cat of cats) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `cat-pill${selectedId === cat.id ? ' active' : ''}`;
    btn.style.setProperty('--cat-color', cat.color);

    const dot = document.createElement('span');
    dot.className = 'cat-pill-dot';

    const lbl = document.createElement('span');
    lbl.textContent = cat.name;

    btn.appendChild(dot);
    btn.appendChild(lbl);
    btn.addEventListener('click', () => {
      if (!editingContext) return;
      editingContext.selectedCategoryId = editingContext.selectedCategoryId === cat.id ? null : cat.id;
      renderTaskCategoryPills();
      if (editingContext.mode === 'read' && editingContext.taskId) {
        applyInstantTaskMetaUpdate({ categoryId: editingContext.selectedCategoryId });
      }
    });
    el.taskCategoryPills.appendChild(btn);
  }
}

function updatePinToggleUI() {
  if (!editingContext) return;
  const active = Boolean(editingContext.isPinned);
  el.btnTaskPinToggle.classList.toggle('active', active);
  el.btnTaskPinToggle.setAttribute('aria-pressed', String(active));
}

function readRecurrenceFromUI() {
  const type = el.repeatTypeSelect.value || 'none';
  if (type === 'none') return null;
  const count = Math.max(2, Math.min(36, parseInt(el.repeatCountInput.value, 10) || 12));
  const dayOfMonth = Math.max(1, Math.min(31, parseInt(el.repeatMonthdayInput.value, 10) || 1));
  return {
    type,
    count,
    ...(type === 'monthly' ? { dayOfMonth } : {})
  };
}

function updateRepeatPanelUI({ setSmartDefaults = false } = {}) {
  const type = el.repeatTypeSelect.value || 'none';
  const showMonthDay = type === 'monthly';
  const showCount = type !== 'none';

  el.repeatMonthdayRow.classList.toggle('hidden', !showMonthDay);
  el.repeatCountRow.classList.toggle('hidden', !showCount);

  const units = { daily: 'gün', weekly: 'hafta', monthly: 'ay', yearly: 'yıl' };
  const defaults = { daily: 14, weekly: 12, monthly: 12, yearly: 5 };
  if (units[type]) {
    el.repeatCountUnit.textContent = units[type];
  }
  if (setSmartDefaults && defaults[type]) {
    el.repeatCountInput.value = String(defaults[type]);
  }

  const rec = readRecurrenceFromUI();
  el.taskRepeatBtnLabel.textContent = getRecurrenceSummaryLabel(rec);
  el.btnTaskRepeatToggle.classList.toggle('active', Boolean(rec));
}

function setTaskModalMode(mode) {
  if (!editingContext) return;
  editingContext.mode = mode;
  const isRead = mode === 'read';

  el.taskReadBox.classList.toggle('hidden', !isRead);
  el.taskEditFields.classList.toggle('hidden', isRead);
  el.btnEditTask.classList.toggle('hidden', !isRead);
  el.btnSaveTask.classList.toggle('hidden', isRead);
  el.btnCancelTask.textContent = isRead ? 'Kapat' : 'İptal';

  if (isRead) {
    el.taskModalTitle.textContent = editingContext.scope === 'monthly' ? 'Aylık Hedef' : 'Görev';
    el.taskReadBox.innerHTML = sanitizeRichText(el.taskTextInput.value);
  } else {
    el.taskModalTitle.textContent = editingContext.taskId
      ? 'Görevi Düzenle'
      : (editingContext.scope === 'monthly' ? 'Yeni Aylık Hedef' : 'Yeni Görev');
    requestAnimationFrame(() => {
      el.taskTextInput.focus();
      const len = el.taskTextInput.value.length;
      el.taskTextInput.setSelectionRange(len, len);
    });
  }
}

function openTaskModal({ scope, dateKey, taskId }) {
  let task = null;
  if (taskId) {
    task = getTasksList(scope, dateKey).find((t) => t.id === taskId);
    if (!task) return;
  }

  editingContext = {
    scope,
    dateKey,
    targetDateKey: dateKey,
    taskId: task ? task.id : null,
    mode: task ? 'read' : 'edit',
    isPinned: Boolean(task && task.pinned && !task.completed),
    selectedCategoryId: task?.categoryId || null,
    hadRecurrenceGroupId: task?.recurrenceGroupId || null
  };

  const label = getLabelForContext(scope, dateKey);
  const isWeekly = scope === 'weekly';

  // Haftalık görev modalı kırmızı, Aylık Plan hedef modalı yeşil tema
  el.taskModal.classList.toggle('modal-theme-green', !isWeekly);

  // Haftalık görevlerde tarih tıklanabilir, aylık hedeflerde sabit metin olsun
  el.btnTaskDatePicker.disabled = !isWeekly;
  el.btnTaskRepeatToggle.classList.toggle('hidden', !isWeekly);
  el.taskRepeatPanel.classList.add('hidden');
  el.btnTaskRepeatToggle.setAttribute('aria-expanded', 'false');
  el.repeatDeleteConfirm.classList.add('hidden');

  if (task) {
    el.taskModalSubtitle.textContent = label;
    el.taskTextInput.value = task.text;
    el.btnTaskPinToggle.disabled = Boolean(task.completed);
    el.btnTaskPinToggle.title = task.completed
      ? 'Tamamlanan görev sabitlenemez (önce tik işaretini kaldır)'
      : 'Bildirim ekranına sabitle';
    el.btnDeleteTask.classList.remove('hidden');

    const existingRec = task.recurrence && task.recurrence.type !== 'none' ? task.recurrence : null;
    el.repeatTypeSelect.value = existingRec ? existingRec.type : 'none';
    const dObj = parseDateKey(isWeekly ? dateKey : formatDateKey(new Date()));
    el.repeatMonthdayInput.value = String(existingRec?.dayOfMonth || dObj.getDate());
    el.repeatCountInput.value = String(existingRec?.count || 12);
  } else {
    el.taskModalSubtitle.textContent = label;
    el.taskTextInput.value = '';
    el.btnTaskPinToggle.disabled = false;
    el.btnTaskPinToggle.title = 'Bildirim ekranına sabitle';
    el.btnDeleteTask.classList.add('hidden');

    el.repeatTypeSelect.value = 'none';
    const dObj = parseDateKey(isWeekly ? dateKey : formatDateKey(new Date()));
    el.repeatMonthdayInput.value = String(dObj.getDate());
    el.repeatCountInput.value = '12';
  }

  renderTaskCategoryPills();
  updatePinToggleUI();
  updateRepeatPanelUI();
  setTaskModalMode(task ? 'read' : 'edit');

  el.taskModal.classList.remove('hidden');
  el.taskModal.setAttribute('aria-hidden', 'false');
}

function closeTaskModal() {
  el.taskModal.classList.add('hidden');
  el.taskModal.setAttribute('aria-hidden', 'true');
  el.taskRepeatPanel.classList.add('hidden');
  el.repeatDeleteConfirm.classList.add('hidden');
  editingContext = null;
}

async function saveTaskFromModal() {
  if (!editingContext) return;
  const text = el.taskTextInput.value.trim();
  if (!text) return;

  const {
    scope,
    dateKey: originalDateKey,
    targetDateKey,
    taskId,
    isPinned: wantPinned,
    selectedCategoryId,
    hadRecurrenceGroupId
  } = editingContext;

  const finalDateKey = scope === 'weekly' ? (targetDateKey || originalDateKey) : originalDateKey;
  const dateChanged = scope === 'weekly' && Boolean(taskId) && finalDateKey !== originalDateKey;
  const rec = scope === 'weekly' ? readRecurrenceFromUI() : null;
  const now = Date.now();

  let targetTask;
  let wasPinned = false;
  let createdRecurringItems = [];

  if (taskId) {
    const origList = [...getTasksList(scope, originalDateKey)];
    const idx = origList.findIndex((t) => t.id === taskId);
    if (idx === -1) return;
    wasPinned = Boolean(origList[idx].pinned);

    const prevRecType = origList[idx].recurrence?.type || 'none';
    const newlyAddedRecurrence = scope === 'weekly' && rec && prevRecType === 'none' && !hadRecurrenceGroupId;
    const groupId = newlyAddedRecurrence ? generateId('rg') : (hadRecurrenceGroupId || null);

    targetTask = {
      ...origList[idx],
      text,
      categoryId: selectedCategoryId || null,
      pinned: wantPinned && !origList[idx].completed,
      recurrence: rec || null,
      recurrenceGroupId: rec ? groupId : null,
      updatedAt: now
    };

    if (dateChanged) {
      origList.splice(idx, 1);
      setTasksList(scope, originalDateKey, origList);
      const destList = [...getTasksList(scope, finalDateKey), targetTask];
      setTasksList(scope, finalDateKey, destList);
    } else {
      origList[idx] = targetTask;
      setTasksList(scope, originalDateKey, origList);
    }

    // Var olan tekil göreve yeni tekrar eklendiyse sonraki tekrarları da oluştur
    if (newlyAddedRecurrence) {
      const allDates = generateRecurrenceDateKeys(finalDateKey, rec).filter((dk) => dk !== finalDateKey);
      for (const dk of allDates) {
        const clone = {
          id: generateId('w'),
          text,
          completed: false,
          pinned: false,
          categoryId: selectedCategoryId || null,
          recurrence: rec,
          recurrenceGroupId: groupId,
          createdAt: now,
          updatedAt: now
        };
        setTasksList('weekly', dk, [...getTasksList('weekly', dk), clone]);
        createdRecurringItems.push({ dateKey: dk, taskId: clone.id });
      }
    }
  } else if (scope === 'weekly' && rec) {
    // Yeni tekrarlı görev: seçilen sıklığa göre tüm günlere oluştur
    const groupId = generateId('rg');
    const allDates = generateRecurrenceDateKeys(finalDateKey, rec);
    allDates.forEach((dk, index) => {
      const item = {
        id: generateId('w'),
        text,
        completed: false,
        pinned: index === 0 ? wantPinned : false,
        categoryId: selectedCategoryId || null,
        recurrence: rec,
        recurrenceGroupId: groupId,
        createdAt: now,
        updatedAt: now
      };
      if (index === 0) targetTask = item;
      setTasksList('weekly', dk, [...getTasksList('weekly', dk), item]);
      createdRecurringItems.push({ dateKey: dk, taskId: item.id });
    });
  } else {
    targetTask = {
      id: generateId(scope === 'monthly' ? 'm' : 'w'),
      text,
      completed: false,
      pinned: wantPinned,
      categoryId: selectedCategoryId || null,
      createdAt: now,
      updatedAt: now
    };
    const destList = [...getTasksList(scope, finalDateKey), targetTask];
    setTasksList(scope, finalDateKey, destList);
  }

  // Modalı anında kapat ve arayüzü güncelle
  const firstRecurringDateKey = createdRecurringItems[0]?.dateKey || finalDateKey;
  closeTaskModal();
  renderAll();

  if (createdRecurringItems.length > 0 && !taskId) {
    showToast(`${createdRecurringItems.length} tekrarlı görev eklendi (${getRecurrenceSummaryLabel(rec)})`);
    flashDayCard(firstRecurringDateKey);
  } else if (createdRecurringItems.length > 0 && taskId) {
    showToast(`Görev ve ${createdRecurringItems.length} sonraki tekrarı oluşturuldu`);
  } else if (dateChanged) {
    showToast(`Görev ${formatShortDate(parseDateKey(finalDateKey))} tarihine taşındı`);
    flashDayCard(finalDateKey);
  }

  // Google Takvim otomatik senkronizasyonu
  if (scope === 'weekly') {
    if (createdRecurringItems.length > 0) {
      if (taskId) syncWeeklyTaskToGcal(finalDateKey, targetTask.id);
      (async () => {
        for (const item of createdRecurringItems) {
          await syncWeeklyTaskToGcal(item.dateKey, item.taskId);
        }
      })();
    } else if (targetTask) {
      syncWeeklyTaskToGcal(finalDateKey, targetTask.id);
    }
  }

  // Bildirim sabitleme veya kaldırma işlemi
  const pinDateKey = !taskId && createdRecurringItems.length > 0 ? firstRecurringDateKey : finalDateKey;
  if (targetTask && targetTask.pinned) {
    const res = await notifier.pinTask({
      task: targetTask,
      scope,
      dateKey: pinDateKey,
      label: getNotificationLabel(scope, pinDateKey)
    });
    if (!res.ok) {
      const currentList = [...getTasksList(scope, pinDateKey)];
      const i = currentList.findIndex((t) => t.id === targetTask.id);
      if (i !== -1) {
        currentList[i] = { ...currentList[i], pinned: false };
        setTasksList(scope, pinDateKey, currentList);
        renderAll();
      }
      showToast(res.reason, 3600);
    } else if (!dateChanged && createdRecurringItems.length === 0) {
      showToast('Görev bildirim ekranına sabitlendi');
    }
  } else if (wasPinned && targetTask) {
    notifier.unpinTask(targetTask.id);
    if (!dateChanged) {
      showToast('Bildirim sabitlemesi kaldırıldı');
    }
  }
}

function restoreDeletedTasks(deletedEntries) {
  if (!Array.isArray(deletedEntries) || deletedEntries.length === 0) return;

  for (const entry of deletedEntries) {
    const restored = { ...entry.task, gcalEventId: null, updatedAt: Date.now() };
    const list = [...getTasksList(entry.scope, entry.dateKey)];
    const insertAt = Math.max(0, Math.min(list.length, entry.index));
    list.splice(insertAt, 0, restored);
    setTasksList(entry.scope, entry.dateKey, list);

    if (entry.scope === 'weekly') {
      syncWeeklyTaskToGcal(entry.dateKey, restored.id);
    }
    if (restored.pinned && !restored.completed) {
      notifier.pinTask({
        task: restored,
        scope: entry.scope,
        dateKey: entry.dateKey,
        label: getNotificationLabel(entry.scope, entry.dateKey)
      });
    }
  }

  renderAll();
  showToast(deletedEntries.length > 1 ? `${deletedEntries.length} görev geri alındı` : 'Görev geri alındı');
}

function executeDeleteTask({ deleteFutureSeries = false } = {}) {
  if (!editingContext || !editingContext.taskId) return;
  const { scope, dateKey, taskId } = editingContext;
  const origList = getTasksList(scope, dateKey);
  const existingIdx = origList.findIndex((t) => t.id === taskId);
  if (existingIdx === -1) return;
  const existing = origList[existingIdx];

  if (deleteFutureSeries && scope === 'weekly' && existing.recurrenceGroupId) {
    const groupId = existing.recurrenceGroupId;
    const state = storage.getState();
    const gcalToDelete = [];
    const deletedSnapshot = [];

    for (const [dk, list] of Object.entries(state.weeklyTasks || {})) {
      if (!Array.isArray(list) || dk < dateKey) continue;
      const kept = [];
      list.forEach((t, idx) => {
        if (t.recurrenceGroupId === groupId) {
          deletedSnapshot.push({ scope: 'weekly', dateKey: dk, index: idx, task: { ...t } });
          if (t.pinned) notifier.unpinTask(t.id);
          if (t.gcalEventId) gcalToDelete.push(t.gcalEventId);
        } else {
          kept.push(t);
        }
      });
      if (kept.length === 0) delete state.weeklyTasks[dk];
      else state.weeklyTasks[dk] = kept;
    }

    storage.commit();
    closeTaskModal();
    renderAll();
    showToast(`${deletedSnapshot.length} tekrarlı görev silindi`, 5000, {
      actionLabel: 'Geri Al',
      onAction: () => restoreDeletedTasks(deletedSnapshot)
    });

    gcalToDelete.forEach((evId) => gcal.deleteWeeklyTaskEvent(evId));
    return;
  }

  const deletedSnapshot = [{ scope, dateKey, index: existingIdx, task: { ...existing } }];
  const wasPinned = Boolean(existing.pinned);
  const gcalEventId = existing.gcalEventId || null;
  const list = origList.filter((t) => t.id !== taskId);

  setTasksList(scope, dateKey, list);
  closeTaskModal();
  renderAll();
  showToast('Görev silindi', 5000, {
    actionLabel: 'Geri Al',
    onAction: () => restoreDeletedTasks(deletedSnapshot)
  });

  if (wasPinned) {
    notifier.unpinTask(taskId);
  }
  if (scope === 'weekly' && gcalEventId) {
    gcal.deleteWeeklyTaskEvent(gcalEventId);
  }
}

function deleteEditingTask() {
  if (!editingContext || !editingContext.taskId) return;
  const { scope, dateKey, taskId } = editingContext;
  const existing = getTasksList(scope, dateKey).find((t) => t.id === taskId);
  if (scope === 'weekly' && existing?.recurrenceGroupId) {
    el.repeatDeleteConfirm.classList.remove('hidden');
    return;
  }
  executeDeleteTask({ deleteFutureSeries: false });
}

function toggleTaskComplete(scope, dateKey, taskId) {
  const list = [...getTasksList(scope, dateKey)];
  const idx = list.findIndex((t) => t.id === taskId);
  if (idx === -1) return;

  const nextCompleted = !list[idx].completed;
  const wasPinned = Boolean(list[idx].pinned);

  list[idx] = {
    ...list[idx],
    completed: nextCompleted,
    pinned: nextCompleted ? false : wasPinned,
    updatedAt: Date.now()
  };

  setTasksList(scope, dateKey, list);
  renderAll();

  if (nextCompleted && wasPinned) {
    notifier.unpinTask(taskId);
  }
  if (scope === 'weekly') {
    syncWeeklyTaskToGcal(dateKey, taskId);
  }
}

function unpinSpecificTask(scope, dateKey, taskId) {
  const list = [...getTasksList(scope, dateKey)];
  const idx = list.findIndex((t) => t.id === taskId);
  if (idx !== -1) {
    list[idx] = { ...list[idx], pinned: false, updatedAt: Date.now() };
    setTasksList(scope, dateKey, list);
  }
  renderAll();
  showToast('Bildirim sabitlemesi kaldırıldı');
  notifier.unpinTask(taskId);
}

async function refreshAllPinnedNotifications() {
  const pinned = getAllPinnedEntries();
  if (pinned.length === 0) {
    showToast('Sabitlenmiş görev bulunmuyor');
    return;
  }

  let count = 0;
  for (const entry of pinned) {
    const res = await notifier.pinTask({
      ...entry,
      label: getNotificationLabel(entry.scope, entry.dateKey)
    });
    if (!res.ok) {
      showToast(res.reason, 3600);
      return;
    }
    count++;
  }
  renderPinnedSection();
  showToast(`${count} sabit bildirim yenilendi`);
}

function unpinAllTasks() {
  const state = storage.getState();
  let changed = false;

  for (const list of Object.values(state.weeklyTasks || {})) {
    if (!Array.isArray(list)) continue;
    for (const task of list) {
      if (task.pinned) {
        task.pinned = false;
        changed = true;
      }
    }
  }
  for (const list of Object.values(state.monthlyTasks || {})) {
    if (!Array.isArray(list)) continue;
    for (const task of list) {
      if (task.pinned) {
        task.pinned = false;
        changed = true;
      }
    }
  }

  if (changed) {
    storage.commit();
    renderAll();
    showToast('Tüm bildirim sabitlemeleri kaldırıldı');
  } else {
    showToast('Sabitlenmiş bildirim yok');
  }
  notifier.unpinAll();
}

/* ==========================================================================
   Aylık Takvim Seçici Modalı
   ========================================================================== */

function openCalendarModal({ mode = 'navigate', initialDateKey = null } = {}) {
  calendarMode = mode;
  calendarSelectedKey = mode === 'pick-task-date' ? initialDateKey : null;

  const refDate = initialDateKey ? parseDateKey(initialDateKey) : addDays(activeWeekMonday, 3);
  calendarCursor = { year: refDate.getFullYear(), month: refDate.getMonth() };
  renderCalendarModal();
  el.calendarModal.classList.remove('hidden');
  el.calendarModal.setAttribute('aria-hidden', 'false');
}

function closeCalendarModal() {
  el.calendarModal.classList.add('hidden');
  el.calendarModal.setAttribute('aria-hidden', 'true');
  calendarMode = 'navigate';
  calendarSelectedKey = null;
}

function selectTaskDateFromCalendar(cellKey) {
  if (editingContext && editingContext.scope === 'weekly') {
    const chosenDate = parseDateKey(cellKey);
    if (el.repeatTypeSelect.value === 'monthly') {
      el.repeatMonthdayInput.value = String(chosenDate.getDate());
      updateRepeatPanelUI();
    }
    if (editingContext.mode === 'read' && editingContext.taskId) {
      if (cellKey !== editingContext.dateKey) {
        applyInstantTaskMetaUpdate({ moveToDateKey: cellKey });
      }
    } else {
      editingContext.targetDateKey = cellKey;
      el.taskModalSubtitle.textContent = getLabelForContext('weekly', cellKey);
    }
  }
  closeCalendarModal();
}

function renderCalendarModal() {
  const { year, month } = calendarCursor;
  el.calMonthTitle.textContent = formatMonthLabel(year, month);
  el.calDaysGrid.innerHTML = '';

  const firstDay = new Date(year, month, 1);
  const startOffset = (firstDay.getDay() + 6) % 7; // Pzt=0
  const gridStart = new Date(year, month, 1 - startOffset);

  const todayKey = formatDateKey(new Date());
  const activeWeekStartKey = formatDateKey(activeWeekMonday);
  const activeWeekEndKey = formatDateKey(addDays(activeWeekMonday, 6));
  const weeklyTasks = storage.getState().weeklyTasks || {};

  for (let i = 0; i < 42; i++) {
    const cellDate = addDays(gridStart, i);
    const cellKey = formatDateKey(cellDate);
    const isOtherMonth = cellDate.getMonth() !== month;
    const isToday = cellKey === todayKey;
    const isSelected = calendarMode === 'pick-task-date' && cellKey === calendarSelectedKey;
    const inActiveWeek =
      calendarMode === 'navigate' && cellKey >= activeWeekStartKey && cellKey <= activeWeekEndKey;
    const hasTasks = Array.isArray(weeklyTasks[cellKey]) && weeklyTasks[cellKey].length > 0;

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'cal-day-cell';
    if (isOtherMonth) btn.classList.add('other-month');
    if (inActiveWeek) btn.classList.add('in-active-week');
    if (isToday) btn.classList.add('is-today');
    if (isSelected) btn.classList.add('is-selected');

    const num = document.createElement('span');
    num.textContent = String(cellDate.getDate());
    btn.appendChild(num);

    if (hasTasks) {
      const dot = document.createElement('span');
      dot.className = 'cal-day-dot';
      btn.appendChild(dot);
    }

    btn.addEventListener('click', () => {
      if (calendarMode === 'pick-task-date') {
        selectTaskDateFromCalendar(cellKey);
        return;
      }
      activeWeekMonday = getMondayOfWeek(cellDate);
      closeCalendarModal();
      renderWeek();
      flashDayCard(cellKey);
    });

    el.calDaysGrid.appendChild(btn);
  }
}

function flashDayCard(dateKey) {
  requestAnimationFrame(() => {
    const card = el.weekGrid.querySelector(`[data-date-key="${dateKey}"]`);
    if (!card) return;
    card.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    card.classList.add('highlight-flash');
    setTimeout(() => card.classList.remove('highlight-flash'), 1200);
  });
}

/* ==========================================================================
   Global Arama Katmanı
   ========================================================================== */

function openSearchOverlay() {
  el.searchOverlay.classList.remove('hidden');
  el.searchOverlay.setAttribute('aria-hidden', 'false');
  el.searchInput.value = '';
  renderSearchResults('');
  requestAnimationFrame(() => el.searchInput.focus());
}

function closeSearchOverlay() {
  el.searchOverlay.classList.add('hidden');
  el.searchOverlay.setAttribute('aria-hidden', 'true');
}

function highlightMatch(text, query) {
  const safeText = escapeHtml(text);
  const safeQuery = escapeHtml(query).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  if (!safeQuery) return safeText;
  const regex = new RegExp(`(${safeQuery})`, 'gi');
  return safeText.replace(regex, '<mark class="search-highlight">$1</mark>');
}

function renderSearchResults(rawQuery) {
  const query = rawQuery.trim();
  if (!query) {
    el.searchResults.innerHTML = '<p class="empty-hint">Aramak istediğin kelimeyi yaz.</p>';
    return;
  }

  const qLower = query.toLocaleLowerCase('tr-TR');
  const state = storage.getState();
  const matches = [];

  // Haftalık görevlerde ara
  for (const [dateKey, tasks] of Object.entries(state.weeklyTasks || {})) {
    if (!Array.isArray(tasks)) continue;
    const dateObj = parseDateKey(dateKey);
    const dateLabel = formatFullTurkishDate(dateObj);
    for (const task of tasks) {
      const plain = stripHtmlToPlainText(task.text || '');
      if (plain.toLocaleLowerCase('tr-TR').includes(qLower)) {
        matches.push({
          scope: 'weekly',
          dateKey,
          sortKey: dateKey,
          dateLabel,
          text: plain,
          completed: Boolean(task.completed)
        });
      }
    }
  }

  // Aylık hedeflerde ara
  for (const [monthKey, tasks] of Object.entries(state.monthlyTasks || {})) {
    if (!Array.isArray(tasks)) continue;
    const { year, month } = parseMonthKey(monthKey);
    const dateLabel = `${formatMonthLabel(year, month)} · Aylık Plan`;
    for (const task of tasks) {
      const plain = stripHtmlToPlainText(task.text || '');
      if (plain.toLocaleLowerCase('tr-TR').includes(qLower)) {
        matches.push({
          scope: 'monthly',
          dateKey: monthKey,
          sortKey: `${monthKey}-99`,
          dateLabel,
          text: plain,
          completed: Boolean(task.completed)
        });
      }
    }
  }

  // Aylık notlarda ara
  for (const [monthKey, noteText] of Object.entries(state.monthlyNotes || {})) {
    if (!noteText || !noteText.toLocaleLowerCase('tr-TR').includes(qLower)) continue;
    const { year, month } = parseMonthKey(monthKey);
    matches.push({
      scope: 'monthly',
      dateKey: monthKey,
      sortKey: `${monthKey}-98`,
      dateLabel: `${formatMonthLabel(year, month)} · Aylık Not`,
      text: noteText.slice(0, 140),
      completed: false
    });
  }

  matches.sort((a, b) => b.sortKey.localeCompare(a.sortKey));

  if (matches.length === 0) {
    el.searchResults.innerHTML = '<p class="empty-hint">Eşleşen görev veya not bulunamadı.</p>';
    return;
  }

  el.searchResults.innerHTML = '';
  for (const item of matches) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `search-result-item${item.completed ? ' completed' : ''}`;
    btn.innerHTML = `
      <div class="search-result-top">
        <span class="search-result-date">${escapeHtml(item.dateLabel)}</span>
        <span class="search-result-status">${item.completed ? 'Tamamlandı' : 'Aktif'}</span>
      </div>
      <div class="search-result-text">${highlightMatch(item.text, query)}</div>
    `;

    btn.addEventListener('click', () => {
      closeSearchOverlay();
      if (item.scope === 'weekly') {
        closeMonthlyPlan();
        activeWeekMonday = getMondayOfWeek(parseDateKey(item.dateKey));
        renderWeek();
        flashDayCard(item.dateKey);
      } else {
        const { year, month } = parseMonthKey(item.dateKey);
        monthlyCursor = { year, month };
        renderMonthlyPlan();
        el.monthlyView.classList.remove('hidden');
        el.monthlyView.setAttribute('aria-hidden', 'false');
      }
    });

    el.searchResults.appendChild(btn);
  }
}

/* ==========================================================================
   Ayarlar, Senkronizasyon & Sabitlenen Bildirimler Modalı
   ========================================================================== */

function openSettingsModal() {
  // Tüm akordiyon bölümleri her açılışta kapalı başlasın
  el.settingsModal.querySelectorAll('.settings-accordion').forEach((item) => {
    item.open = false;
  });

  el.syncKeyInput.value = storage.getSyncKey();
  el.gcalClientIdInput.value = gcal.getClientId();
  renderSettingsCategories();
  updateGcalStatusUI(gcal.getStatus());
  updateSyncStatusUI(storage.getStatus());
  renderPinnedSection();
  el.settingsModal.classList.remove('hidden');
  el.settingsModal.setAttribute('aria-hidden', 'false');
}

function renderSettingsCategories() {
  const cats = getCategories();
  el.categoriesCountBadge.textContent = String(cats.length);
  el.settingsCategoriesList.innerHTML = '';

  if (cats.length === 0) {
    el.settingsCategoriesList.innerHTML = '<p class="empty-hint">Henüz kategori yok. Aşağıdan ekleyebilirsin.</p>';
    return;
  }

  for (const cat of cats) {
    const row = document.createElement('div');
    row.className = 'cat-manage-row';

    const colorInput = document.createElement('input');
    colorInput.type = 'color';
    colorInput.className = 'cat-color-input';
    colorInput.value = cat.color;
    colorInput.title = 'Rengi değiştir';
    colorInput.addEventListener('change', () => {
      cat.color = colorInput.value;
      storage.commit();
      renderAll();
    });

    const nameInput = document.createElement('input');
    nameInput.type = 'text';
    nameInput.className = 'text-input';
    nameInput.maxLength = 28;
    nameInput.value = cat.name;
    nameInput.addEventListener('change', () => {
      const cleaned = nameInput.value.trim();
      if (!cleaned) {
        nameInput.value = cat.name;
        return;
      }
      cat.name = cleaned;
      storage.commit();
      renderAll();
    });

    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'cat-delete-btn';
    delBtn.title = 'Kategoriyi sil';
    delBtn.setAttribute('aria-label', `${cat.name} kategorisini sil`);
    delBtn.innerHTML = `
      <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
        <line x1="18" y1="6" x2="6" y2="18"></line>
        <line x1="6" y1="6" x2="18" y2="18"></line>
      </svg>
    `;
    delBtn.addEventListener('click', () => {
      const state = storage.getState();
      state.categories = getCategories().filter((c) => c.id !== cat.id);
      storage.commit();
      renderSettingsCategories();
      renderAll();
      showToast('Kategori silindi');
    });

    row.appendChild(colorInput);
    row.appendChild(nameInput);
    row.appendChild(delBtn);
    el.settingsCategoriesList.appendChild(row);
  }
}

function addNewCategoryFromSettings() {
  const name = el.newCatName.value.trim();
  if (!name) {
    el.newCatName.focus();
    return;
  }
  const color = el.newCatColor.value || '#7cb342';
  const state = storage.getState();
  if (!Array.isArray(state.categories)) state.categories = [];
  state.categories.push({
    id: generateId('cat'),
    name: name.slice(0, 28),
    color
  });
  storage.commit();
  el.newCatName.value = '';
  renderSettingsCategories();
  renderAll();
  showToast(`"${name}" kategorisi eklendi`);
}

function closeSettingsModal() {
  el.settingsModal.classList.add('hidden');
  el.settingsModal.setAttribute('aria-hidden', 'true');
}

function renderPinnedSection() {
  const pinned = getAllPinnedEntries();

  // Bildirim izni rozeti
  const perm = notifier.getPermission();
  el.notifPermissionBadge.className = 'status-pill';
  if (perm === 'granted') {
    el.notifPermissionBadge.textContent = 'İzin Açık';
    el.notifPermissionBadge.classList.add('ok');
  } else if (perm === 'denied') {
    el.notifPermissionBadge.textContent = 'Engelli';
    el.notifPermissionBadge.classList.add('err');
  } else if (perm === 'unsupported') {
    el.notifPermissionBadge.textContent = 'Desteklenmiyor';
    el.notifPermissionBadge.classList.add('warn');
  } else {
    el.notifPermissionBadge.textContent = 'İzin Bekliyor';
    el.notifPermissionBadge.classList.add('warn');
  }

  el.pinnedTasksList.innerHTML = '';
  if (pinned.length === 0) {
    el.pinnedTasksList.innerHTML = '<p class="empty-hint">Bildirim ekranına sabitlenmiş görev yok.</p>';
    return;
  }

  for (const entry of pinned) {
    const item = document.createElement('div');
    item.className = 'pinned-list-item';

    const meta = document.createElement('div');
    meta.className = 'pinned-list-meta';

    const txt = document.createElement('span');
    txt.className = 'pinned-list-text';
    txt.textContent = stripHtmlToPlainText(entry.task.text);

    const dt = document.createElement('span');
    dt.className = 'pinned-list-date';
    dt.textContent = entry.label;

    meta.appendChild(txt);
    meta.appendChild(dt);

    const removeBtn = document.createElement('button');
    removeBtn.type = 'button';
    removeBtn.className = 'btn btn-ghost btn-sm';
    removeBtn.textContent = 'Kaldır';
    removeBtn.addEventListener('click', () => {
      unpinSpecificTask(entry.scope, entry.dateKey, entry.task.id);
    });

    item.appendChild(meta);
    item.appendChild(removeBtn);
    el.pinnedTasksList.appendChild(item);
  }
}

/* ==========================================================================
   Hafta Değiştirme & Dokunmatik Swipe
   ========================================================================== */

function toggleFocusDay(dateKey) {
  if (focusedDayKey === dateKey) {
    focusedDayKey = null;
  } else {
    focusedDayKey = dateKey;
    activeWeekMonday = getMondayOfWeek(parseDateKey(dateKey));
  }
  renderWeek();
}

function toggleFocusToday() {
  const todayKey = formatDateKey(new Date());
  if (!el.monthlyView.classList.contains('hidden')) {
    closeMonthlyPlan();
  }
  if (!el.notesView.classList.contains('hidden')) {
    closeNotesView();
  }
  if (focusedDayKey === todayKey) {
    focusedDayKey = null;
    renderWeek();
  } else {
    activeWeekMonday = getMondayOfWeek(new Date());
    focusedDayKey = todayKey;
    renderWeek();
  }
}

function changeFocusedDay(deltaDays) {
  if (!focusedDayKey) return;
  const nextDate = addDays(parseDateKey(focusedDayKey), deltaDays);
  focusedDayKey = formatDateKey(nextDate);
  activeWeekMonday = getMondayOfWeek(nextDate);
  renderWeek(deltaDays > 0 ? 'slide-left' : 'slide-right');
}

function changeWeek(deltaWeeks) {
  if (focusedDayKey) {
    changeFocusedDay(deltaWeeks);
    return;
  }
  activeWeekMonday = addDays(activeWeekMonday, deltaWeeks * 7);
  renderWeek(deltaWeeks > 0 ? 'slide-left' : 'slide-right');
}

function goToToday() {
  focusedDayKey = null;
  activeWeekMonday = getMondayOfWeek(new Date());
  renderWeek();
  flashDayCard(formatDateKey(new Date()));
}

function setupSwipeNavigation() {
  const PTR_THRESHOLD = 62;
  const PTR_MAX_HEIGHT = 76;

  let startX = 0;
  let startY = 0;
  let tracking = false;
  let pullingDown = false;
  let pullDistance = 0;
  let ptrBusy = false;

  const isAnyOverlayOpen = () =>
    !el.taskModal.classList.contains('hidden') ||
    !el.searchOverlay.classList.contains('hidden') ||
    !el.calendarModal.classList.contains('hidden') ||
    !el.settingsModal.classList.contains('hidden') ||
    !el.monthlyView.classList.contains('hidden');

  const resetPtr = () => {
    el.ptrIndicator.classList.remove('pulling', 'ready', 'syncing');
    el.ptrIndicator.style.height = '0px';
    el.ptrText.textContent = 'Senkronize etmek için çek';
    pullingDown = false;
    pullDistance = 0;
  };

  el.weekViewport.addEventListener(
    'touchstart',
    (e) => {
      if (e.touches.length !== 1 || isAnyOverlayOpen() || isDraggingTask) return;
      startX = e.touches[0].clientX;
      startY = e.touches[0].clientY;
      tracking = true;
      pullingDown = false;
      pullDistance = 0;
    },
    { passive: true }
  );

  el.weekViewport.addEventListener(
    'touchmove',
    (e) => {
      if (!tracking || ptrBusy || isDraggingTask || e.touches.length !== 1) return;
      const dx = e.touches[0].clientX - startX;
      const dy = e.touches[0].clientY - startY;

      // Sayfa en üstteyse ve dikey aşağı çekme yatay kaydırmadan baskınsa Pull-to-Refresh başlat
      const atTop = window.scrollY <= 2 && document.documentElement.scrollTop <= 2;
      if (atTop && dy > 10 && Math.abs(dy) > Math.abs(dx) * 1.4) {
        pullingDown = true;
        pullDistance = Math.min(PTR_MAX_HEIGHT, dy * 0.55);
        el.ptrIndicator.classList.add('pulling');
        el.ptrIndicator.style.height = `${Math.round(pullDistance)}px`;

        if (pullDistance >= PTR_THRESHOLD) {
          el.ptrIndicator.classList.add('ready');
          el.ptrText.textContent = 'Bırak, senkronize et';
        } else {
          el.ptrIndicator.classList.remove('ready');
          el.ptrText.textContent = 'Senkronize etmek için çek';
        }
      } else if (pullingDown && dy <= 0) {
        resetPtr();
      }
    },
    { passive: true }
  );

  el.weekViewport.addEventListener(
    'touchend',
    async (e) => {
      if (!tracking || e.changedTouches.length === 0) return;
      tracking = false;
      if (isDraggingTask) {
        resetPtr();
        return;
      }

      if (pullingDown) {
        const shouldSync = pullDistance >= PTR_THRESHOLD;
        pullingDown = false;
        pullDistance = 0;

        if (shouldSync && !ptrBusy) {
          ptrBusy = true;
          el.ptrIndicator.classList.remove('pulling', 'ready');
          el.ptrIndicator.classList.add('syncing');
          el.ptrIndicator.style.height = '';
          el.ptrText.textContent = 'Senkronize ediliyor...';

          try {
            await performManualRefreshSync();
          } finally {
            setTimeout(() => {
              resetPtr();
              ptrBusy = false;
            }, 350);
          }
        } else {
          resetPtr();
        }
        return;
      }

      const dx = e.changedTouches[0].clientX - startX;
      const dy = e.changedTouches[0].clientY - startY;

      if (Math.abs(dx) > 55 && Math.abs(dx) > Math.abs(dy) * 1.4) {
        if (dx < 0) {
          changeWeek(1);
        } else {
          changeWeek(-1);
        }
      }
    },
    { passive: true }
  );
}

/* ==========================================================================
   Sürükle-Bırak (Drag & Drop — Mobil Uzun Basma + Masaüstü Fare)
   ========================================================================== */

function setupTaskDragAndDrop() {
  const LONG_PRESS_MS = 280;
  const MOUSE_DRAG_THRESHOLD = 6;
  const TOUCH_CANCEL_DIST = 9;

  let pending = null;
  let active = null;
  let dropIndicator = null;

  const ensureIndicator = () => {
    if (!dropIndicator) {
      dropIndicator = document.createElement('div');
      dropIndicator.className = 'drop-indicator';
    }
    return dropIndicator;
  };

  const clearDragVisuals = () => {
    if (dropIndicator && dropIndicator.parentNode) {
      dropIndicator.parentNode.removeChild(dropIndicator);
    }
    document.querySelectorAll('.day-card.drag-over').forEach((c) => c.classList.remove('drag-over'));
    if (active) {
      active.sourceEl.classList.remove('dragging-source');
      if (active.ghostEl && active.ghostEl.parentNode) {
        active.ghostEl.parentNode.removeChild(active.ghostEl);
      }
    }
  };

  const startDragging = (p, clientX, clientY) => {
    const rect = p.el.getBoundingClientRect();
    const ghost = p.el.cloneNode(true);
    ghost.classList.add('drag-ghost');
    ghost.style.width = `${rect.width}px`;
    ghost.style.left = `${rect.left}px`;
    ghost.style.top = `${rect.top}px`;
    document.body.appendChild(ghost);

    p.el.classList.add('dragging-source');
    isDraggingTask = true;

    if (p.pointerType === 'touch' && navigator.vibrate) {
      try { navigator.vibrate(25); } catch {}
    }

    active = {
      pointerId: p.pointerId,
      pointerType: p.pointerType,
      sourceEl: p.el,
      ghostEl: ghost,
      scope: p.scope,
      sourceDateKey: p.dateKey,
      taskId: p.taskId,
      offsetX: clientX - rect.left,
      offsetY: clientY - rect.top,
      targetDateKey: p.dateKey,
      targetIndex: -1
    };

    updateDropTarget(clientX, clientY);
  };

  const updateDropTarget = (clientX, clientY) => {
    if (!active) return;

    active.ghostEl.style.left = `${Math.round(clientX - active.offsetX)}px`;
    active.ghostEl.style.top = `${Math.round(clientY - active.offsetY)}px`;

    document.querySelectorAll('.day-card.drag-over').forEach((c) => c.classList.remove('drag-over'));

    const hitEls = document.elementsFromPoint(clientX, clientY);
    let containerBody = null;
    let targetDateKey = null;

    if (active.scope === 'weekly') {
      const card = hitEls.find((node) => node.classList && node.classList.contains('day-card'));
      if (card) {
        card.classList.add('drag-over');
        targetDateKey = card.dataset.dateKey;
        containerBody = card.querySelector('.day-card-body');
      }
    } else if (active.scope === 'monthly') {
      const mBody = hitEls.find((node) => node.id === 'monthly-task-body');
      if (mBody) {
        targetDateKey = active.sourceDateKey;
        containerBody = mBody;
      }
    }

    if (!containerBody || !targetDateKey) {
      if (dropIndicator && dropIndicator.parentNode) {
        dropIndicator.parentNode.removeChild(dropIndicator);
      }
      active.targetDateKey = null;
      active.targetIndex = -1;
      return;
    }

    const siblings = Array.from(containerBody.querySelectorAll(':scope > .task-item')).filter(
      (item) => item !== active.sourceEl
    );

    let insertBeforeEl = null;
    let insertIndex = siblings.length;

    for (let i = 0; i < siblings.length; i++) {
      const box = siblings[i].getBoundingClientRect();
      if (clientY < box.top + box.height / 2) {
        insertBeforeEl = siblings[i];
        insertIndex = i;
        break;
      }
    }

    const ind = ensureIndicator();
    if (insertBeforeEl) {
      containerBody.insertBefore(ind, insertBeforeEl);
    } else {
      const filler = containerBody.querySelector(':scope > .day-empty-filler');
      if (filler) containerBody.insertBefore(ind, filler);
      else containerBody.appendChild(ind);
    }

    active.targetDateKey = targetDateKey;
    active.targetIndex = insertIndex;
  };

  const commitDrop = () => {
    if (!active) return;
    const { scope, sourceDateKey, targetDateKey, taskId, targetIndex } = active;
    clearDragVisuals();
    active = null;
    isDraggingTask = false;
    suppressNextTaskClick = true;
    setTimeout(() => { suppressNextTaskClick = false; }, 260);

    if (!targetDateKey || targetIndex < 0) return;

    const origList = [...getTasksList(scope, sourceDateKey)];
    const oldIdx = origList.findIndex((t) => t.id === taskId);
    if (oldIdx === -1) return;

    const [movedTask] = origList.splice(oldIdx, 1);

    if (sourceDateKey === targetDateKey) {
      const clampedIdx = Math.max(0, Math.min(origList.length, targetIndex));
      if (clampedIdx === oldIdx) return;
      origList.splice(clampedIdx, 0, movedTask);
      setTasksList(scope, sourceDateKey, origList);
      renderAll();
      return;
    }

    // Farklı güne taşındı
    movedTask.updatedAt = Date.now();
    setTasksList(scope, sourceDateKey, origList);
    const destList = [...getTasksList(scope, targetDateKey)];
    const clampedIdx = Math.max(0, Math.min(destList.length, targetIndex));
    destList.splice(clampedIdx, 0, movedTask);
    setTasksList(scope, targetDateKey, destList);
    renderAll();

    showToast(`Görev ${formatShortDate(parseDateKey(targetDateKey))} tarihine taşındı`);
    flashDayCard(targetDateKey);

    if (scope === 'weekly') {
      syncWeeklyTaskToGcal(targetDateKey, movedTask.id);
      if (movedTask.pinned && !movedTask.completed) {
        notifier.pinTask({
          task: movedTask,
          scope: 'weekly',
          dateKey: targetDateKey,
          label: getNotificationLabel('weekly', targetDateKey)
        });
      }
    }
  };

  const cancelAll = () => {
    if (pending) {
      clearTimeout(pending.timer);
      pending = null;
    }
    if (active) {
      clearDragVisuals();
      active = null;
      isDraggingTask = false;
    }
  };

  const onPointerDown = (e) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (e.target.closest('.task-check-btn')) return;

    const taskEl = e.target.closest('.task-item');
    if (!taskEl || !taskEl.dataset.taskId) return;

    const scope = taskEl.dataset.scope;
    const dateKey = taskEl.dataset.dateKey;
    const taskId = taskEl.dataset.taskId;
    if (!scope || !dateKey || !taskId) return;

    cancelAll();

    pending = {
      pointerId: e.pointerId,
      pointerType: e.pointerType,
      el: taskEl,
      scope,
      dateKey,
      taskId,
      startX: e.clientX,
      startY: e.clientY,
      timer: null
    };

    if (e.pointerType === 'touch') {
      pending.timer = setTimeout(() => {
        if (!pending) return;
        const p = pending;
        pending = null;
        startDragging(p, p.startX, p.startY);
      }, LONG_PRESS_MS);
    }
  };

  const onPointerMove = (e) => {
    if (active && e.pointerId === active.pointerId) {
      if (e.cancelable) e.preventDefault();
      updateDropTarget(e.clientX, e.clientY);
      return;
    }

    if (pending && e.pointerId === pending.pointerId) {
      const dx = e.clientX - pending.startX;
      const dy = e.clientY - pending.startY;
      const dist = Math.hypot(dx, dy);

      if (pending.pointerType === 'touch') {
        if (dist > TOUCH_CANCEL_DIST) {
          clearTimeout(pending.timer);
          pending = null;
        }
      } else if (dist > MOUSE_DRAG_THRESHOLD) {
        const p = pending;
        pending = null;
        startDragging(p, e.clientX, e.clientY);
      }
    }
  };

  const onPointerUp = (e) => {
    if (pending && e.pointerId === pending.pointerId) {
      clearTimeout(pending.timer);
      pending = null;
    }
    if (active && e.pointerId === active.pointerId) {
      commitDrop();
    }
  };

  // Dokunmatik sürükleme sırasında tarayıcı kaydırmasını kilitle
  document.addEventListener(
    'touchmove',
    (e) => {
      if (isDraggingTask && e.cancelable) {
        e.preventDefault();
      }
    },
    { passive: false }
  );

  el.weekGrid.addEventListener('pointerdown', onPointerDown);
  el.monthlyTaskBody.addEventListener('pointerdown', onPointerDown);
  window.addEventListener('pointermove', onPointerMove, { passive: false });
  window.addEventListener('pointerup', onPointerUp);
  window.addEventListener('pointercancel', cancelAll);
}

/* ==========================================================================
   Not Defteri (ColorNote Tarzı Grid + Otomatik Çerçeve Rengi + Şifre Kilit)
   ========================================================================== */

function getNotes() {
  const state = storage.getState();
  if (!Array.isArray(state.notes)) state.notes = [];
  return state.notes;
}

function applyNoteThemeToElement(node, bgHex) {
  const theme = deriveNoteTheme(bgHex);
  node.style.setProperty('--note-bg', theme.bg);
  node.style.setProperty('--note-border', theme.border);
  node.style.setProperty('--note-accent', theme.accent);
  node.style.setProperty('--note-text', theme.text);
  node.style.setProperty('--note-text-muted', theme.textMuted);
  return theme;
}

let isNotesGtasksSyncing = false;

async function syncSingleNoteToGtasks(noteId) {
  if (!gcal.hasTasksPermission()) return;
  const notes = getNotes();
  const idx = notes.findIndex((n) => n.id === noteId);
  if (idx === -1) return;
  const note = notes[idx];

  // Şifreli not ise ve önceden Google Tasks'a gittiyse oradan sil
  if (note.locked) {
    if (note.gtaskId) {
      const oldId = note.gtaskId;
      note.gtaskId = null;
      storage.commit();
      await gcal.deleteNoteFromGoogleTasks(oldId);
    }
    return;
  }

  const res = await gcal.upsertNoteToGoogleTasks(note);
  if (res.ok && res.gtaskId) {
    const freshNotes = getNotes();
    const freshIdx = freshNotes.findIndex((n) => n.id === noteId);
    if (freshIdx !== -1 && (freshNotes[freshIdx].gtaskId !== res.gtaskId || res.remoteUpdatedAt)) {
      freshNotes[freshIdx].gtaskId = res.gtaskId;
      if (res.remoteUpdatedAt) freshNotes[freshIdx].updatedAt = res.remoteUpdatedAt;
      storage.commit();
    }
  }
}

async function performTwoWayNotesGtasksSync({ allowInteractiveConnect = true, quietIfNoChange = false } = {}) {
  if (isNotesGtasksSyncing) return { ok: false, busy: true };

  if (!gcal.isConfigured()) {
    if (allowInteractiveConnect) {
      showToast('Önce 3 nokta menüsünden Google Client ID ayarlanmalı.', 3400);
    }
    return { ok: false, reason: 'unconfigured' };
  }

  if (!gcal.hasTasksPermission()) {
    if (!allowInteractiveConnect) return { ok: false, reason: 'needs_scope' };
    const conn = await gcal.connect({ silent: false });
    if (!conn.ok) {
      showToast(conn.reason, 3600);
      return { ok: false, reason: conn.reason };
    }
    if (!gcal.hasTasksPermission()) {
      showToast('Google Görevler izni verilmedi.', 3500);
      return { ok: false, reason: 'needs_scope' };
    }
  }

  isNotesGtasksSyncing = true;
  if (el.btnSyncNotesGtasks) el.btnSyncNotesGtasks.classList.add('spinning');

  try {
    const fetchRes = await gcal.fetchNotesFromGoogleTasks();
    if (!fetchRes.ok) {
      if (allowInteractiveConnect || !quietIfNoChange) {
        const hint =
          fetchRes.status === 403
            ? 'Google Cloud Console\'da "Google Tasks API" etkinleştirilmemiş olabilir.'
            : (fetchRes.error || 'Google Görevler eşitlenemedi.');
        showToast(hint, 4200);
      }
      return { ok: false, reason: fetchRes.error };
    }

    const remoteNotes = fetchRes.notes || [];
    const remoteIds = new Set(remoteNotes.map((r) => r.gtaskId));
    const localNotes = getNotes();

    let pulled = 0;
    let updated = 0;
    let removed = 0;
    let pushed = 0;
    let dirty = false;
    const toPush = [];

    // A) Google Tasks ("Ajandam Notlar") -> Yerel Not Defteri
    for (const r of remoteNotes) {
      let local = localNotes.find((n) => n.gtaskId === r.gtaskId);
      if (!local) {
        const normTitle = (r.title || '').trim().toLocaleLowerCase('tr-TR');
        const normBody = (r.content || '').trim();
        local = localNotes.find(
          (n) =>
            !n.locked &&
            !n.gtaskId &&
            (n.title || '').trim().toLocaleLowerCase('tr-TR') === normTitle &&
            (n.content || '').trim() === normBody
        );
      }

      if (!local) {
        localNotes.unshift({
          id: generateId('note'),
          title: r.title || 'Başlıksız Not',
          content: r.content || '',
          bgColor: NOTE_COLOR_PRESETS[0].bg,
          locked: false,
          passHash: null,
          passSalt: null,
          gtaskId: r.gtaskId,
          createdAt: r.updatedAt,
          updatedAt: r.updatedAt
        });
        pulled++;
        dirty = true;
        continue;
      }

      // Şifreli not asla uzaktan ezilmez
      if (local.locked) continue;

      if (local.gtaskId !== r.gtaskId) {
        local.gtaskId = r.gtaskId;
        dirty = true;
      }

      const differs = (local.title || '').trim() !== r.title || (local.content || '').trim() !== r.content;
      if (differs) {
        if (r.updatedAt >= (local.updatedAt || 0)) {
          local.title = r.title || 'Başlıksız Not';
          local.content = r.content || '';
          local.updatedAt = r.updatedAt;
          updated++;
          dirty = true;
        } else {
          toPush.push(local);
        }
      }
    }

    // B) Google Tasks'ta silinmiş şifresiz notları yerelden sil + henüz gönderilmemiş şifresiz notları topla
    for (let i = localNotes.length - 1; i >= 0; i--) {
      const n = localNotes[i];
      if (n.locked) {
        // Önceden şifresizken Google Tasks'a gittiyse temizle
        if (n.gtaskId) {
          const oldId = n.gtaskId;
          n.gtaskId = null;
          dirty = true;
          gcal.deleteNoteFromGoogleTasks(oldId);
        }
        continue;
      }
      if (n.gtaskId) {
        if (!remoteIds.has(n.gtaskId)) {
          localNotes.splice(i, 1);
          removed++;
          dirty = true;
        }
      } else {
        toPush.push(n);
      }
    }

    // C) Yerelde yeni veya daha güncel şifresiz notları Google Tasks'a gönder
    for (const note of toPush) {
      const up = await gcal.upsertNoteToGoogleTasks(note);
      if (up.ok && up.gtaskId) {
        note.gtaskId = up.gtaskId;
        if (up.remoteUpdatedAt) note.updatedAt = up.remoteUpdatedAt;
        pushed++;
        dirty = true;
      }
    }

    if (dirty) {
      storage.commit();
      renderNotesGrid();
    }

    const total = pulled + pushed + updated + removed;
    if (total > 0) {
      const parts = [];
      if (pulled > 0) parts.push(`${pulled} alındı`);
      if (pushed > 0) parts.push(`${pushed} gönderildi`);
      if (updated > 0) parts.push(`${updated} güncellendi`);
      if (removed > 0) parts.push(`${removed} silindi`);
      showToast(`Google Görevler eşitlendi (${parts.join(', ')})`);
    } else if (!quietIfNoChange) {
      showToast('Ajandam Notlar güncel');
    }

    return { ok: true, pulled, pushed, updated, removed };
  } finally {
    isNotesGtasksSyncing = false;
    if (el.btnSyncNotesGtasks) el.btnSyncNotesGtasks.classList.remove('spinning');
  }
}

function openNotesView() {
  closeMonthlyPlan();
  el.notesSortSelect.value = notesSortMode;
  el.notesSearchInput.value = '';
  renderNotesGrid();
  el.notesView.classList.remove('hidden');
  el.notesView.setAttribute('aria-hidden', 'false');
  if (gcal.hasTasksPermission()) {
    performTwoWayNotesGtasksSync({ allowInteractiveConnect: false, quietIfNoChange: true });
  }
}

function closeNotesView() {
  el.notesView.classList.add('hidden');
  el.notesView.setAttribute('aria-hidden', 'true');
}

function renderNotesGrid() {
  const query = (el.notesSearchInput?.value || '').trim().toLocaleLowerCase('tr-TR');
  let list = sortNotesList(getNotes(), notesSortMode);

  if (query) {
    list = list.filter((n) => {
      const titleMatch = stripHtmlToPlainText(n.title || '').toLocaleLowerCase('tr-TR').includes(query);
      const bodyMatch = !n.locked && stripHtmlToPlainText(n.content || '').toLocaleLowerCase('tr-TR').includes(query);
      return titleMatch || bodyMatch;
    });
  }

  el.notesGrid.innerHTML = '';
  if (list.length === 0) {
    el.notesGrid.innerHTML = `
      <div class="notes-empty-state">
        ${query ? 'Eşleşen not bulunamadı.' : 'Henüz not yok. Sağ üstteki "+ Yeni Not" ile başlayabilirsin.'}
      </div>
    `;
    return;
  }

  for (const note of list) {
    const card = document.createElement('button');
    card.type = 'button';
    card.className = 'note-card';
    applyNoteThemeToElement(card, note.bgColor);

    const titleEl = document.createElement('div');
    titleEl.className = 'note-card-title rich-text';
    titleEl.innerHTML = sanitizeRichText(note.title || (note.locked ? 'Kilitli Not' : 'Başlıksız Not'));
    card.appendChild(titleEl);

    if (note.locked) {
      const lockWrap = document.createElement('div');
      lockWrap.className = 'note-card-locked-body';
      lockWrap.setAttribute('aria-label', 'Şifreli not');
      lockWrap.innerHTML = `
        <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <path d="M17 10h-1V7a4 4 0 0 0-8 0v3H7a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-8a2 2 0 0 0-2-2zm-7-3a2 2 0 1 1 4 0v3h-4V7zm2 10.5a1.75 1.75 0 1 1 0-3.5 1.75 1.75 0 0 1 0 3.5z"/>
        </svg>
      `;
      card.appendChild(lockWrap);
    } else if (note.content) {
      const prevEl = document.createElement('div');
      prevEl.className = 'note-card-preview rich-text';
      prevEl.innerHTML = sanitizeRichText(note.content);
      card.appendChild(prevEl);
    }

    card.addEventListener('click', () => {
      if (note.locked) {
        openNoteUnlockModal(note);
      } else {
        openNoteModal(note);
      }
    });

    el.notesGrid.appendChild(card);
  }
}

function renderNoteColorSwatches() {
  if (!editingNoteContext) return;
  const current = (editingNoteContext.bgColor || '#24262b').toLowerCase();
  el.noteColorSwatches.innerHTML = '';

  for (const preset of NOTE_COLOR_PRESETS) {
    const theme = deriveNoteTheme(preset.bg);
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `note-swatch${current === preset.bg.toLowerCase() ? ' active' : ''}`;
    btn.style.setProperty('--swatch-bg', theme.bg);
    btn.style.setProperty('--swatch-accent', theme.accent);
    btn.title = preset.name;
    btn.setAttribute('aria-label', `${preset.name} rengi`);
    btn.addEventListener('click', () => {
      if (!editingNoteContext) return;
      editingNoteContext.bgColor = preset.bg;
      el.noteCustomColor.value = preset.bg;
      applyNoteThemeToElement(el.noteModalCard, preset.bg);
      renderNoteColorSwatches();
    });
    el.noteColorSwatches.appendChild(btn);
  }
}

function updateNoteLockUI() {
  if (!editingNoteContext) return;
  const locked = Boolean(editingNoteContext.wantLocked);
  el.btnNoteLockToggle.classList.toggle('active', locked);
  el.btnNoteLockToggle.setAttribute('aria-pressed', String(locked));
  el.noteLockBtnLabel.textContent = locked ? 'Kilitli' : 'Şifrele';

  const hasExistingHash = Boolean(editingNoteContext.existingPassHash);
  el.notePasswordPanel.classList.toggle('hidden', !locked);
  if (locked) {
    el.notePasswordInput.placeholder = hasExistingHash
      ? 'Mevcut şifre korunsun (değiştirmek için yaz)...'
      : 'Yeni şifre belirle...';
    el.notePasswordHint.textContent = hasExistingHash
      ? 'Boş bırakırsan eski şifre korunur; yeni şifre yazarsan güncellenir.'
      : 'Kilitli notun içeriği ana ekranda gizlenir, yalnızca bu şifreyle açılır.';
  }
}

function setNoteModalMode(mode) {
  if (!editingNoteContext) return;
  editingNoteContext.mode = mode;
  const isRead = mode === 'read';

  el.noteReadView.classList.toggle('hidden', !isRead);
  el.noteEditFields.classList.toggle('hidden', isRead);
  el.btnEditNote.classList.toggle('hidden', !isRead);
  el.btnSaveNote.classList.toggle('hidden', isRead);
  el.btnCancelNote.textContent = isRead ? 'Kapat' : 'İptal';

  if (isRead) {
    el.noteModalTitle.textContent = editingNoteContext.wantLocked ? 'Not (Kilitli)' : 'Not';
    const rawTitle = el.noteTitleInput.value.trim();
    const rawContent = el.noteContentInput.value;
    el.noteReadTitle.innerHTML = sanitizeRichText(rawTitle || 'Başlıksız Not');
    el.noteReadTitle.classList.toggle('hidden', !rawTitle);
    el.noteReadContent.innerHTML = rawContent ? sanitizeRichText(rawContent) : '<span style="opacity:0.55">İçerik yok</span>';
  } else {
    el.noteModalTitle.textContent = editingNoteContext.noteId ? 'Notu Düzenle' : 'Yeni Not';
    requestAnimationFrame(() => {
      if (editingNoteContext.noteId) el.noteContentInput.focus();
      else el.noteTitleInput.focus();
    });
  }
}

function openNoteModal(note = null) {
  editingNoteContext = {
    noteId: note ? note.id : null,
    mode: note ? 'read' : 'edit',
    bgColor: note?.bgColor || NOTE_COLOR_PRESETS[0].bg,
    wantLocked: Boolean(note?.locked),
    existingPassHash: note?.passHash || null,
    existingPassSalt: note?.passSalt || null
  };

  el.noteTitleInput.value = note?.title || '';
  el.noteContentInput.value = note?.content || '';
  el.notePasswordInput.value = '';
  el.noteCustomColor.value = editingNoteContext.bgColor;
  el.btnDeleteNote.classList.toggle('hidden', !note);

  applyNoteThemeToElement(el.noteModalCard, editingNoteContext.bgColor);
  renderNoteColorSwatches();
  updateNoteLockUI();
  setNoteModalMode(note ? 'read' : 'edit');

  el.noteModal.classList.remove('hidden');
  el.noteModal.setAttribute('aria-hidden', 'false');
}

function closeNoteModal() {
  el.noteModal.classList.add('hidden');
  el.noteModal.setAttribute('aria-hidden', 'true');
  editingNoteContext = null;
}

async function saveNoteFromModal() {
  if (!editingNoteContext) return;
  const title = el.noteTitleInput.value.trim();
  const content = el.noteContentInput.value.trim();
  if (!title && !content) {
    showToast('Boş not kaydedilemez');
    el.noteTitleInput.focus();
    return;
  }

  const { noteId, bgColor, wantLocked, existingPassHash, existingPassSalt } = editingNoteContext;
  let passHash = null;
  let passSalt = null;

  if (wantLocked) {
    const typedPass = el.notePasswordInput.value;
    if (typedPass) {
      passSalt = generateSalt();
      passHash = await hashNotePassword(typedPass, passSalt);
    } else if (existingPassHash && existingPassSalt) {
      passHash = existingPassHash;
      passSalt = existingPassSalt;
    } else {
      showToast('Notu kilitlemek için bir şifre yazmalısın', 3000);
      el.notePasswordInput.focus();
      return;
    }
  }

  const now = Date.now();
  const notes = getNotes();
  let savedNoteId = noteId;

  const fallbackTitle = stripHtmlToPlainText(content).split('\n')[0].slice(0, 40) || 'Başlıksız Not';

  if (noteId) {
    const idx = notes.findIndex((n) => n.id === noteId);
    if (idx !== -1) {
      notes[idx] = {
        ...notes[idx],
        title: title || fallbackTitle,
        content,
        bgColor,
        locked: Boolean(wantLocked && passHash),
        passHash,
        passSalt,
        updatedAt: now
      };
    }
  } else {
    savedNoteId = generateId('note');
    notes.unshift({
      id: savedNoteId,
      title: title || fallbackTitle,
      content,
      bgColor,
      locked: Boolean(wantLocked && passHash),
      passHash,
      passSalt,
      gtaskId: null,
      createdAt: now,
      updatedAt: now
    });
  }

  storage.commit();
  closeNoteModal();
  renderNotesGrid();
  showToast(noteId ? 'Not güncellendi' : 'Not kaydedildi');
  syncSingleNoteToGtasks(savedNoteId);
}

function deleteEditingNote() {
  if (!editingNoteContext || !editingNoteContext.noteId) return;
  const notes = getNotes();
  const idx = notes.findIndex((n) => n.id === editingNoteContext.noteId);
  if (idx === -1) return;

  const removed = { ...notes[idx] };
  const removedGtaskId = removed.gtaskId || null;
  notes.splice(idx, 1);
  storage.commit();
  closeNoteModal();
  renderNotesGrid();

  if (removedGtaskId) {
    gcal.deleteNoteFromGoogleTasks(removedGtaskId);
  }

  showToast('Not silindi', 5000, {
    actionLabel: 'Geri Al',
    onAction: () => {
      const restored = { ...removed, gtaskId: null, updatedAt: Date.now() };
      const current = getNotes();
      current.splice(Math.min(idx, current.length), 0, restored);
      storage.commit();
      renderNotesGrid();
      syncSingleNoteToGtasks(restored.id);
      showToast('Not geri alındı');
    }
  });
}

function openNoteUnlockModal(note) {
  unlockingNoteId = note.id;
  el.unlockNoteTitle.textContent = note.title || 'Kilitli Not';
  el.unlockPasswordInput.value = '';
  el.unlockErrorMsg.classList.add('hidden');
  el.noteUnlockModal.classList.remove('hidden');
  el.noteUnlockModal.setAttribute('aria-hidden', 'false');
  requestAnimationFrame(() => el.unlockPasswordInput.focus());
}

function closeNoteUnlockModal() {
  el.noteUnlockModal.classList.add('hidden');
  el.noteUnlockModal.setAttribute('aria-hidden', 'true');
  unlockingNoteId = null;
}

async function verifyAndUnlockNote() {
  if (!unlockingNoteId) return;
  const note = getNotes().find((n) => n.id === unlockingNoteId);
  if (!note) {
    closeNoteUnlockModal();
    return;
  }

  const entered = el.unlockPasswordInput.value;
  const hashed = await hashNotePassword(entered, note.passSalt || '');
  if (hashed === note.passHash) {
    closeNoteUnlockModal();
    openNoteModal(note);
  } else {
    el.unlockErrorMsg.classList.remove('hidden');
    el.unlockPasswordInput.select();
  }
}

/* ==========================================================================
   Tüm Arayüzü Güncelle
   ========================================================================== */

function renderAll() {
  renderWeek();
  if (!el.monthlyView.classList.contains('hidden')) {
    renderMonthlyPlan();
  }
  if (!el.notesView.classList.contains('hidden')) {
    renderNotesGrid();
  }
  if (!el.calendarModal.classList.contains('hidden')) {
    renderCalendarModal();
  }
  if (!el.settingsModal.classList.contains('hidden')) {
    renderSettingsCategories();
  }
  renderPinnedSection();
}

/* ==========================================================================
   Bildirim Aksiyonlarını İşleme (Service Worker -> Uygulama)
   ========================================================================== */

async function handleNotificationAction({ action, taskId, scope, dateKey }) {
  if (!action || !taskId || !scope || !dateKey) return;
  if (action === 'complete') {
    const task = getTasksList(scope, dateKey).find((t) => t.id === taskId);
    if (task && !task.completed) {
      await toggleTaskComplete(scope, dateKey, taskId);
      showToast('Görev bildirimden tamamlandı');
    }
  } else if (action === 'unpin') {
    await unpinSpecificTask(scope, dateKey, taskId);
  }
}

function processPendingUrlNotifAction() {
  const params = new URLSearchParams(window.location.search);
  const action = params.get('notifAction');
  if (!action) return;

  handleNotificationAction({
    action,
    taskId: params.get('taskId'),
    scope: params.get('scope'),
    dateKey: params.get('dateKey')
  });

  // URL'yi temizle
  const cleanUrl = window.location.pathname + window.location.hash;
  window.history.replaceState({}, '', cleanUrl);
}

/* ==========================================================================
   Olay Dinleyicileri
   ========================================================================== */

function bindEvents() {
  // Header
  el.btnCalendar.addEventListener('click', () => openCalendarModal());
  el.btnSearch.addEventListener('click', openSearchOverlay);
  el.btnPrevWeek.addEventListener('click', () => changeWeek(-1));
  el.btnNextWeek.addEventListener('click', () => changeWeek(1));
  el.btnTodayPill.addEventListener('click', goToToday);
  el.btnLogoFocusToday.addEventListener('click', toggleFocusToday);
  el.btnNotes.addEventListener('click', openNotesView);
  el.btnMonthlyPlan.addEventListener('click', openMonthlyPlan);
  el.btnMenu.addEventListener('click', openSettingsModal);

  // Toast Geri Al (Undo) Butonu
  el.toastActionBtn.addEventListener('click', () => {
    const fn = toastActionHandler;
    toastActionHandler = null;
    clearTimeout(toastTimer);
    el.toast.classList.add('hidden');
    el.toast.classList.remove('has-action');
    if (typeof fn === 'function') fn();
  });

  // Aylık Plan Drawer
  el.btnCloseMonthly.addEventListener('click', closeMonthlyPlan);
  el.btnPrevMonthPlan.addEventListener('click', () => {
    const d = new Date(monthlyCursor.year, monthlyCursor.month - 1, 1);
    monthlyCursor = { year: d.getFullYear(), month: d.getMonth() };
    renderMonthlyPlan();
  });
  el.btnNextMonthPlan.addEventListener('click', () => {
    const d = new Date(monthlyCursor.year, monthlyCursor.month + 1, 1);
    monthlyCursor = { year: d.getFullYear(), month: d.getMonth() };
    renderMonthlyPlan();
  });
  el.btnAddMonthlyTask.addEventListener('click', () => {
    const monthKey = formatMonthKey(monthlyCursor.year, monthlyCursor.month);
    openTaskModal({ scope: 'monthly', dateKey: monthKey, taskId: null });
  });
  el.monthlyTaskBody.addEventListener('click', () => {
    const monthKey = formatMonthKey(monthlyCursor.year, monthlyCursor.month);
    openTaskModal({ scope: 'monthly', dateKey: monthKey, taskId: null });
  });
  el.btnToggleCountdownForm.addEventListener('click', () => {
    const isHidden = el.countdownForm.classList.toggle('hidden');
    if (!isHidden) {
      if (!el.countdownDateInput.value) {
        el.countdownDateInput.value = formatDateKey(addDays(new Date(), 7));
      }
      el.countdownTitleInput.focus();
    }
  });
  el.countdownForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const title = el.countdownTitleInput.value.trim();
    const dateKey = el.countdownDateInput.value;
    if (!title || !/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) return;
    const state = storage.getState();
    if (!Array.isArray(state.countdowns)) state.countdowns = [];
    state.countdowns.push({
      id: generateId('cd'),
      title: title.slice(0, 60),
      dateKey
    });
    storage.commit();
    el.countdownTitleInput.value = '';
    el.countdownForm.classList.add('hidden');
    renderMonthlyCountdowns();
    showToast('Önemli gün eklendi');
  });
  el.monthlyNotesInput.addEventListener('input', () => {
    const monthKey = formatMonthKey(monthlyCursor.year, monthlyCursor.month);
    const val = el.monthlyNotesInput.value;
    const state = storage.getState();
    if (!val.trim()) {
      delete state.monthlyNotes[monthKey];
    } else {
      state.monthlyNotes[monthKey] = val;
    }
    el.monthlyNoteStatus.textContent = 'Kaydediliyor...';
    storage.commit({ debounceCloud: true });
    clearTimeout(noteSaveTimer);
    noteSaveTimer = setTimeout(() => {
      el.monthlyNoteStatus.textContent = 'Kaydedildi';
    }, 450);
  });

  // Not Defteri Kontrolleri
  el.btnCloseNotes.addEventListener('click', closeNotesView);
  el.btnSyncNotesGtasks.addEventListener('click', () => {
    performTwoWayNotesGtasksSync({ allowInteractiveConnect: true, quietIfNoChange: false });
  });
  el.btnNewNote.addEventListener('click', () => openNoteModal(null));
  el.notesSortSelect.addEventListener('change', (e) => {
    notesSortMode = e.target.value;
    localStorage.setItem('ajandam_notes_sort_v1', notesSortMode);
    renderNotesGrid();
  });
  el.notesSearchInput.addEventListener('input', renderNotesGrid);

  el.btnCloseNoteModal.addEventListener('click', closeNoteModal);
  el.btnCancelNote.addEventListener('click', closeNoteModal);
  el.btnEditNote.addEventListener('click', () => setNoteModalMode('edit'));
  el.noteModal.addEventListener('click', (e) => {
    if (e.target === el.noteModal) closeNoteModal();
  });
  el.noteCustomColor.addEventListener('input', (e) => {
    if (!editingNoteContext) return;
    editingNoteContext.bgColor = e.target.value;
    applyNoteThemeToElement(el.noteModalCard, editingNoteContext.bgColor);
    renderNoteColorSwatches();
  });
  el.btnNoteLockToggle.addEventListener('click', () => {
    if (!editingNoteContext) return;
    editingNoteContext.wantLocked = !editingNoteContext.wantLocked;
    updateNoteLockUI();
    if (editingNoteContext.wantLocked && !editingNoteContext.existingPassHash) {
      el.notePasswordInput.focus();
    }
  });
  el.btnDeleteNote.addEventListener('click', deleteEditingNote);
  el.noteForm.addEventListener('submit', (e) => {
    e.preventDefault();
    saveNoteFromModal();
  });

  el.btnCloseUnlock.addEventListener('click', closeNoteUnlockModal);
  el.btnCancelUnlock.addEventListener('click', closeNoteUnlockModal);
  el.noteUnlockModal.addEventListener('click', (e) => {
    if (e.target === el.noteUnlockModal) closeNoteUnlockModal();
  });
  el.noteUnlockForm.addEventListener('submit', (e) => {
    e.preventDefault();
    verifyAndUnlockNote();
  });

  // Arama
  el.btnCloseSearch.addEventListener('click', closeSearchOverlay);
  el.searchOverlay.addEventListener('click', (e) => {
    if (e.target === el.searchOverlay) closeSearchOverlay();
  });
  el.searchInput.addEventListener('input', (e) => renderSearchResults(e.target.value));

  // Takvim Modalı
  el.btnCloseCalendar.addEventListener('click', closeCalendarModal);
  el.calendarModal.addEventListener('click', (e) => {
    if (e.target === el.calendarModal) closeCalendarModal();
  });
  el.btnCalPrev.addEventListener('click', () => {
    const d = new Date(calendarCursor.year, calendarCursor.month - 1, 1);
    calendarCursor = { year: d.getFullYear(), month: d.getMonth() };
    renderCalendarModal();
  });
  el.btnCalNext.addEventListener('click', () => {
    const d = new Date(calendarCursor.year, calendarCursor.month + 1, 1);
    calendarCursor = { year: d.getFullYear(), month: d.getMonth() };
    renderCalendarModal();
  });
  el.btnCalToday.addEventListener('click', () => {
    if (calendarMode === 'pick-task-date') {
      selectTaskDateFromCalendar(formatDateKey(new Date()));
      return;
    }
    closeCalendarModal();
    goToToday();
  });

  // Görev Modalı
  el.btnTaskDatePicker.addEventListener('click', () => {
    if (!editingContext || editingContext.scope !== 'weekly') return;
    openCalendarModal({
      mode: 'pick-task-date',
      initialDateKey: editingContext.targetDateKey || editingContext.dateKey
    });
  });
  el.btnTaskPinToggle.addEventListener('click', () => {
    if (!editingContext || el.btnTaskPinToggle.disabled) return;
    editingContext.isPinned = !editingContext.isPinned;
    updatePinToggleUI();
    if (editingContext.mode === 'read' && editingContext.taskId) {
      applyInstantTaskMetaUpdate({ isPinned: editingContext.isPinned });
    }
  });
  el.btnTaskRepeatToggle.addEventListener('click', () => {
    const isHidden = el.taskRepeatPanel.classList.toggle('hidden');
    el.btnTaskRepeatToggle.setAttribute('aria-expanded', String(!isHidden));
  });
  el.repeatTypeSelect.addEventListener('change', () => {
    updateRepeatPanelUI({ setSmartDefaults: true });
    if (editingContext?.mode === 'read') {
      el.btnSaveTask.classList.remove('hidden');
    }
  });
  el.repeatMonthdayInput.addEventListener('input', () => {
    updateRepeatPanelUI();
    if (editingContext?.mode === 'read') {
      el.btnSaveTask.classList.remove('hidden');
    }
  });
  el.repeatCountInput.addEventListener('input', () => {
    updateRepeatPanelUI();
    if (editingContext?.mode === 'read') {
      el.btnSaveTask.classList.remove('hidden');
    }
  });
  el.btnCloseTask.addEventListener('click', closeTaskModal);
  el.btnCancelTask.addEventListener('click', closeTaskModal);
  el.btnEditTask.addEventListener('click', () => setTaskModalMode('edit'));
  el.taskModal.addEventListener('click', (e) => {
    if (e.target === el.taskModal) closeTaskModal();
  });
  el.btnDeleteTask.addEventListener('click', deleteEditingTask);
  el.btnDeleteSingle.addEventListener('click', () => executeDeleteTask({ deleteFutureSeries: false }));
  el.btnDeleteSeries.addEventListener('click', () => executeDeleteTask({ deleteFutureSeries: true }));
  el.taskForm.addEventListener('submit', (e) => {
    e.preventDefault();
    saveTaskFromModal();
  });
  el.taskTextInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      saveTaskFromModal();
    }
  });

  // Ayarlar & Senkronizasyon Modalı
  el.btnCloseSettings.addEventListener('click', closeSettingsModal);
  el.settingsModal.addEventListener('click', (e) => {
    if (e.target === el.settingsModal) closeSettingsModal();
  });
  el.btnAddCategory.addEventListener('click', addNewCategoryFromSettings);
  el.newCatName.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      addNewCategoryFromSettings();
    }
  });

  // Yazı Boyutu (px) Ayarları
  el.btnFontDec.addEventListener('click', () => {
    const cur = parseInt(el.fontSizeInput.value, 10) || DEFAULT_FONT_SIZE;
    applyFontSize(cur - 1);
  });
  el.btnFontInc.addEventListener('click', () => {
    const cur = parseInt(el.fontSizeInput.value, 10) || DEFAULT_FONT_SIZE;
    applyFontSize(cur + 1);
  });
  el.fontSizeInput.addEventListener('change', () => {
    applyFontSize(parseInt(el.fontSizeInput.value, 10));
  });
  el.fontSizeInput.addEventListener('input', () => {
    const val = parseInt(el.fontSizeInput.value, 10);
    if (!Number.isNaN(val) && val >= 10 && val <= 22) {
      applyFontSize(val);
    }
  });
  el.btnFontReset.addEventListener('click', () => {
    applyFontSize(DEFAULT_FONT_SIZE);
    showToast(`Yazı boyutu varsayılana (${DEFAULT_FONT_SIZE}px) döndü`);
  });

  // Google Takvim Kontrolleri
  el.btnSaveGcalClient.addEventListener('click', () => {
    const valid = gcal.setClientId(el.gcalClientIdInput.value);
    if (valid) {
      showToast('Google Client ID kaydedildi. Şimdi bağlanabilirsin.');
    } else if (!el.gcalClientIdInput.value.trim()) {
      showToast('Google Client ID temizlendi');
    } else {
      showToast('Geçerli bir Google Client ID gir (...apps.googleusercontent.com)', 3500);
    }
  });
  el.gcalAutosyncCheckbox.addEventListener('change', (e) => {
    gcal.setAutoSync(e.target.checked);
    showToast(e.target.checked ? 'Otomatik Google Takvim eşitleme açık' : 'Otomatik eşitleme kapalı');
  });
  el.btnGcalConnect.addEventListener('click', async () => {
    const res = await gcal.connect();
    if (res.ok) {
      showToast(`Google bağlandı (${gcal.getAccountHint()}), eşitleniyor...`);
      await performTwoWayGcalSync({ allowInteractiveConnect: false, quietIfNoChange: false });
      if (gcal.hasTasksPermission()) {
        await performTwoWayNotesGtasksSync({ allowInteractiveConnect: false, quietIfNoChange: true });
      }
    } else {
      showToast(res.reason, 4000);
    }
  });
  el.btnGcalDisconnect.addEventListener('click', () => {
    gcal.disconnect();
    showToast('Google bağlantısı kesildi');
  });
  el.btnGcalSyncAll.addEventListener('click', async () => {
    await performTwoWayGcalSync({ allowInteractiveConnect: true, quietIfNoChange: false });
    if (gcal.hasTasksPermission()) {
      await performTwoWayNotesGtasksSync({ allowInteractiveConnect: false, quietIfNoChange: true });
    }
  });
  el.btnRefreshPinned.addEventListener('click', refreshAllPinnedNotifications);
  el.btnUnpinAll.addEventListener('click', unpinAllTasks);
  el.btnSaveSyncKey.addEventListener('click', () => {
    const saved = storage.setSyncKey(el.syncKeyInput.value);
    el.syncKeyInput.value = saved;
    showToast(`Senkronizasyon kodu güncellendi: ${saved}`);
  });
  el.btnExportJson.addEventListener('click', () => {
    const blob = new Blob([storage.exportJSON()], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ajandam-yedek-${formatDateKey(new Date())}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Yedek dosyası indirildi');
  });
  el.inputImportJson.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      storage.importJSON(text);
      renderAll();
      showToast('Yedek başarıyla geri yüklendi');
    } catch {
      showToast('Geçersiz yedek dosyası', 3000);
    } finally {
      e.target.value = '';
    }
  });
  el.btnInstallPwa.addEventListener('click', async () => {
    if (!deferredInstallPrompt) return;
    deferredInstallPrompt.prompt();
    const { outcome } = await deferredInstallPrompt.userChoice;
    if (outcome === 'accepted') {
      el.btnInstallPwa.classList.add('hidden');
      showToast('Uygulama kuruluyor...');
    }
    deferredInstallPrompt = null;
  });

  // Klavye kısayolları
  document.addEventListener('keydown', (e) => {
    const tag = document.activeElement?.tagName;
    const isTyping = tag === 'INPUT' || tag === 'TEXTAREA';

    if (e.key === 'Escape') {
      if (!el.noteUnlockModal.classList.contains('hidden')) closeNoteUnlockModal();
      else if (!el.noteModal.classList.contains('hidden')) closeNoteModal();
      else if (!el.calendarModal.classList.contains('hidden')) closeCalendarModal();
      else if (!el.taskModal.classList.contains('hidden')) closeTaskModal();
      else if (!el.searchOverlay.classList.contains('hidden')) closeSearchOverlay();
      else if (!el.settingsModal.classList.contains('hidden')) closeSettingsModal();
      else if (!el.notesView.classList.contains('hidden')) closeNotesView();
      else if (!el.monthlyView.classList.contains('hidden')) closeMonthlyPlan();
      else if (focusedDayKey) {
        focusedDayKey = null;
        renderWeek();
      }
      return;
    }

    const anyModalOpen =
      !el.noteUnlockModal.classList.contains('hidden') ||
      !el.noteModal.classList.contains('hidden') ||
      !el.taskModal.classList.contains('hidden') ||
      !el.searchOverlay.classList.contains('hidden') ||
      !el.calendarModal.classList.contains('hidden') ||
      !el.settingsModal.classList.contains('hidden') ||
      !el.notesView.classList.contains('hidden') ||
      !el.monthlyView.classList.contains('hidden');

    if (isTyping || anyModalOpen) return;

    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      changeWeek(-1);
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      changeWeek(1);
    }
  });

  // PWA Kurulum Etkinliği
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredInstallPrompt = e;
    el.btnInstallPwa.classList.remove('hidden');
  });

  // Çoklu cihaz (Telefon <-> PC) otomatik senkronizasyon: uygulamaya dönünce ve 90 sn'de bir
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      backgroundAutoSync();
    }
  });
  window.addEventListener('focus', () => {
    backgroundAutoSync();
  });
  setInterval(() => {
    if (document.visibilityState === 'visible' && gcal.isConnected()) {
      backgroundAutoSync();
    }
  }, 90000);

  setupSwipeNavigation();
  setupTaskDragAndDrop();
  setupRichFormatToolbars();
}

function applyHtmlFormatToInput(inputEl, fmtCmd) {
  if (!inputEl) return;
  const val = inputEl.value || '';
  const start = typeof inputEl.selectionStart === 'number' ? inputEl.selectionStart : val.length;
  const end = typeof inputEl.selectionEnd === 'number' ? inputEl.selectionEnd : val.length;
  const selected = val.slice(start, end);

  let insertText = '';
  let cursorPos = start;

  if (fmtCmd === 'br') {
    insertText = '<br>';
    cursorPos = start + insertText.length;
  } else if (fmtCmd.startsWith('color:')) {
    const color = fmtCmd.slice(6);
    const open = `<font color="${color}">`;
    const close = '</font>';
    insertText = `${open}${selected}${close}`;
    cursorPos = selected ? start + insertText.length : start + open.length;
  } else {
    const open = `<${fmtCmd}>`;
    const close = `</${fmtCmd}>`;
    insertText = `${open}${selected}${close}`;
    cursorPos = selected ? start + insertText.length : start + open.length;
  }

  inputEl.value = val.slice(0, start) + insertText + val.slice(end);
  inputEl.focus();
  inputEl.setSelectionRange(cursorPos, cursorPos);
}

function setupRichFormatToolbars() {
  let lastNoteInput = el.noteContentInput;
  el.noteTitleInput.addEventListener('focus', () => { lastNoteInput = el.noteTitleInput; });
  el.noteContentInput.addEventListener('focus', () => { lastNoteInput = el.noteContentInput; });

  document.querySelectorAll('.fmt-toolbar').forEach((toolbar) => {
    const targetType = toolbar.dataset.fmtTarget;
    const getTarget = () => (targetType === 'note' ? (lastNoteInput || el.noteContentInput) : el.taskTextInput);

    // Seçimin kaybolmaması için butonlarda mousedown varsayılanını engelle
    toolbar.addEventListener('mousedown', (e) => {
      if (e.target.closest('.fmt-btn, .fmt-color-dot')) {
        e.preventDefault();
      }
    });

    toolbar.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-fmt]');
      if (!btn) return;
      applyHtmlFormatToInput(getTarget(), btn.dataset.fmt);
    });

    const picker = toolbar.querySelector('.fmt-color-picker');
    if (picker) {
      picker.addEventListener('change', () => {
        applyHtmlFormatToInput(getTarget(), `color:${picker.value}`);
      });
    }
  });
}

/* ==========================================================================
   Service Worker Kaydı & Başlatma
   ========================================================================== */

async function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  try {
    const reg = await navigator.serviceWorker.register('./service-worker.js');
    notifier.setRegistration(reg);

    navigator.serviceWorker.addEventListener('message', (event) => {
      if (event.data?.type === 'NOTIF_ACTION') {
        handleNotificationAction(event.data);
      }
    });
  } catch (err) {
    console.warn('Service Worker kaydı yapılamadı:', err);
  }
}

async function init() {
  loadSavedFontSize();
  bindEvents();
  updateGcalStatusUI(gcal.getStatus());
  renderAll();
  processPendingUrlNotifAction();
  await registerServiceWorker();
  await storage.initCloudSync();
  backgroundAutoSync();
}

init();
