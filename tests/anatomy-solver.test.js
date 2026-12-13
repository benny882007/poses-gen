import test from "node:test";
import assert from "node:assert/strict";
import { tryDragAnatomyJoint } from "../anatomy-solver.js";
import { SPECIES } from "../model-data.js";
import { convertLegacySpecies } from "../legacy-anatomy-converter.js";
import { dragJoint, poseRestAngles, restLengths, rotatePose3D, tryDragJoint } from "../model-lib.js";

function fixture(options = {}) {
  const anatomy = {
    id: "test-rig",
    label: "Test rig",
    schemaVersion: 1,
    referencePoseId: "test-rest",
    joints: [
      { id: "root", label: "Root" },
      { id: "pivot", label: "Pivot" },
      { id: "arm", label: "Arm" },
      { id: "hand", label: "Hand" },
      { id: "leg", label: "Leg" },
    ],
    segments: [
      { id: "root-pivot", fromJointId: "root", toJointId: "pivot" },
      { id: "pivot-arm", fromJointId: "pivot", toJointId: "arm" },
      { id: "arm-hand", fromJointId: "arm", toJointId: "hand" },
      { id: "pivot-leg", fromJointId: "pivot", toJointId: "leg" },
    ],
    constraints: [
      {
        id: "arm-hinge",
        pivotJointId: "pivot",
        incomingSegmentId: "root-pivot",
        outgoingSegmentId: "pivot-arm",
        type: "hinge",
        minAngle: -10,
        maxAngle: 20,
        referenceFrame: "pose-xy",
        bendDirection: "positive",
      },
      {
        id: "leg-hinge",
        pivotJointId: "pivot",
        incomingSegmentId: "root-pivot",
        outgoingSegmentId: "pivot-leg",
        type: "hinge",
        minAngle: -30,
        maxAngle: 30,
        referenceFrame: "pose-xy",
        bendDirection: "positive",
      },
    ],
    surfaces: [],
    symmetryPairs: [],
  };
  if (options.constraint) anatomy.constraints[0] = { ...anatomy.constraints[0], ...options.constraint };
  const referencePose = {
    id: "test-rest",
    anatomyId: "test-rig",
    label: "Rest",
    jointPositions: {
      root: { x: 0.2, y: 0.5, z: 0 },
      pivot: { x: 0.4, y: 0.5, z: 0 },
      arm: { x: 0.6, y: 0.5, z: 0 },
      hand: { x: 0.75, y: 0.5, z: 0 },
      leg: { x: 0.4, y: 0.7, z: 0 },
    },
  };
  const currentPose = structuredClone(referencePose);
  currentPose.id = "test-current";
  if (options.currentPose) currentPose.jointPositions = options.currentPose;
  return { anatomy, referencePose, currentPose };
}

function angleFrom(pivot, point) {
  return Math.atan2(point.y - pivot.y, point.x - pivot.x) * 180 / Math.PI;
}

function segmentLength(points, jointId, parentId) {
  const point = points[jointId];
  const parent = points[parentId];
  return Math.hypot(
    point.x - parent.x,
    point.y - parent.y,
    (point.z ?? 0) - (parent.z ?? 0),
  );
}

function assertLegacyBoundaryShortensIncomingBone(species, beforePose, legacyPose, jointId) {
  const parentId = species.joints.find((joint) => joint.id === jointId)?.parent;
  assert.ok(parentId, "boundary regression must involve a non-root joint");
  const before = segmentLength(beforePose, jointId, parentId);
  const after = segmentLength(legacyPose, jointId, parentId);
  assert.ok(after < before - 1e-8,
    species.id + "/" + jointId + " must expose legacy incoming-bone shortening: " +
    before + " -> " + after);
}

test("boundary clipping rejects a non-root drag instead of shortening its incoming bone", () => {
  const { anatomy, referencePose, currentPose } = fixture();
  const points = currentPose.jointPositions;
  points.root = { x: 0.2, y: 0.5, z: 0 };
  points.pivot = { x: 0.4, y: 0.5, z: 0 };
  points.arm = { x: 0.4, y: 0.7, z: 0 };
  points.hand = { x: 0.95, y: 0.7, z: 0 };
  points.leg = { x: 0.4, y: 0.8, z: 0 };
  const species = {
    id: "boundary-fixture",
    joints: [
      { id: "root" },
      { id: "pivot", parent: "root" },
      { id: "arm", parent: "pivot" },
      { id: "hand", parent: "arm" },
      { id: "leg", parent: "pivot" },
    ],
  };
  const targetAngle = 30 * Math.PI / 180;
  const targetX = points.pivot.x + 0.2 * Math.cos(targetAngle);
  const targetY = points.pivot.y + 0.2 * Math.sin(targetAngle);
  const beforePoints = structuredClone(points);
  const beforeLength = segmentLength(points, "arm", "pivot");
  const legacy = tryDragJoint(
    species, points, "arm", targetX, targetY, false,
  );
  const current = tryDragAnatomyJoint(
    anatomy, referencePose, currentPose, "arm", targetX, targetY,
    { enforceConstraints: false },
  );

  assert.equal(legacy.status, "applied");
  assert.ok(segmentLength(legacy.pose, "arm", "pivot") < beforeLength - 1e-8);
  assert.equal(current.status, "rejected");
  assert.equal(current.error.code, "subtree-out-of-bounds");
  assert.strictEqual(current.pose, currentPose);
  assert.deepEqual(currentPose.jointPositions, beforePoints);
});

test("AnatomyDefinition solver applies a branch-local hinge limit", () => {
  const { anatomy, referencePose, currentPose } = fixture();
  const target = 80 * Math.PI / 180;
  const result = tryDragAnatomyJoint(
    anatomy, referencePose, currentPose, "arm",
    0.4 + 0.2 * Math.cos(target), 0.5 + 0.2 * Math.sin(target),
  );
  assert.equal(result.status, "applied");
  assert.ok(Math.abs(angleFrom(result.pose.jointPositions.pivot, result.pose.jointPositions.arm) - 20) < 1e-8);
  assert.deepEqual(result.pose.jointPositions.leg, currentPose.jointPositions.leg);
  assert.deepEqual(result.pose.jointPositions.hand, {
    ...currentPose.jointPositions.hand,
    x: currentPose.jointPositions.hand.x + result.pose.jointPositions.arm.x - currentPose.jointPositions.arm.x,
    y: currentPose.jointPositions.hand.y + result.pose.jointPositions.arm.y - currentPose.jointPositions.arm.y,
  });
  assert.equal(result.error, null);
});

