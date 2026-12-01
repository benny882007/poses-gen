import { useCallback, useEffect, useRef, useState } from "react";
import {
  SPECIES,
  type Pose,
  type SpeciesId,
  boneLength,
  clonePose,
  dragJoint,
  flipPose,
  poseJson,
  renderPose,
  restLengths,
  speciesById,
} from "./model";

const STORAGE_KEY = "pose-studio-v2";

const SIZES = [
  { id: "512", label: "512 × 512", w: 512, h: 512 },
  { id: "768", label: "768 × 768", w: 768, h: 768 },
  { id: "1024", label: "1024 × 1024", w: 1024, h: 1024 },
  { id: "512x768", label: "512 × 768", w: 512, h: 768 },
  { id: "768x512", label: "768 × 512", w: 768, h: 512 },
];

function nearest(speciesId: SpeciesId, pose: Pose, x: number, y: number, w: number, h: number) {
  const species = speciesById(speciesId);
  let best: string | null = null;
  let bestD = 26 * 26;
  for (const joint of species.joints) {
    const p = pose[joint.id];
    if (!p) continue;
    const dx = p.x * w - x;
    const dy = p.y * h - y;
    const d = dx * dx + dy * dy;
    if (d < bestD) {
      bestD = d;
      best = joint.id;
    }
  }
  return best;
}

