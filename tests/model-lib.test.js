import test from "node:test";
import assert from "node:assert/strict";
import { SPECIES, clonePose } from "../model-data.js";
import { dragJoint, flipPose, nearest, projectJoint, restLengths } from "../model-lib.js";

test("all built-in species presets define every required joint", () => {
  for (const species of SPECIES) {
    assert.ok(species.presets.length > 0, species.id);
    for (const preset of species.presets) {
      for (const joint of species.joints) {
        assert.ok(preset.pose[joint.id], `${species.id}/${preset.id}: missing ${joint.id}`);
        assert.ok(Number.isFinite(preset.pose[joint.id].x));
        assert.ok(Number.isFinite(preset.pose[joint.id].y));
        assert.ok(Number.isFinite(preset.pose[joint.id].z ?? 0));
      }
    }
  }
});

test("clonePose preserves the depth coordinate", () => {
  const source = { root: { x: 0.2, y: 0.3, z: 0.7 } };
  const cloned = clonePose(source);
  assert.deepEqual(cloned.root, source.root);
  assert.notEqual(cloned.root, source.root);
});

test("dragging a root preserves depth for it and all descendants", () => {
  const species = {
    joints: [
      { id: "root", parent: null, flex: 0 },
      { id: "child", parent: "root", flex: 180 },
      { id: "tip", parent: "child", flex: 180 },
    ],
  };
  const pose = {
    root: { x: 0.3, y: 0.3, z: 0.2 },
    child: { x: 0.4, y: 0.3, z: 0.4 },
    tip: { x: 0.5, y: 0.3, z: 0.6 },
  };
  const moved = dragJoint(species, pose, restLengths(species, pose), "root", 0.4, 0.4, false);
  assert.equal(moved.root.z, 0.2);
  assert.equal(moved.child.z, 0.4);
  assert.equal(moved.tip.z, 0.6);
  assert.notEqual(moved.tip.x, pose.tip.x);
});

test("dragging a child preserves its own depth and descendants' depth", () => {
  const species = {
    joints: [
      { id: "root", parent: null, flex: 0 },
      { id: "child", parent: "root", flex: 180 },
      { id: "tip", parent: "child", flex: 180 },
    ],
  };
  const pose = {
    root: { x: 0.2, y: 0.2, z: -0.1 },
    child: { x: 0.4, y: 0.2, z: 0.3 },
    tip: { x: 0.6, y: 0.2, z: 0.8 },
  };
  const moved = dragJoint(species, pose, restLengths(species, pose), "child", 0.4, 0.4, false);
  assert.equal(moved.child.z, 0.3);
  assert.equal(moved.tip.z, 0.8);
});

test("dragging a joint preserves its 3D bone length when depth differs", () => {
  const species = {
    joints: [
      { id: "root", parent: null, flex: 0 },
      { id: "child", parent: "root", flex: 180 },
    ],
  };
  const pose = {
    root: { x: 0.2, y: 0.2, z: -0.2 },
    child: { x: 0.4, y: 0.2, z: 0.2 },
  };
  const lengths = restLengths(species, pose);
  const moved = dragJoint(species, pose, lengths, "child", 0.2, 0.5, false);
  assert.ok(Math.abs(restLengths(species, moved).child - lengths.child) < 1e-10);
});

test("flipPose mirrors X while preserving depth", () => {
  const species = { joints: [{ id: "root", parent: null }] };
  const flipped = flipPose(species, { root: { x: 0.2, y: 0.4, z: 0.75 } });
  assert.deepEqual(flipped.root, { x: 0.8, y: 0.4, z: 0.75 });
});

test("hit testing uses the same depth projection as rendering", () => {
  const point = { x: 0.2, y: 0.3, z: 0.5 };
  const projected = projectJoint(point, 100, 100);
  assert.equal(nearest("human", { head: point }, projected.x, projected.y, 100, 100), "head");
});
