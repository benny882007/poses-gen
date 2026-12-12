import { tryDragAnatomyJoint } from "./anatomy-solver.js";
import { convertLegacySpecies } from "./legacy-anatomy-converter.js";

/**
 * Compatibility adapter for the built-in pose editor.
 *
 * It translates legacy pose maps into PoseDefinition values and delegates
 * geometry/constraint handling to the AnatomyDefinition solver. The adapter
 * deliberately uses a fresh conversion of the built-in species: edits in the
 * separate Anatomy Editor draft must not silently change the live pose editor.
 */
export function createLegacyAnatomyDragAdapter(species) {
  const converted = convertLegacySpecies(species);
  if (!converted.valid) {
    return {
      valid: false,
      errors: converted.errors,
      drag() {
        return {
          status: "rejected",
          pose: null,
          warnings: [],
          error: {
            code: "invalid-legacy-species",
            message: "Legacy species could not be converted to AnatomyDefinition",
          },
        };
      },
    };
  }

  const anatomy = converted.anatomy;
  const referencePose = converted.poses.find(
    (item) => item.id === anatomy.referencePoseId,
  );
  if (!referencePose) {
    return {
      valid: false,
      errors: [{ code: "missing-reference-pose", message: "Converted reference pose is missing" }],
      drag() {
        return {
          status: "rejected",
          pose: null,
          warnings: [],
          error: {
            code: "missing-reference-pose",
            message: "Converted reference pose is missing",
          },
        };
      },
    };
  }

  const toPoseDefinition = (poseMap, id) => ({
    id,
    anatomyId: anatomy.id,
    label: id,
    jointPositions: Object.fromEntries(
      Object.entries(poseMap ?? {}).map(([jointId, point]) => [
        jointId,
        point && typeof point === "object" ? { ...point } : point,
      ]),
    ),
  });

  // The legacy UI's ordinary drag path passes no rest-angle map. In that
  // mode its neutral hinge angle is zero, not the angle of the first preset.
  // Build an internal reference pose whose constrained outgoing segments are
  // collinear with their incoming segments. Process pivots parent-first so a
  // child used as the next pivot already has its final incoming direction.
  const neutralPoints = Object.fromEntries(
    Object.entries(referencePose.jointPositions).map(([id, point]) => [id, { ...point }]),
  );
  const segmentById = new Map(anatomy.segments.map((segment) => [segment.id, segment]));
  const parentByJoint = new Map(anatomy.segments.map((segment) => [
    segment.toJointId, segment.fromJointId,
  ]));
  const depthOf = (jointId) => {
    let depth = 0;
    let currentId = jointId;
    const seen = new Set();
    while (parentByJoint.has(currentId) && !seen.has(currentId)) {
      seen.add(currentId);
      currentId = parentByJoint.get(currentId);
      depth += 1;
    }
    return depth;
  };
  const neutralConstraints = [...anatomy.constraints].sort(
    (a, b) => depthOf(a.pivotJointId) - depthOf(b.pivotJointId),
  );
  for (const constraint of neutralConstraints) {
    const incoming = segmentById.get(constraint.incomingSegmentId);
    const outgoing = segmentById.get(constraint.outgoingSegmentId);
    if (!incoming || !outgoing) continue;
    const from = neutralPoints[incoming.fromJointId];
    const pivot = neutralPoints[constraint.pivotJointId];
    const child = neutralPoints[outgoing.toJointId];
    if (!from || !pivot || !child) continue;
    const dx = pivot.x - from.x;
    const dy = pivot.y - from.y;
    const incomingLength = Math.hypot(dx, dy);
    const outgoingLength = Math.hypot(child.x - pivot.x, child.y - pivot.y);
    if (incomingLength <= 1e-8 || outgoingLength <= 1e-8) continue;
    neutralPoints[outgoing.toJointId] = {
      ...child,
      x: pivot.x + dx / incomingLength * outgoingLength,
      y: pivot.y + dy / incomingLength * outgoingLength,
    };
  }
  const defaultReferencePose = toPoseDefinition(
    neutralPoints,
    "legacy-zero-neutral-reference",
  );

  return {
    valid: true,
    errors: [],
    anatomy,
    referencePose,
    createReferencePose(poseMap, id = "legacy-drag-reference") {
      return toPoseDefinition(poseMap, id);
    },
    drag(poseMap, jointId, targetX, targetY, options = {}) {
      const currentPose = toPoseDefinition(poseMap, "legacy-current-pose");
      const dragReference = options.referencePoseMap
        ? toPoseDefinition(options.referencePoseMap, "legacy-transient-reference")
        : defaultReferencePose;
      const result = tryDragAnatomyJoint(
        anatomy,
        dragReference,
        currentPose,
        jointId,
        targetX,
        targetY,
        { enforceConstraints: options.enforceConstraints !== false },
      );
      return {
        ...result,
        pose: result.status === "applied" ? result.pose.jointPositions : poseMap,
      };
    },
  };
}
