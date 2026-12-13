import { validateAnatomyBundle } from "./anatomy-model.js";

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function cloneValue(value, seen = new WeakMap()) {
  if (value === null || typeof value !== "object") return value;
  if (seen.has(value)) return seen.get(value);
  const copy = Array.isArray(value) ? [] : {};
  seen.set(value, copy);
  for (const [key, nested] of Object.entries(value)) {
    Object.defineProperty(copy, key, {
      value: cloneValue(nested, seen),
      enumerable: true,
      configurable: true,
      writable: true,
    });
  }
  return copy;
}

function failure(bundle, code, path, message) {
  return {
    valid: false,
    bundle,
    removed: null,
    errors: [{ code, path, message }],
  };
}

function validationFailure(bundle, errors) {
  return { valid: false, bundle, removed: null, errors };
}

function commit(candidate, removed = null) {
  const result = validateAnatomyBundle(candidate);
  if (!result.valid) return validationFailure(null, result.errors);
  return { valid: true, bundle: candidate, removed, errors: [] };
}

function addJoint(bundle, operation) {
  if (!isRecord(operation.joint) || typeof operation.joint.id !== "string" ||
      !operation.joint.id.trim()) {
    return failure(bundle, "INVALID_NEW_JOINT", "$.operation.joint", "A new joint with a non-empty ID is required.");
  }
  if (bundle.anatomy.joints.some((joint) => joint.id === operation.joint.id)) {
    return failure(bundle, "DUPLICATE_JOINT_ID", "$.operation.joint.id", "Joint ID already exists.");
  }
  if (!bundle.anatomy.joints.some((joint) => joint.id === operation.parentJointId)) {
    return failure(bundle, "UNKNOWN_PARENT_JOINT", "$.operation.parentJointId", "Parent joint does not exist.");
  }
  if (!isRecord(operation.segment) || typeof operation.segment.id !== "string" ||
      !operation.segment.id.trim()) {
    return failure(bundle, "INVALID_NEW_SEGMENT", "$.operation.segment", "A new segment with a non-empty ID is required.");
  }
  if (bundle.anatomy.segments.some((segment) => segment.id === operation.segment.id)) {
    return failure(bundle, "DUPLICATE_SEGMENT_ID", "$.operation.segment.id", "Segment ID already exists.");
  }
  if (!isRecord(operation.posePositions)) {
    return failure(bundle, "MISSING_POSE_POSITIONS", "$.operation.posePositions", "A position for every existing pose is required.");
  }

  const poseIds = new Set(bundle.poses.map((pose) => pose.id));
  for (const pose of bundle.poses) {
    const point = operation.posePositions[pose.id];
    if (!isRecord(point) || !Number.isFinite(point.x) || !Number.isFinite(point.y) ||
        (point.z !== undefined && !Number.isFinite(point.z))) {
      return failure(bundle, "INVALID_NEW_JOINT_POSITION", "$.operation.posePositions." + pose.id,
        "Every pose requires finite x/y and optional finite z for the new joint.");
    }
  }
  for (const poseId of Object.keys(operation.posePositions)) {
    if (!poseIds.has(poseId)) {
      return failure(bundle, "UNKNOWN_POSE_POSITION", "$.operation.posePositions." + poseId,
        "Position references a pose outside this bundle.");
    }
  }

  const candidate = cloneValue(bundle);
  candidate.anatomy.joints.push(cloneValue(operation.joint));
  candidate.anatomy.segments.push({
    ...cloneValue(operation.segment),
    fromJointId: operation.parentJointId,
    toJointId: operation.joint.id,
  });
  for (const pose of candidate.poses) {
    Object.defineProperty(pose.jointPositions, operation.joint.id, {
      value: cloneValue(operation.posePositions[pose.id]),
      enumerable: true,
      configurable: true,
      writable: true,
    });
  }
  if (operation.constraint !== undefined) {
    if (!isRecord(operation.constraint)) {
      return failure(bundle, "INVALID_NEW_CONSTRAINT", "$.operation.constraint", "Constraint must be an object.");
    }
    candidate.anatomy.constraints.push(cloneValue(operation.constraint));
  }
  return commit(candidate);
}