test("hinge angle is measured relative to reference pose, not world zero", () => {
  const { anatomy, referencePose, currentPose } = fixture();
  const rest = referencePose.jointPositions;
  rest.arm = { x: 0.4, y: 0.7, z: 0 };
  currentPose.jointPositions.arm = { x: 0.4, y: 0.7, z: 0 };
  const target = 170 * Math.PI / 180;
  const result = tryDragAnatomyJoint(
    anatomy, referencePose, currentPose, "arm",
    0.4 + 0.2 * Math.cos(target), 0.5 + 0.2 * Math.sin(target),
  );
  assert.equal(result.status, "applied");
  assert.ok(Math.abs(angleFrom(result.pose.jointPositions.pivot, result.pose.jointPositions.arm) - 110) < 1e-8);
});

test("negative bend direction reverses the signed hinge range", () => {
  const { anatomy, referencePose, currentPose } = fixture({
    constraint: { bendDirection: "negative", minAngle: -20, maxAngle: 10 },
  });
  const target = 80 * Math.PI / 180;
  const result = tryDragAnatomyJoint(
    anatomy, referencePose, currentPose, "arm",
    0.4 + 0.2 * Math.cos(target), 0.5 + 0.2 * Math.sin(target),
  );
  assert.equal(result.status, "applied");
  assert.ok(Math.abs(angleFrom(result.pose.jointPositions.pivot, result.pose.jointPositions.arm) - 20) < 1e-8);
});

test("fixed constraint preserves the reference relative angle", () => {
  const { anatomy, referencePose, currentPose } = fixture({
    constraint: { type: "fixed", minAngle: undefined, maxAngle: undefined },
  });
  const target = 80 * Math.PI / 180;
  const result = tryDragAnatomyJoint(
    anatomy, referencePose, currentPose, "arm",
    0.4 + 0.2 * Math.cos(target), 0.5 + 0.2 * Math.sin(target),
  );
  assert.equal(result.status, "unchanged");
  assert.ok(Math.abs(angleFrom(result.pose.jointPositions.pivot, result.pose.jointPositions.arm)) < 1e-8);
});

test("free constraint leaves the target direction unconstrained", () => {
  const { anatomy, referencePose, currentPose } = fixture({
    constraint: { type: "free", minAngle: undefined, maxAngle: undefined },
  });
  const target = 80 * Math.PI / 180;
  const result = tryDragAnatomyJoint(
    anatomy, referencePose, currentPose, "arm",
    0.4 + 0.2 * Math.cos(target), 0.5 + 0.2 * Math.sin(target),
  );
  assert.equal(result.status, "applied");
  assert.ok(Math.abs(angleFrom(result.pose.jointPositions.pivot, result.pose.jointPositions.arm) - 80) < 1e-8);
});

test("constraints can be explicitly bypassed without mutating anatomy", () => {
  const { anatomy, referencePose, currentPose } = fixture();
  const target = 80 * Math.PI / 180;
  const result = tryDragAnatomyJoint(
    anatomy, referencePose, currentPose, "arm",
    0.4 + 0.2 * Math.cos(target), 0.5 + 0.2 * Math.sin(target),
    { enforceConstraints: false },
  );
  assert.equal(result.status, "applied");
  assert.ok(Math.abs(angleFrom(result.pose.jointPositions.pivot, result.pose.jointPositions.arm) - 80) < 1e-8);
});

test("segment length metadata does not override the current pose geometry", () => {
  const { anatomy, referencePose, currentPose } = fixture();
  anatomy.segments.find((segment) => segment.id === "pivot-arm").length = 0.9;

  const beforeLength = segmentLength(
    currentPose.jointPositions, "arm", "pivot",
  );
  assert.ok(Math.abs(beforeLength - 0.2) < 1e-12);

  const angle = 35 * Math.PI / 180;
  const result = tryDragAnatomyJoint(
    anatomy, referencePose, currentPose, "arm",
    0.4 + beforeLength * Math.cos(angle),
    0.5 + beforeLength * Math.sin(angle),
    { enforceConstraints: false },
  );

  assert.equal(result.status, "applied");
  const afterLength = segmentLength(
    result.pose.jointPositions, "arm", "pivot",
  );
  assert.ok(Math.abs(afterLength - beforeLength) < 1e-12);
  assert.notEqual(afterLength, anatomy.segments[1].length);
});

test("drag preserves 3D segment length, Z and descendant offsets", () => {
  const { anatomy, referencePose, currentPose } = fixture();
  const points = currentPose.jointPositions;
  points.arm.z = 0.1;
  points.hand.z = 0.1;
  points.hand.x = 0.75;
  points.hand.y = 0.5;
  const beforeLength = Math.hypot(
    points.arm.x - points.pivot.x,
    points.arm.y - points.pivot.y,
    points.arm.z - points.pivot.z,
  );
  const target = 60 * Math.PI / 180;
  const result = tryDragAnatomyJoint(
    anatomy, referencePose, currentPose, "arm",
    0.4 + 0.5 * Math.cos(target), 0.5 + 0.5 * Math.sin(target),
    { enforceConstraints: false },
  );
  assert.equal(result.status, "applied");
  const next = result.pose.jointPositions;
  const afterLength = Math.hypot(
    next.arm.x - next.pivot.x,
    next.arm.y - next.pivot.y,
    next.arm.z - next.pivot.z,
  );
  assert.ok(Math.abs(afterLength - beforeLength) < 1e-12);
  assert.equal(next.arm.z, points.arm.z);
  assert.ok(Math.abs((next.hand.x - next.arm.x) - (points.hand.x - points.arm.x)) < 1e-12);
  assert.ok(Math.abs((next.hand.y - next.arm.y) - (points.hand.y - points.arm.y)) < 1e-12);
});

