import test from "node:test";
import assert from "node:assert/strict";
import { validateAnatomyDefinition } from "../anatomy-model.js";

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
