//! Pure-Rust software rasterizer that bakes the 60Hz animated cursor (matching CursorOverlay.tsx)
//! into a lossless transparent QuickTime RLE (.mov) sidecar stream via FFmpeg so exported videos
//! (MP4 / WebM / GIF) include the exact cursor style, smoothing, click ripple, bounce, and spotlight.

use crate::cursor_tracker::CursorSample;
use crate::project::{Clip, CursorConfig, Project};
use std::io::Write;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};

#[cfg(target_os = "windows")]
fn hide_window(cmd: &mut Command) {
    use std::os::windows::process::CommandExt;
    const CREATE_NO_WINDOW: u32 = 0x08000000;
    cmd.creation_flags(CREATE_NO_WINDOW);
}

#[cfg(not(target_os = "windows"))]
fn hide_window(_cmd: &mut Command) {}

/// RAII guard that removes the temporary cursor overlay `.mov` when export finishes.
pub struct TempCursorFile {
    pub path: PathBuf,
}

impl Drop for TempCursorFile {
    fn drop(&mut self) {
        let _ = std::fs::remove_file(&self.path);
    }
}

struct CursorState {
    x: f64,
    y: f64,
    click_age: Option<f64>,
    button: String,
    idle_for: f64,
}

struct CursorSegment<'a> {
    out_start: f64,
    out_end: f64,
    source_start: f64,
    speed: f64,
    ox: f64,
    oy: f64,
    rw: f64,
    rh: f64,
    samples: &'a [CursorSample],
}

fn parse_hex_rgb(hex: &str, fallback: [u8; 3]) -> [u8; 3] {
    let s = hex.trim().trim_start_matches('#');
    if s.len() == 6 {
        if let (Ok(r), Ok(g), Ok(b)) = (
            u8::from_str_radix(&s[0..2], 16),
            u8::from_str_radix(&s[2..4], 16),
            u8::from_str_radix(&s[4..6], 16),
        ) {
            return [r, g, b];
        }
    }
    fallback
}

/// Evaluates smoothed cursor position & recent click state at `source_time`
/// (matches `sampleSmoothedCursor` in `CursorOverlay.tsx`).
fn sample_smoothed_cursor(
    samples: &[CursorSample],
    source_time: f64,
    smoothness: f64,
    click_window_sec: f64,
) -> Option<CursorState> {
    if samples.is_empty() {
        return None;
    }

    let mut lo = 0usize;
    let mut hi = samples.len() - 1;
    while lo < hi {
        let mid = (lo + hi) >> 1;
        if samples[mid].time < source_time {
            lo = mid + 1;
        } else {
            hi = mid;
        }
    }

    let sm = smoothness.clamp(0.0, 1.0);
    let window_sec = 0.012 + sm * 0.25;
    let mut sum_x = 0.0;
    let mut sum_y = 0.0;
    let mut total_w = 0.0;

    let start_idx = lo.saturating_sub(30);
    let end_idx = (lo + 8).min(samples.len() - 1);
    for s in &samples[start_idx..=end_idx] {
        let dt = source_time - s.time;
        if dt < -0.05 || dt > window_sec * 2.2 {
            continue;
        }
        let w = (-(dt * dt) / (2.0 * window_sec * window_sec)).exp();
        sum_x += s.x * w;
        sum_y += s.y * w;
        total_w += w;
    }

    let base = &samples[lo];
    let x = if total_w > 0.0001 { sum_x / total_w } else { base.x };
    let y = if total_w > 0.0001 { sum_y / total_w } else { base.y };

    let mut click_age: Option<f64> = None;
    let mut button = "left".to_string();
    let click_low = lo.saturating_sub(90);
    for i in (click_low..=lo).rev() {
        let s = &samples[i];
        if s.clicked {
            let age = source_time - s.time;
            if age >= 0.0 && age <= click_window_sec {
                click_age = Some(age);
                if !s.button.is_empty() {
                    button = s.button.clone();
                }
                break;
            }
            if age > click_window_sec {
                break;
            }
        }
    }

    let lowest = lo.saturating_sub(600);
    let mut moved_at: Option<f64> = None;
    for i in (lowest..=lo).rev() {
        let s = &samples[i];
        if (s.x - base.x).hypot(s.y - base.y) > 0.004 {
            moved_at = Some(s.time);
            break;
        }
    }
    let idle_for = match moved_at {
        None => (source_time - samples[lowest].time).max(0.0),
        Some(t) => (source_time - t).max(0.0),
    };

    Some(CursorState {
        x,
        y,
        click_age,
        button,
        idle_for,
    })
}

