"use client";

import Link from "next/link";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { DashboardPageHeader } from "@/app/components/DashboardSection";
import type { StatsStyleVersionSummary } from "@/lib/statsStyle";
import {
  DEFAULT_STATS_STYLE as defaults,
  resolveMatchedStatsStyle,
  type NormalizedStatsStyle,
  type StatsBackgroundStyle,
  type StatsFontStyle,
  type StatsGradientDirection,
  type StatsImageFit,
  type StatsNavItemStyle,
  type StatsWheelLayout,
} from "@/lib/statsStyleShared";

const fontOptions = [
  { value: "sans", label: "Sans" },
  { value: "serif", label: "Serif" },
  { value: "mono", label: "Monospace" },
  { value: "old-london", label: "Old London" },
] as const;

const directionOptions: Array<{ value: StatsGradientDirection; label: string }> = [
  { value: "to bottom", label: "Down" },
  { value: "to top", label: "Up" },
  { value: "to right", label: "Right" },
  { value: "to left", label: "Left" },
  { value: "to bottom right", label: "Down right" },
  { value: "to bottom left", label: "Down left" },
  { value: "to top right", label: "Up right" },
  { value: "to top left", label: "Up left" },
];

const quickColors = [
  "#000000",
  "#ffffff",
  "#ff9fc6",
  "#ff6fae",
  "#d162a4",
  "#a30262",
  "#ff9a56",
  "#d52d00",
  "#16a34a",
  "#dc2626",
  "#60a5fa",
  "#a78bfa",
];

function normalizeHex(value: string, fallback: string) {
  const clean = value.trim().toLowerCase();
  return /^#([0-9a-f]{3}|[0-9a-f]{6})$/.test(clean) ? clean : fallback;
}

function getErrorMessage(error: unknown, fallback: string) {
  return error instanceof Error ? error.message : fallback;
}

function hexToRgb(hex: string) {
  const normalized = normalizeHex(hex, "#000000");
  const raw = normalized.slice(1);
  const full = raw.length === 3 ? raw.split("").map((c) => c + c).join("") : raw;
  return {
    r: parseInt(full.slice(0, 2), 16),
    g: parseInt(full.slice(2, 4), 16),
    b: parseInt(full.slice(4, 6), 16),
  };
}

function rgbToHex(r: number, g: number, b: number) {
  return `#${[r, g, b].map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0")).join("")}`;
}

function buildPreviewStyle(surface: StatsBackgroundStyle) {
  if (surface.mode === "image" && surface.imageUrl.trim()) {
    return {
      backgroundColor: surface.color,
      backgroundImage: `url("${surface.imageUrl.trim().replace(/"/g, "\\\"")}")`,
      backgroundPosition: "center",
      backgroundRepeat: surface.imageFit === "repeat" ? "repeat" : "no-repeat",
      backgroundSize: surface.imageFit === "repeat" ? "auto" : "cover",
    };
  }

  if (surface.mode === "gradient") {
    const colors = surface.gradientColors.filter(Boolean);
    const resolved = colors.length >= 2 ? colors : [surface.color, surface.color];
    return {
      backgroundColor: resolved[0],
      backgroundImage: `linear-gradient(${surface.gradientDirection}, ${resolved.join(", ")})`,
    };
  }

  return { backgroundColor: surface.color };
}

export function AdvancedColorField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  const safeValue = normalizeHex(value, "#000000");
  const rgb = useMemo(() => hexToRgb(safeValue), [safeValue]);
  const [draft, setDraft] = useState(safeValue);

  useEffect(() => {
    setDraft(safeValue);
  }, [safeValue]);

  return (
    <div className="rounded-2xl border border-zinc-200 bg-white p-3 shadow-sm">
      <div className="flex items-center justify-between gap-3">
        <span className="text-xs font-medium text-zinc-800">{label}</span>
        <div className="h-8 w-8 rounded-xl border border-black/10" style={{ background: safeValue }} />
      </div>

      <div className="mt-3 flex flex-wrap gap-2">
        {quickColors.map((color) => (
          <button
            key={color}
            type="button"
            onClick={() => onChange(color)}
            className="h-7 w-7 rounded-lg border border-black/10 transition hover:scale-105"
            style={{ background: color }}
            title={color}
          />
        ))}
      </div>

      <div className="mt-3 rounded-xl border border-zinc-200 px-3 py-2">
        <div className="text-[11px] uppercase tracking-[0.18em] text-zinc-500">Hex</div>
        <input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={() => {
            const next = normalizeHex(draft, safeValue);
            setDraft(next);
            onChange(next);
          }}
          placeholder="#ff9fc6"
          spellCheck={false}
          className="mt-1 w-full bg-transparent text-sm text-zinc-900 outline-none"
        />
      </div>

      <div className="mt-3 grid gap-2">
        {([
          ["R", rgb.r, (next: number) => onChange(rgbToHex(next, rgb.g, rgb.b))],
          ["G", rgb.g, (next: number) => onChange(rgbToHex(rgb.r, next, rgb.b))],
          ["B", rgb.b, (next: number) => onChange(rgbToHex(rgb.r, rgb.g, next))],
        ] as const).map(([name, channel, setter]) => (
          <label key={name} className="grid grid-cols-[20px_1fr_42px] items-center gap-3 text-xs text-zinc-600">
            <span>{name}</span>
            <input
              type="range"
              min={0}
              max={255}
              value={channel}
              onChange={(e) => setter(Number(e.target.value))}
              className="w-full"
            />
            <span className="text-right tabular-nums">{channel}</span>
          </label>
        ))}
      </div>
    </div>
  );
}

