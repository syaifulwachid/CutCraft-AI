use crate::cursor_tracker::CursorSample;
use serde::{Deserialize, Serialize};
use tauri::AppHandle;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HighlightBoxSuggestion {
    pub x: f64,
    pub y: f64,
    pub w: f64,
    pub h: f64,
    pub label: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TutorialStep {
    pub id: String,
    pub index: usize,
    pub title: String,
    pub start_time: f64,
    pub end_time: f64,
    pub duration: f64,
    pub focus_x: f64,
    pub focus_y: f64,
    pub click_count: usize,
    pub suggested_zoom_scale: f64,
    pub suggested_highlight_box: Option<HighlightBoxSuggestion>,
    pub suggested_annotation: String,
    pub source: String, // "cursor_telemetry" | "visual_scene_fallback"
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct IdlePacingRegion {
    pub start: f64,
    pub end: f64,
    pub duration: f64,
    pub recommended_speed: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TutorialAnalysisReport {
    pub source_mode: String, // "cursor_telemetry" | "visual_scene_fallback"
    pub note: String,
    pub total_duration: f64,
    pub total_clicks: usize,
    pub steps: Vec<TutorialStep>,
    pub idle_regions: Vec<IdlePacingRegion>,
}

fn describe_screen_zone(x: f64, y: f64) -> &'static str {
    let horiz = if x < 0.33 {
        "Kiri"
    } else if x > 0.67 {
        "Kanan"
    } else {
        "Tengah"
    };
    let vert = if y < 0.30 {
        "Atas"
    } else if y > 0.72 {
        "Bawah"
    } else {
        ""
    };
    match (horiz, vert) {
        ("Tengah", "") => "Area Tengah",
        ("Kiri", "Atas") => "Menu Kiri Atas",
        ("Kanan", "Atas") => "Toolbar Kanan Atas",
        ("Kiri", "Bawah") => "Panel Kiri Bawah",
        ("Kanan", "Bawah") => "Panel Kanan Bawah",
        ("Kiri", "") => "Sidebar Kiri",
        ("Kanan", "") => "Panel Kanan",
        ("Tengah", "Atas") => "Header Atas",
        ("Tengah", "Bawah") => "Bar Bawah",
        _ => "Area Kerja",
    }
}

/// Pure-Rust tutorial intelligence analysis driven by 60Hz cursor telemetry.
pub fn analyze_tutorial_from_telemetry(
    samples: &[CursorSample],
    total_duration: f64,
) -> TutorialAnalysisReport {
    let dur = total_duration.max(0.1);
    if samples.is_empty() {
        return TutorialAnalysisReport {
            source_mode: "cursor_telemetry".to_string(),
            note: "Tidak ada sampel telemetri kursor.".to_string(),
            total_duration: (dur * 100.0).round() / 100.0,
            total_clicks: 0,
            steps: vec![],
            idle_regions: vec![],
        };
    }

    let clicks: Vec<&CursorSample> = samples.iter().filter(|s| s.clicked).collect();
    let total_clicks = clicks.len();

    // 1. Cluster clicks into Tutorial Steps
    // Split a new step if time gap > 2.2s OR spatial jump > 0.28 normalized distance
    let mut clusters: Vec<Vec<&CursorSample>> = Vec::new();
    for c in &clicks {
        if let Some(last_cluster) = clusters.last_mut() {
            if let Some(prev) = last_cluster.last() {
                let dt = c.time - prev.time;
                let dist = ((c.x - prev.x).powi(2) + (c.y - prev.y).powi(2)).sqrt();
                if dt <= 2.2 && dist <= 0.28 {
                    last_cluster.push(c);
                    continue;
                }
            }
        }
        clusters.push(vec![c]);
    }

    let mut steps: Vec<TutorialStep> = Vec::new();
    for (idx, cluster) in clusters.iter().enumerate() {
        let first_t = cluster.first().map(|s| s.time).unwrap_or(0.0);
        let last_t = cluster.last().map(|s| s.time).unwrap_or(first_t);
        let start_time = (first_t - 0.45).max(0.0);
        let end_time = (last_t + 1.45).min(dur).max(start_time + 1.2).min(dur);
        let step_dur = (end_time - start_time).max(0.5);

        let mut min_x = 1.0f64;
        let mut max_x = 0.0f64;
        let mut min_y = 1.0f64;
        let mut max_y = 0.0f64;
        let mut sum_x = 0.0f64;
        let mut sum_y = 0.0f64;
        for s in cluster {
            min_x = min_x.min(s.x);
            max_x = max_x.max(s.x);
            min_y = min_y.min(s.y);
            max_y = max_y.max(s.y);
            sum_x += s.x;
            sum_y += s.y;
        }
        let n = cluster.len().max(1) as f64;
        let cx = (sum_x / n).clamp(0.08, 0.92);
        let cy = (sum_y / n).clamp(0.08, 0.92);
        let span_x = (max_x - min_x).abs();
        let span_y = (max_y - min_y).abs();

        // Tighter cluster = stronger zoom
        let zoom_scale = if span_x < 0.08 && span_y < 0.08 {
            2.0
        } else if span_x < 0.18 && span_y < 0.18 {
            1.75
        } else {
            1.5
        };

        let box_w = (span_x + 0.14).clamp(0.14, 0.36);
        let box_h = (span_y + 0.10).clamp(0.10, 0.26);
        let zone = describe_screen_zone(cx, cy);
        let step_num = idx + 1;
        let title = format!("Langkah {}: {}", step_num, zone);
        let annotation = if cluster.len() > 1 {
            format!("Langkah {} • {} ({} klik)", step_num, zone, cluster.len())
        } else {
            format!("Langkah {} • Klik {}", step_num, zone)
        };

        steps.push(TutorialStep {
            id: format!("tstep-{}", step_num),
            index: step_num,
            title,
            start_time: (start_time * 100.0).round() / 100.0,
            end_time: (end_time * 100.0).round() / 100.0,
            duration: (step_dur * 100.0).round() / 100.0,
            focus_x: (cx * 1000.0).round() / 1000.0,
            focus_y: (cy * 1000.0).round() / 1000.0,
            click_count: cluster.len(),
            suggested_zoom_scale: zoom_scale,
            suggested_highlight_box: Some(HighlightBoxSuggestion {
                x: (cx * 1000.0).round() / 1000.0,
                y: (cy * 1000.0).round() / 1000.0,
                w: (box_w * 1000.0).round() / 1000.0,
                h: (box_h * 1000.0).round() / 1000.0,
                label: format!("Langkah {}", step_num),
            }),
            suggested_annotation: annotation,
            source: "cursor_telemetry".to_string(),
        });
    }

    // 2. Detect Idle Pacing Regions (>= 3.0s with zero clicks and minimal cursor movement)
    let mut idle_regions: Vec<IdlePacingRegion> = Vec::new();
    let mut idle_start: Option<f64> = None;
    let mut anchor_x = samples[0].x;
    let mut anchor_y = samples[0].y;
    let mut last_t = samples[0].time;

    for s in samples.iter().skip(1) {
        let moved = ((s.x - anchor_x).powi(2) + (s.y - anchor_y).powi(2)).sqrt();
        let dt_gap = s.time - last_t;
        if s.clicked || moved > 0.035 {
            // Check if previous stretch (either tracked idle or sparse telemetry gap) was idle >= 3.0s
            if let Some(st) = idle_start.take() {
                let d = s.time - st;
                if d >= 3.0 {
                    push_idle(&mut idle_regions, st, s.time);
                }
            } else if dt_gap >= 3.0 {
                // Sparse samples (because cursor didn't move enough to emit samples)
                push_idle(&mut idle_regions, last_t, s.time);
            }
            anchor_x = s.x;
            anchor_y = s.y;
        } else if idle_start.is_none() {
            idle_start = Some(last_t);
        }
        last_t = s.time;
    }
    if let Some(st) = idle_start {
        let end_t = last_t.max(dur);
        if end_t - st >= 3.0 {
            push_idle(&mut idle_regions, st, end_t);
        }
    }

    TutorialAnalysisReport {
        source_mode: "cursor_telemetry".to_string(),
        note: format!(
            "Analisis berbasis telemetri kursor native ({} sampel, {} klik) -> {} langkah tutorial & {} jeda idle terdeteksi.",
            samples.len(),
            total_clicks,
            steps.len(),
            idle_regions.len()
        ),
        total_duration: (dur * 100.0).round() / 100.0,
        total_clicks,
        steps,
        idle_regions,
    }
}

fn push_idle(out: &mut Vec<IdlePacingRegion>, raw_start: f64, raw_end: f64) {
    // Leave a 0.35s buffer at both ends so clicks aren't rushed
    let start = (raw_start + 0.35).max(0.0);
    let end = (raw_end - 0.35).max(start);
    let duration = end - start;
    if duration >= 2.2 {
        let recommended_speed = if duration >= 6.0 { 2.5 } else { 2.0 };
        out.push(IdlePacingRegion {
            start: (start * 100.0).round() / 100.0,
            end: (end * 100.0).round() / 100.0,
            duration: (duration * 100.0).round() / 100.0,
            recommended_speed,
        });
    }
}

/// Entrypoint for Tauri command: uses cursor telemetry if present, otherwise falls back to visual scene detection.
pub fn analyze_tutorial_intelligence(
    app: &AppHandle,
    media_path: &str,
    total_duration: f64,
    cursor_events: &[CursorSample],
) -> Result<TutorialAnalysisReport, String> {
    if !cursor_events.is_empty() {
        return Ok(analyze_tutorial_from_telemetry(cursor_events, total_duration));
    }

    // Visual fallback via local FFmpeg scene detection
    let scenes = crate::smart_edit::detect_scenes(app, media_path, total_duration, 0.22)?;
    let steps: Vec<TutorialStep> = scenes
        .into_iter()
        .enumerate()
        .map(|(i, sc)| {
            let num = i + 1;
            TutorialStep {
                id: format!("vstep-{}", num),
                index: num,
                title: format!("Bagian {}: Perubahan Layar", num),
                start_time: sc.start,
                end_time: sc.end,
                duration: sc.duration,
                focus_x: 0.5,
                focus_y: 0.5,
                click_count: 0,
                suggested_zoom_scale: 1.35,
                suggested_highlight_box: None,
                suggested_annotation: format!("Bab {}", num),
                source: "visual_scene_fallback".to_string(),
            }
        })
        .collect();

    Ok(TutorialAnalysisReport {
        source_mode: "visual_scene_fallback".to_string(),
        note: "Telemetri kursor tidak tersedia pada video ini; menggunakan visual scene fallback untuk segmentasi bab (klik individual tidak dideteksi tanpa telemetri).".to_string(),
        total_duration: (total_duration * 100.0).round() / 100.0,
        total_clicks: 0,
        steps,
        idle_regions: vec![],
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_tutorial_steps_from_cursor_telemetry() {
        let samples = vec![
            CursorSample { time: 0.2, x: 0.15, y: 0.15, clicked: false, button: "".into() },
            CursorSample { time: 1.0, x: 0.16, y: 0.16, clicked: true, button: "left".into() },
            CursorSample { time: 1.4, x: 0.18, y: 0.17, clicked: true, button: "left".into() },
            // 4.6s idle pause at (0.18, 0.17)
            CursorSample { time: 6.0, x: 0.18, y: 0.17, clicked: false, button: "".into() },
            // Jump to bottom-right and click
            CursorSample { time: 6.5, x: 0.82, y: 0.80, clicked: true, button: "left".into() },
            CursorSample { time: 8.0, x: 0.82, y: 0.80, clicked: false, button: "".into() },
        ];
        let report = analyze_tutorial_from_telemetry(&samples, 9.0);
        assert_eq!(report.source_mode, "cursor_telemetry");
        assert_eq!(report.total_clicks, 3);
        assert_eq!(report.steps.len(), 2);
        assert_eq!(report.steps[0].click_count, 2);
        assert!(report.steps[0].suggested_highlight_box.is_some());
        assert_eq!(report.steps[1].click_count, 1);
        assert!(report.steps[1].focus_x > 0.75);
        assert_eq!(report.idle_regions.len(), 1);
        assert!(report.idle_regions[0].duration >= 3.0);
    }

    #[test]
    fn test_empty_telemetry_returns_empty_steps() {
        let report = analyze_tutorial_from_telemetry(&[], 10.0);
        assert_eq!(report.steps.len(), 0);
        assert_eq!(report.idle_regions.len(), 0);
    }
}
