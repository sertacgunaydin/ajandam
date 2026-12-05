/**
 * Ücretsiz PWA Bildirim Sabitleme Yöneticisi
 * ------------------------------------------
 * Harici ücretli sunucu gerektirmez; tarayıcının Web Notifications API ve
 * ServiceWorkerRegistration.showNotification() özelliğini kullanır.
 */

import { stripHtmlToPlainText } from './richtext.js';

const TAG_PREFIX = 'ajandam-pin-';

function withTimeout(promise, ms = 1800, fallback = null) {
  return Promise.race([
    Promise.resolve(promise),
    new Promise((resolve) => setTimeout(() => resolve(fallback), ms))
  ]);
}

export class PinNotificationManager {
  constructor() {
    this.swRegistration = null;
  }

  isSupported() {
    return typeof window !== 'undefined' && 'Notification' in window;
  }

  getPermission() {
    if (!this.isSupported()) return 'unsupported';
    return Notification.permission; // 'default' | 'granted' | 'denied'
  }

  setRegistration(reg) {
    this.swRegistration = reg;
  }

  async getRegistration() {
    if (this.swRegistration && this.swRegistration.active) {
      return this.swRegistration;
    }
    if ('serviceWorker' in navigator) {
      try {
        const ready = await Promise.race([
          navigator.serviceWorker.ready,
          new Promise((resolve) => setTimeout(() => resolve(null), 1500))
        ]);
        if (ready) {
          this.swRegistration = ready;
          return ready;
        }
        const reg = await navigator.serviceWorker.getRegistration();
        if (reg) {
          this.swRegistration = reg;
          return reg;
        }
      } catch {
        // ignore
      }
    }
    return null;
  }

  async ensurePermission() {
    if (!this.isSupported()) {
      return { ok: false, reason: 'Bu tarayıcı bildirim sabitlemeyi desteklemiyor.' };
    }
    if (Notification.permission === 'granted') {
      return { ok: true };
    }
    if (Notification.permission === 'denied') {
      return {
        ok: false,
        reason: 'Bildirim izni engellenmiş. Tarayıcı site ayarlarından izin verebilirsin.'
      };
    }

    try {
      const result = await Notification.requestPermission();
      if (result === 'granted') return { ok: true };
      return { ok: false, reason: 'Bildirim izni verilmedi.' };
    } catch {
      return { ok: false, reason: 'Bildirim izni istenemedi.' };
    }
  }

  async pinTask({ task, scope, dateKey, label }) {
    const perm = await this.ensurePermission();
    if (!perm.ok) return perm;

    const tag = `${TAG_PREFIX}${task.id}`;
    const title = `${label}`;
    const options = {
      body: stripHtmlToPlainText(task.text),
      tag,
      renotify: false,
      requireInteraction: true,
      silent: true,
      icon: './icons/bjk-notif-192.png',
      badge: './icons/bjk-badge-96.png',
      data: {
        taskId: task.id,
        scope,
        dateKey
      },
      actions: [
        { action: 'complete', title: 'Tamamla' },
        { action: 'unpin', title: 'Sabitlemeyi Kaldır' }
      ]
    };

    try {
      const reg = await this.getRegistration();
      if (reg && typeof reg.showNotification === 'function') {
        const done = await withTimeout(
          reg.showNotification(title, options).then(() => true),
          2000,
          'timeout'
        );
        if (done === true) return { ok: true };
      }

      // Service Worker henüz aktif değilse veya yanıt vermediyse standart Notification kullan
      const fallbackOptions = {
        body: options.body,
        tag: options.tag,
        requireInteraction: true,
        silent: true,
        icon: options.icon
      };
      new Notification(title, fallbackOptions);
      return { ok: true };
    } catch (err) {
      console.error('Bildirim sabitleme hatası:', err);
      return {
        ok: false,
        reason: 'Bildirim gösterilemedi. Uygulamayı HTTPS veya Ana Ekrana Ekle (PWA) ile açmayı dene.'
      };
    }
  }

  async unpinTask(taskId) {
    if (!this.isSupported()) return;
    const tag = `${TAG_PREFIX}${taskId}`;
    try {
      const reg = await this.getRegistration();
      if (reg && typeof reg.getNotifications === 'function') {
        const list = await withTimeout(reg.getNotifications({ tag }), 1500, []);
        if (Array.isArray(list)) {
          list.forEach((n) => n.close());
        }
      }
    } catch (err) {
      console.warn('Bildirim kapatma hatası:', err);
    }
  }

  async unpinAll() {
    if (!this.isSupported()) return;
    try {
      const reg = await this.getRegistration();
      if (reg && typeof reg.getNotifications === 'function') {
        const list = await withTimeout(reg.getNotifications(), 1500, []);
        if (Array.isArray(list)) {
          list
            .filter((n) => n.tag && n.tag.startsWith(TAG_PREFIX))
            .forEach((n) => n.close());
        }
      }
    } catch (err) {
      console.warn('Tüm bildirimleri kapatma hatası:', err);
    }
  }
}
