//! YouTube & LinkedIn Publishing Studio backend:
//! - Live YouTube search autocomplete suggestions (zero API key required)
//! - FFmpeg 1280x720 thumbnail / cover frame extraction with optional headline overlay
//! - Publishing kit export (metadata package + .srt captions) into CutCraftAI/publish

use crate::media::resolve_binary;
use crate::studio::app_media_dir;
use std::fs;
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

fn url_encode_query(s: &str) -> String {
    let mut out = String::with_capacity(s.len() * 2);
    for b in s.bytes() {
        match b {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => {
                out.push(b as char);
            }
            b' ' => out.push_str("%20"),
            _ => out.push_str(&format!("%{:02X}", b)),
        }
    }
    out
}

/// Fetches real YouTube search autocomplete phrases for a topic (free public endpoint, no API key).
pub async fn fetch_youtube_suggestions(query: &str) -> Result<Vec<String>, String> {
    let trimmed = query.trim();
    if trimmed.is_empty() {
        return Ok(vec![]);
    }

    let url = format!(
        "https://suggestqueries.google.com/complete/search?client=firefox&ds=yt&q={}",
        url_encode_query(trimmed)
    );

    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(10))
        .user_agent("CutCraftAI/0.2")
        .build()
        .map_err(|e| e.to_string())?;

    let resp = client
        .get(&url)
        .send()
        .await
        .map_err(|e| format!("Gagal mengambil saran pencarian YouTube: {}", e))?;

    let val: serde_json::Value = resp
        .json()
        .await
        .map_err(|e| format!("Respons saran YouTube tidak valid: {}", e))?;

    let mut out = Vec::new();
    if let Some(arr) = val.get(1).and_then(|v| v.as_array()) {
        for item in arr {
            if let Some(s) = item.as_str() {
                let clean = s.trim();
                if !clean.is_empty() {
                    out.push(clean.to_string());
                }
            }
        }
    }
    Ok(out)
}

/// Extracts a 1280x720 PNG thumbnail / cover image from a video at `time_sec`,
/// optionally burning a bold headline banner via FFmpeg `drawtext`.
pub fn extract_video_thumbnail(
    app: &AppHandle,
    video_path: &str,
    time_sec: f64,
    headline: Option<&str>,
) -> Result<String, String> {
    let ffmpeg = resolve_binary(app, "ffmpeg");
    let dir = app_media_dir("publish");
    let ts = chrono::Utc::now().format("%Y%m%d_%H%M%S").to_string();
    let out_path = dir.join(format!("thumb_{}.png", ts));

    let mut vf =
        "scale=1280:720:force_original_aspect_ratio=increase,crop=1280:720,eq=contrast=1.08:saturation=1.15"
            .to_string();

    if let Some(raw) = headline {
        let clean = raw.trim();
        if !clean.is_empty() {
            let escaped = clean
                .replace('\\', "\\\\")
                .replace(':', "\\:")
                .replace('\'', "\\'");
            vf.push_str(&format!(
                ",drawbox=x=0:y=ih-150:w=iw:h=150:color=black@0.68:t=fill,drawtext=text='{}':fontcolor=white:fontsize=54:x=(w-text_w)/2:y=h-102:shadowcolor=black@0.8:shadowx=3:shadowy=3",
                escaped
            ));
        }
    }

    let mut cmd = Command::new(&ffmpeg);
    hide_window(&mut cmd);
    let out = cmd
        .args([
            "-y",
            "-ss",
            &format!("{:.3}", time_sec.max(0.0)),
            "-i",
            video_path,
            "-frames:v",
            "1",
            "-vf",
            &vf,
        ])
        .arg(&out_path)
        .output()
        .map_err(|e| format!("Gagal menjalankan FFmpeg thumbnail: {}", e))?;

    if !out.status.success() || !out_path.exists() {
        let err = String::from_utf8_lossy(&out.stderr);
        return Err(format!(
            "Gagal membuat thumbnail: {}",
            err.lines().last().unwrap_or("error")
        ));
    }

    Ok(out_path.to_string_lossy().to_string())
}

/// Saves a ready-to-publish text package + optional `.srt` subtitle file into `CutCraftAI/publish`.
pub fn save_publish_bundle(
    platform: &str,
    title: &str,
    body: &str,
    tags: &str,
    srt_content: &str,
) -> Result<String, String> {
    let dir = app_media_dir("publish");
    let ts = chrono::Utc::now().format("%Y%m%d_%H%M%S").to_string();
    let safe_plat = if platform == "linkedin" {
        "linkedin"
    } else {
        "youtube"
    };

    let pkg_path = dir.join(format!("{}_package_{}.md", safe_plat, ts));
    let mut doc = String::new();
    if safe_plat == "youtube" {
        doc.push_str(&format!("# YouTube Publishing Package\n\n## Title ({} chars)\n{}\n\n## Description & Chapters\n{}\n\n## Tags ({} chars)\n{}\n", title.chars().count(), title, body, tags.chars().count(), tags));
    } else {
        doc.push_str(&format!("# LinkedIn Video Post Package\n\n## Headline / Topic\n{}\n\n## Post Copy ({} chars)\n{}\n\n## Hashtags\n{}\n", title, body.chars().count(), body, tags));
    }
    fs::write(&pkg_path, doc).map_err(|e| format!("Gagal menyimpan paket publikasi: {}", e))?;

    if !srt_content.trim().is_empty() {
        let srt_path = dir.join(format!("{}_captions_{}.srt", safe_plat, ts));
        fs::write(&srt_path, srt_content)
            .map_err(|e| format!("Gagal menyimpan file subtitle .srt: {}", e))?;
    }

    Ok(pkg_path.to_string_lossy().to_string())
}
