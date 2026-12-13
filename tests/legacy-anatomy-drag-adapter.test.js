import test from "node:test";
import assert from "node:assert/strict";
import { SPECIES } from "../model-data.js";
import {
  createLegacyAnatomyDragAdapter,
} from "../legacy-anatomy-drag-adapter.js";
import {
  tryDragJoint,
  tryPoseRestAngles,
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
    for (const preset of species.presets) {
      const pose = preset.pose;
      for (const joint of species.joints) {
        if (!joint.parent || !pose[joint.id] || !pose[joint.parent]) continue;
        const pivot = pose[joint.parent];
        const point = pose[joint.id];
        const dx = point.x - pivot.x;
        const dy = point.y - pivot.y;
        const length = Math.hypot(dx, dy);
        if (length <= 1e-8) continue;

        const angle = Math.atan2(dy, dx) + 0.02;
        const targetX = pivot.x + Math.cos(angle) * length;
        const targetY = pivot.y + Math.sin(angle) * length;
        // This is the actual legacy UI path: restAngles is null for ordinary drags.
        const expected = tryDragJoint(
          species, pose, joint.id, targetX, targetY, true, null,
        );
        const actual = adapter.drag(pose, joint.id, targetX, targetY);
        assert.equal(actual.status, expected.status,
          species.id + "/" + preset.id + "/" + joint.id + ": " + JSON.stringify(actual.error));
        for (const definition of species.joints) {
          assert.ok(Math.abs(actual.pose[definition.id].x - expected.pose[definition.id].x) < 1e-8,
            species.id + "/" + preset.id + "/" + joint.id + "/" + definition.id +
            " x: expected " + expected.pose[definition.id].x + ", actual " + actual.pose[definition.id].x +
            "; joint=" + JSON.stringify(joint) +
            "; pivot=" + JSON.stringify(species.joints.find((item) => item.id === joint.parent)) +
            "; posePivot=" + JSON.stringify(pose[joint.parent]));
          assert.ok(Math.abs(actual.pose[definition.id].y - expected.pose[definition.id].y) < 1e-8,
            species.id + "/" + preset.id + "/" + joint.id + "/" + definition.id + " y");
          assert.ok(Math.abs((actual.pose[definition.id].z ?? 0) - (expected.pose[definition.id].z ?? 0)) < 1e-8,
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

test("adapter matches the legacy UI path for rotated poses across built-in species and presets", () => {
  let compared = 0;
  let boundaryDifferences = 0;
  const epsilon = 1e-8;

  for (const species of SPECIES) {
    const adapter = createLegacyAnatomyDragAdapter(species);
    for (const preset of species.presets) {
      const rotated = rotatePose3D(preset.pose, 13, -17, 9);
      const reference = structuredClone(rotated);
      const restResult = tryPoseRestAngles(species, rotated);
      assert.equal(restResult.error, null, species.id + "/" + preset.id);

      for (const joint of species.joints) {
        if (!joint.parent || !rotated[joint.id] || !rotated[joint.parent]) continue;
        const pivot = rotated[joint.parent];
        const point = rotated[joint.id];
        const dx = point.x - pivot.x;
        const dy = point.y - pivot.y;
        const length = Math.hypot(dx, dy);
        if (length <= epsilon) continue;

        const angle = Math.atan2(dy, dx) + Math.PI / 2;
        const targetX = pivot.x + Math.cos(angle) * length;
        const targetY = pivot.y + Math.sin(angle) * length;
        const expected = tryDragJoint(
          species, rotated, joint.id, targetX, targetY, true, restResult.angles,
        );
        const actual = adapter.drag(
          rotated, joint.id, targetX, targetY, { referencePoseMap: reference },
        );

        if (actual.status === "rejected" &&
            actual.error.code === "subtree-out-of-bounds" &&
            expected.status === "applied") {
          const parentId = joint.parent;
          const beforeLength = Math.hypot(
            rotated[joint.id].x - rotated[parentId].x,
            rotated[joint.id].y - rotated[parentId].y,
            (rotated[joint.id].z ?? 0) - (rotated[parentId].z ?? 0),
          );
          const legacyPoint = expected.pose[joint.id];
          const legacyParent = expected.pose[parentId];
          const legacyLength = Math.hypot(
            legacyPoint.x - legacyParent.x,
            legacyPoint.y - legacyParent.y,
            (legacyPoint.z ?? 0) - (legacyParent.z ?? 0),
          );
          assert.ok(legacyLength < beforeLength - epsilon,
            species.id + "/" + preset.id + "/" + joint.id +
            " boundary divergence must shorten the legacy incoming segment");
          assert.strictEqual(actual.pose, rotated,
            "rejected adapter drag must retain the original pose");
          boundaryDifferences += 1;
          continue;
        }
        assert.equal(actual.status, expected.status,
          species.id + "/" + preset.id + "/" + joint.id +
          ": " + JSON.stringify(actual.error));
        if (expected.status === "applied") {
          for (const definition of species.joints) {
            const a = actual.pose[definition.id];
            const e = expected.pose[definition.id];
            assert.ok(Math.abs(a.x - e.x) < 1e-8,
              species.id + "/" + preset.id + "/" + joint.id + "/" + definition.id + " x");
            assert.ok(Math.abs(a.y - e.y) < 1e-8,
              species.id + "/" + preset.id + "/" + joint.id + "/" + definition.id + " y");
            assert.ok(Math.abs((a.z ?? 0) - (e.z ?? 0)) < 1e-8,
              species.id + "/" + preset.id + "/" + joint.id + "/" + definition.id + " z");
          }
        }
        compared += 1;
      }
    }
  }

  assert.ok(compared >= 40, "expected rotated differential coverage, got " + compared);
  assert.ok(compared >= 40,
    "expected broad rotated comparisons; boundary differences observed: " + boundaryDifferences);
});

test("adapter rejects a clipped non-root drag without inheriting legacy bone shortening", () => {
  const baseSpecies = SPECIES.find((item) => item.id === "human");
  const preset = baseSpecies.presets.find((item) => item.id === "stand");
  const pose = structuredClone(preset.pose);
  pose.rShoulder = { x: 0.4, y: 0.5, z: 0 };
  pose.rElbow = { x: 0.4, y: 0.7, z: 0 };
  pose.rWrist = { x: 0.95, y: 0.7, z: 0 };
  const species = {
    ...baseSpecies,
    presets: baseSpecies.presets.map((item) =>
      item.id === preset.id ? { ...item, pose } : item),
  };
  const adapter = createLegacyAnatomyDragAdapter(species);
  assert.equal(adapter.valid, true, JSON.stringify(adapter.errors));
  const sourcePose = structuredClone(pose);
  const epsilon = 1e-8;

  const targetAngle = 30 * Math.PI / 180;
  const targetX = pose.rShoulder.x + 0.2 * Math.cos(targetAngle);
  const targetY = pose.rShoulder.y + 0.2 * Math.sin(targetAngle);
  const beforeLength = Math.hypot(
    pose.rElbow.x - pose.rShoulder.x,
    pose.rElbow.y - pose.rShoulder.y,
  );
  const legacy = tryDragJoint(
    species, pose, "rElbow", targetX, targetY, false,
  );
  const actual = adapter.drag(
    pose, "rElbow", targetX, targetY,
    { enforceConstraints: false, referencePoseMap: pose },
  );

  assert.equal(legacy.status, "applied");
  assert.ok(Math.hypot(
    legacy.pose.rElbow.x - legacy.pose.rShoulder.x,
    legacy.pose.rElbow.y - legacy.pose.rShoulder.y,
  ) < beforeLength - epsilon);
  assert.equal(actual.status, "rejected");
  assert.equal(actual.error.code, "subtree-out-of-bounds");
  assert.strictEqual(actual.pose, pose);
  assert.deepEqual(pose, sourcePose);
});

test("adapter matches legacy drag when hinge constraints are disabled", () => {
  let compared = 0;
  for (const species of SPECIES) {
    const adapter = createLegacyAnatomyDragAdapter(species);
    for (const preset of species.presets) {
      for (const joint of species.joints) {
        if (!joint.parent) continue;
        const pivot = preset.pose[joint.parent];
        const point = preset.pose[joint.id];
        if (!pivot || !point) continue;
        const dx = point.x - pivot.x;
        const dy = point.y - pivot.y;
        const length = Math.hypot(dx, dy);
        if (length <= 1e-8) continue;
        const angle = Math.atan2(dy, dx) + Math.PI / 180;
        const targetX = pivot.x + Math.cos(angle) * length;
        const targetY = pivot.y + Math.sin(angle) * length;
        const expected = tryDragJoint(
          species, preset.pose, joint.id, targetX, targetY, false, null,
        );
        const actual = adapter.drag(
          preset.pose, joint.id, targetX, targetY, { enforceConstraints: false },
        );
        assert.equal(actual.status, expected.status,
          species.id + "/" + preset.id + "/" + joint.id);
        if (expected.status === "applied") {
          for (const definition of species.joints) {
            assert.ok(Math.abs(actual.pose[definition.id].x - expected.pose[definition.id].x) < 1e-8);
            assert.ok(Math.abs(actual.pose[definition.id].y - expected.pose[definition.id].y) < 1e-8);
          }
        }
        compared += 1;
      }
    }
  }
  assert.ok(compared >= 100, "expected broad unconstrained adapter coverage, got " + compared);
});

test("adapter preserves unknown pose points and returns original pose on rejected edits", () => {
  const species = SPECIES.find((item) => item.id === "human");
  const adapter = createLegacyAnatomyDragAdapter(species);
  const pose = structuredClone(species.presets[0].pose);
  pose.extensionTail = { x: 0.7, y: 0.6, z: 0.2, marker: "keep" };
  pose.rElbow.marker = "joint-metadata";
  const root = species.joints.find((item) => !item.parent);
  const rejected = adapter.drag(pose, root.id, Number.NaN, 0.5);
  assert.equal(rejected.status, "rejected");
  assert.equal(rejected.pose, pose);

  const joint = species.joints.find((item) => item.id === "head");
  const pivot = pose[joint.parent];
  const zeroTarget = adapter.drag(pose, joint.id, pivot.x, pivot.y);
  assert.equal(zeroTarget.status, "rejected");
  assert.equal(zeroTarget.error.code, "zero-target-direction");
  assert.equal(zeroTarget.pose, pose);

  const zeroLengthPose = structuredClone(pose);
  zeroLengthPose.head = { ...zeroLengthPose.neck };
  const zeroLength = adapter.drag(zeroLengthPose, "head", pivot.x + 0.1, pivot.y);
  assert.equal(zeroLength.status, "rejected");
  assert.equal(zeroLength.error.code, "zero-segment-length");
  assert.equal(zeroLength.pose, zeroLengthPose);

  const elbow = species.joints.find((item) => item.id === "rElbow");
  const elbowPivot = pose[elbow.parent];
  const elbowPoint = pose[elbow.id];
  const angle = Math.atan2(
    elbowPoint.y - elbowPivot.y, elbowPoint.x - elbowPivot.x,
  ) + 0.03;
  const length = Math.hypot(
    elbowPoint.x - elbowPivot.x, elbowPoint.y - elbowPivot.y,
  );
  const applied = adapter.drag(
    pose, elbow.id,
    elbowPivot.x + Math.cos(angle) * length,
    elbowPivot.y + Math.sin(angle) * length,
  );
  assert.equal(applied.status, "applied");
  assert.deepEqual(applied.pose.extensionTail, pose.extensionTail);
  assert.equal(applied.pose.rElbow.marker, "joint-metadata");
  assert.deepEqual(pose.extensionTail, { x: 0.7, y: 0.6, z: 0.2, marker: "keep" });
  assert.equal(pose.rElbow.marker, "joint-metadata");
});