#[derive(Clone, Copy)]
struct DirtyBox {
    x0: i32,
    y0: i32,
    x1: i32,
    y1: i32,
}

impl DirtyBox {
    fn empty() -> Self {
        Self {
            x0: i32::MAX,
            y0: i32::MAX,
            x1: -1,
            y1: -1,
        }
    }

    fn include(&mut self, x0: i32, y0: i32, x1: i32, y1: i32, w: i32, h: i32) {
        self.x0 = self.x0.min(x0.max(0));
        self.y0 = self.y0.min(y0.max(0));
        self.x1 = self.x1.max(x1.min(w - 1));
        self.y1 = self.y1.max(y1.min(h - 1));
    }

    fn clear_buf(&self, buf: &mut [u8], w: usize) {
        if self.x0 > self.x1 || self.y0 > self.y1 {
            return;
        }
        let x0 = self.x0 as usize;
        let x1 = self.x1 as usize;
        for y in (self.y0 as usize)..=(self.y1 as usize) {
            let start = (y * w + x0) * 4;
            let end = (y * w + x1 + 1) * 4;
            buf[start..end].fill(0);
        }
    }
}

#[inline]
fn blend_px(buf: &mut [u8], w: usize, h: usize, x: i32, y: i32, rgb: [u8; 3], alpha: f32) {
    if x < 0 || y < 0 || x >= w as i32 || y >= h as i32 || alpha <= 0.001 {
        return;
    }
    let a = alpha.clamp(0.0, 1.0);
    let idx = (y as usize * w + x as usize) * 4;
    let dst_a = buf[idx + 3] as f32 / 255.0;
    let out_a = a + dst_a * (1.0 - a);
    if out_a <= 0.0001 {
        return;
    }
    let inv = 1.0 - a;
    buf[idx] = ((rgb[0] as f32 * a + buf[idx] as f32 * dst_a * inv) / out_a)
        .round()
        .clamp(0.0, 255.0) as u8;
    buf[idx + 1] = ((rgb[1] as f32 * a + buf[idx + 1] as f32 * dst_a * inv) / out_a)
        .round()
        .clamp(0.0, 255.0) as u8;
    buf[idx + 2] = ((rgb[2] as f32 * a + buf[idx + 2] as f32 * dst_a * inv) / out_a)
        .round()
        .clamp(0.0, 255.0) as u8;
    buf[idx + 3] = (out_a * 255.0).round().clamp(0.0, 255.0) as u8;
}

fn draw_ring(
    buf: &mut [u8],
    w: usize,
    h: usize,
    cx: f32,
    cy: f32,
    radius: f32,
    thickness: f32,
    rgb: [u8; 3],
    alpha: f32,
    dirty: &mut DirtyBox,
) {
    let half_t = thickness * 0.5;
    let pad = (radius + half_t + 2.0).ceil() as i32;
    let x0 = (cx as i32 - pad).max(0);
    let y0 = (cy as i32 - pad).max(0);
    let x1 = (cx as i32 + pad).min(w as i32 - 1);
    let y1 = (cy as i32 + pad).min(h as i32 - 1);
    dirty.include(x0, y0, x1, y1, w as i32, h as i32);

    for y in y0..=y1 {
        let dy = y as f32 + 0.5 - cy;
        for x in x0..=x1 {
            let dx = x as f32 + 0.5 - cx;
            let dist = (dx * dx + dy * dy).sqrt();
            let edge = (dist - radius).abs();
            if edge <= half_t + 1.0 {
                let cov = (half_t + 1.0 - edge).clamp(0.0, 1.0);
                blend_px(buf, w, h, x, y, rgb, alpha * cov);
            }
        }
    }
}

