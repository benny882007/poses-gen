import test from "node:test";
import assert from "node:assert/strict";
import { calculateSegmentGeometryLength, validateAnatomyDefinition, validateAnatomyBundle } from "../anatomy-model.js";

function validAnatomy() {
  return {
    id: "test-rig",
    label: "Test rig",
    schemaVersion: 1,
    referencePoseId: "test-rig:reference",
    joints: [
      { id: "root", label: "Root", side: "center" },
      { id: "pivot", label: "Pivot", side: "center" },
      { id: "tip", label: "Tip", side: "left" },
      { id: "branch", label: "Branch", side: "right" },
    ],
    segments: [
      { id: "root-pivot", fromJointId: "root", toJointId: "pivot" },
      { id: "pivot-tip", fromJointId: "pivot", toJointId: "tip" },
      { id: "pivot-branch", fromJointId: "pivot", toJointId: "branch" },
    ],
    constraints: [
      {
        id: "pivot-tip-hinge",
        pivotJointId: "pivot",
        incomingSegmentId: "root-pivot",
        outgoingSegmentId: "pivot-tip",
        type: "hinge",
        minAngle: -30,
        maxAngle: 120,
      },
      {
        id: "pivot-branch-hinge",
        pivotJointId: "pivot",
        incomingSegmentId: "root-pivot",
        outgoingSegmentId: "pivot-branch",
        type: "hinge",
        minAngle: -10,
        maxAngle: 45,
      },
    ],
    surfaces: [{
      id: "membrane",
      type: "polygon",
      anchorJointIds: ["root", "tip", "branch"],
      closed: true,
    }],
    symmetryPairs: [{ aJointId: "tip", bJointId: "branch" }],
  };
}

test("valid AnatomyDefinition accepts branching and independent edge constraints", () => {
  const result = validateAnatomyDefinition(validAnatomy());
  assert.deepEqual(result, { valid: true, errors: [] });
});

test("validator requires an explicit reference pose ID", () => {
  const anatomy = validAnatomy();
  delete anatomy.referencePoseId;
  const missing = validateAnatomyDefinition(anatomy);
  assert.ok(missing.errors.some((error) => error.code === "INVALID_REFERENCE_POSE_ID"));

  anatomy.referencePoseId = "   ";
  const blank = validateAnatomyDefinition(anatomy);
  assert.ok(blank.errors.some((error) => error.code === "INVALID_REFERENCE_POSE_ID"));
});

test("validator rejects a non-object input without throwing", () => {
  for (const value of [null, undefined, [], "anatomy", 42]) {
    const result = validateAnatomyDefinition(value);
    assert.equal(result.valid, false);
    assert.equal(result.errors[0].code, "INVALID_ANATOMY");
  }
});

test("validator reports invalid metadata and missing collections", () => {
  const result = validateAnatomyDefinition({ id: "", label: "", schemaVersion: 0 });
  const codes = result.errors.map((error) => error.code);
  assert.ok(codes.includes("INVALID_ID"));
  assert.ok(codes.includes("INVALID_LABEL"));
  assert.ok(codes.includes("INVALID_SCHEMA_VERSION"));
  assert.equal(codes.filter((code) => code === "INVALID_COLLECTION").length, 5);
});

test("validator rejects duplicate IDs and invalid segment endpoints", () => {
  const anatomy = validAnatomy();
  anatomy.segments[0].id = "pivot";
  anatomy.segments[1].fromJointId = "missing";
  const codes = validateAnatomyDefinition(anatomy).errors.map((error) => error.code);
  assert.ok(codes.includes("DUPLICATE_GLOBAL_ID"));
  assert.ok(codes.includes("UNKNOWN_SEGMENT_ENDPOINT"));
});