export function BackgroundEditor({
  label,
  value,
  onChange,
}: {
  label: string;
  value: StatsBackgroundStyle;
  onChange: (value: StatsBackgroundStyle) => void;
}) {
  const gradientColors = value.gradientColors.length ? value.gradientColors : [value.color, value.color];

  const setGradientColor = (index: number, color: string) => {
    const next = gradientColors.slice();
    next[index] = color;
    onChange({ ...value, gradientColors: next });
  };

  return (
    <div className="rounded-3xl border border-zinc-200 bg-white/90 p-4 shadow-sm">
      <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
        <div>
          <div className="text-sm font-semibold text-zinc-900">{label}</div>
          <div className="mt-1 text-xs text-zinc-500">Pick a solid color, image, or a gradient stack.</div>
        </div>
        <div className="h-24 w-full rounded-2xl border border-black/10 md:w-44" style={buildPreviewStyle(value)} />
      </div>

      <div className="mt-4 grid gap-2 sm:grid-cols-3">
        {([
          ["color", "Color"],
          ["image", "Image"],
          ["gradient", "Gradient"],
        ] as const).map(([mode, modeLabel]) => (
          <button
            key={mode}
            type="button"
            onClick={() => onChange({ ...value, mode })}
            className={`rounded-2xl border px-3 py-2 text-sm transition ${value.mode === mode ? "border-zinc-900 bg-zinc-900 text-white" : "border-zinc-200 bg-white text-zinc-800 hover:border-zinc-400"}`}
          >
            {modeLabel}
          </button>
        ))}
      </div>

      <div className="mt-4">
        <AdvancedColorField
          label={value.mode === "image" ? "Fallback color" : value.mode === "gradient" ? "Base color" : "Color"}
          value={value.color}
          onChange={(color) => onChange({ ...value, color })}
        />
      </div>

      {value.mode === "image" ? (
        <div className="mt-4 grid gap-4 md:grid-cols-[1fr_180px]">
          <label className="block text-sm text-zinc-800">
            <span className="text-xs font-medium">Image URL or path</span>
            <input
              value={value.imageUrl}
              onChange={(e) => onChange({ ...value, imageUrl: e.target.value })}
              placeholder="/img/noise.png or https://..."
              spellCheck={false}
              className="mt-2 w-full rounded-xl border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-900 outline-none"
            />
          </label>
          <label className="block text-sm text-zinc-800">
            <span className="text-xs font-medium">Image mode</span>
            <select
              value={value.imageFit}
              onChange={(e) => onChange({ ...value, imageFit: e.target.value as StatsImageFit })}
              className="mt-2 w-full rounded-xl border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-900 outline-none"
            >
              <option value="cover">Cover</option>
              <option value="repeat">Repeat</option>
            </select>
          </label>
        </div>
      ) : null}

      {value.mode === "gradient" ? (
        <div className="mt-4 rounded-2xl border border-zinc-200 bg-zinc-50 p-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <div className="text-sm font-medium text-zinc-900">Gradient colors</div>
              <div className="text-xs text-zinc-500">Add as many stops as you want.</div>
            </div>
            <button
              type="button"
              onClick={() => onChange({ ...value, gradientColors: [...gradientColors, gradientColors[gradientColors.length - 1] ?? value.color] })}
              className="rounded-xl border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-800 transition hover:border-zinc-400"
            >
              Add color
            </button>
          </div>

          <label className="mt-4 block text-sm text-zinc-800">
            <span className="text-xs font-medium">Direction</span>
            <select
              value={value.gradientDirection}
              onChange={(e) => onChange({ ...value, gradientDirection: e.target.value as StatsGradientDirection })}
              className="mt-2 w-full rounded-xl border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-900 outline-none"
            >
              {directionOptions.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>

          <div className="mt-4 grid gap-3">
            {gradientColors.map((color, index) => (
              <div key={index} className="rounded-2xl border border-zinc-200 bg-white p-3">
                <div className="mb-3 flex items-center justify-between gap-3">
                  <div className="text-xs font-medium text-zinc-700">Stop {index + 1}</div>
                  {gradientColors.length > 2 ? (
                    <button
                      type="button"
                      onClick={() => onChange({ ...value, gradientColors: gradientColors.filter((_, i) => i !== index) })}
                      className="rounded-lg border border-red-200 px-2 py-1 text-xs text-red-700 transition hover:bg-red-50"
                    >
                      Remove
                    </button>
                  ) : null}
                </div>
                <AdvancedColorField label={`Gradient color ${index + 1}`} value={color} onChange={(next) => setGradientColor(index, next)} />
              </div>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}

const wheelLayoutOptions: Array<{ value: StatsWheelLayout; title: string; blurb: string }> = [
  {
    value: "classic",
    title: "Classic",
    blurb: "The wheel page shares the scratch page's look and every scratch style setting below applies to it.",
  },
  {
    value: "fortune",
    title: "Fortune",
    blurb: "A pastel Wheel of Fortune board with stat tiles, a hall of fame, daily sparklines, a prize donut and a two-pane leaderboard. Brings its own colors; only the shared nav and leaderboard size carry over.",
  },
];

/** Games whose new layout is styled on the page itself. */
const liveEditors = [{ href: "/dashboard/live/wheel", label: "Edit the Wheel page live", icon: "🎡" }];

function WheelLayoutPreview({ layout }: { layout: StatsWheelLayout }) {
  if (layout === "fortune") {
    return (
      <div className="grid gap-1 rounded-xl bg-gradient-to-b from-[#ece5ff] to-[#dbeeff] p-2">
        <div className="mx-auto h-2 w-1/2 rounded-full border border-[#33b7a4] bg-white/80" />
        <div className="grid grid-cols-6 gap-1">
          {["#e9ddff", "#d4f4ea", "#ffd9e8", "#d8ebff", "#ffe3cf", "#fff1bf"].map((color) => (
            <div key={color} className="h-4 rounded bg-white" style={{ borderTop: `3px solid ${color}` }} />
          ))}
        </div>
        <div className="grid grid-cols-3 gap-1">
          <div className="h-5 rounded bg-white" style={{ borderTop: "3px solid #d4f4ea" }} />
          <div className="h-5 rounded bg-white" style={{ borderTop: "3px solid #ffd9e8" }} />
          <div className="h-5 rounded bg-white" style={{ borderTop: "3px solid #fff1bf" }} />
        </div>
        <div className="grid grid-cols-[1fr_1fr_auto] gap-1">
          <div className="h-5 rounded bg-white" />
          <div className="h-5 rounded bg-white" />
          <div className="h-5 w-5 rounded-full border-4 border-[#c9b6ff] bg-white" />
        </div>
        <div className="h-6 rounded bg-white" />
      </div>
    );
  }
  return (
    <div className="grid gap-1 rounded-xl bg-black p-2">
      <div className="grid gap-1 rounded-lg bg-white p-1.5">
        <div className="h-1.5 w-1/3 rounded bg-zinc-300" />
        <div className="grid grid-cols-3 gap-1">
          <div className="h-4 rounded border border-zinc-200" />
          <div className="h-4 rounded border border-zinc-200" />
          <div className="h-4 rounded border border-zinc-200" />
        </div>
        <div className="grid grid-cols-2 gap-1">
          <div className="grid gap-1">
            <div className="h-6 rounded border border-zinc-200" />
            <div className="h-6 rounded border border-zinc-200" />
          </div>
          <div className="h-[52px] rounded border border-zinc-200" />
        </div>
      </div>
    </div>
  );
}

function WheelLayoutPicker({ value, onChange }: { value: StatsWheelLayout; onChange: (value: StatsWheelLayout) => void }) {
  return (
    <div className="grid gap-4 md:grid-cols-2" role="radiogroup" aria-label="Wheel page layout">
      {wheelLayoutOptions.map((option) => {
        const active = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onChange(option.value)}
            className={[
              "grid gap-3 rounded-2xl border-2 bg-white p-4 text-left transition",
              active ? "border-[#FF9FC6] shadow-[0_0_0_4px_rgba(255,159,198,0.2)]" : "border-zinc-200 hover:border-zinc-300",
            ].join(" ")}
          >
            <WheelLayoutPreview layout={option.value} />
            <div>
              <div className="flex items-center gap-2 text-sm font-semibold text-zinc-900">
                <span
                  className={["h-3 w-3 rounded-full border", active ? "border-[#FF9FC6] bg-[#FF9FC6]" : "border-zinc-300"].join(" ")}
                  aria-hidden
                />
                {option.title}
                {option.value === "classic" ? <span className="text-xs font-normal text-zinc-500">(current default)</span> : null}
              </div>
              <p className="mt-1 text-xs text-zinc-600">{option.blurb}</p>
            </div>
          </button>
        );
      })}
    </div>
  );
}

/** Collapsed until opened. Native details, so it keeps opening while the form is disabled. */
function SectionCard({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children: ReactNode;
}) {
  return (
    <details className="group min-w-0 rounded-3xl border border-zinc-200 bg-zinc-50/80">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-4 rounded-3xl p-5 [&::-webkit-details-marker]:hidden">
        <div>
          <h3 className="text-base font-semibold text-zinc-900">{title}</h3>
          <p className="mt-1 text-sm text-zinc-600">{description}</p>
        </div>
        <ChevronDown className="h-5 w-5 shrink-0 text-zinc-500 transition-transform group-open:rotate-180" aria-hidden />
      </summary>
      <div className="mx-5 grid gap-5 border-t border-zinc-200 py-5">{children}</div>
    </details>
  );
}

/** Greys out and disables settings that follow the Blackjack page. */
function MatchLock({ locked, children }: { locked: boolean; children: ReactNode }) {
  return (
    <fieldset disabled={locked} className={`grid min-w-0 gap-5 ${locked ? "opacity-50" : ""}`}>
      {children}
    </fieldset>
  );
}

function MatchNote({ children }: { children: ReactNode }) {
  return <p className="rounded-2xl border border-[#FF9FC6]/30 bg-[#fff7fb] px-4 py-3 text-sm text-zinc-700">{children}</p>;
}

function SelectField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: StatsFontStyle;
  onChange: (value: StatsFontStyle) => void;
}) {
  return (
    <label className="block text-sm text-zinc-800">
      <span className="text-xs font-medium">{label}</span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value as StatsFontStyle)}
        className="mt-2 w-full rounded-xl border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-900 outline-none"
      >
        {fontOptions.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </label>
  );
}

function NumberField({
  label,
  value,
  min,
  max,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  onChange: (value: number) => void;
}) {
  return (
    <label className="block text-sm text-zinc-800">
      <span className="text-xs font-medium">{label}</span>
      <input
        type="number"
        min={min}
        max={max}
        value={value}
        onChange={(e) => onChange(Number(e.target.value) || min)}
        className="mt-2 w-full rounded-xl border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-900 outline-none"
      />
    </label>
  );
}

function CheckboxField({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <label className="flex items-center gap-3 rounded-2xl border border-zinc-200 bg-white px-4 py-3 text-sm text-zinc-800">
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="h-4 w-4 rounded border-zinc-300"
      />
      <span>{label}</span>
    </label>
  );
}

function NavItemStyleEditor({
  title,
  value,
  onChange,
}: {
  title: string;
  value: StatsNavItemStyle;
  onChange: (value: StatsNavItemStyle) => void;
}) {
  return (
    <div className="grid gap-4 rounded-3xl border border-zinc-200 bg-zinc-50/60 p-4">
      <div className="text-sm font-semibold text-zinc-900">{title}</div>
      <BackgroundEditor
        label={`${title} background`}
        value={value.background}
        onChange={(background) => onChange({ ...value, background })}
      />
      <div className="grid gap-4 md:grid-cols-2">
        <NumberField
          label={`${title} border radius`}
          value={value.borderRadius}
          min={0}
          max={999}
          onChange={(borderRadius) => onChange({ ...value, borderRadius })}
        />
        <NumberField
          label={`${title} font size`}
          value={value.fontSize}
          min={8}
          max={72}
          onChange={(fontSize) => onChange({ ...value, fontSize })}
        />
        <AdvancedColorField
          label={`${title} font color`}
          value={value.fontColor}
          onChange={(fontColor) => onChange({ ...value, fontColor })}
        />
        <SelectField
          label={`${title} font family`}
          value={value.fontStyle}
          onChange={(fontStyle) => onChange({ ...value, fontStyle })}
        />
      </div>
    </div>
  );
}

const versionDate = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "medium" });

