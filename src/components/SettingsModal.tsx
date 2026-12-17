import React, { useState } from "react";
import { CheckCircle2, Cloud, Cpu, FolderOpen, HardDrive, Loader2, RefreshCw, RotateCcw, Server, ShieldCheck, X, XCircle } from "lucide-react";
import type { AiConnectionTestResult, AiProvider, AiSettings, OllamaStatus } from "../types";
import { checkOllama, pickFolder, saveAiSettings, testAiConnection } from "../lib/tauriBridge";

interface SettingsModalProps {
  settings: AiSettings;
  onSave: (next: AiSettings) => void;
  onClose: () => void;
}

const PROVIDERS: { id: AiProvider; title: string; badge: string; desc: string }[] = [
  {
    id: "ollama",
    title: "Ollama (Local)",
    badge: "100% Offline • 0 Biaya",
    desc: "Jalankan Qwen, Llama, atau Gemma langsung di RAM 32GB PC Anda.",
  },
  {
    id: "anthropic",
    title: "Anthropic Claude",
    badge: "Cloud BYOK",
    desc: "Terbaik untuk penalaran editing kompleks & storyboard kreatif.",
  },
  {
    id: "gemini",
    title: "Google Gemini",
    badge: "Cloud BYOK",
    desc: "Cepat, hemat token, dan konteks panjang untuk skrip panjang.",
  },
  {
    id: "openai",
    title: "OpenAI GPT",
    badge: "Cloud BYOK",
    desc: "Tool-calling JSON stabil dengan GPT-4o / GPT-4o-mini.",
  },
  {
    id: "custom",
    title: "Custom OpenAI-Compatible",
    badge: "OpenRouter • Groq • LM Studio",
    desc: "Endpoint OpenAI-compatible kustom (lokal maupun cloud).",
  },
];

