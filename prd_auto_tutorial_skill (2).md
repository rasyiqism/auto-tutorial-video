# Product Requirements Document (PRD): Auto-Tutorial Video Agent Skill

**Nama Proyek:** `auto-tutorial-video`

**Format:** Portable Agent Skill (`SKILL.md` + Bundled Scripts + Remotion Template)

**Target Platform:** Google Antigravity, Claude Code / Claude Desktop, Cursor, Codex CLI, OpenCode, dan agen lain yang mendukung standar terbuka Agent Skills

**Tanggal:** 29 November 2026

## 1. Ringkasan Eksekutif

Membuat video tutorial produk atau dokumentasi perangkat lunak secara manual memakan waktu berjam-jam karena harus merekam layar, menulis naskah, merekam *voiceover*, memotong bagian kosong, menambahkan efek *zoom*, dan mengulang proses dari awal setiap kali antarmuka (UI) berubah.

Proyek ini bertujuan membangun sebuah **Agent Skill portabel** yang memungkinkan berbagai agen AI (*coding agent* di terminal maupun IDE) mengoperasikan browser secara otomatis melalui Playwright, merekam alur kerja, menghasilkan narasi suara (TTS), menyinkronkan *timing* visual dengan audio, serta mengedit dan merender video tutorial siap pakai menggunakan **Remotion**—cukup dari satu *prompt* pengguna di komputer lokal.

## 2. Tujuan & Target Pengguna

### 2.1 Tujuan Utama

1. **Satu *Skill*, Banyak Agen:** Dapat dijalankan tanpa modifikasi di Google Antigravity (`.agents/skills/`), Claude Code (`.claude/skills/`), maupun agen lain yang membaca standar `SKILL.md`.

2. **Otomatisasi *End-to-End* Lokal:** Seluruh proses—mulai dari membuka browser, klik/ketik, *redaction* data sensitif, generasi audio, hingga *rendering* MP4—berjalan di mesin pengguna.

3. **Mudah Direvisi (*Maintainable*):** Memisahkan fase perekaman (*capture*) dan fase *rendering* melalui satu file `timeline.json`, sehingga revisi teks narasi atau pembaruan satu *scene* tidak mengharuskan perekaman ulang seluruh alur.

### 2.2 Target Pengguna

* *Software engineer*, *indie hacker*, dan *product builder* yang ingin membuat video *walkthrough* atau *onboarding* produk dengan cepat.

* Tim dokumentasi teknis yang membutuhkan panduan video yang mudah diperbarui saat UI berubah.

## 3. Ruang Lingkup & Prinsip Desain Portabel

Agar *skill* bekerja konsisten di berbagai *harness* AI:

* **Tanpa Fitur Spesifik Vendor:** Tidak menggunakan *hook* atau *slash command* eksklusif satu platform; seluruh orkestrasi memakai instruksi Markdown standar dan perintah *shell* lintas platform (`node scripts/...`).

* **Pola *Black-Box CLI*:** Skrip di dalam `scripts/` menyediakan antarmuka CLI lengkap dengan `--help` dan output JSON terstruktur agar agen tidak perlu membaca seluruh kode sumber atau menulis ulang logika Playwright/Remotion dari nol.

* **Progressive Disclosure:** `SKILL.md` tetap ringkas sebagai panduan keputusan (*decision tree*), sementara detail teknis dan skema diletakkan di `references/`.

## 4. Arsitektur & Struktur Paket Skill

```
auto-tutorial-video/
├── SKILL.md                      # Metadata YAML + SOP 4 tahap & decision tree untuk agen
├── references/
│   ├── timeline-schema.md        # Spesifikasi skema timeline.json & aturan sync
│   └── tts-providers.md          # Panduan konfigurasi provider TTS (lokal & API)
├── scripts/
│   ├── auth.mjs                  # CLI SSO Handoff: buka Chrome asli + CDP auto-return -> state.json
│   ├── record.mjs                # CLI Playwright: rekam video + log koordinat & bounding box
│   ├── tts.mjs                   # CLI TTS: generate audio per scene & ekstrak durasi (ms)
│   ├── sync.mjs                  # Kalkulator pacing: gabungkan log rekaman + durasi audio
│   ├── render.mjs                # Wrapper CLI untuk menjalankan render Remotion
│   └── install.sh                # Helper symlink ke .agents/skills/ & .claude/skills/
└── assets/
    └── remotion-template/        # Proyek Remotion siap pakai (cursor, zoom, caption, audio)
        ├── package.json
        └── src/
            ├── Root.tsx
            ├── TutorialComposition.tsx
            ├── SyntheticCursor.tsx
            ├── ZoomViewport.tsx
            └── CaptionOverlay.tsx
```