fn draw_disc(
    buf: &mut [u8],
    w: usize,
    h: usize,
    cx: f32,
    cy: f32,
    radius: f32,
    rgb: [u8; 3],
    alpha: f32,
    dirty: &mut DirtyBox,
) {
    let pad = (radius + 2.0).ceil() as i32;
    let x0 = (cx as i32 - pad).max(0);
    let y0 = (cy as i32 - pad).max(0);
    let x1 = (cx as i32 + pad).min(w as i32 - 1);
    let y1 = (cy as i32 + pad).min(h as i32 - 1);
    dirty.include(x0, y0, x1, y1, w as i32, h as i32);

    for y in y0..=y1 {
        let dy = y as f32 + 0.5 - cy;
        for x in x0..=x1 {
            let dx = x as f32 + 0.5 - cx;
            let dist = (dx * dx + dy * dy).sqrt();
            if dist <= radius + 1.0 {
                let cov = (radius + 1.0 - dist).clamp(0.0, 1.0);
                blend_px(buf, w, h, x, y, rgb, alpha * cov);
            }
        }
    }
}

fn draw_line(
    buf: &mut [u8],
    w: usize,
    h: usize,
    ax: f32,
    ay: f32,
    bx: f32,
    by: f32,
    thickness: f32,
    rgb: [u8; 3],
    alpha: f32,
    dirty: &mut DirtyBox,
) {
    let half_t = thickness * 0.5;
    let pad = (half_t + 2.0).ceil() as i32;
    let x0 = (ax.min(bx) as i32 - pad).max(0);
    let y0 = (ay.min(by) as i32 - pad).max(0);
    let x1 = (ax.max(bx) as i32 + pad).min(w as i32 - 1);
    let y1 = (ay.max(by) as i32 + pad).min(h as i32 - 1);
    dirty.include(x0, y0, x1, y1, w as i32, h as i32);

    let vx = bx - ax;
    let vy = by - ay;
    let len2 = (vx * vx + vy * vy).max(1e-6);

    for y in y0..=y1 {
        let py = y as f32 + 0.5;
        for x in x0..=x1 {
            let px = x as f32 + 0.5;
            let t = (((px - ax) * vx + (py - ay) * vy) / len2).clamp(0.0, 1.0);
            let dx = px - (ax + t * vx);
            let dy = py - (ay + t * vy);
            let dist = (dx * dx + dy * dy).sqrt();
            if dist <= half_t + 1.0 {
                let cov = (half_t + 1.0 - dist).clamp(0.0, 1.0);
                blend_px(buf, w, h, x, y, rgb, alpha * cov);
            }
        }
    }
}

fn point_in_poly(px: f32, py: f32, pts: &[(f32, f32)]) -> bool {
    let mut inside = false;
    let n = pts.len();
    let mut j = n - 1;
    for i in 0..n {
        let (xi, yi) = pts[i];
        let (xj, yj) = pts[j];
        let intersect = ((yi > py) != (yj > py)) && (px < (xj - xi) * (py - yi) / (yj - yi) + xi);
        if intersect {
            inside = !inside;
        }
        j = i;
    }
    inside
}

fn dist_to_poly_edges(px: f32, py: f32, pts: &[(f32, f32)]) -> f32 {
    let mut best = f32::MAX;
    let n = pts.len();
    for i in 0..n {
        let (ax, ay) = pts[i];
        let (bx, by) = pts[(i + 1) % n];
        let vx = bx - ax;
        let vy = by - ay;
        let len2 = (vx * vx + vy * vy).max(1e-6);
        let t = (((px - ax) * vx + (py - ay) * vy) / len2).clamp(0.0, 1.0);
        let dx = px - (ax + t * vx);
        let dy = py - (ay + t * vy);
        let d = (dx * dx + dy * dy).sqrt();
        if d < best {
            best = d;
        }
    }
    best
}

