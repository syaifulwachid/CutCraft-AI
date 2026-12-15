use crate::media::resolve_binary;
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;
use tauri::AppHandle;

#[cfg(target_os = "windows")]
fn hide_window(cmd: &mut Command) {
    use std::os::windows::process::CommandExt;
    const CREATE_NO_WINDOW: u32 = 0x08000000;
    cmd.creation_flags(CREATE_NO_WINDOW);
}

#[cfg(not(target_os = "windows"))]
fn hide_window(_cmd: &mut Command) {}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ReferenceStyleAnalysis {
    pub source_name: String,
    pub duration: f64,
    pub width: u32,
    pub height: u32,
    pub fps: f64,
    pub scene_cuts: usize,
    pub avg_shot_seconds: f64,
    pub pacing_label: String,
    pub primary_color: String,
    pub accent_color: String,
    pub bg_color: String,
    pub palette: Vec<String>,
    pub summary: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LocalBrollItem {
    pub path: String,
    pub name: String,
    pub kind: String, // "video" | "image"
    pub size_mb: f64,
    pub folder: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StockBrollResult {
    pub id: String,
    pub title: String,
    pub source: String, // "pexels" | "pixabay"
    pub thumbnail_url: String,
    pub download_url: String,
    pub duration: f64,
    pub width: u32,
    pub height: u32,
}

/// Reverse Any Video (100% Local, 0-Token) — extracts real color palette, scene cuts, and pacing via FFmpeg
pub fn analyze_reference_video(app: &AppHandle, path: &str) -> Result<ReferenceStyleAnalysis, String> {
    let probe = crate::media::probe_media_file(app, path)?;
    let ffmpeg = resolve_binary(app, "ffmpeg");

    // 1. Sample 8 tiny RGB24 frames (32x18) across the video to compute dominant/accent palette
    let sample_fps = (8.0 / probe.duration.max(1.0)).clamp(0.1, 2.0);
    let mut col_cmd = Command::new(&ffmpeg);
    hide_window(&mut col_cmd);
    let col_out = col_cmd
        .args([
            "-v",
            "error",
            "-i",
            path,
            "-vf",
            &format!("fps={:.4},scale=32:18", sample_fps),
            "-frames:v",
            "8",
            "-f",
            "rawvideo",
            "-pix_fmt",
            "rgb24",
            "pipe:1",
        ])
        .output()
        .map_err(|e| format!("Failed to sample video colors: {}", e))?;

    let mut buckets: std::collections::HashMap<(u8, u8, u8), usize> = std::collections::HashMap::new();
    for px in col_out.stdout.chunks_exact(3) {
        // Quantize to 32-step color bins to cluster dominant hues
        let qr = (px[0] / 24) * 24 + 12;
        let qg = (px[1] / 24) * 24 + 12;
        let qb = (px[2] / 24) * 24 + 12;
        *buckets.entry((qr.min(255), qg.min(255), qb.min(255))).or_insert(0) += 1;
    }

    let mut ranked: Vec<((u8, u8, u8), usize)> = buckets.into_iter().collect();
    ranked.sort_by(|a, b| b.1.cmp(&a.1));

    let to_hex = |c: (u8, u8, u8)| format!("#{:02x}{:02x}{:02x}", c.0, c.1, c.2);
    let saturation = |c: (u8, u8, u8)| -> f32 {
        let max = c.0.max(c.1).max(c.2) as f32;
        let min = c.0.min(c.1).min(c.2) as f32;
        if max <= 1.0 { 0.0 } else { (max - min) / max }
    };
    let brightness = |c: (u8, u8, u8)| -> f32 {
        (0.299 * c.0 as f32 + 0.587 * c.1 as f32 + 0.114 * c.2 as f32) / 255.0
    };

    // Pick darkest dominant color for bg, and most vibrant colors for primary/accent
    let bg_rgb = ranked
        .iter()
        .find(|(c, _)| brightness(*c) < 0.35)
        .map(|(c, _)| *c)
        .unwrap_or((15, 23, 42));

    let mut vibrant: Vec<(u8, u8, u8)> = ranked
        .iter()
        .take(40)
        .filter(|(c, _)| saturation(*c) > 0.28 && brightness(*c) > 0.25 && brightness(*c) < 0.92)
        .map(|(c, _)| *c)
        .collect();

    if vibrant.is_empty() {
        vibrant = vec![(56, 189, 248), (139, 92, 246)];
    }

    let primary_rgb = vibrant[0];
    let accent_rgb = vibrant
        .iter()
        .find(|c| {
            let dr = (c.0 as i32 - primary_rgb.0 as i32).abs();
            let dg = (c.1 as i32 - primary_rgb.1 as i32).abs();
            let db = (c.2 as i32 - primary_rgb.2 as i32).abs();
            (dr + dg + db) > 90
        })
        .copied()
        .unwrap_or((139, 92, 246));

    let mut palette: Vec<String> = Vec::new();
    for (c, _) in ranked.iter().take(6) {
        let h = to_hex(*c);
        if !palette.contains(&h) {
            palette.push(h);
        }
    }
    if !palette.contains(&to_hex(primary_rgb)) {
        palette.insert(0, to_hex(primary_rgb));
    }

    // 2. Detect scene changes to measure editing pacing (cap scan to first 90s for speed)
    let scan_dur = probe.duration.min(90.0);
    let mut sc_cmd = Command::new(&ffmpeg);
    hide_window(&mut sc_cmd);
    let sc_out = sc_cmd
        .args([
            "-t",
            &format!("{:.1}", scan_dur),
            "-i",
            path,
            "-vf",
            "scale=320:-1,select='gt(scene,0.32)',showinfo",
            "-vsync",
            "vfr",
            "-f",
            "null",
            "-",
        ])
        .output();

    let mut scene_cuts = 0usize;
    if let Ok(out) = sc_out {
        let stderr = String::from_utf8_lossy(&out.stderr);
        scene_cuts = stderr.lines().filter(|l| l.contains("pts_time:")).count();
    }

    let avg_shot_seconds = if scene_cuts > 0 {
        (scan_dur / (scene_cuts as f64 + 1.0)).clamp(0.8, 30.0)
    } else {
        scan_dur.min(8.0)
    };

    let pacing_label = if avg_shot_seconds <= 2.5 {
        "Fast / High-Retention (Shorts / MrBeast style)"
    } else if avg_shot_seconds <= 5.5 {
        "Dynamic / Modern YouTube"
    } else {
        "Calm / Talking-Head / Documentary"
    };

    let summary = format!(
        "{}x{} @ {:.0}fps • {} scene cuts terdeteksi dalam {:.0}s (rata-rata {:.1}s/shot — {}).",
        probe.width, probe.height, probe.fps, scene_cuts, scan_dur, avg_shot_seconds, pacing_label
    );

    Ok(ReferenceStyleAnalysis {
        source_name: probe.name,
        duration: probe.duration,
        width: probe.width,
        height: probe.height,
        fps: probe.fps,
        scene_cuts,
        avg_shot_seconds,
        pacing_label: pacing_label.to_string(),
        primary_color: to_hex(primary_rgb),
        accent_color: to_hex(accent_rgb),
        bg_color: to_hex(bg_rgb),
        palette,
        summary,
    })
}

/// Scans a local folder recursively for B-Roll videos and images (100% offline, 0 tokens)
pub fn scan_local_broll_folder(folder_path: &str, query: Option<&str>) -> Result<Vec<LocalBrollItem>, String> {
    let root = Path::new(folder_path);
    if !root.exists() || !root.is_dir() {
        return Err("Folder tidak ditemukan.".to_string());
    }

    let q = query.unwrap_or("").trim().to_lowercase();
    let mut results = Vec::new();
    let mut stack = vec![root.to_path_buf()];

    while let Some(dir) = stack.pop() {
        if results.len() >= 200 {
            break;
        }
        let Ok(entries) = fs::read_dir(&dir) else {
            continue;
        };
        for entry in entries.flatten() {
            let p = entry.path();
            if p.is_dir() {
                if stack.len() < 40 {
                    stack.push(p);
                }
            } else if let Some(ext) = p.extension().and_then(|e| e.to_str()) {
                let ext_l = ext.to_lowercase();
                let kind = if matches!(ext_l.as_str(), "mp4" | "mov" | "mkv" | "webm" | "avi") {
                    "video"
                } else if matches!(ext_l.as_str(), "png" | "jpg" | "jpeg" | "webp") {
                    "image"
                } else {
                    continue;
                };

                let name = p
                    .file_name()
                    .and_then(|n| n.to_str())
                    .unwrap_or("file")
                    .to_string();

                let folder_name = p
                    .parent()
                    .and_then(|par| par.file_name())
                    .and_then(|n| n.to_str())
                    .unwrap_or("")
                    .to_string();

                if !q.is_empty()
                    && !name.to_lowercase().contains(&q)
                    && !folder_name.to_lowercase().contains(&q)
                {
                    continue;
                }

                let size_mb = entry
                    .metadata()
                    .map(|m| (m.len() as f64) / (1024.0 * 1024.0))
                    .unwrap_or(0.0);

                results.push(LocalBrollItem {
                    path: p.to_string_lossy().to_string(),
                    name,
                    kind: kind.to_string(),
                    size_mb: (size_mb * 10.0).round() / 10.0,
                    folder: folder_name,
                });
            }
        }
    }

    Ok(results)
}

/// Search free stock B-Roll via Pexels or Pixabay API (user's free API key)
pub async fn search_stock_broll(
    provider: &str,
    api_key: &str,
    query: &str,
) -> Result<Vec<StockBrollResult>, String> {
    if api_key.trim().is_empty() {
        return Err(format!("Masukkan {} API key gratis terlebih dahulu.", provider));
    }
    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(15))
        .build()
        .map_err(|e| e.to_string())?;

    if provider == "pexels" {
        let resp = client
            .get("https://api.pexels.com/videos/search")
            .header("Authorization", api_key.trim())
            .query(&[("query", query), ("per_page", "12")])
            .send()
            .await
            .map_err(|e| format!("Pexels error: {}", e))?;

        if !resp.status().is_success() {
            return Err(format!("Pexels HTTP {}", resp.status()));
        }
        let val: serde_json::Value = resp.json().await.map_err(|e| e.to_string())?;
        let mut out = Vec::new();
        for v in val["videos"].as_array().cloned().unwrap_or_default() {
            let files = v["video_files"].as_array().cloned().unwrap_or_default();
            let best = files
                .iter()
                .find(|f| f["quality"].as_str() == Some("hd"))
                .or_else(|| files.first());
            if let Some(f) = best {
                out.push(StockBrollResult {
                    id: v["id"].to_string(),
                    title: v["user"]["name"]
                        .as_str()
                        .map(|n| format!("{} — {}", query, n))
                        .unwrap_or_else(|| query.to_string()),
                    source: "pexels".to_string(),
                    thumbnail_url: v["image"].as_str().unwrap_or("").to_string(),
                    download_url: f["link"].as_str().unwrap_or("").to_string(),
                    duration: v["duration"].as_f64().unwrap_or(5.0),
                    width: f["width"].as_u64().unwrap_or(1280) as u32,
                    height: f["height"].as_u64().unwrap_or(720) as u32,
                });
            }
        }
        Ok(out)
    } else {
        let resp = client
            .get("https://pixabay.com/api/videos/")
            .query(&[("key", api_key.trim()), ("q", query), ("per_page", "12")])
            .send()
            .await
            .map_err(|e| format!("Pixabay error: {}", e))?;

        if !resp.status().is_success() {
            return Err(format!("Pixabay HTTP {}", resp.status()));
        }
        let val: serde_json::Value = resp.json().await.map_err(|e| e.to_string())?;
        let mut out = Vec::new();
        for v in val["hits"].as_array().cloned().unwrap_or_default() {
            let vid = &v["videos"]["medium"];
            let url = vid["url"].as_str().unwrap_or("");
            if url.is_empty() {
                continue;
            }
            out.push(StockBrollResult {
                id: v["id"].to_string(),
                title: v["tags"].as_str().unwrap_or(query).to_string(),
                source: "pixabay".to_string(),
                thumbnail_url: vid["thumbnail"].as_str().unwrap_or("").to_string(),
                download_url: url.to_string(),
                duration: v["duration"].as_f64().unwrap_or(5.0),
                width: vid["width"].as_u64().unwrap_or(1280) as u32,
                height: vid["height"].as_u64().unwrap_or(720) as u32,
            });
        }
        Ok(out)
    }
}

pub fn app_media_dir(subdir: &str) -> PathBuf {
    let base = dirs::video_dir()
        .or_else(dirs::document_dir)
        .unwrap_or_else(|| PathBuf::from("."));
    let dir = base.join("CutCraftAI").join(subdir);
    let _ = fs::create_dir_all(&dir);
    dir
}

/// Download a stock B-Roll URL directly into ~/Videos/CutCraftAI/broll/
pub async fn download_broll_file(url: &str, filename_hint: &str) -> Result<String, String> {
    let dir = app_media_dir("broll");
    let safe_name: String = filename_hint
        .chars()
        .map(|c| if c.is_ascii_alphanumeric() { c } else { '_' })
        .take(36)
        .collect();
    let ts = chrono::Utc::now().timestamp();
    let out_path = dir.join(format!("{}_{}.mp4", safe_name, ts));

    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(120))
        .build()
        .map_err(|e| e.to_string())?;

    let bytes = client
        .get(url)
        .send()
        .await
        .map_err(|e| format!("Download failed: {}", e))?
        .bytes()
        .await
        .map_err(|e| format!("Read stream failed: {}", e))?;

    fs::write(&out_path, &bytes).map_err(|e| format!("Failed saving file: {}", e))?;
    Ok(out_path.to_string_lossy().to_string())
}