## 5. Kebutuhan Fungsional (Functional Requirements)

| ID | Modul | Deskripsi Kebutuhan | Prioritas |
| ----- | ----- | ----- | ----- |
| **FR-1** | **External Browser SSO Handoff & Auth** | `auth.mjs` melempar proses login SSO (Google, Microsoft, GitHub, dll.) ke browser Chrome/Edge asli milik OS tanpa *flag* otomasi (`navigator.webdriver` tidak aktif), memantau *redirect* balik ke domain target via CDP (`connectOverCDP`), mengekspor *cookies* & `localStorage` ke `.auth/state.json`, lalu otomatis menutup jendela login dan mengembalikan kontrol ke CLI/agen. `record.mjs` wajib mendeteksi jika sesi kedaluwarsa (*redirect* ke halaman login) dan meminta re-autentikasi. | P0 |
| **FR-2** | **Automated Capture & Event Logger** | `record.mjs` memuat `.auth/state.json` (jika ada), menjalankan aksi dari *flow* JSON/skrip, merekam video mentah (`.webm`/`.mp4`), serta mencatat setiap aksi (`click`, `type`, `scroll`, `navigate`), koordinat `(x, y)`, *bounding box* elemen, dan `timestamp` relatif (ms). | P0 |
| **FR-3** | **In-Page PII Redaction** | Mendukung injeksi skrip *blur* berbasis *regex* atau *CSS selector* di DOM sebelum frame direkam (misalnya untuk menyamarkan email, token, atau saldo). | P1 |
| **FR-4** | **Script & TTS Generator** | `tts.mjs` menerima daftar teks narasi per *scene*, memanggil *provider* TTS yang dikonfigurasi (ElevenLabs, OpenAI TTS, atau TTS lokal), menyimpan audio per *scene*, dan mengembalikan durasi audio aktual (ms). | P0 |
| **FR-5** | **Sync & Pacing Engine** | `sync.mjs` menghitung durasi efektif tiap *scene* dengan rumus `max(durasiAksi, durasiAudio + padding)`, lalu menyusun `timeline.json` berisi *frame start/end*, titik *freeze frame*, dan kurva interpolasi kursor/zoom. | P0 |
| **FR-6** | **Remotion Auto-Editor** | Template Remotion membaca `timeline.json` untuk merender: video rekaman, *synthetic cursor* yang bergerak halus, *auto-zoom* ke area klik, *subtitle/caption* tersinkron, dan *layer* audio narasi. | P0 |
| **FR-7** | **Partial Re-run & Edit** | Mendukung regenerasi audio untuk satu *scene* yang teksnya diubah (`--scene 3`) atau perekaman ulang satu segmen UI tanpa memproses ulang segmen lain. | P1 |
| **FR-8** | **Multi-Format Export** | `render.mjs` mendukung ekspor MP4 16:9 (default), MP4 9:16 (opsional), GIF terkompresi untuk dokumentasi/README, serta file `.srt` terpisah. | P2 |

## 6. Spesifikasi Data Utama (`timeline.json`)

File `timeline.json` berfungsi sebagai *single source of truth* antara skrip perekam, generator audio, dan komposisi Remotion.

```json
{
  "project": "onboarding-dashboard",
  "fps": 30,
  "viewport": { "width": 1920, "height": 1080 },
  "scenes": [
    {
      "id": "scene-01",
      "title": "Membuka Menu Pengaturan",
      "videoClip": "./captures/scene-01.webm",
      "clipDurationMs": 1800,
      "narration": "Pertama, buka menu pengaturan di pojok kanan atas.",
      "audioFile": "./audio/scene-01.mp3",
      "audioDurationMs": 3400,
      "effectiveDurationMs": 3800,
      "freezeLastFrameMs": 2000,
      "events": [
        {
          "type": "click",
          "tMs": 950,
          "x": 1780,
          "y": 64,
          "bbox": { "x": 1740, "y": 44, "width": 80, "height": 40 },
          "zoom": { "scale": 1.6, "durationMs": 700 }
        }
      ]
    }
  ]
}
```

