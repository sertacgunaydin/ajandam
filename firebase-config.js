/**
 * Firebase Firestore Yapılandırması (Ücretsiz Spark Planı ile çalışır)
 * -------------------------------------------------------------------
 * 1. https://console.firebase.google.com adresinden ücretsiz bir proje oluştur.
 * 2. Firestore Database > Veritabanı Oluştur (Test modu veya kendi kuralınla).
 * 3. Proje Ayarları > Uygulamaların > Web (</>) ekle ve aşağıdaki değerleri kopyala.
 * 4. Aşağıdaki "BURAYA_..." alanlarını kendi Firebase bilgilerinle değiştir.
 *
 * NOT: Bu alanları doldurana kadar uygulama hiçbir hata vermeden tamamen
 * localStorage (yerel depolama) ile sorunsuz çalışmaya devam eder.
 */

export const firebaseConfig = {
  apiKey: "BURAYA_API_KEY",
  authDomain: "BURAYA_PROJE_ID.firebaseapp.com",
  projectId: "BURAYA_PROJE_ID",
  storageBucket: "BURAYA_PROJE_ID.firebasestorage.app",
  messagingSenderId: "BURAYA_SENDER_ID",
  appId: "BURAYA_APP_ID"
};

/**
 * Firestore içinde ajanda verilerinin tutulacağı koleksiyon adı.
 * Cihazlar arası eşleşme, uygulamadaki 3 nokta menüsündeki "Senkronizasyon Kodu" ile yapılır.
 */
export const FIRESTORE_COLLECTION = "ajandam_verileri";

/**
 * Varsayılan senkronizasyon kodu (uygulama içinden değiştirilebilir).
 */
export const DEFAULT_SYNC_KEY = "ajandam-ana";

/**
 * Firebase anahtarlarının gerçekten doldurulup doldurulmadığını kontrol eder.
 */
export function isFirebaseConfigured() {
  return Boolean(
    firebaseConfig.apiKey &&
    !firebaseConfig.apiKey.startsWith("BURAYA_") &&
    firebaseConfig.projectId &&
    !firebaseConfig.projectId.startsWith("BURAYA_")
  );
}