/// Download video clip from YouTube / URL via yt-dlp if installed on PATH
pub fn download_url_via_ytdlp(
    app: &AppHandle,
    url: &str,
    start_sec: Option<f64>,
    end_sec: Option<f64>,
) -> Result<String, String> {
    let dir = app_media_dir("broll");
    let ts = chrono::Utc::now().timestamp();
    let out_path = dir.join(format!("clip_{}.mp4", ts));
    let ffmpeg_dir = resolve_binary(app, "ffmpeg")
        .parent()
        .map(|p| p.to_string_lossy().to_string())
        .unwrap_or_default();

    let mut cmd = Command::new("yt-dlp");
    hide_window(&mut cmd);
    cmd.args([
        "-f",
        "bestvideo[height<=1080][ext=mp4]+bestaudio[ext=m4a]/best[ext=mp4]/best",
        "--merge-output-format",
        "mp4",
        "-o",
        &out_path.to_string_lossy(),
    ]);

    if !ffmpeg_dir.is_empty() {
        cmd.args(["--ffmpeg-location", &ffmpeg_dir]);
    }

    if let (Some(s), Some(e)) = (start_sec, end_sec) {
        if e > s {
            cmd.args(["--download-sections", &format!("*{:.1}-{:.1}", s, e)]);
        }
    }

    cmd.arg(url);

    let output = cmd.output().map_err(|_| {
        "yt-dlp tidak ditemukan di PATH Windows. Instal dengan: winget install yt-dlp.yt-dlp"
            .to_string()
    })?;

    if !output.status.success() {
        let err = String::from_utf8_lossy(&output.stderr);
        return Err(format!("yt-dlp gagal: {}", err.lines().last().unwrap_or("error")));
    }

    if out_path.exists() {
        Ok(out_path.to_string_lossy().to_string())
    } else {
        Err("File hasil unduhan yt-dlp tidak ditemukan.".to_string())
    }
}

