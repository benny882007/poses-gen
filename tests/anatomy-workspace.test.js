import test from "node:test";
import assert from "node:assert/strict";
import { createAnatomyWorkspace } from "../anatomy-workspace.js";
import { validateAnatomyBundle } from "../anatomy-model.js";

function makeBundle() {
  return {
    anatomy: {
      id: "workspace-rig",
      label: "Workspace rig",
      schemaVersion: 1,
      referencePoseId: "workspace-rig:reference",
      joints: [
        { id: "root", label: "Root", side: "center" },
        { id: "pivot", label: "Pivot", side: "center" },
        { id: "tip", label: "Tip", side: "left" },
      ],
      segments: [
        { id: "root-pivot", fromJointId: "root", toJointId: "pivot" },
        { id: "pivot-tip", fromJointId: "pivot", toJointId: "tip" },
      ],
      constraints: [],
      surfaces: [],
      symmetryPairs: [],
      extension: { keep: true },
    },
    poses: [{
      id: "workspace-rig:reference",
      label: "Reference",
      anatomyId: "workspace-rig",
      jointPositions: {
        root: { x: 0.5, y: 0.8, z: 0, metadata: { origin: "fixture" } },
        pivot: { x: 0.5, y: 0.5, z: 0 },
        tip: { x: 0.7, y: 0.3, z: 0 },
        futureJoint: { x: 0.9, y: 0.1, z: 0, extension: true },
      },
    }],
    visualProfiles: { joints: [], segments: [], surfaces: [] },
    bundleExtension: { retained: ["alpha", "beta"] },
  };
}

test("workspace applies operations atomically and returns defensive bundle copies", () => {
  const source = makeBundle();
  const workspace = createAnatomyWorkspace(source);
  const result = workspace.apply({ type: "rename-joint", jointId: "pivot", label: "Hip" });

  assert.equal(result.valid, true);
  assert.equal(result.recorded, true);
  assert.equal(result.bundle.anatomy.joints.find((joint) => joint.id === "pivot").label, "Hip");
  assert.equal(source.anatomy.joints.find((joint) => joint.id === "pivot").label, "Pivot");
  assert.equal(workspace.undoCount, 1);

  result.bundle.anatomy.joints[1].label = "External mutation";
  const exposed = workspace.getBundle();
  exposed.anatomy.joints[1].label = "Another external mutation";
  assert.equal(workspace.getBundle().anatomy.joints[1].label, "Hip");
  assert.equal(workspace.getBundle().poses[0].jointPositions.futureJoint.extension, true);
  assert.deepEqual(workspace.getBundle().bundleExtension, { retained: ["alpha", "beta"] });
});

test("workspace undo and redo restore complete anatomy bundles", () => {
  const workspace = createAnatomyWorkspace(makeBundle());
  workspace.apply({ type: "rename-joint", jointId: "pivot", label: "Hip" });
  workspace.apply({ type: "update-segment", segmentId: "pivot-tip", definition: {
    id: "pivot-tip",
    fromJointId: "pivot",
    toJointId: "tip",
    role: "forearm",
    customSegmentData: { preserved: true },
  } });

  const undone = workspace.undo();
  assert.equal(undone.anatomy.joints.find((joint) => joint.id === "pivot").label, "Hip");
  assert.equal(undone.anatomy.segments.find((segment) => segment.id === "pivot-tip").role, undefined);
  assert.equal(workspace.canRedo, true);

  const redone = workspace.redo();
  assert.equal(redone.anatomy.segments.find((segment) => segment.id === "pivot-tip").role, "forearm");
  assert.deepEqual(redone.anatomy.segments.find((segment) => segment.id === "pivot-tip").customSegmentData,
    { preserved: true });
  assert.equal(validateAnatomyBundle(redone).valid, true);
});

test("failed operations and no-ops do not change workspace history or clear redo", () => {
  const workspace = createAnatomyWorkspace(makeBundle());
  workspace.apply({ type: "rename-joint", jointId: "pivot", label: "Hip" });
  workspace.undo();
  assert.equal(workspace.canRedo, true);

  const noOp = workspace.apply({ type: "rename-joint", jointId: "pivot", label: "Pivot" });
  assert.equal(noOp.valid, true);
  assert.equal(noOp.recorded, false);
  assert.equal(workspace.canRedo, true);
  assert.equal(workspace.undoCount, 0);

  const failed = workspace.apply({ type: "rename-joint", jointId: "missing", label: "Unknown" });
  assert.equal(failed.valid, false);
  assert.equal(failed.recorded, false);
  assert.equal(workspace.canRedo, true);
  assert.equal(workspace.getBundle().anatomy.joints[1].label, "Pivot");
  assert.deepEqual(workspace.redo().anatomy.joints[1].label, "Hip");
});