test("root drag translates its complete subtree as one rigid group", () => {
  const { anatomy, referencePose, currentPose } = fixture();
  const result = tryDragAnatomyJoint(
    anatomy, referencePose, currentPose, "root", 0.3, 0.6,
  );
  assert.equal(result.status, "applied");
  for (const id of ["root", "pivot", "arm", "hand", "leg"]) {
    assert.ok(Math.abs(result.pose.jointPositions[id].x - currentPose.jointPositions[id].x - 0.1) < 1e-12);
    assert.ok(Math.abs(result.pose.jointPositions[id].y - currentPose.jointPositions[id].y - 0.1) < 1e-12);
  }
});

test("root drag clamps both axes while keeping every joint in bounds and all segments rigid", () => {
  const { anatomy, referencePose, currentPose } = fixture();
  const before = structuredClone(currentPose);
  const result = tryDragAnatomyJoint(
    anatomy, referencePose, currentPose, "root", 0.99, 0.99,
  );

  assert.equal(result.status, "applied");
  assert.deepEqual(currentPose, before, "root drag must not mutate its input pose");

  const beforePoints = before.jointPositions;
  const afterPoints = result.pose.jointPositions;
  const dx = afterPoints.root.x - beforePoints.root.x;
  const dy = afterPoints.root.y - beforePoints.root.y;
  assert.ok(dx > 0 && dx < 0.79, "x translation must be clamped by the rightmost descendant");
  assert.ok(dy > 0 && dy < 0.49, "y translation must be clamped by the lowest descendant");

  for (const joint of anatomy.joints) {
    const point = afterPoints[joint.id];
    assert.ok(point.x >= 0.02 && point.x <= 0.98, joint.id + " x must remain inside bounds");
    assert.ok(point.y >= 0.02 && point.y <= 0.98, joint.id + " y must remain inside bounds");
    assert.ok(Math.abs(point.x - beforePoints[joint.id].x - dx) < 1e-12,
      joint.id + " must share the same x translation");
    assert.ok(Math.abs(point.y - beforePoints[joint.id].y - dy) < 1e-12,
      joint.id + " must share the same y translation");
  }

  for (const segment of anatomy.segments) {
    const beforeLength = segmentLength(beforePoints, segment.toJointId, segment.fromJointId);
    const afterLength = segmentLength(afterPoints, segment.toJointId, segment.fromJointId);
    assert.ok(Math.abs(afterLength - beforeLength) < 1e-12,
      segment.id + " length must remain unchanged after root clamping");
  }
});

test("extra joints and pose metadata survive a successful operation", () => {
  const { anatomy, referencePose, currentPose } = fixture();
  currentPose.metadata = { source: "user", revision: 4 };
  currentPose.jointPositions.futureTail = { x: 0.7, y: 0.8, z: 0.1, marker: "keep" };
  const result = tryDragAnatomyJoint(
    anatomy, referencePose, currentPose, "arm", 0.4, 0.7,
    { enforceConstraints: false },
  );
  assert.equal(result.status, "applied");
  assert.deepEqual(result.pose.metadata, currentPose.metadata);
  assert.deepEqual(result.pose.jointPositions.futureTail, currentPose.jointPositions.futureTail);
  assert.notEqual(result.pose.jointPositions, currentPose.jointPositions);
});

test("undefined reference or current incoming direction skips only that constraint", () => {
  const { anatomy, referencePose, currentPose } = fixture();
  referencePose.jointPositions.pivot = { ...referencePose.jointPositions.root };
  const refResult = tryDragAnatomyJoint(
    anatomy, referencePose, currentPose, "arm", 0.4, 0.7,
  );
  assert.equal(refResult.status, "applied");
  assert.ok(refResult.warnings.some((warning) => warning.code === "undefined-reference-incoming-direction"));

  const fixture2 = fixture();
  fixture2.currentPose.jointPositions.pivot = { ...fixture2.currentPose.jointPositions.root };
  const currentResult = tryDragAnatomyJoint(
    fixture2.anatomy, fixture2.referencePose, fixture2.currentPose, "arm", 0.4, 0.7,
  );
  assert.equal(currentResult.status, "applied");
  assert.ok(currentResult.warnings.some((warning) => warning.code === "undefined-current-incoming-direction"));
});

test("zero length, zero target direction and zero planar length have explicit outcomes", () => {
  const { anatomy, referencePose, currentPose } = fixture();
  currentPose.jointPositions.arm = { ...currentPose.jointPositions.pivot };
  let result = tryDragAnatomyJoint(anatomy, referencePose, currentPose, "arm", 0.4, 0.7);
  assert.equal(result.status, "rejected");
  assert.equal(result.error.code, "zero-segment-length");

  const f2 = fixture();
  result = tryDragAnatomyJoint(f2.anatomy, f2.referencePose, f2.currentPose, "arm", 0.4, 0.5);
  assert.equal(result.status, "rejected");
  assert.equal(result.error.code, "zero-target-direction");

  const f3 = fixture();
  f3.currentPose.jointPositions.arm = { x: 0.4, y: 0.5, z: 0.2 };
  result = tryDragAnatomyJoint(f3.anatomy, f3.referencePose, f3.currentPose, "arm", 0.7, 0.5);
  assert.equal(result.status, "unchanged");
  assert.ok(result.warnings.some((warning) => warning.code === "zero-planar-length"));
});

test("3D drag preserves depth offsets and every segment length across the moved subtree", () => {
  const { anatomy, referencePose, currentPose } = fixture();
  const points = currentPose.jointPositions;
  points.root = { x: 0.2, y: 0.5, z: -0.1 };
  points.pivot = { x: 0.4, y: 0.5, z: 0.05 };
  points.arm = { x: 0.6, y: 0.5, z: 0.2 };
  points.hand = { x: 0.75, y: 0.5, z: 0.35 };
  points.leg = { x: 0.4, y: 0.7, z: -0.05 };
  referencePose.jointPositions = structuredClone(points);
  const original = structuredClone(points);
  const segmentIds = anatomy.segments;
  const beforeLengths = new Map(segmentIds.map((segment) => [
    segment.id,
    segmentLength(original, segment.toJointId, segment.fromJointId),
  ]));

  const angle = 55 * Math.PI / 180;
  const planarLength = Math.hypot(
    original.arm.x - original.pivot.x,
    original.arm.y - original.pivot.y,
  );
  const result = tryDragAnatomyJoint(
    anatomy, referencePose, currentPose, "arm",
    original.pivot.x + planarLength * Math.cos(angle),
    original.pivot.y + planarLength * Math.sin(angle),
    { enforceConstraints: false },
  );

  assert.equal(result.status, "applied");
  const moved = result.pose.jointPositions;
  const dx = moved.arm.x - original.arm.x;
  const dy = moved.arm.y - original.arm.y;
  for (const id of ["arm", "hand"]) {
    assert.ok(Math.abs(moved[id].x - original[id].x - dx) < 1e-12);
    assert.ok(Math.abs(moved[id].y - original[id].y - dy) < 1e-12);
    assert.equal(moved[id].z, original[id].z);
  }
  for (const id of ["root", "pivot", "leg"]) {
    assert.deepEqual(moved[id], original[id]);
  }
  for (const segment of segmentIds) {
    assert.ok(Math.abs(
      segmentLength(moved, segment.toJointId, segment.fromJointId) -
      beforeLengths.get(segment.id),
    ) < 1e-10, segment.id + " 3D length must be preserved");
  }
  assert.deepEqual(currentPose.jointPositions, original,
    "3D drag must not mutate the source pose");
});