fn draw_arrow_cursor(
    buf: &mut [u8],
    w: usize,
    h: usize,
    tip_x: f32,
    tip_y: f32,
    scale: f32,
    is_windows: bool,
    fill_rgb: [u8; 3],
    outline_rgb: [u8; 3],
    shadow: bool,
    alpha: f32,
    dirty: &mut DirtyBox,
) {
    // Vertices relative to tip (0, 0), matching CursorOverlay.tsx SVG paths
    let raw: &[(f32, f32)] = if is_windows {
        &[
            (0.0, 0.0),
            (0.0, 19.0),
            (4.8, 14.6),
            (8.2, 22.2),
            (11.2, 20.9),
            (7.9, 13.4),
            (14.8, 13.0),
        ]
    } else {
        &[
            (0.0, 0.0),
            (0.0, 21.0),
            (6.0, 15.5),
            (10.2, 23.0),
            (13.4, 21.4),
            (9.2, 14.0),
            (17.5, 14.0),
        ]
    };

    let pts: Vec<(f32, f32)> = raw
        .iter()
        .map(|(x, y)| (tip_x + x * scale, tip_y + y * scale))
        .collect();

    let stroke_half = (1.15 * scale).max(1.0);
    let shadow_pad = if shadow { (5.0 * scale).ceil() as i32 } else { 0 };
    let pad = (stroke_half + 2.0).ceil() as i32 + shadow_pad;

    let min_x = pts.iter().map(|p| p.0).fold(f32::MAX, f32::min);
    let max_x = pts.iter().map(|p| p.0).fold(f32::MIN, f32::max);
    let min_y = pts.iter().map(|p| p.1).fold(f32::MAX, f32::min);
    let max_y = pts.iter().map(|p| p.1).fold(f32::MIN, f32::max);

    let x0 = (min_x as i32 - pad).max(0);
    let y0 = (min_y as i32 - pad).max(0);
    let x1 = (max_x as i32 + pad).min(w as i32 - 1);
    let y1 = (max_y as i32 + pad).min(h as i32 - 1);
    dirty.include(x0, y0, x1, y1, w as i32, h as i32);

    // Optional soft drop shadow
    if shadow {
        let sh_pts: Vec<(f32, f32)> = pts
            .iter()
            .map(|(x, y)| (x + 1.6 * scale, y + 2.6 * scale))
            .collect();
        let sh_r = 2.8 * scale;
        for y in y0..=y1 {
            let py = y as f32 + 0.5;
            for x in x0..=x1 {
                let px = x as f32 + 0.5;
                if point_in_poly(px, py, &sh_pts) {
                    blend_px(buf, w, h, x, y, [0, 0, 0], alpha * 0.42);
                } else {
                    let d = dist_to_poly_edges(px, py, &sh_pts);
                    if d < sh_r {
                        let falloff = (1.0 - d / sh_r).powi(2);
                        blend_px(buf, w, h, x, y, [0, 0, 0], alpha * 0.42 * falloff);
                    }
                }
            }
        }
    }

    // Main body + crisp outline
    for y in y0..=y1 {
        let py = y as f32 + 0.5;
        for x in x0..=x1 {
            let px = x as f32 + 0.5;
            let inside = point_in_poly(px, py, &pts);
            let edge_d = dist_to_poly_edges(px, py, &pts);
            if edge_d <= stroke_half + 0.85 {
                let cov = (stroke_half + 0.85 - edge_d).clamp(0.0, 1.0);
                if inside && edge_d < stroke_half - 0.5 {
                    blend_px(buf, w, h, x, y, outline_rgb, alpha);
                } else if inside {
                    // Blend fill under stroke
                    blend_px(buf, w, h, x, y, fill_rgb, alpha);
                    blend_px(buf, w, h, x, y, outline_rgb, alpha * cov);
                } else {
                    blend_px(buf, w, h, x, y, outline_rgb, alpha * cov);
                }
            } else if inside {
                blend_px(buf, w, h, x, y, fill_rgb, alpha);
            }
        }
    }
}

fn draw_spotlight(buf: &mut [u8], w: usize, h: usize, cx: f32, cy: f32, radius: f32, dim: f32) {
    let inner = radius * 0.55;
    let outer = radius.max(inner + 1.0);
    let span = outer - inner;
    let max_a = dim.clamp(0.0, 0.92);
    for y in 0..h {
        let dy = y as f32 + 0.5 - cy;
        let dy2 = dy * dy;
        let row = y * w * 4;
        for x in 0..w {
            let dx = x as f32 + 0.5 - cx;
            let dist = (dx * dx + dy2).sqrt();
            let a = if dist <= inner {
                0.0
            } else if dist >= outer {
                max_a
            } else {
                let t = (dist - inner) / span;
                max_a * t * t * (3.0 - 2.0 * t)
            };
            let idx = row + x * 4;
            buf[idx] = 0;
            buf[idx + 1] = 0;
            buf[idx + 2] = 0;
            buf[idx + 3] = (a * 255.0).round() as u8;
        }
    }
}

