use crate::media::resolve_binary;
use crate::studio::app_media_dir;
use serde::{Deserialize, Serialize};
use std::f64::consts::PI;
use std::fs;
use std::path::PathBuf;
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
pub struct ModelItemStatus {
    pub id: String,
    pub name: String,
    pub repo: String,
    pub category: String, // "vision" | "audio"
    pub installed: bool,
    pub size_label: String,
    pub local_path: String,
    pub description: String,
    pub can_one_click_download: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SidecarEnvironmentStatus {
    pub python_found: bool,
    pub python_version: String,
    pub onnxruntime_installed: bool,
    pub opencv_installed: bool,
    pub sidecar_script_found: bool,
    pub models_dir: String,
    pub models: Vec<ModelItemStatus>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct AudioFeedbackMemory {
    pub liked_styles: Vec<String>,
    pub disliked_styles: Vec<String>,
    pub user_notes: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VisionProcessResult {
    pub output_path: String,
    pub engine_used: String,
    pub message: String,
}

pub fn models_dir() -> PathBuf {
    let base = dirs::data_local_dir()
        .or_else(dirs::config_dir)
        .unwrap_or_else(|| PathBuf::from("."));
    let dir = base.join("CutCraftAI").join("models");
    let _ = fs::create_dir_all(&dir);
    dir
}

fn feedback_path() -> PathBuf {
    let base = dirs::config_dir().unwrap_or_else(|| PathBuf::from("."));
    let dir = base.join("CutCraftAI");
    let _ = fs::create_dir_all(&dir);
    dir.join("audio_preferences.json")
}

pub fn load_audio_feedback() -> AudioFeedbackMemory {
    if let Ok(raw) = fs::read_to_string(feedback_path()) {
        if let Ok(parsed) = serde_json::from_str(&raw) {
            return parsed;
        }
    }
    AudioFeedbackMemory::default()
}

pub fn save_audio_feedback(mem: &AudioFeedbackMemory) -> Result<(), String> {
    let json = serde_json::to_string_pretty(mem).map_err(|e| e.to_string())?;
    fs::write(feedback_path(), json).map_err(|e| e.to_string())
}

pub fn resolve_sidecar_script() -> Option<PathBuf> {
    if let Ok(cwd) = std::env::current_dir() {
        let candidates = [
            cwd.join("ai-sidecar").join("worker.py"),
            cwd.join("..").join("ai-sidecar").join("worker.py"),
        ];
        for c in candidates {
            if c.exists() {
                return Some(c);
            }
        }
    }
    if let Ok(exe) = std::env::current_exe() {
        if let Some(dir) = exe.parent() {
            let candidates = [
                dir.join("ai-sidecar").join("worker.py"),
                dir.join("..").join("..").join("..").join("ai-sidecar").join("worker.py"),
            ];
            for c in candidates {
                if c.exists() {
                    return Some(c);
                }
            }
        }
    }
    None
}

/// Prefer ONNX-compatible Python (3.12 / 3.11 / 3.13 / 3.10) before falling back to PATH `python` (which may be 3.15+)
pub fn resolve_python_exe() -> String {
    if let Some(local_app) = dirs::data_local_dir() {
        for ver in ["Python312", "Python311", "Python313", "Python310"] {
            let candidate = local_app.join("Programs").join("Python").join(ver).join("python.exe");
            if candidate.exists() {
                return candidate.to_string_lossy().to_string();
            }
        }
    }
    "python".to_string()
}

pub fn inspect_sidecar_environment() -> SidecarEnvironmentStatus {
    let mdir = models_dir();
    let rvm_path = mdir.join("rvm_mobilenetv3_fp32.onnx");
    let mmaudio_dir = mdir.join("MMAudio");
    let acestep_dir = mdir.join("ACE-Step-1.5");

    let mut py_cmd = Command::new(resolve_python_exe());
    hide_window(&mut py_cmd);
    let py_ver = py_cmd
        .arg("--version")
        .output()
        .ok()
        .filter(|o| o.status.success())
        .map(|o| String::from_utf8_lossy(&o.stdout).trim().to_string());

    let python_found = py_ver.is_some();
    let mut onnx_ok = false;
    let mut cv2_ok = false;

    if python_found {
        let mut check_cmd = Command::new(resolve_python_exe());
        hide_window(&mut check_cmd);
        if let Ok(out) = check_cmd
            .args([
                "-c",
                "import importlib.util as u; print(int(u.find_spec('onnxruntime') is not None), int(u.find_spec('cv2') is not None))",
            ])
            .output()
        {
            let s = String::from_utf8_lossy(&out.stdout);
            let parts: Vec<&str> = s.split_whitespace().collect();
            if parts.len() >= 2 {
                onnx_ok = parts[0] == "1";
                cv2_ok = parts[1] == "1";
            }
        }
    }

    let models = vec![
        ModelItemStatus {
            id: "rvm-onnx".to_string(),
            name: "RobustVideoMatting (MobileNetV3 ONNX)".to_string(),
            repo: "PeterL1n/RobustVideoMatting".to_string(),
            category: "vision".to_string(),
            installed: rvm_path.exists(),
            size_label: "14.4 MB".to_string(),
            local_path: rvm_path.to_string_lossy().to_string(),
            description: "Rotoscoping lokal super ringan (CPU/DirectML) untuk efek teks di belakang subjek.".to_string(),
            can_one_click_download: true,
        },
        ModelItemStatus {
            id: "gaze-cam".to_string(),
            name: "Eye Contact Correction (OpenCV/Iris)".to_string(),
            repo: "WangWilly/gaze-correction-cam".to_string(),
            category: "vision".to_string(),
            installed: cv2_ok,
            size_label: "Lightweight CV".to_string(),
            local_path: mdir.to_string_lossy().to_string(),
            description: "Koreksi arah tatapan mata ke lensa kamera saat membaca skrip.".to_string(),
            can_one_click_download: false,
        },
        ModelItemStatus {
            id: "sfx-studio".to_string(),
            name: "Local SFX Engine (Built-in DSP + MMAudio)".to_string(),
            repo: "hkchengrex/MMAudio".to_string(),
            category: "audio".to_string(),
            installed: true, // Built-in procedural SFX works 100% offline immediately!
            size_label: if mmaudio_dir.exists() { "DSP + MMAudio" } else { "Built-in 0 MB" }.to_string(),
            local_path: mmaudio_dir.to_string_lossy().to_string(),
            description: "Auto-SFX lokal siap pakai (Whoosh, Pop, Riser, Impact, Chime) + dukungan opsional MMAudio.".to_string(),
            can_one_click_download: false,
        },
        ModelItemStatus {
            id: "bgm-studio".to_string(),
            name: "Mood-Aware BGM (Built-in Synth + ACE-Step 1.5)".to_string(),
            repo: "ace-step/ACE-Step-1.5".to_string(),
            category: "audio".to_string(),
            installed: true, // Built-in copyright-free mood synth works 100% offline immediately!
            size_label: if acestep_dir.exists() { "Synth + ACE-Step" } else { "Built-in 0 MB" }.to_string(),
            local_path: acestep_dir.to_string_lossy().to_string(),
            description: "Musik latar bebas copyright sesuai mood + Iterative Feedback Memory + opsi ACE-Step 1.5.".to_string(),
            can_one_click_download: false,
        },
    ];

    SidecarEnvironmentStatus {
        python_found,
        python_version: py_ver.unwrap_or_else(|| "Not found".to_string()),
        onnxruntime_installed: onnx_ok,
        opencv_installed: cv2_ok,
        sidecar_script_found: resolve_sidecar_script().is_some(),
        models_dir: mdir.to_string_lossy().to_string(),
        models,
    }
}

/// Downloads the official 14.4MB RobustVideoMatting ONNX model directly from GitHub Releases
pub async fn download_rvm_onnx_model() -> Result<String, String> {
    let out_path = models_dir().join("rvm_mobilenetv3_fp32.onnx");
    let url = "https://github.com/PeterL1n/RobustVideoMatting/releases/download/v1.0.0/rvm_mobilenetv3_fp32.onnx";

    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(180))
        .build()
        .map_err(|e| e.to_string())?;

    let resp = client
        .get(url)
        .header("User-Agent", "CutCraft-AI")
        .send()
        .await
        .map_err(|e| format!("Gagal mengunduh model RVM ONNX: {}", e))?;

    if !resp.status().is_success() {
        return Err(format!("Download RVM ONNX HTTP {}", resp.status()));
    }

    let bytes = resp
        .bytes()
        .await
        .map_err(|e| format!("Gagal membaca stream model: {}", e))?;

    fs::write(&out_path, &bytes).map_err(|e| format!("Gagal menyimpan model: {}", e))?;
    Ok(out_path.to_string_lossy().to_string())
}

/// Installs lightweight Python vision dependencies (onnxruntime, opencv-python-headless, numpy)
pub fn install_python_vision_deps() -> Result<String, String> {
    let mut cmd = Command::new(resolve_python_exe());
    hide_window(&mut cmd);
    let out = cmd
        .args([
            "-m",
            "pip",
            "install",
            "--quiet",
            "onnxruntime",
            "opencv-python-headless",
            "numpy",
        ])
        .output()
        .map_err(|e| format!("Gagal menjalankan pip: {}", e))?;

    if !out.status.success() {
        let err = String::from_utf8_lossy(&out.stderr);
        return Err(format!(
            "Pip install gagal: {}",
            err.lines().rev().take(6).collect::<Vec<_>>().into_iter().rev().collect::<Vec<_>>().join("\n")
        ));
    }
    Ok("Paket onnxruntime, opencv-python-headless, dan numpy berhasil dipasang!".to_string())
}

// =========================================================================
// PURE RUST LOCAL AUDIO DSP (100% OFFLINE • 0 TOKEN • COPYRIGHT-FREE)
// =========================================================================

fn write_wav_stereo(path: &PathBuf, sample_rate: u32, left: &[f32], right: &[f32]) -> Result<(), String> {
    let num_samples = left.len().min(right.len());
    let num_channels: u16 = 2;
    let bits_per_sample: u16 = 16;
    let byte_rate = sample_rate * (num_channels as u32) * (bits_per_sample as u32 / 8);
    let block_align = num_channels * (bits_per_sample / 8);
    let data_size = (num_samples * (block_align as usize)) as u32;

    let mut buf = Vec::with_capacity(44 + data_size as usize);
    buf.extend_from_slice(b"RIFF");
    buf.extend_from_slice(&(36 + data_size).to_le_bytes());
    buf.extend_from_slice(b"WAVE");
    buf.extend_from_slice(b"fmt ");
    buf.extend_from_slice(&16u32.to_le_bytes());
    buf.extend_from_slice(&1u16.to_le_bytes()); // PCM
    buf.extend_from_slice(&num_channels.to_le_bytes());
    buf.extend_from_slice(&sample_rate.to_le_bytes());
    buf.extend_from_slice(&byte_rate.to_le_bytes());
    buf.extend_from_slice(&block_align.to_le_bytes());
    buf.extend_from_slice(&bits_per_sample.to_le_bytes());
    buf.extend_from_slice(b"data");
    buf.extend_from_slice(&data_size.to_le_bytes());

    for i in 0..num_samples {
        let l = (left[i].clamp(-0.98, 0.98) * 32767.0) as i16;
        let r = (right[i].clamp(-0.98, 0.98) * 32767.0) as i16;
        buf.extend_from_slice(&l.to_le_bytes());
        buf.extend_from_slice(&r.to_le_bytes());
    }

    fs::write(path, buf).map_err(|e| format!("Gagal menulis WAV: {}", e))
}

fn pseudo_noise(seed: &mut u64) -> f64 {
    *seed = seed.wrapping_mul(6364136223846793005).wrapping_add(1442695040888963407);
    let v = ((*seed >> 33) as f64) / (u32::MAX as f64);
    v * 2.0 - 1.0
}

/// Generates crisp studio Sound Effects locally (0 token, instant!)
pub fn generate_local_sfx(preset: &str, duration_sec: f64) -> Result<String, String> {
    let sr = 44100u32;
    let dur = duration_sec.clamp(0.18, 4.0);
    let n = (dur * sr as f64) as usize;
    let mut left = vec![0.0f32; n];
    let mut right = vec![0.0f32; n];
    let mut seed = chrono::Utc::now().timestamp_nanos_opt().unwrap_or(1337) as u64;
    let mut lp_l = 0.0f64;
    let mut lp_r = 0.0f64;

    for i in 0..n {
        let t = i as f64 / sr as f64;
        let p = t / dur; // 0..1

        let (sl, sr_val) = match preset {
            "whoosh" => {
                // Filtered stereo noise sweep + subtle sub sine
                let env = (PI * p).sin().powf(1.6);
                let cutoff = 0.03 + 0.35 * (PI * p).sin();
                let nl = pseudo_noise(&mut seed);
                let nr = pseudo_noise(&mut seed);
                lp_l += cutoff * (nl - lp_l);
                lp_r += cutoff * (nr - lp_r);
                let pan = 0.5 + 0.4 * (p * 2.0 - 1.0);
                let sub = (2.0 * PI * (90.0 + 180.0 * (PI * p).sin()) * t).sin() * 0.22;
                ((lp_l * (1.0 - pan * 0.4) + sub) * env * 0.9, (lp_r * (0.6 + pan * 0.4) + sub) * env * 0.9)
            }
            "pop" => {
                let env = (-t * 28.0).exp() * (t * 260.0).min(1.0);
                let freq = 220.0 + 520.0 * (-t * 24.0).exp();
                let sig = (2.0 * PI * freq * t).sin() * env * 0.85;
                (sig, sig)
            }
            "click" => {
                let env = (-t * 75.0).exp();
                let sig = ((2.0 * PI * 1400.0 * t).sin() * 0.6 + pseudo_noise(&mut seed) * 0.4) * env * 0.8;
                (sig, sig)
            }
            "chime" => {
                // Bright pleasant triad chime (C6-E6-G6)
                let env = (-t * 4.2).exp() * (t * 80.0).min(1.0);
                let s1 = (2.0 * PI * 1046.5 * t).sin();
                let s2 = (2.0 * PI * 1318.5 * t).sin() * 0.7;
                let s3 = (2.0 * PI * 1568.0 * t).sin() * 0.5;
                let sig = (s1 + s2 + s3) * 0.3 * env;
                (sig, sig * 0.96)
            }
            "impact" => {
                let env = (-t * 4.8).exp() * (t * 140.0).min(1.0);
                let sub = (2.0 * PI * (120.0 * (-t * 6.0).exp() + 42.0) * t).sin();
                let n_hit = pseudo_noise(&mut seed) * (-t * 18.0).exp() * 0.45;
                let sig = (sub * 0.85 + n_hit) * env;
                (sig, sig)
            }
            "riser" => {
                let env = p.powf(2.0) * (1.0 - ((p - 0.92).max(0.0) / 0.08));
                let freq = 110.0 + 880.0 * p.powf(2.2);
                let tone = (2.0 * PI * freq * t).sin() * 0.55;
                let air = pseudo_noise(&mut seed) * 0.25;
                lp_l += (0.04 + 0.4 * p) * (air - lp_l);
                let sig = (tone + lp_l) * env * 0.8;
                (sig, sig * (0.85 + 0.15 * (t * 12.0).sin()))
            }
            _ => {
                // Tech pulse
                let env = (-t * 12.0).exp() * (t * 120.0).min(1.0);
                let sig = ((2.0 * PI * 660.0 * t).sin() + 0.4 * (2.0 * PI * 990.0 * t).sin()) * env * 0.5;
                (sig, sig)
            }
        };

        left[i] = sl as f32;
        right[i] = sr_val as f32;
    }

    let dir = app_media_dir("sfx");
    let ts = chrono::Utc::now().timestamp_millis();
    let out_path = dir.join(format!("sfx_{}_{}.wav", preset, ts));
    write_wav_stereo(&out_path, sr, &left, &right)?;
    Ok(out_path.to_string_lossy().to_string())
}

/// Generates 100% copyright-free Mood-Aware Background Music locally (0 token, offline!)
pub fn generate_local_bgm(mood: &str, duration_sec: f64, bpm: f64) -> Result<String, String> {
    let sr = 44100u32;
    let dur = duration_sec.clamp(4.0, 90.0);
    let n = (dur * sr as f64) as usize;
    let mut left = vec![0.0f32; n];
    let mut right = vec![0.0f32; n];

    // Chord progressions in Hz per mood (4-bar loop)
    let chords: Vec<[f64; 4]> = match mood {
        "suspense" => vec![
            [110.0, 220.0, 261.63, 329.63], // Am
            [103.83, 207.65, 246.94, 329.63], // E/G#
            [98.0, 196.0, 246.94, 293.66], // G
            [87.31, 174.61, 220.0, 261.63], // F
        ],
        "triumphant" => vec![
            [130.81, 261.63, 329.63, 392.0], // C
            [146.83, 293.66, 369.99, 440.0], // D
            [164.81, 329.63, 392.0, 493.88], // Em
            [196.0, 293.66, 392.0, 493.88], // G
        ],
        "inspirational" => vec![
            [130.81, 261.63, 329.63, 392.0], // C
            [196.0, 246.94, 293.66, 392.0], // G
            [110.0, 220.0, 261.63, 329.63], // Am
            [174.61, 220.0, 261.63, 349.23], // F
        ],
        "lofi" => vec![
            [146.83, 261.63, 329.63, 349.23], // Dm9
            [196.0, 246.94, 293.66, 349.23], // G7
            [130.81, 246.94, 329.63, 392.0], // Cmaj7
            [110.0, 220.0, 261.63, 392.0], // Am7
        ],
        _ => vec![
            // "tech" / upbeat modern explainer
            [110.0, 220.0, 261.63, 329.63],
            [174.61, 220.0, 261.63, 329.63],
            [130.81, 261.63, 329.63, 392.0],
            [196.0, 246.94, 293.66, 392.0],
        ],
    };

    let beat_sec = 60.0 / bpm.clamp(65.0, 150.0);
    let bar_sec = beat_sec * 4.0;

    for i in 0..n {
        let t = i as f64 / sr as f64;
        let bar_idx = ((t / bar_sec) as usize) % chords.len();
        let chord = chords[bar_idx];
        let beat_phase = (t % beat_sec) / beat_sec;
        let half_beat = (t % (beat_sec * 0.5)) / (beat_sec * 0.5);

        // Smooth fade-in and fade-out
        let fade_in = (t / 1.2).min(1.0);
        let fade_out = ((dur - t) / 1.5).clamp(0.0, 1.0);
        let master_env = fade_in * fade_out;

        // Warm stereo pad
        let mut pad_l = 0.0;
        let mut pad_r = 0.0;
        for (idx, &freq) in chord.iter().enumerate() {
            let detune = 1.0 + (idx as f64 - 1.5) * 0.0022;
            let wave_l = (2.0 * PI * freq * t).sin() + 0.25 * (2.0 * PI * freq * 2.0 * t).sin();
            let wave_r = (2.0 * PI * freq * detune * t).sin() + 0.22 * (2.0 * PI * freq * 2.0 * detune * t).sin();
            let weight = if idx == 0 { 0.35 } else { 0.16 };
            pad_l += wave_l * weight;
            pad_r += wave_r * weight;
        }

        // Gentle arpeggio pluck synced to BPM
        let arp_step = ((t / (beat_sec * 0.5)) as usize) % 4;
        let arp_freq = chord[arp_step] * 2.0;
        let arp_env = (-half_beat * 5.5).exp() * (half_beat * 40.0).min(1.0);
        let arp = (2.0 * PI * arp_freq * t).sin() * arp_env * 0.14;

        // Subtle soft kick pulse on beat
        let kick_env = (-beat_phase * 14.0).exp();
        let kick_freq = 55.0 + 70.0 * (-beat_phase * 22.0).exp();
        let kick = if mood == "suspense" {
            (2.0 * PI * kick_freq * t).sin() * kick_env * 0.12
        } else {
            (2.0 * PI * kick_freq * t).sin() * kick_env * 0.22
        };

        let out_l = (pad_l * 0.55 + arp * 0.8 + kick) * master_env * 0.65;
        let out_r = (pad_r * 0.55 + arp * 1.15 + kick) * master_env * 0.65;
        left[i] = out_l as f32;
        right[i] = out_r as f32;
    }

    let dir = app_media_dir("bgm");
    let ts = chrono::Utc::now().timestamp_millis();
    let out_path = dir.join(format!("bgm_{}_{}.wav", mood, ts));
    write_wav_stereo(&out_path, sr, &left, &right)?;
    Ok(out_path.to_string_lossy().to_string())
}

/// Runs the local Python/ONNX vision sidecar on-demand (0 RAM when idle)
pub fn run_vision_sidecar(
    app: &AppHandle,
    task: &str, // "rotoscope" | "gaze"
    input_path: &str,
    overlay_text: Option<&str>,
    primary_color: Option<&str>,
) -> Result<VisionProcessResult, String> {
    let script = resolve_sidecar_script().ok_or_else(|| {
        "ai-sidecar/worker.py tidak ditemukan di folder proyek.".to_string()
    })?;
    let out_dir = app_media_dir("ai_processed");
    let ts = chrono::Utc::now().timestamp();
    let out_path = out_dir.join(format!("{}_{}.mp4", task, ts));
    let ffmpeg = resolve_binary(app, "ffmpeg");
    let rvm_model = models_dir().join("rvm_mobilenetv3_fp32.onnx");

    let payload = serde_json::json!({
        "task": task,
        "inputPath": input_path,
        "outputPath": out_path.to_string_lossy(),
        "ffmpegPath": ffmpeg.to_string_lossy(),
        "rvmModelPath": rvm_model.to_string_lossy(),
        "overlayText": overlay_text.unwrap_or("CUTRAFT AI"),
        "primaryColor": primary_color.unwrap_or("#38bdf8")
    });

    let mut cmd = Command::new(resolve_python_exe());
    hide_window(&mut cmd);
    let output = cmd
        .arg(&script)
        .arg(payload.to_string())
        .output()
        .map_err(|e| format!("Gagal menjalankan Python sidecar: {}", e))?;

    let stdout = String::from_utf8_lossy(&output.stdout);
    let stderr = String::from_utf8_lossy(&output.stderr);

    if !output.status.success() {
        return Err(format!(
            "AI Vision Worker gagal:\n{}\n{}",
            stdout.trim(),
            stderr.lines().rev().take(8).collect::<Vec<_>>().into_iter().rev().collect::<Vec<_>>().join("\n")
        ));
    }

    // Parse last JSON line from stdout
    if let Some(last_json) = stdout.lines().rev().find(|l| l.trim().starts_with('{')) {
        if let Ok(parsed) = serde_json::from_str::<VisionProcessResult>(last_json) {
            return Ok(parsed);
        }
    }

    if out_path.exists() {
        Ok(VisionProcessResult {
            output_path: out_path.to_string_lossy().to_string(),
            engine_used: format!("Python Sidecar ({})", task),
            message: "Proses selesai.".to_string(),
        })
    } else {
        Err(format!("Output tidak dihasilkan oleh sidecar.\n{}", stdout))
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TranscriptSegment {
    pub start: f64,
    pub end: f64,
    pub text: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TranscriptionResult {
    pub engine_used: String,
    pub language: String,
    pub segments: Vec<TranscriptSegment>,
    pub srt: String,
    pub message: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TranscriptHighlight {
    pub start: f64,
    pub end: f64,
    pub duration: f64,
    pub score: f64,
    pub text: String,
    pub reason: String,
}

pub fn format_srt_timestamp(sec: f64) -> String {
    let safe = sec.max(0.0);
    let total_ms = (safe * 1000.0).round() as u64;
    let h = total_ms / 3_600_000;
    let m = (total_ms % 3_600_000) / 60_000;
    let s = (total_ms % 60_000) / 1_000;
    let ms = total_ms % 1_000;
    format!("{:02}:{:02}:{:02},{:03}", h, m, s, ms)
}

pub fn segments_to_srt(segments: &[TranscriptSegment]) -> String {
    segments
        .iter()
        .enumerate()
        .map(|(i, s)| {
            format!(
                "{}\n{} --> {}\n{}\n",
                i + 1,
                format_srt_timestamp(s.start),
                format_srt_timestamp(s.end),
                s.text.trim()
            )
        })
        .collect::<Vec<_>>()
        .join("\n")
}

/// Runs optional local Whisper transcription via on-demand Python sidecar (0 RAM when idle, 100% offline).
pub fn run_local_transcription(
    app: &AppHandle,
    input_path: &str,
    language: Option<&str>,
    model_size: Option<&str>,
) -> Result<TranscriptionResult, String> {
    let script = resolve_sidecar_script().ok_or_else(|| {
        "ai-sidecar/worker.py tidak ditemukan di folder proyek.".to_string()
    })?;
    let ffmpeg = resolve_binary(app, "ffmpeg");
    let payload = serde_json::json!({
        "task": "transcribe",
        "inputPath": input_path,
        "ffmpegPath": ffmpeg.to_string_lossy(),
        "language": language.unwrap_or(""),
        "modelSize": model_size.unwrap_or("base"),
    });

    let mut cmd = Command::new(resolve_python_exe());
    hide_window(&mut cmd);
    let output = cmd
        .arg(&script)
        .arg(payload.to_string())
        .output()
        .map_err(|e| format!("Gagal menjalankan Python sidecar untuk transkripsi: {}", e))?;

    let stdout = String::from_utf8_lossy(&output.stdout);
    let stderr = String::from_utf8_lossy(&output.stderr);

    if !output.status.success() {
        let err_tail = stderr
            .lines()
            .rev()
            .take(6)
            .collect::<Vec<_>>()
            .into_iter()
            .rev()
            .collect::<Vec<_>>()
            .join("\n");
        return Err(format!("Transkripsi lokal gagal:\n{}", err_tail.trim()));
    }

    if let Some(last_json) = stdout.lines().rev().find(|l| l.trim().starts_with('{')) {
        if let Ok(mut parsed) = serde_json::from_str::<TranscriptionResult>(last_json) {
            if parsed.srt.trim().is_empty() && !parsed.segments.is_empty() {
                parsed.srt = segments_to_srt(&parsed.segments);
            }
            return Ok(parsed);
        }
    }

    Err(format!("Respons transkripsi tidak valid:\n{}", stdout.trim()))
}

/// 100% deterministic local highlight selector (0 LLM tokens).
/// Ranks transcript segments by emphasis keywords (ID & EN), numeric metrics, and ideal clip duration.
pub fn select_highlights_from_transcript(
    segments: &[TranscriptSegment],
    max_highlights: usize,
) -> Vec<TranscriptHighlight> {
    let keywords = [
        "penting", "kunci", "rahasia", "tips", "trik", "cara", "langkah", "hasil",
        "terbaik", "cepat", "otomatis", "gratis", "kesimpulan", "wajib", "jangan",
        "important", "secret", "key", "tips", "how to", "step", "result", "best",
        "fast", "automatic", "free", "summary", "mistake", "pro tip",
    ];

    let mut scored: Vec<TranscriptHighlight> = Vec::new();
    for seg in segments {
        let text = seg.text.trim();
        if text.is_empty() {
            continue;
        }
        let dur = (seg.end - seg.start).max(0.1);
        let lower = text.to_lowercase();
        let word_count = text.split_whitespace().count();

        let mut score = 0.25f64;
        let mut reasons: Vec<&str> = Vec::new();

        // Keyword hits
        let mut kw_hits = 0usize;
        for kw in &keywords {
            if lower.contains(kw) {
                kw_hits += 1;
            }
        }
        if kw_hits > 0 {
            score += (kw_hits as f64 * 0.22).min(0.45);
            reasons.push("kata kunci kuat");
        }

        // Numbers / metrics (e.g. "10x", "3 langkah", "100%")
        if text.chars().any(|c| c.is_ascii_digit()) {
            score += 0.16;
            reasons.push("mengandung angka/metrik");
        }

        // Ideal speaking density & duration (2.5s..16s, >= 5 words)
        if dur >= 2.5 && dur <= 16.0 && word_count >= 5 {
            score += 0.15;
            reasons.push("durasi ideal");
        }

        // Emphasis punctuation
        if text.contains('!') || text.contains('?') {
            score += 0.08;
            reasons.push("intonasi hook");
        }

        let final_score = score.clamp(0.0, 1.0);
        let reason = if reasons.is_empty() {
            "kalimat informatif".to_string()
        } else {
            reasons.join(", ")
        };

        scored.push(TranscriptHighlight {
            start: (seg.start * 100.0).round() / 100.0,
            end: (seg.end * 100.0).round() / 100.0,
            duration: (dur * 100.0).round() / 100.0,
            score: (final_score * 100.0).round() / 100.0,
            text: text.to_string(),
            reason,
        });
    }

    scored.sort_by(|a, b| {
        b.score
            .partial_cmp(&a.score)
            .unwrap_or(std::cmp::Ordering::Equal)
    });
    scored.truncate(max_highlights.clamp(1, 20));
    // Re-sort chronologically for clean timeline viewing
    scored.sort_by(|a, b| {
        a.start
            .partial_cmp(&b.start)
            .unwrap_or(std::cmp::Ordering::Equal)
    });
    scored
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_srt_formatting() {
        assert_eq!(format_srt_timestamp(0.0), "00:00:00,000");
        assert_eq!(format_srt_timestamp(65.432), "00:01:05,432");
        let segs = vec![
            TranscriptSegment { start: 0.5, end: 3.25, text: "Halo dunia".into() },
        ];
        let srt = segments_to_srt(&segs);
        assert!(srt.contains("00:00:00,500 --> 00:00:03,250"));
        assert!(srt.contains("Halo dunia"));
    }

    #[test]
    fn test_local_highlight_selection() {
        let segs = vec![
            TranscriptSegment { start: 0.0, end: 2.0, text: "Oke halo semuanya".into() },
            TranscriptSegment {
                start: 5.0,
                end: 11.0,
                text: "Tips penting! Ini 3 langkah rahasia agar editing 10x lebih cepat.".into(),
            },
            TranscriptSegment { start: 15.0, end: 17.0, text: "Nah begitu saja".into() },
        ];
        let highlights = select_highlights_from_transcript(&segs, 1);
        assert_eq!(highlights.len(), 1);
        assert_eq!(highlights[0].start, 5.0);
        assert!(highlights[0].score > 0.7);
    }
}