/// Saves recorded Screen/Webcam WebM bytes from frontend and remuxes cleanly to MP4 via bundled FFmpeg
pub fn save_recorded_video(
    app: &AppHandle,
    bytes: &[u8],
    prefix: &str,
) -> Result<String, String> {
    let dir = app_media_dir("recordings");
    let ts = chrono::Utc::now().format("%Y%m%d_%H%M%S").to_string();
    let webm_path = dir.join(format!("{}_{}.webm", prefix, ts));
    let mp4_path = dir.join(format!("{}_{}.mp4", prefix, ts));

    fs::write(&webm_path, bytes).map_err(|e| format!("Failed writing recording: {}", e))?;

    let ffmpeg = resolve_binary(app, "ffmpeg");
    let mut cmd = Command::new(&ffmpeg);
    hide_window(&mut cmd);
    let out = cmd
        .args([
            "-y",
            "-i",
            &webm_path.to_string_lossy(),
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
            "160k",
            "-movflags",
            "+faststart",
            &mp4_path.to_string_lossy(),
        ])
        .output();

    if let Ok(res) = out {
        if res.status.success() && mp4_path.exists() {
            let _ = fs::remove_file(&webm_path);
            return Ok(mp4_path.to_string_lossy().to_string());
        }
    }

    // Fallback to raw WebM if remux failed
    Ok(webm_path.to_string_lossy().to_string())
}

