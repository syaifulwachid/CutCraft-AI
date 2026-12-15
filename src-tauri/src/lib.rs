mod ai;
mod ai_worker;
mod cursor_tracker;
mod media;
mod project;
mod studio;

use ai::{AiChatResponse, AiSettings, ChatMessage, OllamaStatus};
use ai_worker::{AudioFeedbackMemory, SidecarEnvironmentStatus, VisionProcessResult};
use cursor_tracker::{CursorRecordingResult, CursorTrackerState};
use media::{ExportOptions, ExportResult, MediaProbeResult, RoughCutPreview, SystemCapabilities};
use project::Project;
use std::fs;
use studio::{LocalBrollItem, ReferenceStyleAnalysis, StockBrollResult};
use tauri::{AppHandle, State};

#[tauri::command]
fn get_system_capabilities(app: AppHandle) -> SystemCapabilities {
    media::detect_capabilities(&app)
}

#[tauri::command]
async fn probe_media(app: AppHandle, path: String) -> Result<MediaProbeResult, String> {
    tokio::task::spawn_blocking(move || media::probe_media_file(&app, &path))
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn extract_waveform(
    app: AppHandle,
    path: String,
    buckets: Option<usize>,
) -> Result<Vec<f32>, String> {
    let count = buckets.unwrap_or(180);
    tokio::task::spawn_blocking(move || media::extract_audio_waveform(&app, &path, count))
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn analyze_rough_cut(
    app: AppHandle,
    path: String,
    duration: f64,
    noise_db: Option<f64>,
    min_silence_sec: Option<f64>,
    padding_sec: Option<f64>,
) -> Result<RoughCutPreview, String> {
    let ndb = noise_db.unwrap_or(-30.0);
    let min_sil = min_silence_sec.unwrap_or(0.45);
    let pad = padding_sec.unwrap_or(0.08);
    tokio::task::spawn_blocking(move || {
        media::analyze_rough_cut(&app, &path, duration, ndb, min_sil, pad)
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn export_project(
    app: AppHandle,
    project: Project,
    output_path: String,
    options: Option<ExportOptions>,
) -> Result<ExportResult, String> {
    let opts = options.unwrap_or_default();
    tokio::task::spawn_blocking(move || {
        media::export_project_video(&app, &project, &output_path, &opts)
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
fn open_in_explorer(path: String) -> Result<(), String> {
    #[cfg(target_os = "windows")]
    {
        std::process::Command::new("explorer")
            .args(["/select,", &path])
            .spawn()
            .map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[tauri::command]
fn open_external_url(url: String) -> Result<(), String> {
    let trimmed = url.trim();
    if !(trimmed.starts_with("https://")
        || trimmed.starts_with("http://")
        || trimmed.starts_with("mailto:"))
    {
        return Err("Unsupported URL scheme".to_string());
    }
    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x08000000;
        std::process::Command::new("cmd")
            .args(["/C", "start", "", trimmed])
            .creation_flags(CREATE_NO_WINDOW)
            .spawn()
            .map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[tauri::command]
fn start_cursor_tracking(tracker: State<'_, CursorTrackerState>) {
    tracker.start();
}

#[tauri::command]
fn stop_cursor_tracking(tracker: State<'_, CursorTrackerState>) -> CursorRecordingResult {
    tracker.stop()
}

#[tauri::command]
fn load_ai_settings() -> AiSettings {
    ai::load_settings()
}

#[tauri::command]
fn save_ai_settings(settings: AiSettings) -> Result<(), String> {
    ai::save_settings(&settings)
}

#[tauri::command]
async fn check_ollama(url: String) -> OllamaStatus {
    ai::check_ollama_status(&url).await
}

#[tauri::command]
async fn ai_chat(
    settings: AiSettings,
    project: Project,
    playhead: f64,
    history: Vec<ChatMessage>,
    user_message: String,
) -> Result<AiChatResponse, String> {
    ai::run_ai_chat(&settings, &project, playhead, &history, &user_message).await
}

#[tauri::command]
fn save_project_file(path: String, project: Project) -> Result<(), String> {
    let json = serde_json::to_string_pretty(&project).map_err(|e| e.to_string())?;
    fs::write(&path, json).map_err(|e| format!("Failed to save project: {}", e))
}

#[tauri::command]
fn load_project_file(path: String) -> Result<Project, String> {
    let content = fs::read_to_string(&path).map_err(|e| format!("Failed to read project: {}", e))?;
    serde_json::from_str(&content).map_err(|e| format!("Invalid project file: {}", e))
}

// --- Phase 2 Commands ---

#[tauri::command]
async fn analyze_reference_style(
    app: AppHandle,
    path: String,
) -> Result<ReferenceStyleAnalysis, String> {
    tokio::task::spawn_blocking(move || studio::analyze_reference_video(&app, &path))
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn scan_local_broll(
    folder_path: String,
    query: Option<String>,
) -> Result<Vec<LocalBrollItem>, String> {
    tokio::task::spawn_blocking(move || {
        studio::scan_local_broll_folder(&folder_path, query.as_deref())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn search_stock_broll(
    provider: String,
    api_key: String,
    query: String,
) -> Result<Vec<StockBrollResult>, String> {
    studio::search_stock_broll(&provider, &api_key, &query).await
}

#[tauri::command]
async fn download_broll(url: String, filename_hint: String) -> Result<String, String> {
    studio::download_broll_file(&url, &filename_hint).await
}

#[tauri::command]
async fn download_ytdlp_clip(
    app: AppHandle,
    url: String,
    start_sec: Option<f64>,
    end_sec: Option<f64>,
) -> Result<String, String> {
    tokio::task::spawn_blocking(move || studio::download_url_via_ytdlp(&app, &url, start_sec, end_sec))
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn save_recorded_media(
    app: AppHandle,
    bytes: Vec<u8>,
    prefix: String,
) -> Result<String, String> {
    tokio::task::spawn_blocking(move || studio::save_recorded_video(&app, &bytes, &prefix))
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn save_voiceover(
    app: AppHandle,
    bytes: Vec<u8>,
    studio_enhance: Option<bool>,
) -> Result<String, String> {
    let enh = studio_enhance.unwrap_or(true);
    tokio::task::spawn_blocking(move || studio::save_voiceover_audio(&app, &bytes, enh))
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn enhance_studio_sound(app: AppHandle, input_path: String) -> Result<String, String> {
    tokio::task::spawn_blocking(move || studio::enhance_studio_audio(&app, &input_path))
        .await
        .map_err(|e| e.to_string())?
}

// --- Phase 3 Commands ---

#[tauri::command]
async fn get_sidecar_status() -> Result<SidecarEnvironmentStatus, String> {
    tokio::task::spawn_blocking(ai_worker::inspect_sidecar_environment)
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
async fn download_rvm_model() -> Result<String, String> {
    ai_worker::download_rvm_onnx_model().await
}

#[tauri::command]
async fn install_vision_deps() -> Result<String, String> {
    tokio::task::spawn_blocking(ai_worker::install_python_vision_deps)
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn generate_local_sfx(preset: String, duration_sec: Option<f64>) -> Result<String, String> {
    let dur = duration_sec.unwrap_or(0.55);
    tokio::task::spawn_blocking(move || ai_worker::generate_local_sfx(&preset, dur))
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn generate_local_bgm(
    mood: String,
    duration_sec: Option<f64>,
    bpm: Option<f64>,
) -> Result<String, String> {
    let dur = duration_sec.unwrap_or(20.0);
    let tempo = bpm.unwrap_or(105.0);
    tokio::task::spawn_blocking(move || ai_worker::generate_local_bgm(&mood, dur, tempo))
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
fn load_audio_feedback() -> AudioFeedbackMemory {
    ai_worker::load_audio_feedback()
}

#[tauri::command]
fn save_audio_feedback(memory: AudioFeedbackMemory) -> Result<(), String> {
    ai_worker::save_audio_feedback(&memory)
}

#[tauri::command]
async fn run_vision_effect(
    app: AppHandle,
    task: String,
    input_path: String,
    overlay_text: Option<String>,
    primary_color: Option<String>,
) -> Result<VisionProcessResult, String> {
    tokio::task::spawn_blocking(move || {
        ai_worker::run_vision_sidecar(
            &app,
            &task,
            &input_path,
            overlay_text.as_deref(),
            primary_color.as_deref(),
        )
    })
    .await
    .map_err(|e| e.to_string())?
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .manage(CursorTrackerState::default())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .invoke_handler(tauri::generate_handler![
            get_system_capabilities,
            probe_media,
            extract_waveform,
            analyze_rough_cut,
            export_project,
            open_in_explorer,
            open_external_url,
            start_cursor_tracking,
            stop_cursor_tracking,
            load_ai_settings,
            save_ai_settings,
            check_ollama,
            ai_chat,
            save_project_file,
            load_project_file,
            analyze_reference_style,
            scan_local_broll,
            search_stock_broll,
            download_broll,
            download_ytdlp_clip,
            save_recorded_media,
            save_voiceover,
            enhance_studio_sound,
            get_sidecar_status,
            download_rvm_model,
            install_vision_deps,
            generate_local_sfx,
            generate_local_bgm,
            load_audio_feedback,
            save_audio_feedback,
            run_vision_effect,
        ])
        .run(tauri::generate_context!())
        .expect("error while running CutCraft AI");
}
