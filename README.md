# AI Studio ke APK (Gratis via GitHub Actions)

Ubah aplikasi yang dibuat di **Google AI Studio** menjadi file **Android `.apk`** bertanda tangan yang langsung bisa diunduh dan dipasang di HP Android — **100% gratis tanpa billing dan tanpa install Android SDK di PC/HP Anda**.

## Cara Menggunakan Langsung dari Browser (HP / PC)

### Cara A — Dari Link / URL Aplikasi Google AI Studio (Paling Cepat)
1. Buka tab **Actions** di repositori GitHub ini.
2. Pilih workflow **Build APK Google AI Studio** → klik **Run workflow**.
3. Pilih `mode`: **`url`**, masukkan:
   - `target_url`: Link aplikasi Google AI Studio Anda (misalnya `https://...`)
   - `app_name`: Nama aplikasi yang tampil di HP Android
   - `theme_color`: Warna status bar & ikon (contoh `#0F766E`)
4. Klik **Run workflow** dan tunggu ~25–40 detik.
5. Buka tab **Releases** di repositori ini → klik file **`.apk`** di bagian **Assets** untuk langsung mengunduh dan memasangnya di HP Android.

### Cara B — Dari File `.zip` atau Kode HTML Hasil Ekspor Google AI Studio
1. Di Google AI Studio, klik **Download App (ZIP)**.
2. Di repositori GitHub ini, buka folder [`app-source/`](app-source/) → klik **Add file → Upload files**.
3. Unggah file `.zip` (atau ganti `index.html`) dan opsional ubah pengaturan di [`app-source/apk-config.json`](app-source/apk-config.json) (nama aplikasi, package ID, warna tema) atau unggah gambar `icon.png` untuk ikon kustom.
4. Klik **Commit changes**.
5. GitHub Actions akan **otomatis** mengompilasi (termasuk proyek Vite/React maupun HTML statis) dan mempublikasikan file **`.apk`** di tab **Releases**.

### Opsional: Menyematkan `GEMINI_API_KEY` Secara Aman
Jika aplikasi Google AI Studio Anda membutuhkan `GEMINI_API_KEY` saat build/runtime:
1. Buka **Settings → Secrets and variables → Actions → New repository secret**.
2. Tambahkan secret bernama `GEMINI_API_KEY`.
3. Workflow otomatis membacanya tanpa mengekspos API key di kode repositori.

---

## Menjalankan Web UI Secara Lokal (Opsional)

Jika ingin menjalankan tampilan web secara lokal di PC Anda:

```bash
npm start
```

Atau kompilasi lewat CLI:

```bash
node scripts/build-cli.js --mode=app_folder
node scripts/build-cli.js --mode=url --target-url="https://example.com" --app-name="Aplikasi Saya"
```
