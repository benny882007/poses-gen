import { validateAnatomyDefinition } from "./anatomy-model.js";

const DEFAULT_EPSILON = 1e-8;
const DEFAULT_BOUNDS = Object.freeze({ minX: 0.02, maxX: 0.98, minY: 0.02, maxY: 0.98 });
const RAD = Math.PI / 180;

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function wrapRadians(value) {
  while (value > Math.PI) value -= Math.PI * 2;
  while (value < -Math.PI) value += Math.PI * 2;
  return value;
}

function safeObject(entries) {
  const result = {};
  for (const [key, value] of entries) {
    Object.defineProperty(result, key, {
      value, enumerable: true, configurable: true, writable: true,
    });
  }
  return result;
}

function pointError(points, anatomy, label) {
  if (!isRecord(points)) return label + " jointPositions must be an object";
  for (const joint of anatomy.joints) {
    const point = points[joint.id];
    if (!isRecord(point) || !Number.isFinite(point.x) || !Number.isFinite(point.y) ||
        (point.z !== undefined && !Number.isFinite(point.z))) {
      return label + ' pose is missing a valid point for joint "' + joint.id + '"';
    }
  }
  for (const [id, point] of Object.entries(points)) {
    if (!isRecord(point) || !Number.isFinite(point.x) || !Number.isFinite(point.y) ||
        (point.z !== undefined && !Number.isFinite(point.z))) {
      return label + ' pose contains an invalid point "' + id + '"';
    }
  }
  return null;
}

function buildTopology(anatomy) {
  const incoming = new Map();
  const outgoing = new Map();
  for (const segment of anatomy.segments) {
    incoming.set(segment.toJointId, segment);
    if (!outgoing.has(segment.fromJointId)) outgoing.set(segment.fromJointId, []);
    outgoing.get(segment.fromJointId).push(segment);
  }
  return { incoming, outgoing };
}

function collectSubtree(rootId, outgoing) {
  const ids = [];
  const seen = new Set([rootId]);
  const pending = [rootId];
  while (pending.length) {
    const id = pending.pop();
    ids.push(id);
    for (const segment of outgoing.get(id) ?? []) {
      if (seen.has(segment.toJointId)) return null;
      seen.add(segment.toJointId);
      pending.push(segment.toJointId);
    }
  }
  return ids;
}

/**
 * Move one joint and its complete descendant subtree using an AnatomyDefinition.
 *
 * The current and reference poses are PoseDefinition objects. Hinge angles are
 * measured in the current pose XY frame and relative to the designated reference
 * pose. The operation preserves the dragged segment's 3D length and translates
 * the complete moved subtree by one shared XY offset. For a non-root drag,
 * boundary clipping that would alter this offset is rejected atomically with
 * subtree-out-of-bounds; root translation may be clamped when the whole tree fits.
 *
 * @returns {{status:"applied"|"unchanged"|"rejected", pose:object, warnings:Array, error:null|object}}
 */