/// Saves recorded Voiceover audio blob at playhead and optionally applies Studio Sound chain
pub fn save_voiceover_audio(
    app: &AppHandle,
    bytes: &[u8],
    studio_enhance: bool,
) -> Result<String, String> {
    let dir = app_media_dir("voiceover");
    let ts = chrono::Utc::now().format("%Y%m%d_%H%M%S").to_string();
    let webm_path = dir.join(format!("vo_{}.webm", ts));
    let wav_path = dir.join(format!("vo_{}.wav", ts));

    fs::write(&webm_path, bytes).map_err(|e| format!("Failed writing voiceover: {}", e))?;

    let ffmpeg = resolve_binary(app, "ffmpeg");
    let mut cmd = Command::new(&ffmpeg);
    hide_window(&mut cmd);
    cmd.args(["-y", "-i", &webm_path.to_string_lossy()]);

    if studio_enhance {
        // Studio Voice Chain: Highpass rumble cut -> FFT Denoise -> Soft Compressor -> Broadcast Loudness
        cmd.args([
            "-af",
            "highpass=f=85,afftdn=nf=-25,acompressor=threshold=-18dB:ratio=3:attack=5:release=60,loudnorm=I=-16:TP=-1.5:LRA=11",
        ]);
    }

    cmd.args(["-ar", "48000", "-ac", "2", &wav_path.to_string_lossy()]);

    let out = cmd
        .output()
        .map_err(|e| format!("Failed running FFmpeg for voiceover: {}", e))?;

    if out.status.success() && wav_path.exists() {
        let _ = fs::remove_file(&webm_path);
        Ok(wav_path.to_string_lossy().to_string())
    } else {
        Ok(webm_path.to_string_lossy().to_string())
    }
}