export function PoseStudio() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const [speciesId, setSpeciesId] = useState<SpeciesId>("human");
  const [presetId, setPresetId] = useState("stand");
  const [pose, setPose] = useState<Pose>(() => clonePose(SPECIES[0].presets[0].pose));
  const [lengths, setLengths] = useState<Record<string, number>>(() =>
    restLengths(SPECIES[0], SPECIES[0].presets[0].pose),
  );
  const [active, setActive] = useState<string | null>(null);
  const [sizeId, setSizeId] = useState("768");
  const [labels, setLabels] = useState(false);
  const [limits, setLimits] = useState(true);
  const [mannequin, setMannequin] = useState(true);
  const [status, setStatus] = useState("Тяни сустав — кость держит длину, сгиб ограничен.");
  const [view, setView] = useState({ w: 640, h: 640 });
  const drag = useRef<string | null>(null);
  const species = speciesById(speciesId);
  const size = SIZES.find((s) => s.id === sizeId) ?? SIZES[1];

  useEffect(() => {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return;
    try {
      const data = JSON.parse(raw) as {
        speciesId?: SpeciesId;
        pose?: Pose;
        sizeId?: string;
        limits?: boolean;
        mannequin?: boolean;
      };
      if (data.speciesId && SPECIES.some((s) => s.id === data.speciesId)) {
        const spec = speciesById(data.speciesId);
        if (data.pose && spec.joints.every((j) => data.pose?.[j.id])) {
          setSpeciesId(data.speciesId);
          setPose(data.pose);
          setLengths(restLengths(spec, data.pose));
        }
      }
      if (data.sizeId && SIZES.some((s) => s.id === data.sizeId)) setSizeId(data.sizeId);
      if (typeof data.limits === "boolean") setLimits(data.limits);
      if (typeof data.mannequin === "boolean") setMannequin(data.mannequin);
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ speciesId, pose, sizeId, limits, mannequin }),
    );
  }, [speciesId, pose, sizeId, limits, mannequin]);

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const fit = () => {
      const rect = el.getBoundingClientRect();
      const maxW = Math.max(240, rect.width - 8);
      const maxH = Math.max(240, rect.height - 8);
      const aspect = size.w / size.h;
      let w = maxW;
      let h = w / aspect;
      if (h > maxH) {
        h = maxH;
        w = h * aspect;
      }
      setView({ w: Math.floor(w), h: Math.floor(h) });
    };
    fit();
    const obs = new ResizeObserver(fit);
    obs.observe(el);
    return () => obs.disconnect();
  }, [size.w, size.h]);

  const paint = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const scale = window.devicePixelRatio || 1;
    canvas.width = Math.floor(view.w * scale);
    canvas.height = Math.floor(view.h * scale);
    canvas.style.width = `${view.w}px`;
    canvas.style.height = `${view.h}px`;
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    renderPose(ctx, species, pose, view.w, view.h, { labels, active, mannequin });
  }, [pose, view, labels, active, species, mannequin]);

  useEffect(() => {
    paint();
  }, [paint]);

  function loadSpecies(id: SpeciesId) {
    const spec = speciesById(id);
    const preset = spec.presets[0];
    setSpeciesId(id);
    setPresetId(preset.id);
    setPose(clonePose(preset.pose));
    setLengths(restLengths(spec, preset.pose));
    setStatus(spec.blurb);
  }

  function loadPreset(id: string) {
    const preset = species.presets.find((p) => p.id === id) ?? species.presets[0];
    setPresetId(preset.id);
    setPose(clonePose(preset.pose));
    setLengths(restLengths(species, preset.pose));
    setStatus(preset.label);
  }

  function pointerPos(e: React.PointerEvent<HTMLCanvasElement>) {
    const rect = canvasRef.current!.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  }

  function onDown(e: React.PointerEvent<HTMLCanvasElement>) {
    const { x, y } = pointerPos(e);
    const id = nearest(speciesId, pose, x, y, view.w, view.h);
    if (!id) return;
    drag.current = id;
    setActive(id);
    e.currentTarget.setPointerCapture(e.pointerId);
  }

  function onMove(e: React.PointerEvent<HTMLCanvasElement>) {
    const id = drag.current;
    if (!id) return;
    const { x, y } = pointerPos(e);
    setPose((prev) => dragJoint(species, prev, lengths, id, x / view.w, y / view.h, limits));
  }

  function onUp() {
    drag.current = null;
    setActive(null);
  }

  function exportCanvas(withLabels: boolean, asMannequin: boolean) {
    const c = document.createElement("canvas");
    c.width = size.w;
    c.height = size.h;
    const ctx = c.getContext("2d");
    if (!ctx) return null;
    renderPose(ctx, species, pose, size.w, size.h, {
      labels: withLabels,
      active: null,
      mannequin: asMannequin,
    });
    return c;
  }

  function download(asMannequin: boolean) {
    const c = exportCanvas(false, asMannequin);
    if (!c) return;
    const a = document.createElement("a");
    a.href = c.toDataURL("image/png");
    a.download = `${species.id}_${asMannequin ? "mannequin" : "sticks"}_${size.w}x${size.h}.png`;
    a.click();
    setStatus(asMannequin ? "PNG манекена скачан" : "PNG скелета скачан");
  }

  function downloadJSON() {
    const blob = new Blob([JSON.stringify(poseJson(species, pose, size.w, size.h), null, 2)], {
      type: "application/json",
    });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `${species.id}_pose.json`;
    a.click();
    setStatus("JSON скачан");
  }

  const flexNote = active
    ? species.joints.find((j) => j.id === active)
    : null;

  return (
    <div className="flex h-full min-h-0 flex-col bg-bg text-fg md:flex-row">
      <aside className="flex max-h-[46vh] w-full shrink-0 flex-col gap-3 overflow-y-auto border-b border-border bg-surface p-3 md:h-full md:max-h-none md:w-80 md:border-r md:border-b-0">
        <div>
          <h1 className="text-lg font-semibold tracking-tight">Pose Studio</h1>
          <p className="text-sm text-muted">Строение суставов и манекен для ComfyUI</p>
        </div>

        <section>
          <p className="mb-1.5 text-xs tracking-wide text-muted uppercase">Тип</p>
          <div className="grid grid-cols-2 gap-1.5">
            {SPECIES.map((item) => (
              <button
                key={item.id}
                type="button"
                className={`rounded-md border px-2 py-2 text-left text-sm ${
                  item.id === speciesId
                    ? "border-primary bg-primary text-primary-fg"
                    : "border-border bg-raised hover:border-primary"
                }`}
                onClick={() => loadSpecies(item.id)}
              >
                {item.label}
              </button>
            ))}
          </div>
          <p className="mt-1.5 text-xs text-muted">{species.blurb}</p>
        </section>

        <section>
          <p className="mb-1.5 text-xs tracking-wide text-muted uppercase">Поза</p>
          <div className="flex flex-wrap gap-1.5">
            {species.presets.map((preset) => (
              <button
                key={preset.id}
                type="button"
                className="rounded-md border border-border bg-raised px-3 py-2 text-sm hover:border-primary"
                onClick={() => loadPreset(preset.id)}
              >
                {preset.label}
              </button>
            ))}
            <button
              type="button"
              className="rounded-md border border-border bg-raised px-3 py-2 text-sm"
              onClick={() => {
                setPose((p) => flipPose(species, p));
                setStatus("Отражено");
              }}
            >
              Отразить
            </button>
            <button
              type="button"
              className="rounded-md border border-border bg-raised px-3 py-2 text-sm"
              onClick={() => loadPreset(species.presets[0].id)}
            >
              Сброс
            </button>
          </div>
        </section>

        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={limits} onChange={(e) => setLimits(e.target.checked)} />
          Лимиты сгиба
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={mannequin} onChange={(e) => setMannequin(e.target.checked)} />
          Объёмный манекен
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={labels} onChange={(e) => setLabels(e.target.checked)} />
          Подписи
        </label>

        <label className="text-sm text-muted">
          Экспорт
          <select
            value={sizeId}
            onChange={(e) => setSizeId(e.target.value)}
            className="mt-1 w-full rounded-md border border-border bg-raised px-2 py-2 text-sm text-fg"
          >
            {SIZES.map((s) => (
              <option key={s.id} value={s.id}>
                {s.label}
              </option>
            ))}
          </select>
        </label>

        <button
          type="button"
          className="rounded-md bg-primary px-3 py-2.5 text-sm font-medium text-primary-fg"
          onClick={() => download(true)}
        >
          Скачать манекен PNG
        </button>
        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            className="rounded-md border border-border bg-raised px-2 py-2 text-sm"
            onClick={() => download(false)}
          >
            Скелет PNG
          </button>
          <button
            type="button"
            className="rounded-md border border-border bg-raised px-2 py-2 text-sm"
            onClick={downloadJSON}
          >
            JSON
          </button>
        </div>
        <p className="text-xs leading-relaxed text-muted">
          {active && flexNote
            ? `${flexNote.label} · сгиб до ${flexNote.flex}° · длина ${boneLength(species, pose, active).toFixed(2)}`
            : "Кости не растягиваются. Дочерние суставы едут вместе с родителем."}
        </p>
      </aside>

      <div ref={wrapRef} className="relative flex min-h-0 flex-1 items-center justify-center bg-bg p-2">
        <canvas
          ref={canvasRef}
          className="touch-none rounded-lg border border-border bg-black"
          onPointerDown={onDown}
          onPointerMove={onMove}
          onPointerUp={onUp}
          onPointerCancel={onUp}
        />
        <p className="pointer-events-none absolute bottom-3 left-1/2 max-w-[92%] -translate-x-1/2 truncate rounded-md bg-black/70 px-3 py-1 text-xs text-fg">
          {status}
        </p>
      </div>
    </div>
  );
}
