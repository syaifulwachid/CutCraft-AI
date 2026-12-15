import React, { useEffect, useState } from "react";
import {
  Boxes,
  CheckCircle2,
  Download,
  Loader2,
  PackagePlus,
  RefreshCw,
  X,
  XCircle,
} from "lucide-react";
import {
  downloadRvmModel,
  getSidecarStatus,
  installVisionDeps,
} from "../lib/tauriBridge";
import type { SidecarEnvironmentStatus } from "../types";

interface ModelManagerModalProps {
  onClose: () => void;
}

export const ModelManagerModal: React.FC<ModelManagerModalProps> = ({ onClose }) => {
  const [status, setStatus] = useState<SidecarEnvironmentStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [logMsg, setLogMsg] = useState<string | null>(null);

  const refresh = async () => {
    setLoading(true);
    try {
      const s = await getSidecarStatus();
      setStatus(s);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    refresh();
  }, []);

  const handleDownloadRvm = async () => {
    setBusyAction("rvm");
    setLogMsg("Mengunduh rvm_mobilenetv3_fp32.onnx (14.4 MB) dari GitHub Releases...");
    try {
      const path = await downloadRvmModel();
      setLogMsg(`Berhasil diunduh ke: ${path}`);
      await refresh();
    } catch (err) {
      setLogMsg(`Error: ${String(err)}`);
    } finally {
      setBusyAction(null);
    }
  };

  const handleInstallDeps = async () => {
    setBusyAction("deps");
    setLogMsg("Memasang onnxruntime, opencv-python-headless, numpy via pip (1x saja)...");
    try {
      const msg = await installVisionDeps();
      setLogMsg(msg);
      await refresh();
    } catch (err) {
      setLogMsg(`Error: ${String(err)}`);
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-2xl bg-[#111521] border border-[#252e45] rounded-2xl shadow-2xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[#1f273b] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Boxes className="w-4 h-4 text-fuchsia-400" />
            <div>
              <h2 className="text-sm font-bold text-white">Local AI Models & Sidecar Manager</h2>
              <p className="text-[11px] text-slate-400">
                On-demand local models (0 RAM saat idle, dioptimalkan untuk Intel UHD 620 / CPU).
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              onClick={refresh}
              className="p-1.5 rounded-lg hover:bg-[#1c2336] text-slate-400 hover:text-white cursor-pointer"
              title="Refresh Status"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
            </button>
            <button
              onClick={onClose}
              className="p-1.5 rounded-lg hover:bg-[#1c2336] text-slate-400 hover:text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="p-5 space-y-4 max-h-[75vh] overflow-y-auto text-xs">
          {/* Python Sidecar Environment */}
          {status && (
            <div className="p-3.5 rounded-xl bg-[#0d1019] border border-[#20283d] space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-slate-200">
                  Python ONNX Sidecar Runtime ({status.pythonVersion})
                </span>
                {(!status.onnxruntimeInstalled || !status.opencvInstalled) && (
                  <button
                    onClick={handleInstallDeps}
                    disabled={busyAction !== null}
                    className="px-2.5 py-1 rounded-lg bg-sky-500 hover:bg-sky-400 disabled:opacity-40 text-slate-950 font-semibold text-[11px] flex items-center gap-1 cursor-pointer"
                  >
                    {busyAction === "deps" ? (
                      <Loader2 className="w-3 h-3 animate-spin" />
                    ) : (
                      <PackagePlus className="w-3 h-3" />
                    )}
                    <span>Install Python Vision Deps</span>
                  </button>
                )}
              </div>

              <div className="grid grid-cols-3 gap-2 text-[11px]">
                {[
                  { label: "Python", ok: status.pythonFound },
                  { label: "onnxruntime", ok: status.onnxruntimeInstalled },
                  { label: "OpenCV (cv2)", ok: status.opencvInstalled },
                ].map((item) => (
                  <div
                    key={item.label}
                    className="px-2.5 py-1.5 rounded-lg bg-[#141926] border border-[#222a40] flex items-center justify-between"
                  >
                    <span className="text-slate-300">{item.label}</span>
                    {item.ok ? (
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                    ) : (
                      <XCircle className="w-3.5 h-3.5 text-amber-400" />
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {logMsg && (
            <div className="p-2.5 rounded-lg bg-sky-500/10 border border-sky-500/30 text-[11px] text-sky-200 whitespace-pre-wrap">
              {logMsg}
            </div>
          )}

          {/* Model Cards */}
          <div className="space-y-2.5">
            {status?.models.map((m) => (
              <div
                key={m.id}
                className="p-3.5 rounded-xl bg-[#141926] border border-[#232b40] flex items-start justify-between gap-3"
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-white">{m.name}</span>
                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-[#0c0f17] text-slate-400 font-mono">
                      {m.sizeLabel}
                    </span>
                  </div>
                  <div className="text-[10px] text-sky-400 font-mono">{m.repo}</div>
                  <p className="text-[11px] text-slate-400">{m.description}</p>
                </div>

                <div className="shrink-0">
                  {m.installed ? (
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-[11px] font-semibold">
                      <CheckCircle2 className="w-3.5 h-3.5" /> Ready
                    </span>
                  ) : m.canOneClickDownload ? (
                    <button
                      onClick={handleDownloadRvm}
                      disabled={busyAction !== null}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-fuchsia-600 hover:bg-fuchsia-500 disabled:opacity-40 text-white text-[11px] font-semibold cursor-pointer"
                    >
                      {busyAction === "rvm" ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Download className="w-3.5 h-3.5" />
                      )}
                      <span>Download ({m.sizeLabel})</span>
                    </button>
                  ) : (
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-500/15 border border-amber-500/30 text-amber-300 text-[10px]">
                      Install Deps ↑
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="px-5 py-3 border-t border-[#1f273b] bg-[#0d1018] flex items-center justify-between text-[10px] text-slate-500">
          <span className="truncate">Models dir: {status?.modelsDir}</span>
          <button
            onClick={onClose}
            className="px-4 py-1.5 rounded-lg bg-[#192030] hover:bg-[#222b40] text-xs text-slate-200 cursor-pointer shrink-0 ml-2"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
