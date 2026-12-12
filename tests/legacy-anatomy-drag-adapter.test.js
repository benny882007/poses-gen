import test from "node:test";
import assert from "node:assert/strict";
import { SPECIES } from "../model-data.js";
import {
  createLegacyAnatomyDragAdapter,
} from "../legacy-anatomy-drag-adapter.js";
import {
  dragJoint,
  poseRestAngles,
  restLengths,
  rotatePose3D,
} from "../model-lib.js";

test("legacy drag adapter converts every built-in species", () => {
  for (const species of SPECIES) {
    const adapter = createLegacyAnatomyDragAdapter(species);
    assert.equal(adapter.valid, true, species.id);
    assert.equal(adapter.anatomy.id, species.id);
    assert.equal(adapter.referencePose.id, adapter.anatomy.referencePoseId);
  }
});

test("adapter preserves legacy drag behavior across all built-in presets", () => {
  let compared = 0;
  for (const species of SPECIES) {
    const adapter = createLegacyAnatomyDragAdapter(species);
    const reference = adapter.referencePose.jointPositions;
    const restAngles = poseRestAngles(species, reference);

    for (const preset of species.presets) {
      const pose = preset.pose;
      const lengths = restLengths(species, pose);
      for (const joint of species.joints) {
        if (!joint.parent || !pose[joint.id] || !pose[joint.parent]) continue;
        const pivot = pose[joint.parent];
        const point = pose[joint.id];
        const dx = point.x - pivot.x;
        const dy = point.y - pivot.y;
        const length = Math.hypot(dx, dy);
        if (length <= 1e-8 || lengths[joint.id] <= 1e-8) continue;

        const angle = Math.atan2(dy, dx) + 0.02;
        const targetX = pivot.x + Math.cos(angle) * length;
        const targetY = pivot.y + Math.sin(angle) * length;
        const expected = dragJoint(
          species, pose, lengths, joint.id, targetX, targetY, true, restAngles,
        );
        const actual = adapter.drag(pose, joint.id, targetX, targetY);
        assert.notEqual(actual.status, "rejected",
          species.id + "/" + preset.id + "/" + joint.id + ": " + JSON.stringify(actual.error));
        for (const definition of species.joints) {
          assert.ok(Math.abs(actual.pose[definition.id].x - expected[definition.id].x) < 1e-8,
            species.id + "/" + preset.id + "/" + joint.id + "/" + definition.id + " x");
          assert.ok(Math.abs(actual.pose[definition.id].y - expected[definition.id].y) < 1e-8,
            species.id + "/" + preset.id + "/" + joint.id + "/" + definition.id + " y");
          assert.ok(Math.abs((actual.pose[definition.id].z ?? 0) - (expected[definition.id].z ?? 0)) < 1e-8,
            species.id + "/" + preset.id + "/" + joint.id + "/" + definition.id + " z");
        }
        compared += 1;
      }
    }
  }
  assert.ok(compared >= 100, "expected broad adapter coverage, got " + compared);
});

test("adapter uses a transient rotated reference without mutating its source poses", () => {
  const species = SPECIES.find((item) => item.id === "human");
  const adapter = createLegacyAnatomyDragAdapter(species);
  const rotated = rotatePose3D(species.presets[0].pose, -90, 0, 0);
  const current = structuredClone(rotated);
  const reference = structuredClone(rotated);
  const joint = species.joints.find((item) => item.id === "rElbow");
  const pivot = current[joint.parent];
  const point = current[joint.id];
  const length = Math.hypot(point.x - pivot.x, point.y - pivot.y);
  const angle = Math.atan2(point.y - pivot.y, point.x - pivot.x) + 0.03;
  const result = adapter.drag(
    current,
    joint.id,
    pivot.x + Math.cos(angle) * length,
    pivot.y + Math.sin(angle) * length,
    { referencePoseMap: reference },
  );
  assert.notEqual(result.status, "rejected");
  assert.deepEqual(current, rotated);
  assert.deepEqual(reference, rotated);
});

test("adapter preserves unknown pose points and returns original pose on rejected edits", () => {
  const species = SPECIES.find((item) => item.id === "human");
  const adapter = createLegacyAnatomyDragAdapter(species);
  const pose = structuredClone(species.presets[0].pose);
  pose.extensionTail = { x: 0.7, y: 0.6, z: 0.2, marker: "keep" };
  const root = species.joints.find((item) => !item.parent);
  const rejected = adapter.drag(pose, root.id, Number.NaN, 0.5);
  assert.equal(rejected.status, "rejected");
  assert.equal(rejected.pose, pose);

  const joint = species.joints.find((item) => item.id === "head");
  const pivot = pose[joint.parent];
  const result = adapter.drag(pose, joint.id, pivot.x, pivot.y);
  assert.equal(result.status, "rejected");
  assert.equal(result.pose, pose);
  assert.deepEqual(pose.extensionTail, { x: 0.7, y: 0.6, z: 0.2, marker: "keep" });
});
