use crate::project::Project;
use regex::Regex;
use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};
use std::process::Command;
use tauri::{AppHandle, Manager};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MediaProbeResult {
    pub path: String,
    pub name: String,
    pub kind: String,
    pub duration: f64,
    pub width: u32,
    pub height: u32,
    pub fps: f64,
    pub has_audio: bool,
    pub codec: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SilenceInterval {
    pub start: f64,
    pub end: f64,
    pub duration: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct KeptSegment {
    pub start: f64,
    pub end: f64,
    pub duration: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RoughCutPreview {
    pub original_duration: f64,
    pub new_duration: f64,
    pub saved_seconds: f64,
    pub silences_removed: usize,
    pub silences: Vec<SilenceInterval>,
    pub kept_segments: Vec<KeptSegment>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SystemCapabilities {
    pub ffmpeg_found: bool,
    pub ffmpeg_path: String,
    pub ffprobe_found: bool,
    pub qsv_available: bool,
    pub recommended_encoder: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ExportOptions {
    pub format: String, // "mp4" | "gif" | "webm"
    pub width: u32,
    pub height: u32,
    pub fps: f64,
    pub quality: String, // "ultra" | "high" | "balanced" | "web"
    pub prefer_qsv: bool,
    pub include_audio: bool,
    pub include_frame: bool,
    pub range_start: Option<f64>,
    pub range_end: Option<f64>,
}

impl Default for ExportOptions {
    fn default() -> Self {
        Self {
            format: "mp4".to_string(),
            width: 1920,
            height: 1080,
            fps: 30.0,
            quality: "high".to_string(),
            prefer_qsv: true,
            include_audio: true,
            include_frame: true,
            range_start: None,
            range_end: None,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ExportResult {
    pub output_path: String,
    pub encoder_used: String,
    pub duration_seconds: f64,
    pub file_size_mb: f64,
    pub message: String,
    #[serde(default)]
    pub qc: Option<crate::export_qc::ExportQcReport>,
}

pub fn resolve_binary(app: &AppHandle, name: &str) -> PathBuf {
    let exe_name = if cfg!(target_os = "windows") {
        format!("{}.exe", name)
    } else {
        name.to_string()
    };

    // 1. Check Tauri bundled resource dir
    if let Ok(res_dir) = app.path().resource_dir() {
        let candidate = res_dir.join("bin").join(&exe_name);
        if candidate.exists() {
            return candidate;
        }
    }

    // 2. Check dev path: src-tauri/bin/<name>.exe
    if let Ok(cwd) = std::env::current_dir() {
        let dev_candidates = [
            cwd.join("bin").join(&exe_name),
            cwd.join("src-tauri").join("bin").join(&exe_name),
        ];
        for c in dev_candidates {
            if c.exists() {
                return c;
            }
        }
    }

    // 3. Check next to executable (and ../../bin for target/release or target/debug)
    if let Ok(exe_path) = std::env::current_exe() {
        if let Some(dir) = exe_path.parent() {
            let candidates = [
                dir.join("bin").join(&exe_name),
                dir.join(&exe_name),
                dir.join("..").join("..").join("bin").join(&exe_name),
            ];
            for c in candidates {
                if c.exists() {
                    return c;
                }
            }
        }
    }

    // 4. Fallback to PATH
    PathBuf::from(exe_name)
}

#[cfg(target_os = "windows")]
pub(crate) fn hide_window(cmd: &mut Command) {
    use std::os::windows::process::CommandExt;
    const CREATE_NO_WINDOW: u32 = 0x08000000;
    cmd.creation_flags(CREATE_NO_WINDOW);
}

#[cfg(not(target_os = "windows"))]
fn hide_window(_cmd: &mut Command) {}

pub fn detect_capabilities(app: &AppHandle) -> SystemCapabilities {
    let ffmpeg = resolve_binary(app, "ffmpeg");
    let ffprobe = resolve_binary(app, "ffprobe");

    let mut cmd = Command::new(&ffmpeg);
    hide_window(&mut cmd);
    let ffmpeg_ok = cmd
        .arg("-version")
        .output()
        .map(|o| o.status.success())
        .unwrap_or(false);

    let mut pcmd = Command::new(&ffprobe);
    hide_window(&mut pcmd);
    let ffprobe_ok = pcmd
        .arg("-version")
        .output()
        .map(|o| o.status.success())
        .unwrap_or(false);

    let mut qsv_available = false;
    if ffmpeg_ok {
        let mut qcmd = Command::new(&ffmpeg);
        hide_window(&mut qcmd);
        if let Ok(out) = qcmd.args(["-hide_banner", "-encoders"]).output() {
            let stdout = String::from_utf8_lossy(&out.stdout);
            qsv_available = stdout.contains("h264_qsv");
        }
    }

    SystemCapabilities {
        ffmpeg_found: ffmpeg_ok,
        ffmpeg_path: ffmpeg.to_string_lossy().to_string(),
        ffprobe_found: ffprobe_ok,
        qsv_available,
        recommended_encoder: if qsv_available {
            "h264_qsv (Intel Quick Sync)".to_string()
        } else {
            "libx264 (CPU Fast)".to_string()
        },
    }
}

pub fn probe_media_file(app: &AppHandle, path: &str) -> Result<MediaProbeResult, String> {
    let ffprobe = resolve_binary(app, "ffprobe");
    let mut cmd = Command::new(&ffprobe);
    hide_window(&mut cmd);
    let output = cmd
        .args([
            "-v",
            "quiet",
            "-print_format",
            "json",
            "-show_format",
            "-show_streams",
            path,
        ])
        .output()
        .map_err(|e| format!("Failed to run ffprobe: {}", e))?;

    if !output.status.success() {
        return Err(format!(
            "ffprobe failed: {}",
            String::from_utf8_lossy(&output.stderr)
        ));
    }

    let json: serde_json::Value = serde_json::from_slice(&output.stdout)
        .map_err(|e| format!("Invalid ffprobe JSON: {}", e))?;

    let streams = json["streams"].as_array().cloned().unwrap_or_default();
    let format = &json["format"];

    let mut width = 0u32;
    let mut height = 0u32;
    let mut fps = 30.0f64;
    let mut has_video = false;
    let mut has_audio = false;
    let mut codec = String::from("unknown");

    for s in &streams {
        let codec_type = s["codec_type"].as_str().unwrap_or("");
        if codec_type == "video" && !has_video {
            has_video = true;
            width = s["width"].as_u64().unwrap_or(1920) as u32;
            height = s["height"].as_u64().unwrap_or(1080) as u32;
            codec = s["codec_name"].as_str().unwrap_or("video").to_string();
            if let Some(rate) = s["r_frame_rate"].as_str() {
                let parts: Vec<&str> = rate.split('/').collect();
                if parts.len() == 2 {
                    if let (Ok(num), Ok(den)) = (parts[0].parse::<f64>(), parts[1].parse::<f64>()) {
                        if den > 0.0 && num > 0.0 {
                            fps = (num / den).min(120.0);
                        }
                    }
                }
            }
        } else if codec_type == "audio" {
            has_audio = true;
            if codec == "unknown" {
                codec = s["codec_name"].as_str().unwrap_or("audio").to_string();
            }
        }
    }

    let duration = format["duration"]
        .as_str()
        .and_then(|d| d.parse::<f64>().ok())
        .unwrap_or(5.0);

    let ext = Path::new(path)
        .extension()
        .and_then(|e| e.to_str())
        .unwrap_or("")
        .to_lowercase();

    let kind = if matches!(ext.as_str(), "png" | "jpg" | "jpeg" | "webp" | "bmp") {
        "image".to_string()
    } else if has_video {
        "video".to_string()
    } else {
        "audio".to_string()
    };

    let name = Path::new(path)
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("Untitled")
        .to_string();

    Ok(MediaProbeResult {
        path: path.to_string(),
        name,
        kind,
        duration: if duration <= 0.01 { 5.0 } else { duration },
        width,
        height,
        fps,
        has_audio,
        codec,
    })
}

pub fn extract_audio_waveform(
    app: &AppHandle,
    path: &str,
    buckets: usize,
) -> Result<Vec<f32>, String> {
    let ffmpeg = resolve_binary(app, "ffmpeg");
    let mut cmd = Command::new(&ffmpeg);
    hide_window(&mut cmd);
    let output = cmd
        .args([
            "-v", "error", "-i", path, "-ac", "1", "-ar", "4000", "-f", "f32le", "pipe:1",
        ])
        .output()
        .map_err(|e| format!("Failed to extract waveform: {}", e))?;

    if output.stdout.len() < 4 {
        return Ok(vec![0.15; buckets.min(240)]);
    }

    let samples: Vec<f32> = output
        .stdout
        .chunks_exact(4)
        .map(|c| f32::from_le_bytes([c[0], c[1], c[2], c[3]]).abs())
        .collect();

    let target_buckets = buckets.clamp(32, 600);
    let chunk_size = (samples.len() / target_buckets).max(1);
    let mut peaks = Vec::with_capacity(target_buckets);
    let mut max_peak = 0.001f32;

    for chunk in samples.chunks(chunk_size).take(target_buckets) {
        let peak = chunk.iter().copied().fold(0.0f32, f32::max);
        if peak > max_peak {
            max_peak = peak;
        }
        peaks.push(peak);
    }

    for p in &mut peaks {
        *p = (*p / max_peak).clamp(0.04, 1.0);
    }

    Ok(peaks)
}

pub fn analyze_rough_cut(
    app: &AppHandle,
    path: &str,
    duration: f64,
    noise_db: f64,
    min_silence_sec: f64,
    padding_sec: f64,
) -> Result<RoughCutPreview, String> {
    let ffmpeg = resolve_binary(app, "ffmpeg");
    let filter = format!("silencedetect=noise={}dB:d={}", noise_db, min_silence_sec);

    let mut cmd = Command::new(&ffmpeg);
    hide_window(&mut cmd);
    let output = cmd
        .args(["-i", path, "-af", &filter, "-f", "null", "-"])
        .output()
        .map_err(|e| format!("Failed to run silence detection: {}", e))?;

    let stderr = String::from_utf8_lossy(&output.stderr);
    let re_start = Regex::new(r"silence_start:\s*([0-9.]+)").unwrap();
    let re_end = Regex::new(r"silence_end:\s*([0-9.]+)\s*\|\s*silence_duration:\s*([0-9.]+)").unwrap();

    let mut silences = Vec::new();
    let mut current_start: Option<f64> = None;

    for line in stderr.lines() {
        if let Some(cap) = re_start.captures(line) {
            if let Ok(s) = cap[1].parse::<f64>() {
                current_start = Some(s);
            }
        } else if let Some(cap) = re_end.captures(line) {
            if let (Ok(e), Ok(d)) = (cap[1].parse::<f64>(), cap[2].parse::<f64>()) {
                let s = current_start.take().unwrap_or((e - d).max(0.0));
                silences.push(SilenceInterval {
                    start: s,
                    end: e,
                    duration: d,
                });
            }
        }
    }

    if let Some(s) = current_start {
        if duration > s {
            silences.push(SilenceInterval {
                start: s,
                end: duration,
                duration: duration - s,
            });
        }
    }

    // Build kept speech segments with natural breathing padding
    let mut kept_segments: Vec<KeptSegment> = Vec::new();
    let mut cursor = 0.0f64;

    for sil in &silences {
        let cut_start = (sil.start + padding_sec).min(sil.end);
        let cut_end = (sil.end - padding_sec).max(cut_start);
        if cut_start > cursor + 0.08 {
            kept_segments.push(KeptSegment {
                start: cursor,
                end: cut_start,
                duration: cut_start - cursor,
            });
        }
        cursor = cut_end;
    }

    if duration > cursor + 0.08 {
        kept_segments.push(KeptSegment {
            start: cursor,
            end: duration,
            duration: duration - cursor,
        });
    }

    if kept_segments.is_empty() {
        kept_segments.push(KeptSegment {
            start: 0.0,
            end: duration,
            duration,
        });
    }

    let new_duration: f64 = kept_segments.iter().map(|s| s.duration).sum();
    let saved_seconds = (duration - new_duration).max(0.0);

    Ok(RoughCutPreview {
        original_duration: duration,
        new_duration,
        saved_seconds,
        silences_removed: silences.len(),
        silences,
        kept_segments,
    })
}

/// Builds a chained `atempo` filter so any speed in 0.1x..16x works (a single atempo only supports 0.5..2.0).
fn atempo_chain(speed: f64) -> String {
    let mut s = speed.clamp(0.1, 16.0);
    let mut parts: Vec<String> = Vec::new();
    while s > 2.0 {
        parts.push("atempo=2.0".to_string());
        s /= 2.0;
    }
    while s < 0.5 {
        parts.push("atempo=0.5".to_string());
        s /= 0.5;
    }
    parts.push(format!("atempo={:.4}", s));
    parts.join(",")
}

pub fn export_project_video(
    app: &AppHandle,
    project: &Project,
    output_path: &str,
    options: &ExportOptions,
) -> Result<ExportResult, String> {
    let ffmpeg = resolve_binary(app, "ffmpeg");

    let mut main_clips: Vec<_> = project
        .clips
        .iter()
        .filter(|c| c.kind == "video")
        .cloned()
        .collect();
    main_clips.sort_by(|a, b| {
        a.start_time
            .partial_cmp(&b.start_time)
            .unwrap_or(std::cmp::Ordering::Equal)
    });

    let broll_clips: Vec<_> = if main_clips.is_empty() {
        main_clips = project
            .clips
            .iter()
            .filter(|c| c.kind == "broll")
            .cloned()
            .collect();
        main_clips.sort_by(|a, b| {
            a.start_time
                .partial_cmp(&b.start_time)
                .unwrap_or(std::cmp::Ordering::Equal)
        });
        vec![]
    } else {
        project
            .clips
            .iter()
            .filter(|c| c.kind == "broll")
            .cloned()
            .collect()
    };

    if main_clips.is_empty() {
        return Err("No video clips on timeline to export.".to_string());
    }

    let muted_tracks: std::collections::HashSet<&str> = project
        .tracks
        .iter()
        .filter(|t| t.muted)
        .map(|t| t.id.as_str())
        .collect();

    let audio_clips: Vec<_> = if options.include_audio && options.format != "gif" {
        project
            .clips
            .iter()
            .filter(|c| {
                (c.kind == "sfx" || c.kind == "bgm" || c.kind == "audio")
                    && !c.muted
                    && !muted_tracks.contains(c.track_id.as_str())
            })
            .cloned()
            .collect()
    } else {
        vec![]
    };

    let mut input_paths: Vec<String> = Vec::new();
    let mut register_path = |path: &str| -> usize {
        if let Some(pos) = input_paths.iter().position(|p| p == path) {
            pos
        } else {
            input_paths.push(path.to_string());
            input_paths.len() - 1
        }
    };

    let mut main_inputs: Vec<(usize, &crate::project::Clip, bool)> = Vec::new();
    for clip in &main_clips {
        let asset_id = clip
            .asset_id
            .as_ref()
            .ok_or_else(|| format!("Clip '{}' has no media asset", clip.name))?;
        let asset = project
            .assets
            .iter()
            .find(|a| &a.id == asset_id)
            .ok_or_else(|| format!("Asset '{}' not found", asset_id))?;
        let idx = register_path(&asset.path);
        main_inputs.push((idx, clip, asset.has_audio));
    }

    let mut broll_inputs: Vec<(usize, &crate::project::Clip, bool)> = Vec::new();
    for clip in &broll_clips {
        if let Some(aid) = &clip.asset_id {
            if let Some(asset) = project.assets.iter().find(|a| &a.id == aid) {
                let idx = register_path(&asset.path);
                broll_inputs.push((idx, clip, asset.kind == "image"));
            }
        }
    }

    let mut audio_inputs: Vec<(usize, &crate::project::Clip)> = Vec::new();
    for clip in &audio_clips {
        if let Some(aid) = &clip.asset_id {
            if let Some(asset) = project.assets.iter().find(|a| &a.id == aid) {
                let idx = register_path(&asset.path);
                audio_inputs.push((idx, clip));
            }
        }
    }

    let w = (options.width.max(480) / 2) * 2;
    let h = (options.height.max(360) / 2) * 2;
    let fps = if options.format == "gif" {
        options.fps.clamp(10.0, 20.0)
    } else {
        options.fps.clamp(24.0, 60.0)
    };

    let mut filter_parts: Vec<String> = Vec::new();
    let mut concat_inputs = String::new();
    let mut total_dur = 0.0f64;

    for (i, (in_idx, clip, has_audio)) in main_inputs.iter().enumerate() {
        let spd = if clip.speed <= 0.05 { 1.0 } else { clip.speed };
        let pts_factor = 1.0 / spd;
        let v_label = format!("v{}", i);
        let a_label = format!("a{}", i);

        filter_parts.push(format!(
            "[{}:v]trim=start={:.4}:end={:.4},setpts=({:.4})*(PTS-STARTPTS),scale={}:{}:force_original_aspect_ratio=decrease,pad={}:{}:(ow-iw)/2:(oh-ih)/2:black,fps={:.2},format=yuv420p[{}]",
            in_idx, clip.source_start, clip.source_end, pts_factor, w, h, w, h, fps, v_label
        ));

        let seg_dur = clip.timeline_duration();
        total_dur += seg_dur;

        if options.include_audio && options.format != "gif" && *has_audio && !clip.muted && !muted_tracks.contains(clip.track_id.as_str()) {
            let atempo = atempo_chain(spd);
            filter_parts.push(format!(
                "[{}:a]atrim=start={:.4}:end={:.4},asetpts=PTS-STARTPTS,{},volume={:.3},aformat=sample_rates=48000:channel_layouts=stereo[{}]",
                in_idx, clip.source_start, clip.source_end, atempo, clip.volume, a_label
            ));
        } else {
            filter_parts.push(format!(
                "anullsrc=r=48000:cl=stereo,atrim=duration={:.4}[{}]",
                seg_dur, a_label
            ));
        }

        concat_inputs.push_str(&format!("[{}][{}]", v_label, a_label));
    }

    let n = main_inputs.len();
    filter_parts.push(format!(
        "{}concat=n={}:v=1:a=1[vbase][abase]",
        concat_inputs, n
    ));

    let mut current_v = "vbase".to_string();

    // Bake 60Hz Animated Cursor + Click Ripple + Spotlight BEFORE Zoom & Wallpaper Frame
    // so the cursor stays 100% pixel-locked during camera zooms (matching PreviewPlayer.tsx).
    let main_clip_refs: Vec<&crate::project::Clip> = main_inputs.iter().map(|(_, c, _)| *c).collect();
    let _cursor_guard = crate::cursor_bake::render_cursor_overlay(
        &ffmpeg,
        project,
        &main_clip_refs,
        w,
        h,
        fps,
        total_dur,
    )?;
    if let Some(ref cur_file) = _cursor_guard {
        let cur_idx = register_path(&cur_file.path.to_string_lossy());
        filter_parts.push(format!(
            "[{}][{}:v]overlay=0:0:shortest=1:format=auto[vcur]",
            current_v, cur_idx
        ));
        current_v = "vcur".to_string();
    }

    // Bake smooth animated Zoom-In & Zoom-Out blocks from dedicated ZOOM track!
    let mut zoom_blocks: Vec<_> = project
        .clips
        .iter()
        .filter(|c| c.kind == "zoom" && c.zoom_scale.unwrap_or(1.0) > 1.02)
        .collect();
    zoom_blocks.sort_by(|a, b| {
        a.start_time
            .partial_cmp(&b.start_time)
            .unwrap_or(std::cmp::Ordering::Equal)
    });

    for (zi, zb) in zoom_blocks.iter().enumerate() {
        let next_v = format!("vzm{}", zi);
        let s = zb.start_time;
        let e = zb.end_time();
        let dur = (e - s).max(0.4);
        let ramp = zb.zoom_ease_sec.unwrap_or(0.42).clamp(0.15, dur * 0.4);
        let scale = zb.zoom_scale.unwrap_or(1.5).clamp(1.05, 2.6);
        let delta = scale - 1.0;
        let cx = zb.zoom_x.unwrap_or(0.5).clamp(0.08, 0.92);
        let cy = zb.zoom_y.unwrap_or(0.5).clamp(0.08, 0.92);

        // Smooth piecewise zoom factor Z(t): ease-in -> hold -> ease-out
        let z_expr = format!(
            "if(between(t\\,{s:.3}\\,{e:.3})\\,1+{delta:.4}*if(lt(t\\,{s_in:.3})\\,(t-{s:.3})/{ramp:.3}\\,if(gt(t\\,{e_out:.3})\\,({e:.3}-t)/{ramp:.3}\\,1))\\,1)",
            s = s,
            e = e,
            delta = delta,
            s_in = s + ramp,
            e_out = e - ramp,
            ramp = ramp
        );
        // Crop smaller viewport dynamically and scale back to WxH (silky smooth zoom-in & zoom-out!)
        filter_parts.push(format!(
            "[{cur}]crop=w='iw/({z})':h='ih/({z})':x='(iw-iw/({z}))*{cx:.3}':y='(ih-ih/({z}))*{cy:.3}',scale={w}:{h}:flags=bilinear[{nxt}]",
            cur = current_v,
            z = z_expr,
            cx = cx,
            cy = cy,
            w = w,
            h = h,
            nxt = next_v
        ));
        current_v = next_v;
    }

    // Apply Canvas Wallpaper Frame & Padding
    let pad_ratio = project.canvas_frame.padding.clamp(0.0, 0.14);
    if options.include_frame && project.canvas_frame.wallpaper != "none" && pad_ratio > 0.005 {
        let bg_hex = match project.canvas_frame.wallpaper.as_str() {
            "aurora" => "0x141b38",
            "sunset" => "0x26132b",
            "emerald" => "0x0a2420",
            "obsidian" => "0x111318",
            "slate" => "0x1e293b",
            _ => "0x0f172a",
        };
        let inner_w = (((w as f64) * (1.0 - pad_ratio * 2.0)) as u32 / 2) * 2;
        let inner_h = (((h as f64) * (1.0 - pad_ratio * 2.0)) as u32 / 2) * 2;
        let next_v = "vframed".to_string();
        filter_parts.push(format!(
            "[{}]scale={}:{}:force_original_aspect_ratio=decrease,pad={}:{}:(ow-iw)/2:(oh-ih)/2:color={}[{}]",
            current_v, inner_w, inner_h, w, h, bg_hex, next_v
        ));
        current_v = next_v;
    }

    // Composite V2 B-Roll clips ON TOP of V1 (preserving V1 narration audio!)
    for (idx, (in_idx, bclip, is_img)) in broll_inputs.iter().enumerate() {
        let br_label = format!("br{}", idx);
        let next_v = format!("vbr{}", idx);
        let start = bclip.start_time;
        let end = bclip.end_time();

        let (ck_filter, pad_color, pix_fmt, ov_fmt) = if bclip.color_key_enabled {
            let hex = bclip
                .color_key_color
                .as_deref()
                .unwrap_or("#00ff00")
                .trim()
                .trim_start_matches('#');
            let clean_hex = if hex.len() == 6 && hex.chars().all(|c| c.is_ascii_hexdigit()) {
                hex
            } else {
                "00ff00"
            };
            let sim = bclip.color_key_similarity.unwrap_or(0.25).clamp(0.01, 0.9);
            let bl = bclip.color_key_blend.unwrap_or(0.10).clamp(0.0, 0.8);
            (
                format!(",format=rgba,colorkey=0x{}:{:.3}:{:.3}", clean_hex, sim, bl),
                "0x00000000",
                "rgba",
                ":format=auto",
            )
        } else {
            (String::new(), "black", "yuv420p", "")
        };

        if *is_img {
            filter_parts.push(format!(
                "[{}:v]scale={}:{}:force_original_aspect_ratio=decrease{},pad={}:{}:(ow-iw)/2:(oh-ih)/2:color={},format={}[{}]",
                in_idx, w, h, ck_filter, w, h, pad_color, pix_fmt, br_label
            ));
        } else {
            let spd = if bclip.speed <= 0.05 { 1.0 } else { bclip.speed };
            let pts_factor = 1.0 / spd;
            filter_parts.push(format!(
                "[{}:v]trim=start={:.4}:end={:.4},setpts=({:.4})*(PTS-STARTPTS)+{:.4}/TB,scale={}:{}:force_original_aspect_ratio=decrease{},pad={}:{}:(ow-iw)/2:(oh-ih)/2:color={},fps={:.2},format={}[{}]",
                in_idx, bclip.source_start, bclip.source_end, pts_factor, start, w, h, ck_filter, w, h, pad_color, fps, pix_fmt, br_label
            ));
        }
        filter_parts.push(format!(
            "[{}][{}]overlay=0:0:enable='between(t,{:.3},{:.3})':eof_action=pass{}[{}]",
            current_v, br_label, start, end, ov_fmt, next_v
        ));
        current_v = next_v;
    }

    // Apply Tutorial Annotations & Motion Overlays (WYSIWYG transparent PNG first, drawtext fallback)
    let visible_tracks: std::collections::HashSet<&str> = project
        .tracks
        .iter()
        .filter(|t| t.visible)
        .map(|t| t.id.as_str())
        .collect();
    let overlays: Vec<_> = project
        .clips
        .iter()
        .filter(|c| c.kind == "overlay" && visible_tracks.contains(c.track_id.as_str()))
        .collect();

    struct TempPngGuard(Vec<String>);
    impl Drop for TempPngGuard {
        fn drop(&mut self) {
            for p in &self.0 {
                let _ = std::fs::remove_file(p);
            }
        }
    }
    let mut _temp_ov_guard = TempPngGuard(Vec::new());

    for (idx, ov) in overlays.iter().enumerate() {
        let style = ov.overlay_style.as_deref().unwrap_or("title");
        let start = ov.start_time;
        let end = ov.end_time();

        // WYSIWYG pre-rendered transparent PNG from editor canvas
        if let Some(ref png_path) = ov.rendered_overlay_path {
            if std::path::Path::new(png_path).exists() {
                let ov_in = register_path(png_path);
                _temp_ov_guard.0.push(png_path.clone());
                let next_v = format!("vovpng{}", idx);
                filter_parts.push(format!(
                    "[{}][{}:v]overlay=0:0:enable='between(t,{:.3},{:.3})':format=auto[{}]",
                    current_v, ov_in, start, end, next_v
                ));
                current_v = next_v;
                continue;
            }
        }

        if style == "highlight-box" {
            let next_v = format!("vbox{}", idx);
            let cx = ov.overlay_x.unwrap_or(0.5);
            let cy = ov.overlay_y.unwrap_or(0.5);
            let bw = ov.overlay_w.unwrap_or(0.25);
            let bh = ov.overlay_h.unwrap_or(0.14);
            let bx = ((cx - bw / 2.0).max(0.0) * w as f64) as i32;
            let by = ((cy - bh / 2.0).max(0.0) * h as f64) as i32;
            let bwp = (bw * w as f64).max(20.0) as i32;
            let bhp = (bh * h as f64).max(20.0) as i32;
            let box_color = ov.overlay_color.as_deref().unwrap_or("#f59e0b");
            filter_parts.push(format!(
                "[{}]drawbox=x={}:y={}:w={}:h={}:color={}@0.92:t=6:enable='between(t,{:.3},{:.3})'[{}]",
                current_v, bx, by, bwp, bhp, box_color, start, end, next_v
            ));
            current_v = next_v;
        }

        let raw_text = ov.overlay_text.as_deref().unwrap_or("").trim();
        if !raw_text.is_empty() {
            let next_v = format!("vov{}", idx);
            let escaped = raw_text
                .replace('\\', "\\\\")
                .replace(':', "\\:")
                .replace('\'', "\\'");
            let scale_mul = ov.overlay_scale.unwrap_or(1.0).clamp(0.5, 2.5);
            let base_fs = ov.overlay_font_size.unwrap_or_else(|| match style {
                "lower-third" => 36,
                "callout" | "keycap" => 40,
                "highlight-box" | "arrow" => 28,
                "stat-counter" => 72,
                "behind-subject" => 84,
                _ => 52,
            });
            let font_size = ((base_fs as f64) * scale_mul).round() as u32;
            let font_col = ov.overlay_color.as_deref().unwrap_or("white");
            let x_expr = if let Some(ox) = ov.overlay_x {
                format!("(w*{:.3}-text_w/2)", ox.clamp(0.08, 0.92))
            } else {
                "(w-text_w)/2".to_string()
            };
            let y_expr = if let Some(oy) = ov.overlay_y {
                let adj = if style == "highlight-box" {
                    (oy - ov.overlay_h.unwrap_or(0.14) / 2.0 - 0.04).max(0.04)
                } else {
                    oy
                };
                format!("(h*{:.3}-text_h/2)", adj.clamp(0.04, 0.94))
            } else {
                match ov.overlay_position.as_deref() {
                    Some("top") => "h*0.12".to_string(),
                    Some("bottom") => "h*0.80".to_string(),
                    _ => "(h-text_h)/2".to_string(),
                }
            };
            filter_parts.push(format!(
                "[{}]drawtext=text='{}':fontcolor={}:fontsize={}:box=1:boxcolor=black@0.65:boxborderw=12:x={}:y={}:enable='between(t,{:.3},{:.3})'[{}]",
                current_v, escaped, font_col, font_size, x_expr, y_expr, start, end, next_v
            ));
            current_v = next_v;
        }
    }

    // Optional Custom Export Range Trim
    let mut final_a = "abase".to_string();
    if !audio_inputs.is_empty() {
        let mut bgm_labels: Vec<String> = Vec::new();
        let mut other_labels: Vec<String> = Vec::new();
        for (idx, (in_idx, aclip)) in audio_inputs.iter().enumerate() {
            let lbl = format!("ax{}", idx);
            let delay_ms = (aclip.start_time.max(0.0) * 1000.0).round() as u64;
            filter_parts.push(format!(
                "[{}:a]atrim=start={:.4}:end={:.4},asetpts=PTS-STARTPTS,volume={:.3},aformat=sample_rates=48000:channel_layouts=stereo,adelay={}|{}[{}]",
                in_idx, aclip.source_start, aclip.source_end, aclip.volume, delay_ms, delay_ms, lbl
            ));
            if aclip.kind == "bgm" {
                bgm_labels.push(format!("[{}]", lbl));
            } else {
                other_labels.push(format!("[{}]", lbl));
            }
        }

        if project.audio_ducking.enabled && !bgm_labels.is_empty() {
            let bgm_src = if bgm_labels.len() == 1 {
                bgm_labels[0].clone()
            } else {
                filter_parts.push(format!(
                    "{}amix=inputs={}:duration=longest:dropout_transition=0:normalize=0[abgm_raw]",
                    bgm_labels.join(""),
                    bgm_labels.len()
                ));
                "[abgm_raw]".to_string()
            };
            filter_parts.push("[abase]asplit=2[abase_mix][abase_sc]".to_string());
            let sc_expr = crate::audio_intel::build_sidechain_filter_expr(&project.audio_ducking);
            filter_parts.push(format!(
                "{}[abase_sc]{}[abgm_ducked]",
                bgm_src, sc_expr
            ));
            let mut mix_labels = vec!["[abase_mix]".to_string(), "[abgm_ducked]".to_string()];
            mix_labels.extend(other_labels);
            filter_parts.push(format!(
                "{}amix=inputs={}:duration=first:dropout_transition=0:normalize=0[amixed]",
                mix_labels.join(""),
                mix_labels.len()
            ));
        } else {
            let mut mix_labels = vec!["[abase]".to_string()];
            mix_labels.extend(bgm_labels);
            mix_labels.extend(other_labels);
            filter_parts.push(format!(
                "{}amix=inputs={}:duration=first:dropout_transition=0:normalize=0[amixed]",
                mix_labels.join(""),
                mix_labels.len()
            ));
        }
        final_a = "amixed".to_string();
    }

    let mut out_duration = total_dur;
    if let (Some(rs), Some(re)) = (options.range_start, options.range_end) {
        if re > rs + 0.2 {
            let next_v = "vrng".to_string();
            filter_parts.push(format!(
                "[{}]trim=start={:.4}:end={:.4},setpts=PTS-STARTPTS[{}]",
                current_v, rs, re, next_v
            ));
            current_v = next_v;
            if options.format != "gif" {
                let next_a = "arng".to_string();
                filter_parts.push(format!(
                    "[{}]atrim=start={:.4}:end={:.4},asetpts=PTS-STARTPTS[{}]",
                    final_a, rs, re, next_a
                ));
                final_a = next_a;
            }
            out_duration = (re - rs).min(total_dur);
        }
    }

    // Format-specific final output pipeline (GIF palettegen, WebM VP9, or MP4 H.264/QSV)
    if options.format == "gif" {
        filter_parts.push(format!(
            "[{}]fps={:.1},split[g0][g1];[g0]palettegen=stats_mode=diff[gp];[g1][gp]paletteuse=dither=bayer:bayer_scale=5[vgif]",
            current_v, fps
        ));
        let filter_complex = filter_parts.join(";");
        let mut cmd = Command::new(&ffmpeg);
        hide_window(&mut cmd);
        cmd.arg("-y");
        for p in &input_paths {
            cmd.args(["-i", p]);
        }
        cmd.args(["-filter_complex", &filter_complex, "-map", "[vgif]", output_path]);
        let out = cmd.output().map_err(|e| format!("Failed GIF export: {}", e))?;
        if !out.status.success() {
            let err = String::from_utf8_lossy(&out.stderr);
            return Err(format!("GIF export failed:\n{}", err.lines().rev().take(8).collect::<Vec<_>>().into_iter().rev().collect::<Vec<_>>().join("\n")));
        }
        let size_mb = std::fs::metadata(output_path)
            .map(|m| (m.len() as f64 / (1024.0 * 1024.0) * 100.0).round() / 100.0)
            .unwrap_or(0.0);
        let qc = crate::export_qc::validate_exported_video(app, output_path, out_duration, w, h, false, "gif");
        return Ok(ExportResult {
            output_path: output_path.to_string(),
            encoder_used: "GIF High-Quality Palette".to_string(),
            duration_seconds: out_duration,
            file_size_mb: size_mb,
            message: "Animated GIF berhasil diekspor!".to_string(),
            qc: Some(qc),
        });
    }

    let filter_complex = filter_parts.join(";");
    let (crf, qsv_q) = match options.quality.as_str() {
        "ultra" => ("16", "18"),
        "balanced" => ("23", "25"),
        "web" => ("27", "29"),
        _ => ("19", "21"), // high
    };

    if options.format == "webm" {
        let mut cmd = Command::new(&ffmpeg);
        hide_window(&mut cmd);
        cmd.arg("-y");
        for p in &input_paths {
            cmd.args(["-i", p]);
        }
        cmd.args([
            "-filter_complex",
            &filter_complex,
            "-map",
            &format!("[{}]", current_v),
        ]);
        if options.include_audio {
            cmd.args(["-map", &format!("[{}]", final_a)]);
        }
        cmd.args([
            "-c:v",
            "libvpx-vp9",
            "-crf",
            crf,
            "-b:v",
            "0",
            "-deadline",
            "realtime",
            "-cpu-used",
            "5",
        ]);
        if options.include_audio {
            cmd.args(["-c:a", "libopus", "-b:a", "128k"]);
        }
        cmd.arg(output_path);
        let out = cmd.output().map_err(|e| format!("Failed WebM export: {}", e))?;
        if !out.status.success() {
            let err = String::from_utf8_lossy(&out.stderr);
            return Err(format!("WebM export failed:\n{}", err.lines().rev().take(8).collect::<Vec<_>>().into_iter().rev().collect::<Vec<_>>().join("\n")));
        }
        let size_mb = std::fs::metadata(output_path)
            .map(|m| (m.len() as f64 / (1024.0 * 1024.0) * 100.0).round() / 100.0)
            .unwrap_or(0.0);
        let qc = crate::export_qc::validate_exported_video(app, output_path, out_duration, w, h, options.include_audio, "webm");
        return Ok(ExportResult {
            output_path: output_path.to_string(),
            encoder_used: "WebM (VP9 + Opus)".to_string(),
            duration_seconds: out_duration,
            file_size_mb: size_mb,
            message: "WebM berhasil diekspor!".to_string(),
            qc: Some(qc),
        });
    }

    // MP4 H.264 (Intel QSV with libx264 fallback)
    let run_encode = |encoder: &str| -> Result<std::process::Output, String> {
        let mut cmd = Command::new(&ffmpeg);
        hide_window(&mut cmd);
        cmd.arg("-y");
        for p in &input_paths {
            cmd.args(["-i", p]);
        }
        cmd.args([
            "-filter_complex",
            &filter_complex,
            "-map",
            &format!("[{}]", current_v),
        ]);
        if options.include_audio {
            cmd.args(["-map", &format!("[{}]", final_a)]);
        }
        cmd.args(["-c:v", encoder]);
        if encoder == "h264_qsv" {
            cmd.args(["-global_quality", qsv_q, "-look_ahead", "0"]);
        } else {
            cmd.args(["-preset", "veryfast", "-crf", crf]);
        }
        if options.include_audio {
            cmd.args(["-c:a", "aac", "-b:a", "192k"]);
        }
        cmd.args(["-movflags", "+faststart", output_path]);
        cmd.output()
            .map_err(|e| format!("Failed to spawn ffmpeg ({}): {}", encoder, e))
    };

    if options.prefer_qsv {
        if let Ok(out) = run_encode("h264_qsv") {
            if out.status.success() {
                let size_mb = std::fs::metadata(output_path)
                    .map(|m| (m.len() as f64 / (1024.0 * 1024.0) * 100.0).round() / 100.0)
                    .unwrap_or(0.0);
                let qc = crate::export_qc::validate_exported_video(app, output_path, out_duration, w, h, options.include_audio, "mp4");
                return Ok(ExportResult {
                    output_path: output_path.to_string(),
                    encoder_used: format!("MP4 • h264_qsv ({})", options.quality),
                    duration_seconds: out_duration,
                    file_size_mb: size_mb,
                    message: "Exported successfully using Intel Quick Sync hardware acceleration."
                        .to_string(),
                    qc: Some(qc),
                });
            }
        }
    }

    let out = run_encode("libx264")?;
    if !out.status.success() {
        let err = String::from_utf8_lossy(&out.stderr);
        let tail: String = err.lines().rev().take(12).collect::<Vec<_>>().into_iter().rev().collect::<Vec<_>>().join("\n");
        return Err(format!("FFmpeg export failed:\n{}", tail));
    }

    let size_mb = std::fs::metadata(output_path)
        .map(|m| (m.len() as f64 / (1024.0 * 1024.0) * 100.0).round() / 100.0)
        .unwrap_or(0.0);

    let qc = crate::export_qc::validate_exported_video(app, output_path, out_duration, w, h, options.include_audio, "mp4");
    Ok(ExportResult {
        output_path: output_path.to_string(),
        encoder_used: format!("MP4 • libx264 ({})", options.quality),
        duration_seconds: out_duration,
        file_size_mb: size_mb,
        message: "Exported successfully using libx264.".to_string(),
        qc: Some(qc),
    })
}
