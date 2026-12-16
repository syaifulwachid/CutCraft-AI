//! Post-render Quality Control (QC) validator for exported videos.
//! Verifies file existence, size, stream integrity, resolution, FPS, duration accuracy,
//! and audio stream presence via bundled FFprobe.

use crate::media::resolve_binary;
use serde::{Deserialize, Serialize};
use std::path::Path;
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
pub struct QcCheckItem {
    pub name: String,
    pub passed: bool,
    pub detail: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ExportQcReport {
    pub passed: bool,
    pub file_exists: bool,
    pub file_size_bytes: u64,
    pub actual_duration_sec: f64,
    pub expected_duration_sec: f64,
    pub duration_diff_sec: f64,
    pub width: u32,
    pub height: u32,
    pub fps: f64,
    pub video_codec: String,
    pub has_audio: bool,
    pub audio_codec: String,
    pub warnings: Vec<String>,
    pub checks: Vec<QcCheckItem>,
}

fn parse_fps_str(s: &str) -> f64 {
    if let Some((num, den)) = s.split_once('/') {
        let n: f64 = num.parse().unwrap_or(0.0);
        let d: f64 = den.parse().unwrap_or(1.0);
        if d > 0.0 {
            return (n / d * 100.0).round() / 100.0;
        }
    }
    s.parse::<f64>().unwrap_or(0.0)
}

/// Evaluates an ffprobe JSON document against expected export parameters.
/// Separated from subprocess spawning so it can be unit-tested deterministically.
pub fn evaluate_probe_json(
    probe: &serde_json::Value,
    file_size_bytes: u64,
    expected_duration: f64,
    expected_w: u32,
    expected_h: u32,
    expect_audio: bool,
    format: &str,
) -> ExportQcReport {
    let mut checks: Vec<QcCheckItem> = Vec::new();
    let mut warnings: Vec<String> = Vec::new();

    let size_ok = file_size_bytes >= 512;
    checks.push(QcCheckItem {
        name: "File Integrity".to_string(),
        passed: size_ok,
        detail: if size_ok {
            format!("{:.2} MB", file_size_bytes as f64 / (1024.0 * 1024.0))
        } else {
            "Output file is empty or too small".to_string()
        },
    });

    let mut width = 0u32;
    let mut height = 0u32;
    let mut fps = 0.0f64;
    let mut video_codec = String::new();
    let mut has_audio = false;
    let mut audio_codec = String::new();

    if let Some(streams) = probe.get("streams").and_then(|s| s.as_array()) {
        for st in streams {
            let ctype = st.get("codec_type").and_then(|v| v.as_str()).unwrap_or("");
            if ctype == "video" && video_codec.is_empty() {
                video_codec = st
                    .get("codec_name")
                    .and_then(|v| v.as_str())
                    .unwrap_or("unknown")
                    .to_string();
                width = st.get("width").and_then(|v| v.as_u64()).unwrap_or(0) as u32;
                height = st.get("height").and_then(|v| v.as_u64()).unwrap_or(0) as u32;
                let fps_str = st
                    .get("avg_frame_rate")
                    .and_then(|v| v.as_str())
                    .or_else(|| st.get("r_frame_rate").and_then(|v| v.as_str()))
                    .unwrap_or("0/1");
                fps = parse_fps_str(fps_str);
            } else if ctype == "audio" && !has_audio {
                has_audio = true;
                audio_codec = st
                    .get("codec_name")
                    .and_then(|v| v.as_str())
                    .unwrap_or("unknown")
                    .to_string();
            }
        }
    }

    let actual_duration = probe
        .get("format")
        .and_then(|f| f.get("duration"))
        .and_then(|v| v.as_str())
        .and_then(|s| s.parse::<f64>().ok())
        .unwrap_or(0.0);

    let video_ok = !video_codec.is_empty() && width > 0 && height > 0;
    checks.push(QcCheckItem {
        name: "Video Stream".to_string(),
        passed: video_ok,
        detail: if video_ok {
            format!("{} • {}×{} @ {:.1}fps", video_codec, width, height, fps)
        } else {
            "No valid video stream detected".to_string()
        },
    });

    let res_ok = width == expected_w && height == expected_h;
    if !res_ok && video_ok {
        warnings.push(format!(
            "Resolusi aktual ({}×{}) berbeda dari target ({}×{}).",
            width, height, expected_w, expected_h
        ));
    }
    checks.push(QcCheckItem {
        name: "Resolution Match".to_string(),
        passed: res_ok,
        detail: format!("{}×{} (target {}×{})", width, height, expected_w, expected_h),
    });

    let diff = (actual_duration - expected_duration).abs();
    let tol = (expected_duration * 0.05).max(0.75);
    let dur_ok = actual_duration > 0.05 && diff <= tol;
    if !dur_ok {
        warnings.push(format!(
            "Selisih durasi {:.2}s (aktual {:.2}s vs target {:.2}s).",
            diff, actual_duration, expected_duration
        ));
    }
    checks.push(QcCheckItem {
        name: "Duration Sync".to_string(),
        passed: dur_ok,
        detail: format!("{:.2}s (target {:.2}s)", actual_duration, expected_duration),
    });

    let need_audio = expect_audio && format != "gif";
    let audio_ok = if need_audio { has_audio } else { true };
    if !audio_ok {
        warnings.push("Audio stream tidak ditemukan pada hasil export.".to_string());
    }
    checks.push(QcCheckItem {
        name: "Audio Stream".to_string(),
        passed: audio_ok,
        detail: if format == "gif" {
            "N/A (GIF)".to_string()
        } else if has_audio {
            format!("OK ({})", audio_codec)
        } else if need_audio {
            "Missing audio stream".to_string()
        } else {
            "Muted / disabled".to_string()
        },
    });

    let passed = size_ok && video_ok && dur_ok && audio_ok;

    ExportQcReport {
        passed,
        file_exists: true,
        file_size_bytes,
        actual_duration_sec: actual_duration,
        expected_duration_sec: expected_duration,
        duration_diff_sec: diff,
        width,
        height,
        fps,
        video_codec,
        has_audio,
        audio_codec,
        warnings,
        checks,
    }
}

/// Runs post-render QC validation using bundled `ffprobe`.
pub fn validate_exported_video(
    app: &AppHandle,
    output_path: &str,
    expected_duration: f64,
    expected_w: u32,
    expected_h: u32,
    expect_audio: bool,
    format: &str,
) -> ExportQcReport {
    let p = Path::new(output_path);
    if !p.exists() {
        return ExportQcReport {
            passed: false,
            file_exists: false,
            file_size_bytes: 0,
            actual_duration_sec: 0.0,
            expected_duration_sec: expected_duration,
            duration_diff_sec: expected_duration,
            width: 0,
            height: 0,
            fps: 0.0,
            video_codec: String::new(),
            has_audio: false,
            audio_codec: String::new(),
            warnings: vec!["File hasil export tidak ditemukan di disk.".to_string()],
            checks: vec![QcCheckItem {
                name: "File Integrity".to_string(),
                passed: false,
                detail: "File missing".to_string(),
            }],
        };
    }

    let size = std::fs::metadata(p).map(|m| m.len()).unwrap_or(0);
    let ffprobe = resolve_binary(app, "ffprobe");
    let mut cmd = Command::new(&ffprobe);
    hide_window(&mut cmd);
    let out = cmd
        .args([
            "-v",
            "error",
            "-print_format",
            "json",
            "-show_format",
            "-show_streams",
            output_path,
        ])
        .output();

    match out {
        Ok(o) if o.status.success() => {
            if let Ok(val) = serde_json::from_slice::<serde_json::Value>(&o.stdout) {
                return evaluate_probe_json(
                    &val,
                    size,
                    expected_duration,
                    expected_w,
                    expected_h,
                    expect_audio,
                    format,
                );
            }
            ExportQcReport {
                passed: false,
                file_exists: true,
                file_size_bytes: size,
                actual_duration_sec: 0.0,
                expected_duration_sec: expected_duration,
                duration_diff_sec: expected_duration,
                width: 0,
                height: 0,
                fps: 0.0,
                video_codec: String::new(),
                has_audio: false,
                audio_codec: String::new(),
                warnings: vec!["Output FFprobe tidak dapat diparse.".to_string()],
                checks: vec![QcCheckItem {
                    name: "FFprobe Decode".to_string(),
                    passed: false,
                    detail: "Invalid JSON".to_string(),
                }],
            }
        }
        Ok(o) => ExportQcReport {
            passed: false,
            file_exists: true,
            file_size_bytes: size,
            actual_duration_sec: 0.0,
            expected_duration_sec: expected_duration,
            duration_diff_sec: expected_duration,
            width: 0,
            height: 0,
            fps: 0.0,
            video_codec: String::new(),
            has_audio: false,
            audio_codec: String::new(),
            warnings: vec![format!(
                "FFprobe gagal membaca output: {}",
                String::from_utf8_lossy(&o.stderr).trim()
            )],
            checks: vec![QcCheckItem {
                name: "FFprobe Decode".to_string(),
                passed: false,
                detail: "Decode error".to_string(),
            }],
        },
        Err(e) => ExportQcReport {
            passed: false,
            file_exists: true,
            file_size_bytes: size,
            actual_duration_sec: 0.0,
            expected_duration_sec: expected_duration,
            duration_diff_sec: expected_duration,
            width: 0,
            height: 0,
            fps: 0.0,
            video_codec: String::new(),
            has_audio: false,
            audio_codec: String::new(),
            warnings: vec![format!("FFprobe tidak tersedia: {}", e)],
            checks: vec![QcCheckItem {
                name: "FFprobe Decode".to_string(),
                passed: false,
                detail: "FFprobe unavailable".to_string(),
            }],
        },
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn qc_passes_for_valid_mp4() {
        let probe = json!({
            "streams": [
                { "codec_type": "video", "codec_name": "h264", "width": 1920, "height": 1080, "avg_frame_rate": "30/1" },
                { "codec_type": "audio", "codec_name": "aac" }
            ],
            "format": { "duration": "12.04" }
        });
        let rep = evaluate_probe_json(&probe, 2_500_000, 12.0, 1920, 1080, true, "mp4");
        assert!(rep.passed);
        assert!(rep.warnings.is_empty());
        assert_eq!(rep.width, 1920);
        assert_eq!(rep.audio_codec, "aac");
    }

    #[test]
    fn qc_flags_missing_audio_and_duration_mismatch() {
        let probe = json!({
            "streams": [
                { "codec_type": "video", "codec_name": "h264", "width": 1280, "height": 720, "avg_frame_rate": "30/1" }
            ],
            "format": { "duration": "4.0" }
        });
        let rep = evaluate_probe_json(&probe, 500_000, 10.0, 1280, 720, true, "mp4");
        assert!(!rep.passed);
        assert_eq!(rep.warnings.len(), 2);
    }
}