test("validator rejects multiple roots, missing incoming edges, and disconnected graphs", () => {
  const anatomy = validAnatomy();
  anatomy.joints.push({ id: "orphan", label: "Orphan" });
  const codes = validateAnatomyDefinition(anatomy).errors.map((error) => error.code);
  assert.ok(codes.includes("INVALID_ROOT_COUNT"));
  assert.ok(codes.includes("INVALID_SEGMENT_COUNT"));
  assert.ok(codes.includes("DISCONNECTED_GRAPH"));
});

test("validator rejects segment cycles", () => {
  const anatomy = validAnatomy();
  anatomy.segments.push({
    id: "tip-root",
    fromJointId: "tip",
    toJointId: "root",
  });
  const codes = validateAnatomyDefinition(anatomy).errors.map((error) => error.code);
  assert.ok(codes.includes("INVALID_SEGMENT_COUNT"));
  assert.ok(codes.includes("INVALID_ROOT_COUNT"));
  assert.ok(codes.includes("SEGMENT_CYCLE"));
});

test("validator checks constraint endpoints and finite ordered bounds", () => {
  const anatomy = validAnatomy();
  anatomy.constraints[0].incomingSegmentId = "pivot-tip";
  anatomy.constraints[1].minAngle = 90;
  anatomy.constraints[1].maxAngle = -90;
  const codes = validateAnatomyDefinition(anatomy).errors.map((error) => error.code);
  assert.ok(codes.includes("CONSTRAINT_INCOMING_MISMATCH"));
  assert.ok(codes.includes("INVALID_CONSTRAINT_RANGE"));
});

test("validator checks surface anchors, order, and explicit closure", () => {
  const anatomy = validAnatomy();
  anatomy.surfaces[0].anchorJointIds = ["root", "missing", "root"];
  delete anatomy.surfaces[0].closed;
  const codes = validateAnatomyDefinition(anatomy).errors.map((error) => error.code);
  assert.ok(codes.includes("UNKNOWN_SURFACE_ANCHOR"));
  assert.ok(codes.includes("DUPLICATE_SURFACE_ANCHOR"));
  assert.ok(codes.includes("INVALID_SURFACE_CLOSURE"));
});

test("validator rejects self, duplicate, and overlapping symmetry pairs", () => {
  const anatomy = validAnatomy();
  anatomy.symmetryPairs = [
    { aJointId: "tip", bJointId: "tip" },
    { aJointId: "tip", bJointId: "branch" },
    { aJointId: "branch", bJointId: "tip" },
    { aJointId: "root", bJointId: "tip" },
  ];
  const codes = validateAnatomyDefinition(anatomy).errors.map((error) => error.code);
  assert.ok(codes.includes("SELF_SYMMETRY_PAIR"));
  assert.ok(codes.includes("DUPLICATE_SYMMETRY_PAIR"));
  assert.ok(codes.includes("OVERLAPPING_SYMMETRY_PAIR"));
});

test("validator does not mutate valid or invalid input", () => {
  const anatomy = validAnatomy();
  const before = JSON.stringify(anatomy);
  validateAnatomyDefinition(anatomy);
  assert.equal(JSON.stringify(anatomy), before);
  Object.freeze(anatomy);
  Object.freeze(anatomy.joints);
  Object.freeze(anatomy.segments);
  assert.equal(validateAnatomyDefinition(anatomy).valid, true);
});

test("validator detects a disconnected cycle even when the main tree has one root", () => {
  const anatomy = validAnatomy();
  anatomy.joints.push(
    { id: "island-a", label: "Island A" },
    { id: "island-b", label: "Island B" },
  );
  anatomy.segments.push(
    { id: "island-ab", fromJointId: "island-a", toJointId: "island-b" },
    { id: "island-ba", fromJointId: "island-b", toJointId: "island-a" },
  );
  const codes = validateAnatomyDefinition(anatomy).errors.map((error) => error.code);
  assert.ok(codes.includes("SEGMENT_CYCLE"));
  assert.ok(codes.includes("DISCONNECTED_GRAPH"));
});

