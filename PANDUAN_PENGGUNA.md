# Panduan Pemakaian Harian — AudioMacine

Dokumen ini adalah panduan praktis sehari-hari untuk memakai **AudioMacine** tanpa perlu paham kode program.

---

## 1. Persiapan Awal (Cukup Sekali)

1. Pastikan **Node.js (v20+)** sudah terinstall di PC Anda.
2. Salin file `.env.example` → ganti namanya menjadi `.env`.
3. Buka `.env` dengan Notepad, lalu ganti `sk_ISI_API_KEY_ANDA_DI_SINI` dengan API Key ElevenLabs Anda, lalu simpan.
4. Buka `config.json` jika ingin menambah/mengubah daftar nama suara favorit Anda:
   ```json
   "voices": {
     "rafandra": "v70fYBHUOrHA3AKIBjPq",
     "suara_lain": "TEMPEL_VOICE_ID_DI_SINI"
   }
   ```
   > **Tip:** Jika Anda lupa Voice ID-nya, cukup klik dua kali **`cek-suara.bat`** — semua nama suara dan ID-nya di akun Anda akan langsung tampil.

---

## 2. Cara Menyiapkan Naskah (Folder `scripts/`)

Taruh semua naskah Anda di dalam folder **`scripts/`**. Ada 2 format yang didukung:

### Cara A: File `.txt` (1 file = 1 audio `.mp3`)
Cocok untuk 1 episode/video per file. Nama file `.txt` otomatis menjadi nama file `.mp3` di folder `output/`.

**Contoh isi `scripts/ep01_kota_digital.txt`:**
```txt
@voice: rafandra
@model: eleven_flash_v2_5
---
Di Kota Digital, setiap minggu selalu keluar tren update versi terbaru biar warga nggak dianggap ketinggalan zaman.
```

> **Catatan:**
> - Baris `@voice:` dan `@model:` bersifat **opsional**. Jika tidak ditulis, sistem otomatis memakai `defaultVoice` dan `defaultModel` di `config.json`.
> - Anda juga bisa menambahkan `@output: nama_file_custom` jika ingin nama file `.mp3` berbeda dari nama file `.txt`.

### Cara B: File `.json` (1 file = Banyak audio sekaligus)
Cocok untuk produksi massal banyak segmen dalam satu file.

**Contoh isi `scripts/batch_minggu_ini.json`:**
```json
[
  {
    "id": "ep02_intro",
    "voice": "rafandra",
    "model": "eleven_flash_v2_5",
    "text": "Suatu pagi, Niko berdiri di depan toko sambil menghela nafas panjang."
  },
  {
    "id": "ep02_outro",
    "voice": "rafandra",
    "model": "eleven_multilingual_v2",
    "text": "Kamu tipe orang yang selalu ikut tren terbaru, atau lebih nyaman jadi versi dirimu sendiri?"
  }
]
```

---

## 3. Cara Menjalankan Generate Audio

### Pakai Klik-Ganda (Paling Mudah)
- **`generate.bat`** → Generate semua naskah di folder `scripts/`. Hasil otomatis masuk ke folder **`output/`**.
- **`cek-kuota.bat`** → Cek sisa karakter/kredit bulanan dan tanggal reset akun Anda.
- **`cek-suara.bat`** → Lihat semua suara dan `Voice ID` yang ada di akun ElevenLabs Anda.

### Pakai Terminal (Jika Ingin Opsi Khusus)
Buka PowerShell/CMD di dalam folder `audiomacine`, lalu jalankan:

- **Simulasi dulu (0 kredit terpakai, hanya hitung karakter):**
  ```powershell
  node src/cli.js generate --dry-run
  ```
- **Generate semua script dengan suara tertentu (override sementara):**
  ```powershell
  node src/cli.js generate --voice rafandra
  ```
- **Generate dengan model ekspresi penuh (`eleven_multilingual_v2`):**
  ```powershell
  node src/cli.js generate --model eleven_multilingual_v2
  ```

---

## 4. Cara Regenerate (Generate Ulang)

Sistem punya fitur **Smart Cache** supaya Anda tidak boros kredit. Jika teksnya tidak berubah, script akan otomatis di-skip. Jika Anda memang ingin **regenerate**:

1. **Regenerate 1 file tertentu saja (paling hemat):**
   ```powershell
   node src/cli.js generate --input scripts/contoh_episode.txt --no-cache
   ```
2. **Regenerate semua file di folder `scripts/`:**
   ```powershell
   node src/cli.js generate --no-cache
   ```
3. **Jika Anda mengedit teks, mengganti `@voice:`, atau mengganti `@model:`:**
   Cukup klik dua kali **`generate.bat`** seperti biasa. Sistem otomatis tahu ada perubahan dan hanya men-generate ulang file yang berubah itu saja.

---

## 5. Memilih Model: Hemat vs Ekspresi Penuh

Atur di `config.json` pada bagian `"defaultModel"` atau per file di `@model:`:
- **`eleven_flash_v2_5`** *(Default)*: Memakan **0,5 kredit per karakter** (2x lebih hemat & lebih cepat). Cocok untuk produksi rutin dalam jumlah banyak.
- **`eleven_multilingual_v2`**: Memakan **1 kredit per karakter**. Ekspresi *storytelling*, emosi dialog, dan hela napas paling maksimal.

---

## 6. Arti Notifikasi Windows & Cara Mengatasinya

Jika terjadi kendala, Windows akan memunculkan notifikasi pop-up. **Klik notifikasi tersebut** untuk langsung diarahkan ke lokasi tindakan:

| Kode Error | Penyebab | Tindakan |
| :--- | :--- | :--- |
| `MISSING_API_KEY` | File `.env` belum dibuat atau API key belum diisi. | Salin `.env.example` jadi `.env` dan isi API key Anda. |
| `AUTH_ERROR` | API key salah, kadaluarsa, atau dicabut. | Klik notifikasi untuk buka halaman **API Keys** ElevenLabs, buat key baru, lalu tempel di `.env`. |
| `QUOTA_EXCEEDED` | Sisa kredit akun tidak cukup untuk batch saat ini. | Klik notifikasi untuk buka halaman **Subscription** ElevenLabs (upgrade paket atau tunggu tanggal reset), atau kurangi jumlah file di `scripts/`. |
| `VOICE_NOT_FOUND` | Nama suara tidak ditemukan di `config.json` maupun akun ElevenLabs. | Jalankan `cek-suara.bat` untuk cek ejaan nama / `Voice ID` yang benar. |
| `RATE_LIMITED` | Terlalu banyak request dalam waktu singkat. | Naikkan angka `delayBetweenRequestsMs` di `config.json` (misal ke `1500`). |
| `NETWORK_ERROR` | Koneksi internet terputus. | Cek koneksi internet Anda lalu jalankan ulang `generate.bat` (file yang sudah jadi tidak akan mengulang dari awal berkat cache). |

Semua detail error juga tersimpan otomatis di folder **`logs/`**.
