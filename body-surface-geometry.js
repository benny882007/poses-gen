import { bodyShapeScale } from "./body-shape-profile.js";
import { projectJoint } from "./model-lib.js";

const PARAMETER_BY_KIND = Object.freeze({
  head: "head",
  torso: "chest",
  arm: "upperArm",
  leg: "thigh",
  tail: "tail",
  wing: "wing",
  fin: "fin",
  snout: "head",
});

function finitePoint(point) {
  return point && Number.isFinite(point.x) && Number.isFinite(point.y);
}

function taperedCapsule(from, to, startRadius, endRadius, steps = 8) {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const length = Math.hypot(dx, dy);
  if (!Number.isFinite(length) || length < 1e-8) return null;

  const nx = -dy / length;
  const ny = dx / length;
  const angle = Math.atan2(dy, dx);
  const points = [];

  for (let i = 0; i <= steps; i += 1) {
    const theta = angle + Math.PI / 2 - (Math.PI * i / steps);
    points.push({
      x: to.x + Math.cos(theta) * endRadius,
      y: to.y + Math.sin(theta) * endRadius,
    });
  }
  for (let i = 0; i <= steps; i += 1) {
    const theta = angle - Math.PI / 2 - (Math.PI * i / steps);
    points.push({
      x: from.x + Math.cos(theta) * startRadius,
      y: from.y + Math.sin(theta) * startRadius,
    });
  }
  return points;
}

function radiusFor(joint, profile, height, pointScale) {
  const parameter = PARAMETER_BY_KIND[joint.kind] ?? "chest";
  const scale = bodyShapeScale(profile, parameter);
  const base = Number.isFinite(joint.thick) && joint.thick > 0 ? joint.thick : 0.015;
  return Math.max(1, base * height * scale * pointScale);
}

export function createBodySurfaceGeometry(species, pose, profile, width, height) {
  if (!species || !Array.isArray(species.joints) || !pose ||
      !Number.isFinite(width) || width <= 0 ||
      !Number.isFinite(height) || height <= 0) {
    return { segments: [], joints: [] };
  }

  const jointsById = new Map(species.joints.map((joint) => [joint.id, joint]));
  const projected = new Map();
  for (const joint of species.joints) {
    if (!finitePoint(pose[joint.id])) continue;
    projected.set(joint.id, projectJoint(pose[joint.id], width, height));
  }

  const segments = [];
  for (const joint of species.joints) {
    if (!joint.parent) continue;
    const parentJoint = jointsById.get(joint.parent);
    const from = projected.get(joint.parent);
    const to = projected.get(joint.id);
    if (!parentJoint || !from || !to) continue;

    const startRadius = radiusFor(parentJoint, profile, height, from.scale);
    const endRadius = radiusFor(joint, profile, height, to.scale);
    const points = taperedCapsule(from, to, startRadius, endRadius);
    if (!points) continue;
    segments.push({
      id: joint.id,
      parentId: joint.parent,
      kind: joint.kind,
      points,
      startRadius,
      endRadius,
    });
  }

  const joints = [];
  for (const joint of species.joints) {
    const point = projected.get(joint.id);
    if (!point) continue;
    const radius = radiusFor(joint, profile, height, point.scale);
    joints.push({
      id: joint.id,
      kind: joint.kind,
      center: { x: point.x, y: point.y },
      radius: joint.kind === "head" ? radius * 2.4 : radius,
    });
  }

  return { segments, joints };
}