function removeSubtree(bundle, operation) {
  const targetId = operation.jointId;
  const joints = bundle.anatomy.joints;
  const target = joints.find((joint) => joint.id === targetId);
  if (!target) {
    return failure(bundle, "UNKNOWN_JOINT", "$.operation.jointId", "Joint does not exist.");
  }
  const hasIncoming = bundle.anatomy.segments.some((segment) => segment.toJointId === targetId);
  if (!hasIncoming) {
    return failure(bundle, "CANNOT_REMOVE_ROOT", "$.operation.jointId", "The root joint cannot be removed.");
  }

  const children = new Map(joints.map((joint) => [joint.id, []]));
  for (const segment of bundle.anatomy.segments) {
    children.get(segment.fromJointId)?.push(segment.toJointId);
  }
  const removedJointIds = new Set();
  const stack = [targetId];
  while (stack.length > 0) {
    const id = stack.pop();
    if (removedJointIds.has(id)) continue;
    removedJointIds.add(id);
    for (const childId of children.get(id) ?? []) stack.push(childId);
  }
  const removedSegmentIds = new Set(
    bundle.anatomy.segments
      .filter((segment) => removedJointIds.has(segment.fromJointId) || removedJointIds.has(segment.toJointId))
      .map((segment) => segment.id),
  );
  const removedSurfaces = bundle.anatomy.surfaces.filter((surface) =>
    surface.anchorJointIds.some((id) => removedJointIds.has(id)),
  );
  const removedSymmetryPairs = bundle.anatomy.symmetryPairs.filter((pair) =>
    removedJointIds.has(pair.aJointId) || removedJointIds.has(pair.bJointId),
  );
  const removedConstraints = bundle.anatomy.constraints.filter((constraint) =>
    removedJointIds.has(constraint.pivotJointId) ||
    removedSegmentIds.has(constraint.incomingSegmentId) ||
    removedSegmentIds.has(constraint.outgoingSegmentId),
  );
  const removedPosePoints = {};
  for (const pose of bundle.poses) {
    const points = {};
    for (const id of removedJointIds) {
      if (Object.hasOwn(pose.jointPositions, id)) {
        Object.defineProperty(points, id, {
          value: cloneValue(pose.jointPositions[id]),
          enumerable: true,
          configurable: true,
          writable: true,
        });
      }
    }
    if (Object.keys(points).length > 0) {
      Object.defineProperty(removedPosePoints, pose.id, {
        value: points,
        enumerable: true,
        configurable: true,
        writable: true,
      });
    }
  }

  const candidate = cloneValue(bundle);
  candidate.anatomy.joints = candidate.anatomy.joints.filter((joint) => !removedJointIds.has(joint.id));
  candidate.anatomy.segments = candidate.anatomy.segments.filter((segment) => !removedSegmentIds.has(segment.id));
  candidate.anatomy.constraints = candidate.anatomy.constraints.filter((constraint) =>
    !removedConstraints.some((removed) => removed.id === constraint.id),
  );
  candidate.anatomy.surfaces = candidate.anatomy.surfaces.filter((surface) =>
    !removedSurfaces.some((removed) => removed.id === surface.id),
  );
  candidate.anatomy.symmetryPairs = candidate.anatomy.symmetryPairs.filter((pair) =>
    !removedSymmetryPairs.some((removed) =>
      removed.aJointId === pair.aJointId && removed.bJointId === pair.bJointId),
  );
  for (const pose of candidate.poses) {
    for (const id of removedJointIds) delete pose.jointPositions[id];
  }

  return commit(candidate, {
    joints: cloneValue(joints.filter((joint) => removedJointIds.has(joint.id))),
    segments: cloneValue(bundle.anatomy.segments.filter((segment) => removedSegmentIds.has(segment.id))),
    constraints: cloneValue(removedConstraints),
    surfaces: cloneValue(removedSurfaces),
    symmetryPairs: cloneValue(removedSymmetryPairs),
    posePoints: removedPosePoints,
  });
}

