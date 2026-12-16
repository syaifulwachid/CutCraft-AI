use crate::project::Project;
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::PathBuf;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AiSettings {
    pub provider: String, // "ollama" | "openai" | "anthropic" | "gemini"
    pub ollama_url: String,
    pub ollama_model: String,
    pub openai_api_key: String,
    pub openai_model: String,
    pub anthropic_api_key: String,
    pub anthropic_model: String,
    pub gemini_api_key: String,
    pub gemini_model: String,
    #[serde(default)]
    pub pexels_api_key: String,
    #[serde(default)]
    pub pixabay_api_key: String,
    #[serde(default)]
    pub storage_dir: String,
}

impl Default for AiSettings {
    fn default() -> Self {
        Self {
            provider: "ollama".to_string(),
            ollama_url: "http://localhost:11434".to_string(),
            ollama_model: "qwen2.5:7b".to_string(),
            openai_api_key: String::new(),
            openai_model: "gpt-4o-mini".to_string(),
            anthropic_api_key: String::new(),
            anthropic_model: "claude-sonnet-4-20250514".to_string(),
            gemini_api_key: String::new(),
            gemini_model: "gemini-2.5-flash".to_string(),
            pexels_api_key: String::new(),
            pixabay_api_key: String::new(),
            storage_dir: String::new(),
        }
    }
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
        if let Ok(parsed) = serde_json::from_str::<AiSettings>(&content) {
            return parsed;
        }
    }
    AiSettings::default()
}

pub fn save_settings(settings: &AiSettings) -> Result<(), String> {
    let path = settings_path();
    let json = serde_json::to_string_pretty(settings).map_err(|e| e.to_string())?;
    fs::write(path, json).map_err(|e| e.to_string())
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
    let timeline_ctx = project.compact_ai_summary(playhead);
    let full_system = format!("{}\n\nCURRENT TIMELINE:\n{}", SYSTEM_PROMPT, timeline_ctx);

    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(90))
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

        "openai" => {
            if settings.openai_api_key.trim().is_empty() {
                return Err("OpenAI API key belum diisi. Buka Settings AI untuk memasukkan key.".to_string());
            }
            let mut msgs = vec![serde_json::json!({ "role": "system", "content": full_system })];
            for m in recent_history {
                msgs.push(serde_json::json!({ "role": m.role, "content": m.content }));
            }
            msgs.push(serde_json::json!({ "role": "user", "content": user_message }));

            let body = serde_json::json!({
                "model": settings.openai_model,
                "messages": msgs,
                "response_format": { "type": "json_object" },
                "temperature": 0.2
            });

            let resp = client
                .post("https://api.openai.com/v1/chat/completions")
                .bearer_auth(settings.openai_api_key.trim())
                .json(&body)
                .send()
                .await
                .map_err(|e| format!("OpenAI request error: {}", e))?;

            if !resp.status().is_success() {
                let status = resp.status();
                let txt = resp.text().await.unwrap_or_default();
                return Err(format!("OpenAI error ({}): {}", status, txt));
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
                    provider: "openai".to_string(),
                    model: settings.openai_model.clone(),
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