test("near-zero planar projection below epsilon is explicitly unchanged", () => {
  const { anatomy, referencePose, currentPose } = fixture();
  currentPose.jointPositions.arm = {
    x: currentPose.jointPositions.pivot.x + 5e-9,
    y: currentPose.jointPositions.pivot.y,
    z: 0.2,
  };
  const original = structuredClone(currentPose.jointPositions);
  const result = tryDragAnatomyJoint(
    anatomy, referencePose, currentPose, "arm", 0.7, 0.5,
    { enforceConstraints: false },
  );
  assert.equal(result.status, "unchanged");
  assert.ok(result.warnings.some((warning) => warning.code === "zero-planar-length"));
  assert.strictEqual(result.pose, currentPose);
  assert.deepEqual(currentPose.jointPositions, original);
});

test("invalid anatomy, pose ownership and missing points are rejected transactionally", () => {
  const { anatomy, referencePose, currentPose } = fixture();
  const broken = structuredClone(anatomy);
  broken.segments.pop();
  assert.equal(tryDragAnatomyJoint(broken, referencePose, currentPose, "arm", 0.4, 0.7).error.code,
    "invalid-anatomy");
  const wrongOwner = { ...currentPose, anatomyId: "other" };
  assert.equal(tryDragAnatomyJoint(anatomy, referencePose, wrongOwner, "arm", 0.4, 0.7).error.code,
    "invalid-current-pose");
  const missing = structuredClone(currentPose);
  delete missing.jointPositions.hand;
  const result = tryDragAnatomyJoint(anatomy, referencePose, missing, "arm", 0.4, 0.7);
  assert.equal(result.error.code, "invalid-current-pose");
  assert.equal(result.pose, missing);
});

test("explicit transient reference baselines are accepted for rotated editing sessions", () => {
  const { anatomy, referencePose, currentPose } = fixture();
  referencePose.jointPositions.arm = { x: 0.4, y: 0.7, z: 0 };
  currentPose.jointPositions.arm = { x: 0.4, y: 0.7, z: 0 };
  referencePose.id = "transient-rotated-baseline";
  const target = 170 * Math.PI / 180;
  const result = tryDragAnatomyJoint(
    anatomy, referencePose, currentPose, "arm",
    0.4 + 0.2 * Math.cos(target), 0.5 + 0.2 * Math.sin(target),
  );
  assert.equal(result.status, "applied");
  assert.ok(Math.abs(angleFrom(result.pose.jointPositions.pivot, result.pose.jointPositions.arm) - 110) < 1e-8);
});

test("reference and current pose ownership and epsilon are validated", () => {
  const { anatomy, referencePose, currentPose } = fixture();
  assert.equal(tryDragAnatomyJoint(
    anatomy, { ...referencePose, anatomyId: "other" }, currentPose, "arm", 0.4, 0.7,
  ).error.code, "invalid-reference-pose");
  assert.equal(tryDragAnatomyJoint(
    anatomy, referencePose, { ...currentPose, id: "" }, "arm", 0.4, 0.7,
  ).error.code, "invalid-current-pose");
  assert.equal(tryDragAnatomyJoint(
    anatomy, referencePose, currentPose, "arm", 0.4, 0.7, { epsilon: 0 },
  ).error.code, "invalid-epsilon");
});

test("constraint degeneracy does not silently substitute a zero angle", () => {
  const { anatomy, referencePose, currentPose } = fixture();
  referencePose.jointPositions.arm = { ...referencePose.jointPositions.pivot };
  const result = tryDragAnatomyJoint(
    anatomy, referencePose, currentPose, "arm", 0.4, 0.7,
  );
  assert.equal(result.status, "applied");
  assert.ok(result.warnings.some((warning) => warning.code === "undefined-reference-outgoing-direction"));
});

test("non-root boundary clipping is rejected rather than changing segment length", () => {
  const { anatomy, referencePose, currentPose } = fixture();
  const result = tryDragAnatomyJoint(
    anatomy, referencePose, currentPose, "arm", 0.4 + 0.2 * Math.cos(Math.PI / 9),
    0.5 + 0.2 * Math.sin(Math.PI / 9),
    { bounds: { minX: 0.02, maxX: 0.98, minY: 0.02, maxY: 0.55 } },
  );
  assert.equal(result.status, "rejected");
  assert.equal(result.error.code, "subtree-out-of-bounds");
  assert.equal(result.pose, currentPose);
});