function reparentSubtree(bundle, operation) {
  const targetId = operation.jointId;
  const newParentId = operation.newParentJointId;
  const target = bundle.anatomy.joints.find((joint) => joint.id === targetId);
  const newParent = bundle.anatomy.joints.find((joint) => joint.id === newParentId);
  if (!target) {
    return failure(bundle, "UNKNOWN_JOINT", "$.operation.jointId", "Joint does not exist.");
  }
  if (!newParent) {
    return failure(bundle, "UNKNOWN_PARENT_JOINT", "$.operation.newParentJointId", "New parent joint does not exist.");
  }
  const oldSegment = bundle.anatomy.segments.find((segment) => segment.toJointId === targetId);
  if (!oldSegment) {
    return failure(bundle, "CANNOT_REPARENT_ROOT", "$.operation.jointId", "The root joint cannot be reparented.");
  }
  if (oldSegment.fromJointId === newParentId) {
    return failure(bundle, "UNCHANGED_PARENT", "$.operation.newParentJointId", "Joint already has this parent.");
  }
  if (!isRecord(operation.segment) || typeof operation.segment.id !== "string" ||
      !operation.segment.id.trim()) {
    return failure(bundle, "INVALID_NEW_SEGMENT", "$.operation.segment", "A replacement segment with a non-empty ID is required.");
  }
  if (bundle.anatomy.segments.some((segment) => segment.id === operation.segment.id)) {
    return failure(bundle, "DUPLICATE_SEGMENT_ID", "$.operation.segment.id", "Segment ID already exists.");
  }

  const children = new Map(bundle.anatomy.joints.map((joint) => [joint.id, []]));
  for (const segment of bundle.anatomy.segments) {
    children.get(segment.fromJointId)?.push(segment.toJointId);
  }
  const subtree = new Set();
  const stack = [targetId];
  while (stack.length > 0) {
    const id = stack.pop();
    if (subtree.has(id)) continue;
    subtree.add(id);
    for (const childId of children.get(id) ?? []) stack.push(childId);
  }
  if (subtree.has(newParentId)) {
    return failure(bundle, "REPARENT_CYCLE", "$.operation.newParentJointId",
      "A joint cannot be moved under itself or one of its descendants.");
  }

  const removedConstraints = bundle.anatomy.constraints.filter((constraint) =>
    constraint.outgoingSegmentId === oldSegment.id,
  );
  const updatedConstraintsBefore = bundle.anatomy.constraints.filter((constraint) =>
    constraint.incomingSegmentId === oldSegment.id,
  );
  if (operation.constraint !== undefined && !isRecord(operation.constraint)) {
    return failure(bundle, "INVALID_NEW_CONSTRAINT", "$.operation.constraint", "Constraint must be an object.");
  }

  const candidate = cloneValue(bundle);
  candidate.anatomy.segments = candidate.anatomy.segments.filter((segment) => segment.id !== oldSegment.id);
  candidate.anatomy.segments.push({
    ...cloneValue(operation.segment),
    fromJointId: newParentId,
    toJointId: targetId,
  });
  for (const constraint of candidate.anatomy.constraints) {
    if (constraint.incomingSegmentId === oldSegment.id) {
      constraint.incomingSegmentId = operation.segment.id;
    }
  }
  candidate.anatomy.constraints = candidate.anatomy.constraints.filter((constraint) =>
    constraint.outgoingSegmentId !== oldSegment.id,
  );
  if (operation.constraint !== undefined) {
    candidate.anatomy.constraints.push(cloneValue(operation.constraint));
  }

  return commit(candidate, {
    segments: [cloneValue(oldSegment)],
    constraints: cloneValue(removedConstraints),
    updatedConstraintsBefore: cloneValue(updatedConstraintsBefore),
  });
}



