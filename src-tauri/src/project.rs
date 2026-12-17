use crate::cursor_tracker::CursorSample;
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StyleGuide {
    pub primary_color: String,
    pub accent_color: String,
    pub text_color: String,
    pub bg_color: String,
    pub font_family: String,
    pub pacing_seconds: f64,
}

impl Default for StyleGuide {
    fn default() -> Self {
        Self {
            primary_color: "#38bdf8".to_string(),
            accent_color: "#8b5cf6".to_string(),
            text_color: "#ffffff".to_string(),
            bg_color: "#0f172a".to_string(),
            font_family: "Inter, system-ui, sans-serif".to_string(),
            pacing_seconds: 3.5,
        }
    }
}

fn d_opacity() -> f64 { 1.0 }
fn d_color() -> String { "#0b0d12".to_string() }
fn d_outline() -> String { "#ffffff".to_string() }
fn d_true() -> bool { true }
fn d_click_bounce() -> f64 { 0.22 }
fn d_ripple_size() -> f64 { 46.0 }
fn d_ripple_duration() -> f64 { 0.45 }
fn d_motion_blur() -> f64 { 0.0 }
fn d_idle_timeout() -> f64 { 2.5 }
fn d_spot_radius() -> f64 { 115.0 }
fn d_spot_dim() -> f64 { 0.45 }
fn d_follow_strength() -> f64 { 0.65 }

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CursorConfig {
    pub enabled: bool,
    pub style: String, // "macos" | "windows" | "pointer" | "ring" | "dot" | "crosshair" | "spotlight"
    pub scale: f64,    // 0.5..3.0
    pub smoothness: f64, // 0.0..1.0
    pub click_ripple: bool,
    pub ripple_color: String,
    pub follow_cursor_on_zoom: bool,
    #[serde(default = "d_opacity")]
    pub opacity: f64,
    #[serde(default = "d_color")]
    pub color: String,
    #[serde(default = "d_outline")]
    pub outline_color: String,
    #[serde(default = "d_true")]
    pub shadow: bool,
    #[serde(default = "d_click_bounce")]
    pub click_bounce: f64,
    #[serde(default = "d_ripple_size")]
    pub ripple_size: f64,
    #[serde(default = "d_ripple_duration")]
    pub ripple_duration: f64,
    #[serde(default = "d_motion_blur")]
    pub motion_blur: f64,
    #[serde(default)]
    pub hide_when_idle: bool,
    #[serde(default = "d_idle_timeout")]
    pub idle_timeout_sec: f64,
    #[serde(default = "d_spot_radius")]
    pub spotlight_radius: f64,
    #[serde(default = "d_spot_dim")]
    pub spotlight_dim: f64,
    #[serde(default = "d_follow_strength")]
    pub zoom_follow_strength: f64,
}