/// 1-Click Studio Sound Enhancement (Klipt / Sous Chef style: noise removal + compressor + loudnorm, 0 tokens!)
pub fn enhance_studio_audio(app: &AppHandle, input_path: &str) -> Result<String, String> {
    let dir = app_media_dir("enhanced");
    let ts = chrono::Utc::now().timestamp();
    let stem = Path::new(input_path)
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or("clip");
    let ext = Path::new(input_path)
        .extension()
        .and_then(|e| e.to_str())
        .unwrap_or("mp4")
        .to_lowercase();

    let is_audio = matches!(ext.as_str(), "wav" | "mp3" | "m4a" | "ogg");
    let out_path = dir.join(format!(
        "{}_studio_{}.{}",
        stem,
        ts,
        if is_audio { "wav" } else { "mp4" }
    ));

    let ffmpeg = resolve_binary(app, "ffmpeg");
    let mut cmd = Command::new(&ffmpeg);
    hide_window(&mut cmd);

    let af = "highpass=f=85,afftdn=nf=-24,acompressor=threshold=-18dB:ratio=3:attack=5:release=60,loudnorm=I=-16:TP=-1.5:LRA=11";
    if is_audio {
        cmd.args([
            "-y",
            "-i",
            input_path,
            "-af",
            af,
            "-ar",
            "48000",
            "-ac",
            "2",
            &out_path.to_string_lossy(),
        ]);
    } else {
        // Copy video stream untouched (super fast!) and only enhance audio!
        cmd.args([
            "-y",
            "-i",
            input_path,
            "-c:v",
            "copy",
            "-af",
            af,
            "-c:a",
            "aac",
            "-b:a",
            "192k",
            "-movflags",
            "+faststart",
            &out_path.to_string_lossy(),
        ]);
    }

    let out = cmd
        .output()
        .map_err(|e| format!("Failed running studio sound enhance: {}", e))?;

    if !out.status.success() {
        let err = String::from_utf8_lossy(&out.stderr);
        return Err(format!(
            "Studio Sound gagal: {}",
            err.lines().rev().take(5).collect::<Vec<_>>().into_iter().rev().collect::<Vec<_>>().join("\n")
        ));
    }

    Ok(out_path.to_string_lossy().to_string())
}