function updatePose(bundle, operation) {
  if (typeof operation.poseId !== "string" || !operation.poseId.trim()) {
    return failure(bundle, "INVALID_POSE_ID", "$.operation.poseId", "A target pose ID is required.");
  }
  const pose = bundle.poses.find((item) => item.id === operation.poseId);
  if (!pose) {
    return failure(bundle, "UNKNOWN_POSE", "$.operation.poseId", "Pose does not exist in this bundle.");
  }
  if (!isRecord(operation.jointPositions) || Object.keys(operation.jointPositions).length === 0) {
    return failure(bundle, "INVALID_POSE_UPDATES", "$.operation.jointPositions",
      "At least one joint coordinate update is required.");
  }
  const knownJointIds = new Set(bundle.anatomy.joints.map((joint) => joint.id));
  for (const [jointId, point] of Object.entries(operation.jointPositions)) {
    if (!knownJointIds.has(jointId)) {
      return failure(bundle, "UNKNOWN_POSE_JOINT", "$.operation.jointPositions." + jointId,
        "Only joints defined by this anatomy can be repositioned.");
    }
    if (!isRecord(point) || !Number.isFinite(point.x) || !Number.isFinite(point.y) ||
        (point.z !== undefined && !Number.isFinite(point.z))) {
      return failure(bundle, "INVALID_POSE_POINT", "$.operation.jointPositions." + jointId,
        "Updated coordinates require finite x/y and optional finite z values.");
    }
  }

  const candidate = cloneValue(bundle);
  const targetPose = candidate.poses.find((item) => item.id === operation.poseId);
  for (const [jointId, coordinates] of Object.entries(operation.jointPositions)) {
    const point = targetPose.jointPositions[jointId];
    point.x = coordinates.x;
    point.y = coordinates.y;
    if (coordinates.z !== undefined) point.z = coordinates.z;
  }
  return commit(candidate);
}

function updateJoint(bundle, operation) {
  const definition = operation.definition;
  if (!isRecord(definition) || typeof definition.id !== "string" || !definition.id.trim()) {
    return failure(bundle, "INVALID_UPDATED_JOINT", "$.operation.definition",
      "A replacement joint with the existing ID is required.");
  }
  const index = bundle.anatomy.joints.findIndex((item) => item.id === operation.jointId);
  if (index < 0) {
    return failure(bundle, "UNKNOWN_JOINT", "$.operation.jointId", "Joint does not exist.");
  }
  if (definition.id !== operation.jointId) {
    return failure(bundle, "IMMUTABLE_DEFINITION_ID", "$.operation.definition.id",
      "Joint IDs are stable and cannot be changed by an update.");
  }
  const candidate = cloneValue(bundle);
  candidate.anatomy.joints[index] = cloneValue(definition);
  return commit(candidate);
}

function updateSegment(bundle, operation) {
  const definition = operation.definition;
  if (!isRecord(definition) || typeof definition.id !== "string" || !definition.id.trim()) {
    return failure(bundle, "INVALID_UPDATED_SEGMENT", "$.operation.definition",
      "A replacement segment with the existing ID is required.");
  }
  const index = bundle.anatomy.segments.findIndex((item) => item.id === operation.segmentId);
  if (index < 0) {
    return failure(bundle, "UNKNOWN_SEGMENT", "$.operation.segmentId", "Segment does not exist.");
  }
  const current = bundle.anatomy.segments[index];
  if (definition.id !== operation.segmentId) {
    return failure(bundle, "IMMUTABLE_DEFINITION_ID", "$.operation.definition.id",
      "Segment IDs are stable and cannot be changed by an update.");
  }
  if (definition.fromJointId !== current.fromJointId || definition.toJointId !== current.toJointId) {
    return failure(bundle, "IMMUTABLE_SEGMENT_TOPOLOGY", "$.operation.definition",
      "Segment endpoints can only change through reparent-subtree.");
  }
  const candidate = cloneValue(bundle);
  candidate.anatomy.segments[index] = cloneValue(definition);
  return commit(candidate);
}

