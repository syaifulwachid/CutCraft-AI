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

/// Search free stock B-Roll / GIF / Audio via Pexels, Pixabay, Unsplash, GIPHY, Wikimedia, or Freesound
pub async fn search_stock_broll(
    provider: &str,
    api_key: &str,
    query: &str,
) -> Result<Vec<StockBrollResult>, String> {
    if provider != "wikimedia" && api_key.trim().is_empty() {
        return Err(format!("Masukkan {} API key gratis terlebih dahulu di Settings.", provider.to_uppercase()));
    }
    let client = reqwest::Client::builder()
        .user_agent("CutCraftAI/0.1 (Desktop Video Editor)")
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
    } else if provider == "unsplash" {
        let resp = client
            .get("https://api.unsplash.com/search/photos")
            .header("Authorization", format!("Client-ID {}", api_key.trim()))
            .query(&[("query", query), ("per_page", "12")])
            .send()
            .await
            .map_err(|e| format!("Unsplash error: {}", e))?;

        if !resp.status().is_success() {
            return Err(format!("Unsplash HTTP {}", resp.status()));
        }
        let val: serde_json::Value = resp.json().await.map_err(|e| e.to_string())?;
        let mut out = Vec::new();
        for p in val["results"].as_array().cloned().unwrap_or_default() {
            let dl = p["urls"]["regular"]
                .as_str()
                .or_else(|| p["urls"]["full"].as_str())
                .unwrap_or("");
            if dl.is_empty() {
                continue;
            }
            let title = p["alt_description"]
                .as_str()
                .or_else(|| p["description"].as_str())
                .unwrap_or(query)
                .to_string();
            out.push(StockBrollResult {
                id: p["id"].as_str().unwrap_or("unsplash").to_string(),
                title,
                source: "unsplash".to_string(),
                thumbnail_url: p["urls"]["small"].as_str().unwrap_or(dl).to_string(),
                download_url: dl.to_string(),
                duration: 5.0,
                width: p["width"].as_u64().unwrap_or(1920) as u32,
                height: p["height"].as_u64().unwrap_or(1080) as u32,
            });
        }
        Ok(out)
    } else if provider == "giphy" {
        let resp = client
            .get("https://api.giphy.com/v1/gifs/search")
            .query(&[("api_key", api_key.trim()), ("q", query), ("limit", "12")])
            .send()
            .await
            .map_err(|e| format!("GIPHY error: {}", e))?;

        if !resp.status().is_success() {
            return Err(format!("GIPHY HTTP {}", resp.status()));
        }
        let val: serde_json::Value = resp.json().await.map_err(|e| e.to_string())?;
        let mut out = Vec::new();
        for g in val["data"].as_array().cloned().unwrap_or_default() {
            let mp4 = g["images"]["original"]["mp4"]
                .as_str()
                .or_else(|| g["images"]["downsized_small"]["mp4"].as_str())
                .unwrap_or("");
            if mp4.is_empty() {
                continue;
            }
            let thumb = g["images"]["fixed_width_still"]["url"]
                .as_str()
                .or_else(|| g["images"]["original_still"]["url"].as_str())
                .unwrap_or("");
            out.push(StockBrollResult {
                id: g["id"].as_str().unwrap_or("giphy").to_string(),
                title: g["title"].as_str().unwrap_or(query).to_string(),
                source: "giphy".to_string(),
                thumbnail_url: thumb.to_string(),
                download_url: mp4.to_string(),
                duration: 4.0,
                width: g["images"]["original"]["width"]
                    .as_str()
                    .and_then(|s| s.parse().ok())
                    .unwrap_or(480),
                height: g["images"]["original"]["height"]
                    .as_str()
                    .and_then(|s| s.parse().ok())
                    .unwrap_or(270),
            });
        }
        Ok(out)
    } else if provider == "freesound" {
        let resp = client
            .get("https://freesound.org/apiv2/search/text/")
            .query(&[
                ("query", query),
                ("fields", "id,name,duration,previews"),
                ("page_size", "12"),
                ("token", api_key.trim()),
            ])
            .send()
            .await
            .map_err(|e| format!("Freesound error: {}", e))?;

        if !resp.status().is_success() {
            return Err(format!("Freesound HTTP {}", resp.status()));
        }
        let val: serde_json::Value = resp.json().await.map_err(|e| e.to_string())?;
        let mut out = Vec::new();
        for s in val["results"].as_array().cloned().unwrap_or_default() {
            let url = s["previews"]["preview-hq-mp3"]
                .as_str()
                .or_else(|| s["previews"]["preview-lq-mp3"].as_str())
                .unwrap_or("");
            if url.is_empty() {
                continue;
            }
            out.push(StockBrollResult {
                id: s["id"].to_string(),
                title: s["name"].as_str().unwrap_or(query).to_string(),
                source: "freesound".to_string(),
                thumbnail_url: String::new(),
                download_url: url.to_string(),
                duration: s["duration"].as_f64().unwrap_or(3.0),
                width: 0,
                height: 0,
            });
        }
        Ok(out)
    } else if provider == "wikimedia" {
        let resp = client
            .get("https://commons.wikimedia.org/w/api.php")
            .query(&[
                ("action", "query"),
                ("generator", "search"),
                ("gsrsearch", query),
                ("gsrnamespace", "6"),
                ("gsrlimit", "12"),
                ("prop", "imageinfo"),
                ("iiprop", "url|size|mime"),
                ("iiurlwidth", "480"),
                ("format", "json"),
            ])
            .send()
            .await
            .map_err(|e| format!("Wikimedia error: {}", e))?;

        if !resp.status().is_success() {
            return Err(format!("Wikimedia HTTP {}", resp.status()));
        }
        let val: serde_json::Value = resp.json().await.map_err(|e| e.to_string())?;
        let mut out = Vec::new();
        if let Some(pages) = val["query"]["pages"].as_object() {
            for (pid, page) in pages {
                if let Some(info) = page["imageinfo"].as_array().and_then(|a| a.first()) {
                    let mime = info["mime"].as_str().unwrap_or("");
                    if !mime.starts_with("image/jpeg") && !mime.starts_with("image/png") && !mime.starts_with("video/") {
                        continue;
                    }
                    let url = info["url"].as_str().unwrap_or("");
                    if url.is_empty() {
                        continue;
                    }
                    let thumb = info["thumburl"].as_str().unwrap_or(url);
                    out.push(StockBrollResult {
                        id: pid.clone(),
                        title: page["title"]
                            .as_str()
                            .unwrap_or(query)
                            .trim_start_matches("File:")
                            .to_string(),
                        source: "wikimedia".to_string(),
                        thumbnail_url: thumb.to_string(),
                        download_url: url.to_string(),
                        duration: 5.0,
                        width: info["width"].as_u64().unwrap_or(1280) as u32,
                        height: info["height"].as_u64().unwrap_or(720) as u32,
                    });
                }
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

pub fn default_media_root() -> PathBuf {
    dirs::video_dir()
        .or_else(dirs::document_dir)
        .unwrap_or_else(|| PathBuf::from("."))
        .join("CutCraftAI")
}

pub fn resolved_media_root() -> PathBuf {
    let custom = crate::ai::load_settings().storage_dir;
    let trimmed = custom.trim();
    if !trimmed.is_empty() {
        let p = PathBuf::from(trimmed);
        if fs::create_dir_all(&p).is_ok() {
            return p;
        }
    }
    let def = default_media_root();
    let _ = fs::create_dir_all(&def);
    def
}

pub fn app_media_dir(subdir: &str) -> PathBuf {
    let dir = resolved_media_root().join(subdir);
    let _ = fs::create_dir_all(&dir);
    dir
}

/// Download a stock B-Roll / Image / Audio URL directly into ~/Videos/CutCraftAI/broll/
pub async fn download_broll_file(url: &str, filename_hint: &str) -> Result<String, String> {
    let dir = app_media_dir("broll");
    let safe_name: String = filename_hint
        .chars()
        .map(|c| if c.is_ascii_alphanumeric() { c } else { '_' })
        .take(36)
        .collect();
    let ts = chrono::Utc::now().timestamp();

    let client = reqwest::Client::builder()
        .user_agent("CutCraftAI/0.1 (Desktop Video Editor)")
        .timeout(std::time::Duration::from_secs(120))
        .build()
        .map_err(|e| e.to_string())?;

    let resp = client
        .get(url)
        .send()
        .await
        .map_err(|e| format!("Download failed: {}", e))?;

    let content_type = resp
        .headers()
        .get(reqwest::header::CONTENT_TYPE)
        .and_then(|v| v.to_str().ok())
        .unwrap_or("")
        .to_lowercase();

    let url_l = url.to_lowercase();
    let ext = if content_type.contains("image/jpeg") || content_type.contains("image/jpg") || url_l.contains(".jpg") || url_l.contains(".jpeg") {
        "jpg"
    } else if content_type.contains("image/png") || url_l.contains(".png") {
        "png"
    } else if content_type.contains("image/webp") || url_l.contains(".webp") {
        "webp"
    } else if content_type.contains("image/gif") || url_l.contains(".gif") {
        "gif"
    } else if content_type.contains("audio/mpeg") || content_type.contains("audio/mp3") || url_l.contains(".mp3") {
        "mp3"
    } else if content_type.contains("audio/wav") || url_l.contains(".wav") {
        "wav"
    } else if content_type.contains("video/webm") || url_l.contains(".webm") {
        "webm"
    } else {
        "mp4"
    };

    let out_path = dir.join(format!("{}_{}.{}", safe_name, ts, ext));

    let bytes = resp
        .bytes()
        .await
        .map_err(|e| format!("Read stream failed: {}", e))?;

    fs::write(&out_path, &bytes).map_err(|e| format!("Failed saving file: {}", e))?;
    Ok(out_path.to_string_lossy().to_string())
}

// ---------------------------------------------------------------------------
// yt-dlp management (auto-install into %LOCALAPPDATA%\CutCraftAI\bin)
// ---------------------------------------------------------------------------

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct YtdlpStatus {
    pub found: bool,
    pub path: String,
    pub version: String,
    pub source: String, // "local" | "bundled" | "path" | "missing"
}

fn ytdlp_local_path() -> PathBuf {
    let base = dirs::data_local_dir().unwrap_or_else(|| PathBuf::from("."));
    let dir = base.join("CutCraftAI").join("bin");
    let _ = fs::create_dir_all(&dir);
    dir.join(if cfg!(target_os = "windows") { "yt-dlp.exe" } else { "yt-dlp" })
}

fn ytdlp_version_of(path: &Path) -> Option<String> {
    let mut cmd = Command::new(path);
    hide_window(&mut cmd);
    let out = cmd.arg("--version").output().ok()?;
    if !out.status.success() {
        return None;
    }
    let v = String::from_utf8_lossy(&out.stdout).trim().to_string();
    if v.is_empty() { None } else { Some(v) }
}

pub fn ytdlp_status(app: &AppHandle) -> YtdlpStatus {
    let local = ytdlp_local_path();
    if local.exists() {
        if let Some(v) = ytdlp_version_of(&local) {
            return YtdlpStatus { found: true, path: local.to_string_lossy().to_string(), version: v, source: "local".into() };
        }
    }
    let bundled = resolve_binary(app, "yt-dlp");
    if bundled.is_absolute() && bundled.exists() {
        if let Some(v) = ytdlp_version_of(&bundled) {
            return YtdlpStatus { found: true, path: bundled.to_string_lossy().to_string(), version: v, source: "bundled".into() };
        }
    }
    let on_path = PathBuf::from(if cfg!(target_os = "windows") { "yt-dlp.exe" } else { "yt-dlp" });
    if let Some(v) = ytdlp_version_of(&on_path) {
        return YtdlpStatus { found: true, path: on_path.to_string_lossy().to_string(), version: v, source: "path".into() };
    }
    YtdlpStatus { found: false, path: String::new(), version: String::new(), source: "missing".into() }
}

/// Downloads the official standalone yt-dlp binary (GitHub releases) into the CutCraft bin folder.
pub async fn install_ytdlp(app: &AppHandle, force: bool) -> Result<YtdlpStatus, String> {
    let current = ytdlp_status(app);
    if current.found && !force {
        return Ok(current);
    }
    let target = ytdlp_local_path();
    let url = if cfg!(target_os = "windows") {
        "https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp.exe"
    } else {
        "https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp"
    };
    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(300))
        .user_agent("CutCraftAI/0.2")
        .build()
        .map_err(|e| e.to_string())?;
    let resp = client
        .get(url)
        .send()
        .await
        .map_err(|e| format!("Gagal mengunduh yt-dlp (cek koneksi internet): {}", e))?;
    if !resp.status().is_success() {
        return Err(format!("Gagal mengunduh yt-dlp: HTTP {}", resp.status()));
    }
    let bytes = resp.bytes().await.map_err(|e| format!("Gagal membaca unduhan yt-dlp: {}", e))?;
    if bytes.len() < 1_000_000 {
        return Err("File yt-dlp yang diunduh tidak valid (terlalu kecil).".to_string());
    }
    let tmp = target.with_extension("download");
    fs::write(&tmp, &bytes).map_err(|e| format!("Gagal menyimpan yt-dlp: {}", e))?;
    if target.exists() {
        let _ = fs::remove_file(&target);
    }
    fs::rename(&tmp, &target).map_err(|e| format!("Gagal memasang yt-dlp: {}", e))?;
    let st = ytdlp_status(app);
    if st.found { Ok(st) } else { Err("yt-dlp terunduh tetapi tidak bisa dijalankan.".to_string()) }
}

/// Download video/audio clip from YouTube / URL via yt-dlp.
/// `mode`: "both" (H.264 MP4 + AAC), "video" (H.264 MP4 video-only), or "audio" (MP3 only).
pub fn download_url_via_ytdlp(
    app: &AppHandle,
    url: &str,
    start_sec: Option<f64>,
    end_sec: Option<f64>,
    mode: &str,
) -> Result<String, String> {
    let status = ytdlp_status(app);
    if !status.found {
        return Err("yt-dlp belum terpasang. Klik tombol 'Install' di tab B-Roll lalu coba lagi.".to_string());
    }

    let mode_norm = match mode {
        "video" | "audio" | "both" => mode,
        _ => "both",
    };
    let subdir = if mode_norm == "audio" { "bgm" } else { "broll" };
    let dir = app_media_dir(subdir);
    let ts = chrono::Utc::now().timestamp();
    let out_path = match mode_norm {
        "audio" => dir.join(format!("yt_audio_{}.mp3", ts)),
        "video" => dir.join(format!("yt_video_{}.mp4", ts)),
        _ => dir.join(format!("yt_clip_{}.mp4", ts)),
    };
    let ffmpeg_dir = resolve_binary(app, "ffmpeg")
        .parent()
        .map(|p| p.to_string_lossy().to_string())
        .unwrap_or_default();

    let mut cmd = Command::new(&status.path);
    hide_window(&mut cmd);
    cmd.stdin(std::process::Stdio::null());
    cmd.args(["--no-playlist", "--no-warnings", "--windows-filenames"]);

    match mode_norm {
        "audio" => {
            // yt-dlp -o with explicit template without extension avoids double .mp3.mp3 when extracting audio
            let stem_tpl = dir.join(format!("yt_audio_{}.%(ext)s", ts));
            cmd.args([
                "-x",
                "--audio-format",
                "mp3",
                "--audio-quality",
                "0",
                "-o",
                &stem_tpl.to_string_lossy(),
            ]);
        }
        "video" => {
            cmd.args([
                "-f",
                "bestvideo[height<=1080][ext=mp4]/bestvideo[height<=1080]/bestvideo",
                "-S",
                "vcodec:h264,res:1080,ext:mp4",
                "--remux-video",
                "mp4",
                "-o",
                &out_path.to_string_lossy(),
            ]);
        }
        _ => {
            cmd.args([
                "-S",
                "vcodec:h264,res:1080,acodec:aac,ext:mp4:m4a",
                "--merge-output-format",
                "mp4",
                "-o",
                &out_path.to_string_lossy(),
            ]);
        }
    }

    if !ffmpeg_dir.is_empty() && ffmpeg_dir != "." {
        cmd.args(["--ffmpeg-location", &ffmpeg_dir]);
    }

    if let (Some(s), Some(e)) = (start_sec, end_sec) {
        if e > s {
            cmd.args(["--download-sections", &format!("*{:.1}-{:.1}", s, e), "--force-keyframes-at-cuts"]);
        }
    }

    cmd.arg(url);

    let output = cmd
        .output()
        .map_err(|e| format!("Gagal menjalankan yt-dlp: {}", e))?;

    if !output.status.success() {
        let err = String::from_utf8_lossy(&output.stderr);
        let tail: Vec<&str> = err.lines().filter(|l| !l.trim().is_empty()).collect();
        let msg = tail
            .iter()
            .rev()
            .find(|l| l.contains("ERROR"))
            .copied()
            .or_else(|| tail.last().copied())
            .unwrap_or("error tidak diketahui");
        return Err(format!("yt-dlp gagal: {}", msg));
    }

    if out_path.exists() {
        Ok(out_path.to_string_lossy().to_string())
    } else {
        Err("File hasil unduhan yt-dlp tidak ditemukan.".to_string())
    }
}

/// Generates deterministic demo media (screen-like clip with speech-like gaps + b-roll clip)
/// used by the "Full Feature" project templates. 100% local via bundled FFmpeg.
pub fn create_template_media(app: &AppHandle) -> Result<Vec<String>, String> {
    let ffmpeg = resolve_binary(app, "ffmpeg");
    let dir = app_media_dir("templates");
    let screen = dir.join("demo_screen.mp4");
    let broll = dir.join("demo_broll.mp4");

    if !screen.exists() {
        let mut cmd = Command::new(&ffmpeg);
        hide_window(&mut cmd);
        let out = cmd
            .args([
                "-y",
                "-f", "lavfi", "-i", "testsrc2=size=1280x720:rate=30:duration=24",
                "-f", "lavfi", "-i", "aevalsrc='if(lt(mod(t,6),4),0.25*sin(2*PI*(220+60*sin(t*3))*t),0)':s=48000:d=24",
                "-c:v", "libx264", "-preset", "veryfast", "-pix_fmt", "yuv420p", "-g", "30",
                "-c:a", "aac", "-b:a", "128k", "-shortest",
            ])
            .arg(&screen)
            .output()
            .map_err(|e| format!("FFmpeg tidak bisa dijalankan: {}", e))?;
        if !out.status.success() {
            return Err(format!("Gagal membuat demo screen clip: {}", String::from_utf8_lossy(&out.stderr).lines().last().unwrap_or("")));
        }
    }
    if !broll.exists() {
        let mut cmd = Command::new(&ffmpeg);
        hide_window(&mut cmd);
        let out = cmd
            .args([
                "-y",
                "-f", "lavfi", "-i", "rgbtestsrc=size=1280x720:rate=30:duration=10",
                "-c:v", "libx264", "-preset", "veryfast", "-pix_fmt", "yuv420p", "-g", "30", "-an",
            ])
            .arg(&broll)
            .output()
            .map_err(|e| format!("FFmpeg tidak bisa dijalankan: {}", e))?;
        if !out.status.success() {
            return Err(format!("Gagal membuat demo b-roll clip: {}", String::from_utf8_lossy(&out.stderr).lines().last().unwrap_or("")));
        }
    }
    Ok(vec![screen.to_string_lossy().to_string(), broll.to_string_lossy().to_string()])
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

/// 1-Click Studio Sound Enhancement (noise removal + compressor + loudnorm, 0 tokens!)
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