## 7. Alur Kerja Agen (Workflow di `SKILL.md`)

1. **Intake, SSO Handoff & Scouting:** Agen membaca tujuan tutorial dari *prompt* pengguna dan mengecek apakah `.auth/state.json` sudah tersedia dan masih valid. Jika website meminta login SSO, agen menjalankan `auth.mjs` untuk membuka browser Chrome asli milik pengguna; setelah pengguna menyelesaikan login (termasuk 2FA/Passkey) dan halaman kembali ke domain target, kontrol otomatis kembali ke agen untuk menelusuri alur UI secara *read-only*.

2. **Draft Storyboard (Checkpoint):** Agen menampilkan ringkasan *scene* dan draf narasi kepada pengguna untuk konfirmasi singkat sebelum mulai merekam aksi yang mengubah data.

3. **Capture & Audio:** Agen menjalankan `record.mjs` (memakai sesi tersimpan) untuk menghasilkan klip dan log mentah, lalu menjalankan `tts.mjs` untuk menghasilkan audio narasi dan durasi.

4. **Sync & Render:** Agen menjalankan `sync.mjs` untuk membentuk `timeline.json`, kemudian menjalankan `render.mjs` untuk menghasilkan video MP4 final melalui Remotion.

## 8. Kebutuhan Non-Fungsional & Keamanan

* **Keamanan Kredensial & Sesi:** Direktori `.auth/` (`state.json`, profil Chrome khusus login) dan API key TTS (`.env`) wajib masuk ke `.gitignore`, tidak pernah dibaca mentah oleh LLM, dan tidak boleh disalin ke direktori output video. Disarankan memakai akun demo khusus tutorial agar data pribadi SSO tidak ikut terekam.

* **Determinisme:** Perekaman menggunakan ukuran *viewport* tetap (`1920x1080`) dan *explicit wait* (`networkidle` / *selector visible*) agar koordinat klik tidak meleset.

* **Kepatuhan Lisensi:** Kode *skill* dan skrip milik sendiri dapat dirilis dengan lisensi MIT/Apache-2.0, namun dokumentasi proyek wajib mencantumkan catatan lisensi **Remotion** (gratis untuk individu dan perusahaan maksimal 3 karyawan; perusahaan yang lebih besar memerlukan lisensi komersial Remotion).

* **Performa:** Mendukung *preview* cepat di Remotion Studio (`npm run dev`) sebelum render final resolusi penuh.

## 9. Rencana Implementasi Bertahap (Milestones)

| Fase | Fokus Deliverable | Kriteria Selesai |
| ----- | ----- | ----- |
| **Fase 1: MVP Pipeline** | `SKILL.md` dasar, `auth.mjs` (SSO handoff), `record.mjs`, `render.mjs`, dan template Remotion minimal | Website ber-SSO berhasil diautentikasi via browser asli, direkam 3–5 langkah oleh Playwright, dan dirender menjadi MP4 dengan kursor sintetis + *zoom*. |
| **Fase 2: Narasi & Sync** | `tts.mjs`, `sync.mjs`, serta komponen `CaptionOverlay.tsx` | Audio narasi bahasa Indonesia/Inggris terpasang per *scene* dengan *freeze frame* otomatis sehingga suara tidak pernah terpotong. |
| **Fase 3: Produksi & Portabilitas** | *In-page redaction*, *partial re-run*, ekspor GIF/SRT, dan `install.sh` | Skill teruji berjalan identik di Google Antigravity dan Claude Code dari satu folder sumber. |

## 10. Kriteria Keberhasilan (Acceptance Criteria)

* Dari satu *prompt* pengguna (URL + deskripsi alur), agen mampu menghasilkan video tutorial MP4 bernarasi tanpa intervensi editing manual (kecuali proses login SSO interaktif satu kali jika sesi belum tersimpan).

* Perubahan satu baris teks narasi di `timeline.json` dapat di-*re-render* menjadi MP4 baru dalam waktu kurang dari 2 menit tanpa membuka browser ulang.

* Folder *skill* yang sama dapat dideteksi dan dijalankan oleh minimal dua *harness* berbeda (misalnya Google Antigravity dan Claude Code) tanpa mengubah isi `SKILL.md`.