function addDefinition(bundle, operation, collection, label) {
  const definition = operation.definition;
  if (!isRecord(definition) || typeof definition.id !== "string" || !definition.id.trim()) {
    return failure(bundle, "INVALID_NEW_" + label.toUpperCase(), "$.operation.definition",
      "A definition with a non-empty ID is required.");
  }
  const candidate = cloneValue(bundle);
  candidate.anatomy[collection].push(cloneValue(definition));
  return commit(candidate);
}

function updateDefinition(bundle, operation, collection, label) {
  const definition = operation.definition;
  if (!isRecord(definition) || typeof definition.id !== "string" || !definition.id.trim()) {
    return failure(bundle, "INVALID_UPDATED_" + label.toUpperCase(), "$.operation.definition",
      "A replacement definition with the existing ID is required.");
  }
  const index = bundle.anatomy[collection].findIndex((item) => item.id === operation.definitionId);
  if (index < 0) {
    return failure(bundle, "UNKNOWN_" + label.toUpperCase(), "$.operation.definitionId",
      "Definition does not exist.");
  }
  if (definition.id !== operation.definitionId) {
    return failure(bundle, "IMMUTABLE_DEFINITION_ID", "$.operation.definition.id",
      "Definition IDs are stable and cannot be changed by an update.");
  }
  const candidate = cloneValue(bundle);
  candidate.anatomy[collection][index] = cloneValue(definition);
  return commit(candidate);
}

function removeDefinition(bundle, operation, collection, label) {
  const id = operation.definitionId;
  const index = bundle.anatomy[collection].findIndex((item) => item.id === id);
  if (index < 0) {
    return failure(bundle, "UNKNOWN_" + label.toUpperCase(), "$.operation.definitionId",
      "Definition does not exist.");
  }
  const candidate = cloneValue(bundle);
  const [removed] = candidate.anatomy[collection].splice(index, 1);
  return commit(candidate, { [collection]: [cloneValue(removed)] });
}


function sameSymmetryPair(left, right) {
  return (left.aJointId === right.aJointId && left.bJointId === right.bJointId) ||
    (left.aJointId === right.bJointId && left.bJointId === right.aJointId);
}

function addSymmetryPair(bundle, operation) {
  if (!isRecord(operation.definition)) {
    return failure(bundle, "INVALID_SYMMETRY_PAIR", "$.operation.definition",
      "A symmetry pair with two joint IDs is required.");
  }
  const candidate = cloneValue(bundle);
  candidate.anatomy.symmetryPairs.push(cloneValue(operation.definition));
  return commit(candidate);
}

function updateSymmetryPair(bundle, operation) {
  if (!isRecord(operation.previous) || !isRecord(operation.definition)) {
    return failure(bundle, "INVALID_SYMMETRY_PAIR", "$.operation",
      "Both the existing pair and its replacement are required.");
  }
  const index = bundle.anatomy.symmetryPairs.findIndex((pair) => sameSymmetryPair(pair, operation.previous));
  if (index < 0) {
    return failure(bundle, "UNKNOWN_SYMMETRY_PAIR", "$.operation.previous",
      "The selected symmetry pair does not exist.");
  }
  const candidate = cloneValue(bundle);
  candidate.anatomy.symmetryPairs[index] = cloneValue(operation.definition);
  return commit(candidate);
}

function removeSymmetryPair(bundle, operation) {
  const target = { aJointId: operation.aJointId, bJointId: operation.bJointId };
  const index = bundle.anatomy.symmetryPairs.findIndex((pair) => sameSymmetryPair(pair, target));
  if (index < 0) {
    return failure(bundle, "UNKNOWN_SYMMETRY_PAIR", "$.operation",
      "The selected symmetry pair does not exist.");
  }
  const candidate = cloneValue(bundle);
  const [removed] = candidate.anatomy.symmetryPairs.splice(index, 1);
  return commit(candidate, { symmetryPairs: [cloneValue(removed)] });
}