test("AnatomyDefinition solver matches legacy drag across built-in species and presets", () => {
  let compared = 0;
  let skippedBoundary = 0;
  const epsilon = 1e-8;

  for (const legacySpecies of SPECIES) {
    const bundle = convertLegacySpecies(legacySpecies);
    assert.equal(bundle.valid, true, legacySpecies.id);
    const referencePose = bundle.poses.find((pose) => pose.id === bundle.anatomy.referencePoseId);
    const restAngles = poseRestAngles(legacySpecies, referencePose.jointPositions);

    for (const currentPose of bundle.poses) {
      const lengths = restLengths(legacySpecies, currentPose.jointPositions);
      for (const joint of legacySpecies.joints) {
        if (!joint.parent) continue;
        const pivot = currentPose.jointPositions[joint.parent];
        const point = currentPose.jointPositions[joint.id];
        const dx = point.x - pivot.x;
        const dy = point.y - pivot.y;
        const planarLength = Math.hypot(dx, dy);
        if (planarLength <= epsilon || lengths[joint.id] <= epsilon) continue;

        const pivotDefinition = legacySpecies.joints.find((item) => item.id === joint.parent);
        if (pivotDefinition?.parent) {
          const grandparent = currentPose.jointPositions[pivotDefinition.parent];
          const referencePivot = referencePose.jointPositions[joint.parent];
          const referenceGrandparent = referencePose.jointPositions[pivotDefinition.parent];
          const referenceChild = referencePose.jointPositions[joint.id];
          if (Math.hypot(pivot.x - grandparent.x, pivot.y - grandparent.y) <= epsilon ||
              Math.hypot(referencePivot.x - referenceGrandparent.x,
                referencePivot.y - referenceGrandparent.y) <= epsilon ||
              Math.hypot(referenceChild.x - referencePivot.x,
                referenceChild.y - referencePivot.y) <= epsilon) continue;
        }

        const targetAngle = Math.atan2(dy, dx) + 3 * Math.PI / 180;
        const targetX = pivot.x + Math.cos(targetAngle) * planarLength;
        const targetY = pivot.y + Math.sin(targetAngle) * planarLength;
        const legacyResult = dragJoint(
          legacySpecies, currentPose.jointPositions, lengths,
          joint.id, targetX, targetY, true, restAngles,
        );
        const anatomyResult = tryDragAnatomyJoint(
          bundle.anatomy, referencePose, currentPose,
          joint.id, targetX, targetY,
        );

        if (anatomyResult.status === "rejected" &&


            anatomyResult.error.code === "subtree-out-of-bounds") {


          assert.strictEqual(anatomyResult.pose, currentPose,


            "a rejected boundary drag must retain the source pose");


          assertLegacyBoundaryShortensIncomingBone(


            legacySpecies, currentPose.jointPositions, legacyResult, joint.id,


          );


          skippedBoundary += 1;


          continue;


        }
        assert.notEqual(anatomyResult.status, "rejected",
          legacySpecies.id + "/" + currentPose.id + "/" + joint.id + ": " +
          JSON.stringify(anatomyResult.error));
        for (const definition of legacySpecies.joints) {
          const expected = legacyResult[definition.id];
          const actual = anatomyResult.pose.jointPositions[definition.id];
          assert.ok(Math.abs(actual.x - expected.x) < 1e-9,
            legacySpecies.id + "/" + currentPose.id + "/" + joint.id + "/" + definition.id + " x");
          assert.ok(Math.abs(actual.y - expected.y) < 1e-9,
            legacySpecies.id + "/" + currentPose.id + "/" + joint.id + "/" + definition.id + " y");
          assert.ok(Math.abs((actual.z ?? 0) - (expected.z ?? 0)) < 1e-9,
            legacySpecies.id + "/" + currentPose.id + "/" + joint.id + "/" + definition.id + " z");
        }
        compared += 1;
      }
    }
  }

  assert.ok(compared >= 100, "expected broad differential coverage, got " + compared);
  assert.ok(skippedBoundary < compared, "too many cases skipped at editing bounds");
});

test("sequential sibling-branch drags preserve the previously edited subtree", () => {
  const { anatomy, referencePose, currentPose } = fixture();
  const original = structuredClone(currentPose.jointPositions);
  const initialLengths = new Map(anatomy.segments.map((segment) => [
    segment.id,
    segmentLength(original, segment.toJointId, segment.fromJointId),
  ]));

  const armTarget = 80 * Math.PI / 180;
  const armResult = tryDragAnatomyJoint(
    anatomy, referencePose, currentPose, "arm",
    0.4 + 0.2 * Math.cos(armTarget),
    0.5 + 0.2 * Math.sin(armTarget),
  );
  assert.equal(armResult.status, "applied");
  assert.notDeepEqual(armResult.pose.jointPositions.arm, original.arm);
  assert.notDeepEqual(armResult.pose.jointPositions.hand, original.hand);
  assert.deepEqual(armResult.pose.jointPositions.leg, original.leg);
  assert.deepEqual(armResult.pose.jointPositions.root, original.root);
  assert.deepEqual(armResult.pose.jointPositions.pivot, original.pivot);

  const armBranchAfterFirstDrag = {
    arm: structuredClone(armResult.pose.jointPositions.arm),
    hand: structuredClone(armResult.pose.jointPositions.hand),
  };
  const legTarget = 115 * Math.PI / 180;
  const legResult = tryDragAnatomyJoint(
    anatomy, referencePose, armResult.pose, "leg",
    0.4 + 0.2 * Math.cos(legTarget),
    0.5 + 0.2 * Math.sin(legTarget),
  );
  assert.equal(legResult.status, "applied");
  assert.notDeepEqual(legResult.pose.jointPositions.leg, original.leg);
  assert.deepEqual(legResult.pose.jointPositions.arm, armBranchAfterFirstDrag.arm);
  assert.deepEqual(legResult.pose.jointPositions.hand, armBranchAfterFirstDrag.hand);
  assert.deepEqual(legResult.pose.jointPositions.root, original.root);
  assert.deepEqual(legResult.pose.jointPositions.pivot, original.pivot);

  for (const segment of anatomy.segments) {
    assert.ok(Math.abs(
      segmentLength(legResult.pose.jointPositions, segment.toJointId, segment.fromJointId) -
      initialLengths.get(segment.id),
    ) < 1e-10, segment.id + " length must remain rigid after both branch edits");
  }
  assert.deepEqual(currentPose.jointPositions, original,
    "both successful operations must leave the original source pose untouched");
});

