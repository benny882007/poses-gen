import { KIND_COLOR } from "./model-data.js";
import { validateAnatomyDefinition } from "./anatomy-model.js";

const SPECIAL_SYMMETRY_PAIRS = [
  ["frHip", "flHip"],
  ["frKnee", "flKnee"],
  ["frHoof", "flHoof"],
  ["rrHip", "rlHip"],
  ["rrKnee", "rlKnee"],
  ["rrHock", "rlHock"],
  ["rrHoof", "rlHoof"],
  ["finL", "finR"],
];

const DEFAULT_EPSILON = 1e-8;
const SURFACE_STYLE = Object.freeze({
  fill: "rgba(150, 130, 200, 0.35)",
  stroke: "rgba(210, 200, 240, 0.7)",
  strokeWidthScale: 0.003,
  minimumStrokeWidth: 1,
});

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function fail(code, path, message) {
  return { code, path, message };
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

function clonePoint(point) {
  return cloneValue(point);
}

function copyUnknownFields(record, knownFields) {
  const known = new Set(knownFields);
  const extras = {};
  for (const [key, value] of Object.entries(record)) {
    if (known.has(key)) continue;
    Object.defineProperty(extras, key, {
      value: cloneValue(value),
      enumerable: true,
      configurable: true,
      writable: true,
    });
  }
  return extras;
}

function collectLegacyExtras(species) {
  const jointFields = ["id", "label", "parent", "kind", "thick", "restAngle"];
  const presetFields = ["id", "label", "pose"];
  return {
    species: copyUnknownFields(species, ["id", "label", "joints", "presets", "membranes"]),
    joints: Object.fromEntries(species.joints.flatMap((joint) => {
      const extras = copyUnknownFields(joint, jointFields);
      return Object.keys(extras).length ? [[joint.id, extras]] : [];
    })),
    presets: Object.fromEntries(species.presets.flatMap((preset) => {
      const extras = copyUnknownFields(preset, presetFields);
      return Object.keys(extras).length ? [[preset.id, extras]] : [];
    })),
  };
}

function symmetryPairsFor(joints) {
  const ids = new Set(joints.map((joint) => joint.id));
  const pairs = [];
  const paired = new Set();

  const addPair = (aJointId, bJointId) => {
    if (!ids.has(aJointId) || !ids.has(bJointId) || paired.has(aJointId) || paired.has(bJointId)) return;
    pairs.push({ aJointId, bJointId });
    paired.add(aJointId);
    paired.add(bJointId);
  };

  for (const joint of joints) {
    if (!joint.id.startsWith("r")) continue;
    addPair(joint.id, "l" + joint.id.slice(1));
  }
  for (const [a, b] of SPECIAL_SYMMETRY_PAIRS) addPair(a, b);
  return pairs;
}

function validateLegacySpecies(species) {
  const errors = [];
  if (!isRecord(species)) {
    return [fail("INVALID_LEGACY_SPECIES", "$", "Expected a legacy species object.")];
  }
  if (typeof species.id !== "string" || !species.id.trim()) {
    errors.push(fail("INVALID_LEGACY_ID", "$.id", "Species ID must be a non-empty string."));
  }
  if (typeof species.label !== "string" || !species.label.trim()) {
    errors.push(fail("INVALID_LEGACY_LABEL", "$.label", "Species label must be a non-empty string."));
  }
  if (!Array.isArray(species.joints) || species.joints.length === 0) {
    errors.push(fail("INVALID_LEGACY_JOINTS", "$.joints", "Species must contain joints."));
  }
  if (!Array.isArray(species.presets) || species.presets.length === 0) {
    errors.push(fail("MISSING_REFERENCE_PRESET", "$.presets", "Species must contain at least one preset."));
  }
  if (!Array.isArray(species.membranes)) {
    errors.push(fail("INVALID_LEGACY_MEMBRANES", "$.membranes", "Membranes must be an array."));
  }
  if (errors.length) return errors;

  const ids = new Set();
  for (let index = 0; index < species.joints.length; index += 1) {
    const joint = species.joints[index];
    const path = "$.joints[" + index + "]";
    if (!isRecord(joint) || typeof joint.id !== "string" || !joint.id.trim()) {
      errors.push(fail("INVALID_LEGACY_JOINT", path, "Joint must have a non-empty ID."));
      continue;
    }
    if (ids.has(joint.id)) errors.push(fail("DUPLICATE_LEGACY_JOINT", path + ".id", "Joint IDs must be unique."));
    ids.add(joint.id);
    if (typeof joint.label !== "string" || !joint.label.trim()) {
      errors.push(fail("INVALID_LEGACY_JOINT_LABEL", path + ".label", "Joint label must be non-empty."));
    }
    if (joint.parent != null && !species.joints.some((candidate) => candidate?.id === joint.parent)) {
      errors.push(fail("UNKNOWN_LEGACY_PARENT", path + ".parent", "Parent must reference an existing joint."));
    }
    if (joint.parent === joint.id) {
      errors.push(fail("SELF_LEGACY_PARENT", path + ".parent", "A joint cannot parent itself."));
    }
    if (!Number.isFinite(joint.thick) || joint.thick <= 0) {
      errors.push(fail("INVALID_LEGACY_THICKNESS", path + ".thick", "Joint thickness must be positive and finite."));
    }
    if (joint.flex != null && (!Number.isFinite(joint.flex) || joint.flex < 0)) {
      errors.push(fail("INVALID_LEGACY_FLEXION", path + ".flex", "Flexion limit must be finite and non-negative when provided."));
    }
    if (joint.hyperext != null && (!Number.isFinite(joint.hyperext) || joint.hyperext < 0)) {
      errors.push(fail("INVALID_LEGACY_HYPEREXTENSION", path + ".hyperext", "Hyperextension limit must be finite and non-negative when provided."));
    }
    if (joint.bendSign != null && joint.bendSign !== -1 && joint.bendSign !== 1) {
      errors.push(fail("INVALID_LEGACY_BEND_SIGN", path + ".bendSign", "Bend direction must be -1 or 1 when provided."));
    }
    if (!Array.isArray(KIND_COLOR[joint.kind])) {
      errors.push(fail("UNKNOWN_LEGACY_KIND", path + ".kind", "Joint kind must have a registered color palette."));
    }
  }

  const roots = species.joints.filter((joint) => isRecord(joint) && joint.parent == null);
  if (roots.length !== 1) {
    errors.push(fail("INVALID_LEGACY_ROOT_COUNT", "$.joints", "Legacy species must have exactly one root."));
  }
  for (let index = 0; index < species.membranes.length; index += 1) {
    const anchors = species.membranes[index];
    if (!Array.isArray(anchors) || anchors.length < 3 || anchors.some((id) => !ids.has(id))) {
      errors.push(fail("INVALID_LEGACY_MEMBRANE", "$.membranes[" + index + "]", "Membrane must contain at least three existing joint IDs."));
    }
  }

  const presetIds = new Set();
  for (let index = 0; index < species.presets.length; index += 1) {
    const preset = species.presets[index];
    const path = "$.presets[" + index + "]";
    if (!isRecord(preset) || typeof preset.id !== "string" || !preset.id.trim()) {
      errors.push(fail("INVALID_LEGACY_PRESET", path, "Preset must have a non-empty ID."));
      continue;
    }
    if (presetIds.has(preset.id)) {
      errors.push(fail("DUPLICATE_LEGACY_PRESET", path + ".id", "Preset IDs must be unique within a species."));
    }
    presetIds.add(preset.id);
    if (typeof preset.label !== "string" || !preset.label.trim()) {
      errors.push(fail("INVALID_LEGACY_PRESET_LABEL", path + ".label", "Preset label must be a non-empty string."));
    }
    if (!isRecord(preset.pose)) {
      errors.push(fail("INVALID_LEGACY_POSE", path + ".pose", "Preset pose must be an object."));
      continue;
    }
    for (const joint of species.joints) {
      const point = preset.pose[joint.id];
      if (!isRecord(point) || !Number.isFinite(point.x) || !Number.isFinite(point.y) ||
          (point.z !== undefined && !Number.isFinite(point.z))) {
        errors.push(fail("MISSING_OR_INVALID_POSE_POINT", path + ".pose." + joint.id, "Every legacy joint needs finite x/y and optional finite z coordinates."));
      }
    }
    const knownJointIds = new Set(species.joints.map((joint) => joint.id));
    for (const [jointId, point] of Object.entries(preset.pose)) {
      if (knownJointIds.has(jointId)) continue;
      if (!isRecord(point) || !Number.isFinite(point.x) || !Number.isFinite(point.y) ||
          (point.z !== undefined && !Number.isFinite(point.z))) {
        errors.push(fail("INVALID_EXTRA_POSE_POINT", path + ".pose." + jointId, "Extra pose points must preserve finite x/y and optional finite z coordinates."));
      }
    }
  }

  return errors;
}

function referenceWarnings(species, preset) {
  const byId = new Map(species.joints.map((joint) => [joint.id, joint]));
  const warnings = [];
  for (const child of species.joints) {
    const pivot = byId.get(child.parent);
    if (!pivot?.parent) continue;
    const grandparentPoint = preset.pose[pivot.parent];
    const pivotPoint = preset.pose[pivot.id];
    const childPoint = preset.pose[child.id];
    const incomingLength = Math.hypot(
      pivotPoint.x - grandparentPoint.x,
      pivotPoint.y - grandparentPoint.y,
    );
    const outgoingLength = Math.hypot(
      childPoint.x - pivotPoint.x,
      childPoint.y - pivotPoint.y,
    );
    if (incomingLength <= DEFAULT_EPSILON || outgoingLength <= DEFAULT_EPSILON) {
      warnings.push({
        code: "UNDEFINED_REFERENCE_ANGLE",
        jointId: child.id,
        direction: incomingLength <= DEFAULT_EPSILON && outgoingLength <= DEFAULT_EPSILON
          ? "incoming-and-outgoing"
          : incomingLength <= DEFAULT_EPSILON ? "incoming" : "outgoing",
        message: "Reference hinge angle is undefined in the legacy XY projection.",
      });
    }
  }
  return warnings;
}

/**
 * Convert one legacy SPECIES entry into an isolated AnatomyDefinition bundle.
 * The function never mutates its input and does not change the editor runtime.
 */
export function convertLegacySpecies(species) {
  const errors = validateLegacySpecies(species);
  if (errors.length) return { valid: false, anatomy: null, poses: [], visualProfiles: null, warnings: [], errors };

  const joints = species.joints.map((joint) => ({
    id: joint.id,
    label: joint.label,
    visualProfileId: "visual:joint:" + joint.id,
  }));
  const segments = species.joints
    .filter((joint) => joint.parent != null)
    .map((joint) => ({
      id: "segment:" + joint.id,
      fromJointId: joint.parent,
      toJointId: joint.id,
      visualProfileId: "visual:segment:" + joint.id,
    }));

  const segmentIdForJoint = (jointId) => "segment:" + jointId;
  const constraints = [];
  const byId = new Map(species.joints.map((joint) => [joint.id, joint]));
  for (const child of species.joints) {
    const pivot = byId.get(child.parent);
    if (!pivot?.parent) continue;
    constraints.push({
      id: "constraint:" + child.id,
      pivotJointId: pivot.id,
      incomingSegmentId: segmentIdForJoint(pivot.id),
      outgoingSegmentId: segmentIdForJoint(child.id),
      type: "hinge",
      referenceFrame: "pose-xy",
      minAngle: -(child.hyperext ?? 0),
      maxAngle: child.flex ?? 180,
      bendDirection: child.bendSign === -1 ? "negative" : "positive",
    });
  }

  const surfaces = species.membranes.map((anchorJointIds, index) => ({
    id: "surface:membrane:" + index,
    type: "polygon",
    anchorJointIds: [...anchorJointIds],
    closed: true,
    visualProfileId: "visual:surface:membrane:" + index,
  }));

  const poses = species.presets.map((preset) => ({
    id: "pose:" + species.id + ":" + preset.id,
    label: preset.label,
    anatomyId: species.id,
    jointPositions: Object.fromEntries(
      Object.entries(preset.pose).map(([id, point]) => [id, clonePoint(point)]),
    ),
  }));

  const anatomy = {
    id: species.id,
    label: species.label,
    schemaVersion: 1,
    referencePoseId: poses[0].id,
    joints,
    segments,
    constraints,
    surfaces,
    symmetryPairs: symmetryPairsFor(species.joints),
  };

  const visualProfiles = {
    joints: species.joints.map((joint) => ({
      id: "visual:joint:" + joint.id,
      kind: joint.kind,
      radius: joint.thick,
      radiusScale: joint.kind === "head" ? 2.4 : 0.95,
      color: KIND_COLOR[joint.kind][1],
    })),
    segments: species.joints
      .filter((joint) => joint.parent != null)
      .map((joint) => ({
        id: "visual:segment:" + joint.id,
        kind: joint.kind,
        thickness: joint.thick,
        colorStart: KIND_COLOR[joint.kind][0],
        colorEnd: KIND_COLOR[joint.kind][1],
      })),
    surfaces: surfaces.map((surface) => ({
      id: surface.visualProfileId,
      ...SURFACE_STYLE,
    })),
  };

  const anatomyValidation = validateAnatomyDefinition(anatomy);
  if (!anatomyValidation.valid) {
    return {
      valid: false,
      anatomy,
      poses,
      visualProfiles,
      warnings: [],
      errors: anatomyValidation.errors,
    };
  }

  const profileIds = new Set([
    ...visualProfiles.joints.map((profile) => profile.id),
    ...visualProfiles.segments.map((profile) => profile.id),
    ...visualProfiles.surfaces.map((profile) => profile.id),
  ]);
  const profileReferences = [
    ...anatomy.joints.map((joint) => joint.visualProfileId),
    ...anatomy.segments.map((segment) => segment.visualProfileId),
    ...anatomy.surfaces.map((surface) => surface.visualProfileId),
  ];
  if (profileReferences.some((id) => !profileIds.has(id))) {
    return {
      valid: false,
      anatomy,
      poses,
      visualProfiles,
      warnings: [],
      errors: [fail("UNKNOWN_VISUAL_PROFILE", "$.visualProfiles", "Every anatomy visualProfileId must resolve in the bundle registry.")],
    };
  }

  const warnings = referenceWarnings(species, species.presets[0]);
  const legacyExtras = collectLegacyExtras(species);
  return { valid: true, anatomy, poses, visualProfiles, legacyExtras, warnings, errors: [] };
}
