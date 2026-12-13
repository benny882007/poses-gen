const SIDE_VALUES = new Set(["left", "right", "center", "near", "far"]);
const CONSTRAINT_TYPES = new Set(["hinge", "free", "fixed"]);
const REFERENCE_FRAMES = new Set(["pose-xy"]);
const BEND_DIRECTIONS = new Set(["positive", "negative"]);

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function isNonEmptyString(value) {
  return typeof value === "string" && value.trim().length > 0;
}

const VISUAL_KINDS = new Set(["head", "torso", "arm", "leg", "tail", "wing", "fin", "snout"]);

function isValidVisualColor(value) {
  if (typeof value !== "string") return false;
  const color = value.trim();
  if (/^#(?:[0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(color)) return true;
  const match = color.match(/^rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})(?:\s*,\s*(0|1(?:\.0+)?|0?\.\d+))?\s*\)$/i);
  if (!match) return false;
  const channels = match.slice(1, 4).map(Number);
  if (channels.some((channel) => channel < 0 || channel > 255)) return false;
  if (color.toLowerCase().startsWith("rgba(") && match[4] === undefined) return false;
  if (color.toLowerCase().startsWith("rgb(") && match[4] !== undefined) return false;
  return match[4] === undefined || (Number(match[4]) >= 0 && Number(match[4]) <= 1);
}

/**
 * Validate the renderer v1 payload for one typed visual profile.
 * Extra properties are retained for forward-compatible extensions.
 */
export function validateVisualProfile(profile, profileType) {
  const errors = [];
  const add = (code, field, message) => errors.push({
    code,
    path: "$." + field,
    message,
  });
  if (!isRecord(profile)) {
    return { valid: false, errors: [{ code: "INVALID_VISUAL_PROFILE", path: "$", message: "Expected a visual profile object." }] };
  }
  if (!isNonEmptyString(profile.id)) {
    add("INVALID_VISUAL_PROFILE_ID", "id", "Expected a non-empty profile ID.");
  }
  const requireNumber = (field, min, max, inclusiveMin = false) => {
    const value = profile[field];
    if (!Number.isFinite(value) || (inclusiveMin ? value < min : value <= min) || value > max) {
      add("INVALID_VISUAL_PROFILE_NUMBER", field, `Expected a finite number ${inclusiveMin ? "≥" : ">"} ${min} and ≤ ${max}.`);
    }
  };
  const requireColor = (field) => {
    if (!isValidVisualColor(profile[field])) {
      add("INVALID_VISUAL_PROFILE_COLOR", field, "Expected a supported hex, rgb(), or rgba() color.");
    }
  };

  if (profileType === "joints") {
    if (!VISUAL_KINDS.has(profile.kind)) add("INVALID_VISUAL_PROFILE_KIND", "kind", "Unknown joint visual kind.");
    requireNumber("radius", 0, 0.2);
    requireNumber("radiusScale", 0, 10);
    requireColor("color");
  } else if (profileType === "segments") {
    if (!VISUAL_KINDS.has(profile.kind)) add("INVALID_VISUAL_PROFILE_KIND", "kind", "Unknown segment visual kind.");
    requireNumber("thickness", 0, 0.1);
    requireColor("colorStart");
    requireColor("colorEnd");
  } else if (profileType === "surfaces") {
    requireColor("fill");
    requireColor("stroke");
    requireNumber("strokeWidthScale", 0, 0.1);
    requireNumber("minimumStrokeWidth", 0, 64, true);
  } else {
    add("INVALID_VISUAL_PROFILE_TYPE", "profileType", "Profile type must be joints, segments, or surfaces.");
  }
  return { valid: errors.length === 0, errors };
}

/**
 * Validate the structural contract of an AnatomyDefinition.
 * This function is deliberately pure: it never normalizes or mutates input.
 *
 * @param {unknown} anatomy
 * @returns {{ valid: boolean, errors: Array<{ code: string, path: string, message: string }> }}
 */
