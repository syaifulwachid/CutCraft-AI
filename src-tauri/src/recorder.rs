//! Native Windows FFmpeg screen recorder (`gdigrab`) with `-draw_mouse 0` support
//! to eliminate double cursors and browser sharing banners.

use crate::cursor_tracker::{CursorRecordingResult, CursorTrackerState};
use crate::media::resolve_binary;
use crate::studio::app_media_dir;
use serde::{Deserialize, Serialize};
use std::io::Write;
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::sync::Mutex;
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
pub struct CaptureSource {
    pub id: String,
    pub label: String,
    pub x: i32,
    pub y: i32,
    pub width: i32,
    pub height: i32,
    pub is_primary: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NativeRecordingResult {
    pub file_path: String,
    pub cursor_result: CursorRecordingResult,
}

struct ActiveCapture {
    child: Child,
    output_path: PathBuf,
    cursor_tracked: bool,
}

#[derive(Default)]
pub struct NativeRecorderState {
    active: Mutex<Option<ActiveCapture>>,
}

#[cfg(target_os = "windows")]
pub fn list_capture_sources() -> Vec<CaptureSource> {
    #[repr(C)]
    #[derive(Clone, Copy)]
    struct Rect {
        left: i32,
        top: i32,
        right: i32,
        bottom: i32,
    }

    #[repr(C)]
    struct MonitorInfo {
        cb_size: u32,
        rc_monitor: Rect,
        rc_work: Rect,
        dw_flags: u32,
    }

    type MonitorEnumProc = unsafe extern "system" fn(isize, isize, *mut Rect, isize) -> i32;

    extern "system" {
        fn EnumDisplayMonitors(
            hdc: isize,
            lprc_clip: *const Rect,
            lpfn_enum: MonitorEnumProc,
            dw_data: isize,
        ) -> i32;
        fn GetMonitorInfoW(hmonitor: isize, lpmi: *mut MonitorInfo) -> i32;
    }

    unsafe extern "system" fn enum_proc(
        hmonitor: isize,
        _hdc: isize,
        _rect: *mut Rect,
        dw_data: isize,
    ) -> i32 {
        let list = &mut *(dw_data as *mut Vec<(Rect, bool)>);
        let mut info = MonitorInfo {
            cb_size: std::mem::size_of::<MonitorInfo>() as u32,
            rc_monitor: Rect { left: 0, top: 0, right: 0, bottom: 0 },
            rc_work: Rect { left: 0, top: 0, right: 0, bottom: 0 },
            dw_flags: 0,
        };
        if GetMonitorInfoW(hmonitor, &mut info) != 0 {
            let is_primary = (info.dw_flags & 1) != 0;
            list.push((info.rc_monitor, is_primary));
        }
        1
    }

    let mut raw: Vec<(Rect, bool)> = Vec::new();
    unsafe {
        EnumDisplayMonitors(
            0,
            std::ptr::null(),
            enum_proc,
            (&mut raw as *mut Vec<(Rect, bool)>) as isize,
        );
    }

    // Put primary monitor first
    raw.sort_by_key(|(_, primary)| !*primary);

    let mut out: Vec<CaptureSource> = Vec::new();
    for (i, (r, primary)) in raw.iter().enumerate() {
        let w = (r.right - r.left).max(320);
        let h = (r.bottom - r.top).max(240);
        out.push(CaptureSource {
            id: format!("display-{}", i + 1),
            label: if *primary {
                format!("Display {} ({}×{} • Utama)", i + 1, w, h)
            } else {
                format!("Display {} ({}×{})", i + 1, w, h)
            },
            x: r.left,
            y: r.top,
            width: w,
            height: h,
            is_primary: *primary,
        });
    }

    if raw.len() > 1 {
        let min_x = raw.iter().map(|(r, _)| r.left).min().unwrap_or(0);
        let min_y = raw.iter().map(|(r, _)| r.top).min().unwrap_or(0);
        let max_x = raw.iter().map(|(r, _)| r.right).max().unwrap_or(1920);
        let max_y = raw.iter().map(|(r, _)| r.bottom).max().unwrap_or(1080);
        out.push(CaptureSource {
            id: "all-displays".to_string(),
            label: format!("Semua Layar ({}×{})", max_x - min_x, max_y - min_y),
            x: min_x,
            y: min_y,
            width: max_x - min_x,
            height: max_y - min_y,
            is_primary: false,
        });
    }

    if out.is_empty() {
        out.push(CaptureSource {
            id: "display-1".to_string(),
            label: "Display 1 (1920×1080)".to_string(),
            x: 0,
            y: 0,
            width: 1920,
            height: 1080,
            is_primary: true,
        });
    }

    out
}

#[cfg(not(target_os = "windows"))]
pub fn list_capture_sources() -> Vec<CaptureSource> {
    vec![CaptureSource {
        id: "display-1".to_string(),
        label: "Display 1 (1920×1080)".to_string(),
        x: 0,
        y: 0,
        width: 1920,
        height: 1080,
        is_primary: true,
    }]
}

fn detect_first_dshow_mic(ffmpeg: &Path) -> Option<String> {
    let mut cmd = Command::new(ffmpeg);
    hide_window(&mut cmd);
    let out = cmd
        .args(["-list_devices", "true", "-f", "dshow", "-i", "dummy"])
        .output()
        .ok()?;
    let stderr = String::from_utf8_lossy(&out.stderr);
    for line in stderr.lines() {
        if line.contains("(audio)") {
            if let Some(first_q) = line.find('"') {
                let rest = &line[first_q + 1..];
                if let Some(second_q) = rest.find('"') {
                    let name = rest[..second_q].trim();
                    if !name.is_empty() {
                        return Some(name.to_string());
                    }
                }
            }
        }
    }
    None
}

pub fn start_native_recording(
    app: &AppHandle,
    state: &NativeRecorderState,
    tracker: &CursorTrackerState,
    x: i32,
    y: i32,
    width: i32,
    height: i32,
    hide_os_cursor: bool,
    mic_enabled: bool,
    cursor_track: bool,
) -> Result<String, String> {
    let mut guard = state.active.lock().map_err(|_| "Recorder lock error".to_string())?;
    if guard.is_some() {
        return Err("Perekaman sedang berlangsung.".to_string());
    }

    let ffmpeg = resolve_binary(app, "ffmpeg");
    let dir = app_media_dir("recordings");
    let ts = chrono::Utc::now().format("%Y%m%d_%H%M%S").to_string();
    let out_path = dir.join(format!("screen_{}.mp4", ts));

    // Ensure even dimensions for yuv420p/libx264
    let w = (width.max(320) / 2) * 2;
    let h = (height.max(240) / 2) * 2;
    let size_arg = format!("{}x{}", w, h);

    let mic_name = if mic_enabled {
        detect_first_dshow_mic(&ffmpeg)
    } else {
        None
    };

    let mut cmd = Command::new(&ffmpeg);
    hide_window(&mut cmd);
    cmd.args([
        "-y",
        "-loglevel",
        "error",
        "-f",
        "gdigrab",
        "-framerate",
        "30",
        "-draw_mouse",
        if hide_os_cursor { "0" } else { "1" },
        "-offset_x",
        &x.to_string(),
        "-offset_y",
        &y.to_string(),
        "-video_size",
        &size_arg,
        "-i",
        "desktop",
    ]);

    if let Some(ref mic) = mic_name {
        cmd.args(["-f", "dshow", "-i", &format!("audio={}", mic)]);
    }

    cmd.args([
        "-c:v",
        "libx264",
        "-preset",
        "ultrafast",
        "-tune",
        "zerolatency",
        "-crf",
        "20",
        "-pix_fmt",
        "yuv420p",
        "-movflags",
        "+faststart",
    ]);

    if mic_name.is_some() {
        cmd.args(["-c:a", "aac", "-b:a", "128k"]);
    }

    cmd.arg(&out_path)
        .stdin(Stdio::piped())
        .stdout(Stdio::null())
        .stderr(Stdio::piped());

    let child = cmd
        .spawn()
        .map_err(|e| format!("Gagal memulai perekaman layar FFmpeg: {}", e))?;

    if cursor_track {
        tracker.start();
    }

    *guard = Some(ActiveCapture {
        child,
        output_path: out_path.clone(),
        cursor_tracked: cursor_track,
    });

    Ok(out_path.to_string_lossy().to_string())
}

pub fn stop_native_recording(
    state: &NativeRecorderState,
    tracker: &CursorTrackerState,
) -> Result<NativeRecordingResult, String> {
    let active = {
        let mut guard = state.active.lock().map_err(|_| "Recorder lock error".to_string())?;
        guard.take()
    };

    let mut cap = active.ok_or_else(|| "Tidak ada perekaman yang aktif.".to_string())?;

    let cursor_result = if cap.cursor_tracked {
        tracker.stop()
    } else {
        CursorRecordingResult {
            samples: vec![],
            suggested_zooms: vec![],
            total_clicks: 0,
        }
    };

    // Politely tell FFmpeg to finalize the MP4 container via 'q' on stdin
    if let Some(mut stdin) = cap.child.stdin.take() {
        let _ = stdin.write_all(b"q\n");
        let _ = stdin.flush();
    }

    let output = cap
        .child
        .wait_with_output()
        .map_err(|e| format!("Gagal menghentikan FFmpeg: {}", e))?;

    if !cap.output_path.exists() {
        let err = String::from_utf8_lossy(&output.stderr);
        return Err(format!("File rekaman tidak ditemukan: {}", err.trim()));
    }

    Ok(NativeRecordingResult {
        file_path: cap.output_path.to_string_lossy().to_string(),
        cursor_result,
    })
}