test("AnatomyDefinition solver matches legacy drag across sequential edits and preserves segment lengths", () => {
  const { anatomy, referencePose, currentPose } = fixture();
  const legacySpecies = {
    id: anatomy.id,
    joints: [
      { id: "root" },
      { id: "pivot", parent: "root" },
      { id: "arm", parent: "pivot", flex: 20, hyperext: 10 },
      { id: "hand", parent: "arm" },
      { id: "leg", parent: "pivot", flex: 30, hyperext: 30 },
    ],
  };
  const restAngles = poseRestAngles(legacySpecies, referencePose.jointPositions);
  const lengths = restLengths(legacySpecies, currentPose.jointPositions);
  const initialLengths = new Map(
    legacySpecies.joints.filter((joint) => joint.parent).map((joint) => [
      joint.id,
      Math.hypot(
        currentPose.jointPositions[joint.id].x - currentPose.jointPositions[joint.parent].x,
        currentPose.jointPositions[joint.id].y - currentPose.jointPositions[joint.parent].y,
        (currentPose.jointPositions[joint.id].z ?? 0) -
          (currentPose.jointPositions[joint.parent].z ?? 0),
      ),
    ]),
  );
  let expected = structuredClone(currentPose.jointPositions);
  let actualPose = currentPose;
  const sequence = Array.from({ length: 240 }, (_, index) => ({
    jointId: index % 2 === 0 ? "arm" : "leg",
    angle: index % 2 === 0
      ? [8, 16, -8, 19, 2][Math.floor(index / 2) % 5]
      : [105, 115, 75, 110, 92][Math.floor(index / 2) % 5],
  }));

  for (const [index, operation] of sequence.entries()) {
    const pivot = expected.pivot;
    const radius = 0.2;
    const targetX = pivot.x + radius * Math.cos(operation.angle * Math.PI / 180);
    const targetY = pivot.y + radius * Math.sin(operation.angle * Math.PI / 180);
    expected = dragJoint(
      legacySpecies, expected, lengths, operation.jointId,
      targetX, targetY, true, restAngles,
    );
    const result = tryDragAnatomyJoint(
      anatomy, referencePose, actualPose, operation.jointId, targetX, targetY,
    );
    assert.notEqual(result.status, "rejected",
      "step " + index + " " + operation.jointId + ": " + JSON.stringify(result.error));
    actualPose = result.pose;

    for (const joint of legacySpecies.joints) {
      const expectedPoint = expected[joint.id];
      const actualPoint = actualPose.jointPositions[joint.id];
      assert.ok(Math.abs(actualPoint.x - expectedPoint.x) < 1e-9,
        "step " + index + " " + joint.id + " x");
      assert.ok(Math.abs(actualPoint.y - expectedPoint.y) < 1e-9,
        "step " + index + " " + joint.id + " y");
      assert.ok(Math.abs((actualPoint.z ?? 0) - (expectedPoint.z ?? 0)) < 1e-9,
        "step " + index + " " + joint.id + " z");
    }

    for (const joint of legacySpecies.joints) {
      if (!joint.parent) continue;
      const child = actualPose.jointPositions[joint.id];
      const parent = actualPose.jointPositions[joint.parent];
      const length = Math.hypot(
        child.x - parent.x,
        child.y - parent.y,
        (child.z ?? 0) - (parent.z ?? 0),
      );
      assert.ok(Math.abs(length - initialLengths.get(joint.id)) < 1e-10,
        "step " + index + " " + joint.id + " 3D length drift");
    }
  }
});

test("sequential branch edits match legacy after multiple committed 3D rotations", () => {
  const epsilon = 1e-8;
  let compared = 0;
  let speciesCompared = 0;
  let skippedBoundary = 0;

  for (const legacySpecies of SPECIES) {
    const bundle = convertLegacySpecies(legacySpecies);
    assert.equal(bundle.valid, true, legacySpecies.id);
    const basePose = bundle.poses.find((pose) => pose.id === bundle.anatomy.referencePoseId);
    let rotatedPoints = basePose.jointPositions;
    rotatedPoints = rotatePose3D(rotatedPoints, 17, -11, 0);
    rotatedPoints = rotatePose3D(rotatedPoints, 0, 0, 13);
    rotatedPoints = rotatePose3D(rotatedPoints, -7, 9, 0);

    const referencePose = {
      ...basePose,
      id: "multi-rotation-baseline:" + legacySpecies.id,
      jointPositions: rotatedPoints,
    };
    let currentPose = {
      ...basePose,
      id: "multi-rotation-current:" + legacySpecies.id,
      jointPositions: rotatedPoints,
    };
    let expected = rotatedPoints;
    const restAngles = poseRestAngles(legacySpecies, rotatedPoints);
    const lengths = restLengths(legacySpecies, rotatedPoints);
    const childrenByPivot = new Map();
    let speciesOperations = 0;

    for (const joint of legacySpecies.joints) {
      if (!joint.parent) continue;
      const pivotDefinition = legacySpecies.joints.find((item) => item.id === joint.parent);
      if (!pivotDefinition?.parent) continue;
      const pivot = rotatedPoints[joint.parent];
      const point = rotatedPoints[joint.id];
      const grandparent = rotatedPoints[pivotDefinition.parent];
      if (!pivot || !point || !grandparent || lengths[joint.id] <= epsilon ||
          Math.hypot(point.x - pivot.x, point.y - pivot.y) <= epsilon ||
          Math.hypot(pivot.x - grandparent.x, pivot.y - grandparent.y) <= epsilon) continue;
      if (!childrenByPivot.has(joint.parent)) childrenByPivot.set(joint.parent, []);
      childrenByPivot.get(joint.parent).push(joint);
    }

    const branch = [...childrenByPivot.values()].find((children) => children.length >= 2);
    if (!branch) continue;
    const selected = branch.slice(0, 2);

    for (let index = 0; index < 6; index += 1) {
      const joint = selected[index % selected.length];
      const pivot = expected[joint.parent];
      const point = expected[joint.id];
      const angle = Math.atan2(point.y - pivot.y, point.x - pivot.x) +
        (index % 2 === 0 ? 1 : -1) * Math.PI / 180;
      const radius = Math.hypot(point.x - pivot.x, point.y - pivot.y);
      const targetX = pivot.x + Math.cos(angle) * radius;
      const targetY = pivot.y + Math.sin(angle) * radius;
      const legacyResult = dragJoint(
        legacySpecies, expected, lengths, joint.id, targetX, targetY, true, restAngles,
      );
      const anatomyResult = tryDragAnatomyJoint(
        bundle.anatomy, referencePose, currentPose, joint.id, targetX, targetY,
      );

      if (anatomyResult.status === "rejected" &&


          anatomyResult.error.code === "subtree-out-of-bounds") {


        assert.strictEqual(anatomyResult.pose, currentPose,


          "a rejected boundary drag must retain the source pose");


        assertLegacyBoundaryShortensIncomingBone(


          legacySpecies, currentPose.jointPositions, legacyResult, joint.id,


        );


        skippedBoundary += 1;


        continue;


      }
      assert.notEqual(anatomyResult.status, "rejected",
        legacySpecies.id + "/" + joint.id + ": " + JSON.stringify(anatomyResult.error));
      expected = legacyResult;
      currentPose = anatomyResult.pose;

      for (const definition of legacySpecies.joints) {
        const expectedPoint = expected[definition.id];
        const actualPoint = currentPose.jointPositions[definition.id];
        assert.ok(Math.abs(actualPoint.x - expectedPoint.x) < 1e-9,
          legacySpecies.id + "/" + joint.id + "/" + definition.id + " x");
        assert.ok(Math.abs(actualPoint.y - expectedPoint.y) < 1e-9,
          legacySpecies.id + "/" + joint.id + "/" + definition.id + " y");
        assert.ok(Math.abs((actualPoint.z ?? 0) - (expectedPoint.z ?? 0)) < 1e-9,
          legacySpecies.id + "/" + joint.id + "/" + definition.id + " z");
      }
      compared += 1;
      speciesOperations += 1;
    }
    if (speciesOperations > 0) speciesCompared += 1;
  }

  assert.ok(speciesCompared >= 6,
    "expected sequential coverage across at least six species, got " + speciesCompared);
  assert.ok(compared >= 30, "expected at least 30 sequential branch edits, got " + compared);
  assert.ok(skippedBoundary < compared, "too many operations skipped at editing bounds");
});

