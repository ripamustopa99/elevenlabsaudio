# Dokumentasi Developer — AudioMacine

Dokumen ini menjelaskan arsitektur kode, alur eksekusi, kontrak API, dan panduan pengembangan untuk **AudioMacine**.

---

## 1. Prinsip Desain

- **Zero External Dependencies:** Dibangun sepenuhnya menggunakan ESM native dan API bawaan Node.js v20+ (`fetch`, `node:fs/promises`, `node:crypto`, `node:child_process`, `node:path`). Ini menjaga startup cepat, bebas konflik versi dependency, dan mudah didistribusikan.
- **Fail-Fast & Credit-Safe:** Validasi kuota (`GET /v1/user/subscription`) dan pengecekan cache dilakukan *sebelum* memulai request `POST /v1/text-to-speech`, sehingga tidak membuang kredit secara sia-sia saat kredit tidak mencukupi.
- **Modular:** Setiap tanggung jawab dipisah ke file sendiri di bawah `src/`.

---

## 2. Arsitektur & Alur Eksekusi

```text
[scripts/*.txt | *.json]
          │
          ▼
   src/parser.js       ──► Normalisasi menjadi array Job { id, voice, model, text }
          │
          ▼
     src/cli.js        ──► Orkestrasi argumen CLI, dry-run, estimasi kredit
          │
     ┌────┴──────────────────────┐
     ▼                           ▼
src/cache.js             src/elevenlabs.js
(SHA-256 lookup)         - loadEnv()
                         - getSubscription()
                         - resolveVoiceId()
                         - textToSpeech()
     │                           │
     └──────────┬────────────────┘
                ▼
     [output/<id>.mp3]
                │
                ▼ (Sukses / Error)
        src/notifier.js
        - writeErrorLog() -> logs/error-*.log
        - notifyWindows() -> WinRT Toast Notification (PowerShell)
```

---

## 3. Penjelasan Modul (`src/`)

### `src/cli.js`
Entrypoint utama. Mendukung 3 sub-command:
- `generate`: Memuat job dari `scripts/` (atau `--input`), menghitung estimasi kredit, mengecek kuota, resolve suara (di-memoize per sesi), mengecek cache, memanggil TTS, menyimpan cache secara incremental setiap selesai 1 file, dan mengirim notifikasi.
- `quota`: Menampilkan status langganan, karakter terpakai, sisa kredit, dan tanggal reset.
- `voices`: Menampilkan semua suara yang tersedia di akun ElevenLabs (bisa difilter dengan `--voice <kata>`).

### `src/elevenlabs.js`
Klien HTTP resmi ElevenLabs (`https://api.elevenlabs.io/v1`):
- `loadEnv(envPath)`: Parser `.env` ringan tanpa `dotenv`.
- `ElevenLabsError`: Custom error class membawa `status`, `code` (`MISSING_API_KEY`, `AUTH_ERROR`, `QUOTA_EXCEEDED`, `RATE_LIMITED`, `VOICE_NOT_FOUND`, `NETWORK_ERROR`, `API_ERROR`), `actionUrl`, dan `detail`.
- `resolveVoiceId(voiceNameOrId, configVoices)`:
  1. Cek kecocokan alias (case-insensitive) di `config.json → voices`.
  2. Jika input cocok pola Voice ID (`/^[A-Za-z0-9]{16,32}$/`), gunakan langsung.
  3. Fallback: panggil `GET /v1/voices` dan cocokkan nama secara exact lalu partial.
- `estimateCredits(text, modelId)`: Menghitung estimasi kredit (`0.5x` untuk model yang mengandung `flash`/`turbo`, `1x` untuk model lainnya).

### `src/parser.js`
- `parseTxtContent`: Membaca header metadata opsional (`@voice:`, `@model:`, `@output:`) sebelum pemisah `---`.
- `parseJsonContent`: Membaca objek tunggal atau array objek `{ id, voice, model, text }`.
- `sanitizeFilename`: Membersihkan karakter ilegal Windows pada nama output.

### `src/cache.js`
- `AudioCache`: Menyimpan map `sha256 -> { outputPath, voiceId, modelId, chars, createdAt }` di `cache/index.json`.
- Hash dihitung dari kombinasi `text`, `voiceId`, `modelId`, `outputFormat`, dan `voiceSettings`.
- Jika hash ditemukan dan file fisiknya masih ada, file langsung dipakai ulang (atau disalin jika nama output target berbeda).

### `src/notifier.js`
- `writeErrorLog`: Menyimpan log terstruktur ke `logs/error-<timestamp>.log`.
- `notifyWindows`: Memanggil `powershell.exe` secara *detached* (non-blocking) menggunakan WinRT `Windows.UI.Notifications.ToastNotificationManager` dengan `activationType="protocol"` agar klik notifikasi dapat membuka URL HTTPS maupun `file:///` lokal.

---

## 4. Pengembangan Lanjutan (Extension Points)

1. **Menambah Format Input (misal `.csv`):**
   Tambahkan fungsi `parseCsvContent` di `src/parser.js` dan daftarkan ekstensi `.csv` di `loadScriptJobs()`.
2. **Menambah Engine TTS Lain (misal Gemini TTS / OpenAI TTS):**
   Buat modul baru (misal `src/providers/gemini.js`) dengan antarmuka `textToSpeech({ text, voiceId, modelId, outputPath })` yang sama dengan `ElevenLabsClient`, lalu pilih provider berdasarkan field `provider` di `config.json`.
3. **Menambah Watch Mode (Auto-generate saat file masuk):**
   Gunakan `fs.watch(SCRIPTS_DIR)` di `src/cli.js` dengan debounce 500–1000 ms untuk memicu `handleGenerate` otomatis setiap ada file `.txt`/`.json` baru.

---

## 5. Alur Push ke GitHub (Checklist Keamanan)

Sebelum push pertama kali ke GitHub:
```powershell
git init
git status
```
Pastikan:
- `.env` **TIDAK** tercantum di `git status`.
- File `.mp3` di `output/`, `.log` di `logs/`, dan `cache/index.json` **TIDAK** tercantum di `git status`.
- `.env.example`, `config.json`, `src/`, `*.bat`, dan `*.md` **TERCANTUM**.

Lalu commit & push:
```powershell
git add .
git commit -m "feat: initial AudioMacine ElevenLabs auto generator"
git branch -M main
git remote add origin <URL_REPO_GITHUB_ANDA>
git push -u origin main
```