test("new operation after undo clears redo history", () => {
  const workspace = createAnatomyWorkspace(makeBundle());
  workspace.apply({ type: "rename-joint", jointId: "pivot", label: "Hip" });
  workspace.undo();
  workspace.apply({ type: "rename-joint", jointId: "tip", label: "Toe" });

  assert.equal(workspace.canRedo, false);
  assert.equal(workspace.redoCount, 0);
  assert.equal(workspace.getBundle().anatomy.joints.find((joint) => joint.id === "tip").label, "Toe");
});

test("workspace history is bounded to the configured 5–15 snapshots", () => {
  const workspace = createAnatomyWorkspace(makeBundle(), { limit: 5 });
  for (let index = 0; index < 8; index += 1) {
    workspace.apply({ type: "rename-joint", jointId: "pivot", label: `Pivot ${index}` });
  }
  assert.equal(workspace.undoCount, 5);
  for (let index = 0; index < 5; index += 1) assert.ok(workspace.undo());
  assert.equal(workspace.undo(), null);
  assert.equal(workspace.getBundle().anatomy.joints[1].label, "Pivot 2");

  assert.throws(() => createAnatomyWorkspace(makeBundle(), { limit: 4 }), RangeError);
  assert.throws(() => createAnatomyWorkspace(makeBundle(), { limit: 16 }), RangeError);
});

test("workspace reset validates first and clears both history stacks", () => {
  const workspace = createAnatomyWorkspace(makeBundle());
  workspace.apply({ type: "rename-joint", jointId: "pivot", label: "Hip" });
  workspace.undo();

  const replacement = makeBundle();
  replacement.anatomy.label = "Replacement rig";
  const reset = workspace.reset(replacement);
  assert.equal(reset.anatomy.label, "Replacement rig");
  assert.equal(workspace.canUndo, false);
  assert.equal(workspace.canRedo, false);

  const before = workspace.getBundle();
  const invalid = makeBundle();
  invalid.poses[0].jointPositions.tip.x = Number.NaN;
  assert.throws(() => workspace.reset(invalid), TypeError);
  assert.deepEqual(workspace.getBundle(), before);
});

test("workspace undo restores removed subtrees and their pose points", () => {
  const workspace = createAnatomyWorkspace(makeBundle());
  const removed = workspace.apply({ type: "remove-subtree", jointId: "tip" });
  assert.equal(removed.valid, true);
  assert.equal(removed.removed.joints[0].id, "tip");
  assert.equal(Object.hasOwn(workspace.getBundle().poses[0].jointPositions, "tip"), false);

  const restored = workspace.undo();
  assert.equal(restored.anatomy.joints.some((joint) => joint.id === "tip"), true);
  assert.deepEqual(restored.poses[0].jointPositions.tip, { x: 0.7, y: 0.3, z: 0 });
  assert.equal(validateAnatomyBundle(restored).valid, true);
});

test("workspace rejects invalid initial bundles without exposing a partial editor state", () => {
  const invalid = makeBundle();
  invalid.anatomy.segments.pop();
  assert.throws(() => createAnatomyWorkspace(invalid), (error) => {
    assert.equal(error instanceof TypeError, true);
    assert.ok(Array.isArray(error.validationErrors));
    return true;
  });
});

test("reference-pose coordinate edits participate in workspace undo and redo", () => {
  const source = makeBundle();
  const workspace = createAnatomyWorkspace(source);
  const before = workspace.getBundle();
  const result = workspace.apply({
    type: "update-pose",
    poseId: source.anatomy.referencePoseId,
    jointPositions: { tip: { x: 0.62, y: 0.24, z: 0.1 } },
  });

  assert.equal(result.valid, true);
  assert.equal(result.recorded, true);
  assert.deepEqual(workspace.getBundle().poses[0].jointPositions.tip,
    { x: 0.62, y: 0.24, z: 0.1 });
  assert.deepEqual(workspace.undo(), before);
  assert.deepEqual(workspace.redo().poses[0].jointPositions.tip,
    { x: 0.62, y: 0.24, z: 0.1 });
});