test("AnatomyDefinition solver matches legacy drag after committed 3D rotations", () => {
  let compared = 0;
  let skippedBoundary = 0;
  const epsilon = 1e-8;

  for (const legacySpecies of SPECIES) {
    const bundle = convertLegacySpecies(legacySpecies);
    assert.equal(bundle.valid, true, legacySpecies.id);
    const basePose = bundle.poses.find((pose) => pose.id === bundle.anatomy.referencePoseId);
    const rotatedPoints = rotatePose3D(basePose.jointPositions, 23, -31, 17);
    const transientReference = {
      ...basePose,
      id: "runtime-baseline:" + legacySpecies.id,
      jointPositions: rotatedPoints,
    };
    const currentPose = {
      ...basePose,
      id: "runtime-current:" + legacySpecies.id,
      jointPositions: rotatedPoints,
    };
    const restAngles = poseRestAngles(legacySpecies, rotatedPoints);
    const lengths = restLengths(legacySpecies, rotatedPoints);

    for (const joint of legacySpecies.joints) {
      if (!joint.parent) continue;
      const pivot = rotatedPoints[joint.parent];
      const point = rotatedPoints[joint.id];
      const dx = point.x - pivot.x;
      const dy = point.y - pivot.y;
      const planarLength = Math.hypot(dx, dy);
      if (planarLength <= epsilon || lengths[joint.id] <= epsilon) continue;

      const pivotDefinition = legacySpecies.joints.find((item) => item.id === joint.parent);
      if (pivotDefinition?.parent) {
        const grandparent = rotatedPoints[pivotDefinition.parent];
        if (Math.hypot(pivot.x - grandparent.x, pivot.y - grandparent.y) <= epsilon) continue;
      }

      const targetAngle = Math.atan2(dy, dx) - 2 * Math.PI / 180;
      const targetX = pivot.x + Math.cos(targetAngle) * planarLength;
      const targetY = pivot.y + Math.sin(targetAngle) * planarLength;
      const legacyResult = dragJoint(
        legacySpecies, rotatedPoints, lengths, joint.id,
        targetX, targetY, true, restAngles,
      );
      const anatomyResult = tryDragAnatomyJoint(
        bundle.anatomy, transientReference, currentPose,
        joint.id, targetX, targetY,
      );
      if (anatomyResult.status === "rejected" &&

          anatomyResult.error.code === "subtree-out-of-bounds") {

        assert.strictEqual(anatomyResult.pose, currentPose,

          "a rejected boundary drag must retain the source pose");

        assertLegacyBoundaryShortensIncomingBone(

          legacySpecies, currentPose.jointPositions, legacyResult, joint.id,

        );

        skippedBoundary += 1;

        continue;

      }
      assert.notEqual(anatomyResult.status, "rejected",
        legacySpecies.id + "/" + joint.id + ": " + JSON.stringify(anatomyResult.error));
      for (const definition of legacySpecies.joints) {
        const expected = legacyResult[definition.id];
        const actual = anatomyResult.pose.jointPositions[definition.id];
        assert.ok(Math.abs(actual.x - expected.x) < 1e-9,
          legacySpecies.id + "/" + joint.id + "/" + definition.id + " x");
        assert.ok(Math.abs(actual.y - expected.y) < 1e-9,
          legacySpecies.id + "/" + joint.id + "/" + definition.id + " y");
        assert.ok(Math.abs((actual.z ?? 0) - (expected.z ?? 0)) < 1e-9,
          legacySpecies.id + "/" + joint.id + "/" + definition.id + " z");
      }
      compared += 1;
    }
  }

  assert.ok(compared >= 40, "expected rotated differential coverage, got " + compared);
  assert.ok(skippedBoundary < compared, "too many rotated cases skipped at editing bounds");
});

test("large depth offsets do not erase a small but movable XY projection", () => {
  const { anatomy, referencePose, currentPose } = fixture();
  const points = currentPose.jointPositions;
  points.pivot = { ...points.pivot, z: 0 };
  points.arm = { ...points.arm, x: points.pivot.x + 1e-4, z: 1e8 };
  points.hand = { ...points.hand, z: 1e8 };
  const originalLength = segmentLength(points, "arm", "pivot");
  const targetAngle = Math.PI / 2;
  const result = tryDragAnatomyJoint(
    anatomy, referencePose, currentPose, "arm",
    points.pivot.x + 1e-4 * Math.cos(targetAngle),
    points.pivot.y + 1e-4 * Math.sin(targetAngle),
    { enforceConstraints: false },
  );

  assert.equal(result.status, "applied");
  assert.ok(Math.abs(
    segmentLength(result.pose.jointPositions, "arm", "pivot") - originalLength,
  ) < 1e-8);
  assert.equal(result.pose.jointPositions.arm.z, 1e8);
  assert.ok(Math.abs(result.pose.jointPositions.arm.x - points.pivot.x) < 1e-10);
  assert.ok(Math.abs(result.pose.jointPositions.arm.y - (points.pivot.y + 1e-4)) < 1e-10);
  assert.equal(points.arm.x, points.pivot.x + 1e-4, "source pose must remain unchanged");
});