test("validator rejects invalid optional anatomy fields and segment lengths", () => {
  const anatomy = validAnatomy();
  anatomy.joints[1].side = "middle";
  anatomy.segments[0].length = Infinity;
  anatomy.segments[1].role = "";
  anatomy.constraints[0].type = "ball";
  const codes = validateAnatomyDefinition(anatomy).errors.map((error) => error.code);
  assert.ok(codes.includes("INVALID_SIDE"));
  assert.ok(codes.includes("INVALID_SEGMENT_LENGTH"));
  assert.ok(codes.includes("INVALID_OPTIONAL_STRING"));
  assert.ok(codes.includes("INVALID_CONSTRAINT_TYPE"));
});

test("validator handles deep joint chains without recursive stack growth", () => {
  const count = 20000;
  const joints = Array.from({ length: count }, (_, index) => ({
    id: "joint-" + index,
    label: "Joint " + index,
  }));
  const segments = Array.from({ length: count - 1 }, (_, index) => ({
    id: "segment-" + index,
    fromJointId: "joint-" + index,
    toJointId: "joint-" + (index + 1),
  }));
  const result = validateAnatomyDefinition({
    id: "deep-rig",
    label: "Deep rig",
    schemaVersion: 1,
    referencePoseId: "deep-rig:reference",
    joints,
    segments,
    constraints: [],
    surfaces: [],
    symmetryPairs: [],
  });
  assert.deepEqual(result, { valid: true, errors: [] });
});

test("validator enforces closed constraint reference-frame and bend-direction enums", () => {
  const anatomy = validAnatomy();
  anatomy.constraints[0].referenceFrame = "world";
  anatomy.constraints[1].bendDirection = "clockwise";
  const invalidCodes = validateAnatomyDefinition(anatomy).errors.map((error) => error.code);
  assert.ok(invalidCodes.includes("INVALID_REFERENCE_FRAME"));
  assert.ok(invalidCodes.includes("INVALID_BEND_DIRECTION"));

  anatomy.constraints[0].referenceFrame = "pose-xy";
  anatomy.constraints[1].bendDirection = "negative";
  assert.equal(validateAnatomyDefinition(anatomy).valid, true);
});


function validBundle() {
  const anatomy = validAnatomy();
  return {
    anatomy,
    poses: [{
      id: anatomy.referencePoseId,
      label: "Reference",
      anatomyId: anatomy.id,
      jointPositions: {
        root: { x: 0.5, y: 0.5, z: 0 },
        pivot: { x: 0.5, y: 0.4, z: 0 },
        tip: { x: 0.4, y: 0.3, z: 0 },
        branch: { x: 0.6, y: 0.3, z: 0 },
        extension: { x: 0.7, y: 0.4, z: 0, metadata: { retained: true } },
      },
    }],
    visualProfiles: {
      joints: [{ id: "joint-marker", kind: "head", radius: 0.02, radiusScale: 2.4, color: "#c9957a" }],
      segments: [{ id: "segment-line", kind: "arm", thickness: 0.01, colorStart: "#f0cbb8", colorEnd: "#c4927c" }],
      surfaces: [{ id: "surface-fill", fill: "rgba(150, 130, 200, 0.35)", stroke: "rgba(210, 200, 240, 0.7)", strokeWidthScale: 0.003, minimumStrokeWidth: 1 }],
    },
  };
}

test("schema v1 validator rejects unsupported future schema versions", () => {
  const anatomy = validAnatomy();
  anatomy.schemaVersion = 2;
  const result = validateAnatomyDefinition(anatomy);
  assert.ok(result.errors.some((error) => error.code === "UNSUPPORTED_SCHEMA_VERSION"));
});