export function validateAnatomyDefinition(anatomy) {
  const errors = [];
  const add = (code, path, message) => errors.push({ code, path, message });
  const requireId = (item, path) => {
    if (!isRecord(item) || !isNonEmptyString(item.id)) {
      add("INVALID_ID", path + ".id", "Expected a non-empty string ID.");
      return null;
    }
    return item.id;
  };

  if (!isRecord(anatomy)) {
    return {
      valid: false,
      errors: [{ code: "INVALID_ANATOMY", path: "$", message: "Expected an AnatomyDefinition object." }],
    };
  }

  if (!isNonEmptyString(anatomy.id)) {
    add("INVALID_ID", "$.id", "Expected a non-empty string ID.");
  }
  if (!isNonEmptyString(anatomy.label)) {
    add("INVALID_LABEL", "$.label", "Expected a non-empty label.");
  }
  if (!Number.isInteger(anatomy.schemaVersion) || anatomy.schemaVersion < 1) {
    add("INVALID_SCHEMA_VERSION", "$.schemaVersion", "Expected a positive integer schema version.");
  } else if (anatomy.schemaVersion !== 1) {
    add("UNSUPPORTED_SCHEMA_VERSION", "$.schemaVersion", "This validator supports AnatomyDefinition schemaVersion 1 only.");
  }
  if (!isNonEmptyString(anatomy.referencePoseId)) {
    add("INVALID_REFERENCE_POSE_ID", "$.referencePoseId", "Expected a non-empty ID for the neutral reference pose.");
  }

  for (const field of ["joints", "segments", "constraints", "surfaces", "symmetryPairs"]) {
    if (!Array.isArray(anatomy[field])) {
      add("INVALID_COLLECTION", "$." + field, "Expected an array.");
    }
  }

  const joints = Array.isArray(anatomy.joints) ? anatomy.joints : [];
  const segments = Array.isArray(anatomy.segments) ? anatomy.segments : [];
  const constraints = Array.isArray(anatomy.constraints) ? anatomy.constraints : [];
  const surfaces = Array.isArray(anatomy.surfaces) ? anatomy.surfaces : [];
  const symmetryPairs = Array.isArray(anatomy.symmetryPairs) ? anatomy.symmetryPairs : [];

  if (joints.length === 0) {
    add("EMPTY_JOINTS", "$.joints", "An anatomy must contain at least one joint.");
  }

  const jointById = new Map();
  const segmentById = new Map();
  const globalIds = new Map();

  const registerId = (id, path, collection, localMap) => {
    if (id === null) return;
    if (localMap.has(id)) {
      add("DUPLICATE_ID", path + ".id", "ID is duplicated in " + collection + ".");
      return;
    }
    localMap.set(id, path);
    if (globalIds.has(id)) {
      add("DUPLICATE_GLOBAL_ID", path + ".id", "ID is already used at " + globalIds.get(id) + ".");
    } else {
      globalIds.set(id, path);
    }
  };

  for (let i = 0; i < joints.length; i += 1) {
    const joint = joints[i];
    const path = "$.joints[" + i + "]";
    const id = requireId(joint, path);
    registerId(id, path, "joints", jointById);
    if (!isRecord(joint)) continue;
    if (!isNonEmptyString(joint.label)) {
      add("INVALID_LABEL", path + ".label", "Expected a non-empty joint label.");
    }
    if (joint.side !== undefined && !SIDE_VALUES.has(joint.side)) {
      add("INVALID_SIDE", path + ".side", "Expected left, right, center, near, or far.");
    }
    for (const field of ["role", "landmark"]) {
      if (joint[field] !== undefined && !isNonEmptyString(joint[field])) {
        add("INVALID_OPTIONAL_STRING", path + "." + field, "Expected a non-empty string when provided.");
      }
    }
    if (joint.visualProfileId !== undefined && !isNonEmptyString(joint.visualProfileId)) {
      add("INVALID_OPTIONAL_STRING", path + ".visualProfileId", "Expected a non-empty string when provided.");
    }
  }

  const incomingByJoint = new Map();
  const outgoingByJoint = new Map();
  for (let i = 0; i < segments.length; i += 1) {
    const segment = segments[i];
    const path = "$.segments[" + i + "]";
    const id = requireId(segment, path);
    registerId(id, path, "segments", segmentById);
    if (!isRecord(segment)) continue;
    const from = segment.fromJointId;
    const to = segment.toJointId;
    if (!isNonEmptyString(from) || !jointById.has(from)) {
      add("UNKNOWN_SEGMENT_ENDPOINT", path + ".fromJointId", "Segment source must reference an existing joint.");
    }
    if (!isNonEmptyString(to) || !jointById.has(to)) {
      add("UNKNOWN_SEGMENT_ENDPOINT", path + ".toJointId", "Segment target must reference an existing joint.");
    }
    if (from === to && isNonEmptyString(from)) {
      add("SELF_SEGMENT", path, "A segment cannot connect a joint to itself.");
    }
    if (segment.role !== undefined && !isNonEmptyString(segment.role)) {
      add("INVALID_OPTIONAL_STRING", path + ".role", "Expected a non-empty string when provided.");
    }
    if (segment.length !== undefined && (!Number.isFinite(segment.length) || segment.length <= 0)) {
      add("INVALID_SEGMENT_LENGTH", path + ".length", "Segment length must be a positive finite number.");
    }
    if (segment.visualProfileId !== undefined && !isNonEmptyString(segment.visualProfileId)) {
      add("INVALID_OPTIONAL_STRING", path + ".visualProfileId", "Expected a non-empty string when provided.");
    }
    if (isNonEmptyString(from) && jointById.has(from) && isNonEmptyString(to) && jointById.has(to)) {
      if (!outgoingByJoint.has(from)) outgoingByJoint.set(from, []);
      outgoingByJoint.get(from).push(to);
      incomingByJoint.set(to, (incomingByJoint.get(to) ?? 0) + 1);
    }
  }

  if (joints.length > 0 && segments.length !== joints.length - 1) {
    add("INVALID_SEGMENT_COUNT", "$.segments", "A single-root tree must have exactly joints.length - 1 segments.");
  }

  const roots = joints.filter((joint) =>
    isRecord(joint) && isNonEmptyString(joint.id) && jointById.has(joint.id) &&
    (incomingByJoint.get(joint.id) ?? 0) === 0
  );
  if (joints.length > 0 && roots.length !== 1) {
    add("INVALID_ROOT_COUNT", "$.segments", "Expected exactly one joint without an incoming segment.");
  }

  for (const joint of joints) {
    if (!isRecord(joint) || !isNonEmptyString(joint.id) || !jointById.has(joint.id)) continue;
    const incomingCount = incomingByJoint.get(joint.id) ?? 0;
    const isRoot = roots.length === 1 && roots[0] === joint;
    if (isRoot && incomingCount !== 0) {
      add("ROOT_HAS_INCOMING_SEGMENT", "$.joints", "The root joint cannot have an incoming segment.");
    } else if (!isRoot && incomingCount !== 1) {
      add("INVALID_INCOMING_SEGMENT_COUNT", "$.joints", "Every non-root joint must have exactly one incoming segment.");
    }
  }

  // Kahn's algorithm checks every component without recursive traversal.
  // This keeps validation safe for large imported rigs with deep joint chains.
  const cycleInDegree = new Map(Array.from(jointById.keys(), (id) => [id, 0]));
  for (const childIds of outgoingByJoint.values()) {
    for (const childId of childIds) {
      cycleInDegree.set(childId, (cycleInDegree.get(childId) ?? 0) + 1);
    }
  }
  const acyclicQueue = [];
  for (const [id, degree] of cycleInDegree) {
    if (degree === 0) acyclicQueue.push(id);
  }
  let processedForCycle = 0;
  for (let cursor = 0; cursor < acyclicQueue.length; cursor += 1) {
    const id = acyclicQueue[cursor];
    processedForCycle += 1;
    for (const childId of outgoingByJoint.get(id) ?? []) {
      const nextDegree = cycleInDegree.get(childId) - 1;
      cycleInDegree.set(childId, nextDegree);
      if (nextDegree === 0) acyclicQueue.push(childId);
    }
  }
  if (processedForCycle !== jointById.size) {
    add("SEGMENT_CYCLE", "$.segments", "Segment graph must be acyclic.");
  }

  if (roots.length > 0) {
    const reachable = new Set();
    const stack = [roots[0].id];
    while (stack.length > 0) {
      const id = stack.pop();
      if (reachable.has(id)) continue;
      reachable.add(id);
      for (const childId of outgoingByJoint.get(id) ?? []) stack.push(childId);
    }
    if (reachable.size !== jointById.size) {
      add("DISCONNECTED_GRAPH", "$.segments", "All joints must be reachable from the root.");
    }
  }

  const constrainedOutgoingSegments = new Set();
  for (let i = 0; i < constraints.length; i += 1) {
    const constraint = constraints[i];
    const path = "$.constraints[" + i + "]";
    const id = requireId(constraint, path);
    registerId(id, path, "constraints", new Map());
    if (!isRecord(constraint)) continue;
    if (isNonEmptyString(constraint.outgoingSegmentId)) {
      if (constrainedOutgoingSegments.has(constraint.outgoingSegmentId)) {
        add("DUPLICATE_OUTGOING_CONSTRAINT", path + ".outgoingSegmentId",
          "Only one constraint may control an outgoing segment.");
      }
      constrainedOutgoingSegments.add(constraint.outgoingSegmentId);
    }
    if (!isNonEmptyString(constraint.pivotJointId) || !jointById.has(constraint.pivotJointId)) {
      add("UNKNOWN_CONSTRAINT_PIVOT", path + ".pivotJointId", "Constraint pivot must reference an existing joint.");
    }
    const incoming = segmentById.get(constraint.incomingSegmentId);
    const outgoing = segmentById.get(constraint.outgoingSegmentId);
    if (!incoming) {
      add("UNKNOWN_CONSTRAINT_SEGMENT", path + ".incomingSegmentId", "Incoming segment must reference an existing segment.");
    }
    if (!outgoing) {
      add("UNKNOWN_CONSTRAINT_SEGMENT", path + ".outgoingSegmentId", "Outgoing segment must reference an existing segment.");
    }
    if (incoming && outgoing && isNonEmptyString(constraint.pivotJointId)) {
      const incomingSegment = segments.find((item) => isRecord(item) && item.id === constraint.incomingSegmentId);
      const outgoingSegment = segments.find((item) => isRecord(item) && item.id === constraint.outgoingSegmentId);
      if (incomingSegment?.toJointId !== constraint.pivotJointId) {
        add("CONSTRAINT_INCOMING_MISMATCH", path + ".incomingSegmentId", "Incoming segment must end at the pivot joint.");
      }
      if (outgoingSegment?.fromJointId !== constraint.pivotJointId) {
        add("CONSTRAINT_OUTGOING_MISMATCH", path + ".outgoingSegmentId", "Outgoing segment must start at the pivot joint.");
      }
    }
    if (!CONSTRAINT_TYPES.has(constraint.type)) {
      add("INVALID_CONSTRAINT_TYPE", path + ".type", "Expected hinge, free, or fixed.");
    }
    const hasMin = constraint.minAngle !== undefined;
    const hasMax = constraint.maxAngle !== undefined;
    if (constraint.type === "hinge" && (!Number.isFinite(constraint.minAngle) || !Number.isFinite(constraint.maxAngle))) {
      add("INVALID_CONSTRAINT_RANGE", path, "Hinge constraints require finite minAngle and maxAngle.");
    } else if (hasMin !== hasMax || (hasMin && (!Number.isFinite(constraint.minAngle) || !Number.isFinite(constraint.maxAngle)))) {
      add("INVALID_CONSTRAINT_RANGE", path, "Constraint angle bounds must be provided together as finite numbers.");
    } else if (hasMin && constraint.minAngle > constraint.maxAngle) {
      add("INVALID_CONSTRAINT_RANGE", path, "minAngle cannot exceed maxAngle.");
    } else if (constraint.type === "free" && hasMin) {
      add("INVALID_CONSTRAINT_RANGE", path, "Free constraints cannot define angle bounds.");
    } else if (constraint.type === "fixed" && hasMin &&
        (constraint.minAngle !== 0 || constraint.maxAngle !== 0)) {
      add("INVALID_CONSTRAINT_RANGE", path, "Fixed constraints may only define the neutral 0..0 range.");
    }
    if (constraint.referenceFrame !== undefined && !REFERENCE_FRAMES.has(constraint.referenceFrame)) {
      add("INVALID_REFERENCE_FRAME", path + ".referenceFrame", "Expected the supported pose-xy reference frame.");
    }
    if (constraint.bendDirection !== undefined && !BEND_DIRECTIONS.has(constraint.bendDirection)) {
      add("INVALID_BEND_DIRECTION", path + ".bendDirection", "Expected positive or negative bend direction.");
    }
  }

  for (let i = 0; i < surfaces.length; i += 1) {
    const surface = surfaces[i];
    const path = "$.surfaces[" + i + "]";
    const id = requireId(surface, path);
    registerId(id, path, "surfaces", new Map());
    if (!isRecord(surface)) continue;
    if (surface.type !== "polygon") {
      add("INVALID_SURFACE_TYPE", path + ".type", "Only polygon surfaces are supported by schema version 1.");
    }
    if (!Array.isArray(surface.anchorJointIds) || surface.anchorJointIds.length < 3) {
      add("INVALID_SURFACE_ANCHORS", path + ".anchorJointIds", "A polygon requires at least three ordered joint anchors.");
    } else {
      const seenAnchors = new Set();
      for (let j = 0; j < surface.anchorJointIds.length; j += 1) {
        const anchorId = surface.anchorJointIds[j];
        if (!isNonEmptyString(anchorId) || !jointById.has(anchorId)) {
          add("UNKNOWN_SURFACE_ANCHOR", path + ".anchorJointIds[" + j + "]", "Surface anchor must reference an existing joint.");
        } else if (seenAnchors.has(anchorId)) {
          add("DUPLICATE_SURFACE_ANCHOR", path + ".anchorJointIds[" + j + "]", "Surface anchors must not repeat.");
        } else {
          seenAnchors.add(anchorId);
        }
      }
    }
    if (typeof surface.closed !== "boolean") {
      add("INVALID_SURFACE_CLOSURE", path + ".closed", "Surface closure must be explicit.");
    }
    if (surface.visualProfileId !== undefined && !isNonEmptyString(surface.visualProfileId)) {
      add("INVALID_OPTIONAL_STRING", path + ".visualProfileId", "Expected a non-empty string when provided.");
    }
  }

  const pairedJoints = new Set();
  const knownPairs = new Set();
  for (let i = 0; i < symmetryPairs.length; i += 1) {
    const pair = symmetryPairs[i];
    const path = "$.symmetryPairs[" + i + "]";
    if (!isRecord(pair)) {
      add("INVALID_SYMMETRY_PAIR", path, "Expected an object with aJointId and bJointId.");
      continue;
    }
    const a = pair.aJointId;
    const b = pair.bJointId;
    if (!isNonEmptyString(a) || !jointById.has(a)) {
      add("UNKNOWN_SYMMETRY_JOINT", path + ".aJointId", "Symmetry pair must reference an existing joint.");
    }
    if (!isNonEmptyString(b) || !jointById.has(b)) {
      add("UNKNOWN_SYMMETRY_JOINT", path + ".bJointId", "Symmetry pair must reference an existing joint.");
    }
    if (a === b && isNonEmptyString(a)) {
      add("SELF_SYMMETRY_PAIR", path, "A joint cannot be paired with itself.");
    }
    if (isNonEmptyString(a) && isNonEmptyString(b) && a !== b) {
      const key = [a, b].sort().join("\u0000");
      if (knownPairs.has(key)) {
        add("DUPLICATE_SYMMETRY_PAIR", path, "Symmetry pair is duplicated.");
      }
      knownPairs.add(key);
      for (const jointId of [a, b]) {
        if (pairedJoints.has(jointId)) {
          add("OVERLAPPING_SYMMETRY_PAIR", path, "A joint cannot belong to multiple symmetry pairs.");
        }
        pairedJoints.add(jointId);
      }
    }
  }

  return { valid: errors.length === 0, errors };
}