struct CursorSprite {
    w: usize,
    h: usize,
    rgba: Vec<u8>,
}

fn is_png_cursor_style(style: &str) -> bool {
    matches!(
        style,
        "win11-light"
            | "win11-dark"
            | "glass-lens"
            | "pixel-candy"
            | "pop-coral"
            | "prism-glow"
            | "star-sprout"
            | "studio-ink"
    )
}

fn resolve_cursor_png_path(style: &str) -> Option<PathBuf> {
    let rel = PathBuf::from("cursors").join(style).join("arrow.png");
    if let Ok(cwd) = std::env::current_dir() {
        for base in [cwd.join("public"), cwd.join("dist"), cwd.join("..").join("public")] {
            let cand = base.join(&rel);
            if cand.exists() {
                return Some(cand);
            }
        }
    }
    if let Ok(exe) = std::env::current_exe() {
        if let Some(dir) = exe.parent() {
            for base in [
                dir.join("public"),
                dir.join("resources"),
                dir.join("..").join("..").join("..").join("public"),
            ] {
                let cand = base.join(&rel);
                if cand.exists() {
                    return Some(cand);
                }
            }
        }
    }
    None
}

fn decode_cursor_sprite(ffmpeg: &Path, style: &str, target_px: usize) -> Option<CursorSprite> {
    let path = resolve_cursor_png_path(style)?;
    let dim = target_px.clamp(16, 160);
    let mut cmd = Command::new(ffmpeg);
    hide_window(&mut cmd);
    let out = cmd
        .args([
            "-loglevel",
            "error",
            "-i",
            &path.to_string_lossy(),
            "-vf",
            &format!("scale={}:{}:flags=lanczos", dim, dim),
            "-f",
            "rawvideo",
            "-pix_fmt",
            "rgba",
            "-",
        ])
        .output()
        .ok()?;
    if !out.status.success() || out.stdout.len() != dim * dim * 4 {
        return None;
    }
    Some(CursorSprite {
        w: dim,
        h: dim,
        rgba: out.stdout,
    })
}

fn blit_sprite(
    buf: &mut [u8],
    w: usize,
    h: usize,
    sprite: &CursorSprite,
    dst_x: f32,
    dst_y: f32,
    alpha: f32,
    dirty: &mut DirtyBox,
) {
    let x0 = dst_x.round() as i32;
    let y0 = dst_y.round() as i32;
    dirty.include(
        x0,
        y0,
        x0 + sprite.w as i32,
        y0 + sprite.h as i32,
        w as i32,
        h as i32,
    );
    for sy in 0..sprite.h {
        let py = y0 + sy as i32;
        if py < 0 || py >= h as i32 {
            continue;
        }
        for sx in 0..sprite.w {
            let px = x0 + sx as i32;
            if px < 0 || px >= w as i32 {
                continue;
            }
            let si = (sy * sprite.w + sx) * 4;
            let sa = (sprite.rgba[si + 3] as f32 / 255.0) * alpha;
            if sa > 0.005 {
                blend_px(
                    buf,
                    w,
                    h,
                    px,
                    py,
                    [sprite.rgba[si], sprite.rgba[si + 1], sprite.rgba[si + 2]],
                    sa,
                );
            }
        }
    }
}

