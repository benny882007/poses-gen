/* ========== MODEL-LIB — математика, инверсная кинематика, рендеринг ========== */
import { KIND_COLOR, speciesById } from "./model-data.js";

/**
 * Restore a saved pose without discarding valid coordinates when a newer
 * species definition adds joints. Missing or malformed joints use the
 * reference preset; a wholly invalid/empty pose is rejected.
 */
export function normalizeStoredRotation(data) {
  const source = data && typeof data === "object" && !Array.isArray(data) ? data : {};
  const wrapDegrees = (value) => {
    const angle = Number.isFinite(value) ? value % 360 : 0;
    return angle > 180 ? angle - 360 : angle < -180 ? angle + 360 : angle;
  };
  return {
    rotX: wrapDegrees(source.rotX),
    rotY: wrapDegrees(source.rotY),
    // Older saves stored the single Z-axis angle as "rotation".
    rotZ: wrapDegrees(Number.isFinite(source.rotZ) ? source.rotZ : source.rotation),
  };
}

export function normalizeStoredPose(species, candidate) {
  if (!candidate || typeof candidate !== "object" || Array.isArray(candidate)) return null;
  const fallback = species.presets[0]?.pose ?? {};
  const normalized = {};
  let validPoints = 0;

  for (const joint of species.joints) {
    const point = candidate[joint.id];
    if (
      point && typeof point === "object" &&
      Number.isFinite(point.x) && Number.isFinite(point.y) &&
      (point.z === undefined || Number.isFinite(point.z))
    ) {
      normalized[joint.id] = { x: point.x, y: point.y, z: point.z ?? 0 };
      validPoints += 1;
    } else {
      const base = fallback[joint.id];
      if (!base) return null;
      normalized[joint.id] = { x: base.x, y: base.y, z: base.z ?? 0 };
    }
  }

  // Keep valid unknown joints too: an older app version must not erase
  // coordinates written by a newer version when it saves the project again.
  const knownIds = new Set(species.joints.map((joint) => joint.id));
  for (const [id, point] of Object.entries(candidate)) {
    // These names have special meaning on ordinary objects and are not valid
    // joint identifiers. Do not let untrusted stored keys alter the prototype.
    if (
      id === "__proto__" || id === "constructor" || id === "prototype" ||
      knownIds.has(id) || !point || typeof point !== "object" ||
      !Number.isFinite(point.x) || !Number.isFinite(point.y) ||
      (point.z !== undefined && !Number.isFinite(point.z))
    ) continue;
    normalized[id] = { x: point.x, y: point.y, z: point.z ?? 0 };
  }

  return validPoints > 0 ? normalized : null;
}


const RAD = Math.PI / 180;