export function tryDragAnatomyJoint(
  anatomy,
  referencePose,
  currentPose,
  jointId,
  targetX,
  targetY,
  options = {},
) {
  const rejected = (code, message, details = undefined, warnings = []) => ({
    status: "rejected",
    pose: currentPose,
    warnings,
    error: { code, message, ...(details === undefined ? {} : { details }) },
  });
  const unchanged = (warnings = []) => ({
    status: "unchanged",
    pose: currentPose,
    warnings,
    error: null,
  });

  const epsilon = options?.epsilon ?? DEFAULT_EPSILON;
  if (!Number.isFinite(epsilon) || epsilon <= 0) {
    return rejected("invalid-epsilon", "epsilon must be a positive finite number");
  }
  if (!Number.isFinite(targetX) || !Number.isFinite(targetY) ||
      typeof jointId !== "string" || !jointId) {
    return rejected("invalid-target", "joint ID and target coordinates must be valid");
  }

  const validation = validateAnatomyDefinition(anatomy);
  if (!validation.valid) {
    return rejected("invalid-anatomy", "AnatomyDefinition failed structural validation", validation.errors);
  }
  if (!isRecord(referencePose) || typeof referencePose.id !== "string" ||
      !referencePose.id || referencePose.anatomyId !== anatomy.id) {
    return rejected("invalid-reference-pose", "reference pose must have an ID and belong to this anatomy");
  }
  if (!isRecord(currentPose) || typeof currentPose.id !== "string" ||
      !currentPose.id || currentPose.anatomyId !== anatomy.id) {
    return rejected("invalid-current-pose", "current pose must have an ID and belong to this anatomy");
  }

  const referencePoints = referencePose.jointPositions;
  const currentPoints = currentPose.jointPositions;
  const referenceError = pointError(referencePoints, anatomy, "reference");
  if (referenceError) return rejected("invalid-reference-pose", referenceError);
  const currentError = pointError(currentPoints, anatomy, "current");
  if (currentError) return rejected("invalid-current-pose", currentError);

  const jointIds = new Set(anatomy.joints.map((joint) => joint.id));
  if (!jointIds.has(jointId)) return rejected("missing-joint", "joint ID is not part of this anatomy");

  const bounds = options?.bounds ?? DEFAULT_BOUNDS;
  if (!isRecord(bounds) ||
      ![bounds.minX, bounds.maxX, bounds.minY, bounds.maxY].every(Number.isFinite) ||
      bounds.minX >= bounds.maxX || bounds.minY >= bounds.maxY) {
    return rejected("invalid-bounds", "bounds must contain finite increasing min/max X and Y values");
  }

  const { incoming, outgoing } = buildTopology(anatomy);
  const movedIds = collectSubtree(jointId, outgoing);
  if (!movedIds) return rejected("invalid-topology", "descendant topology contains a cycle");

  const points = safeObject(Object.entries(currentPoints).map(([id, point]) => [
    id, { ...point, z: point.z ?? 0 },
  ]));
  const original = points[jointId];
  const incomingSegment = incoming.get(jointId);
  let proposedX = targetX;
  let proposedY = targetY;
  const warnings = [];

  if (incomingSegment) {
    const pivotId = incomingSegment.fromJointId;
    const pivot = points[pivotId];
    const depthDelta = original.z - pivot.z;
    const length3D = Math.hypot(
      original.x - pivot.x,
      original.y - pivot.y,
      depthDelta,
    );
    if (!Number.isFinite(length3D) || length3D <= epsilon) {
      return rejected("zero-segment-length", "cannot drag a segment with zero 3D length");
    }
    if (Math.abs(depthDelta) > length3D + epsilon) {
      return rejected("inconsistent-depth", "segment depth exceeds its 3D length");
    }
    // The current XY projection is already available. Measuring it directly avoids
    // catastrophic cancellation in length3D² - depthDelta² for shallow segments
    // at large depth offsets, while preserving the same 3D segment length.
    const planarLength = Math.hypot(original.x - pivot.x, original.y - pivot.y);
    const targetDx = targetX - pivot.x;
    const targetDy = targetY - pivot.y;
    if (Math.hypot(targetDx, targetDy) <= epsilon) {
      return rejected("zero-target-direction", "target must have a defined XY direction");
    }
    if (planarLength <= epsilon) {
      warnings.push({
        code: "zero-planar-length",
        jointId,
        message: "segment has no movable XY length at its current depth",
      });
      return unchanged(warnings);
    }

    let angle = Math.atan2(targetDy, targetDx);
    const constraintList = options?.enforceConstraints === false
      ? []
      : anatomy.constraints.filter(
        (constraint) => constraint.outgoingSegmentId === incomingSegment.id,
      );
    if (constraintList.length > 1) {
      return rejected("ambiguous-constraint", "more than one constraint controls the dragged segment");
    }
    const constraint = options?.enforceConstraints === false ? null : constraintList[0];
    if (constraint && constraint.type !== "free") {
      const incomingDefinition = anatomy.segments.find(
        (segment) => segment.id === constraint.incomingSegmentId,
      );
      const refFrom = referencePoints[incomingDefinition.fromJointId];
      const refPivot = referencePoints[constraint.pivotJointId];
      const refTo = referencePoints[anatomy.segments.find(
        (segment) => segment.id === constraint.outgoingSegmentId,
      ).toJointId];
      const refIncomingX = refPivot.x - refFrom.x;
      const refIncomingY = refPivot.y - refFrom.y;
      const refOutgoingX = refTo.x - refPivot.x;
      const refOutgoingY = refTo.y - refPivot.y;
      if (Math.hypot(refIncomingX, refIncomingY) <= epsilon) {
        warnings.push({
          code: "undefined-reference-incoming-direction",
          jointId,
          constraintId: constraint.id,
          message: "constraint skipped because its reference incoming XY direction is undefined",
        });
      } else if (Math.hypot(refOutgoingX, refOutgoingY) <= epsilon) {
        warnings.push({
          code: "undefined-reference-outgoing-direction",
          jointId,
          constraintId: constraint.id,
          message: "constraint skipped because its reference outgoing XY direction is undefined",
        });
      } else {
        const currentIncomingFrom = points[incomingDefinition.fromJointId];
        const currentIncomingX = pivot.x - currentIncomingFrom.x;
        const currentIncomingY = pivot.y - currentIncomingFrom.y;
        if (Math.hypot(currentIncomingX, currentIncomingY) <= epsilon) {
          warnings.push({
            code: "undefined-current-incoming-direction",
            jointId,
            constraintId: constraint.id,
            message: "constraint skipped because its current incoming XY direction is undefined",
          });
        } else {
          const sign = constraint.bendDirection === "negative" ? -1 : 1;
          const neutral = wrapRadians(
            Math.atan2(refOutgoingY, refOutgoingX) -
            Math.atan2(refIncomingY, refIncomingX),
          ) * sign;
          const currentIncomingAngle = Math.atan2(currentIncomingY, currentIncomingX);
          const delta = wrapRadians(angle - currentIncomingAngle);
          const relative = wrapRadians(delta * sign - neutral);
          let minAngle = constraint.minAngle ?? 0;
          let maxAngle = constraint.maxAngle ?? 0;
          if (constraint.type === "fixed") {
            minAngle = 0;
            maxAngle = 0;
          }
          if (!Number.isFinite(minAngle) || !Number.isFinite(maxAngle) || minAngle > maxAngle) {
            return rejected("invalid-constraint", "constraint angle bounds must be finite and ordered", undefined, warnings);
          }
          const limited = Math.max(minAngle * RAD, Math.min(maxAngle * RAD, relative));
          angle = currentIncomingAngle + (neutral + limited) * sign;
        }
      }
    }

    proposedX = pivot.x + Math.cos(angle) * planarLength;
    proposedY = pivot.y + Math.sin(angle) * planarLength;
  }

  const dx = proposedX - original.x;
  const dy = proposedY - original.y;
  if (Math.abs(dx) <= Number.EPSILON && Math.abs(dy) <= Number.EPSILON) {
    return unchanged(warnings);
  }

  let minDx = -Infinity;
  let maxDx = Infinity;
  let minDy = -Infinity;
  let maxDy = Infinity;
  for (const id of movedIds) {
    minDx = Math.max(minDx, bounds.minX - points[id].x);
    maxDx = Math.min(maxDx, bounds.maxX - points[id].x);
    minDy = Math.max(minDy, bounds.minY - points[id].y);
    maxDy = Math.min(maxDy, bounds.maxY - points[id].y);
  }
  if (minDx > maxDx || minDy > maxDy) {
    return rejected("subtree-out-of-bounds", "joint subtree cannot fit inside the editing bounds", undefined, warnings);
  }
  const translateX = Math.max(minDx, Math.min(maxDx, dx));
  const translateY = Math.max(minDy, Math.min(maxDy, dy));
  // A non-root drag must preserve the incoming segment's 3D length. If the
  // subtree bounds would clip its translation, reject instead of shortening
  // the segment. Root translation may be clamped because no external segment
  // connects the moved subtree to an unmoved pivot.
  const clippingScale = Math.max(
    1,
    Math.abs(dx), Math.abs(dy),
    Math.abs(translateX), Math.abs(translateY),
    Math.abs(original.x), Math.abs(original.y),
    Math.abs(proposedX), Math.abs(proposedY),
    Math.abs(bounds.minX), Math.abs(bounds.maxX),
    Math.abs(bounds.minY), Math.abs(bounds.maxY),
  );
  const clippingTolerance = Number.EPSILON * clippingScale * 8;
  if (incomingSegment &&
      (Math.abs(translateX - dx) > clippingTolerance ||
       Math.abs(translateY - dy) > clippingTolerance)) {
    return rejected("subtree-out-of-bounds", "joint subtree cannot fit at the requested segment position without changing its length", undefined, warnings);
  }
  if (Math.abs(translateX) <= Number.EPSILON && Math.abs(translateY) <= Number.EPSILON) {
    return unchanged(warnings);
  }

  for (const id of movedIds) {
    points[id] = {
      ...points[id],
      x: points[id].x + translateX,
      y: points[id].y + translateY,
    };
  }
  const nextPose = { ...currentPose, jointPositions: points };
  return { status: "applied", pose: nextPose, warnings, error: null };
}
