import test from "node:test";
import assert from "node:assert/strict";
import { SPECIES, clonePose } from "../model-data.js";
import { dragJoint, flipPose, nearest, projectJoint, restLengths, rotatePose3D } from "../model-lib.js";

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

test("joint flex limit is taken from the pivot joint", () => {
  const species = {
    joints: [
      { id: "root", parent: null, flex: 0, hyperext: 0 },
      { id: "pivot", parent: "root", flex: 30, hyperext: 10 },
      { id: "tip", parent: "pivot", flex: 170, hyperext: 80 },
    ],
  };
  const pose = {
    root: { x: 0.2, y: 0.5, z: 0 },
    pivot: { x: 0.4, y: 0.5, z: 0 },
    tip: { x: 0.6, y: 0.5, z: 0 },
  };
  const moved = dragJoint(species, pose, restLengths(species, pose), "tip", 0.4, 0.9, true);
  const angle = Math.atan2(moved.tip.y - moved.pivot.y, moved.tip.x - moved.pivot.x);
  assert.ok(Math.abs(angle - Math.PI / 6) < 1e-10);
});

test("joint hyperextension limit constrains the opposite direction", () => {
  const species = {
    joints: [
      { id: "root", parent: null, flex: 0, hyperext: 0 },
      { id: "pivot", parent: "root", flex: 30, hyperext: 10 },
      { id: "tip", parent: "pivot", flex: 170, hyperext: 80 },
    ],
  };
  const pose = {
    root: { x: 0.2, y: 0.5, z: 0 },
    pivot: { x: 0.4, y: 0.5, z: 0 },
    tip: { x: 0.6, y: 0.5, z: 0 },
  };
  const moved = dragJoint(species, pose, restLengths(species, pose), "tip", 0.4, 0.1, true);
  const angle = Math.atan2(moved.tip.y - moved.pivot.y, moved.tip.x - moved.pivot.x);
  assert.ok(Math.abs(angle + Math.PI / 18) < 1e-10);
});

test("dragging a root near the canvas edge moves its chain rigidly", () => {
  const species = {
    joints: [
      { id: "root", parent: null, flex: 0 },
      { id: "child", parent: "root", flex: 180 },
      { id: "tip", parent: "child", flex: 180 },
    ],
  };
  const pose = {
    root: { x: 0.7, y: 0.4, z: 0 },
    child: { x: 0.86, y: 0.4, z: 0 },
    tip: { x: 0.94, y: 0.4, z: 0 },
  };
  const lengths = restLengths(species, pose);
  const moved = dragJoint(species, pose, lengths, "root", 0.95, 0.4, false);

  assert.ok(moved.root.x < 0.95, "the requested move is limited by the chain boundary");
  assert.ok(Math.abs(restLengths(species, moved).child - lengths.child) < 1e-10);
  assert.ok(Math.abs(restLengths(species, moved).tip - lengths.tip) < 1e-10);
  assert.ok(moved.tip.x <= 0.98);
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


test("rotatePose3D rotates around each axis without changing distance from center", () => {
  const source = { point: { x: 0.6, y: 0.5, z: 0 } };
  const xRotated = rotatePose3D(source, 0, 0, 90);
  assert.ok(Math.abs(xRotated.point.x - 0.5) < 1e-10);
  assert.ok(Math.abs(xRotated.point.y - 0.6) < 1e-10);

  const yRotated = rotatePose3D(source, 0, 90, 0);
  assert.ok(Math.abs(yRotated.point.x - 0.5) < 1e-10);
  assert.ok(Math.abs(yRotated.point.z + 0.1) < 1e-10);

  const xAxisSource = { point: { x: 0.5, y: 0.6, z: 0 } };
  const xAxisRotated = rotatePose3D(xAxisSource, 90, 0, 0);
  assert.ok(Math.abs(xAxisRotated.point.y - 0.5) < 1e-10);
  assert.ok(Math.abs(xAxisRotated.point.z - 0.1) < 1e-10);
});

test("rotatePose3D applies X then Y then Z and preserves 3D radius", () => {
  const source = { point: { x: 0.63, y: 0.42, z: 0.17 } };
  const rotated = rotatePose3D(source, 31, -47, 83);
  const radius = (p) => Math.hypot(p.x - 0.5, p.y - 0.5, p.z);
  assert.ok(Math.abs(radius(rotated.point) - radius(source.point)) < 1e-10);
  assert.ok(Number.isFinite(rotated.point.x));
  assert.ok(Number.isFinite(rotated.point.y));
  assert.ok(Number.isFinite(rotated.point.z));
});


test("flipping every built-in preset twice restores all joint coordinates", () => {
  for (const species of SPECIES) {
    for (const preset of species.presets) {
      const twice = flipPose(species, flipPose(species, preset.pose));
      for (const joint of species.joints) {
        const original = preset.pose[joint.id];
        const restored = twice[joint.id];
        assert.ok(Math.abs(restored.x - original.x) < 1e-12, `${species.id}/${preset.id}/${joint.id}: x`);
        assert.ok(Math.abs(restored.y - original.y) < 1e-12, `${species.id}/${preset.id}/${joint.id}: y`);
        assert.ok(Math.abs(restored.z - (original.z ?? 0)) < 1e-12, `${species.id}/${preset.id}/${joint.id}: z`);
      }
    }
  }
});


test("flipPose swaps every built-in mirrored joint pair", () => {
  for (const species of SPECIES) {
    const ids = new Set(species.joints.map((joint) => joint.id));
    const pairs = [];
    for (const id of ids) {
      if (id.startsWith("r") && ids.has("l" + id.slice(1))) {
        pairs.push([id, "l" + id.slice(1)]);
      }
    }
    for (const [rightPrefix, leftPrefix] of [["fr", "fl"], ["rr", "rl"]]) {
      for (const id of ids) {
        if (id.startsWith(rightPrefix)) {
          const other = leftPrefix + id.slice(rightPrefix.length);
          if (ids.has(other)) pairs.push([id, other]);
        }
      }
    }
    if (ids.has("finL") && ids.has("finR")) pairs.push(["finL", "finR"]);

    for (const preset of species.presets) {
      const flipped = flipPose(species, preset.pose);
      for (const [a, b] of pairs) {
        const originalA = preset.pose[a];
        const originalB = preset.pose[b];
        assert.ok(originalA && originalB, `${species.id}/${preset.id}: missing pair ${a}/${b}`);
        assert.ok(Math.abs(flipped[a].x - (1 - originalB.x)) < 1e-12,
          `${species.id}/${preset.id}/${a}: mirrored X must come from ${b}`);
        assert.equal(flipped[a].y, originalB.y,
          `${species.id}/${preset.id}/${a}: Y must come from ${b}`);
        assert.equal(flipped[a].z ?? 0, originalB.z ?? 0,
          `${species.id}/${preset.id}/${a}: Z must come from ${b}`);
        assert.ok(Math.abs(flipped[b].x - (1 - originalA.x)) < 1e-12,
          `${species.id}/${preset.id}/${b}: mirrored X must come from ${a}`);
      }
    }
  }
});
