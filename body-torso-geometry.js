import { bodyShapeScale } from "./body-shape-profile.js";
import { projectJoint } from "./model-lib.js";

const TORSO_LAYOUTS = Object.freeze({
  human: [{ id: "human-torso", chain: ["pelvis", "neck"], bottom: ["rHip", "lHip"], top: ["rShoulder", "lShoulder"], topFactor: 0.34, bottomCenter: true, topCenter: true, topCenterBeforeEnd: true }],
  anthro: [{ id: "human-torso", chain: ["pelvis", "neck"], bottom: ["rHip", "lHip"], top: ["rShoulder", "lShoulder"], topFactor: 0.34, bottomCenter: true, topCenter: true, topCenterBeforeEnd: true }],
  hybrid: [{ id: "human-torso", chain: ["pelvis", "neck"], bottom: ["rHip", "lHip"], top: ["rShoulder", "lShoulder"], topFactor: 0.34, bottomCenter: true, topCenter: true, topCenterBeforeEnd: true }],
  fairy: [{ id: "human-torso", chain: ["pelvis", "neck"], bottom: ["rHip", "lHip"], top: ["rShoulder", "lShoulder"], topFactor: 0.34, bottomCenter: true, topCenter: true, topCenterBeforeEnd: true }],
  mermaid: [{ id: "human-torso", chain: ["pelvis", "neck"], bottom: ["pelvis"], top: ["rShoulder", "lShoulder"], topFactor: 0.34, bottomFactor: 0.36, topCenter: true, topCenterBeforeEnd: true }],
  beast: [{ id: "quadruped-torso", chain: ["pelvis", "spine", "withers"], bottom: ["rHip", "lHip"], top: ["rShoulder", "lShoulder"], topFactor: 1, bottomCenter: true, topCenter: true }],
  centaur: [
    { id: "equine-torso", chain: ["horsePelvis", "horseSpine", "withers"], bottom: ["rrHip", "rlHip"], top: ["frHip", "flHip"], topFactor: 1, bottomCenter: true, topCenter: true },
    { id: "human-torso", chain: ["pelvis", "neck"], bottom: ["pelvis"], top: ["rShoulder", "lShoulder"], topFactor: 0.34, bottomFactor: 0.36, topCenter: true, topCenterBeforeEnd: true },
  ],
  dragon: [{ id: "draconic-torso", chain: ["pelvis", "spine", "chest"], bottom: ["rHip", "lHip"], top: ["rShoulder", "lShoulder"], topFactor: 0.82, topCenter: true, topCenterBeforeEnd: true }],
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


function cross(a, b, c) {
  return (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
}

function onSegment(a, b, point, epsilon = 1e-8) {
  return Math.abs(cross(a, b, point)) <= epsilon &&
    point.x >= Math.min(a.x, b.x) - epsilon &&
    point.x <= Math.max(a.x, b.x) + epsilon &&
    point.y >= Math.min(a.y, b.y) - epsilon &&
    point.y <= Math.max(a.y, b.y) + epsilon;
}

function segmentsIntersect(a, b, c, d) {
  const abC = cross(a, b, c);
  const abD = cross(a, b, d);
  const cdA = cross(c, d, a);
  const cdB = cross(c, d, b);
  if (((abC > 1e-8 && abD < -1e-8) || (abC < -1e-8 && abD > 1e-8)) &&
      ((cdA > 1e-8 && cdB < -1e-8) || (cdA < -1e-8 && cdB > 1e-8))) return true;
  return onSegment(a, b, c) || onSegment(a, b, d) ||
    onSegment(c, d, a) || onSegment(c, d, b);
}

function isSimpleContour(points) {
  if (!Array.isArray(points) || points.length < 3) return false;
  let twiceArea = 0;
  for (let i = 0; i < points.length; i += 1) {
    const current = points[i];
    const next = points[(i + 1) % points.length];
    if (!Number.isFinite(current.x) || !Number.isFinite(current.y) ||
        distance(current, next) < 1e-8) return false;
    twiceArea += current.x * next.y - next.x * current.y;
  }
  if (!Number.isFinite(twiceArea) || Math.abs(twiceArea) < 1e-6) return false;

  const count = points.length;
  for (let i = 0; i < count; i += 1) {
    const a = points[i];
    const b = points[(i + 1) % count];
    for (let j = i + 1; j < count; j += 1) {
      if (j === i || j === (i + 1) % count || (j + 1) % count === i) continue;
      const c = points[j];
      const d = points[(j + 1) % count];
      if (segmentsIntersect(a, b, c, d)) return false;
    }
  }
  return true;
}

function createContour(layout, projected, profile) {
  const rawCenterline = layout.chain.map((id) => projected.get(id));
  if (rawCenterline.some((point) => !point)) return null;
  if (layout.bottomCenter && Array.isArray(layout.bottom) && layout.bottom.length >= 2) {
    const first = projected.get(layout.bottom[0]);
    const second = projected.get(layout.bottom[1]);
    if (first && second) {
      rawCenterline[0] = {
        x: (first.x + second.x) / 2,
        y: (first.y + second.y) / 2,
      };
    }
  }
  let topAnchorPoint = null;
  if (layout.topCenter && Array.isArray(layout.top) && layout.top.length >= 2) {
    const first = projected.get(layout.top[0]);
    const second = projected.get(layout.top[1]);
    if (first && second) {
      topAnchorPoint = {
        x: (first.x + second.x) / 2,
        y: (first.y + second.y) / 2,
      };
      if (layout.topCenterBeforeEnd && rawCenterline.length >= 2) {
        rawCenterline.splice(rawCenterline.length - 1, 0, topAnchorPoint);
      } else {
        rawCenterline.push(topAnchorPoint);
      }
    }
  }
  const centerline = rawCenterline.filter((point, index) =>
    index === 0 || distance(rawCenterline[index - 1], point) > 1e-8,
  );
  if (centerline.length < 2) return null;

  let topAnchorT = 1;
  if (topAnchorPoint) {
    const anchorIndex = centerline.indexOf(topAnchorPoint);
    if (anchorIndex >= 0) {
      let totalLength = 0;
      let anchorLength = 0;
      for (let i = 1; i < centerline.length; i += 1) {
        const segmentLength = distance(centerline[i - 1], centerline[i]);
        totalLength += segmentLength;
        if (i <= anchorIndex) anchorLength += segmentLength;
      }
      if (totalLength > 0) topAnchorT = anchorLength / totalLength;
    }
  }

  const topSpan = pairWidth(projected, layout.top);
  const bottomSpan = pairWidth(
    projected,
    layout.bottom,
    topSpan ? topSpan * (layout.bottomFactor ?? 0.72) : null,
  );
  if (!Number.isFinite(topSpan) || !Number.isFinite(bottomSpan) ||
      topSpan <= 0 || bottomSpan <= 0) return null;

  const count = 20;
  const widthFactors = [1, 0.9, 0.8, 0.7, 0.6, 0.5, 0.4, 0.3, 0.2, 0.1];
  for (const widthFactor of widthFactors) {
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
      let normalX = -dy / length;
      let normalY = dx / length;

      const alignNormalToPair = (pair, influence) => {
        if (!Array.isArray(pair) || pair.length < 2 || influence <= 0) return;
        const first = projected.get(pair[0]);
        const second = projected.get(pair[1]);
        if (!first || !second) return;
        let anchorX = second.x - first.x;
        let anchorY = second.y - first.y;
        const anchorLength = Math.hypot(anchorX, anchorY);
        if (!Number.isFinite(anchorLength) || anchorLength < 1e-8) return;
        anchorX /= anchorLength;
        anchorY /= anchorLength;
        if (anchorX * normalX + anchorY * normalY < 0) {
          anchorX *= -1;
          anchorY *= -1;
        }
        const blendX = normalX * (1 - influence) + anchorX * influence;
        const blendY = normalY * (1 - influence) + anchorY * influence;
        const blendLength = Math.hypot(blendX, blendY);
        if (blendLength > 1e-8) {
          normalX = blendX / blendLength;
          normalY = blendY / blendLength;
        }
      };
      const anchorBlend = (distanceFromEnd) => {
        const range = 0.12;
        const ratio = Math.max(0, Math.min(1, 1 - distanceFromEnd / range));
        return ratio * ratio * (3 - 2 * ratio);
      };
      alignNormalToPair(layout.bottom, anchorBlend(t));
      alignNormalToPair(layout.top, anchorBlend(Math.abs(t - topAnchorT)));

      const shoulderT = 0.82;
      const taperT = Math.max(0, Math.min(1, (t - shoulderT) / (1 - shoulderT)));
      const halfWidthAtT = t <= shoulderT
        ? bottomSpan + (topSpan - bottomSpan) * (t / shoulderT)
        : topSpan + (topSpan * layout.topFactor - topSpan) * taperT;
      const baseHalfWidth = halfWidthAtT / 2;
      let radius = Math.max(1, baseHalfWidth * profileScale(profile, t) * widthFactor);
      if (layout.bottomCenter) {
        const blend = anchorBlend(t);
        radius = radius * (1 - blend) + (bottomSpan / 2) * blend;
      }
      if (layout.topCenter) {
        const blend = anchorBlend(Math.abs(t - topAnchorT));
        radius = radius * (1 - blend) + (topSpan / 2) * blend;
      }
      widths.push(radius);
      left.push({ x: center.x + normalX * radius, y: center.y + normalY * radius });
      right.push({ x: center.x - normalX * radius, y: center.y - normalY * radius });
    }

    const contour = [...left, ...right.reverse()];
    if (isSimpleContour(contour)) {
      return {
        id: layout.id,
        points: contour,
        centerline,
        widths,
        widthFactor,
      };
    }
  }

  // A folded centerline can reverse its local normal and produce a bow-tie
  // polygon. Reduce the cross-section before rejecting the contour entirely.
  // This preserves a narrower torso for recoverable bends while still keeping
  // invalid polygons away from Canvas.
  return null;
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
