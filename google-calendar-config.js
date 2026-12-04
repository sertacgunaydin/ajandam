/**
 * Google Takvim Entegrasyonu Yapılandırması (100% Ücretsiz)
 * ---------------------------------------------------------
 * Harici sunucu gerektirmez; tarayıcı üzerinden doğrudan Google Calendar API v3 kullanır.
 *
 * Ücretsiz OAuth Client ID nasıl alınır? (3 dakika, kredi kartı gerekmez):
 * 1. https://console.cloud.google.com adresine sertacgunaydin@gmail.com ile giriş yap.
 * 2. Yeni bir proje oluştur (örn. "Haftalik Ajandam").
 * 3. Sol menü: APIs & Services > Library > "Google Calendar API" ara ve ENABLE (Etkinleştir) de.
 * 4. APIs & Services > OAuth consent screen > External seç > Uygulama adını gir,
 *    "Test users" kısmına sertacgunaydin@gmail.com adresini ekle ve kaydet.
 * 5. APIs & Services > Credentials > Create Credentials > OAuth client ID > Web application:
 *    - Authorized JavaScript origins kısmına şunları ekle:
 *      • http://127.0.0.1:8080 (yerel test için)
 *      • https://KULLANICIADIN.github.io (GitHub Pages adresin)
 * 6. Oluşan Client ID'yi (....apps.googleusercontent.com) aşağıya yapıştır
 *    veya doğrudan uygulamadaki 3 nokta menüsünden gir.
 */

export const GOOGLE_CALENDAR_CONFIG = {
  // Google Cloud Console'dan alınan Web OAuth Client ID:
  clientId: '120990361975-qd1tebc7du60r8l37q224kcks36f7g53.apps.googleusercontent.com',

  // Varsayılan Google hesabı (giriş ekranında otomatik önerilir)
  accountHint: 'sertacgunaydin@gmail.com',

  // Google Calendar API renk kodları:
  // "5" = Banana (Sarı / #F6BF26)
  eventColorId: '5',

  // Etkinliklerin ekleneceği takvim ('primary' = hesabın ana takvimi)
  calendarId: 'primary',

  // Google Görevler (Google Tasks) içinde notların senkronize edileceği liste adı
  tasksListTitle: 'Ajandam Notlar'
};

export function isGoogleClientIdValid(clientId) {
  return Boolean(
    clientId &&
    typeof clientId === 'string' &&
    clientId.includes('.apps.googleusercontent.com') &&
    !clientId.startsWith('BURAYA_')
  );
}
