use crate::media::{hide_window, resolve_binary};
use serde::{Deserialize, Serialize};
use std::process::Command;
use tauri::AppHandle;

fn d_duck_db() -> f64 {
    -10.0
}
fn d_threshold_db() -> f64 {
    -32.0
}
fn d_attack_ms() -> f64 {
    40.0
}
fn d_release_ms() -> f64 {
    350.0
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AudioDuckingConfig {
    #[serde(default)]
    pub enabled: bool,
    /// Reduction depth in dB when speech is present (e.g. -10.0 dB).
    #[serde(default = "d_duck_db")]
    pub duck_db: f64,
    /// Speech detection threshold in dB (e.g. -32.0 dB).
    #[serde(default = "d_threshold_db")]
    pub threshold_db: f64,
    /// Attack time in ms for sidechain compressor.
    #[serde(default = "d_attack_ms")]
    pub attack_ms: f64,
    /// Release time in ms for sidechain compressor.
    #[serde(default = "d_release_ms")]
    pub release_ms: f64,
}

impl Default for AudioDuckingConfig {
    fn default() -> Self {
        Self {
            enabled: false,
            duck_db: d_duck_db(),
            threshold_db: d_threshold_db(),
            attack_ms: d_attack_ms(),
            release_ms: d_release_ms(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VoiceSegment {
    pub start: f64,
    pub end: f64,
    pub duration: f64,
    pub avg_db: f64,
    pub peak_db: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VoiceActivityReport {
    pub total_duration: f64,
    pub speech_duration: f64,
    pub speech_ratio: f64,
    pub segments: Vec<VoiceSegment>,
    pub recommended_duck_db: f64,
}

pub fn db_to_linear(db: f64) -> f64 {
    10.0_f64.powf(db / 20.0)
}

/// Builds an FFmpeg `sidechaincompress` filter expression for ducking BGM under speech.
pub fn build_sidechain_filter_expr(cfg: &AudioDuckingConfig) -> String {
    let thresh_db = cfg.threshold_db.clamp(-50.0, -10.0);
    let thresh_lin = db_to_linear(thresh_db).clamp(0.001, 0.5);
    let duck_abs = cfg.duck_db.abs().clamp(2.0, 24.0);
    // Map desired dB attenuation (2..24 dB) to a smooth sidechain compression ratio (2..16).
    let ratio = (1.5 + duck_abs * 0.6).clamp(2.0, 16.0);
    let attack = cfg.attack_ms.clamp(5.0, 300.0);
    let release = cfg.release_ms.clamp(50.0, 1500.0);
    format!(
        "sidechaincompress=threshold={:.5}:ratio={:.2}:attack={:.1}:release={:.1}:makeup=1",
        thresh_lin, ratio, attack, release
    )
}

/// Pure-Rust Voice Activity Detection (VAD) from mono f32 PCM samples.
/// Uses short-time RMS energy (dBFS) with hangover smoothing and minimum segment filtering.
pub fn detect_voice_activity_from_pcm(
    samples: &[f32],
    sample_rate: u32,
    threshold_db: f64,
) -> VoiceActivityReport {
    let sr = sample_rate.max(8000) as f64;
    let total_duration = (samples.len() as f64) / sr;
    if samples.is_empty() {
        return VoiceActivityReport {
            total_duration: 0.0,
            speech_duration: 0.0,
            speech_ratio: 0.0,
            segments: vec![],
            recommended_duck_db: -10.0,
        };
    }

    // 30 ms analysis window, 15 ms hop
    let win_len = ((sr * 0.030).round() as usize).max(1);
    let hop_len = ((sr * 0.015).round() as usize).max(1);
    let thresh = threshold_db.clamp(-55.0, -8.0);
    let hangover_frames: usize = 12; // ~180 ms hangover to avoid chopping word tails

    let mut frame_db: Vec<f64> = Vec::new();
    let mut frame_active: Vec<bool> = Vec::new();
    let mut hangover = 0usize;

    let mut pos = 0usize;
    while pos + win_len <= samples.len() {
        let slice = &samples[pos..pos + win_len];
        let mut sum_sq = 0.0f64;
        for &s in slice {
            let v = s as f64;
            sum_sq += v * v;
        }
        let rms = (sum_sq / (win_len as f64)).sqrt();
        let db = if rms > 1e-9 { 20.0 * rms.log10() } else { -96.0 };
        frame_db.push(db);

        if db >= thresh {
            hangover = hangover_frames;
            frame_active.push(true);
        } else if hangover > 0 {
            hangover -= 1;
            frame_active.push(true);
        } else {
            frame_active.push(false);
        }
        pos += hop_len;
    }

    let hop_sec = (hop_len as f64) / sr;
    let mut raw_segments: Vec<VoiceSegment> = Vec::new();
    let mut seg_start: Option<usize> = None;

    for (i, &active) in frame_active.iter().enumerate() {
        if active && seg_start.is_none() {
            seg_start = Some(i);
        } else if !active {
            if let Some(s_idx) = seg_start.take() {
                push_segment(&mut raw_segments, s_idx, i, hop_sec, &frame_db, total_duration);
            }
        }
    }
    if let Some(s_idx) = seg_start.take() {
        push_segment(
            &mut raw_segments,
            s_idx,
            frame_active.len(),
            hop_sec,
            &frame_db,
            total_duration,
        );
    }

    // Merge segments separated by < 0.25s and drop micro-blips < 0.15s
    let mut merged: Vec<VoiceSegment> = Vec::new();
    for seg in raw_segments {
        if seg.duration < 0.15 {
            continue;
        }
        if let Some(last) = merged.last_mut() {
            if seg.start - last.end <= 0.25 {
                let new_end = seg.end;
                let w1 = last.duration;
                let w2 = seg.duration;
                last.avg_db = ((last.avg_db * w1 + seg.avg_db * w2) / (w1 + w2) * 10.0).round() / 10.0;
                last.peak_db = last.peak_db.max(seg.peak_db);
                last.end = new_end;
                last.duration = ((last.end - last.start) * 100.0).round() / 100.0;
                continue;
            }
        }
        merged.push(seg);
    }

    let speech_duration: f64 = merged.iter().map(|s| s.duration).sum();
    let speech_ratio = if total_duration > 0.0 {
        (speech_duration / total_duration).clamp(0.0, 1.0)
    } else {
        0.0
    };

    // Recommend slightly stronger ducking when speech is dense
    let recommended_duck_db = if speech_ratio > 0.65 {
        -12.0
    } else if speech_ratio > 0.3 {
        -10.0
    } else {
        -8.0
    };

    VoiceActivityReport {
        total_duration: (total_duration * 100.0).round() / 100.0,
        speech_duration: (speech_duration * 100.0).round() / 100.0,
        speech_ratio: (speech_ratio * 1000.0).round() / 1000.0,
        segments: merged,
        recommended_duck_db,
    }
}

fn push_segment(
    out: &mut Vec<VoiceSegment>,
    s_idx: usize,
    e_idx: usize,
    hop_sec: f64,
    frame_db: &[f64],
    total_duration: f64,
) {
    let start = (s_idx as f64 * hop_sec).clamp(0.0, total_duration);
    let end = (e_idx as f64 * hop_sec).clamp(start, total_duration);
    let duration = end - start;
    let slice = &frame_db[s_idx.min(frame_db.len())..e_idx.min(frame_db.len())];
    let avg_db = if slice.is_empty() {
        -40.0
    } else {
        slice.iter().sum::<f64>() / (slice.len() as f64)
    };
    let peak_db = slice
        .iter()
        .copied()
        .fold(-96.0_f64, |acc, v| acc.max(v));

    out.push(VoiceSegment {
        start: (start * 100.0).round() / 100.0,
        end: (end * 100.0).round() / 100.0,
        duration: (duration * 100.0).round() / 100.0,
        avg_db: (avg_db * 10.0).round() / 10.0,
        peak_db: (peak_db * 10.0).round() / 10.0,
    });
}

/// Decodes audio from any media file to 16kHz mono f32 PCM via bundled FFmpeg and runs VAD.
pub fn analyze_voice_activity(
    app: &AppHandle,
    media_path: &str,
    threshold_db: f64,
) -> Result<VoiceActivityReport, String> {
    let ffmpeg = resolve_binary(app, "ffmpeg");
    let mut cmd = Command::new(&ffmpeg);
    hide_window(&mut cmd);
    cmd.args([
        "-v",
        "error",
        "-i",
        media_path,
        "-vn",
        "-ac",
        "1",
        "-ar",
        "16000",
        "-f",
        "f32le",
        "-",
    ]);

    let out = cmd
        .output()
        .map_err(|e| format!("Gagal menjalankan FFmpeg untuk VAD: {}", e))?;
    if !out.status.success() && out.stdout.is_empty() {
        let err = String::from_utf8_lossy(&out.stderr);
        return Err(format!("Media tidak memiliki stream audio atau gagal didecode: {}", err.trim()));
    }

    let bytes = out.stdout;
    let mut samples = Vec::with_capacity(bytes.len() / 4);
    for chunk in bytes.chunks_exact(4) {
        samples.push(f32::from_le_bytes([chunk[0], chunk[1], chunk[2], chunk[3]]));
    }

    Ok(detect_voice_activity_from_pcm(&samples, 16000, threshold_db))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_vad_detects_speech_bursts() {
        let sr = 16000u32;
        let total = (sr * 4) as usize; // 4 seconds
        let mut samples = vec![0.0f32; total];
        // Insert 1.5s tone from t=1.0s to t=2.5s at ~-12 dBFS (amp ~0.25)
        for i in (sr as usize)..((sr as f64 * 2.5) as usize) {
            let t = i as f32 / sr as f32;
            samples[i] = 0.25 * (2.0 * std::f32::consts::PI * 440.0 * t).sin();
        }
        let report = detect_voice_activity_from_pcm(&samples, sr, -32.0);
        assert_eq!(report.segments.len(), 1);
        let seg = &report.segments[0];
        assert!(seg.start >= 0.9 && seg.start <= 1.1, "start={}", seg.start);
        assert!(seg.end >= 2.4 && seg.end <= 2.8, "end={}", seg.end);
        assert!(report.speech_ratio > 0.3 && report.speech_ratio < 0.5);
    }

    #[test]
    fn test_ducking_filter_generation() {
        let cfg = AudioDuckingConfig {
            enabled: true,
            duck_db: -10.0,
            threshold_db: -32.0,
            attack_ms: 40.0,
            release_ms: 350.0,
        };
        let expr = build_sidechain_filter_expr(&cfg);
        assert!(expr.starts_with("sidechaincompress="));
        assert!(expr.contains("attack=40.0"));
        assert!(expr.contains("release=350.0"));
    }
}