test("free and fixed constraints accept only ranges implemented by the solver", () => {
  const anatomy = validAnatomy();
  const free = anatomy.constraints[0];
  free.type = "free";
  delete free.minAngle;
  delete free.maxAngle;
  assert.equal(validateAnatomyDefinition(anatomy).valid, true);

  free.minAngle = -10;
  free.maxAngle = 10;
  assert.ok(validateAnatomyDefinition(anatomy).errors.some(
    (error) => error.code === "INVALID_CONSTRAINT_RANGE",
  ));
  delete free.minAngle;
  delete free.maxAngle;

  const fixed = anatomy.constraints[1];
  fixed.type = "fixed";
  fixed.minAngle = 0;
  fixed.maxAngle = 0;
  assert.equal(validateAnatomyDefinition(anatomy).valid, true);
  fixed.minAngle = -1;
  assert.ok(validateAnatomyDefinition(anatomy).errors.some(
    (error) => error.code === "INVALID_CONSTRAINT_RANGE",
  ));
});

test("validator rejects multiple constraints controlling one outgoing segment", () => {
  const anatomy = validAnatomy();
  anatomy.constraints.push({
    ...anatomy.constraints[0],
    id: "duplicate-control",
    minAngle: -5,
    maxAngle: 5,
  });
  const result = validateAnatomyDefinition(anatomy);
  assert.ok(result.errors.some((error) => error.code === "DUPLICATE_OUTGOING_CONSTRAINT"));
});

test("segment geometry length handles 2D, 3D, missing Z, zero length and invalid endpoints", () => {
  const pose = {
    jointPositions: {
      a: { x: 0, y: 0 },
      b: { x: 3, y: 4 },
      c: { x: 3, y: 4, z: 12 },
      d: { x: 0, y: 0, z: 12 },
      e: { x: 0, y: 0, z: 0 },
      invalid: { x: Infinity, y: 0 },
    },
  };
  assert.equal(calculateSegmentGeometryLength(pose, { fromJointId: "a", toJointId: "b" }), 5);
  assert.equal(calculateSegmentGeometryLength(pose, { fromJointId: "a", toJointId: "c" }), 13);
  assert.equal(calculateSegmentGeometryLength(pose, { fromJointId: "d", toJointId: "b" }), 13);
  assert.equal(calculateSegmentGeometryLength(pose, { fromJointId: "a", toJointId: "e" }), 0);
  assert.equal(calculateSegmentGeometryLength(pose, { fromJointId: "a", toJointId: "missing" }), null);
  assert.equal(calculateSegmentGeometryLength(pose, { fromJointId: "a", toJointId: "invalid" }), null);
  assert.equal(calculateSegmentGeometryLength(null, { fromJointId: "a", toJointId: "b" }), null);
});

test("bundle validator permits coincident pose points without silently rewriting them", () => {
  const bundle = validBundle();
  bundle.poses[0].jointPositions.pivot = { ...bundle.poses[0].jointPositions.root };
  assert.deepEqual(validateAnatomyBundle(bundle), { valid: true, errors: [] });
});

test("bundle validator resolves reference pose and typed visual profile references", () => {
  const bundle = validBundle();
  bundle.anatomy.joints[0].visualProfileId = "joint-marker";
  bundle.anatomy.segments[0].visualProfileId = "segment-line";
  bundle.anatomy.surfaces[0].visualProfileId = "surface-fill";
  assert.deepEqual(validateAnatomyBundle(bundle), { valid: true, errors: [] });
});

test("bundle validator rejects missing reference pose and foreign pose ownership", () => {
  const bundle = validBundle();
  bundle.anatomy.referencePoseId = "missing-pose";
  bundle.poses[0].anatomyId = "another-anatomy";
  const codes = validateAnatomyBundle(bundle).errors.map((error) => error.code);
  assert.ok(codes.includes("MISSING_REFERENCE_POSE"));
  assert.ok(codes.includes("POSE_ANATOMY_MISMATCH"));
});