function getVisualProfileCollection(bundle, operation) {
  const collection = operation.profileType;
  if (!["joints", "segments", "surfaces"].includes(collection)) return null;
  return bundle.visualProfiles[collection];
}

function addVisualProfile(bundle, operation) {
  const collection = getVisualProfileCollection(bundle, operation);
  if (!collection) {
    return failure(bundle, "INVALID_VISUAL_PROFILE_TYPE", "$.operation.profileType",
      "Profile type must be joints, segments, or surfaces.");
  }
  const definition = operation.definition;
  if (!isRecord(definition) || typeof definition.id !== "string" || !definition.id.trim()) {
    return failure(bundle, "INVALID_NEW_VISUAL_PROFILE", "$.operation.definition",
      "A visual profile with a non-empty ID is required.");
  }
  const candidate = cloneValue(bundle);
  candidate.visualProfiles[operation.profileType].push(cloneValue(definition));
  return commit(candidate);
}

function updateVisualProfile(bundle, operation) {
  const collection = getVisualProfileCollection(bundle, operation);
  if (!collection) {
    return failure(bundle, "INVALID_VISUAL_PROFILE_TYPE", "$.operation.profileType",
      "Profile type must be joints, segments, or surfaces.");
  }
  const definition = operation.definition;
  if (!isRecord(definition) || typeof definition.id !== "string" || !definition.id.trim()) {
    return failure(bundle, "INVALID_UPDATED_VISUAL_PROFILE", "$.operation.definition",
      "A replacement visual profile with the existing ID is required.");
  }
  const index = collection.findIndex((item) => item.id === operation.definitionId);
  if (index < 0) {
    return failure(bundle, "UNKNOWN_VISUAL_PROFILE", "$.operation.definitionId",
      "Visual profile does not exist in the selected registry.");
  }
  if (definition.id !== operation.definitionId) {
    return failure(bundle, "IMMUTABLE_DEFINITION_ID", "$.operation.definition.id",
      "Visual profile IDs are stable and cannot be changed by an update.");
  }
  const candidate = cloneValue(bundle);
  candidate.visualProfiles[operation.profileType][index] = cloneValue(definition);
  return commit(candidate);
}

function removeVisualProfile(bundle, operation) {
  const collection = getVisualProfileCollection(bundle, operation);
  if (!collection) {
    return failure(bundle, "INVALID_VISUAL_PROFILE_TYPE", "$.operation.profileType",
      "Profile type must be joints, segments, or surfaces.");
  }
  const index = collection.findIndex((item) => item.id === operation.definitionId);
  if (index < 0) {
    return failure(bundle, "UNKNOWN_VISUAL_PROFILE", "$.operation.definitionId",
      "Visual profile does not exist in the selected registry.");
  }
  const references = {
    joints: bundle.anatomy.joints,
    segments: bundle.anatomy.segments,
    surfaces: bundle.anatomy.surfaces,
  }[operation.profileType];
  if (references.some((item) => item.visualProfileId === operation.definitionId)) {
    return failure(bundle, "VISUAL_PROFILE_IN_USE", "$.operation.definitionId",
      "A visual profile cannot be removed while anatomy definitions reference it.");
  }
  const candidate = cloneValue(bundle);
  const [removed] = candidate.visualProfiles[operation.profileType].splice(index, 1);
  return commit(candidate, { visualProfiles: { [operation.profileType]: [cloneValue(removed)] } });
}

function renameJoint(bundle, operation) {
  if (typeof operation.label !== "string" || !operation.label.trim()) {
    return failure(bundle, "INVALID_JOINT_LABEL", "$.operation.label", "Joint label must be a non-empty string.");
  }
  if (!bundle.anatomy.joints.some((joint) => joint.id === operation.jointId)) {
    return failure(bundle, "UNKNOWN_JOINT", "$.operation.jointId", "Joint does not exist.");
  }
  const candidate = cloneValue(bundle);
  const joint = candidate.anatomy.joints.find((item) => item.id === operation.jointId);
  joint.label = operation.label;
  return commit(candidate);
}