/**
 * Calculate the Euclidean length of a segment in a pose's 3D coordinates.
 * Missing Z coordinates are treated as zero. Invalid or missing endpoints
 * return null; coincident endpoints are valid and return zero.
 *
 * @param {object} pose
 * @param {object} segment
 * @returns {number | null}
 */
export function calculateSegmentGeometryLength(pose, segment) {
  if (!isRecord(pose) || !isRecord(pose.jointPositions) || !isRecord(segment)) return null;
  const from = pose.jointPositions[segment.fromJointId];
  const to = pose.jointPositions[segment.toJointId];
  const isPoint = (point) => isRecord(point) &&
    Number.isFinite(point.x) && Number.isFinite(point.y) &&
    (point.z === undefined || Number.isFinite(point.z));
  if (!isPoint(from) || !isPoint(to)) return null;
  const dz = (to.z ?? 0) - (from.z ?? 0);
  const length = Math.hypot(to.x - from.x, to.y - from.y, dz);
  return Number.isFinite(length) ? length : null;
}

/**
 * Validate an anatomy bundle and its cross-document references.
 * Visual profile payload fields are intentionally opaque until the renderer
 * contract is versioned; this validates registry shape, IDs and typed references.
 *
 * @param {{ anatomy: object, poses: object[], visualProfiles: object }} bundle
 * @returns {{ valid: boolean, errors: Array<{ code: string, path: string, message: string }> }}
 */
