/**
 * Firebase Firestore Yapılandırması (Ücretsiz Spark Planı)
 * Proje: Ajanda (ajanda-fd6ad)
 */

export const firebaseConfig = {
  apiKey: "AIzaSyDIi7U22Wls7TsoIbAbzIDUUSwIvI7ogAE",
  authDomain: "ajanda-fd6ad.firebaseapp.com",
  projectId: "ajanda-fd6ad",
  storageBucket: "ajanda-fd6ad.firebasestorage.app",
  messagingSenderId: "1055655171830",
  appId: "1:1055655171830:web:5a69faeccd209517b6bed7"
};

/**
 * Firestore içinde ajanda verilerinin tutulacağı koleksiyon adı.
 * Cihazlar arası eşleşme, uygulamadaki 3 nokta menüsündeki "Senkronizasyon Kodu" ile yapılır.
 */
export const FIRESTORE_COLLECTION = "ajandam_verileri";

/**
 * Varsayılan senkronizasyon kodu (hem telefon hem bilgisayarda aynı kod kullanılır).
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
