use serde::{Deserialize, Serialize};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CursorSample {
    pub time: f64,
    pub x: f64, // 0.0..1.0 normalized screen X
    pub y: f64, // 0.0..1.0 normalized screen Y
    pub clicked: bool,
    pub button: String, // "" | "left" | "right"
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SuggestedZoomRegion {
    pub start_time: f64,
    pub duration: f64,
    pub scale: f64,
    pub x: f64,
    pub y: f64,
    pub click_count: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CursorRecordingResult {
    pub samples: Vec<CursorSample>,
    pub suggested_zooms: Vec<SuggestedZoomRegion>,
    pub total_clicks: usize,
}

pub struct CursorTrackerState {
    running: Arc<AtomicBool>,
    samples: Arc<Mutex<Vec<CursorSample>>>,
}

impl Default for CursorTrackerState {
    fn default() -> Self {
        Self {
            running: Arc::new(AtomicBool::new(false)),
            samples: Arc::new(Mutex::new(Vec::new())),
        }
    }
}

#[cfg(target_os = "windows")]
mod win_mouse {
    #[repr(C)]
    pub struct POINT {
        pub x: i32,
        pub y: i32,
    }

    #[link(name = "user32")]
    extern "system" {
        fn GetCursorPos(lpPoint: *mut POINT) -> i32;
        fn GetAsyncKeyState(vKey: i32) -> i16;
        fn GetSystemMetrics(nIndex: i32) -> i32;
    }

    pub fn read_cursor_normalized() -> (f64, f64, bool, bool) {
        unsafe {
            let mut pt = POINT { x: 0, y: 0 };
            let ok = GetCursorPos(&mut pt);
            let sw = GetSystemMetrics(0).max(1) as f64; // SM_CXSCREEN
            let sh = GetSystemMetrics(1).max(1) as f64; // SM_CYSCREEN
            let left = (GetAsyncKeyState(0x01) as u16 & 0x8000) != 0; // VK_LBUTTON
            let right = (GetAsyncKeyState(0x02) as u16 & 0x8000) != 0; // VK_RBUTTON
            if ok != 0 {
                (
                    (pt.x as f64 / sw).clamp(0.0, 1.0),
                    (pt.y as f64 / sh).clamp(0.0, 1.0),
                    left,
                    right,
                )
            } else {
                (0.5, 0.5, left, right)
            }
        }
    }
}

#[cfg(not(target_os = "windows"))]
mod win_mouse {
    pub fn read_cursor_normalized() -> (f64, f64, bool, bool) {
        (0.5, 0.5, false, false)
    }
}

impl CursorTrackerState {
    pub fn start(&self) {
        // Stop any previous run first
        self.running.store(false, Ordering::SeqCst);
        std::thread::sleep(Duration::from_millis(20));

        if let Ok(mut buf) = self.samples.lock() {
            buf.clear();
        }
        self.running.store(true, Ordering::SeqCst);

        let running = Arc::clone(&self.running);
        let samples = Arc::clone(&self.samples);

        std::thread::spawn(move || {
            let start = Instant::now();
            let mut prev_left = false;
            let mut prev_right = false;
            let mut last_x = -1.0f64;
            let mut last_y = -1.0f64;
            let mut last_recorded_t = -1.0f64;

            while running.load(Ordering::SeqCst) {
                let t = start.elapsed().as_secs_f64();
                let (x, y, left, right) = win_mouse::read_cursor_normalized();

                let left_click_edge = left && !prev_left;
                let right_click_edge = right && !prev_right;
                let clicked = left_click_edge || right_click_edge;
                prev_left = left;
                prev_right = right;

                let moved = (x - last_x).abs() > 0.0018 || (y - last_y).abs() > 0.0018;
                let heartbeat = (t - last_recorded_t) >= 0.12;

                if clicked || moved || heartbeat {
                    last_x = x;
                    last_y = y;
                    last_recorded_t = t;

                    if let Ok(mut buf) = samples.lock() {
                        if buf.len() < 60_000 {
                            buf.push(CursorSample {
                                time: (t * 1000.0).round() / 1000.0,
                                x: (x * 10000.0).round() / 10000.0,
                                y: (y * 10000.0).round() / 10000.0,
                                clicked,
                                button: if left_click_edge {
                                    "left".to_string()
                                } else if right_click_edge {
                                    "right".to_string()
                                } else {
                                    String::new()
                                },
                            });
                        }
                    }
                }

                std::thread::sleep(Duration::from_millis(16)); // ~60 Hz native polling
            }
        });
    }

    pub fn stop(&self) -> CursorRecordingResult {
        self.running.store(false, Ordering::SeqCst);
        std::thread::sleep(Duration::from_millis(25));

        let data = self
            .samples
            .lock()
            .map(|b| b.clone())
            .unwrap_or_default();

        let clicks: Vec<&CursorSample> = data.iter().filter(|s| s.clicked).collect();
        let total_clicks = clicks.len();
        let suggested_zooms = cluster_clicks_to_zooms(&clicks);

        CursorRecordingResult {
            samples: data,
            suggested_zooms,
            total_clicks,
        }
    }
}

/// OpenScreen-style Smart Auto-Zoom clustering:
/// Groups nearby clicks (in time & space) into silky Zoom-In -> Follow -> Zoom-Out regions
pub fn cluster_clicks_to_zooms(clicks: &[&CursorSample]) -> Vec<SuggestedZoomRegion> {
    if clicks.is_empty() {
        return vec![];
    }

    let mut groups: Vec<Vec<&CursorSample>> = Vec::new();
    for &c in clicks {
        if let Some(last_group) = groups.last_mut() {
            let prev = last_group.last().unwrap();
            let dt = c.time - prev.time;
            let dist = ((c.x - prev.x).powi(2) + (c.y - prev.y).powi(2)).sqrt();
            if dt <= 2.4 && dist <= 0.35 {
                last_group.push(c);
                continue;
            }
        }
        groups.push(vec![c]);
    }

    let mut regions = Vec::new();
    let mut prev_end = 0.0f64;

    for g in groups {
        let first_t = g.first().unwrap().time;
        let last_t = g.last().unwrap().time;
        // Skip clicks right at 0.0-0.4s (usually clicking "Start Recording" button!)
        if first_t < 0.45 && g.len() == 1 {
            continue;
        }

        let start = (first_t - 0.35).max(prev_end + 0.15);
        let raw_dur = (last_t - first_t) + 2.2;
        let duration = raw_dur.clamp(2.2, 6.5);
        let avg_x = g.iter().map(|c| c.x).sum::<f64>() / g.len() as f64;
        let avg_y = g.iter().map(|c| c.y).sum::<f64>() / g.len() as f64;

        regions.push(SuggestedZoomRegion {
            start_time: (start * 100.0).round() / 100.0,
            duration: (duration * 100.0).round() / 100.0,
            scale: 1.65,
            x: (avg_x.clamp(0.12, 0.88) * 100.0).round() / 100.0,
            y: (avg_y.clamp(0.12, 0.88) * 100.0).round() / 100.0,
            click_count: g.len(),
        });
        prev_end = start + duration;
    }

    regions
}