/// Renders the animated cursor overlay for the concatenated main video track into a temporary
/// lossless RGBA `.mov` file. Returns `Ok(None)` if cursor is disabled or no main clip has cursor samples.
pub fn render_cursor_overlay(
    ffmpeg: &Path,
    project: &Project,
    main_clips: &[&Clip],
    w: u32,
    h: u32,
    fps: f64,
    total_dur: f64,
) -> Result<Option<TempCursorFile>, String> {
    let cfg: &CursorConfig = &project.cursor_config;
    if !cfg.enabled || total_dur <= 0.05 || w == 0 || h == 0 {
        return Ok(None);
    }

    // Build segment table matching `[vbase]` concat order
    let mut segments: Vec<CursorSegment<'_>> = Vec::new();
    let mut has_any_cursor = false;
    let mut cursor_t = 0.0f64;

    for clip in main_clips {
        let dur = clip.timeline_duration();
        let spd = if clip.speed <= 0.05 { 1.0 } else { clip.speed };
        if let Some(aid) = &clip.asset_id {
            if let Some(asset) = project.assets.iter().find(|a| &a.id == aid) {
                if !asset.cursor_events.is_empty() {
                    has_any_cursor = true;
                    // Exact padded media rect inside W x H (matches FFmpeg force_original_aspect_ratio=decrease + pad)
                    let aspect = if asset.width > 0 && asset.height > 0 {
                        asset.width as f64 / asset.height as f64
                    } else {
                        w as f64 / h as f64
                    };
                    let (rw, rh) = if (w as f64 / h as f64) > aspect {
                        (h as f64 * aspect, h as f64)
                    } else {
                        (w as f64, w as f64 / aspect)
                    };
                    let ox = (w as f64 - rw) * 0.5;
                    let oy = (h as f64 - rh) * 0.5;
                    segments.push(CursorSegment {
                        out_start: cursor_t,
                        out_end: cursor_t + dur,
                        source_start: clip.source_start,
                        speed: spd,
                        ox,
                        oy,
                        rw,
                        rh,
                        samples: &asset.cursor_events,
                    });
                }
            }
        }
        cursor_t += dur;
    }

    if !has_any_cursor {
        return Ok(None);
    }

    let tmp_path = std::env::temp_dir().join(format!(
        "cutcraft_cursor_{}.mov",
        uuid::Uuid::new_v4()
    ));

    let size_arg = format!("{}x{}", w, h);
    let fps_arg = format!("{:.3}", fps);
    let mut cmd = Command::new(ffmpeg);
    hide_window(&mut cmd);
    cmd.args([
        "-y",
        "-loglevel",
        "error",
        "-f",
        "rawvideo",
        "-pix_fmt",
        "rgba",
        "-s",
        &size_arg,
        "-r",
        &fps_arg,
        "-i",
        "-",
        "-c:v",
        "qtrle",
        "-pix_fmt",
        "argb",
    ])
    .arg(&tmp_path)
    .stdin(Stdio::piped())
    .stdout(Stdio::null())
    .stderr(Stdio::piped());

    let mut child = cmd
        .spawn()
        .map_err(|e| format!("Gagal memulai encoder overlay kursor: {}", e))?;

    let mut stdin = child
        .stdin
        .take()
        .ok_or_else(|| "Gagal membuka stdin encoder overlay kursor.".to_string())?;

    let wu = w as usize;
    let hu = h as usize;
    let mut frame_buf = vec![0u8; wu * hu * 4];
    let mut prev_dirty = DirtyBox::empty();

    let fill_rgb = parse_hex_rgb(&cfg.color, [11, 13, 18]);
    let outline_rgb = parse_hex_rgb(&cfg.outline_color, [255, 255, 255]);
    let accent_rgb = parse_hex_rgb(&cfg.ripple_color, [56, 189, 248]);
    let right_click_rgb = [244u8, 63, 94];

    // Scale UI pixels relative to 1080p reference height (so cursor looks proportional at 720p/1080p/4K)
    let res_scale = (h as f32 / 720.0).clamp(0.65, 3.0);
    let ripple_dur = cfg.ripple_duration.max(0.15);
    let is_spotlight = cfg.style == "spotlight";
    let total_frames = ((total_dur * fps).ceil() as usize).max(1);
    let png_sprite: Option<CursorSprite> = if is_png_cursor_style(&cfg.style) {
        let sprite_px = (28.0 * cfg.scale as f32 * res_scale).round() as usize;
        decode_cursor_sprite(ffmpeg, &cfg.style, sprite_px)
    } else {
        None
    };

    let write_res: Result<(), String> = (|| {
        for f in 0..total_frames {
            let t = f as f64 / fps;

            if is_spotlight {
                frame_buf.fill(0);
            } else {
                prev_dirty.clear_buf(&mut frame_buf, wu);
            }
            let mut dirty = DirtyBox::empty();

            if let Some(seg) = segments.iter().find(|s| t >= s.out_start && t < s.out_end) {
                let src_t = seg.source_start + (t - seg.out_start) * seg.speed;
                if let Some(st) = sample_smoothed_cursor(
                    seg.samples,
                    src_t,
                    cfg.smoothness,
                    ripple_dur.max(0.45),
                ) {
                    let mut fade = 1.0f32;
                    if cfg.hide_when_idle {
                        let over = st.idle_for - cfg.idle_timeout_sec;
                        if over > 0.0 {
                            fade = (1.0 - (over / 0.35) as f32).clamp(0.0, 1.0);
                        }
                    }

                    if fade > 0.01 {
                        let cx = (seg.ox + st.x.clamp(0.0, 1.0) * seg.rw) as f32;
                        let cy = (seg.oy + st.y.clamp(0.0, 1.0) * seg.rh) as f32;

                        if is_spotlight {
                            draw_spotlight(
                                &mut frame_buf,
                                wu,
                                hu,
                                cx,
                                cy,
                                cfg.spotlight_radius as f32 * res_scale,
                                cfg.spotlight_dim as f32 * fade,
                            );
                        }

                        let click_prog = st.click_age.map(|age| (age / ripple_dur).clamp(0.0, 1.0) as f32);
                        let bounce = match click_prog {
                            Some(p) => {
                                1.0 - (cfg.click_bounce as f32)
                                    * ((p * 2.5).min(1.0) * std::f32::consts::PI).sin()
                            }
                            None => 1.0,
                        };
                        let final_scale = (cfg.scale as f32 * bounce).max(0.2) * res_scale;
                        let body_alpha = (cfg.opacity as f32).clamp(0.05, 1.0) * fade;
                        let r_rgb = if st.button == "right" {
                            right_click_rgb
                        } else {
                            accent_rgb
                        };

                        // Click ripple ring
                        if cfg.click_ripple {
                            if let Some(p) = click_prog {
                                let base_r = cfg.ripple_size as f32 * res_scale;
                                let diam = base_r * 0.6 + p * base_r;
                                let r_alpha = (1.0 - p).max(0.0) * fade;
                                draw_ring(
                                    &mut frame_buf,
                                    wu,
                                    hu,
                                    cx,
                                    cy,
                                    diam * 0.5,
                                    3.0 * res_scale,
                                    r_rgb,
                                    r_alpha,
                                    &mut dirty,
                                );
                            }
                        }

                        // Cursor body by style (PNG sprite pack if available, otherwise crisp vector)
                        if let Some(ref sp) = png_sprite {
                            let tip_ratio = if cfg.style.starts_with("win11") { 2.0 / 28.0 } else { 4.0 / 28.0 };
                            blit_sprite(
                                &mut frame_buf,
                                wu,
                                hu,
                                sp,
                                cx - sp.w as f32 * tip_ratio,
                                cy - sp.h as f32 * tip_ratio,
                                body_alpha,
                                &mut dirty,
                            );
                        } else {
                        match cfg.style.as_str() {
                            "ring" => {
                                let rad = 14.0 * final_scale;
                                draw_disc(
                                    &mut frame_buf,
                                    wu,
                                    hu,
                                    cx,
                                    cy,
                                    rad,
                                    [255, 255, 255],
                                    body_alpha * 0.16,
                                    &mut dirty,
                                );
                                draw_ring(
                                    &mut frame_buf,
                                    wu,
                                    hu,
                                    cx,
                                    cy,
                                    rad,
                                    3.0 * final_scale,
                                    accent_rgb,
                                    body_alpha,
                                    &mut dirty,
                                );
                            }
                            "dot" => {
                                let rad = 7.7 * final_scale;
                                draw_disc(
                                    &mut frame_buf,
                                    wu,
                                    hu,
                                    cx,
                                    cy,
                                    rad + 2.8 * final_scale,
                                    outline_rgb,
                                    body_alpha * 0.85,
                                    &mut dirty,
                                );
                                draw_disc(
                                    &mut frame_buf,
                                    wu,
                                    hu,
                                    cx,
                                    cy,
                                    rad,
                                    accent_rgb,
                                    body_alpha,
                                    &mut dirty,
                                );
                            }
                            "crosshair" => {
                                let s = final_scale;
                                draw_ring(
                                    &mut frame_buf,
                                    wu,
                                    hu,
                                    cx,
                                    cy,
                                    8.0 * s,
                                    2.2 * s,
                                    accent_rgb,
                                    body_alpha,
                                    &mut dirty,
                                );
                                draw_line(&mut frame_buf, wu, hu, cx, cy - 13.0 * s, cx, cy - 5.0 * s, 2.4 * s, outline_rgb, body_alpha, &mut dirty);
                                draw_line(&mut frame_buf, wu, hu, cx, cy + 5.0 * s, cx, cy + 13.0 * s, 2.4 * s, outline_rgb, body_alpha, &mut dirty);
                                draw_line(&mut frame_buf, wu, hu, cx - 13.0 * s, cy, cx - 5.0 * s, cy, 2.4 * s, outline_rgb, body_alpha, &mut dirty);
                                draw_line(&mut frame_buf, wu, hu, cx + 5.0 * s, cy, cx + 13.0 * s, cy, 2.4 * s, outline_rgb, body_alpha, &mut dirty);
                                draw_disc(&mut frame_buf, wu, hu, cx, cy, 1.8 * s, accent_rgb, body_alpha, &mut dirty);
                            }
                            "pointer" => {
                                draw_arrow_cursor(
                                    &mut frame_buf,
                                    wu,
                                    hu,
                                    cx,
                                    cy,
                                    final_scale,
                                    false,
                                    accent_rgb,
                                    outline_rgb,
                                    cfg.shadow,
                                    body_alpha,
                                    &mut dirty,
                                );
                            }
                            "windows" => {
                                draw_arrow_cursor(
                                    &mut frame_buf,
                                    wu,
                                    hu,
                                    cx,
                                    cy,
                                    final_scale,
                                    true,
                                    fill_rgb,
                                    outline_rgb,
                                    cfg.shadow,
                                    body_alpha,
                                    &mut dirty,
                                );
                            }
                            _ => {
                                // "macos" & "spotlight"
                                draw_arrow_cursor(
                                    &mut frame_buf,
                                    wu,
                                    hu,
                                    cx,
                                    cy,
                                    final_scale,
                                    false,
                                    fill_rgb,
                                    outline_rgb,
                                    cfg.shadow,
                                    body_alpha,
                                    &mut dirty,
                                );
                            }
                        }
                        }
                    }
                }
            }

            prev_dirty = dirty;
            stdin
                .write_all(&frame_buf)
                .map_err(|e| format!("Gagal menulis frame kursor ke FFmpeg: {}", e))?;
        }
        Ok(())
    })();

    drop(stdin);
    let output = child
        .wait_with_output()
        .map_err(|e| format!("Gagal menyelesaikan encode kursor: {}", e))?;

    if let Err(e) = write_res {
        let _ = std::fs::remove_file(&tmp_path);
        return Err(e);
    }

    if !output.status.success() || !tmp_path.exists() {
        let _ = std::fs::remove_file(&tmp_path);
        let err = String::from_utf8_lossy(&output.stderr);
        return Err(format!("Encode overlay kursor gagal: {}", err.trim()));
    }

    Ok(Some(TempCursorFile { path: tmp_path }))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn hex_parsing_and_fallback() {
        assert_eq!(parse_hex_rgb("#38bdf8", [0, 0, 0]), [56, 189, 248]);
        assert_eq!(parse_hex_rgb("invalid", [1, 2, 3]), [1, 2, 3]);
    }

    #[test]
    fn smooth_cursor_sampling_and_click() {
        let samples = vec![
            CursorSample { time: 0.0, x: 0.1, y: 0.1, clicked: false, button: "left".into() },
            CursorSample { time: 0.5, x: 0.5, y: 0.5, clicked: true, button: "left".into() },
            CursorSample { time: 1.0, x: 0.9, y: 0.9, clicked: false, button: "left".into() },
        ];
        let st = sample_smoothed_cursor(&samples, 0.6, 0.5, 0.45).unwrap();
        assert!(st.x > 0.3 && st.x < 0.8);
        assert!(st.click_age.is_some());
        assert!((st.click_age.unwrap() - 0.1).abs() < 1e-6);
    }

    #[test]
    fn arrow_rasterizer_paints_pixels() {
        let mut buf = vec![0u8; 64 * 64 * 4];
        let mut dirty = DirtyBox::empty();
        draw_arrow_cursor(&mut buf, 64, 64, 20.0, 20.0, 1.2, false, [10, 10, 10], [255, 255, 255], true, 1.0, &mut dirty);
        let painted = buf.chunks_exact(4).filter(|px| px[3] > 0).count();
        assert!(painted > 50, "expected painted cursor pixels, got {}", painted);
    }
}
