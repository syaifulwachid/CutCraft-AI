mod ai;
mod ai_worker;
mod audio_intel;
mod cursor_bake;
mod cursor_tracker;
mod edit_plan;
mod export_qc;
mod media;
mod project;
mod publish;
mod recorder;
mod secret_store;
mod smart_edit;
mod studio;
mod tutorial_intel;

use ai::{AiChatResponse, AiConnectionTestResult, AiSettings, ChatMessage, OllamaStatus};
use ai_worker::{AudioFeedbackMemory, SidecarEnvironmentStatus, VisionProcessResult};
use cursor_tracker::{CursorRecordingResult, CursorTrackerState};
use media::{ExportOptions, ExportResult, MediaProbeResult, RoughCutPreview, SystemCapabilities};
use project::Project;
use recorder::{CaptureSource, NativeRecorderState, NativeRecordingResult};
use serde::{Deserialize, Serialize};
use std::fs;
use studio::{LocalBrollItem, ReferenceStyleAnalysis, StockBrollResult};
use tauri::{AppHandle, Emitter, Manager, State, WebviewUrl, WebviewWindowBuilder};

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
async fn fetch_youtube_suggestions(query: String) -> Result<Vec<String>, String> {
    publish::fetch_youtube_suggestions(&query).await
}

#[tauri::command]
async fn extract_video_thumbnail(
    app: AppHandle,
    video_path: String,
    time_sec: f64,
    headline: Option<String>,
) -> Result<String, String> {
    tokio::task::spawn_blocking(move || {
        publish::extract_video_thumbnail(&app, &video_path, time_sec, headline.as_deref())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn generate_smart_edit_plan(
    app: AppHandle,
    request: smart_edit::SmartEditRequest,
) -> Result<edit_plan::EditPlan, String> {
    tokio::task::spawn_blocking(move || smart_edit::generate_smart_edit_plan(&app, &request))
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
fn export_edl_file(project: Project, output_path: String) -> Result<String, String> {
    edit_plan::export_cmx3600_edl(&project, &output_path)
}

#[tauri::command]
fn export_otio_file(project: Project, output_path: String) -> Result<String, String> {
    edit_plan::export_otio_json(&project, &output_path)
}

#[tauri::command]
fn save_temp_overlay_png(bytes: Vec<u8>) -> Result<String, String> {
    let p = std::env::temp_dir().join(format!("cutcraft_ov_{}.png", uuid::Uuid::new_v4()));
    fs::write(&p, &bytes).map_err(|e| format!("Gagal simpan overlay PNG: {}", e))?;
    Ok(p.to_string_lossy().to_string())
}

#[tauri::command]
fn save_publish_bundle(
    platform: String,
    title: String,
    body: String,
    tags: String,
    srt_content: String,
) -> Result<String, String> {
    publish::save_publish_bundle(&platform, &title, &body, &tags, &srt_content)
}

#[tauri::command]
fn list_capture_sources() -> Vec<CaptureSource> {
    recorder::list_capture_sources()
}

#[tauri::command]
fn start_native_recording(
    app: AppHandle,
    state: State<'_, NativeRecorderState>,
    tracker: State<'_, CursorTrackerState>,
    x: i32,
    y: i32,
    width: i32,
    height: i32,
    hide_os_cursor: bool,
    mic_enabled: bool,
    cursor_track: bool,
) -> Result<String, String> {
    recorder::start_native_recording(
        &app,
        &state,
        &tracker,
        x,
        y,
        width,
        height,
        hide_os_cursor,
        mic_enabled,
        cursor_track,
    )
}

#[tauri::command]
async fn stop_native_recording(
    state: State<'_, NativeRecorderState>,
    tracker: State<'_, CursorTrackerState>,
) -> Result<NativeRecordingResult, String> {
    recorder::stop_native_recording(&state, &tracker)
}

#[tauri::command]
async fn open_recorder_hud(app: AppHandle) -> Result<(), String> {
    if let Some(existing) = app.get_webview_window("recorder") {
        let _ = existing.unminimize();
        let _ = existing.show();
        let _ = existing.set_focus();
        if let Some(main_win) = app.get_webview_window("main") {
            let _ = main_win.minimize();
        }
        return Ok(());
    }

    let hud_w = 640.0;
    let hud_h = 280.0;

    // Compute exact logical screen coordinates so the floating pill is ALWAYS visible on any Windows DPI (100%–200%)
    let mut builder = WebviewWindowBuilder::new(
        &app,
        "recorder",
        WebviewUrl::App("index.html?mode=recorder".into()),
    )
    .title("CutCraft Recorder")
    .inner_size(hud_w, hud_h)
    .decorations(false)
    .transparent(true)
    .always_on_top(true)
    .resizable(false)
    .shadow(false)
    .focused(true);

    if let Ok(Some(mon)) = app.primary_monitor() {
        let sf = mon.scale_factor();
        let size = mon.size().to_logical::<f64>(sf);
        let origin = mon.position().to_logical::<f64>(sf);
        let pos_x = origin.x + ((size.width - hud_w) * 0.5).max(8.0);
        let pos_y = origin.y + (size.height - hud_h - 56.0).max(24.0);
        builder = builder.position(pos_x, pos_y);
    } else {
        builder = builder.center();
    }

    let rec_win = builder
        .build()
        .map_err(|e| format!("Gagal membuka floating recorder: {}", e))?;

    let _ = rec_win.show();
    let _ = rec_win.set_focus();

    if let Some(main_win) = app.get_webview_window("main") {
        let _ = main_win.minimize();
    }

    Ok(())
}

#[tauri::command]
fn close_recorder_hud(app: AppHandle) -> Result<(), String> {
    if let Some(rec_win) = app.get_webview_window("recorder") {
        let _ = rec_win.close();
    }
    if let Some(main_win) = app.get_webview_window("main") {
        let _ = main_win.unminimize();
        let _ = main_win.show();
        let _ = main_win.set_focus();
    }
    Ok(())
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct RecorderFinishedPayload {
    file_path: String,
    apply_auto_zoom: bool,
    cursor_result: CursorRecordingResult,
}

#[tauri::command]
fn finish_recorder_hud(
    app: AppHandle,
    file_path: String,
    apply_auto_zoom: bool,
    cursor_result: CursorRecordingResult,
) -> Result<(), String> {
    let payload = RecorderFinishedPayload {
        file_path,
        apply_auto_zoom,
        cursor_result,
    };
    let _ = app.emit_to("main", "recorder-finished", payload);
    if let Some(rec_win) = app.get_webview_window("recorder") {
        let _ = rec_win.close();
    }
    if let Some(main_win) = app.get_webview_window("main") {
        let _ = main_win.unminimize();
        let _ = main_win.show();
        let _ = main_win.set_focus();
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
async fn test_ai_connection(settings: AiSettings) -> AiConnectionTestResult {
    ai::test_ai_connection(&settings).await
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
    mode: Option<String>,
) -> Result<String, String> {
    let m = mode.unwrap_or_else(|| "both".to_string());
    tokio::task::spawn_blocking(move || studio::download_url_via_ytdlp(&app, &url, start_sec, end_sec, &m))
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
fn get_ytdlp_status(app: AppHandle) -> studio::YtdlpStatus {
    studio::ytdlp_status(&app)
}

#[tauri::command]
async fn install_ytdlp(app: AppHandle, force: Option<bool>) -> Result<studio::YtdlpStatus, String> {
    studio::install_ytdlp(&app, force.unwrap_or(false)).await
}

#[tauri::command]
async fn create_template_media(app: AppHandle) -> Result<Vec<String>, String> {
    tokio::task::spawn_blocking(move || studio::create_template_media(&app))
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

#[tauri::command]
async fn analyze_voice_activity(
    app: AppHandle,
    path: String,
    threshold_db: Option<f64>,
) -> Result<audio_intel::VoiceActivityReport, String> {
    let thresh = threshold_db.unwrap_or(-32.0);
    tokio::task::spawn_blocking(move || audio_intel::analyze_voice_activity(&app, &path, thresh))
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn analyze_tutorial_intelligence(
    app: AppHandle,
    media_path: String,
    total_duration: f64,
    cursor_events: Vec<cursor_tracker::CursorSample>,
) -> Result<tutorial_intel::TutorialAnalysisReport, String> {
    tokio::task::spawn_blocking(move || {
        tutorial_intel::analyze_tutorial_intelligence(&app, &media_path, total_duration, &cursor_events)
    })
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

#[tauri::command]
async fn transcribe_media_local(
    app: AppHandle,
    input_path: String,
    language: Option<String>,
    model_size: Option<String>,
) -> Result<ai_worker::TranscriptionResult, String> {
    tokio::task::spawn_blocking(move || {
        ai_worker::run_local_transcription(
            &app,
            &input_path,
            language.as_deref(),
            model_size.as_deref(),
        )
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
fn extract_transcript_highlights(
    segments: Vec<ai_worker::TranscriptSegment>,
    max_highlights: Option<usize>,
) -> Vec<ai_worker::TranscriptHighlight> {
    ai_worker::select_highlights_from_transcript(&segments, max_highlights.unwrap_or(5))
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .manage(CursorTrackerState::default())
        .manage(NativeRecorderState::default())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .invoke_handler(tauri::generate_handler![
            fetch_youtube_suggestions,
            extract_video_thumbnail,
            generate_smart_edit_plan,
            export_edl_file,
            export_otio_file,
            save_temp_overlay_png,
            save_publish_bundle,
            list_capture_sources,
            start_native_recording,
            stop_native_recording,
            open_recorder_hud,
            close_recorder_hud,
            finish_recorder_hud,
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
            test_ai_connection,
            ai_chat,
            save_project_file,
            load_project_file,
            analyze_reference_style,
            scan_local_broll,
            search_stock_broll,
            download_broll,
            download_ytdlp_clip,
            get_ytdlp_status,
            install_ytdlp,
            create_template_media,
            save_recorded_media,
            save_voiceover,
            enhance_studio_sound,
            analyze_voice_activity,
            analyze_tutorial_intelligence,
            get_sidecar_status,
            download_rvm_model,
            install_vision_deps,
            generate_local_sfx,
            generate_local_bgm,
            load_audio_feedback,
            save_audio_feedback,
            run_vision_effect,
            transcribe_media_local,
            extract_transcript_highlights,
        ])
        .run(tauri::generate_context!())
        .expect("error while running CutCraft AI");
}