export function validateAnatomyBundle(bundle) {
  const errors = [];
  const add = (code, path, message) => errors.push({ code, path, message });
  if (!isRecord(bundle)) {
    return {
      valid: false,
      errors: [{ code: "INVALID_BUNDLE", path: "$", message: "Expected an anatomy bundle object." }],
    };
  }

  const anatomyResult = validateAnatomyDefinition(bundle.anatomy);
  for (const error of anatomyResult.errors) errors.push({ ...error, path: "$.anatomy" + error.path.slice(1) });
  if (!anatomyResult.valid) return { valid: false, errors };

  const anatomy = bundle.anatomy;
  if (!Array.isArray(bundle.poses) || bundle.poses.length === 0) {
    add("INVALID_POSE_COLLECTION", "$.poses", "Bundle must contain at least one pose.");
  }
  const poses = Array.isArray(bundle.poses) ? bundle.poses : [];
  const poseById = new Map();
  const knownJointIds = new Set(anatomy.joints.map((joint) => joint.id));
  for (let index = 0; index < poses.length; index += 1) {
    const pose = poses[index];
    const path = "$.poses[" + index + "]";
    if (!isRecord(pose)) {
      add("INVALID_POSE", path, "Pose must be an object.");
      continue;
    }
    if (!isNonEmptyString(pose.id)) {
      add("INVALID_POSE_ID", path + ".id", "Pose ID must be a non-empty string.");
    } else if (poseById.has(pose.id)) {
      add("DUPLICATE_POSE_ID", path + ".id", "Pose IDs must be unique within a bundle.");
    } else {
      poseById.set(pose.id, pose);
    }
    if (!isNonEmptyString(pose.label)) {
      add("INVALID_POSE_LABEL", path + ".label", "Pose label must be a non-empty string.");
    }
    if (pose.anatomyId !== anatomy.id) {
      add("POSE_ANATOMY_MISMATCH", path + ".anatomyId", "Pose must belong to the bundle anatomy.");
    }
    if (!isRecord(pose.jointPositions)) {
      add("INVALID_POSE_POSITIONS", path + ".jointPositions", "Pose jointPositions must be an object.");
      continue;
    }
    for (const joint of anatomy.joints) {
      const point = pose.jointPositions[joint.id];
      if (!isRecord(point) || !Number.isFinite(point.x) || !Number.isFinite(point.y) ||
          (point.z !== undefined && !Number.isFinite(point.z))) {
        add("INVALID_POSE_POINT", path + ".jointPositions." + joint.id,
          "Every anatomy joint requires finite x/y and optional finite z coordinates.");
      }
    }
    for (const [jointId, point] of Object.entries(pose.jointPositions)) {
      if (knownJointIds.has(jointId)) continue;
      if (!isRecord(point) || !Number.isFinite(point.x) || !Number.isFinite(point.y) ||
          (point.z !== undefined && !Number.isFinite(point.z))) {
        add("INVALID_EXTRA_POSE_POINT", path + ".jointPositions." + jointId,
          "Additional pose points must have finite x/y and optional finite z coordinates.");
      }
    }
  }
  if (isNonEmptyString(anatomy.referencePoseId) && !poseById.has(anatomy.referencePoseId)) {
    add("MISSING_REFERENCE_POSE", "$.anatomy.referencePoseId",
      "referencePoseId must resolve to a pose in this bundle.");
  }

  const registries = bundle.visualProfiles;
  if (!isRecord(registries)) {
    add("INVALID_VISUAL_REGISTRIES", "$.visualProfiles", "visualProfiles must contain typed profile registries.");
  }
  const profileCollections = ["joints", "segments", "surfaces"];
  const profileIds = Object.fromEntries(profileCollections.map((key) => [key, new Set()]));
  const globalProfileIds = new Set();
  for (const collection of profileCollections) {
    const path = "$.visualProfiles." + collection;
    if (!isRecord(registries) || !Array.isArray(registries[collection])) {
      add("INVALID_VISUAL_REGISTRY", path, "Visual profile registry must be an array.");
      continue;
    }
    for (let index = 0; index < registries[collection].length; index += 1) {
      const profile = registries[collection][index];
      const profilePath = path + "[" + index + "]";
      if (!isRecord(profile) || !isNonEmptyString(profile.id)) {
        add("INVALID_VISUAL_PROFILE", profilePath, "Visual profile must have a non-empty ID.");
        continue;
      }
      if (profileIds[collection].has(profile.id) || globalProfileIds.has(profile.id)) {
        add("DUPLICATE_VISUAL_PROFILE_ID", profilePath + ".id",
          "Visual profile IDs must be unique across all registries.");
      }
      profileIds[collection].add(profile.id);
      globalProfileIds.add(profile.id);
      const profileValidation = validateVisualProfile(profile, collection);
      for (const error of profileValidation.errors) {
        add(error.code, profilePath + error.path.slice(1), error.message);
      }
    }
  }

  const referenceSets = [
    ["joints", anatomy.joints, "$.anatomy.joints"],
    ["segments", anatomy.segments, "$.anatomy.segments"],
    ["surfaces", anatomy.surfaces, "$.anatomy.surfaces"],
  ];
  for (const [collection, definitions, path] of referenceSets) {
    definitions.forEach((definition, index) => {
      if (definition.visualProfileId !== undefined &&
          !profileIds[collection].has(definition.visualProfileId)) {
        add("UNKNOWN_VISUAL_PROFILE", path + "[" + index + "].visualProfileId",
          "Visual profile reference must resolve in the matching registry.");
      }
    });
  }

  return { valid: errors.length === 0, errors };
}