impl Default for CursorConfig {
    fn default() -> Self {
        Self {
            enabled: true,
            style: "macos".to_string(),
            scale: 1.25,
            smoothness: 0.72,
            click_ripple: true,
            ripple_color: "#38bdf8".to_string(),
            follow_cursor_on_zoom: true,
            opacity: d_opacity(),
            color: d_color(),
            outline_color: d_outline(),
            shadow: true,
            click_bounce: d_click_bounce(),
            ripple_size: d_ripple_size(),
            ripple_duration: d_ripple_duration(),
            motion_blur: d_motion_blur(),
            hide_when_idle: false,
            idle_timeout_sec: d_idle_timeout(),
            spotlight_radius: d_spot_radius(),
            spotlight_dim: d_spot_dim(),
            zoom_follow_strength: d_follow_strength(),
        }
    }
}
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MediaAsset {
    pub id: String,
    pub name: String,
    pub path: String,
    pub kind: String, // "video" | "audio" | "image"
    pub duration: f64,
    pub width: u32,
    pub height: u32,
    pub fps: f64,
    pub has_audio: bool,
    pub waveform: Vec<f32>,
    #[serde(default)]
    pub cursor_events: Vec<CursorSample>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ZoomKeyframe {
    pub id: String,
    pub time: f64,  // relative to clip timeline start (seconds)
    pub scale: f64, // 1.0 = normal, 1.5 = 150% zoom
    pub x: f64,     // focal point 0.0..1.0 (0.5 = center)
    pub y: f64,     // focal point 0.0..1.0 (0.5 = center)
}

fn d_device_style() -> String { "none".to_string() }
fn d_device_theme() -> String { "light".to_string() }
fn d_aspect_preset() -> String { "auto".to_string() }
fn d_bg_mode() -> String { "gradient".to_string() }
fn d_bg_color() -> String { "#0f172a".to_string() }
fn d_bg_anim() -> String { "none".to_string() }

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CanvasFrame {
    pub wallpaper: String, // "none" | "midnight" | "aurora" | "sunset" | "emerald" | "obsidian" | "slate"
    pub padding: f64,      // 0.0..0.14 (percentage of frame)
    pub border_radius: u32,
    pub shadow: bool,
    #[serde(default = "d_device_style")]
    pub device_style: String, // "none" | "window" | "laptop" | "phone" | "monitor"
    #[serde(default = "d_device_theme")]
    pub device_theme: String, // "light" | "dark"
    #[serde(default = "d_aspect_preset")]
    pub aspect_preset: String,
    #[serde(default = "d_bg_mode")]
    pub bg_mode: String, // "image" | "gradient" | "color"
    #[serde(default)]
    pub bg_image: String,
    #[serde(default = "d_bg_color")]
    pub bg_color: String,
    #[serde(default = "d_bg_anim")]
    pub bg_animation: String, // "none" | "drift" | "aurora" | "waves"
}

impl Default for CanvasFrame {
    fn default() -> Self {
        Self {
            wallpaper: "midnight".to_string(),
            padding: 0.05,
            border_radius: 16,
            shadow: true,
            device_style: d_device_style(),
            device_theme: d_device_theme(),
            aspect_preset: d_aspect_preset(),
            bg_mode: d_bg_mode(),
            bg_image: "/wallpapers/bg-03.jpg".to_string(),
            bg_color: d_bg_color(),
            bg_animation: d_bg_anim(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Clip {
    pub id: String,
    pub asset_id: Option<String>,
    pub name: String,
    pub track_id: String,
    pub kind: String, // "video" | "audio" | "broll" | "overlay" | "zoom" | "sfx" | "bgm"
    pub start_time: f64,
    pub source_start: f64,
    pub source_end: f64,
    pub volume: f64,
    pub muted: bool,
    pub speed: f64,
    pub opacity: f64,
    #[serde(default)]
    pub color_key_enabled: bool,
    #[serde(default)]
    pub color_key_color: Option<String>,
    #[serde(default)]
    pub color_key_similarity: Option<f64>,
    #[serde(default)]
    pub color_key_blend: Option<f64>,
    pub rotoscope_enabled: bool,
    pub gaze_correction_enabled: bool,
    pub overlay_text: Option<String>,
    #[serde(default)]
    pub overlay_subtitle: Option<String>,
    pub overlay_style: Option<String>, // "title" | "lower-third" | "callout" | "stat-counter" | "step-list" | "behind-subject" | "highlight-box" | "arrow" | "keycap"
    pub overlay_position: Option<String>, // "center" | "bottom" | "top"
    #[serde(default)]
    pub overlay_x: Option<f64>, // 0..1 normalized focal/box position
    #[serde(default)]
    pub overlay_y: Option<f64>,
    #[serde(default)]
    pub overlay_w: Option<f64>, // 0..1 width for highlight-box / elements
    #[serde(default)]
    pub overlay_h: Option<f64>,
    #[serde(default)]
    pub overlay_scale: Option<f64>, // 0.4..3.0
    #[serde(default)]
    pub overlay_rotation: Option<f64>, // -180..180 deg
    #[serde(default)]
    pub overlay_color: Option<String>, // custom accent/text override
    #[serde(default)]
    pub overlay_font_size: Option<u32>,
    #[serde(default)]
    pub rendered_overlay_path: Option<String>,
    #[serde(default)]
    pub zoom_scale: Option<f64>, // used by dedicated "zoom" track blocks
    #[serde(default)]
    pub zoom_x: Option<f64>,
    #[serde(default)]
    pub zoom_y: Option<f64>,
    #[serde(default)]
    pub zoom_ease_sec: Option<f64>, // smooth zoom-in & zoom-out ramp duration
    #[serde(default)]
    pub zoom_follow_cursor: Option<bool>,
    pub color: String,
    #[serde(default)]
    pub zoom_keyframes: Vec<ZoomKeyframe>,
}

impl Clip {
    pub fn timeline_duration(&self) -> f64 {
        let spd = if self.speed <= 0.05 { 1.0 } else { self.speed };
        ((self.source_end - self.source_start).max(0.05)) / spd
    }

    pub fn end_time(&self) -> f64 {
        self.start_time + self.timeline_duration()
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Track {
    pub id: String,
    pub name: String,
    pub kind: String, // "video" | "broll" | "overlay" | "audio" | "sfx" | "bgm"
    pub muted: bool,
    pub locked: bool,
    pub visible: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Marker {
    pub id: String,
    pub time: f64,
    pub label: String,
    pub color: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StoryboardCard {
    pub id: String,
    pub title: String,
    pub description: String,
    pub start_time: f64,
    pub duration: f64,
    pub kind: String,   // "b-roll" | "motion-graphic" | "sfx"
    pub status: String, // "pending" | "accepted" | "rejected"
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CutRegion {
    pub id: String,
    pub start: f64,
    pub end: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SpeedRegion {
    pub id: String,
    pub start: f64,
    pub end: f64,
    pub speed: f64,
}

fn d_project_schema() -> u32 {
    2
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Project {
    pub id: String,
    #[serde(default = "d_project_schema")]
    pub schema_version: u32,
    pub name: String,
    pub width: u32,
    pub height: u32,
    pub fps: f64,
    pub assets: Vec<MediaAsset>,
    pub tracks: Vec<Track>,
    pub clips: Vec<Clip>,
    pub markers: Vec<Marker>,
    pub storyboard: Vec<StoryboardCard>,
    #[serde(default)]
    pub style_guide: StyleGuide,
    #[serde(default)]
    pub canvas_frame: CanvasFrame,
    #[serde(default)]
    pub cursor_config: CursorConfig,
    #[serde(default)]
    pub cut_regions: Vec<CutRegion>,
    #[serde(default)]
    pub speed_regions: Vec<SpeedRegion>,
    #[serde(default)]
    pub edit_plans: Vec<crate::edit_plan::EditPlan>,
    #[serde(default)]
    pub audio_ducking: crate::audio_intel::AudioDuckingConfig,
}

impl Project {
    /// Builds a super token-efficient compact summary of the project for the AI Brain.
    pub fn compact_ai_summary(&self, playhead: f64) -> String {
        let mut out = String::new();
        out.push_str(&format!(
            "Project: {} ({}x{} @ {:.0}fps) | Playhead: {:.2}s | BrandColors: {},{}\n",
            self.name,
            self.width,
            self.height,
            self.fps,
            playhead,
            self.style_guide.primary_color,
            self.style_guide.accent_color
        ));
        if !self.assets.is_empty() {
            out.push_str("Assets:\n");
            for a in &self.assets {
                out.push_str(&format!(
                    "- id={} name=\"{}\" kind={} dur={:.2}s {}x{}\n",
                    a.id, a.name, a.kind, a.duration, a.width, a.height
                ));
            }
        }
        out.push_str("Clips on Timeline:\n");
        if self.clips.is_empty() {
            out.push_str("- (empty timeline)\n");
        } else {
            let mut sorted = self.clips.clone();
            sorted.sort_by(|a, b| {
                a.start_time
                    .partial_cmp(&b.start_time)
                    .unwrap_or(std::cmp::Ordering::Equal)
            });
            for c in sorted {
                let extra = if let Some(txt) = &c.overlay_text {
                    format!(
                        " style={} text=\"{}\"",
                        c.overlay_style.as_deref().unwrap_or("title"),
                        txt
                    )
                } else {
                    String::new()
                };
                let z_info = if !c.zoom_keyframes.is_empty() {
                    format!(" zooms={}", c.zoom_keyframes.len())
                } else {
                    String::new()
                };
                out.push_str(&format!(
                    "- id={} track={} kind={} name=\"{}\" t=[{:.2}s..{:.2}s] src=[{:.2}s..{:.2}s] vol={:.2} spd={:.2} roto={} gaze={}{}{}\n",
                    c.id,
                    c.track_id,
                    c.kind,
                    c.name,
                    c.start_time,
                    c.end_time(),
                    c.source_start,
                    c.source_end,
                    c.volume,
                    c.speed,
                    c.rotoscope_enabled,
                    c.gaze_correction_enabled,
                    z_info,
                    extra
                ));
            }
        }
        if !self.storyboard.is_empty() {
            out.push_str(&format!("Storyboard Cards: {}\n", self.storyboard.len()));
        }
        out
    }
}