export function StatsStyleEditor() {
  const [style, setStyle] = useState(defaults);
  const [versions, setVersions] = useState<StatsStyleVersionSummary[] | null>(null);
  const [selectedVersion, setSelectedVersion] = useState("");
  const [operation, setOperation] = useState<"save" | "reset" | "restore" | null>(null);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState<string | null>(null);
  const busy = operation !== null;
  const matched = style.matchAllPages;
  // Locked fields show the Blackjack values the pages wear; `style` keeps the host's own for later.
  const shown = useMemo(() => resolveMatchedStatsStyle(style), [style]);

  useEffect(() => {
    const controller = new AbortController();
    (async () => {
      try {
        const res = await fetch("/api/admin/stats-style", { cache: "no-store", signal: controller.signal });
        const data = await res.json().catch(() => null);
        if (!res.ok || !data?.style) throw new Error(data?.error ?? "Failed to load stats style");
        if (controller.signal.aborted) return;
        setStyle(data.style);
        setVersions(data.versions ?? []);
      } catch (e: unknown) {
        if (!controller.signal.aborted) setMessage(getErrorMessage(e, "Failed to load stats style"));
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    })();
    return () => controller.abort();
  }, []);

  const pieColors = useMemo(() => {
    const arr = style.pieChartColors.slice(0, 6);
    while (arr.length < 6) arr.push(defaults.pieChartColors[arr.length]);
    return arr;
  }, [style.pieChartColors]);

  const updateStyle = async (
    action: NonNullable<typeof operation>,
    body: NormalizedStatsStyle | { versionId: string },
    successMessage: string,
    errorMessage: string,
  ) => {
    setOperation(action);
    setMessage(null);
    try {
      const res = await fetch("/api/admin/stats-style", {
        method: action === "restore" ? "POST" : "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json().catch(() => null);
      if (res.status === 404 && "versionId" in body) {
        setVersions((current) => current?.filter(({ id }) => id !== body.versionId) ?? null);
        setSelectedVersion("");
      }
      if (!res.ok || !data?.style) throw new Error(data?.error ?? errorMessage);
      setStyle(data.style);
      setVersions(data.versions ?? []);
      setSelectedVersion("");
      setMessage(successMessage);
    } catch (e: unknown) {
      setMessage(getErrorMessage(e, errorMessage));
    } finally {
      setOperation(null);
    }
  };

  const reset = () => {
    if (!window.confirm("Reset all stats pages to the default style? This saves the defaults immediately and discards unsaved edits.")) return;
    return updateStyle("reset", defaults, "Stats style reset to defaults", "Failed to reset stats style");
  };

  const restore = () => {
    if (!selectedVersion || !window.confirm("Restore this style across all stats pages? This will discard unsaved edits.")) return;
    return updateStyle("restore", { versionId: selectedVersion }, "Stats style restored", "Failed to restore stats style");
  };

  const setPieColor = (index: number, value: string) => {
    setStyle((current) => {
      const next = current.pieChartColors.slice(0, 6);
      while (next.length < 6) next.push(defaults.pieChartColors[next.length]);
      next[index] = value;
      return { ...current, pieChartColors: next };
    });
  };

  return (
    <div className="stats-style-editor rounded-3xl cute-border admin-item-container">
      <DashboardPageHeader
        title="Stats style"
        description="Customize the public stats pages: choose the wheel page layout, then style the shared nav, the main dealer page and the scratch page. The marbles page wears the scratch page's style."
      />

      {loading ? <div className="mt-4 text-sm text-zinc-700">Loading…</div> : null}

      {versions ? (
        <div className="mt-6">
          <SectionCard
            title="Version history"
            description="Your last 30 saved styles are kept, including the current style. Restoring a version saves it as the current style."
          >
            {versions.length ? (
              <div className="flex flex-wrap items-end gap-3">
                <label className="block min-w-0 text-sm text-zinc-800">
                  <span className="text-xs font-medium">Saved version</span>
                  <select
                    value={selectedVersion}
                    onChange={(e) => setSelectedVersion(e.target.value)}
                    disabled={busy}
                    className="mt-2 block max-w-full rounded-xl border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-900 outline-none"
                  >
                    <option value="">Choose an earlier version</option>
                    {versions.map(({ id, savedAt }, index) => (
                      <option key={id} value={id}>
                        {versionDate.format(new Date(savedAt))} · {index + 1} {index === 0 ? "save" : "saves"} ago
                      </option>
                    ))}
                  </select>
                </label>
                <button
                  type="button"
                  onClick={restore}
                  disabled={busy || !selectedVersion}
                  className="rounded-xl border border-zinc-300 bg-white px-4 py-2 text-sm font-medium text-zinc-800 transition hover:bg-zinc-50 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {operation === "restore" ? "Restoring…" : "Restore version"}
                </button>
              </div>
            ) : (
              <p className="text-sm text-zinc-600">No earlier versions yet.</p>
            )}
          </SectionCard>
        </div>
      ) : null}

      <fieldset disabled={busy || loading} className="mt-6 grid min-w-0 gap-6">
        <label className="flex cursor-pointer items-start gap-3 rounded-3xl border border-zinc-200 bg-zinc-50/80 p-5">
          <input
            type="checkbox"
            checked={matched}
            onChange={(e) => setStyle((s) => ({ ...s, matchAllPages: e.target.checked }))}
            className="mt-1 h-4 w-4 shrink-0 rounded border-zinc-300"
          />
          <span>
            <span className="block text-base font-semibold text-zinc-900">Match all pages</span>
            <span className="mt-1 block text-sm text-zinc-600">
              Scratch, Wheel and Marbles copy the Blackjack page&apos;s style. Their own settings are kept and come back when you turn this off.
            </span>
          </span>
        </label>
        <SectionCard
          title="Wheel page layout"
          description="Pick which look the public wheel page wears. Classic keeps the scratch-styled page; Fortune is the new pastel board."
        >
          {matched ? <MatchNote>Match all pages is on, so the wheel page uses Classic in the Blackjack page&apos;s style.</MatchNote> : null}
          <MatchLock locked={matched}>
            <WheelLayoutPicker value={shown.wheelLayout} onChange={(wheelLayout) => setStyle((s) => ({ ...s, wheelLayout }))} />
          </MatchLock>
          {shown.wheelLayout === "fortune" ? (
            <div className="rounded-2xl border border-[#FF9FC6]/30 bg-[#fff7fb] p-4">
              <div className="text-sm font-medium text-zinc-900">Live editors</div>
              <p className="mt-1 text-xs text-zinc-600">
                The new layouts are styled on the page itself. Hover any element to highlight it, click it to change its color, image or gradient, and watch it update live.
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                {liveEditors.map((editor) => (
                  <Link
                    key={editor.href}
                    href={editor.href}
                    className="inline-flex items-center gap-2 rounded-xl bg-zinc-900 px-4 py-2 text-sm font-medium text-white transition hover:bg-black"
                  >
                    <span aria-hidden>{editor.icon}</span>
                    {editor.label}
                  </Link>
                ))}
              </div>
            </div>
          ) : null}
        </SectionCard>
        <SectionCard
          title="Shared nav"
          description="These settings style the shared top navigation shown on every public stats page."
        >
          <div className="grid gap-4 md:grid-cols-2">
            <CheckboxField
              label="Show Blackjack link"
              checked={style.publicNavShowBlackjack}
              onChange={(publicNavShowBlackjack) => setStyle((s) => ({ ...s, publicNavShowBlackjack }))}
            />
            <CheckboxField
              label="Show Scratch link"
              checked={style.publicNavShowScratch}
              onChange={(publicNavShowScratch) => setStyle((s) => ({ ...s, publicNavShowScratch }))}
            />
            <CheckboxField
              label="Show Wheel link"
              checked={style.publicNavShowWheel}
              onChange={(publicNavShowWheel) => setStyle((s) => ({ ...s, publicNavShowWheel }))}
            />
            <CheckboxField
              label="Show Marbles link"
              checked={style.publicNavShowMarbles}
              onChange={(publicNavShowMarbles) => setStyle((s) => ({ ...s, publicNavShowMarbles }))}
            />
          </div>

          <BackgroundEditor
            label="Nav container background"
            value={style.publicNavBackground}
            onChange={(publicNavBackground) => setStyle((s) => ({ ...s, publicNavBackground }))}
          />

          <div className="grid gap-4 md:grid-cols-2">
            <NumberField
              label="Nav container border radius"
              value={style.publicNavBorderRadius}
              min={0}
              max={999}
              onChange={(publicNavBorderRadius) => setStyle((s) => ({ ...s, publicNavBorderRadius }))}
            />
            <NumberField
              label="Nav container font size"
              value={style.publicNavFontSize}
              min={8}
              max={72}
              onChange={(publicNavFontSize) => setStyle((s) => ({ ...s, publicNavFontSize }))}
            />
            <AdvancedColorField
              label="Nav container font color"
              value={style.publicNavFontColor}
              onChange={(publicNavFontColor) => setStyle((s) => ({ ...s, publicNavFontColor }))}
            />
            <SelectField
              label="Nav container font family"
              value={style.publicNavFontStyle}
              onChange={(publicNavFontStyle) => setStyle((s) => ({ ...s, publicNavFontStyle }))}
            />
          </div>

          <NavItemStyleEditor
            title="Inactive link"
            value={style.publicNavInactive}
            onChange={(publicNavInactive) => setStyle((s) => ({ ...s, publicNavInactive }))}
          />
          <NavItemStyleEditor
            title="Hover link"
            value={style.publicNavHover}
            onChange={(publicNavHover) => setStyle((s) => ({ ...s, publicNavHover }))}
          />
          <NavItemStyleEditor
            title="Active link"
            value={style.publicNavActive}
            onChange={(publicNavActive) => setStyle((s) => ({ ...s, publicNavActive }))}
          />
        </SectionCard>
        <SectionCard
          title="Blackjack page"
          description="These settings style the main blackjack stats page, including dealer charts and player leaderboards."
        >
          <div className="grid gap-4">
            <BackgroundEditor label="Page background" value={style.background} onChange={(background) => setStyle((s) => ({ ...s, background }))} />
            <BackgroundEditor label="Container background" value={style.containerBackground} onChange={(containerBackground) => setStyle((s) => ({ ...s, containerBackground }))} />
            <BackgroundEditor label="Element background" value={style.elementBackground} onChange={(elementBackground) => setStyle((s) => ({ ...s, elementBackground }))} />
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <AdvancedColorField
              label="Title/subtitle text color"
              value={style.headerTextColor}
              onChange={(headerTextColor) => setStyle((s) => ({ ...s, headerTextColor }))}
            />
            <AdvancedColorField label="Font color" value={style.fontColor} onChange={(fontColor) => setStyle((s) => ({ ...s, fontColor }))} />
            <SelectField label="Font style" value={style.fontStyle} onChange={(fontStyle) => setStyle((s) => ({ ...s, fontStyle }))} />
            <NumberField label="Leaderboard size" value={style.leaderboardSize} min={1} max={100} onChange={(leaderboardSize) => setStyle((s) => ({ ...s, leaderboardSize }))} />
            <NumberField label="Bar chart days" value={style.barChartDays} min={1} max={365} onChange={(barChartDays) => setStyle((s) => ({ ...s, barChartDays }))} />
          </div>

          <div className="rounded-2xl border border-[#FF9FC6]/30 bg-[#fff7fb] p-4">
            <div className="text-sm font-medium text-zinc-900">Pie chart colors</div>
            <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {pieColors.map((color, index) => (
                <AdvancedColorField key={index} label={`Color ${index + 1}`} value={color} onChange={(value) => setPieColor(index, value)} />
              ))}
            </div>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <AdvancedColorField label="Bar chart profit color" value={style.barChartProfitColor} onChange={(barChartProfitColor) => setStyle((s) => ({ ...s, barChartProfitColor }))} />
            <AdvancedColorField label="Bar chart loss color" value={style.barChartLossColor} onChange={(barChartLossColor) => setStyle((s) => ({ ...s, barChartLossColor }))} />
          </div>

          <div className="grid gap-4">
            <BackgroundEditor
              label="Player search popup background"
              value={style.playerSearchPopupBackground}
              onChange={(playerSearchPopupBackground) => setStyle((s) => ({ ...s, playerSearchPopupBackground }))}
            />
            <AdvancedColorField
              label="Player search field accent color"
              value={style.playerSearchAccentColor}
              onChange={(playerSearchAccentColor) => setStyle((s) => ({ ...s, playerSearchAccentColor }))}
            />
            <div className="grid gap-4 md:grid-cols-3">
              <AdvancedColorField
                label="Player popup daily profit color"
                value={style.playerSearchChartProfitColor}
                onChange={(playerSearchChartProfitColor) => setStyle((s) => ({ ...s, playerSearchChartProfitColor }))}
              />
              <AdvancedColorField
                label="Player popup daily loss color"
                value={style.playerSearchChartLossColor}
                onChange={(playerSearchChartLossColor) => setStyle((s) => ({ ...s, playerSearchChartLossColor }))}
              />
              <AdvancedColorField
                label="Player popup total profit line color"
                value={style.playerSearchChartTotalProfitColor}
                onChange={(playerSearchChartTotalProfitColor) => setStyle((s) => ({ ...s, playerSearchChartTotalProfitColor }))}
              />
            </div>
          </div>
        </SectionCard>

        <SectionCard
          title="Scratch page"
          description="These settings style the scratch page separately, with its own surfaces, fonts, leaderboard size, and chart palette."
        >
          {matched ? (
            <MatchNote>Match all pages is on, so the greyed out settings follow the Blackjack page. The leaderboard header and tabs can still be styled here.</MatchNote>
          ) : null}
          <MatchLock locked={matched}>
            <div className="grid gap-4">
              <BackgroundEditor label="Page background" value={shown.scratchBackground} onChange={(scratchBackground) => setStyle((s) => ({ ...s, scratchBackground }))} />
              <BackgroundEditor label="Container background" value={shown.scratchContainerBackground} onChange={(scratchContainerBackground) => setStyle((s) => ({ ...s, scratchContainerBackground }))} />
              <BackgroundEditor label="Element background" value={shown.scratchElementBackground} onChange={(scratchElementBackground) => setStyle((s) => ({ ...s, scratchElementBackground }))} />
            </div>

            <div className="grid gap-4 md:grid-cols-2">
              <AdvancedColorField label="Font color" value={shown.scratchFontColor} onChange={(scratchFontColor) => setStyle((s) => ({ ...s, scratchFontColor }))} />
              <SelectField label="Font style" value={shown.scratchFontStyle} onChange={(scratchFontStyle) => setStyle((s) => ({ ...s, scratchFontStyle }))} />
              <NumberField label="Leaderboard size" value={shown.scratchLeaderboardSize} min={1} max={100} onChange={(scratchLeaderboardSize) => setStyle((s) => ({ ...s, scratchLeaderboardSize }))} />
            </div>

            <div className="grid gap-4 md:grid-cols-3">
              <AdvancedColorField label="Cards chart color" value={shown.scratchChartCardsColor} onChange={(scratchChartCardsColor) => setStyle((s) => ({ ...s, scratchChartCardsColor }))} />
              <AdvancedColorField label="Winning cards chart color" value={shown.scratchChartWinsColor} onChange={(scratchChartWinsColor) => setStyle((s) => ({ ...s, scratchChartWinsColor }))} />
              <AdvancedColorField label="Total value chart color" value={shown.scratchChartValueColor} onChange={(scratchChartValueColor) => setStyle((s) => ({ ...s, scratchChartValueColor }))} />
            </div>
          </MatchLock>

          <div className="grid gap-4 md:grid-cols-2">
            <MatchLock locked={matched}>
              <BackgroundEditor
                label="Leaderboard table background"
                value={shown.scratchLeaderboardTableBackground}
                onChange={(scratchLeaderboardTableBackground) => setStyle((s) => ({ ...s, scratchLeaderboardTableBackground }))}
              />
            </MatchLock>
            <BackgroundEditor
              label="Leaderboard table header background"
              value={style.scratchLeaderboardTableHeaderBackground}
              onChange={(scratchLeaderboardTableHeaderBackground) => setStyle((s) => ({ ...s, scratchLeaderboardTableHeaderBackground }))}
            />
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <AdvancedColorField
              label="Leaderboard table header text color"
              value={style.scratchLeaderboardTableHeaderTextColor}
              onChange={(scratchLeaderboardTableHeaderTextColor) => setStyle((s) => ({ ...s, scratchLeaderboardTableHeaderTextColor }))}
            />
            <BackgroundEditor
              label="Tab button container background"
              value={style.scratchLeaderboardTabContainerBackground}
              onChange={(scratchLeaderboardTabContainerBackground) => setStyle((s) => ({ ...s, scratchLeaderboardTabContainerBackground }))}
            />
          </div>

          <div className="grid gap-4">
            <BackgroundEditor
              label="Tab button active background"
              value={style.scratchLeaderboardTabActiveBackground}
              onChange={(scratchLeaderboardTabActiveBackground) => setStyle((s) => ({ ...s, scratchLeaderboardTabActiveBackground }))}
            />
            <BackgroundEditor
              label="Tab button inactive background"
              value={style.scratchLeaderboardTabInactiveBackground}
              onChange={(scratchLeaderboardTabInactiveBackground) => setStyle((s) => ({ ...s, scratchLeaderboardTabInactiveBackground }))}
            />
            <BackgroundEditor
              label="Tab button hover background"
              value={style.scratchLeaderboardTabHoverBackground}
              onChange={(scratchLeaderboardTabHoverBackground) => setStyle((s) => ({ ...s, scratchLeaderboardTabHoverBackground }))}
            />
          </div>

          <div className="grid gap-4 md:grid-cols-3">
            <AdvancedColorField
              label="Tab active text color"
              value={style.scratchLeaderboardTabActiveTextColor}
              onChange={(scratchLeaderboardTabActiveTextColor) => setStyle((s) => ({ ...s, scratchLeaderboardTabActiveTextColor }))}
            />
            <AdvancedColorField
              label="Tab inactive text color"
              value={style.scratchLeaderboardTabInactiveTextColor}
              onChange={(scratchLeaderboardTabInactiveTextColor) => setStyle((s) => ({ ...s, scratchLeaderboardTabInactiveTextColor }))}
            />
            <AdvancedColorField
              label="Tab hover text color"
              value={style.scratchLeaderboardTabHoverTextColor}
              onChange={(scratchLeaderboardTabHoverTextColor) => setStyle((s) => ({ ...s, scratchLeaderboardTabHoverTextColor }))}
            />
          </div>
        </SectionCard>
      </fieldset>

      {/* Sticks to the bottom of the viewport while the editor is on screen, so Save is always within reach. */}
      <div className="sticky bottom-0 z-20 -mx-5 -mb-5 mt-5 flex flex-wrap items-center gap-3 rounded-b-3xl border-t border-zinc-200 bg-white/90 px-5 py-3 backdrop-blur">
        <button
          type="button"
          onClick={() => updateStyle("save", { ...style, pieChartColors: pieColors }, "Stats style saved", "Failed to save stats style")}
          disabled={busy || loading}
          className="rounded-xl bg-zinc-900 px-4 py-2 text-sm font-medium text-white transition hover:bg-black disabled:cursor-not-allowed disabled:opacity-60"
        >
          {operation === "save" ? "Saving…" : "Save style"}
        </button>
        <button
          type="button"
          onClick={reset}
          disabled={busy || loading}
          className="rounded-xl border border-zinc-300 bg-white px-4 py-2 text-sm font-medium text-zinc-800 transition hover:bg-zinc-50 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {operation === "reset" ? "Resetting…" : "Reset to defaults"}
        </button>
        <div role="status" className="text-sm text-zinc-700">{message}</div>
      </div>
    </div>
  );
}
