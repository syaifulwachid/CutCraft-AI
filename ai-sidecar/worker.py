#!/usr/bin/env python3
"""
CutCraft AI — On-Demand Local Vision Sidecar
Supports:
  1. rotoscope : RobustVideoMatting (MobileNetV3 ONNX) -> Text Behind Subject compositing
  2. gaze      : Local Eye Contact Correction (OpenCV eye-region iris lift)

Runs on-demand (0 RAM when idle) and remuxes original audio via bundled FFmpeg.
"""
import json
import os
import subprocess
import sys
import tempfile


def hex_to_bgr(hex_color: str):
    h = hex_color.lstrip("#")
    if len(h) != 6:
        return (248, 189, 56)  # sky-400 BGR
    r = int(h[0:2], 16)
    g = int(h[2:4], 16)
    b = int(h[4:6], 16)
    return (b, g, r)


def remux_with_audio(ffmpeg_path: str, video_no_audio: str, original_src: str, final_out: str):
    cmd = [
        ffmpeg_path,
        "-y",
        "-i",
        video_no_audio,
        "-i",
        original_src,
        "-map",
        "0:v:0",
        "-map",
        "1:a?",
        "-c:v",
        "libx264",
        "-preset",
        "veryfast",
        "-crf",
        "20",
        "-pix_fmt",
        "yuv420p",
        "-c:a",
        "aac",
        "-b:a",
        "192k",
        "-shortest",
        "-movflags",
        "+faststart",
        final_out,
    ]
    res = subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
    if res.returncode != 0:
        raise RuntimeError(f"FFmpeg remux failed: {res.stderr.decode(errors='ignore')[-400:]}")


def run_rotoscope_rvm(cfg: dict):
    try:
        import cv2
        import numpy as np
        import onnxruntime as ort
    except ImportError as exc:
        raise RuntimeError(
            "Dependensi Python belum terpasang (onnxruntime, opencv-python-headless, numpy). "
            "Buka tombol 'AI Models' di TopBar lalu klik 'Install Python Vision Deps'."
        ) from exc

    model_path = cfg["rvmModelPath"]
    if not os.path.exists(model_path):
        raise RuntimeError(
            f"Model RobustVideoMatting ONNX belum diunduh ({model_path}). "
            "Buka tombol 'AI Models' di TopBar lalu klik 'Download (14.4 MB)'."
        )

    input_path = cfg["inputPath"]
    output_path = cfg["outputPath"]
    ffmpeg_path = cfg["ffmpegPath"]
    overlay_text = (cfg.get("overlayText") or "NEXT LEVEL").strip().upper()
    bgr_accent = hex_to_bgr(cfg.get("primaryColor") or "#38bdf8")

    # Prefer DirectML (Intel UHD 620 / AMD / NVIDIA) if available, else CPU
    avail = ort.get_available_providers()
    providers = [p for p in ["DmlExecutionProvider", "CPUExecutionProvider"] if p in avail]
    if not providers:
        providers = ["CPUExecutionProvider"]

    sess = ort.InferenceSession(model_path, providers=providers)
    active_provider = sess.get_providers()[0]

    cap = cv2.VideoCapture(input_path)
    if not cap.isOpened():
        raise RuntimeError(f"Tidak dapat membuka video: {input_path}")

    fps = cap.get(cv2.CAP_PROP_FPS) or 30.0
    width = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH))
    height = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT))

    # Downsample ratio for fast MobileNetV3 inference
    max_side = max(width, height)
    ds_ratio = np.array([min(1.0, 512.0 / max_side)], dtype=np.float32)

    rec = [np.zeros([1, 1, 1, 1], dtype=np.float32) for _ in range(4)]

    with tempfile.NamedTemporaryFile(suffix=".mp4", delete=False) as tmp:
        tmp_video = tmp.name

    try:
        fourcc = cv2.VideoWriter_fourcc(*"mp4v")
        writer = cv2.VideoWriter(tmp_video, fourcc, fps, (width, height))

        # Precompute centered giant behind-subject text metrics
        font = cv2.FONT_HERSHEY_DUPLEX
        font_scale = max(1.5, width / 420.0)
        thickness = max(3, int(font_scale * 3.2))
        (tw, th), _ = cv2.getTextSize(overlay_text, font, font_scale, thickness)
        while tw > width * 0.88 and font_scale > 0.8:
            font_scale *= 0.88
            thickness = max(2, int(font_scale * 3.0))
            (tw, th), _ = cv2.getTextSize(overlay_text, font, font_scale, thickness)
        tx = (width - tw) // 2
        ty = int(height * 0.42)

        while True:
            ret, frame = cap.read()
            if not ret:
                break

            rgb = cv2.cvtColor(frame, cv2.COLOR_BGR2RGB).astype(np.float32) / 255.0
            src_tensor = np.transpose(rgb, (2, 0, 1))[None, ...]

            _, pha, *rec = sess.run(
                [],
                {
                    "src": src_tensor,
                    "r1i": rec[0],
                    "r2i": rec[1],
                    "r3i": rec[2],
                    "r4i": rec[3],
                    "downsample_ratio": ds_ratio,
                },
            )

            alpha = np.clip(pha[0, 0], 0.0, 1.0)[..., None]  # HxWx1

            # Layer 1: Original background + Giant Behind-Subject Text
            bg_layer = frame.copy()
            # Subtle shadow + vibrant accent outline + crisp white core
            cv2.putText(bg_layer, overlay_text, (tx + 5, ty + 6), font, font_scale, (0, 0, 0), thickness + 5, cv2.LINE_AA)
            cv2.putText(bg_layer, overlay_text, (tx, ty), font, font_scale, bgr_accent, thickness + 2, cv2.LINE_AA)
            cv2.putText(bg_layer, overlay_text, (tx, ty), font, font_scale, (255, 255, 255), thickness, cv2.LINE_AA)

            # Layer 2: Composite original foreground subject cleanly ON TOP of the text!
            comp = (frame.astype(np.float32) * alpha + bg_layer.astype(np.float32) * (1.0 - alpha)).astype(np.uint8)
            writer.write(comp)

        writer.release()
        cap.release()
        remux_with_audio(ffmpeg_path, tmp_video, input_path, output_path)
    finally:
        if os.path.exists(tmp_video):
            os.remove(tmp_video)

    return {
        "outputPath": output_path,
        "engineUsed": f"RobustVideoMatting ONNX ({active_provider})",
        "message": f"Rotoscoping selesai! Teks '{overlay_text}' berhasil ditempatkan di belakang subjek.",
    }