function wrap(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

function clamp(n, a, b) {
  return Math.min(b, Math.max(a, n));
}

export function boneLength(species, poseMap, id) {
  const joint = species.joints.find((j) => j.id === id);
  if (!joint || !joint.parent) return 0;
  const a = poseMap[joint.parent];
  const b = poseMap[id];
  if (!a || !b) return 0.08;
  return Math.hypot(b.x - a.x, b.y - a.y, (b.z ?? 0) - (a.z ?? 0)) || 0.08;
}

export function restLengths(species, poseMap) {
  const lens = {};
  for (const j of species.joints) lens[j.id] = boneLength(species, poseMap, j.id);
  return lens;
}

function descendantIds(species, id) {
  const out = [];
  const walk = (parent) => {
    for (const j of species.joints) {
      if (j.parent === parent) {
        out.push(j.id);
        walk(j.id);
      }
    }
  };
  walk(id);
  return out;
}

/** Move one joint. Children follow. Bone length stays. Optional angle limits. */
/**
 * Compute signed neutral angles for a pose that becomes a new editing baseline.
 * Used after committing a 3D-rotated view before interactive dragging.
 */
export function poseRestAngles(species, poseMap) {
  const byId = new Map(species.joints.map((joint) => [joint.id, joint]));
  const angles = {};
  for (const joint of species.joints) {
    const pivot = byId.get(joint.parent);
    if (!pivot?.parent) continue;
    const grandparentPoint = poseMap[pivot.parent];
    const pivotPoint = poseMap[pivot.id];
    const childPoint = poseMap[joint.id];
    if (!grandparentPoint || !pivotPoint || !childPoint) continue;
    const incoming = Math.atan2(
      pivotPoint.y - grandparentPoint.y,
      pivotPoint.x - grandparentPoint.x,
    );
    const outgoing = Math.atan2(
      childPoint.y - pivotPoint.y,
      childPoint.x - pivotPoint.x,
    );
    angles[joint.id] = wrap(outgoing - incoming) *
      (joint.bendSign === -1 ? -1 : 1) / RAD;
  }
  return angles;
}

export function dragJoint(species, poseMap, lengths, id, tx, ty, limits, restAngles = null) {
  const next = clonePose(poseMap);
  const joint = species.joints.find((j) => j.id === id);
  if (!joint || !next[id]) return next;
  const old = { ...next[id] };
  if (!joint.parent || !next[joint.parent]) {
    next[id] = { ...next[id], x: clamp(tx, 0.02, 0.98), y: clamp(ty, 0.02, 0.98) };
  } else {
    const p = next[joint.parent];
    const parentDef = species.joints.find((j) => j.id === joint.parent);
    let ang = Math.atan2(ty - p.y, tx - p.x);
    const length3D = lengths[id] || 0.08;
    const depthDelta = (next[id].z ?? 0) - (p.z ?? 0);
    // Keep the supplied 3D bone length while choosing a direction in XY.
    // If it matches the measured current segment, use its actual XY projection:
    // the 3D hypot may round away a shallow projection at extreme depth.
    const measuredLength3D = Math.hypot(
      next[id].x - p.x,
      next[id].y - p.y,
      depthDelta,
    );
    const absDepth = Math.abs(depthDelta);
    const len = length3D === measuredLength3D
      ? Math.hypot(next[id].x - p.x, next[id].y - p.y)
      : Math.sqrt(Math.max(0, length3D - absDepth)) *
        Math.sqrt(Math.max(0, length3D + absDepth));
    if (limits && parentDef && parentDef.parent && next[parentDef.parent]) {
      const g = next[parentDef.parent];
      const pang = Math.atan2(p.y - g.y, p.x - g.x);
      const delta = wrap(ang - pang);
      // Flexion limits belong to this outgoing joint/edge. A pivot may have
      // several children (for example neck, left shoulder and right shoulder),
      // each with a different range and bend direction.
      const bendSign = joint.bendSign === -1 ? -1 : 1;
      const restAngle = (restAngles?.[id] ?? joint.restAngle ?? 0) * RAD;
      const relativeDelta = wrap(delta * bendSign - restAngle);
      const minAngle = -(joint.hyperext ?? 0) * RAD;
      const maxAngle = (joint.flex ?? 180) * RAD;
      const limitedDelta = clamp(relativeDelta, minAngle, maxAngle);
      ang = pang + (restAngle + limitedDelta) * bendSign;
    }
    next[id] = {
      ...next[id],
      x: clamp(p.x + Math.cos(ang) * len, 0.02, 0.98),
      y: clamp(p.y + Math.sin(ang) * len, 0.02, 0.98),
    };
  }
  const kids = descendantIds(species, id).filter((kid) => next[kid]);
  const movedIds = [id, ...kids];
  let dx = next[id].x - old.x;
  let dy = next[id].y - old.y;

  // Start from the original group position, then apply one shared translation.
  next[id] = { ...next[id], x: old.x, y: old.y };

  // Clamping each joint separately would shorten bones at canvas boundaries.
  const minDx = Math.max(...movedIds.map((jointId) => 0.02 - next[jointId].x));
  const maxDx = Math.min(...movedIds.map((jointId) => 0.98 - next[jointId].x));
  const minDy = Math.max(...movedIds.map((jointId) => 0.02 - next[jointId].y));
  const maxDy = Math.min(...movedIds.map((jointId) => 0.98 - next[jointId].y));
  if (minDx <= maxDx) dx = clamp(dx, minDx, maxDx);
  if (minDy <= maxDy) dy = clamp(dy, minDy, maxDy);

  for (const jointId of movedIds) {
    next[jointId] = {
      ...next[jointId],
      x: next[jointId].x + dx,
      y: next[jointId].y + dy,
    };
  }
  return next;
}



/**
 * Compute neutral hinge angles without substituting arbitrary zero angles for
 * undefined XY directions. The legacy poseRestAngles() remains unchanged.
 */
export function tryPoseRestAngles(species, poseMap, options = {}) {
  const epsilon = options?.epsilon ?? 1e-8;
  const angles = {};
  const warnings = [];
  const error = (code, message) => ({ angles, warnings, error: { code, message } });
  if (!Number.isFinite(epsilon) || epsilon <= 0) {
    return error("invalid-epsilon", "epsilon must be a positive finite number");
  }
  if (!species || !Array.isArray(species.joints) ||
      !poseMap || typeof poseMap !== "object" || Array.isArray(poseMap)) {
    return error("invalid-input", "species and pose must be valid objects");
  }

  const byId = new Map(species.joints.map((joint) => [joint.id, joint]));
  for (const joint of species.joints) {
    const pivot = byId.get(joint.parent);
    if (!pivot?.parent) continue;
    const grandparentPoint = poseMap[pivot.parent];
    const pivotPoint = poseMap[pivot.id];
    const childPoint = poseMap[joint.id];
    if (!grandparentPoint || !pivotPoint || !childPoint ||
        ![grandparentPoint.x, grandparentPoint.y, pivotPoint.x, pivotPoint.y,
          childPoint.x, childPoint.y].every(Number.isFinite)) {
      warnings.push({
        code: "missing-reference-point",
        jointId: joint.id,
        message: "neutral angle skipped because a reference point is missing or invalid",
      });
      continue;
    }
    const incomingX = pivotPoint.x - grandparentPoint.x;
    const incomingY = pivotPoint.y - grandparentPoint.y;
    const outgoingX = childPoint.x - pivotPoint.x;
    const outgoingY = childPoint.y - pivotPoint.y;
    if (Math.hypot(incomingX, incomingY) <= epsilon) {
      warnings.push({
        code: "undefined-incoming-direction",
        jointId: joint.id,
        message: "neutral angle skipped because incoming XY direction is undefined",
      });
      continue;
    }
    if (Math.hypot(outgoingX, outgoingY) <= epsilon) {
      warnings.push({
        code: "undefined-outgoing-direction",
        jointId: joint.id,
        message: "neutral angle skipped because outgoing XY direction is undefined",
      });
      continue;
    }
    const incoming = Math.atan2(incomingY, incomingX);
    const outgoing = Math.atan2(outgoingY, outgoingX);
    angles[joint.id] = wrap(outgoing - incoming) *
      (joint.bendSign === -1 ? -1 : 1) / RAD;
  }
  return { angles, warnings, error: null };
}

/**
 * Strict, non-mutating drag operation for the transactional editor path.
 *
 * Unlike dragJoint(), this function never invents a fallback bone length or
 * angle. It returns a structured result and leaves the input pose untouched.
 */
export function tryDragJoint(
  species,
  poseMap,
  id,
  tx,
  ty,
  limits,
  restAngles = null,
  options = {},
) {
  const epsilon = options?.epsilon ?? 1e-8;
  const rejected = (code, message, warnings = []) => ({
    status: "rejected",
    pose: poseMap,
    warnings,
    error: { code, message },
  });
  const unchanged = (warnings = []) => ({
    status: "unchanged",
    pose: poseMap,
    warnings,
    error: null,
  });

  if (!Number.isFinite(epsilon) || epsilon <= 0) {
    return rejected("invalid-epsilon", "epsilon must be a positive finite number");
  }
  if (!species || !Array.isArray(species.joints) ||
      !poseMap || typeof poseMap !== "object" || Array.isArray(poseMap)) {
    return rejected("invalid-input", "species and pose must be valid objects");
  }
  if (typeof id !== "string" || !Number.isFinite(tx) || !Number.isFinite(ty)) {
    return rejected("invalid-target", "joint ID and target coordinates must be valid");
  }

  const byId = new Map(species.joints.map((joint) => [joint.id, joint]));
  const joint = byId.get(id);
  if (!joint || !poseMap[id]) return rejected("missing-joint", "joint is not present in the pose");

  const childrenByParent = new Map();
  for (const definition of species.joints) {
    if (!definition.parent) continue;
    if (!childrenByParent.has(definition.parent)) childrenByParent.set(definition.parent, []);
    childrenByParent.get(definition.parent).push(definition.id);
  }
  const movedIds = [];
  const visited = new Set([id]);
  const pending = [...(childrenByParent.get(id) ?? [])];
  while (pending.length) {
    const childId = pending.pop();
    if (visited.has(childId)) {
      return rejected("invalid-topology", "joint descendants contain a cycle");
    }
    visited.add(childId);
    movedIds.push(childId);
    pending.push(...(childrenByParent.get(childId) ?? []));
  }
  movedIds.unshift(id);
  for (const jointId of movedIds) {
    const point = poseMap[jointId];
    if (!point) {
      return rejected("missing-descendant-point", `joint "${jointId}" is missing from the pose`);
    }
    if (!Number.isFinite(point.x) || !Number.isFinite(point.y) ||
        (point.z !== undefined && !Number.isFinite(point.z))) {
      return rejected("invalid-pose-point", `joint "${jointId}" has invalid coordinates`);
    }
  }

  const entries = [];
  for (const [jointId, point] of Object.entries(poseMap)) {
    if (!point || typeof point !== "object" || Array.isArray(point)) {
      return rejected("invalid-pose-point", `joint "${jointId}" has invalid coordinates`);
    }
    entries.push([jointId, { ...point, z: point.z ?? 0 }]);
  }
  const next = Object.fromEntries(entries);

  const old = { ...next[id] };
  const parent = joint.parent ? next[joint.parent] : null;
  if (joint.parent && !parent) {
    return rejected("missing-parent", "joint parent is missing from the pose");
  }
  if (parent && (![parent.x, parent.y, parent.z ?? 0].every(Number.isFinite))) {
    return rejected("invalid-parent-point", "joint parent has invalid coordinates");
  }

  let proposedX;
  let proposedY;
  const warnings = [];
  if (!parent) {
    proposedX = clamp(tx, 0.02, 0.98);
    proposedY = clamp(ty, 0.02, 0.98);
  } else {
    const dx = old.x - parent.x;
    const dy = old.y - parent.y;
    const dz = old.z - (parent.z ?? 0);
    const length3D = Math.hypot(dx, dy, dz);
    if (!Number.isFinite(length3D) || length3D <= epsilon) {
      return rejected("zero-bone-length", "cannot drag a zero-length segment");
    }

    const depthDelta = dz;
    if (Math.abs(depthDelta) > length3D + epsilon) {
      return rejected("inconsistent-depth", "segment depth exceeds its 3D length");
    }
    // Measure the current XY projection directly: subtracting nearly equal squares
    // loses shallow segments when the depth offset is very large.
    const planarLength = Math.hypot(dx, dy);
    const targetX = tx - parent.x;
    const targetY = ty - parent.y;
    const targetLength = Math.hypot(targetX, targetY);
    if (!Number.isFinite(targetLength) || targetLength <= epsilon) {
      return rejected("zero-target-direction", "target must have a defined XY direction");
    }
    if (planarLength <= epsilon) {
      warnings.push({
        code: "zero-planar-length",
        jointId: id,
        message: "segment has no movable XY length at its current depth",
      });
      return unchanged(warnings);
    }

    let angle = Math.atan2(targetY, targetX);
    const pivot = byId.get(joint.parent);
    if (limits && pivot?.parent) {
      const grandparent = next[pivot.parent];
      if (!grandparent || ![grandparent.x, grandparent.y].every(Number.isFinite)) {
        warnings.push({
          code: "missing-incoming-reference",
          jointId: id,
          message: "angular limit skipped because the incoming reference point is missing or invalid",
        });
      } else {
        const incomingX = parent.x - grandparent.x;
        const incomingY = parent.y - grandparent.y;
        const incomingLength = Math.hypot(incomingX, incomingY);
        if (incomingLength <= epsilon) {
          warnings.push({
            code: "undefined-incoming-direction",
            jointId: id,
            message: "angular limit skipped because incoming XY direction is undefined",
          });
        } else {
          const incomingAngle = Math.atan2(incomingY, incomingX);
          let neutralAngle;
          if (restAngles !== null) {
            if (!Number.isFinite(restAngles?.[id])) {
              warnings.push({
                code: "undefined-neutral-angle",
                jointId: id,
                message: "angular limit skipped because the reference angle is undefined",
              });
            } else {
              neutralAngle = restAngles[id] * RAD;
            }
          } else {
            neutralAngle = (joint.restAngle ?? 0) * RAD;
          }

          if (neutralAngle !== undefined) {
            const flex = joint.flex ?? 180;
            const hyperext = joint.hyperext ?? 0;
            if (!Number.isFinite(neutralAngle) || Math.abs(neutralAngle) > Math.PI ||
                !Number.isFinite(flex) || !Number.isFinite(hyperext) ||
                flex < 0 || hyperext < 0) {
              return rejected("invalid-constraint", "hinge angle and limits must be finite and non-negative", warnings);
            }
            const bendSign = joint.bendSign === -1 ? -1 : 1;
            const delta = wrap(angle - incomingAngle);
            const relativeDelta = wrap(delta * bendSign - neutralAngle);
            const minAngle = -hyperext * RAD;
            const maxAngle = flex * RAD;
            const limitedDelta = clamp(relativeDelta, minAngle, maxAngle);
            angle = incomingAngle + (neutralAngle + limitedDelta) * bendSign;
          }
        }
      }
    }

    proposedX = parent.x + Math.cos(angle) * planarLength;
    proposedY = parent.y + Math.sin(angle) * planarLength;
  }

  const translateJointX = proposedX - old.x;
  const translateJointY = proposedY - old.y;
  for (const jointId of movedIds) {
    next[jointId] = {
      ...next[jointId],
      x: next[jointId].x + translateJointX,
      y: next[jointId].y + translateJointY,
    };
  }
  const minDx = Math.max(...movedIds.map((jointId) => 0.02 - next[jointId].x));
  const maxDx = Math.min(...movedIds.map((jointId) => 0.98 - next[jointId].x));
  const minDy = Math.max(...movedIds.map((jointId) => 0.02 - next[jointId].y));
  const maxDy = Math.min(...movedIds.map((jointId) => 0.98 - next[jointId].y));
  if (minDx > maxDx || minDy > maxDy) {
    return rejected("subtree-out-of-bounds", "joint subtree cannot fit inside the editing bounds", warnings);
  }

  const translateX = clamp(0, minDx, maxDx);
  const translateY = clamp(0, minDy, maxDy);
  for (const jointId of movedIds) {
    next[jointId] = {
      ...next[jointId],
      x: next[jointId].x + translateX,
      y: next[jointId].y + translateY,
    };
  }

  const changed = movedIds.some((jointId) =>
    !Object.is(next[jointId].x, poseMap[jointId].x) ||
    !Object.is(next[jointId].y, poseMap[jointId].y) ||
    !Object.is(next[jointId].z, poseMap[jointId].z ?? 0)
  );
  if (!changed) return unchanged(warnings);

  return { status: "applied", pose: next, warnings, error: null };
}

function clonePose(poseMap) {
  const next = {};
  for (const [k, v] of Object.entries(poseMap)) next[k] = { x: v.x, y: v.y, z: v.z ?? 0 };
  return next;
}

export function flipPose(species, poseMap) {
  const next = clonePose(poseMap);
  for (const id of Object.keys(next)) next[id] = { ...next[id], x: 1 - next[id].x };
  const seen = new Set();
  for (const j of species.joints) {
    if (seen.has(j.id) || !j.id.startsWith("r")) continue;
    const other = "l" + j.id.slice(1);
    if (!next[other]) continue;
    seen.add(j.id);
    seen.add(other);
    const tmp = next[j.id];
    next[j.id] = next[other];
    next[other] = tmp;
  }
  const pairs = [
    ["frHip", "flHip"],
    ["frKnee", "flKnee"],
    ["frHoof", "flHoof"],
    ["rrHip", "rlHip"],
    ["rrKnee", "rlKnee"],
    ["rrHock", "rlHock"],
    ["rrHoof", "rlHoof"],
    ["finL", "finR"],
  ];
  for (const [a, b] of pairs) {
    if (!next[a] || !next[b]) continue;
    const tmp = next[a];
    next[a] = next[b];
    next[b] = tmp;
  }
  return next;
}

/** Full 3D rotation around X, Y, Z axes (in degrees).
 *  Order: X -> Y -> Z (intrinsic). Center is canvas center (0.5, 0.5, 0).
 *  - Rot X: affects Y and Z (pitch / кивок)
 *  - Rot Y: affects X and Z (yaw / поворот влево-вправо)
 *  - Rot Z: affects X and Y (roll / кручение вокруг оси Z)
 */
export function rotatePose3D(poseMap, rotX, rotY, rotZ) {
  const cx = 0.5;
  const cy = 0.5;
  const cz = 0;

  const rx = (rotX * Math.PI) / 180;
  const ry = (rotY * Math.PI) / 180;
  const rz = (rotZ * Math.PI) / 180;

  const cosX = Math.cos(rx);
  const sinX = Math.sin(rx);
  const cosY = Math.cos(ry);
  const sinY = Math.sin(ry);
  const cosZ = Math.cos(rz);
  const sinZ = Math.sin(rz);

  const next = {};
  for (const [id, p] of Object.entries(poseMap)) {
    if (!p) continue;
    let x = (p.x ?? 0.5) - cx;
    let y = (p.y ?? 0.5) - cy;
    let z = (p.z ?? 0) - cz;

    // --- Rotate around X axis (affects Y, Z) ---
    const y1 = y * cosX - z * sinX;
    const z1 = y * sinX + z * cosX;
    y = y1;
    z = z1;

    // --- Rotate around Y axis (affects X, Z) ---
    const x2 = x * cosY + z * sinY;
    const z2 = -x * sinY + z * cosY;
    x = x2;
    z = z2;

    // --- Rotate around Z axis (affects X, Y) ---
    const x3 = x * cosZ - y * sinZ;
    const y3 = x * sinZ + y * cosZ;
    x = x3;
    y = y3;

    next[id] = {
      x: cx + x,
      y: cy + y,
      z: cz + z,
    };
  }
  return next;
}

/** Keep old single-axis Z rotation for backward compatibility. */
export function rotatePose(poseMap, angleDegrees) {
  return rotatePose3D(poseMap, 0, 0, angleDegrees);
}

/** Project a 3D joint to 2D screen space. Z affects depth (size / scale). */
export function projectJoint(p, w, h) {
  const z = p.z ?? 0;
  // Orthographic-ish: depth scales the joint slightly so closer joints look bigger.
  const scale = 1 + z * 0.6;
  return {
    x: (p.x ?? 0.5) * w * scale,
    y: (p.y ?? 0.5) * h * scale,
    scale,
  };
}

export function renderPose(ctx, species, poseMap, w, h, opts) {
  ctx.fillStyle = "#000";
  ctx.fillRect(0, 0, w, h);
  const P = (id) => projectJoint(poseMap[id], w, h);
  const X = (id) => (poseMap[id] && poseMap[id].x !== undefined ? poseMap[id].x : 0.5) * w;
  const Y = (id) => (poseMap[id] && poseMap[id].y !== undefined ? poseMap[id].y : 0.5) * h;

  if (opts.mannequin) {
    for (const poly of species.membranes) {
      ctx.beginPath();
      poly.forEach((id, i) => {
        const pp = P(id);
        i === 0 ? ctx.moveTo(pp.x, pp.y) : ctx.lineTo(pp.x, pp.y);
      });
      ctx.closePath();
      ctx.fillStyle = "rgba(150, 130, 200, 0.35)";
      ctx.fill();
      ctx.strokeStyle = "rgba(210, 200, 240, 0.7)";
      ctx.lineWidth = Math.max(1, w * 0.003);
      ctx.stroke();
    }
    const torso = species.joints.filter((j) => j.kind === "torso");
    if (torso.length >= 2) {
      ctx.beginPath();
      torso.forEach((j, i) => {
        const pp = P(j.id);
        i === 0 ? ctx.moveTo(pp.x, pp.y) : ctx.lineTo(pp.x, pp.y);
      });
      ctx.strokeStyle = "rgba(0,0,0,0.01)";
      ctx.stroke();
    }
    for (const joint of species.joints) {
      if (!joint.parent || !poseMap[joint.id] || !poseMap[joint.parent]) continue;
      const thick = joint.thick * h;
      const p0 = P(joint.parent);
      const p1 = P(joint.id);
      const [c0, c1] = KIND_COLOR[joint.kind];
      const grad = ctx.createLinearGradient(p0.x, p0.y, p1.x, p1.y);
      grad.addColorStop(0, c0);
      grad.addColorStop(1, c1);
      ctx.strokeStyle = grad;
      ctx.lineWidth = Math.max(thick * 2 * ((p0.scale + p1.scale) / 2), 1);
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(p0.x, p0.y);
      ctx.lineTo(p1.x, p1.y);
      ctx.stroke();
      ctx.strokeStyle = "rgba(255,255,255,0.18)";
      ctx.lineWidth = Math.max(1, thick * 0.35);
      ctx.beginPath();
      ctx.moveTo(p0.x, p0.y);
      ctx.lineTo(p1.x, p1.y);
      ctx.stroke();
    }
    for (const joint of species.joints) {
      if (!poseMap[joint.id]) continue;
      const p = P(joint.id);
      const r = Math.max(3, joint.thick * h * p.scale * (joint.kind === "head" ? 2.4 : 0.95));
      const g = ctx.createRadialGradient(p.x - r * 0.3, p.y - r * 0.3, r * 0.2, p.x, p.y, r);
      g.addColorStop(0, "#fff4ec");
      g.addColorStop(1, KIND_COLOR[joint.kind][1]);
      ctx.beginPath();
      ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
      ctx.fillStyle = opts.active === joint.id ? "#ffffff" : g;
      ctx.fill();
    }
  } else {
    for (const joint of species.joints) {
      if (!joint.parent || !poseMap[joint.id] || !poseMap[joint.parent]) continue;
      const p0 = P(joint.parent);
      const p1 = P(joint.id);
      ctx.beginPath();
      ctx.moveTo(p0.x, p0.y);
      ctx.lineTo(p1.x, p1.y);
      ctx.strokeStyle = KIND_COLOR[joint.kind][1];
      ctx.lineWidth = Math.max(3, w * 0.008 * ((p0.scale + p1.scale) / 2));
      ctx.lineCap = "round";
      ctx.stroke();
    }
    for (const joint of species.joints) {
      if (!poseMap[joint.id]) continue;
      const p = P(joint.id);
      const r = Math.max(4, w * 0.008 * p.scale);
      ctx.beginPath();
      ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
      ctx.fillStyle = opts.active === joint.id ? "#fff" : "#ff4d6d";
      ctx.fill();
    }
  }

  if (opts.labels) {
    ctx.fillStyle = "#fff";
    ctx.font = `${Math.max(11, Math.round(w / 70))}px sans-serif`;
    for (const joint of species.joints) {
      if (!poseMap[joint.id]) continue;
      const p = P(joint.id);
      ctx.fillText(joint.label, p.x + 6, p.y - 6);
    }
  }
}

export function poseJson(species, poseMap, w, h) {
  const knownIds = new Set(species.joints.map((joint) => joint.id));
  const extraJoints = {};
  for (const [id, point] of Object.entries(poseMap)) {
    if (
      knownIds.has(id) || !point ||
      !Number.isFinite(point.x) || !Number.isFinite(point.y) ||
      (point.z !== undefined && !Number.isFinite(point.z))
    ) continue;
    extraJoints[id] = {
      x: point.x * w,
      y: point.y * h,
      z: point.z ?? 0,
    };
  }

  return {
    species: species.id,
    width: w,
    height: h,
    joints: species.joints.map((j) => ({
      id: j.id,
      label: j.label,
      parent: j.parent,
      kind: j.kind,
      x: (poseMap[j.id] && poseMap[j.id].x !== undefined ? poseMap[j.id].x : 0) * w,
      y: (poseMap[j.id] && poseMap[j.id].y !== undefined ? poseMap[j.id].y : 0) * h,
      z: (poseMap[j.id] && poseMap[j.id].z !== undefined ? poseMap[j.id].z : 0),
    })),
    ...(Object.keys(extraJoints).length ? { extraJoints } : {}),
  };
}

export function nearest(speciesId, pose, x, y, w, h) {
  const species = speciesById(speciesId);
  let best = null;
  let bestD = 26 * 26;
  for (const joint of species.joints) {
    const p = pose[joint.id];
    if (!p) continue;
    const projected = projectJoint(p, w, h);
    const dx = projected.x - x;
    const dy = projected.y - y;
    const d = dx * dx + dy * dy;
    if (d < bestD) {
      bestD = d;
      best = joint.id;
    }
  }
  return best;
}
