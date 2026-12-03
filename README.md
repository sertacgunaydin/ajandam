# Haftalık Ajandam (Minimalist Dark Mode PWA)

Derleme (build) gerektirmeyen, tamamen ücretsiz olarak **GitHub Pages** üzerinde çalışabilen, telefona uygulama gibi kurulabilen (PWA) minimalist karanlık temalı haftalık ve aylık ajanda uygulaması.

## Özellikler
- **Minimalist Karanlık Defter Tasarımı:** 2 sütunlu haftalık görünüm (Pazartesi–Salı, Çarşamba–Perşembe, Cuma–Cumartesi ve altta Pazar), yatay defter çizgileri ve bugünün gününde yer imi (bookmark) işareti.
- **Hızlı Görev Yönetimi:** Boş satıra dokunarak görev ekleme, göreve dokunarak düzenleme/silme, yeşil tik ile tamamlama ve tamamlanan görevin soluklaşması.
- **Haftalar Arası Geçiş:** Mobilde sağa/sola kaydırma (swipe), bilgisayarda sol/sağ ok tuşları ve üst bardaki oklar.
- **Aylık Takvim & Anlık Arama:** Üst soldaki takvim+yıl ikonundan aylık takvime geçiş; büyüteç ikonundan tüm haftalar ve aylık planlar içinde anlık arama.
- **Bağımsız Aylık Plan Sayfası:** Sağ üstteki `Aylık Plan` butonuyla açılan, aya özel hedefler ve otomatik kaydedilen notlar ekranı.
- **Ücretsiz Bildirim Sabitleme:** İstediğin görevleri açıp kapatılabilir şekilde telefonun bildirim ekranına sabitleme (Web Notifications API + Service Worker; bildirim üzerinden "Tamamla" ve "Sabitlemeyi Kaldır" butonlarıyla).
- **Google Takvim Senkronizasyonu (Sarı · Tam Gün):** Haftalık ajandaya eklediğin görevleri otomatik olarak `sertacgunaydin@gmail.com` Google Takvim hesabına **sarı renkli (`colorId: "5"`) tam gün etkinliği** olarak ekler, düzenler, tamamlandığında `✓` ekler ve silindiğinde takvimden de kaldırır.
- **Çevrimdışı + Bulut Senkronizasyonu:** Anında `localStorage` kaydı, isteğe bağlı ücretsiz **Firebase Firestore** gerçek zamanlı senkronizasyonu ve JSON yedekleme/geri yükleme.

## GitHub Pages ile Ücretsiz Yayınlama
1. GitHub'da yeni bir depo (repository) oluştur (ör. `ajandam`).
2. Bu klasördeki dosyaları (`index.html`, `styles.css`, `app.js`, `storage.js`, `notifications.js`, `firebase-config.js`, `manifest.json`, `service-worker.js` ve `icons/` klasörü) depoya yükle.
3. Depoda **Settings → Pages → Branch: `main` / `/ (root)` → Save** adımlarını uygula.
4. Verilen `https://kullaniciadin.github.io/ajandam/` bağlantısını telefonunda Chrome (Android) veya Safari (iOS) ile açıp **"Ana Ekrana Ekle"** seçeneğine dokun.

## Ücretsiz Firebase Firestore Senkronizasyonu (Opsiyonel)
1. [Firebase Console](https://console.firebase.google.com) üzerinden ücretsiz (Spark plan) bir proje oluştur.
2. **Firestore Database** oluştur.
3. **Proje Ayarları → Uygulamalar → Web (`</>`)** bölümünden `firebaseConfig` anahtarlarını kopyala.
4. `firebase-config.js` dosyasındaki `BURAYA_...` alanlarını kendi anahtarlarınla değiştir ve GitHub'a gönder.
5. Hem telefonunda hem bilgisayarında 3 nokta menüsünden aynı **Senkronizasyon Kodu**nu kullandığından emin ol.

## Ücretsiz Google Takvim Senkronizasyonu (Sarı · Tam Gün)
1. [Google Cloud Console](https://console.cloud.google.com) adresine `sertacgunaydin@gmail.com` ile giriş yap ve ücretsiz yeni bir proje oluştur (kredi kartı gerekmez).
2. **APIs & Services → Library** kısmından **Google Calendar API**'yi aratıp **Enable (Etkinleştir)** de.
3. **APIs & Services → OAuth consent screen** → **External** seç, uygulama adını gir, **Test users** bölümüne `sertacgunaydin@gmail.com` adresini ekle ve kaydet.
4. **APIs & Services → Credentials → Create Credentials → OAuth client ID → Web application** seç.
5. **Authorized JavaScript origins** kısmına uygulamanın adreslerini ekle:
   - `https://kullaniciadin.github.io` (GitHub Pages adresin)
   - `http://127.0.0.1:8080` (yerel test için)
6. Oluşan **Client ID** değerini (`...apps.googleusercontent.com`) [google-calendar-config.js](google-calendar-config.js) dosyasına yapıştır **veya** doğrudan uygulamadaki **3 nokta menüsü → Google Takvim** alanına girip **"Kaydet"** ve **"Google Takvim'e Bağlan"** butonuna bas.
7. Bağlandıktan sonra eklediğin her haftalık görev otomatik olarak sarı renkli tam gün etkinliği olarak Google Takvim'e işlenir. Önceden eklediğin görevler için **"Tüm Görevleri Aktar"** butonunu kullanabilirsin.