def run_gaze_correction(cfg: dict):
    try:
        import cv2
        import numpy as np
    except ImportError as exc:
        raise RuntimeError(
            "Dependensi Python belum terpasang (opencv-python-headless, numpy). "
            "Buka tombol 'AI Models' di TopBar lalu klik 'Install Python Vision Deps'."
        ) from exc

    input_path = cfg["inputPath"]
    output_path = cfg["outputPath"]
    ffmpeg_path = cfg["ffmpegPath"]

    face_cascade = cv2.CascadeClassifier(cv2.data.haarcascades + "haarcascade_frontalface_default.xml")
    eye_cascade = cv2.CascadeClassifier(cv2.data.haarcascades + "haarcascade_eye.xml")

    cap = cv2.VideoCapture(input_path)
    if not cap.isOpened():
        raise RuntimeError(f"Tidak dapat membuka video: {input_path}")

    fps = cap.get(cv2.CAP_PROP_FPS) or 30.0
    width = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH))
    height = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT))

    with tempfile.NamedTemporaryFile(suffix=".mp4", delete=False) as tmp:
        tmp_video = tmp.name

    corrected_frames = 0
    try:
        fourcc = cv2.VideoWriter_fourcc(*"mp4v")
        writer = cv2.VideoWriter(tmp_video, fourcc, fps, (width, height))

        while True:
            ret, frame = cap.read()
            if not ret:
                break

            gray = cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY)
            faces = face_cascade.detectMultiScale(gray, 1.2, 5, minSize=(80, 80))

            for (fx, fy, fw, fh) in faces[:1]:
                upper_gray = gray[fy : fy + int(fh * 0.58), fx : fx + fw]
                eyes = eye_cascade.detectMultiScale(upper_gray, 1.15, 5, minSize=(20, 15))
                if len(eyes) > 0:
                    corrected_frames += 1
                for (ex, ey, ew, eh) in eyes[:2]:
                    x1 = fx + ex
                    y1 = fy + ey
                    roi = frame[y1 : y1 + eh, x1 : x1 + ew]
                    if roi.size == 0 or eh < 10 or ew < 10:
                        continue
                    # Gentle upward iris lift (simulates looking closer to camera lens when reading below)
                    shift_y = max(1, int(eh * 0.08))
                    M = np.float32([[1, 0, 0], [0, 1, -shift_y]])
                    warped = cv2.warpAffine(roi, M, (ew, eh), borderMode=cv2.BORDER_REPLICATE)

                    # Soft elliptical feather mask so eyelids stay natural
                    mask = np.zeros((eh, ew), dtype=np.float32)
                    cv2.ellipse(
                        mask,
                        (ew // 2, eh // 2),
                        (max(2, int(ew * 0.34)), max(2, int(eh * 0.28))),
                        0,
                        0,
                        360,
                        1.0,
                        -1,
                    )
                    mask = cv2.GaussianBlur(mask, (0, 0), sigmaX=max(1.5, ew * 0.08))[..., None]
                    blended = (warped.astype(np.float32) * mask + roi.astype(np.float32) * (1.0 - mask)).astype(np.uint8)
                    frame[y1 : y1 + eh, x1 : x1 + ew] = blended

            writer.write(frame)

        writer.release()
        cap.release()
        remux_with_audio(ffmpeg_path, tmp_video, input_path, output_path)
    finally:
        if os.path.exists(tmp_video):
            os.remove(tmp_video)

    return {
        "outputPath": output_path,
        "engineUsed": "Local OpenCV Gaze-Lift Engine",
        "message": f"Eye Contact Correction selesai ({corrected_frames} frame mata dikoreksi).",
    }


def _fmt_srt_time(sec: float) -> str:
    safe = max(0.0, float(sec))
    h = int(safe // 3600)
    m = int((safe % 3600) // 60)
    s = int(safe % 60)
    ms = int(round((safe - int(safe)) * 1000))
    if ms >= 1000:
        s += 1
        ms = 0
    return f"{h:02d}:{m:02d}:{s:02d},{ms:03d}"


def run_transcribe(cfg: dict):
    input_path = cfg["inputPath"]
    ffmpeg_path = cfg["ffmpegPath"]
    model_size = (cfg.get("modelSize") or "base").strip()
    language = (cfg.get("language") or "").strip() or None

    if not os.path.exists(input_path):
        raise RuntimeError(f"File media tidak ditemukan: {input_path}")

    with tempfile.NamedTemporaryFile(suffix=".wav", delete=False) as tmp:
        tmp_wav = tmp.name

    try:
        extract_cmd = [
            ffmpeg_path,
            "-y",
            "-v",
            "error",
            "-i",
            input_path,
            "-vn",
            "-ac",
            "1",
            "-ar",
            "16000",
            "-f",
            "wav",
            tmp_wav,
        ]
        res = subprocess.run(extract_cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
        if res.returncode != 0:
            raise RuntimeError(
                f"Gagal mengekstrak audio 16kHz untuk transkripsi: {res.stderr.decode(errors='ignore')[-300:]}"
            )

        segments_out = []
        detected_lang = language or "auto"
        engine_used = ""

        try:
            from faster_whisper import WhisperModel  # type: ignore

            model = WhisperModel(model_size, device="cpu", compute_type="int8")
            segs, info = model.transcribe(tmp_wav, language=language, vad_filter=True)
            detected_lang = getattr(info, "language", detected_lang) or detected_lang
            for s in segs:
                txt = (s.text or "").strip()
                if txt:
                    segments_out.append({
                        "start": round(float(s.start), 2),
                        "end": round(float(s.end), 2),
                        "text": txt,
                    })
            engine_used = f"faster-whisper ({model_size}, int8 CPU)"
        except ImportError:
            try:
                import whisper  # type: ignore

                model = whisper.load_model(model_size)
                result = model.transcribe(tmp_wav, language=language)
                detected_lang = result.get("language", detected_lang) or detected_lang
                for s in result.get("segments", []):
                    txt = (s.get("text") or "").strip()
                    if txt:
                        segments_out.append({
                            "start": round(float(s.get("start", 0.0)), 2),
                            "end": round(float(s.get("end", 0.0)), 2),
                            "text": txt,
                        })
                engine_used = f"openai-whisper ({model_size})"
            except ImportError as exc:
                raise RuntimeError(
                    "Paket transkripsi lokal belum terpasang. Jalankan di terminal: "
                    "`pip install faster-whisper` (ringan & 100% offline)."
                ) from exc

        srt_lines = []
        for idx, seg in enumerate(segments_out, start=1):
            srt_lines.append(
                f"{idx}\n{_fmt_srt_time(seg['start'])} --> {_fmt_srt_time(seg['end'])}\n{seg['text']}\n"
            )
        srt_text = "\n".join(srt_lines)

        return {
            "engineUsed": engine_used,
            "language": detected_lang,
            "segments": segments_out,
            "srt": srt_text,
            "message": f"Transkripsi lokal selesai: {len(segments_out)} baris subtitle ({detected_lang}).",
        }
    finally:
        if os.path.exists(tmp_wav):
            os.remove(tmp_wav)


def main():
    if len(sys.argv) < 2:
        print(json.dumps({"error": "Missing JSON payload"}))
        sys.exit(1)

    cfg = json.loads(sys.argv[1])
    task = cfg.get("task")
    if task == "rotoscope":
        res = run_rotoscope_rvm(cfg)
    elif task == "gaze":
        res = run_gaze_correction(cfg)
    elif task == "transcribe":
        res = run_transcribe(cfg)
    else:
        raise RuntimeError(f"Unknown sidecar task: {task}")

    print(json.dumps(res))


if __name__ == "__main__":
    try:
        main()
    except Exception as e:
        print(str(e), file=sys.stderr)
        sys.exit(1)
