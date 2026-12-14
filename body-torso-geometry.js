import { bodyShapeScale } from "./body-shape-profile.js";
import { projectJoint } from "./model-lib.js";

const TORSO_LAYOUTS = Object.freeze({
  human: [{ id: "human-torso", chain: ["pelvis", "neck"], bottom: ["rHip", "lHip"], top: ["rShoulder", "lShoulder"], topFactor: 0.34 }],
  anthro: [{ id: "human-torso", chain: ["pelvis", "neck"], bottom: ["rHip", "lHip"], top: ["rShoulder", "lShoulder"], topFactor: 0.34 }],
  hybrid: [{ id: "human-torso", chain: ["pelvis", "neck"], bottom: ["rHip", "lHip"], top: ["rShoulder", "lShoulder"], topFactor: 0.34 }],
  fairy: [{ id: "human-torso", chain: ["pelvis", "neck"], bottom: ["rHip", "lHip"], top: ["rShoulder", "lShoulder"], topFactor: 0.34 }],
  mermaid: [{ id: "human-torso", chain: ["pelvis", "neck"], bottom: ["pelvis"], top: ["rShoulder", "lShoulder"], topFactor: 0.34, bottomFactor: 0.36 }],
  beast: [{ id: "quadruped-torso", chain: ["pelvis", "spine", "withers"], bottom: ["rHip", "lHip"], top: ["rShoulder", "lShoulder"], topFactor: 0.78 }],
  centaur: [
    { id: "equine-torso", chain: ["horsePelvis", "horseSpine", "withers"], bottom: ["rrHip", "rlHip"], top: ["frHip", "flHip"], topFactor: 0.78 },
    { id: "human-torso", chain: ["pelvis", "neck"], bottom: ["pelvis"], top: ["rShoulder", "lShoulder"], topFactor: 0.34, bottomFactor: 0.36 },
  ],
  dragon: [{ id: "draconic-torso", chain: ["pelvis", "spine", "chest"], bottom: ["rHip", "lHip"], top: ["rShoulder", "lShoulder"], topFactor: 0.82 }],
});

function distance(a, b) {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

function samplePolyline(points, t) {
  const lengths = [];
  let total = 0;
  for (let i = 1; i < points.length; i += 1) {
    const length = distance(points[i - 1], points[i]);
    lengths.push(length);
    total += length;
  }
  if (!Number.isFinite(total) || total < 1e-8) return null;

  let remaining = Math.min(1, Math.max(0, t)) * total;
  for (let i = 0; i < lengths.length; i += 1) {
    if (remaining <= lengths[i] || i === lengths.length - 1) {
      const ratio = lengths[i] > 0 ? remaining / lengths[i] : 0;
      return {
        x: points[i].x + (points[i + 1].x - points[i].x) * ratio,
        y: points[i].y + (points[i + 1].y - points[i].y) * ratio,
      };
    }
    remaining -= lengths[i];
  }
  return null;
}

function profileScale(profile, t) {
  const stations = [
    [0, "pelvis"],
    [0.25, "waist"],
    [0.58, "chest"],
    [0.82, "shoulders"],
    [1, "neck"],
  ];
  for (let i = 1; i < stations.length; i += 1) {
    const [nextT, nextId] = stations[i];
    const [previousT, previousId] = stations[i - 1];
    if (t > nextT) continue;
    const ratio = (t - previousT) / (nextT - previousT);
    const previous = bodyShapeScale(profile, previousId);
    const next = bodyShapeScale(profile, nextId);
    return previous + (next - previous) * ratio;
  }
  return bodyShapeScale(profile, "neck");
}

function pairWidth(points, pair, fallback = null) {
  if (!Array.isArray(pair) || pair.length === 0) return fallback;
  if (pair.length === 1) return fallback;
  const a = points.get(pair[0]);
  const b = points.get(pair[1]);
  if (!a || !b) return fallback;
  return distance(a, b);
}

function createContour(layout, projected, profile) {
  const rawCenterline = layout.chain.map((id) => projected.get(id));
  if (rawCenterline.some((point) => !point)) return null;
  const centerline = rawCenterline.filter((point, index) =>
    index === 0 || distance(rawCenterline[index - 1], point) > 1e-8,
  );
  if (centerline.length < 2) return null;

  const topSpan = pairWidth(projected, layout.top);
  const bottomSpan = pairWidth(
    projected,
    layout.bottom,
    topSpan ? topSpan * (layout.bottomFactor ?? 0.72) : null,
  );
  if (!Number.isFinite(topSpan) || !Number.isFinite(bottomSpan) ||
      topSpan <= 0 || bottomSpan <= 0) return null;

  const count = 20;
  const left = [];
  const right = [];
  const widths = [];
  for (let i = 0; i <= count; i += 1) {
    const t = i / count;
    const center = samplePolyline(centerline, t);
    const before = samplePolyline(centerline, Math.max(0, t - 0.01));
    const after = samplePolyline(centerline, Math.min(1, t + 0.01));
    if (!center || !before || !after) return null;

    const dx = after.x - before.x;
    const dy = after.y - before.y;
    const length = Math.hypot(dx, dy);
    if (!Number.isFinite(length) || length < 1e-8) return null;
    const normalX = -dy / length;
    const normalY = dx / length;
    const shoulderT = 0.82;
    const taperT = Math.max(0, Math.min(1, (t - shoulderT) / (1 - shoulderT)));
    const halfWidthAtT = t <= shoulderT
      ? bottomSpan + (topSpan - bottomSpan) * (t / shoulderT)
      : topSpan + (topSpan * layout.topFactor - topSpan) * taperT;
    const baseHalfWidth = halfWidthAtT / 2;
    const radius = Math.max(1, baseHalfWidth * profileScale(profile, t));
    widths.push(radius);
    left.push({ x: center.x + normalX * radius, y: center.y + normalY * radius });
    right.push({ x: center.x - normalX * radius, y: center.y - normalY * radius });
  }

  return {
    id: layout.id,
    points: [...left, ...right.reverse()],
    centerline,
    widths,
  };
}

export function createBodyTorsoGeometry(species, pose, profile, width, height) {
  const layouts = TORSO_LAYOUTS[species?.id] ?? [];
  if (!layouts.length || !Array.isArray(species.joints) || !pose ||
      !Number.isFinite(width) || width <= 0 ||
      !Number.isFinite(height) || height <= 0) return [];

  const projected = new Map();
  for (const joint of species.joints) {
    const point = pose[joint.id];
    if (!point || !Number.isFinite(point.x) || !Number.isFinite(point.y)) continue;
    projected.set(joint.id, projectJoint(point, width, height));
  }

  return layouts
    .map((layout) => createContour(layout, projected, profile))
    .filter(Boolean);
}