test("bundle validator rejects malformed, incomplete and duplicate pose records", () => {
  const bundle = validBundle();
  bundle.poses.push(structuredClone(bundle.poses[0]));
  bundle.poses[0].jointPositions.tip.x = Infinity;
  bundle.poses[0].jointPositions.extension = { x: 0, y: NaN };
  const codes = validateAnatomyBundle(bundle).errors.map((error) => error.code);
  assert.ok(codes.includes("DUPLICATE_POSE_ID"));
  assert.ok(codes.includes("INVALID_POSE_POINT"));
  assert.ok(codes.includes("INVALID_EXTRA_POSE_POINT"));
});

test("bundle validator requires typed profile registries and unique resolvable references", () => {
  const bundle = validBundle();
  bundle.anatomy.joints[0].visualProfileId = "segment-line";
  bundle.visualProfiles.joints.push({ id: "duplicate-joint-profile" }, { id: "joint-marker" });
  const codes = validateAnatomyBundle(bundle).errors.map((error) => error.code);
  assert.ok(codes.includes("DUPLICATE_VISUAL_PROFILE_ID"));
  assert.ok(codes.includes("UNKNOWN_VISUAL_PROFILE"));
});

test("bundle validator accepts finite coordinates outside the canvas range", () => {
  const bundle = validBundle();
  bundle.poses[0].jointPositions.tip = { x: -0.15, y: 1.12, z: -0.4 };
  assert.deepEqual(validateAnatomyBundle(bundle), { valid: true, errors: [] });
});

test("bundle validator is pure and does not discard extra pose point metadata", () => {
  const bundle = validBundle();
  const before = JSON.stringify(bundle);
  assert.equal(validateAnatomyBundle(bundle).valid, true);
  assert.equal(JSON.stringify(bundle), before);
  assert.deepEqual(bundle.poses[0].jointPositions.extension.metadata, { retained: true });
});


test("renderer v1 accepts CSS rgba alpha values written as decimal one", () => {
  const bundle = validBundle();
  bundle.visualProfiles.surfaces[0].fill = "rgba(10, 20, 30, 1.0)";
  bundle.visualProfiles.surfaces[0].stroke = "rgba(10, 20, 30, 0.0)";
  assert.deepEqual(validateAnatomyBundle(bundle), { valid: true, errors: [] });
});

test("renderer v1 visual profiles accept the documented joint, segment, and surface contracts", () => {
  const bundle = validBundle();
  assert.deepEqual(validateAnatomyBundle(bundle), { valid: true, errors: [] });
});

test("renderer v1 visual profiles reject invalid colors, dimensions, and semantic kinds", () => {
  const bundle = validBundle();
  bundle.visualProfiles.joints[0].radius = 0;
  bundle.visualProfiles.joints[0].color = "url(javascript:alert(1))";
  bundle.visualProfiles.joints[0].kind = "unknown";
  bundle.visualProfiles.segments[0].thickness = -0.1;
  bundle.visualProfiles.segments[0].colorStart = "#12";
  bundle.visualProfiles.surfaces[0].strokeWidthScale = Infinity;
  bundle.visualProfiles.surfaces[0].minimumStrokeWidth = -1;
  const errors = validateAnatomyBundle(bundle).errors;
  const codes = errors.map((error) => error.code);
  assert.ok(codes.includes("INVALID_VISUAL_PROFILE_NUMBER"));
  assert.ok(codes.includes("INVALID_VISUAL_PROFILE_COLOR"));
  assert.ok(codes.includes("INVALID_VISUAL_PROFILE_KIND"));
  assert.ok(errors.some((error) => error.path === "$.visualProfiles.joints[0].color"));
});

test("renderer v1 visual profiles preserve unknown extension metadata", () => {
  const bundle = validBundle();
  bundle.visualProfiles.joints[0].extension = { vendor: "future", value: 7 };
  assert.deepEqual(validateAnatomyBundle(bundle), { valid: true, errors: [] });
  assert.deepEqual(bundle.visualProfiles.joints[0].extension, { vendor: "future", value: 7 });
});
