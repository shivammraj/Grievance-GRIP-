"use client";

import { useEffect, useState } from "react";
import { X, SlidersHorizontal, RefreshCw } from "lucide-react";

export function SettingsDrawer({
  open,
  onClose,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  onSaved?: () => void;
}) {
  const [sim, setSim] = useState(0.75);
  const [dup, setDup] = useState(0.92);
  const [win, setWin] = useState(30);
  const [rad, setRad] = useState(1.0);
  const [shadowMode, setShadowMode] = useState(true);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState("");

  useEffect(() => {
    if (!open) return;
    fetch("/api/settings")
      .then((r) => r.json())
      .then((d) => {
        if (d.settings) {
          setSim(d.settings.similarity_threshold);
          setDup(d.settings.duplicate_threshold);
          setWin(d.settings.repeat_window_days);
          setRad(d.settings.matching_radius_km);
          if (typeof d.settings.shadow_mode_enabled === "boolean") {
            setShadowMode(d.settings.shadow_mode_enabled);
          }
        }
      })
      .catch(() => {});
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  async function handleSave(rerun: boolean) {
    setSaving(true);
    setMsg("");
    try {
      const res = await fetch("/api/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          similarity_threshold: sim,
          duplicate_threshold: dup,
          repeat_window_days: win,
          matching_radius_km: rad,
          shadow_mode_enabled: shadowMode,
          rerun,
        }),
      });
      const data = await res.json();
      setMsg(
        rerun
          ? `Saved (${data.worker_status}).`
          : "Settings saved to audit log."
      );
      if (onSaved) onSaved();
    } catch {
      setMsg("Failed to save settings.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-slate-900/30"
      role="dialog"
      aria-modal="true"
      aria-label="Clustering settings"
    >
      <div className="w-full max-w-md bg-white h-full border-l border-slate-200 p-6 flex flex-col justify-between overflow-y-auto">
        <div className="space-y-5">
          <div className="flex items-center justify-between border-b border-slate-200 pb-3">
            <div className="flex items-center gap-2 font-semibold text-[#252525]">
              <SlidersHorizontal className="h-4 w-4 text-[#4F46E5]" aria-hidden="true" />
              <span>Clustering Thresholds</span>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close settings"
              className="p-1 rounded-lg hover:bg-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <label className="block space-y-1">
            <span className="text-sm font-medium">
              Similarity Threshold: <strong>{sim.toFixed(2)}</strong>
            </span>
            <input
              type="range"
              min={0.5}
              max={0.95}
              step={0.01}
              value={sim}
              onChange={(e) => setSim(Number(e.target.value))}
              className="w-full"
            />
          </label>

          <label className="block space-y-1">
            <span className="text-sm font-medium">
              Duplicate Threshold: <strong>{dup.toFixed(2)}</strong>
            </span>
            <input
              type="range"
              min={0.8}
              max={0.99}
              step={0.01}
              value={dup}
              onChange={(e) => setDup(Number(e.target.value))}
              className="w-full"
            />
          </label>

          <label className="block space-y-1">
            <span className="text-sm font-medium">
              Repeat Window (days): <strong>{win}d</strong>
            </span>
            <input
              type="range"
              min={7}
              max={60}
              step={1}
              value={win}
              onChange={(e) => setWin(Number(e.target.value))}
              className="w-full"
            />
          </label>

          <label className="block space-y-1">
            <span className="text-sm font-medium">
              Matching Radius (km): <strong>{rad.toFixed(1)} km</strong>
            </span>
            <input
              type="range"
              min={0.5}
              max={3.0}
              step={0.5}
              value={rad}
              onChange={(e) => setRad(Number(e.target.value))}
              className="w-full"
            />
          </label>

          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 flex items-center justify-between gap-3">
            <div>
              <div className="text-sm font-medium text-[#252525]">Shadow Mode</div>
              <div className="text-xs text-slate-600">
                Analyse &amp; suggest without modifying official records.
              </div>
            </div>
            <input
              type="checkbox"
              aria-label="Enable Shadow Mode"
              checked={shadowMode}
              onChange={(e) => setShadowMode(e.target.checked)}
              className="h-4 w-4 accent-[#4F46E5] cursor-pointer"
            />
          </div>

          {msg && (
            <div className="text-xs px-3 py-2 rounded-lg bg-slate-100 text-slate-700 border border-slate-200">
              {msg}
            </div>
          )}
        </div>

        <div className="flex items-center gap-2 pt-4 border-t border-slate-200">
          <button
            type="button"
            disabled={saving}
            onClick={() => handleSave(false)}
            className="flex-1 px-3 py-2 text-sm font-medium rounded-lg border border-slate-200 hover:bg-slate-50"
          >
            Save
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => handleSave(true)}
            className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-sm font-medium rounded-lg bg-[#4F46E5] text-white hover:bg-indigo-700"
          >
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            <span>Re-run clustering</span>
          </button>
        </div>
      </div>
    </div>
  );
}