/**
 * Apply one anatomy-edit operation transactionally.
 * The input bundle is never mutated. Invalid operations return the original
 * bundle and structured errors; successful operations return a validated copy.
 *
 * Supported operations:
 * - { type: "add-joint", parentJointId, joint, segment, posePositions, constraint? }
 * - { type: "remove-subtree", jointId }
 * - { type: "reparent-subtree", jointId, newParentJointId, segment, constraint? }
 * - { type: "update-pose", poseId, jointPositions: { [jointId]: { x, y, z? } } }\n * - { type: "update-joint", jointId, definition }
 * - { type: "update-segment", segmentId, definition }
 * - { type: "rename-joint", jointId, label }
 * - { type: "add|update-constraint", definition }
 * - { type: "remove-constraint", definitionId }
 * - { type: "add|update-surface", definition }
 * - { type: "remove-surface", definitionId }
 * - { type: "add-symmetry-pair", definition }
 * - { type: "update-symmetry-pair", previous, definition }
 * - { type: "remove-symmetry-pair", aJointId, bJointId }
 * - { type: "add-visual-profile", profileType, definition }
 * - { type: "update-visual-profile", profileType, definitionId, definition }
 * - { type: "remove-visual-profile", profileType, definitionId }
 */
export function applyAnatomyOperation(bundle, operation) {
  const initialValidation = validateAnatomyBundle(bundle);
  if (!initialValidation.valid) return validationFailure(bundle, initialValidation.errors);
  if (!isRecord(operation) || typeof operation.type !== "string") {
    return failure(bundle, "INVALID_OPERATION", "$.operation", "Operation type is required.");
  }

  const snapshot = cloneValue(bundle);
  let result;
  switch (operation.type) {
    case "add-joint":
      result = addJoint(snapshot, operation);
      break;
    case "remove-subtree":
      result = removeSubtree(snapshot, operation);
      break;
    case "reparent-subtree":
      result = reparentSubtree(snapshot, operation);
      break;
    case "add-constraint":
      result = addDefinition(snapshot, operation, "constraints", "constraint");
      break;
    case "update-constraint":
      result = updateDefinition(snapshot, operation, "constraints", "constraint");
      break;
    case "remove-constraint":
      result = removeDefinition(snapshot, operation, "constraints", "constraint");
      break;
    case "add-surface":
      result = addDefinition(snapshot, operation, "surfaces", "surface");
      break;
    case "update-surface":
      result = updateDefinition(snapshot, operation, "surfaces", "surface");
      break;
    case "remove-surface":
      result = removeDefinition(snapshot, operation, "surfaces", "surface");
      break;
    case "add-symmetry-pair":
      result = addSymmetryPair(snapshot, operation);
      break;
    case "update-symmetry-pair":
      result = updateSymmetryPair(snapshot, operation);
      break;
    case "remove-symmetry-pair":
      result = removeSymmetryPair(snapshot, operation);
      break;
    case "add-visual-profile":
      result = addVisualProfile(snapshot, operation);
      break;
    case "update-visual-profile":
      result = updateVisualProfile(snapshot, operation);
      break;
    case "remove-visual-profile":
      result = removeVisualProfile(snapshot, operation);
      break;
    case "update-pose":
      result = updatePose(snapshot, operation);
      break;
    case "update-joint":
      result = updateJoint(snapshot, operation);
      break;
    case "update-segment":
      result = updateSegment(snapshot, operation);
      break;
    case "rename-joint":
      result = renameJoint(snapshot, operation);
      break;
    default:
      return failure(bundle, "UNKNOWN_OPERATION", "$.operation.type", "Unsupported anatomy operation.");
  }
  return result.valid ? result : { ...result, bundle };
}