export const SettingsModal: React.FC<SettingsModalProps> = ({ settings, onSave, onClose }) => {
  const [draft, setDraft] = useState<AiSettings>({
    aiEnabled: true,
    requestTimeoutSec: 90,
    customBaseUrl: "",
    customApiKey: "",
    customModel: "",
    ...settings,
  });
  const [ollamaStatus, setOllamaStatus] = useState<OllamaStatus | null>(null);
  const [connResult, setConnResult] = useState<AiConnectionTestResult | null>(null);
  const [checking, setChecking] = useState(false);
  const [testingConn, setTestingConn] = useState(false);
  const [saving, setSaving] = useState(false);

  const handleTestConnection = async () => {
    setTestingConn(true);
    setConnResult(null);
    try {
      const res = await testAiConnection(draft);
      setConnResult(res);
    } finally {
      setTestingConn(false);
    }
  };

  const handleCheckOllama = async () => {
    setChecking(true);
    try {
      const res = await checkOllama(draft.ollamaUrl);
      setOllamaStatus(res);
      if (res.reachable && res.models.length > 0 && !res.models.includes(draft.ollamaModel)) {
        setDraft((d) => ({ ...d, ollamaModel: res.models[0] }));
      }
    } finally {
      setChecking(false);
    }
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      await saveAiSettings(draft);
      onSave(draft);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-xl bg-[#111521] border border-[#252e45] rounded-2xl shadow-2xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[#1f273b] flex items-center justify-between">
          <div>
            <h2 className="text-sm font-bold text-white">AI Brain Configuration (Dual Mode)</h2>
            <p className="text-[11px] text-slate-400">
              Pilih Ollama untuk 100% offline gratis atau masukkan API Key Anda (disimpan lokal).
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-[#1c2336] text-slate-400 hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 max-h-[75vh] overflow-y-auto">
          {/* Local-First AI Enable/Disable + DPAPI Security Badge */}
          <div className="p-3 rounded-xl bg-[#0d1019] border border-[#21293d] flex items-center justify-between gap-3 text-xs">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={draft.aiEnabled !== false}
                onChange={(e) => setDraft({ ...draft, aiEnabled: e.target.checked })}
                className="accent-emerald-500"
              />
              <div>
                <div className="font-semibold text-white">Aktifkan AI Assistant</div>
                <div className="text-[10px] text-slate-400">
                  Bila mati, semua editing lokal (Timeline, Rough Cut, Export) tetap berjalan 100% offline.
                </div>
              </div>
            </label>
            <span
              className="shrink-0 inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-[10px] text-emerald-300 font-medium"
              title="Semua API key dienkripsi per-user menggunakan Windows DPAPI saat disimpan"
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>DPAPI Encrypted</span>
            </span>
          </div>

          {/* Provider Selector Cards */}
          <div className="grid grid-cols-2 gap-2.5">
            {PROVIDERS.map((p) => {
              const active = draft.provider === p.id;
              return (
                <button
                  key={p.id}
                  onClick={() => setDraft({ ...draft, provider: p.id })}
                  className={`p-3 rounded-xl border text-left transition cursor-pointer ${
                    active
                      ? "bg-sky-500/15 border-sky-400/70"
                      : "bg-[#151a28] border-[#232b40] hover:border-slate-600"
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-xs font-semibold text-white flex items-center gap-1.5">
                      {p.id === "ollama" ? (
                        <Cpu className="w-3.5 h-3.5 text-emerald-400" />
                      ) : (
                        <Cloud className="w-3.5 h-3.5 text-sky-400" />
                      )}
                      {p.title}
                    </span>
                  </div>
                  <div className="text-[10px] text-sky-300 mt-1 font-medium">{p.badge}</div>
                  <p className="text-[10px] text-slate-400 mt-1 leading-snug">{p.desc}</p>
                </button>
              );
            })}
          </div>

          {/* Provider-specific fields */}
          {draft.provider === "ollama" && (
            <div className="p-4 rounded-xl bg-[#0d1019] border border-[#21293d] space-y-3 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-slate-200">Ollama Local Endpoint</span>
                <button
                  onClick={handleCheckOllama}
                  disabled={checking}
                  className="flex items-center gap-1 px-2.5 py-1 rounded bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/30 text-emerald-300 text-[11px] cursor-pointer"
                >
                  {checking ? (
                    <Loader2 className="w-3 h-3 animate-spin" />
                  ) : (
                    <RefreshCw className="w-3 h-3" />
                  )}
                  <span>Test & Deteksi Model</span>
                </button>
              </div>

              <div>
                <label className="text-[10px] text-slate-400">Base URL</label>
                <input
                  value={draft.ollamaUrl}
                  onChange={(e) => setDraft({ ...draft, ollamaUrl: e.target.value })}
                  className="mt-1 w-full bg-[#151a28] border border-[#252e45] rounded-lg px-3 py-1.5 text-xs text-white outline-none"
                />
              </div>

              <div>
                <label className="text-[10px] text-slate-400">Model Name</label>
                {ollamaStatus?.models && ollamaStatus.models.length > 0 ? (
                  <select
                    value={draft.ollamaModel}
                    onChange={(e) => setDraft({ ...draft, ollamaModel: e.target.value })}
                    className="mt-1 w-full bg-[#151a28] border border-[#252e45] rounded-lg px-3 py-1.5 text-xs text-white"
                  >
                    {ollamaStatus.models.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    value={draft.ollamaModel}
                    onChange={(e) => setDraft({ ...draft, ollamaModel: e.target.value })}
                    placeholder="qwen2.5:7b"
                    className="mt-1 w-full bg-[#151a28] border border-[#252e45] rounded-lg px-3 py-1.5 text-xs text-white outline-none"
                  />
                )}
              </div>

              {ollamaStatus && (
                <div
                  className={`flex items-center gap-2 text-[11px] p-2 rounded-lg ${
                    ollamaStatus.reachable
                      ? "bg-emerald-500/10 text-emerald-300"
                      : "bg-rose-500/10 text-rose-300"
                  }`}
                >
                  {ollamaStatus.reachable ? (
                    <>
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                      <span>
                        Ollama aktif! Terdeteksi {ollamaStatus.models.length} model lokal.
                      </span>
                    </>
                  ) : (
                    <>
                      <XCircle className="w-4 h-4 shrink-0" />
                      <span>{ollamaStatus.error}</span>
                    </>
                  )}
                </div>
              )}
            </div>
          )}

          {draft.provider === "anthropic" && (
            <div className="p-4 rounded-xl bg-[#0d1019] border border-[#21293d] space-y-3 text-xs">
              <div>
                <label className="text-[10px] text-slate-400">Anthropic API Key</label>
                <input
                  type="password"
                  value={draft.anthropicApiKey}
                  onChange={(e) => setDraft({ ...draft, anthropicApiKey: e.target.value })}
                  placeholder="sk-ant-..."
                  className="mt-1 w-full bg-[#151a28] border border-[#252e45] rounded-lg px-3 py-1.5 text-xs text-white outline-none"
                />
              </div>
              <div>
                <label className="text-[10px] text-slate-400">Claude Model</label>
                <input
                  value={draft.anthropicModel}
                  onChange={(e) => setDraft({ ...draft, anthropicModel: e.target.value })}
                  className="mt-1 w-full bg-[#151a28] border border-[#252e45] rounded-lg px-3 py-1.5 text-xs text-white outline-none"
                />
              </div>
            </div>
          )}

          {draft.provider === "gemini" && (
            <div className="p-4 rounded-xl bg-[#0d1019] border border-[#21293d] space-y-3 text-xs">
              <div>
                <label className="text-[10px] text-slate-400">Google Gemini API Key</label>
                <input
                  type="password"
                  value={draft.geminiApiKey}
                  onChange={(e) => setDraft({ ...draft, geminiApiKey: e.target.value })}
                  placeholder="AIza..."
                  className="mt-1 w-full bg-[#151a28] border border-[#252e45] rounded-lg px-3 py-1.5 text-xs text-white outline-none"
                />
              </div>
              <div>
                <label className="text-[10px] text-slate-400">Gemini Model</label>
                <input
                  value={draft.geminiModel}
                  onChange={(e) => setDraft({ ...draft, geminiModel: e.target.value })}
                  className="mt-1 w-full bg-[#151a28] border border-[#252e45] rounded-lg px-3 py-1.5 text-xs text-white outline-none"
                />
              </div>
            </div>
          )}

          {draft.provider === "openai" && (
            <div className="p-4 rounded-xl bg-[#0d1019] border border-[#21293d] space-y-3 text-xs">
              <div>
                <label className="text-[10px] text-slate-400">OpenAI API Key</label>
                <input
                  type="password"
                  value={draft.openaiApiKey}
                  onChange={(e) => setDraft({ ...draft, openaiApiKey: e.target.value })}
                  placeholder="sk-..."
                  className="mt-1 w-full bg-[#151a28] border border-[#252e45] rounded-lg px-3 py-1.5 text-xs text-white outline-none"
                />
              </div>
              <div>
                <label className="text-[10px] text-slate-400">OpenAI Model</label>
                <input
                  value={draft.openaiModel}
                  onChange={(e) => setDraft({ ...draft, openaiModel: e.target.value })}
                  className="mt-1 w-full bg-[#151a28] border border-[#252e45] rounded-lg px-3 py-1.5 text-xs text-white outline-none"
                />
              </div>
            </div>
          )}

          {draft.provider === "custom" && (
            <div className="p-4 rounded-xl bg-[#0d1019] border border-[#21293d] space-y-3 text-xs">
              <div className="flex items-center gap-1.5 font-semibold text-slate-200">
                <Server className="w-3.5 h-3.5 text-emerald-400" />
                <span>Custom OpenAI-Compatible Endpoint</span>
              </div>
              <div>
                <label className="text-[10px] text-slate-400">Base URL (contoh: https://openrouter.ai/api/v1 atau http://localhost:1234/v1)</label>
                <input
                  value={draft.customBaseUrl ?? ""}
                  onChange={(e) => setDraft({ ...draft, customBaseUrl: e.target.value })}
                  placeholder="https://api.groq.com/openai/v1"
                  className="mt-1 w-full bg-[#151a28] border border-[#252e45] rounded-lg px-3 py-1.5 text-xs text-white outline-none"
                />
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="text-[10px] text-slate-400">API Key (opsional untuk lokal)</label>
                  <input
                    type="password"
                    value={draft.customApiKey ?? ""}
                    onChange={(e) => setDraft({ ...draft, customApiKey: e.target.value })}
                    placeholder="sk-... / gsk_..."
                    className="mt-1 w-full bg-[#151a28] border border-[#252e45] rounded-lg px-3 py-1.5 text-xs text-white outline-none"
                  />
                </div>
                <div>
                  <label className="text-[10px] text-slate-400">Model Name</label>
                  <input
                    value={draft.customModel ?? ""}
                    onChange={(e) => setDraft({ ...draft, customModel: e.target.value })}
                    placeholder="llama-3.3-70b-versatile"
                    className="mt-1 w-full bg-[#151a28] border border-[#252e45] rounded-lg px-3 py-1.5 text-xs text-white outline-none"
                  />
                </div>
              </div>
            </div>
          )}

          {/* Connection Test & Request Timeout */}
          <div className="p-3.5 rounded-xl bg-[#0d1019] border border-[#21293d] space-y-2 text-xs">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="text-[11px] text-slate-300">Timeout (detik):</span>
                <input
                  type="number"
                  min={10}
                  max={300}
                  value={draft.requestTimeoutSec ?? 90}
                  onChange={(e) => setDraft({ ...draft, requestTimeoutSec: Number(e.target.value) || 90 })}
                  className="w-16 bg-[#151a28] border border-[#252e45] rounded px-2 py-1 text-xs text-white font-mono"
                />
              </div>
              <button
                type="button"
                onClick={handleTestConnection}
                disabled={testingConn}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/35 text-sky-300 text-[11px] font-medium cursor-pointer disabled:opacity-40"
              >
                {testingConn ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
                <span>Test Koneksi AI</span>
              </button>
            </div>
            {connResult && (
              <div
                className={`p-2 rounded-lg border text-[11px] flex items-center gap-1.5 ${
                  connResult.ok
                    ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-300"
                    : "bg-rose-500/10 border-rose-500/30 text-rose-300"
                }`}
              >
                {connResult.ok ? <CheckCircle2 className="w-3.5 h-3.5 shrink-0" /> : <XCircle className="w-3.5 h-3.5 shrink-0" />}
                <span>
                  {connResult.message} ({connResult.latencyMs}ms)
                </span>
              </div>
            )}
          </div>

          {/* Custom Media Storage Folder (Save Drive C Space) */}
          <div className="p-4 rounded-xl bg-[#0d1019] border border-[#21293d] space-y-2.5 text-xs">
            <div className="flex items-center justify-between gap-2">
              <div className="font-semibold text-slate-200 flex items-center gap-1.5">
                <HardDrive className="w-3.5 h-3.5 text-emerald-400" />
                <span>Lokasi Penyimpanan Media (Recordings, B-Roll, Template, Audio)</span>
              </div>
              {draft.storageDir && (
                <button
                  type="button"
                  onClick={() => setDraft({ ...draft, storageDir: "" })}
                  className="flex items-center gap-1 text-[10px] text-slate-400 hover:text-amber-300 cursor-pointer"
                  title="Kembalikan ke folder default Videos/CutCraftAI"
                >
                  <RotateCcw className="w-3 h-3" /> Default
                </button>
              )}
            </div>
            <p className="text-[10px] text-slate-400">
              Arahkan ke Drive D (mis. <code className="text-sky-300">D:\CutCraftAI</code>) agar hasil rekaman, klip YouTube, dan media proyek tidak memenuhi Drive C.
            </p>
            <div className="flex items-center gap-2">
              <input
                value={draft.storageDir ?? ""}
                onChange={(e) => setDraft({ ...draft, storageDir: e.target.value })}
                placeholder="Default: Videos\CutCraftAI (Drive C)"
                className="flex-1 bg-[#151a28] border border-[#252e45] rounded-lg px-2.5 py-1.5 text-xs text-white font-mono outline-none"
              />
              <button
                type="button"
                onClick={async () => {
                  const chosen = await pickFolder("Pilih Folder Penyimpanan CutCraft AI (mis. D:\\CutCraftAI)");
                  if (chosen) setDraft((d) => ({ ...d, storageDir: chosen }));
                }}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/35 text-emerald-300 text-[11px] font-medium shrink-0 cursor-pointer"
              >
                <FolderOpen className="w-3.5 h-3.5" />
                <span>Pilih Folder</span>
              </button>
            </div>
          </div>

          {/* Optional Free Stock B-Roll & Audio Keys */}
          <div className="p-4 rounded-xl bg-[#0d1019] border border-[#21293d] space-y-2.5 text-xs">
            <div className="font-semibold text-slate-200">
              Free Stock B-Roll, GIF & Audio SFX API Keys (Opsional)
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="text-[10px] text-slate-400">Pexels API Key (Gratis)</label>
                <input
                  type="password"
                  value={draft.pexelsApiKey ?? ""}
                  onChange={(e) => setDraft({ ...draft, pexelsApiKey: e.target.value })}
                  placeholder="pexels key..."
                  className="mt-1 w-full bg-[#151a28] border border-[#252e45] rounded-lg px-2.5 py-1.5 text-xs text-white outline-none"
                />
              </div>
              <div>
                <label className="text-[10px] text-slate-400">Pixabay API Key (Gratis)</label>
                <input
                  type="password"
                  value={draft.pixabayApiKey ?? ""}
                  onChange={(e) => setDraft({ ...draft, pixabayApiKey: e.target.value })}
                  placeholder="pixabay key..."
                  className="mt-1 w-full bg-[#151a28] border border-[#252e45] rounded-lg px-2.5 py-1.5 text-xs text-white outline-none"
                />
              </div>
              <div>
                <label className="text-[10px] text-slate-400">Unsplash Access Key (Foto HD Gratis)</label>
                <input
                  type="password"
                  value={draft.unsplashApiKey ?? ""}
                  onChange={(e) => setDraft({ ...draft, unsplashApiKey: e.target.value })}
                  placeholder="unsplash access key..."
                  className="mt-1 w-full bg-[#151a28] border border-[#252e45] rounded-lg px-2.5 py-1.5 text-xs text-white outline-none"
                />
              </div>
              <div>
                <label className="text-[10px] text-slate-400">GIPHY API Key (GIF & Stiker Gratis)</label>
                <input
                  type="password"
                  value={draft.giphyApiKey ?? ""}
                  onChange={(e) => setDraft({ ...draft, giphyApiKey: e.target.value })}
                  placeholder="giphy key..."
                  className="mt-1 w-full bg-[#151a28] border border-[#252e45] rounded-lg px-2.5 py-1.5 text-xs text-white outline-none"
                />
              </div>
              <div className="col-span-2">
                <label className="text-[10px] text-slate-400">Freesound API Key (Audio SFX Gratis)</label>
                <input
                  type="password"
                  value={draft.freesoundApiKey ?? ""}
                  onChange={(e) => setDraft({ ...draft, freesoundApiKey: e.target.value })}
                  placeholder="freesound key..."
                  className="mt-1 w-full bg-[#151a28] border border-[#252e45] rounded-lg px-2.5 py-1.5 text-xs text-white outline-none"
                />
              </div>
            </div>
          </div>
        </div>

        <div className="px-5 py-3 border-t border-[#1f273b] bg-[#0d1018] flex justify-end gap-2">
          <button
            onClick={onClose}
            className="px-4 py-1.5 rounded-lg bg-[#192030] hover:bg-[#222b40] text-xs text-slate-300 cursor-pointer"
          >
            Cancel
          </button>
          <button
            onClick={handleSave}
            disabled={saving}
            className="px-4 py-1.5 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 font-semibold text-xs cursor-pointer"
          >
            {saving ? "Saving..." : "Save Configuration"}
          </button>
        </div>
      </div>
    </div>
  );
};
