# CutCraft AI — Offline AI-Native Video Editor & Screen Tutorial Maker

**CutCraft AI** adalah aplikasi desktop Windows yang ringan, borderless, dan 100% offline-first untuk merekam layar tutorial software serta mengedit video berbasis kolaborasi **Human + AI** secara **non-destruktif** dan **hemat token**.

Dibangun menggunakan **Rust + Tauri v2 + React/TypeScript + Bundled FFmpeg (Intel Quick Sync) + On-Demand Python ONNX Sidecar**.

---

## Fitur Utama

### 1. Screen Tutorial & Interactive Canvas (Terinspirasi OpenScreen, Sous Chef & Klipt)
- **Built-in Screen + Webcam PiP Recorder** dengan **Native Windows 60Hz Global Cursor Telemetry** (Win32 `GetCursorPos` + `GetAsyncKeyState`).
- **Animated Smooth Cursor & Click Ripples:** 4 gaya kursor (*macOS, Cyan Pointer, Focus Ring, Spotlight*), smoothing gerakan, efek ripple & bounce di setiap klik mouse.
- **Smart Auto-Zoom In / Follow Cursor / Zoom Out:** Otomatis mengelompokkan klik mouse menjadi blok zoom halus di track khusus `ZOOM`, lengkap dengan draggable **Target Crosshair**.
- **Screen Frame Studio:** 7 preset Wallpaper/Gradient Frame, Padding, Rounded Corners, dan Soft Drop Shadow.
- **100% Direct Interactive Canvas Control:** Klik, drag pindah posisi, dan resize lewat 4 titik handle sudut langsung di Preview untuk semua objek (**Highlight Box, Pointer Arrow, Keyboard Shortcut Keycaps `Ctrl + S`, Kinetic Title, Lower Third, Callout Pill, Stat Counter, Step Checklist**).
- **Full-Width Resizable Timeline:** Synchronized vertical & horizontal scroll, sticky time ruler & track headers, **Magnetic Clip Snapping**, **Close Gaps**, Undo/Redo (`Ctrl+Z`/`Ctrl+Y`), Split (`Ctrl+B`), Duplicate (`Ctrl+D`).
- **Voiceover di Playhead & 1-Click Studio Sound Enhance:** Rekam narasi langsung di playhead + pembersih noise mic & broadcast loudness (`highpass + afftdn + acompressor + loudnorm`) secara lokal.

### 2. 10-Repo AI Editing Suite (Hemat 70–95% Token / 0 Token Mode Lokal)
1. **Auto Rough Cut (0 Token)** — Deteksi & potong jeda diam otomatis via FFmpeg lokal.
2. **Smart B-Roll Manager** — Indeks folder B-Roll lokal offline + pencarian gratis Pexels/Pixabay + `yt-dlp` clipper.
3. **HTML Motion Graphics Engine** — 9 template animasi live berbasis Brand Style Guide.
4. **Interactive Storyboard Review** — Review ide visual (*Accept / Revise / Reject*) sebelum dieksekusi ke timeline.
5. **Reverse Any Video (Style Cloner • 0 Token)** — Ekstrak palet warna & pacing dari video referensi lokal.
6. **Screen Recorder + Auto-Zoom** — Rekaman layar 60Hz + auto-zoom klik mouse.
7. **Eye Contact Correction** — Python/OpenCV local gaze-lift worker.
8. **One-Click Rotoscoping (`RobustVideoMatting ONNX`)** — Teks di belakang subjek secara lokal (CPU/DirectML) via **AI Models Manager**.
9. **Local SFX Studio (0 Token)** — Sintesis efek suara instan & auto-sync ke semua Motion Graphics.
10. **Mood-Aware Local BGM + Iterative Feedback Memory (0 Token)** — Musik latar bebas copyright sesuai mood.
- **Built-in Dual-Mode AI Chat:** Mendukung **Ollama (100% Offline, 0 biaya)** maupun **BYOK Cloud API** (Anthropic Claude, Google Gemini, OpenAI).

### 3. Pro Export Studio
- **Format:** **MP4 (H.264 / Intel Quick Sync `h264_qsv`)**, **Animated GIF (2-pass Palettegen)**, dan **WebM (VP9 + Opus)**.
- **Resolusi & FPS:** `4K`, `1080p`, `720p`, `9:16 Shorts` • `24 / 30 / 60 fps` • Quality presets (`Ultra / High / Balanced / Web`) • **Custom Export Range** • Baking Zoom In/Out & Highlight Box.

---

## Cara Setup & Build dari Source (Windows)

### Prasyarat
- **Rust & Cargo** (`rustc >= 1.80`)
- **Node.js** (`>= 20`)
- **Python 3** (opsional, untuk ONNX Vision Sidecar: Rotoscoping & Eye Correction)

### Langkah Instalasi
```powershell
git clone git@github.com:syaifulwachid/CutCraft-AI.git
cd CutCraft-AI

# 1. Pasang dependensi frontend
npm.cmd install

# 2. Unduh & bundel FFmpeg + FFprobe otomatis ke src-tauri/bin/
powershell -ExecutionPolicy Bypass -File .\scripts\setup-ffmpeg.ps1

# 3. Jalankan mode development
npm.cmd run tauri dev

# 4. Build standalone release executable (.exe)
npm.cmd run tauri build -- --no-bundle
```

---

## Developer & SWD Soft Developer Ecosystem

Dikembangkan oleh **Syaiful Wachid** — *Lead Founder, SWD Soft Developer*.

- **Ecosystem Website:** https://syaifulwachid.github.io/Production-Landing-Page-FTTH-Design-Planner-v3.6.9/#ekosistem
- **GitHub:** https://github.com/syaifulwachid
- **LinkedIn:** https://www.linkedin.com/in/syaiful-wachid-5373n/
- **YouTube Playlist:** https://www.youtube.com/playlist?list=PLLr975-jxOLU
- **Email:** syaiful.wachid@gmail.com
- **WhatsApp / Telegram:** [082230696953](https://wa.me/6282230696953) / [Telegram](https://t.me/+6282230696953)

### Flagship PRO Ecosystem Products
1. **FTTH Design Planner v3.6.9** — Solusi perencanaan & desain jaringan FTTH profesional terintegrasi.
2. **KMZ To HPDB & BOQ Converter v4.5 PRO** — Konversi otomatis file KMZ menjadi HPDB & BOQ secara akurat dan cepat.
3. **RadialMenu Setup v1.39.0** — Menu produktivitas radial cepat untuk mempercepat alur kerja Windows & CAD.

---

*Copyright © 2026 Syaiful Wachid — SWD Soft Developer*