test("sequential sibling-branch drags preserve 3D lengths and depth at nonzero z", () => {
  const { anatomy, referencePose, currentPose } = fixture();
  const points = currentPose.jointPositions;
  points.root = { ...points.root, z: -0.1 };
  points.pivot = { ...points.pivot, z: 0.05 };
  points.arm = { ...points.arm, z: 0.2 };
  points.hand = { ...points.hand, z: 0.35 };
  points.leg = { ...points.leg, z: -0.1 };
  const original = structuredClone(points);
  const originalLengths = new Map(anatomy.segments.map((segment) => [
    segment.id,
    segmentLength(original, segment.toJointId, segment.fromJointId),
  ]));
  const originalDepths = Object.fromEntries(Object.entries(original).map(([id, point]) => [id, point.z]));

  const armPlanarLength = Math.hypot(original.arm.x - original.pivot.x, original.arm.y - original.pivot.y);
  const armAngle = 80 * Math.PI / 180;
  const armResult = tryDragAnatomyJoint(
    anatomy, referencePose, currentPose, "arm",
    original.pivot.x + armPlanarLength * Math.cos(armAngle),
    original.pivot.y + armPlanarLength * Math.sin(armAngle),
    { enforceConstraints: false },
  );
  assert.equal(armResult.status, "applied");
  for (const segment of anatomy.segments) {
    assert.ok(Math.abs(
      segmentLength(armResult.pose.jointPositions, segment.toJointId, segment.fromJointId) -
      originalLengths.get(segment.id),
    ) < 1e-10, "first drag must preserve " + segment.id + " 3D length");
  }
  for (const [id, depth] of Object.entries(originalDepths)) {
    assert.equal(armResult.pose.jointPositions[id].z, depth, id + " depth after first drag");
  }

  const armBranchAfterFirstDrag = {
    arm: structuredClone(armResult.pose.jointPositions.arm),
    hand: structuredClone(armResult.pose.jointPositions.hand),
  };
  const legPlanarLength = Math.hypot(original.leg.x - original.pivot.x, original.leg.y - original.pivot.y);
  const legAngle = 115 * Math.PI / 180;
  const legResult = tryDragAnatomyJoint(
    anatomy, referencePose, armResult.pose, "leg",
    original.pivot.x + legPlanarLength * Math.cos(legAngle),
    original.pivot.y + legPlanarLength * Math.sin(legAngle),
    { enforceConstraints: false },
  );
  assert.equal(legResult.status, "applied");
  assert.deepEqual(legResult.pose.jointPositions.arm, armBranchAfterFirstDrag.arm);
  assert.deepEqual(legResult.pose.jointPositions.hand, armBranchAfterFirstDrag.hand);
  assert.deepEqual(legResult.pose.jointPositions.root, original.root);
  assert.deepEqual(legResult.pose.jointPositions.pivot, original.pivot);
  for (const segment of anatomy.segments) {
    assert.ok(Math.abs(
      segmentLength(legResult.pose.jointPositions, segment.toJointId, segment.fromJointId) -
      originalLengths.get(segment.id),
    ) < 1e-10, "second drag must preserve " + segment.id + " 3D length");
  }
  for (const [id, depth] of Object.entries(originalDepths)) {
    assert.equal(legResult.pose.jointPositions[id].z, depth, id + " depth after second drag");
  }
  assert.deepEqual(currentPose.jointPositions, original, "source pose must remain unchanged");
});

test("near-epsilon XY projection remains movable when depth nearly equals 3D length", () => {
  const { anatomy, referencePose, currentPose } = fixture();
  const points = currentPose.jointPositions;
  const planarLength = 2e-8;
  points.pivot = { x: 0.4, y: 0.5, z: 0 };
  points.arm = { x: points.pivot.x + planarLength, y: points.pivot.y, z: 1e8 };
  points.hand = { x: 0.7, y: 0.7, z: 1e8 };
  const original = structuredClone(points);
  const originalLength = segmentLength(points, "arm", "pivot");

  const result = tryDragAnatomyJoint(
    anatomy, referencePose, currentPose, "arm",
    points.pivot.x, points.pivot.y + planarLength,
    { enforceConstraints: false },
  );

  assert.equal(result.status, "applied");
  assert.ok(Math.abs(result.pose.jointPositions.arm.x - points.pivot.x) < 1e-14);
  assert.ok(Math.abs(
    result.pose.jointPositions.arm.y - (points.pivot.y + planarLength),
  ) < 1e-14);
  assert.equal(result.pose.jointPositions.arm.z, 1e8);
  assert.equal(
    segmentLength(result.pose.jointPositions, "arm", "pivot"),
    originalLength,
    "the small XY projection must remain represented alongside the large depth offset",
  );
  assert.deepEqual(currentPose.jointPositions, original, "source pose must remain unchanged");
});

test("non-root drag rejects boundary clipping smaller than the geometry epsilon", () => {
  const { anatomy, referencePose, currentPose } = fixture();
  const points = currentPose.jointPositions;
  const radius = 0.2;
  const initialAngle = 120 * Math.PI / 180;
  points.pivot = { x: 0.4, y: 0.5, z: 0 };
  points.arm = {
    x: points.pivot.x + radius * Math.cos(initialAngle),
    y: points.pivot.y + radius * Math.sin(initialAngle),
    z: 0,
  };
  points.hand = { x: 0.979999995, y: 0.8, z: 0 };
  const original = structuredClone(points);
  const targetAngle = initialAngle - 4e-8;
  const targetX = points.pivot.x + radius * Math.cos(targetAngle);
  const targetY = points.pivot.y + radius * Math.sin(targetAngle);

  const result = tryDragAnatomyJoint(
    anatomy, referencePose, currentPose, "arm", targetX, targetY,
    { enforceConstraints: false },
  );

  assert.equal(result.status, "rejected");
  assert.equal(result.error.code, "subtree-out-of-bounds");
  assert.strictEqual(result.pose, currentPose);
  assert.deepEqual(currentPose.jointPositions, original,
    "sub-epsilon clipping must not partially translate or shorten the incoming segment");
});
