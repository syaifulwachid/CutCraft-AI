//! Smart Editing Engine (100% Local-First, Deterministic, 0-Token, Clean-Room Rust + FFmpeg)
//! - Scene detection via FFmpeg `select=gt(scene,threshold)` + `showinfo`
//! - Beat & BPM detection via pure-Rust short-time RMS energy flux & adaptive onset peaking
//! - Configurable weighted clip scoring (motion, visual_quality, beat_match, scene_duration, uniqueness)
//! - Non-destructive EditPlan generation (preview & confirm before applying to timeline)

use crate::edit_plan::{EditPlan, EditPlanSegment, ScoringWeights};
use crate::media::resolve_binary;
use crate::project::MediaAsset;
use regex::Regex;
use serde::{Deserialize, Serialize};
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
pub struct SceneSegment {
    pub start: f64,
    pub end: f64,
    pub duration: f64,
    pub energy: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BeatAnalysis {
    pub bpm: f64,
    pub beat_times: Vec<f64>,
    pub energy_curve: Vec<f64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SmartEditRequest {
    pub assets: Vec<MediaAsset>,
    pub audio_path: Option<String>,
    pub preset: String, // "dynamic-montage" | "tutorial-tight" | "cinematic-slow" | "shorts-punchy"
    pub target_duration_sec: f64,
    pub scene_threshold: f64, // 0.15..0.60
    pub beat_sync: bool,
    pub weights: ScoringWeights,
}

/// Pure-Rust beat & tempo (BPM) detector operating on mono float32 PCM samples.
/// Separated from FFmpeg decoding so it can be deterministically unit-tested.
pub fn detect_beats_from_pcm(pcm: &[f32], sample_rate: usize) -> BeatAnalysis {
    if pcm.len() < sample_rate / 4 || sample_rate == 0 {
        return BeatAnalysis {
            bpm: 0.0,
            beat_times: vec![],
            energy_curve: vec![],
        };
    }

    let win = (sample_rate / 50).max(16); // 20ms window
    let hop = (sample_rate / 100).max(8); // 10ms hop (100 frames/sec)
    let hop_sec = hop as f64 / sample_rate as f64;

    let mut energies: Vec<f64> = Vec::new();
    let mut i = 0usize;
    while i + win <= pcm.len() {
        let mut sum_sq = 0.0f64;
        for &s in &pcm[i..i + win] {
            let v = s as f64;
            sum_sq += v * v;
        }
        energies.push((sum_sq / win as f64).sqrt());
        i += hop;
    }

    if energies.len() < 8 {
        return BeatAnalysis {
            bpm: 0.0,
            beat_times: vec![],
            energy_curve: energies,
        };
    }

    // Half-wave rectified first-order energy onset flux
    let mut flux = vec![0.0f64; energies.len()];
    for k in 1..energies.len() {
        let d = energies[k] - energies[k - 1];
        flux[k] = if d > 0.0 { d } else { 0.0 };
    }

    // Adaptive moving-window peak picking
    let radius = 18usize; // +/- 180ms
    let min_gap = 22usize; // 220ms minimum inter-beat interval (~270 BPM ceiling)
    let mut beat_times: Vec<f64> = Vec::new();
    let mut last_peak: Option<usize> = None;

    for k in 2..flux.len().saturating_sub(2) {
        let v = flux[k];
        if v <= 0.008 {
            continue;
        }
        // Local maximum check
        if v < flux[k - 1] || v < flux[k + 1] {
            continue;
        }
        let a = k.saturating_sub(radius);
        let b = (k + radius).min(flux.len() - 1);
        let slice = &flux[a..=b];
        let mean = slice.iter().sum::<f64>() / slice.len() as f64;
        let var = slice.iter().map(|x| (x - mean) * (x - mean)).sum::<f64>() / slice.len() as f64;
        let std = var.sqrt();
        let thresh = mean + 1.35 * std + 0.005;

        if v > thresh {
            if let Some(lp) = last_peak {
                if k - lp < min_gap {
                    continue;
                }
            }
            last_peak = Some(k);
            beat_times.push((k as f64 * hop_sec * 1000.0).round() / 1000.0);
        }
    }

    // Estimate tempo (BPM) via median inter-beat interval folded into [70..170] BPM
    let mut bpm = 0.0f64;
    if beat_times.len() >= 3 {
        let mut intervals: Vec<f64> = beat_times
            .windows(2)
            .map(|w| w[1] - w[0])
            .filter(|&dt| dt >= 0.22 && dt <= 2.0)
            .collect();
        if !intervals.is_empty() {
            intervals.sort_by(|a, b| a.partial_cmp(b).unwrap_or(std::cmp::Ordering::Equal));
            let median_dt = intervals[intervals.len() / 2];
            if median_dt > 0.01 {
                let mut est = 60.0 / median_dt;
                while est < 70.0 {
                    est *= 2.0;
                }
                while est > 170.0 {
                    est /= 2.0;
                }
                bpm = (est * 10.0).round() / 10.0;
            }
        }
    }

    // Downsample energy curve to <= 120 points for lightweight UI visualization
    let step = (energies.len() / 120).max(1);
    let max_e = energies.iter().cloned().fold(0.0001f64, f64::max);
    let energy_curve: Vec<f64> = energies
        .chunks(step)
        .map(|c| (c.iter().sum::<f64>() / c.len() as f64 / max_e).clamp(0.0, 1.0))
        .collect();

    BeatAnalysis {
        bpm,
        beat_times,
        energy_curve,
    }
}

/// Decodes audio from any video/audio file to mono 16kHz f32le PCM via bundled FFmpeg and detects beats/BPM.
pub fn detect_beats(app: &AppHandle, media_path: &str) -> Result<BeatAnalysis, String> {
    let ffmpeg = resolve_binary(app, "ffmpeg");
    let mut cmd = Command::new(&ffmpeg);
    hide_window(&mut cmd);
    let out = cmd
        .args([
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
            "-t",
            "180",
            "-",
        ])
        .output()
        .map_err(|e| format!("Gagal menjalankan FFmpeg beat detector: {}", e))?;

    if !out.status.success() || out.stdout.len() < 4096 {
        return Ok(BeatAnalysis {
            bpm: 0.0,
            beat_times: vec![],
            energy_curve: vec![],
        });
    }

    let mut pcm = Vec::with_capacity(out.stdout.len() / 4);
    for chunk in out.stdout.chunks_exact(4) {
        pcm.push(f32::from_le_bytes([chunk[0], chunk[1], chunk[2], chunk[3]]));
    }

    Ok(detect_beats_from_pcm(&pcm, 16000))
}

/// Detects scene cut timestamps using FFmpeg `select=gt(scene,threshold)` and splits the video into segments.
pub fn detect_scenes(
    app: &AppHandle,
    video_path: &str,
    duration: f64,
    threshold: f64,
) -> Result<Vec<SceneSegment>, String> {
    let ffmpeg = resolve_binary(app, "ffmpeg");
    let th = threshold.clamp(0.10, 0.70);
    let vf = format!("select='gt(scene,{:.2})',showinfo", th);

    let mut cmd = Command::new(&ffmpeg);
    hide_window(&mut cmd);
    let out = cmd
        .args(["-i", video_path, "-vf", &vf, "-vsync", "vfr", "-f", "null", "-"])
        .output()
        .map_err(|e| format!("Gagal menjalankan FFmpeg scene detection: {}", e))?;

    let stderr = String::from_utf8_lossy(&out.stderr);
    let re_pts = Regex::new(r"pts_time:([0-9.]+)").unwrap();

    let mut cuts: Vec<f64> = vec![0.0];
    for cap in re_pts.captures_iter(&stderr) {
        if let Ok(t) = cap[1].parse::<f64>() {
            if t > 0.35 && t < duration - 0.35 {
                if cuts.last().map(|&prev| t - prev >= 0.45).unwrap_or(true) {
                    cuts.push(t);
                }
            }
        }
    }
    cuts.push(duration.max(0.5));

    // If a single long video has no hard scene cuts (e.g. continuous screen tutorial),
    // partition it into rhythmic candidate windows so Smart Scoring still has rich choices.
    if cuts.len() <= 2 && duration > 6.0 {
        cuts.clear();
        let step = (duration / 6.0).clamp(2.5, 5.0);
        let mut t = 0.0;
        while t < duration - 0.8 {
            cuts.push(t);
            t += step;
        }
        cuts.push(duration);
    }

    let mut segments = Vec::new();
    for (idx, w) in cuts.windows(2).enumerate() {
        let a = w[0];
        let b = w[1];
        let dur = (b - a).max(0.2);
        // Subtle deterministic energy heuristic based on shot cadence (shorter cuts = higher action density)
        let cadence_energy = (1.0 / (dur / 2.2).max(0.65)).clamp(0.25, 1.0);
        let pos_bonus = if idx == 0 { 0.08 } else { 0.0 };
        segments.push(SceneSegment {
            start: (a * 100.0).round() / 100.0,
            end: (b * 100.0).round() / 100.0,
            duration: (dur * 100.0).round() / 100.0,
            energy: (cadence_energy + pos_bonus).clamp(0.1, 1.0),
        });
    }

    Ok(segments)
}

fn nearest_beat_distance(t: f64, beats: &[f64]) -> f64 {
    if beats.is_empty() {
        return 0.5;
    }
    let mut best = f64::MAX;
    for &b in beats {
        let d = (b - t).abs();
        if d < best {
            best = d;
        }
    }
    best
}

fn snap_duration_to_beats(start_tl: f64, desired_dur: f64, beats: &[f64], min_d: f64, max_d: f64) -> (f64, bool) {
    if beats.is_empty() {
        return (desired_dur.clamp(min_d, max_d), false);
    }
    let target_end = start_tl + desired_dur;
    let mut best_beat: Option<f64> = None;
    let mut best_dist = 0.45f64;
    for &b in beats {
        let d = (b - target_end).abs();
        if d < best_dist && b > start_tl + min_d {
            best_dist = d;
            best_beat = Some(b);
        }
    }
    if let Some(bt) = best_beat {
        let snapped = (bt - start_tl).clamp(min_d, max_d);
        return (snapped, true);
    }
    (desired_dur.clamp(min_d, max_d), false)
}

/// Generates a non-destructive `EditPlan` with configurable weighted clip scoring & optional beat sync.
pub fn generate_smart_edit_plan(
    app: &AppHandle,
    req: &SmartEditRequest,
) -> Result<EditPlan, String> {
    let video_assets: Vec<&MediaAsset> = req
        .assets
        .iter()
        .filter(|a| a.kind == "video" && a.duration > 0.4)
        .collect();
    if video_assets.is_empty() {
        return Err("Tambahkan minimal 1 media video ke proyek sebelum menjalankan Smart Edit.".to_string());
    }

    let weights = req.weights.normalized();
    let (ideal_shot, min_shot, max_shot, default_trans) = match req.preset.as_str() {
        "shorts-punchy" => (1.8f64, 0.9f64, 3.0f64, "beat-cut"),
        "cinematic-slow" => (4.5f64, 2.5f64, 7.5f64, "dissolve"),
        "tutorial-tight" => (3.5f64, 1.5f64, 6.0f64, "cut"),
        _ => (2.6f64, 1.2f64, 4.5f64, "beat-cut"), // dynamic-montage
    };

    // 1. Optional Beat Detection
    let beat_analysis = if req.beat_sync {
        if let Some(ref ap) = req.audio_path {
            detect_beats(app, ap).unwrap_or(BeatAnalysis {
                bpm: 0.0,
                beat_times: vec![],
                energy_curve: vec![],
            })
        } else {
            detect_beats(app, &video_assets[0].path).unwrap_or(BeatAnalysis {
                bpm: 0.0,
                beat_times: vec![],
                energy_curve: vec![],
            })
        }
    } else {
        BeatAnalysis {
            bpm: 0.0,
            beat_times: vec![],
            energy_curve: vec![],
        }
    };

    // 2. Scene Detection & Weighted Scoring across all selected video assets
    struct Candidate {
        asset_id: String,
        asset_name: String,
        src_start: f64,
        src_end: f64,
        motion_score: f64,
        visual_score: f64,
        beat_score: f64,
        duration_score: f64,
        uniqueness_score: f64,
        total_score: f64,
        reason: String,
    }

    let mut candidates: Vec<Candidate> = Vec::new();
    let mut total_scenes = 0usize;

    for (a_idx, asset) in video_assets.iter().enumerate() {
        let scenes = detect_scenes(app, &asset.path, asset.duration, req.scene_threshold)?;
        total_scenes += scenes.len();

        // Visual quality baseline from resolution & FPS
        let pixels = (asset.width as f64) * (asset.height as f64);
        let visual_base = (pixels / (1920.0 * 1080.0)).clamp(0.45, 1.0);
        let fps_bonus = if asset.fps >= 29.0 { 0.08 } else { 0.0 };
        let visual_score = (visual_base * 0.92 + fps_bonus).clamp(0.3, 1.0);

        for (s_idx, sc) in scenes.iter().enumerate() {
            let motion_score = sc.energy;
            let dur_err = ((sc.duration - ideal_shot) / ideal_shot).abs();
            let duration_score = (1.0 - dur_err * 0.55).clamp(0.2, 1.0);

            let beat_score = if !beat_analysis.beat_times.is_empty() {
                let d = nearest_beat_distance(sc.start, &beat_analysis.beat_times);
                (1.0 - (d / 0.5).min(1.0)).clamp(0.2, 1.0)
            } else {
                0.70
            };

            // Reward diversity across assets and non-adjacent scene positions
            let uniqueness_score = if video_assets.len() > 1 {
                (0.78 + 0.22 * (((a_idx + s_idx) % 3) as f64 / 2.0)).clamp(0.5, 1.0)
            } else {
                (0.95 - (s_idx as f64 * 0.04).min(0.35)).clamp(0.5, 1.0)
            };

            let total_score = (motion_score * weights.motion
                + visual_score * weights.visual_quality
                + beat_score * weights.beat_match
                + duration_score * weights.scene_duration
                + uniqueness_score * weights.uniqueness)
                .clamp(0.0, 1.0);

            let reason = if motion_score >= 0.78 {
                "High motion / dynamic cut".to_string()
            } else if beat_score >= 0.8 && !beat_analysis.beat_times.is_empty() {
                "Strong beat alignment".to_string()
            } else if s_idx == 0 {
                "Strong opening shot".to_string()
            } else {
                "Balanced scene pacing".to_string()
            };

            candidates.push(Candidate {
                asset_id: asset.id.clone(),
                asset_name: asset.name.clone(),
                src_start: sc.start,
                src_end: sc.end,
                motion_score,
                visual_score,
                beat_score,
                duration_score,
                uniqueness_score,
                total_score,
                reason,
            });
        }
    }

    // Sort highest-scoring candidates first, pick enough to fill target_duration, then restore narrative flow
    candidates.sort_by(|a, b| {
        b.total_score
            .partial_cmp(&a.total_score)
            .unwrap_or(std::cmp::Ordering::Equal)
    });

    let target_dur = req.target_duration_sec.clamp(4.0, 300.0);
    let mut picked: Vec<Candidate> = Vec::new();
    let mut acc_dur = 0.0f64;

    for c in candidates {
        let seg_len = (c.src_end - c.src_start).clamp(min_shot, max_shot);
        if acc_dur + min_shot > target_dur && !picked.is_empty() {
            break;
        }
        acc_dur += seg_len;
        picked.push(c);
        if acc_dur >= target_dur {
            break;
        }
    }

    // Order chosen clips chronologically per asset for natural storytelling
    picked.sort_by(|a, b| {
        a.asset_id
            .cmp(&b.asset_id)
            .then_with(|| a.src_start.partial_cmp(&b.src_start).unwrap_or(std::cmp::Ordering::Equal))
    });

    // Build timeline placement with optional beat snapping
    let mut segments: Vec<EditPlanSegment> = Vec::new();
    let mut tl_cursor = 0.0f64;
    for c in picked {
        let avail = (c.src_end - c.src_start).max(0.3);
        let desired = avail.min(ideal_shot).clamp(min_shot.min(avail), max_shot);
        let (final_dur, beat_aligned) = if req.beat_sync && !beat_analysis.beat_times.is_empty() {
            snap_duration_to_beats(tl_cursor, desired, &beat_analysis.beat_times, min_shot.min(avail), avail.min(max_shot))
        } else {
            (desired, false)
        };
        let used_end = (c.src_start + final_dur).min(c.src_end);
        let actual_dur = (used_end - c.src_start).max(0.25);

        segments.push(EditPlanSegment {
            id: uuid::Uuid::new_v4().to_string(),
            asset_id: c.asset_id,
            asset_name: c.asset_name,
            source_start: (c.src_start * 100.0).round() / 100.0,
            source_end: (used_end * 100.0).round() / 100.0,
            timeline_start: (tl_cursor * 100.0).round() / 100.0,
            duration: (actual_dur * 100.0).round() / 100.0,
            score: (c.total_score * 100.0).round() / 100.0,
            motion_score: (c.motion_score * 100.0).round() / 100.0,
            visual_score: (c.visual_score * 100.0).round() / 100.0,
            beat_score: (c.beat_score * 100.0).round() / 100.0,
            duration_score: (c.duration_score * 100.0).round() / 100.0,
            uniqueness_score: (c.uniqueness_score * 100.0).round() / 100.0,
            transition: if beat_aligned {
                "beat-cut".to_string()
            } else {
                default_trans.to_string()
            },
            beat_aligned,
            accepted: true,
            reason: c.reason,
        });
        tl_cursor += actual_dur;
    }

    Ok(EditPlan {
        id: uuid::Uuid::new_v4().to_string(),
        schema_version: 1,
        name: format!("Smart Plan ({})", req.preset),
        preset: req.preset.clone(),
        created_at: chrono::Utc::now().to_rfc3339(),
        target_duration_sec: (tl_cursor * 100.0).round() / 100.0,
        bpm: beat_analysis.bpm,
        beat_times: beat_analysis.beat_times,
        scene_count: total_scenes,
        weights,
        segments,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn beat_detector_estimates_120_bpm_click_track() {
        let sr = 16000usize;
        let secs = 6usize;
        let mut pcm = vec![0.0f32; sr * secs];
        // Inject sharp 120 BPM clicks every 0.5s (8000 samples)
        for beat in 0..12 {
            let start = beat * 8000 + 800;
            for k in 0..320 {
                if start + k < pcm.len() {
                    let env = 1.0 - (k as f32 / 320.0);
                    pcm[start + k] = (k as f32 * 0.25).sin() * env * 0.9;
                }
            }
        }
        let res = detect_beats_from_pcm(&pcm, sr);
        assert!(res.beat_times.len() >= 8, "expected >=8 beats, got {}", res.beat_times.len());
        assert!(
            (res.bpm - 120.0).abs() <= 6.0,
            "expected ~120 BPM, got {}",
            res.bpm
        );
    }
}
