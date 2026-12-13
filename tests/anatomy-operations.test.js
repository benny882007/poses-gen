import test from "node:test";
import assert from "node:assert/strict";
import { applyAnatomyOperation } from "../anatomy-operations.js";
import { validateAnatomyBundle } from "../anatomy-model.js";

function makeBundle() {
  const anatomy = {
    id: "operation-rig",
    label: "Operation rig",
    schemaVersion: 1,
    referencePoseId: "operation-rig:reference",
    joints: [
      { id: "root", label: "Root", side: "center", customJointData: { keep: true } },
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
        id: "tip-hinge",
        pivotJointId: "pivot",
        incomingSegmentId: "root-pivot",
        outgoingSegmentId: "pivot-tip",
        type: "hinge",
        minAngle: -30,
        maxAngle: 120,
      },
      {
        id: "branch-hinge",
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
  const reference = {
    id: anatomy.referencePoseId,
    label: "Reference",
    anatomyId: anatomy.id,
    jointPositions: {
      root: { x: 0.5, y: 0.8, z: 0 },
      pivot: { x: 0.5, y: 0.6, z: 0 },
      tip: { x: 0.4, y: 0.4, z: 0, metadata: { origin: "reference" } },
      branch: { x: 0.6, y: 0.4, z: 0 },
      extension: { x: 0.7, y: 0.5, z: 0, note: "keep" },
    },
  };
  const second = structuredClone(reference);
  second.id = "operation-rig:alternate";
  second.label = "Alternate";
  second.jointPositions.tip.x = 0.35;
  return {
    anatomy,
    poses: [reference, second],
    visualProfiles: { joints: [], segments: [], surfaces: [] },
    futureBundleData: { retained: true },
  };
}

function addJointOperation(bundle, overrides = {}) {
  return {
    type: "add-joint",
    parentJointId: "pivot",
    joint: { id: "new-joint", label: "New joint", role: "digit", side: "left" },
    segment: { id: "pivot-new-joint", role: "digit" },
    posePositions: Object.fromEntries(bundle.poses.map((pose) => [
      pose.id,
      { x: 0.45, y: 0.3, z: 0, authored: true },
    ])),
    ...overrides,
  };
}

test("add-joint commits one consistent topology and adds a point to every pose", () => {
  const bundle = makeBundle();
  const before = JSON.stringify(bundle);
  const result = applyAnatomyOperation(bundle, addJointOperation(bundle, {
    constraint: {
      id: "new-joint-hinge",
      pivotJointId: "pivot",
      incomingSegmentId: "root-pivot",
      outgoingSegmentId: "pivot-new-joint",
      type: "hinge",
      minAngle: -20,
      maxAngle: 40,
    },
  }));

  assert.equal(result.valid, true);
  assert.deepEqual(result.errors, []);
  assert.equal(result.bundle.anatomy.joints.length, 5);
  assert.equal(result.bundle.anatomy.segments.length, 4);
  assert.equal(result.bundle.anatomy.constraints.length, 3);
  for (const pose of result.bundle.poses) {
    assert.deepEqual(pose.jointPositions["new-joint"], {
      x: 0.45, y: 0.3, z: 0, authored: true,
    });
  }
  assert.equal(JSON.stringify(bundle), before);
  assert.equal(validateAnatomyBundle(result.bundle).valid, true);
});

test("rejected add-joint operations return the original bundle without mutation", () => {
  const bundle = makeBundle();
  const before = JSON.stringify(bundle);
  const missingPosition = addJointOperation(bundle);
  delete missingPosition.posePositions["operation-rig:alternate"];
  const result = applyAnatomyOperation(bundle, missingPosition);

  assert.equal(result.valid, false);
  assert.equal(result.bundle, bundle);
  assert.ok(result.errors.some((error) => error.code === "INVALID_NEW_JOINT_POSITION"));
  assert.equal(JSON.stringify(bundle), before);
});

test("add-joint rejects duplicate IDs and invalid constraints transactionally", () => {
  const bundle = makeBundle();
  const duplicate = applyAnatomyOperation(bundle, addJointOperation(bundle, {
    joint: { id: "tip", label: "Duplicate" },
  }));
  assert.equal(duplicate.valid, false);
  assert.equal(duplicate.bundle, bundle);
  assert.ok(duplicate.errors.some((error) => error.code === "DUPLICATE_JOINT_ID"));

  const invalidConstraint = applyAnatomyOperation(bundle, addJointOperation(bundle, {
    constraint: {
      id: "invalid-constraint",
      pivotJointId: "root",
      incomingSegmentId: "root-pivot",
      outgoingSegmentId: "pivot-new-joint",
      type: "hinge",
      minAngle: -10,
      maxAngle: 10,
    },
  }));
  assert.equal(invalidConstraint.valid, false);
  assert.equal(invalidConstraint.bundle, bundle);
  assert.ok(invalidConstraint.errors.length > 0);
});

test("remove-subtree archives removed anatomy and removes all dependent references", () => {
  const bundle = makeBundle();
  bundle.anatomy.joints.push({ id: "leaf", label: "Leaf", custom: "preserve in archive" });
  bundle.anatomy.segments.push({
    id: "tip-leaf",
    fromJointId: "tip",
    toJointId: "leaf",
  });
  bundle.anatomy.constraints.push({
    id: "leaf-hinge",
    pivotJointId: "tip",
    incomingSegmentId: "pivot-tip",
    outgoingSegmentId: "tip-leaf",
    type: "hinge",
    minAngle: -15,
    maxAngle: 25,
  });
  for (const pose of bundle.poses) {
    pose.jointPositions.leaf = { x: 0.3, y: 0.2, z: 0, customPoint: true };
  }
  const before = JSON.stringify(bundle);
  const result = applyAnatomyOperation(bundle, {
    type: "remove-subtree",
    jointId: "tip",
  });

  assert.equal(result.valid, true);
  assert.deepEqual(result.bundle.anatomy.joints.map((joint) => joint.id), [
    "root", "pivot", "branch",
  ]);
  assert.equal(result.bundle.anatomy.segments.some((segment) => segment.id === "tip-leaf"), false);
  assert.equal(result.bundle.anatomy.constraints.some((constraint) => constraint.id === "leaf-hinge"), false);
  assert.equal(result.bundle.anatomy.surfaces.length, 0);
  assert.equal(result.bundle.anatomy.symmetryPairs.length, 0);
  for (const pose of result.bundle.poses) {
    assert.equal(Object.hasOwn(pose.jointPositions, "tip"), false);
    assert.equal(Object.hasOwn(pose.jointPositions, "leaf"), false);
    assert.ok(Object.hasOwn(pose.jointPositions, "extension"));
  }
  assert.deepEqual(result.removed.joints.map((joint) => joint.id), ["tip", "leaf"]);
  assert.equal(result.removed.joints[1].custom, "preserve in archive");
  assert.equal(result.removed.surfaces[0].id, "membrane");
  assert.equal(result.removed.symmetryPairs.length, 1);
  assert.equal(result.removed.posePoints["operation-rig:reference"].leaf.customPoint, true);
  assert.equal(result.bundle.futureBundleData.retained, true);
  assert.equal(JSON.stringify(bundle), before);
  assert.equal(validateAnatomyBundle(result.bundle).valid, true);
});

test("remove-subtree rejects root removal and unknown joints without mutation", () => {
  const bundle = makeBundle();
  const before = JSON.stringify(bundle);
  const root = applyAnatomyOperation(bundle, { type: "remove-subtree", jointId: "root" });
  const missing = applyAnatomyOperation(bundle, { type: "remove-subtree", jointId: "absent" });

  assert.equal(root.valid, false);
  assert.ok(root.errors.some((error) => error.code === "CANNOT_REMOVE_ROOT"));
  assert.equal(missing.valid, false);
  assert.ok(missing.errors.some((error) => error.code === "UNKNOWN_JOINT"));
  assert.equal(root.bundle, bundle);
  assert.equal(missing.bundle, bundle);
  assert.equal(JSON.stringify(bundle), before);
});

test("reparent-subtree moves a branch and retargets its descendant constraints", () => {
  const bundle = makeBundle();
  bundle.anatomy.joints.push({ id: "leaf", label: "Leaf" });
  bundle.anatomy.segments.push({ id: "tip-leaf", fromJointId: "tip", toJointId: "leaf" });
  bundle.anatomy.constraints.push({
    id: "leaf-hinge",
    pivotJointId: "tip",
    incomingSegmentId: "pivot-tip",
    outgoingSegmentId: "tip-leaf",
    type: "hinge",
    minAngle: -15,
    maxAngle: 25,
  });
  for (const pose of bundle.poses) {
    pose.jointPositions.leaf = { x: 0.3, y: 0.2, z: 0 };
  }
  const before = JSON.stringify(bundle);
  const result = applyAnatomyOperation(bundle, {
    type: "reparent-subtree",
    jointId: "tip",
    newParentJointId: "branch",
    segment: { id: "branch-tip", role: "reattached" },
    constraint: {
      id: "branch-tip-hinge",
      pivotJointId: "branch",
      incomingSegmentId: "pivot-branch",
      outgoingSegmentId: "branch-tip",
      type: "hinge",
      minAngle: -20,
      maxAngle: 35,
    },
  });

  assert.equal(result.valid, true);
  assert.equal(result.bundle.anatomy.segments.some((segment) => segment.id === "pivot-tip"), false);
  assert.ok(result.bundle.anatomy.segments.some((segment) =>
    segment.id === "branch-tip" && segment.fromJointId === "branch" && segment.toJointId === "tip"));
  const leafConstraint = result.bundle.anatomy.constraints.find((item) => item.id === "leaf-hinge");
  assert.equal(leafConstraint.incomingSegmentId, "branch-tip");
  assert.equal(result.bundle.anatomy.constraints.some((item) => item.id === "tip-hinge"), false);
  assert.ok(result.bundle.anatomy.constraints.some((item) => item.id === "branch-tip-hinge"));
  assert.equal(result.removed.segments[0].id, "pivot-tip");
  assert.equal(result.removed.constraints[0].id, "tip-hinge");
  assert.equal(result.removed.updatedConstraintsBefore[0].incomingSegmentId, "pivot-tip");
  for (const pose of result.bundle.poses) {
    assert.deepEqual(pose.jointPositions.leaf, { x: 0.3, y: 0.2, z: 0 });
  }
  assert.equal(JSON.stringify(bundle), before);
  assert.equal(validateAnatomyBundle(result.bundle).valid, true);
});

test("reparent-subtree rejects root moves and moves that would create a cycle", () => {
  const bundle = makeBundle();
  const before = JSON.stringify(bundle);
  const root = applyAnatomyOperation(bundle, {
    type: "reparent-subtree",
    jointId: "root",
    newParentJointId: "tip",
    segment: { id: "new-root-edge" },
  });
  const cycle = applyAnatomyOperation(bundle, {
    type: "reparent-subtree",
    jointId: "pivot",
    newParentJointId: "tip",
    segment: { id: "cycle-edge" },
  });

  assert.equal(root.valid, false);
  assert.ok(root.errors.some((error) => error.code === "CANNOT_REPARENT_ROOT"));
  assert.equal(cycle.valid, false);
  assert.ok(cycle.errors.some((error) => error.code === "REPARENT_CYCLE"));
  assert.equal(root.bundle, bundle);
  assert.equal(cycle.bundle, bundle);
  assert.equal(JSON.stringify(bundle), before);
});

test("rename-joint changes only its label and preserves IDs and extension metadata", () => {
  const bundle = makeBundle();
  const before = JSON.stringify(bundle);
  const result = applyAnatomyOperation(bundle, {
    type: "rename-joint",
    jointId: "tip",
    label: "Renamed tip",
  });

  assert.equal(result.valid, true);
  assert.equal(result.bundle.anatomy.joints.find((joint) => joint.id === "tip").label, "Renamed tip");
  assert.deepEqual(
    result.bundle.anatomy.joints.find((joint) => joint.id === "root").customJointData,
    { keep: true },
  );
  assert.equal(result.bundle.anatomy.segments[1].toJointId, "tip");
  assert.deepEqual(result.bundle.poses[0].jointPositions.tip.metadata, { origin: "reference" });
  assert.equal(JSON.stringify(bundle), before);
});

test("unknown operations and invalid input bundles are rejected without mutation", () => {
  const bundle = makeBundle();
  const unknown = applyAnatomyOperation(bundle, { type: "reparent-joint" });
  assert.equal(unknown.valid, false);
  assert.equal(unknown.bundle, bundle);
  assert.ok(unknown.errors.some((error) => error.code === "UNKNOWN_OPERATION"));

  const invalid = structuredClone(bundle);
  invalid.poses[0].jointPositions.tip.x = Infinity;
  const rejected = applyAnatomyOperation(invalid, { type: "rename-joint", jointId: "tip", label: "Changed" });
  assert.equal(rejected.valid, false);
  assert.equal(rejected.bundle, invalid);
});


test("constraint operations add, update, and archive definitions transactionally", () => {
  const bundle = makeBundle();
  bundle.anatomy.joints.push({ id: "leaf", label: "Leaf" });
  bundle.anatomy.segments.push({ id: "tip-leaf", fromJointId: "tip", toJointId: "leaf" });
  for (const pose of bundle.poses) {
    pose.jointPositions.leaf = { x: 0.3, y: 0.2, z: 0 };
  }

  const added = applyAnatomyOperation(bundle, {
    type: "add-constraint",
    definition: {
      id: "leaf-hinge",
      pivotJointId: "tip",
      incomingSegmentId: "pivot-tip",
      outgoingSegmentId: "tip-leaf",
      type: "hinge",
      minAngle: -25,
      maxAngle: 55,
    },
  });
  assert.equal(added.valid, true);
  assert.equal(added.bundle.anatomy.constraints.length, 3);
  assert.equal(bundle.anatomy.constraints.length, 2);

  const updated = applyAnatomyOperation(added.bundle, {
    type: "update-constraint",
    definitionId: "leaf-hinge",
    definition: {
      id: "leaf-hinge",
      pivotJointId: "tip",
      incomingSegmentId: "pivot-tip",
      outgoingSegmentId: "tip-leaf",
      type: "hinge",
      minAngle: -40,
      maxAngle: 70,
      extension: { source: "editor" },
    },
  });
  assert.equal(updated.valid, true);
  assert.equal(updated.bundle.anatomy.constraints.find((item) => item.id === "leaf-hinge").minAngle, -40);
  assert.deepEqual(updated.bundle.anatomy.constraints.find((item) => item.id === "leaf-hinge").extension,
    { source: "editor" });

  const removed = applyAnatomyOperation(updated.bundle, {
    type: "remove-constraint",
    definitionId: "leaf-hinge",
  });
  assert.equal(removed.valid, true);
  assert.equal(removed.bundle.anatomy.constraints.length, 2);
  assert.equal(removed.removed.constraints[0].id, "leaf-hinge");
  assert.equal(validateAnatomyBundle(removed.bundle).valid, true);
});

test("constraint operations reject invalid references, duplicate IDs, and ID changes", () => {
  const bundle = makeBundle();
  const invalid = applyAnatomyOperation(bundle, {
    type: "add-constraint",
    definition: {
      id: "bad-hinge",
      pivotJointId: "missing",
      incomingSegmentId: "root-pivot",
      outgoingSegmentId: "pivot-tip",
      type: "hinge",
      minAngle: -10,
      maxAngle: 10,
    },
  });
  assert.equal(invalid.valid, false);
  assert.equal(invalid.bundle, bundle);
  assert.ok(invalid.errors.length > 0);

  const duplicate = applyAnatomyOperation(bundle, {
    type: "add-constraint",
    definition: { ...bundle.anatomy.constraints[0] },
  });
  assert.equal(duplicate.valid, false);
  assert.equal(duplicate.bundle, bundle);

  const changedId = applyAnatomyOperation(bundle, {
    type: "update-constraint",
    definitionId: "tip-hinge",
    definition: { ...bundle.anatomy.constraints[0], id: "renamed-hinge" },
  });
  assert.equal(changedId.valid, false);
  assert.equal(changedId.bundle, bundle);
  assert.ok(changedId.errors.some((error) => error.code === "IMMUTABLE_DEFINITION_ID"));
});

test("surface operations add, update, and archive ordered polygon definitions", () => {
  const bundle = makeBundle();
  const added = applyAnatomyOperation(bundle, {
    type: "add-surface",
    definition: {
      id: "second-membrane",
      type: "polygon",
      anchorJointIds: ["pivot", "tip", "branch"],
      closed: false,
      visualProfileId: "future-profile",
    },
  });
  // The profile reference is deliberately unresolved, so this transaction must roll back.
  assert.equal(added.valid, false);
  assert.equal(added.bundle, bundle);

  const validAdd = applyAnatomyOperation(bundle, {
    type: "add-surface",
    definition: {
      id: "second-membrane",
      type: "polygon",
      anchorJointIds: ["pivot", "tip", "branch"],
      closed: false,
      customSurfaceData: { retained: true },
    },
  });
  assert.equal(validAdd.valid, true);
  assert.deepEqual(validAdd.bundle.anatomy.surfaces[1].anchorJointIds, ["pivot", "tip", "branch"]);

  const updated = applyAnatomyOperation(validAdd.bundle, {
    type: "update-surface",
    definitionId: "second-membrane",
    definition: {
      id: "second-membrane",
      type: "polygon",
      anchorJointIds: ["root", "pivot", "tip"],
      closed: true,
      customSurfaceData: { retained: true, edited: true },
    },
  });
  assert.equal(updated.valid, true);
  assert.deepEqual(updated.bundle.anatomy.surfaces[1].anchorJointIds, ["root", "pivot", "tip"]);
  assert.equal(updated.bundle.anatomy.surfaces[1].closed, true);

  const removed = applyAnatomyOperation(updated.bundle, {
    type: "remove-surface",
    definitionId: "second-membrane",
  });
  assert.equal(removed.valid, true);
  assert.equal(removed.bundle.anatomy.surfaces.length, 1);
  assert.equal(removed.removed.surfaces[0].id, "second-membrane");
  assert.equal(removed.removed.surfaces[0].customSurfaceData.retained, true);
  assert.equal(validateAnatomyBundle(removed.bundle).valid, true);
});

test("surface operations reject invalid anchors, duplicate IDs, and ID changes", () => {
  const bundle = makeBundle();
  const invalid = applyAnatomyOperation(bundle, {
    type: "add-surface",
    definition: {
      id: "invalid-surface",
      type: "polygon",
      anchorJointIds: ["root", "tip", "missing"],
      closed: true,
    },
  });
  assert.equal(invalid.valid, false);
  assert.equal(invalid.bundle, bundle);

  const duplicate = applyAnatomyOperation(bundle, {
    type: "add-surface",
    definition: { ...bundle.anatomy.surfaces[0] },
  });
  assert.equal(duplicate.valid, false);
  assert.equal(duplicate.bundle, bundle);

  const changedId = applyAnatomyOperation(bundle, {
    type: "update-surface",
    definitionId: "membrane",
    definition: { ...bundle.anatomy.surfaces[0], id: "renamed-surface" },
  });
  assert.equal(changedId.valid, false);
  assert.equal(changedId.bundle, bundle);
  assert.ok(changedId.errors.some((error) => error.code === "IMMUTABLE_DEFINITION_ID"));
});


test("visual profile operations add, update, and remove unused profiles", () => {
  const bundle = makeBundle();
  const added = applyAnatomyOperation(bundle, {
    type: "add-visual-profile",
    profileType: "joints",
    definition: { id: "joint-style", kind: "head", radius: 0.02, radiusScale: 1, color: "#c9957a", extension: true },
  });
  assert.equal(added.valid, true);
  assert.equal(added.bundle.visualProfiles.joints.length, 1);
  assert.equal(bundle.visualProfiles.joints.length, 0);

  const updated = applyAnatomyOperation(added.bundle, {
    type: "update-visual-profile",
    profileType: "joints",
    definitionId: "joint-style",
    definition: { id: "joint-style", kind: "head", radius: 0.04, radiusScale: 1, color: "#c9957a", extension: true },
  });
  assert.equal(updated.valid, true);
  assert.equal(updated.bundle.visualProfiles.joints[0].radius, 0.04);

  const removed = applyAnatomyOperation(updated.bundle, {
    type: "remove-visual-profile",
    profileType: "joints",
    definitionId: "joint-style",
  });
  assert.equal(removed.valid, true);
  assert.equal(removed.bundle.visualProfiles.joints.length, 0);
  assert.equal(removed.removed.visualProfiles.joints[0].id, "joint-style");
  assert.equal(validateAnatomyBundle(removed.bundle).valid, true);
});

test("visual profile removal is blocked while referenced and invalid profile types roll back", () => {
  const bundle = makeBundle();
  bundle.visualProfiles.joints.push({ id: "joint-style", kind: "head", radius: 0.03, radiusScale: 1, color: "#c9957a" });
  bundle.anatomy.joints.find((joint) => joint.id === "tip").visualProfileId = "joint-style";

  const inUse = applyAnatomyOperation(bundle, {
    type: "remove-visual-profile",
    profileType: "joints",
    definitionId: "joint-style",
  });
  assert.equal(inUse.valid, false);
  assert.equal(inUse.bundle, bundle);
  assert.ok(inUse.errors.some((error) => error.code === "VISUAL_PROFILE_IN_USE"));

  const invalidType = applyAnatomyOperation(bundle, {
    type: "add-visual-profile",
    profileType: "bones",
    definition: { id: "bad-profile" },
  });
  assert.equal(invalidType.valid, false);
  assert.equal(invalidType.bundle, bundle);
  assert.ok(invalidType.errors.some((error) => error.code === "INVALID_VISUAL_PROFILE_TYPE"));
});


test("joint and segment updates change semantic and visual references without changing topology", () => {
  const bundle = makeBundle();
  bundle.visualProfiles.joints.push({ id: "joint-style", kind: "head", radius: 0.02, radiusScale: 1, color: "#c9957a" });
  bundle.visualProfiles.segments.push({ id: "segment-style", kind: "arm", thickness: 0.01, colorStart: "#f0cbb8", colorEnd: "#c4927c" });

  const joint = applyAnatomyOperation(bundle, {
    type: "update-joint",
    jointId: "tip",
    definition: {
      id: "tip",
      label: "Digit tip",
      role: "digit",
      side: "left",
      landmark: "distal",
      visualProfileId: "joint-style",
    },
  });
  assert.equal(joint.valid, true);
  assert.equal(joint.bundle.anatomy.joints.find((item) => item.id === "tip").role, "digit");
  assert.equal(joint.bundle.anatomy.joints.find((item) => item.id === "tip").visualProfileId, "joint-style");

  const segment = applyAnatomyOperation(joint.bundle, {
    type: "update-segment",
    segmentId: "pivot-tip",
    definition: {
      id: "pivot-tip",
      fromJointId: "pivot",
      toJointId: "tip",
      role: "digit-phalanx",
      length: 0.2,
      visualProfileId: "segment-style",
    },
  });
  assert.equal(segment.valid, true);
  assert.equal(segment.bundle.anatomy.segments.find((item) => item.id === "pivot-tip").role, "digit-phalanx");
  assert.equal(segment.bundle.anatomy.segments.find((item) => item.id === "pivot-tip").visualProfileId, "segment-style");
  assert.equal(validateAnatomyBundle(segment.bundle).valid, true);
});

test("joint and segment updates reject changed IDs, endpoints, and invalid references", () => {
  const bundle = makeBundle();
  const changedJointId = applyAnatomyOperation(bundle, {
    type: "update-joint",
    jointId: "tip",
    definition: { id: "renamed-tip", label: "Renamed", side: "left" },
  });
  assert.equal(changedJointId.valid, false);
  assert.equal(changedJointId.bundle, bundle);

  const changedEndpoints = applyAnatomyOperation(bundle, {
    type: "update-segment",
    segmentId: "pivot-tip",
    definition: { id: "pivot-tip", fromJointId: "root", toJointId: "tip" },
  });
  assert.equal(changedEndpoints.valid, false);
  assert.equal(changedEndpoints.bundle, bundle);
  assert.ok(changedEndpoints.errors.some((error) => error.code === "IMMUTABLE_SEGMENT_TOPOLOGY"));

  const invalidReference = applyAnatomyOperation(bundle, {
    type: "update-joint",
    jointId: "tip",
    definition: { ...bundle.anatomy.joints.find((item) => item.id === "tip"), visualProfileId: "missing-profile" },
  });
  assert.equal(invalidReference.valid, false);
  assert.equal(invalidReference.bundle, bundle);
});


test("symmetry pair operations add, update, and remove explicit pairs transactionally", () => {
  const bundle = makeBundle();
  bundle.anatomy.symmetryPairs = [];
  const added = applyAnatomyOperation(bundle, {
    type: "add-symmetry-pair",
    definition: { aJointId: "tip", bJointId: "branch", source: "manual" },
  });
  assert.equal(added.valid, true);
  assert.deepEqual(added.bundle.anatomy.symmetryPairs, [
    { aJointId: "tip", bJointId: "branch", source: "manual" },
  ]);
  assert.deepEqual(bundle.anatomy.symmetryPairs, []);

  const updated = applyAnatomyOperation(added.bundle, {
    type: "update-symmetry-pair",
    previous: { aJointId: "branch", bJointId: "tip" },
    definition: { aJointId: "tip", bJointId: "root", source: "edited" },
  });
  assert.equal(updated.valid, true);
  assert.deepEqual(updated.bundle.anatomy.symmetryPairs, [
    { aJointId: "tip", bJointId: "root", source: "edited" },
  ]);

  const removed = applyAnatomyOperation(updated.bundle, {
    type: "remove-symmetry-pair",
    aJointId: "root",
    bJointId: "tip",
  });
  assert.equal(removed.valid, true);
  assert.deepEqual(removed.bundle.anatomy.symmetryPairs, []);
  assert.deepEqual(removed.removed.symmetryPairs, [
    { aJointId: "tip", bJointId: "root", source: "edited" },
  ]);
  assert.equal(validateAnatomyBundle(removed.bundle).valid, true);
});

test("symmetry pair operations reject self, duplicate, overlapping, and unknown pairs", () => {
  const bundle = makeBundle();
  bundle.anatomy.symmetryPairs = [];
  const self = applyAnatomyOperation(bundle, {
    type: "add-symmetry-pair",
    definition: { aJointId: "tip", bJointId: "tip" },
  });
  assert.equal(self.valid, false);
  assert.equal(self.bundle, bundle);
  assert.ok(self.errors.some((error) => error.code === "SELF_SYMMETRY_PAIR"));

  const first = applyAnatomyOperation(bundle, {
    type: "add-symmetry-pair",
    definition: { aJointId: "tip", bJointId: "branch" },
  });
  assert.equal(first.valid, true);
  const duplicate = applyAnatomyOperation(first.bundle, {
    type: "add-symmetry-pair",
    definition: { aJointId: "branch", bJointId: "tip" },
  });
  assert.equal(duplicate.valid, false);
  assert.equal(duplicate.bundle, first.bundle);
  assert.ok(duplicate.errors.some((error) => error.code === "DUPLICATE_SYMMETRY_PAIR"));

  const overlap = applyAnatomyOperation(first.bundle, {
    type: "add-symmetry-pair",
    definition: { aJointId: "tip", bJointId: "root" },
  });
  assert.equal(overlap.valid, false);
  assert.equal(overlap.bundle, first.bundle);
  assert.ok(overlap.errors.some((error) => error.code === "OVERLAPPING_SYMMETRY_PAIR"));

  const unknown = applyAnatomyOperation(bundle, {
    type: "add-symmetry-pair",
    definition: { aJointId: "tip", bJointId: "missing" },
  });
  assert.equal(unknown.valid, false);
  assert.equal(unknown.bundle, bundle);
  assert.ok(unknown.errors.some((error) => error.code === "UNKNOWN_SYMMETRY_JOINT"));

  const unknownRemove = applyAnatomyOperation(first.bundle, {
    type: "remove-symmetry-pair",
    aJointId: "root",
    bJointId: "branch",
  });
  assert.equal(unknownRemove.valid, false);
  assert.equal(unknownRemove.bundle, first.bundle);
});

test("symmetry pairs are never inferred from left/right joint ID names", () => {
  const bundle = makeBundle();
  bundle.anatomy.joints.push(
    { id: "lWing", label: "Left wing", side: "left" },
    { id: "rWing", label: "Right wing", side: "right" },
  );
  bundle.anatomy.segments.push(
    { id: "tip-lWing", fromJointId: "tip", toJointId: "lWing" },
    { id: "branch-rWing", fromJointId: "branch", toJointId: "rWing" },
  );
  for (const pose of bundle.poses) {
    pose.jointPositions.lWing = { x: 0.3, y: 0.2, z: 0 };
    pose.jointPositions.rWing = { x: 0.7, y: 0.2, z: 0 };
  }
  bundle.anatomy.symmetryPairs = [];
  assert.equal(validateAnatomyBundle(bundle).valid, true);
  const unchanged = applyAnatomyOperation(bundle, {
    type: "add-symmetry-pair",
    definition: { aJointId: "lWing", bJointId: "rWing" },
  });
  assert.equal(unchanged.valid, true);
  assert.deepEqual(bundle.anatomy.symmetryPairs, []);
  assert.deepEqual(unchanged.bundle.anatomy.symmetryPairs, [
    { aJointId: "lWing", bJointId: "rWing" },
  ]);
});


test("visual profile CRUD rejects incomplete renderer payloads without changing the bundle", () => {
  const bundle = makeBundle();
  const invalid = applyAnatomyOperation(bundle, {
    type: "add-visual-profile",
    profileType: "joints",
    definition: { id: "broken-profile", radius: -1 },
  });
  assert.equal(invalid.valid, false);
  assert.equal(invalid.bundle, bundle);
  assert.ok(invalid.errors.some((error) => error.code === "INVALID_VISUAL_PROFILE_KIND"));
  assert.ok(invalid.errors.some((error) => error.code === "INVALID_VISUAL_PROFILE_NUMBER"));
});

test("update-pose changes only the requested pose coordinates and preserves point metadata", () => {
  const bundle = makeBundle();
  const beforeAlternate = structuredClone(bundle.poses[1].jointPositions);
  const result = applyAnatomyOperation(bundle, {
    type: "update-pose",
    poseId: bundle.anatomy.referencePoseId,
    jointPositions: {
      pivot: { x: 0.52, y: 0.58, z: 0.04 },
      tip: { x: 0.42, y: 0.36 },
    },
  });

  assert.equal(result.valid, true);
  assert.deepEqual(result.bundle.poses[0].jointPositions.pivot, { x: 0.52, y: 0.58, z: 0.04 });
  assert.deepEqual(result.bundle.poses[0].jointPositions.tip, {
    x: 0.42, y: 0.36, z: 0, metadata: { origin: "reference" },
  });
  assert.deepEqual(result.bundle.poses[1].jointPositions, beforeAlternate);
  assert.equal(result.bundle.anatomy.referencePoseId, bundle.anatomy.referencePoseId);
  assert.equal(JSON.stringify(bundle), JSON.stringify(makeBundle()));
  assert.equal(validateAnatomyBundle(result.bundle).valid, true);
});

test("update-pose rejects missing poses, unknown joints, and invalid coordinates transactionally", () => {
  const bundle = makeBundle();
  const invalidOperations = [
    { type: "update-pose", poseId: "missing", jointPositions: { pivot: { x: 0.4, y: 0.5 } } },
    { type: "update-pose", poseId: bundle.anatomy.referencePoseId, jointPositions: { absent: { x: 0.4, y: 0.5 } } },
    { type: "update-pose", poseId: bundle.anatomy.referencePoseId, jointPositions: { pivot: { x: Infinity, y: 0.5 } } },
    { type: "update-pose", poseId: bundle.anatomy.referencePoseId, jointPositions: {} },
  ];
  const before = JSON.stringify(bundle);
  for (const operation of invalidOperations) {
    const result = applyAnatomyOperation(bundle, operation);
    assert.equal(result.valid, false);
    assert.equal(result.bundle, bundle);
    assert.equal(JSON.stringify(bundle), before);
  }
});
