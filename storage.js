import {
  firebaseConfig,
  FIRESTORE_COLLECTION,
  DEFAULT_SYNC_KEY,
  isFirebaseConfigured
} from './firebase-config.js';

const STORAGE_KEY = 'ajandam_data_v1';
const SYNC_KEY_STORAGE = 'ajandam_sync_key_v1';

const FIREBASE_SDK_VERSION = '11.0.1';

export const DEFAULT_CATEGORIES = [
  { id: 'cat_acil', name: 'Acil', color: '#e53935' },
  { id: 'cat_siparis', name: 'Sipariş', color: '#fb8c00' },
  { id: 'cat_fatura', name: 'Fatura', color: '#7cb342' },
  { id: 'cat_randevu', name: 'Randevu', color: '#29b6f6' }
];

function cloneDefaultCategories() {
  return DEFAULT_CATEGORIES.map((c) => ({ ...c }));
}

function createEmptyState() {
  return {
    version: 1,
    updatedAt: 0,
    categories: cloneDefaultCategories(),
    countdowns: [],    // [ { id, title, dateKey } ]
    notes: [],         // [ { id, title, content, bgColor, locked, passHash, passSalt, createdAt, updatedAt } ]
    weeklyTasks: {},   // { "YYYY-MM-DD": [ { id, text, completed, pinned, categoryId, recurrence, recurrenceGroupId, gcalEventId, createdAt, updatedAt } ] }
    monthlyTasks: {},  // { "YYYY-MM": [ { id, text, completed, pinned, categoryId, createdAt, updatedAt } ] }
    monthlyNotes: {}   // { "YYYY-MM": "not metni" }
  };
}

function normalizeNotes(raw) {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((n) => n && typeof n === 'object')
    .map((n) => ({
      id: String(n.id || `note_${Math.random().toString(36).slice(2, 8)}`),
      title: typeof n.title === 'string' ? n.title : '',
      content: typeof n.content === 'string' ? n.content : '',
      bgColor: /^#[0-9a-fA-F]{6}$/.test(n.bgColor || '') ? n.bgColor : '#26282e',
      locked: Boolean(n.locked && n.passHash),
      passHash: typeof n.passHash === 'string' ? n.passHash : null,
      passSalt: typeof n.passSalt === 'string' ? n.passSalt : null,
      gtaskId: typeof n.gtaskId === 'string' ? n.gtaskId : null,
      createdAt: typeof n.createdAt === 'number' ? n.createdAt : Date.now(),
      updatedAt: typeof n.updatedAt === 'number' ? n.updatedAt : Date.now()
    }));
}

function normalizeCountdowns(raw) {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((c) => c && typeof c === 'object' && typeof c.title === 'string' && c.title.trim() && /^\d{4}-\d{2}-\d{2}$/.test(c.dateKey || ''))
    .map((c) => ({
      id: String(c.id || `cd_${Math.random().toString(36).slice(2, 7)}`),
      title: c.title.trim().slice(0, 60),
      dateKey: c.dateKey
    }));
}

function normalizeCategories(rawCats) {
  if (!Array.isArray(rawCats)) return cloneDefaultCategories();
  return rawCats
    .filter((c) => c && typeof c === 'object' && typeof c.name === 'string' && c.name.trim())
    .map((c) => ({
      id: String(c.id || `cat_${Math.random().toString(36).slice(2, 7)}`),
      name: c.name.trim().slice(0, 28),
      color: /^#[0-9a-fA-F]{6}$/.test(c.color || '') ? c.color : '#7cb342'
    }));
}

function normalizeState(raw) {
  const base = createEmptyState();
  if (!raw || typeof raw !== 'object') return base;
  return {
    version: 1,
    updatedAt: typeof raw.updatedAt === 'number' ? raw.updatedAt : Date.now(),
    categories: normalizeCategories(raw.categories),
    countdowns: normalizeCountdowns(raw.countdowns),
    notes: normalizeNotes(raw.notes),
    weeklyTasks: raw.weeklyTasks && typeof raw.weeklyTasks === 'object' ? raw.weeklyTasks : {},
    monthlyTasks: raw.monthlyTasks && typeof raw.monthlyTasks === 'object' ? raw.monthlyTasks : {},
    monthlyNotes: raw.monthlyNotes && typeof raw.monthlyNotes === 'object' ? raw.monthlyNotes : {}
  };
}

function sanitizeSyncKey(key) {
  const cleaned = String(key || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '');
  return cleaned || DEFAULT_SYNC_KEY;
}

export class AgendaStorage {
  constructor({ onRemoteUpdate, onStatusChange } = {}) {
    this.onRemoteUpdate = onRemoteUpdate || (() => {});
    this.onStatusChange = onStatusChange || (() => {});

    this.state = this.loadLocal();
    this.syncKey = sanitizeSyncKey(localStorage.getItem(SYNC_KEY_STORAGE) || DEFAULT_SYNC_KEY);

    this.firebaseReady = false;
    this.db = null;
    this.firestoreMod = null;
    this.unsubscribe = null;
    this.pushTimer = null;
    this.isApplyingRemote = false;

    this.status = {
      mode: 'local', // 'local' | 'connecting' | 'synced' | 'syncing' | 'error'
      label: 'Yerel Mod',
      detail: 'Firebase anahtarları girilene kadar veriler yalnızca bu cihazda (localStorage) saklanır.'
    };
  }

  getState() {
    return this.state;
  }

