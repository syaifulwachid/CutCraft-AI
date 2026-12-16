# CutCraft AI — Offline AI-Native Video Editor & Screen Tutorial Maker

**CutCraft AI** adalah aplikasi desktop Windows yang ringan, borderless, dan 100% *local-first* untuk merekam layar tutorial software serta mengedit video berbasis kolaborasi **Human + AI** secara **non-destruktif** dan **hemat token**.

Dibangun menggunakan **Rust + Tauri v2 + React 19 + TypeScript + Zustand + Bundled FFmpeg/FFprobe (Intel Quick Sync & CPU Fallback) + On-Demand Python ONNX Sidecar**.

---

## Fitur Utama (v0.2.0)

### 1. Native Screen Recorder & Cursor Intelligence
- **Standalone Always-On-Top Floating Recorder HUD (`Ctrl+R`)** dengan pemilihan monitor langsung, **3-second countdown timer**, mikrofon, dan perekaman FFmpeg `gdigrab` (`-draw_mouse 0`) tanpa *double cursor* dan tanpa banner *window sharing*.
- **Native Windows 60Hz Global Cursor Telemetry** (Win32 `GetCursorPos` + `GetAsyncKeyState`) + **Smart Auto-Zoom** otomatis dari cluster klik mouse.
- **15 Model Kursor Animasi** (termasuk *Windows 11 Concept Light & Dark*, *Classic*, *Windows*, *Glass*, *Prism*, *Coral*, *Pixel*, *Star*, *Ink*, *Accent*, *Ring*, *Dot*, *Crosshair*, *Spotlight*) dengan pengaturan lengkap (ukuran, smoothing, motion blur, opasitas, click ripple, click bounce, hide-when-idle, shadow, warna, dan kekuatan *Smart Zoom Follow*) — dirender live di preview dan di-bake saat export.

### 2. Composition Studio & Interactive Canvas
- **8 Preset Aspect Ratio** (`Auto`, `16:9`, `9:16`, `1:1`, `4:3`, `4:5`, `16:10`, `10:16`) & **5 Gaya Device Mockup Frame** (`None`, `Window`, `Laptop`, `Phone`, `Monitor`) dengan pilihan **Frame Theme** `Light`/`Dark`.
- **Background Studio:** `Image` (18 wallpaper HD bawaan + unggah gambar custom), `Gradient`, `Color`, serta **4 mode animasi** (`None`, `Drift`, `Aurora`, `Waves`).
- **Light & Dark UI Theme** dengan isolasi penuh area preview video dan kontras tombol tajam.
- **100% Direct Interactive Canvas Control:** Drag & resize langsung untuk **Highlight Box, Pointer Arrow, Keyboard Keycaps (`Ctrl + S`), Kinetic Title, Lower Third, Callout Pill, Stat Counter, Step Checklist, dan Behind-Subject Text** — diekspor secara **WYSIWYG** ke PNG transparan beresolusi penuh.

### 3. Non-Destructive Multi-Track Timeline & Templates
- **Timeline Compact Multi-Track** (`CUT`, `SPEED`, `ZOOM`, `ANNOT`, `V2`, `V1`, `A1`, `A2`) dengan **Non-Destructive Cut & Speed Regions (`0.1×–16×`)**, pointer-based drag & drop media dari Media Bin, perpindahan lane vertikal, magnetic snapping, close gaps, `Ctrl+Scroll` zoom timeline, Undo/Redo, dan **Keyboard Shortcuts (`?`)**.
- **Template Proyek Siap Pakai** (*Full Feature Showcase*, *Tutorial Layar Cepat*, *Shorts 9:16*, *Proyek Kosong*) dengan media demo lokal via FFmpeg.

### 4. Local-First AI Suite & Publishing Studio
- **Auto Rough Cut (0 Token)** → membuat Cut Regions non-destruktif dari deteksi jeda diam FFmpeg.
- **Smart B-Roll Manager & `yt-dlp` Clipper** — indeks folder lokal, Pexels/Pixabay, dan unduhan YouTube otomatis dalam 3 mode (**Video + Audio MP4**, **Video Saja MP4**, **MP3 Saja**).
- **Reverse Style Cloner (0 Token)**, **Interactive Storyboard**, **Voiceover + Studio Sound Enhance**, **Local SFX & Mood BGM Generator**, serta **On-Demand Python ONNX Sidecar** (*RobustVideoMatting Rotoscoping* & *Eye Contact Correction*).
- **YouTube & LinkedIn Publish Studio:** Riset keyword autocomplete YouTube gratis (0 API key), generator judul/deskripsi/auto-chapters/tags dengan validator batas platform, ekstraksi thumbnail 1280×720, ekspor `.srt`, dan Publishing Kit.
- **Dual-Mode AI Chat:** Mendukung **Ollama (100% Offline)** dan **BYOK Cloud API** (Anthropic Claude, Google Gemini, OpenAI).
- **Custom Media Storage Folder:** Bebas diarahkan ke Drive D (mis. `D:\CutCraftAI`) melalui Settings.

### 5. Pro Export Studio + Render Quality Control (QC)
- **Format:** **MP4 (H.264 / Intel QSV & libx264)**, **Animated GIF (2-pass Palettegen)**, **WebM (VP9 + Opus)**, `4K / 1080p / 720p / 9:16`, Custom Range, WYSIWYG overlay compositing, cursor baking, dan **Post-Render FFprobe Quality Control (QC)** otomatis.

---

## Cara Setup & Build dari Source (Windows)

### Prasyarat
- **Rust & Cargo** (`rustc >= 1.80`)
- **Node.js** (`>= 20`)
- **Python 3** (opsional, untuk ONNX Vision Sidecar)

### Langkah Instalasi
```powershell
git clone git@github.com:syaifulwachid/CutCraft-AI.git
cd CutCraft-AI

# 1. Pasang dependensi frontend
npm.cmd install

# 2. Unduh & bundel FFmpeg + FFprobe otomatis ke src-tauri/bin/
powershell -ExecutionPolicy Bypass -File .\scripts\setup-ffmpeg.ps1

# 3. Jalankan unit tests
node --test tests/regions.test.mjs
cd src-tauri && cargo test && cd ..

# 4. Jalankan mode development
npm.cmd run tauri dev

# 5. Build standalone release executable (.exe)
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
