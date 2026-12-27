# AudioMacine — ElevenLabs Auto Generator

**AudioMacine** adalah tool otomasi ringan dan cepat untuk mengubah naskah (`.txt` / `.json`) menjadi file audio `.mp3` menggunakan **API resmi ElevenLabs**. Dibangun dengan **Node.js murni (zero external dependencies)** sehingga tidak memerlukan `npm install`, hemat kredit lewat *smart caching*, mendukung pergantian suara secara dinamis, dan dilengkapi **notifikasi desktop Windows interaktif**.

---

## Fitur Utama

- **Ringan & Kenceng (Zero Dependency):** Menggunakan fitur bawaan Node.js v20+ (`fetch`, `fs`, `crypto`). Tidak perlu `node_modules`.
- **Suara Dinamis:** Ubah nama suara kapan saja lewat `config.json`, header `@voice:` di dalam script, atau flag `--voice` di CLI.
- **Hemat Kredit Otomatis:**
  - *Pre-flight quota check*: Mengecek sisa kredit akun sebelum mulai batch generate.
  - *Smart SHA-256 Cache*: Naskah dengan teks, suara, dan pengaturan yang sama tidak akan di-generate ulang.
  - Mendukung model `eleven_flash_v2_5` (0,5 kredit/karakter — hemat 50%) dan `eleven_multilingual_v2` (1 kredit/karakter — ekspresi penuh).
- **Notifikasi Windows Interaktif:**
  - Saat selesai generate: muncul notifikasi dengan tombol **Buka Folder Output**.
  - Saat kuota habis, API key bermasalah, atau error: muncul notifikasi yang saat diklik langsung mengarahkan ke halaman ElevenLabs (*Subscription / API Keys*) atau langsung membuka file log error di folder `logs/`.
- **Shortcut Klik-Ganda (`.bat`):** Tersedia `generate.bat`, `cek-kuota.bat`, dan `cek-suara.bat` untuk pemakaian harian tanpa perlu mengetik perintah.

---

## Software yang Harus Diinstall

| Software | Versi Minimum | Wajib? | Fungsi & Link Unduh |
| :--- | :--- | :--- | :--- |
| **Node.js** | v20.0.0+ (LTS) | **Wajib** | Menjalankan seluruh script AudioMacine. Unduh di [nodejs.org](https://nodejs.org/). |
| **Git** | Versi terbaru | Opsional (Wajib untuk GitHub) | Untuk *clone* / *push* ke repository GitHub. Unduh di [git-scm.com](https://git-scm.com/). |
| **Windows 10 / 11** | — | Direkomendasikan | Diperlukan untuk fitur *Windows Toast Notification* interaktif & file `.bat`. *(Di macOS/Linux CLI tetap berjalan normal tanpa toast Windows).* |
| **Akun & API Key ElevenLabs** | Resmi | **Wajib** | Diambil dari menu **Developers → API Keys** di [elevenlabs.io](https://elevenlabs.io/app/settings/api-keys). |

Untuk memastikan Node.js sudah terinstall, buka **PowerShell** atau **Command Prompt** lalu jalankan:
```powershell
node -v
```
Pastikan hasilnya `v20.x.x` atau lebih baru (misalnya `v24.x.x`).

---

## Cara Install & Setup

1. **Clone repository** (atau unduh & ekstrak folder proyek):
   ```powershell
   git clone <URL_REPO_GITHUB_ANDA> audiomacine
   cd audiomacine
   ```
   *(Tidak perlu menjalankan `npm install` karena proyek ini zero-dependency).*

2. **Buat file `.env` dari template:**
   - Salin file `.env.example` lalu ubah namanya menjadi `.env`.
   - Buka `.env` dan isi dengan API key resmi ElevenLabs Anda:
     ```env
     ELEVENLABS_API_KEY=sk_xxxxxxxxxxxxxxxxxxxxxxxx
     ```

3. **Cek daftar suara di akun Anda:**
   - Klik dua kali `cek-suara.bat` atau jalankan:
     ```powershell
     node src/cli.js voices
     ```
   - Salin `Voice ID` yang diinginkan lalu masukkan ke bagian `"voices"` di `config.json`.

4. **Uji simulasi (tanpa memotong kredit):**
   ```powershell
   node src/cli.js generate --dry-run
   ```

5. **Mulai generate audio:**
   - Taruh file naskah Anda di folder `scripts/`, lalu klik dua kali `generate.bat` atau jalankan:
     ```powershell
     node src/cli.js generate
     ```
   - File `.mp3` hasil generate akan otomatis tersimpan di folder `output/`.

---

## Struktur Proyek

```text
audiomacine/
├── src/
│   ├── cli.js           # Entrypoint CLI & orkestrasi batch
│   ├── elevenlabs.js    # Klien REST API resmi ElevenLabs & estimasi kredit
│   ├── parser.js        # Parser file naskah (.txt dan .json)
│   ├── cache.js         # Smart caching berbasis SHA-256
│   └── notifier.js      # Windows Toast Notification & pencatat log error
├── scripts/             # Taruh naskah .txt atau .json Anda di sini
├── output/              # Hasil audio .mp3 tersimpan otomatis di sini
├── logs/                # File log error tersimpan di sini
├── cache/               # Index cache lokal (otomatis terbuat)
├── config.json          # Konfigurasi suara dinamis, model, & voice settings
├── .env.example         # Template API key (aman untuk GitHub)
├── .gitignore           # Melindungi .env, output, logs, dan cache dari Git
├── generate.bat         # Shortcut Windows untuk generate semua script
├── cek-kuota.bat        # Shortcut Windows untuk cek sisa kredit
├── cek-suara.bat        # Shortcut Windows untuk melihat daftar Voice ID
├── README.md            # Dokumentasi utama (file ini)
├── PANDUAN_PENGGUNA.md  # Panduan pemakaian harian langkah demi langkah
└── DEVELOPER.md         # Dokumentasi teknis & arsitektur untuk developer
```

---

## Dokumentasi Lanjutan

- **Untuk Pengguna Harian:** Baca [PANDUAN_PENGGUNA.md](./PANDUAN_PENGGUNA.md) (cara tulis naskah, ganti suara, regenerate, hemat kredit, dan solusi error).
- **Untuk Developer:** Baca [DEVELOPER.md](./DEVELOPER.md) (arsitektur modul, alur API, keamanan Git, dan cara mengembangkan fitur baru).

---

## Catatan Keamanan GitHub

File `.env` sudah didaftarkan di `.gitignore` agar **API key Anda tidak pernah ikut ter-upload ke GitHub**. Sebelum melakukan `git push`, selalu pastikan lewat `git status` bahwa `.env` tidak muncul di daftar file yang akan di-commit.
