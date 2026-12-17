//! Versioned Edit Plan schema and industry-standard timeline interoperability exporters
//! (CMX 3600 EDL and OpenTimelineIO .otio JSON) — 100% clean-room & backward-compatible.

use crate::project::Project;
use serde::{Deserialize, Serialize};
use std::fs;

fn d_plan_ver() -> u32 {
    1
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ScoringWeights {
    pub motion: f64,
    pub visual_quality: f64,
    pub beat_match: f64,
    pub scene_duration: f64,
    pub uniqueness: f64,
}

impl Default for ScoringWeights {
    fn default() -> Self {
        Self {
            motion: 0.25,
            visual_quality: 0.25,
            beat_match: 0.20,
            scene_duration: 0.15,
            uniqueness: 0.15,
        }
    }
}

impl ScoringWeights {
    pub fn normalized(&self) -> Self {
        let m = self.motion.max(0.0);
        let v = self.visual_quality.max(0.0);
        let b = self.beat_match.max(0.0);
        let d = self.scene_duration.max(0.0);
        let u = self.uniqueness.max(0.0);
        let sum = m + v + b + d + u;
        if sum <= 1e-6 {
            return Self::default();
        }
        Self {
            motion: m / sum,
            visual_quality: v / sum,
            beat_match: b / sum,
            scene_duration: d / sum,
            uniqueness: u / sum,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct EditPlanSegment {
    pub id: String,
    pub asset_id: String,
    pub asset_name: String,
    pub source_start: f64,
    pub source_end: f64,
    pub timeline_start: f64,
    pub duration: f64,
    pub score: f64,
    pub motion_score: f64,
    pub visual_score: f64,
    pub beat_score: f64,
    pub duration_score: f64,
    pub uniqueness_score: f64,
    pub transition: String, // "cut" | "beat-cut" | "dissolve"
    pub beat_aligned: bool,
    pub accepted: bool,
    pub reason: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct EditPlan {
    pub id: String,
    #[serde(default = "d_plan_ver")]
    pub schema_version: u32,
    pub name: String,
    pub preset: String, // "dynamic-montage" | "tutorial-tight" | "cinematic-slow" | "shorts-punchy"
    pub created_at: String,
    pub target_duration_sec: f64,
    pub bpm: f64,
    pub beat_times: Vec<f64>,
    pub scene_count: usize,
    pub weights: ScoringWeights,
    pub segments: Vec<EditPlanSegment>,
}

fn sec_to_smpte(sec: f64, fps: f64) -> String {
    let f_rate = fps.round().max(1.0) as u64;
    let total_frames = (sec.max(0.0) * f_rate as f64).round() as u64;
    let frames = total_frames % f_rate;
    let total_sec = total_frames / f_rate;
    let s = total_sec % 60;
    let m = (total_sec / 60) % 60;
    let h = total_sec / 3600;
    format!("{:02}:{:02}:{:02}:{:02}", h, m, s, frames)
}

/// Builds a CMX 3600 Edit Decision List (.edl) string for DaVinci Resolve / Premiere Pro interop.
pub fn build_cmx3600_edl(project: &Project) -> String {
    let mut out = String::new();
    let title = project.name.to_uppercase();
    out.push_str(&format!("TITLE: {}\nFCM: NON-DROP FRAME\n\n", title));

    let mut vclips: Vec<_> = project
        .clips
        .iter()
        .filter(|c| c.kind == "video" || c.kind == "broll")
        .collect();
    vclips.sort_by(|a, b| {
        a.start_time
            .partial_cmp(&b.start_time)
            .unwrap_or(std::cmp::Ordering::Equal)
    });

    let fps = if project.fps > 1.0 { project.fps } else { 30.0 };
    for (idx, c) in vclips.iter().enumerate() {
        let reel = format!("AX{:03}", (idx + 1).min(999));
        let src_in = sec_to_smpte(c.source_start, fps);
        let src_out = sec_to_smpte(c.source_end, fps);
        let rec_in = sec_to_smpte(c.start_time, fps);
        let rec_out = sec_to_smpte(c.end_time(), fps);
        out.push_str(&format!(
            "{:03}  {:<8} V     C        {} {} {} {}\n",
            idx + 1,
            reel,
            src_in,
            src_out,
            rec_in,
            rec_out
        ));
        out.push_str(&format!("* FROM CLIP NAME: {}\n\n", c.name));
    }
    out
}

pub fn export_cmx3600_edl(project: &Project, output_path: &str) -> Result<String, String> {
    let edl = build_cmx3600_edl(project);
    fs::write(output_path, edl).map_err(|e| format!("Gagal menyimpan EDL: {}", e))?;
    Ok(output_path.to_string())
}

/// Builds an OpenTimelineIO (.otio) JSON document for non-destructive NLE interchange.
pub fn build_otio_json(project: &Project) -> serde_json::Value {
    let fps = if project.fps > 1.0 { project.fps } else { 30.0 };
    let mut tracks_json = Vec::new();

    for tr in &project.tracks {
        if tr.kind == "zoom" || tr.kind == "overlay" {
            continue;
        }
        let otio_kind = if tr.kind == "video" || tr.kind == "broll" {
            "Video"
        } else {
            "Audio"
        };
        let mut lane_clips: Vec<_> = project
            .clips
            .iter()
            .filter(|c| c.track_id == tr.id)
            .collect();
        lane_clips.sort_by(|a, b| {
            a.start_time
                .partial_cmp(&b.start_time)
                .unwrap_or(std::cmp::Ordering::Equal)
        });

        let mut children = Vec::new();
        let mut cursor = 0.0f64;
        for c in lane_clips {
            if c.start_time > cursor + 0.02 {
                let gap = c.start_time - cursor;
                children.push(serde_json::json!({
                    "OTIO_SCHEMA": "Gap.1",
                    "name": "",
                    "source_range": {
                        "OTIO_SCHEMA": "TimeRange.1",
                        "start_time": { "OTIO_SCHEMA": "RationalTime.1", "value": 0.0, "rate": fps },
                        "duration": { "OTIO_SCHEMA": "RationalTime.1", "value": (gap * fps).round(), "rate": fps }
                    }
                }));
            }
            let asset_path = c
                .asset_id
                .as_ref()
                .and_then(|aid| project.assets.iter().find(|a| &a.id == aid))
                .map(|a| a.path.clone())
                .unwrap_or_default();
            let dur = (c.source_end - c.source_start).max(0.05);
            children.push(serde_json::json!({
                "OTIO_SCHEMA": "Clip.2",
                "name": c.name,
                "media_reference": {
                    "OTIO_SCHEMA": "ExternalReference.1",
                    "target_url": asset_path
                },
                "source_range": {
                    "OTIO_SCHEMA": "TimeRange.1",
                    "start_time": { "OTIO_SCHEMA": "RationalTime.1", "value": (c.source_start * fps).round(), "rate": fps },
                    "duration": { "OTIO_SCHEMA": "RationalTime.1", "value": (dur * fps).round(), "rate": fps }
                }
            }));
            cursor = c.end_time();
        }

        tracks_json.push(serde_json::json!({
            "OTIO_SCHEMA": "Track.1",
            "name": tr.name,
            "kind": otio_kind,
            "children": children
        }));
    }

    serde_json::json!({
        "OTIO_SCHEMA": "Timeline.1",
        "name": project.name,
        "global_start_time": { "OTIO_SCHEMA": "RationalTime.1", "value": 0.0, "rate": fps },
        "tracks": {
            "OTIO_SCHEMA": "Stack.1",
            "name": "tracks",
            "children": tracks_json
        }
    })
}

pub fn export_otio_json(project: &Project, output_path: &str) -> Result<String, String> {
    let val = build_otio_json(project);
    let pretty = serde_json::to_string_pretty(&val).map_err(|e| e.to_string())?;
    fs::write(output_path, pretty).map_err(|e| format!("Gagal menyimpan OTIO: {}", e))?;
    Ok(output_path.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::project::{CanvasFrame, Clip, CursorConfig, StyleGuide, Track};

    fn sample_project() -> Project {
        Project {
            id: "p1".into(),
            schema_version: 2,
            name: "Demo Interop".into(),
            width: 1920,
            height: 1080,
            fps: 30.0,
            assets: vec![],
            tracks: vec![Track {
                id: "track-video".into(),
                name: "V1".into(),
                kind: "video".into(),
                muted: false,
                locked: false,
                visible: true,
            }],
            clips: vec![Clip {
                id: "c1".into(),
                asset_id: None,
                name: "Opening Shot".into(),
                track_id: "track-video".into(),
                kind: "video".into(),
                start_time: 0.0,
                source_start: 1.0,
                source_end: 5.0,
                volume: 1.0,
                muted: false,
                speed: 1.0,
                opacity: 1.0,
                color_key_enabled: false,
                color_key_color: None,
                color_key_similarity: None,
                color_key_blend: None,
                rotoscope_enabled: false,
                gaze_correction_enabled: false,
                overlay_text: None,
                overlay_subtitle: None,
                overlay_style: None,
                overlay_position: None,
                overlay_x: None,
                overlay_y: None,
                overlay_w: None,
                overlay_h: None,
                overlay_scale: None,
                overlay_rotation: None,
                overlay_color: None,
                overlay_font_size: None,
                rendered_overlay_path: None,
                zoom_scale: None,
                zoom_x: None,
                zoom_y: None,
                zoom_ease_sec: None,
                zoom_follow_cursor: None,
                color: "#3b82f6".into(),
                zoom_keyframes: vec![],
            }],
            markers: vec![],
            storyboard: vec![],
            style_guide: StyleGuide::default(),
            canvas_frame: CanvasFrame::default(),
            cursor_config: CursorConfig::default(),
            cut_regions: vec![],
            speed_regions: vec![],
            edit_plans: vec![],
            audio_ducking: Default::default(),
        }
    }

    #[test]
    fn edl_and_otio_generation_valid() {
        let p = sample_project();
        let edl = build_cmx3600_edl(&p);
        assert!(edl.contains("TITLE: DEMO INTEROP"));
        assert!(edl.contains("00:00:01:00 00:00:05:00"));
        assert!(edl.contains("Opening Shot"));

        let otio = build_otio_json(&p);
        assert_eq!(otio["OTIO_SCHEMA"], "Timeline.1");
        assert_eq!(otio["tracks"]["children"][0]["children"][0]["name"], "Opening Shot");
    }

    #[test]
    fn scoring_weights_normalize_to_one() {
        let w = ScoringWeights {
            motion: 2.0,
            visual_quality: 2.0,
            beat_match: 1.0,
            scene_duration: 0.0,
            uniqueness: 0.0,
        }
        .normalized();
        let sum = w.motion + w.visual_quality + w.beat_match + w.scene_duration + w.uniqueness;
        assert!((sum - 1.0).abs() < 1e-6);
        assert!((w.motion - 0.4).abs() < 1e-6);
    }
}
