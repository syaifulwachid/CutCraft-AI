use crate::project::Project;
use crate::secret_store::{protect_secret, unprotect_secret};
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::PathBuf;
use std::time::Instant;

fn d_true() -> bool {
    true
}
fn d_timeout() -> u64 {
    90
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AiSettings {
    #[serde(default = "d_true")]
    pub ai_enabled: bool,
    pub provider: String, // "ollama" | "openai" | "anthropic" | "gemini" | "custom"
    pub ollama_url: String,
    pub ollama_model: String,
    pub openai_api_key: String,
    pub openai_model: String,
    pub anthropic_api_key: String,
    pub anthropic_model: String,
    pub gemini_api_key: String,
    pub gemini_model: String,
    #[serde(default)]
    pub custom_base_url: String,
    #[serde(default)]
    pub custom_api_key: String,
    #[serde(default)]
    pub custom_model: String,
    #[serde(default = "d_timeout")]
    pub request_timeout_sec: u64,
    #[serde(default)]
    pub pexels_api_key: String,
    #[serde(default)]
    pub pixabay_api_key: String,
    #[serde(default)]
    pub unsplash_api_key: String,
    #[serde(default)]
    pub giphy_api_key: String,
    #[serde(default)]
    pub freesound_api_key: String,
    #[serde(default)]
    pub storage_dir: String,
}

impl Default for AiSettings {
    fn default() -> Self {
        Self {
            ai_enabled: true,
            provider: "ollama".to_string(),
            ollama_url: "http://localhost:11434".to_string(),
            ollama_model: "qwen2.5:7b".to_string(),
            openai_api_key: String::new(),
            openai_model: "gpt-4o-mini".to_string(),
            anthropic_api_key: String::new(),
            anthropic_model: "claude-sonnet-4-20250514".to_string(),
            gemini_api_key: String::new(),
            gemini_model: "gemini-2.5-flash".to_string(),
            custom_base_url: String::new(),
            custom_api_key: String::new(),
            custom_model: String::new(),
            request_timeout_sec: 90,
            pexels_api_key: String::new(),
            pixabay_api_key: String::new(),
            unsplash_api_key: String::new(),
            giphy_api_key: String::new(),
            freesound_api_key: String::new(),
            storage_dir: String::new(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AiConnectionTestResult {
    pub ok: bool,
    pub provider: String,
    pub latency_ms: u64,
    pub message: String,
    pub models: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ChatMessage {
    pub role: String, // "user" | "assistant"
    pub content: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct EditorAction {
    pub tool: String,
    pub args: serde_json::Value,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TokenUsage {
    pub prompt_tokens: u64,
    pub completion_tokens: u64,
    pub provider: String,
    pub model: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AiChatResponse {
    pub reply: String,
    pub actions: Vec<EditorAction>,
    pub usage: TokenUsage,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OllamaStatus {
    pub reachable: bool,
    pub models: Vec<String>,
    pub error: Option<String>,
}

fn settings_path() -> PathBuf {
    let base = dirs::config_dir().unwrap_or_else(|| PathBuf::from("."));
    let dir = base.join("CutCraftAI");
    let _ = fs::create_dir_all(&dir);
    dir.join("settings.json")
}

pub fn load_settings() -> AiSettings {
    let path = settings_path();
    if let Ok(content) = fs::read_to_string(path) {
        if let Ok(mut parsed) = serde_json::from_str::<AiSettings>(&content) {
            // Transparently decrypt DPAPI-protected keys (legacy plaintext keys pass through safely)
            parsed.openai_api_key = unprotect_secret(&parsed.openai_api_key);
            parsed.anthropic_api_key = unprotect_secret(&parsed.anthropic_api_key);
            parsed.gemini_api_key = unprotect_secret(&parsed.gemini_api_key);
            parsed.custom_api_key = unprotect_secret(&parsed.custom_api_key);
            parsed.pexels_api_key = unprotect_secret(&parsed.pexels_api_key);
            parsed.pixabay_api_key = unprotect_secret(&parsed.pixabay_api_key);
            if parsed.request_timeout_sec == 0 {
                parsed.request_timeout_sec = 90;
            }
            return parsed;
        }
    }
    AiSettings::default()
}

pub fn save_settings(settings: &AiSettings) -> Result<(), String> {
    let path = settings_path();
    let mut secured = settings.clone();
    // Encrypt all API keys at rest via Windows DPAPI before writing to disk
    secured.openai_api_key = protect_secret(&secured.openai_api_key);
    secured.anthropic_api_key = protect_secret(&secured.anthropic_api_key);
    secured.gemini_api_key = protect_secret(&secured.gemini_api_key);
    secured.custom_api_key = protect_secret(&secured.custom_api_key);
    secured.pexels_api_key = protect_secret(&secured.pexels_api_key);
    secured.pixabay_api_key = protect_secret(&secured.pixabay_api_key);
    secured.request_timeout_sec = secured.request_timeout_sec.clamp(10, 300);
    let json = serde_json::to_string_pretty(&secured).map_err(|e| e.to_string())?;
    fs::write(path, json).map_err(|e| e.to_string())
}

pub async fn test_ai_connection(settings: &AiSettings) -> AiConnectionTestResult {
    let start = Instant::now();
    if !settings.ai_enabled {
        return AiConnectionTestResult {
            ok: true,
            provider: "disabled".to_string(),
            latency_ms: 0,
            message: "AI dinonaktifkan (Mode 100% Local-First aktif).".to_string(),
            models: vec![],
        };
    }

    let client = match reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(12))
        .build()
    {
        Ok(c) => c,
        Err(e) => {
            return AiConnectionTestResult {
                ok: false,
                provider: settings.provider.clone(),
                latency_ms: start.elapsed().as_millis() as u64,
                message: e.to_string(),
                models: vec![],
            };
        }
    };

    match settings.provider.as_str() {
        "ollama" => {
            let st = check_ollama_status(&settings.ollama_url).await;
            AiConnectionTestResult {
                ok: st.reachable,
                provider: "ollama".to_string(),
                latency_ms: start.elapsed().as_millis() as u64,
                message: if st.reachable {
                    format!("Ollama aktif ({} model ditemukan).", st.models.len())
                } else {
                    st.error.unwrap_or_else(|| "Ollama tidak terjangkau.".to_string())
                },
                models: st.models,
            }
        }
        "openai" | "custom" => {
            let is_custom = settings.provider == "custom";
            let base = if is_custom {
                settings.custom_base_url.trim().trim_end_matches('/')
            } else {
                "https://api.openai.com/v1"
            };
            let key = if is_custom {
                settings.custom_api_key.trim()
            } else {
                settings.openai_api_key.trim()
            };
            if base.is_empty() {
                return AiConnectionTestResult {
                    ok: false,
                    provider: settings.provider.clone(),
                    latency_ms: 0,
                    message: "Base URL Custom OpenAI-Compatible belum diisi.".to_string(),
                    models: vec![],
                };
            }
            if !is_custom && key.is_empty() {
                return AiConnectionTestResult {
                    ok: false,
                    provider: "openai".to_string(),
                    latency_ms: 0,
                    message: "OpenAI API key belum diisi.".to_string(),
                    models: vec![],
                };
            }
            let url = format!("{}/models", base);
            let mut req = client.get(&url);
            if !key.is_empty() {
                req = req.bearer_auth(key);
            }
            match req.send().await {
                Ok(resp) if resp.status().is_success() => {
                    let models: Vec<String> = resp
                        .json::<serde_json::Value>()
                        .await
                        .ok()
                        .and_then(|v| v["data"].as_array().cloned())
                        .map(|arr| {
                            arr.iter()
                                .filter_map(|m| m["id"].as_str().map(|s| s.to_string()))
                                .take(25)
                                .collect()
                        })
                        .unwrap_or_default();
                    AiConnectionTestResult {
                        ok: true,
                        provider: settings.provider.clone(),
                        latency_ms: start.elapsed().as_millis() as u64,
                        message: format!("Koneksi berhasil ({} model terdeteksi).", models.len()),
                        models,
                    }
                }
                Ok(resp) => AiConnectionTestResult {
                    ok: false,
                    provider: settings.provider.clone(),
                    latency_ms: start.elapsed().as_millis() as u64,
                    message: format!("Endpoint merespons HTTP {}. Periksa URL / API key.", resp.status()),
                    models: vec![],
                },
                Err(e) => AiConnectionTestResult {
                    ok: false,
                    provider: settings.provider.clone(),
                    latency_ms: start.elapsed().as_millis() as u64,
                    message: format!("Gagal terhubung: {}", e),
                    models: vec![],
                },
            }
        }
        "gemini" => {
            if settings.gemini_api_key.trim().is_empty() {
                return AiConnectionTestResult {
                    ok: false,
                    provider: "gemini".to_string(),
                    latency_ms: 0,
                    message: "Gemini API key belum diisi.".to_string(),
                    models: vec![],
                };
            }
            let url = format!(
                "https://generativelanguage.googleapis.com/v1beta/models?key={}",
                settings.gemini_api_key.trim()
            );
            match client.get(&url).send().await {
                Ok(resp) if resp.status().is_success() => AiConnectionTestResult {
                    ok: true,
                    provider: "gemini".to_string(),
                    latency_ms: start.elapsed().as_millis() as u64,
                    message: "Koneksi Google Gemini API valid.".to_string(),
                    models: vec![],
                },
                Ok(resp) => AiConnectionTestResult {
                    ok: false,
                    provider: "gemini".to_string(),
                    latency_ms: start.elapsed().as_millis() as u64,
                    message: format!("Gemini API HTTP {}. Periksa API key Anda.", resp.status()),
                    models: vec![],
                },
                Err(e) => AiConnectionTestResult {
                    ok: false,
                    provider: "gemini".to_string(),
                    latency_ms: start.elapsed().as_millis() as u64,
                    message: format!("Gagal terhubung ke Gemini: {}", e),
                    models: vec![],
                },
            }
        }
        "anthropic" => {
            if settings.anthropic_api_key.trim().is_empty() {
                return AiConnectionTestResult {
                    ok: false,
                    provider: "anthropic".to_string(),
                    latency_ms: 0,
                    message: "Anthropic API key belum diisi.".to_string(),
                    models: vec![],
                };
            }
            match client
                .get("https://api.anthropic.com/v1/models")
                .header("x-api-key", settings.anthropic_api_key.trim())
                .header("anthropic-version", "2023-06-01")
                .send()
                .await
            {
                Ok(resp) if resp.status().is_success() => AiConnectionTestResult {
                    ok: true,
                    provider: "anthropic".to_string(),
                    latency_ms: start.elapsed().as_millis() as u64,
                    message: "Koneksi Anthropic Claude API valid.".to_string(),
                    models: vec![],
                },
                Ok(resp) => AiConnectionTestResult {
                    ok: false,
                    provider: "anthropic".to_string(),
                    latency_ms: start.elapsed().as_millis() as u64,
                    message: format!("Anthropic API HTTP {}. Periksa API key Anda.", resp.status()),
                    models: vec![],
                },
                Err(e) => AiConnectionTestResult {
                    ok: false,
                    provider: "anthropic".to_string(),
                    latency_ms: start.elapsed().as_millis() as u64,
                    message: format!("Gagal terhubung ke Anthropic: {}", e),
                    models: vec![],
                },
            }
        }
        other => AiConnectionTestResult {
            ok: false,
            provider: other.to_string(),
            latency_ms: 0,
            message: format!("Provider tidak dikenal: {}", other),
            models: vec![],
        },
    }
}

pub async fn check_ollama_status(base_url: &str) -> OllamaStatus {
    let url = format!("{}/api/tags", base_url.trim_end_matches('/'));
    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(3))
        .build()
        .unwrap();

    match client.get(&url).send().await {
        Ok(resp) if resp.status().is_success() => {
            if let Ok(val) = resp.json::<serde_json::Value>().await {
                let models = val["models"]
                    .as_array()
                    .map(|arr| {
                        arr.iter()
                            .filter_map(|m| m["name"].as_str().map(|s| s.to_string()))
                            .collect()
                    })
                    .unwrap_or_default();
                OllamaStatus {
                    reachable: true,
                    models,
                    error: None,
                }
            } else {
                OllamaStatus {
                    reachable: true,
                    models: vec![],
                    error: None,
                }
            }
        }
        Ok(resp) => OllamaStatus {
            reachable: false,
            models: vec![],
            error: Some(format!("HTTP {}", resp.status())),
        },
        Err(e) => OllamaStatus {
            reachable: false,
            models: vec![],
            error: Some(format!("Ollama not reachable ({})", e)),
        },
    }
}

const SYSTEM_PROMPT: &str = r##"You are CutCraft AI, an ultra-fast AI-native video editing assistant built directly into a non-linear video editor.
You receive a compact timeline summary (to save tokens) and a user request.
ALWAYS respond with valid JSON ONLY (no markdown fences, no extra text outside JSON) using this exact schema:
{
  "reply": "Short helpful response in the user's language explaining what you did or suggest.",
  "actions": [
    { "tool": "<tool_name>", "args": { ... } }
  ]
}

Available tools (leave "actions": [] if user is only asking a question):
1. "auto_rough_cut": { "clipId": "<optional clip id>", "noiseDb": -30, "minSilenceSec": 0.45, "paddingSec": 0.08 }
2. "cut_range": { "startTime": 5.0, "endTime": 10.0 } (NON-destructive CUT region: the span is skipped in preview/export, user can remove the region to restore it)
3. "split_clip": { "clipId": "<optional clip id>", "time": 12.5 }
4. "delete_clip": { "clipId": "<clip id>" }
5. "set_volume": { "clipId": "<optional clip id>", "volume": 1.25 }
6. "set_speed": { "clipId": "<optional clip id>", "speed": 1.25 }
7. "add_text_overlay": { "text": "Key Takeaway", "subtitle": "Optional subtitle or pipe-separated list like Step 1|Step 2|Step 3", "startTime": 2.0, "duration": 3.5, "style": "title"|"lower-third"|"callout"|"stat-counter"|"step-list"|"behind-subject", "position": "center"|"bottom"|"top" }
8. "add_storyboard_card": { "title": "City Drone Shot", "description": "Slow aerial shot of downtown skyline", "startTime": 4.0, "duration": 3.0, "kind": "b-roll"|"motion-graphic"|"sfx" }
9. "add_marker": { "time": 10.0, "label": "Hook ends", "color": "#38bdf8" }
10. "toggle_effect": { "clipId": "<optional clip id>", "effect": "rotoscope"|"gaze_correction", "enabled": true }
11. "set_playhead": { "time": 15.0 }
12. "add_zoom_keyframe": { "clipId": "<optional clip id>", "time": 2.0, "scale": 1.45, "x": 0.5, "y": 0.5 }
13. "update_style_guide": { "primaryColor": "#38bdf8", "accentColor": "#8b5cf6", "bgColor": "#0f172a" }
14. "search_broll": { "query": "typing on laptop" }
15. "generate_sfx": { "preset": "whoosh"|"pop"|"click"|"chime"|"impact"|"riser", "time": 2.0 }
16. "generate_bgm": { "mood": "tech"|"suspense"|"triumphant"|"inspirational"|"lofi", "duration": 20.0, "bpm": 105 }
17. "speed_range": { "startTime": 4.0, "endTime": 9.0, "speed": 2.0 } (NON-destructive SPEED region, 0.25..16x)

Keep replies concise and actionable. Prefer non-destructive tool calls over asking the user to do manual work."##;

fn parse_ai_json(raw: &str) -> (String, Vec<EditorAction>) {
    let trimmed = raw.trim();
    // Strip optional ```json ... ``` fences
    let cleaned = if trimmed.starts_with("```") {
        let without_start = trimmed
            .trim_start_matches("```json")
            .trim_start_matches("```")
            .trim();
        without_start.trim_end_matches("```").trim()
    } else {
        trimmed
    };

    // Try direct JSON parse
    if let Ok(val) = serde_json::from_str::<serde_json::Value>(cleaned) {
        if let Some(reply) = val["reply"].as_str() {
            let actions: Vec<EditorAction> =
                serde_json::from_value(val["actions"].clone()).unwrap_or_default();
            return (reply.to_string(), actions);
        }
    }

    // Try extracting first {...} block
    if let (Some(start), Some(end)) = (cleaned.find('{'), cleaned.rfind('}')) {
        if end > start {
            if let Ok(val) = serde_json::from_str::<serde_json::Value>(&cleaned[start..=end]) {
                if let Some(reply) = val["reply"].as_str() {
                    let actions: Vec<EditorAction> =
                        serde_json::from_value(val["actions"].clone()).unwrap_or_default();
                    return (reply.to_string(), actions);
                }
            }
        }
    }

    (raw.to_string(), vec![])
}

pub async fn run_ai_chat(
    settings: &AiSettings,
    project: &Project,
    playhead: f64,
    history: &[ChatMessage],
    user_message: &str,
) -> Result<AiChatResponse, String> {
    if !settings.ai_enabled {
        return Err("AI Assistant sedang dinonaktifkan di Settings (Mode Local-First). Semua fitur editing lokal tetap berjalan normal.".to_string());
    }

    let timeline_ctx = project.compact_ai_summary(playhead);
    let full_system = format!("{}\n\nCURRENT TIMELINE:\n{}", SYSTEM_PROMPT, timeline_ctx);

    let timeout_sec = settings.request_timeout_sec.clamp(10, 300);
    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(timeout_sec))
        .build()
        .map_err(|e| e.to_string())?;

    // Keep only last 6 messages to stay super token-efficient
    let recent_history: Vec<&ChatMessage> = history
        .iter()
        .rev()
        .take(6)
        .collect::<Vec<_>>()
        .into_iter()
        .rev()
        .collect();

    match settings.provider.as_str() {
        "ollama" => {
            let url = format!("{}/api/chat", settings.ollama_url.trim_end_matches('/'));
            let mut msgs = vec![serde_json::json!({ "role": "system", "content": full_system })];
            for m in recent_history {
                msgs.push(serde_json::json!({ "role": m.role, "content": m.content }));
            }
            msgs.push(serde_json::json!({ "role": "user", "content": user_message }));

            let body = serde_json::json!({
                "model": settings.ollama_model,
                "messages": msgs,
                "stream": false,
                "format": "json"
            });

            let resp = client
                .post(&url)
                .json(&body)
                .send()
                .await
                .map_err(|e| format!("Gagal terhubung ke Ollama ({}): {}. Pastikan Ollama aktif atau ganti ke Cloud API di Settings.", settings.ollama_url, e))?;

            if !resp.status().is_success() {
                let status = resp.status();
                let txt = resp.text().await.unwrap_or_default();
                return Err(format!("Ollama error ({}): {}", status, txt));
            }

            let val: serde_json::Value = resp.json().await.map_err(|e| e.to_string())?;
            let raw = val["message"]["content"].as_str().unwrap_or("");
            let (reply, actions) = parse_ai_json(raw);

            Ok(AiChatResponse {
                reply,
                actions,
                usage: TokenUsage {
                    prompt_tokens: val["prompt_eval_count"].as_u64().unwrap_or(0),
                    completion_tokens: val["eval_count"].as_u64().unwrap_or(0),
                    provider: "ollama (offline)".to_string(),
                    model: settings.ollama_model.clone(),
                },
            })
        }

        "openai" | "custom" => {
            let is_custom = settings.provider == "custom";
            let base_url = if is_custom {
                settings.custom_base_url.trim().trim_end_matches('/')
            } else {
                "https://api.openai.com/v1"
            };
            let api_key = if is_custom {
                settings.custom_api_key.trim()
            } else {
                settings.openai_api_key.trim()
            };
            let model_name = if is_custom {
                settings.custom_model.trim()
            } else {
                settings.openai_model.trim()
            };

            if is_custom && (base_url.is_empty() || model_name.is_empty()) {
                return Err("Custom OpenAI-Compatible Base URL dan Model Name harus diisi di Settings.".to_string());
            }
            if !is_custom && api_key.is_empty() {
                return Err("OpenAI API key belum diisi. Buka Settings AI untuk memasukkan key.".to_string());
            }

            let mut msgs = vec![serde_json::json!({ "role": "system", "content": full_system })];
            for m in recent_history {
                msgs.push(serde_json::json!({ "role": m.role, "content": m.content }));
            }
            msgs.push(serde_json::json!({ "role": "user", "content": user_message }));

            let body = if is_custom {
                serde_json::json!({
                    "model": model_name,
                    "messages": msgs,
                    "temperature": 0.2
                })
            } else {
                serde_json::json!({
                    "model": model_name,
                    "messages": msgs,
                    "response_format": { "type": "json_object" },
                    "temperature": 0.2
                })
            };

            let endpoint = format!("{}/chat/completions", base_url);
            let mut req = client.post(&endpoint).json(&body);
            if !api_key.is_empty() {
                req = req.bearer_auth(api_key);
            }
            let resp = req
                .send()
                .await
                .map_err(|e| format!("{} request error: {}", settings.provider, e))?;

            if !resp.status().is_success() {
                let status = resp.status();
                let txt = resp.text().await.unwrap_or_default();
                return Err(format!("{} error ({}): {}", settings.provider, status, txt));
            }

            let val: serde_json::Value = resp.json().await.map_err(|e| e.to_string())?;
            let raw = val["choices"][0]["message"]["content"].as_str().unwrap_or("");
            let (reply, actions) = parse_ai_json(raw);

            Ok(AiChatResponse {
                reply,
                actions,
                usage: TokenUsage {
                    prompt_tokens: val["usage"]["prompt_tokens"].as_u64().unwrap_or(0),
                    completion_tokens: val["usage"]["completion_tokens"].as_u64().unwrap_or(0),
                    provider: settings.provider.clone(),
                    model: model_name.to_string(),
                },
            })
        }

        "anthropic" => {
            if settings.anthropic_api_key.trim().is_empty() {
                return Err("Anthropic (Claude) API key belum diisi. Buka Settings AI untuk memasukkan key.".to_string());
            }
            let mut msgs = Vec::new();
            for m in recent_history {
                msgs.push(serde_json::json!({ "role": m.role, "content": m.content }));
            }
            msgs.push(serde_json::json!({ "role": "user", "content": user_message }));

            let body = serde_json::json!({
                "model": settings.anthropic_model,
                "max_tokens": 1024,
                "system": full_system,
                "messages": msgs
            });

            let resp = client
                .post("https://api.anthropic.com/v1/messages")
                .header("x-api-key", settings.anthropic_api_key.trim())
                .header("anthropic-version", "2023-06-01")
                .json(&body)
                .send()
                .await
                .map_err(|e| format!("Anthropic request error: {}", e))?;

            if !resp.status().is_success() {
                let status = resp.status();
                let txt = resp.text().await.unwrap_or_default();
                return Err(format!("Anthropic error ({}): {}", status, txt));
            }

            let val: serde_json::Value = resp.json().await.map_err(|e| e.to_string())?;
            let raw = val["content"][0]["text"].as_str().unwrap_or("");
            let (reply, actions) = parse_ai_json(raw);

            Ok(AiChatResponse {
                reply,
                actions,
                usage: TokenUsage {
                    prompt_tokens: val["usage"]["input_tokens"].as_u64().unwrap_or(0),
                    completion_tokens: val["usage"]["output_tokens"].as_u64().unwrap_or(0),
                    provider: "anthropic".to_string(),
                    model: settings.anthropic_model.clone(),
                },
            })
        }

        "gemini" => {
            if settings.gemini_api_key.trim().is_empty() {
                return Err("Gemini API key belum diisi. Buka Settings AI untuk memasukkan key.".to_string());
            }
            let url = format!(
                "https://generativelanguage.googleapis.com/v1beta/models/{}:generateContent?key={}",
                settings.gemini_model,
                settings.gemini_api_key.trim()
            );

            let mut contents = Vec::new();
            for m in recent_history {
                let g_role = if m.role == "assistant" { "model" } else { "user" };
                contents.push(serde_json::json!({
                    "role": g_role,
                    "parts": [{ "text": m.content }]
                }));
            }
            contents.push(serde_json::json!({
                "role": "user",
                "parts": [{ "text": user_message }]
            }));

            let body = serde_json::json!({
                "systemInstruction": { "parts": [{ "text": full_system }] },
                "contents": contents,
                "generationConfig": {
                    "responseMimeType": "application/json",
                    "temperature": 0.2
                }
            });

            let resp = client
                .post(&url)
                .json(&body)
                .send()
                .await
                .map_err(|e| format!("Gemini request error: {}", e))?;

            if !resp.status().is_success() {
                let status = resp.status();
                let txt = resp.text().await.unwrap_or_default();
                return Err(format!("Gemini error ({}): {}", status, txt));
            }

            let val: serde_json::Value = resp.json().await.map_err(|e| e.to_string())?;
            let raw = val["candidates"][0]["content"]["parts"][0]["text"]
                .as_str()
                .unwrap_or("");
            let (reply, actions) = parse_ai_json(raw);

            Ok(AiChatResponse {
                reply,
                actions,
                usage: TokenUsage {
                    prompt_tokens: val["usageMetadata"]["promptTokenCount"]
                        .as_u64()
                        .unwrap_or(0),
                    completion_tokens: val["usageMetadata"]["candidatesTokenCount"]
                        .as_u64()
                        .unwrap_or(0),
                    provider: "gemini".to_string(),
                    model: settings.gemini_model.clone(),
                },
            })
        }

        other => Err(format!("Unsupported AI provider: {}", other)),
    }
}