  getSyncKey() {
    return this.syncKey;
  }

  getStatus() {
    return this.status;
  }

  setStatus(mode, label, detail) {
    this.status = { mode, label, detail };
    this.onStatusChange(this.status);
  }

  loadLocal() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return createEmptyState();
      return normalizeState(JSON.parse(raw));
    } catch (err) {
      console.warn('localStorage okuma hatası:', err);
      return createEmptyState();
    }
  }

  saveLocal() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.state));
    } catch (err) {
      console.error('localStorage yazma hatası:', err);
    }
  }

  commit({ debounceCloud = false } = {}) {
    this.state.updatedAt = Date.now();
    this.saveLocal();

    if (this.firebaseReady && !this.isApplyingRemote) {
      if (debounceCloud) {
        clearTimeout(this.pushTimer);
        this.pushTimer = setTimeout(() => this.pushToCloud(), 550);
      } else {
        clearTimeout(this.pushTimer);
        this.pushToCloud();
      }
    }
  }

  async initCloudSync() {
    if (!isFirebaseConfigured()) {
      this.setStatus(
        'local',
        'Yerel Mod',
        'Firebase anahtarları henüz girilmedi. Verilerin bu cihazda güvenle saklanıyor.'
      );
      return false;
    }

    this.setStatus('connecting', 'Bağlanıyor...', 'Firebase Firestore bağlantısı kuruluyor...');

    try {
      const appMod = await import(
        `https://www.gstatic.com/firebasejs/${FIREBASE_SDK_VERSION}/firebase-app.js`
      );
      const firestoreMod = await import(
        `https://www.gstatic.com/firebasejs/${FIREBASE_SDK_VERSION}/firebase-firestore.js`
      );

      const app = appMod.getApps().length
        ? appMod.getApps()[0]
        : appMod.initializeApp(firebaseConfig);

      this.db = firestoreMod.getFirestore(app);
      this.firestoreMod = firestoreMod;
      this.firebaseReady = true;

      this.attachListener();
      return true;
    } catch (err) {
      console.error('Firebase başlatma hatası:', err);
      this.setStatus(
        'error',
        'Bağlantı Hatası',
        'Firebase bağlantısı kurulamadı. Yerel depolama aktif kalmaya devam ediyor.'
      );
      return false;
    }
  }

  attachListener() {
    if (!this.firebaseReady || !this.db || !this.firestoreMod) return;

    if (this.unsubscribe) {
      this.unsubscribe();
      this.unsubscribe = null;
    }

    const { doc, onSnapshot } = this.firestoreMod;
    const docRef = doc(this.db, FIRESTORE_COLLECTION, this.syncKey);

    this.unsubscribe = onSnapshot(
      docRef,
      (snapshot) => {
        if (!snapshot.exists()) {
          // Bulutta kayıt yoksa ve yerelde veri varsa ilk veriyi yükle
          if (this.state.updatedAt > 0) {
            this.pushToCloud();
          } else {
            this.setStatus(
              'synced',
              'Senkronize',
              `Firebase Firestore bağlı (Kod: ${this.syncKey}).`
            );
          }
          return;
        }

        const remote = normalizeState(snapshot.data());
        if (remote.updatedAt > this.state.updatedAt) {
          this.isApplyingRemote = true;
          this.state = remote;
          this.saveLocal();
          this.isApplyingRemote = false;
          this.onRemoteUpdate(this.state);
        } else if (this.state.updatedAt > remote.updatedAt) {
          // Yerel veri çevrimdışıyken güncellendiyse buluta gönder
          this.pushToCloud();
        }

        this.setStatus(
          'synced',
          'Senkronize',
          `Firebase Firestore bağlı (Kod: ${this.syncKey}).`
        );
      },
      (err) => {
        console.error('Firestore dinleme hatası:', err);
        this.setStatus(
          'error',
          'Eşitleme Hatası',
          'Firestore okuma/yazma izni veya bağlantı sorunu. Yerel kayıt aktif.'
        );
      }
    );
  }

  async pushToCloud() {
    if (!this.firebaseReady || !this.db || !this.firestoreMod) return;
    const { doc, setDoc } = this.firestoreMod;
    const docRef = doc(this.db, FIRESTORE_COLLECTION, this.syncKey);

    this.setStatus('syncing', 'Eşitleniyor...', 'Değişiklikler buluta gönderiliyor...');
    try {
      const cleanPayload = JSON.parse(JSON.stringify(this.state));
      await setDoc(docRef, cleanPayload);
      this.setStatus(
        'synced',
        'Senkronize',
        `Firebase Firestore bağlı (Kod: ${this.syncKey}).`
      );
    } catch (err) {
      console.error('Firestore yazma hatası:', err);
      this.setStatus(
        'error',
        'Gönderilemedi',
        'İnternet kesik veya Firestore kuralları yazmayı engelliyor. Yerel kayıt korundu.'
      );
    }
  }

  setSyncKey(newKey) {
    const clean = sanitizeSyncKey(newKey);
    this.syncKey = clean;
    localStorage.setItem(SYNC_KEY_STORAGE, clean);
    if (this.firebaseReady) {
      this.attachListener();
    }
    return clean;
  }

  exportJSON() {
    return JSON.stringify(this.state, null, 2);
  }

  importJSON(jsonText) {
    const parsed = JSON.parse(jsonText);
    this.state = normalizeState(parsed);
    this.commit();
    return this.state;
  }
}
