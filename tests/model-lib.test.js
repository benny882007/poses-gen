import test from "node:test";
import assert from "node:assert/strict";
import { SPECIES, clonePose } from "../model-data.js";
import { dragJoint, flipPose, nearest, normalizeStoredPose, normalizeStoredRotation, poseJson, poseRestAngles, projectJoint, restLengths, rotatePose3D, tryDragJoint, tryPoseRestAngles } from "../model-lib.js";

test("stored rotations migrate the legacy Z field and normalize all axes", () => {
  assert.deepEqual(normalizeStoredRotation({ rotation: 270 }), {
    rotX: 0, rotY: 0, rotZ: -90,
  });
  assert.deepEqual(normalizeStoredRotation({ rotX: 190, rotY: -200, rotZ: 45, rotation: 90 }), {
    rotX: -170, rotY: 160, rotZ: 45,
  });
  assert.deepEqual(normalizeStoredRotation({ rotX: "90", rotY: Infinity, rotation: NaN }), {
    rotX: 0, rotY: 0, rotZ: 0,
  });
  assert.deepEqual(normalizeStoredRotation({ rotX: Number.MAX_VALUE, rotY: -Number.MAX_VALUE }), {
    rotX: Number.MAX_VALUE % 360 > 180 ? Number.MAX_VALUE % 360 - 360 : Number.MAX_VALUE % 360,
    rotY: -Number.MAX_VALUE % 360 < -180 ? -Number.MAX_VALUE % 360 + 360 : -Number.MAX_VALUE % 360,
    rotZ: 0,
  });
  assert.deepEqual(normalizeStoredRotation(null), {
    rotX: 0, rotY: 0, rotZ: 0,
  });
});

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

test("all species have a valid acyclic joint tree and consistent references", () => {
  for (const species of SPECIES) {
    const ids = new Set(species.joints.map((joint) => joint.id));
    assert.equal(ids.size, species.joints.length, `${species.id}: duplicate joint IDs`);
    assert.equal(species.joints.filter((joint) => !joint.parent).length, 1,
      `${species.id}: expected exactly one root`);

    for (const joint of species.joints) {
      if (joint.parent) assert.ok(ids.has(joint.parent),
        `${species.id}/${joint.id}: missing parent ${joint.parent}`);
      assert.ok(Number.isFinite(joint.flex) && joint.flex >= 0,
        `${species.id}/${joint.id}: invalid flex`);
      assert.ok(Number.isFinite(joint.hyperext) && joint.hyperext >= 0,
        `${species.id}/${joint.id}: invalid hyperextension`);
      assert.ok(joint.bendSign === 1 || joint.bendSign === -1,
        `${species.id}/${joint.id}: bendSign must be +1 or -1`);

      const seen = new Set([joint.id]);
      let parentId = joint.parent;
      while (parentId) {
        assert.ok(!seen.has(parentId), `${species.id}/${joint.id}: parent cycle at ${parentId}`);
        seen.add(parentId);
        parentId = species.joints.find((item) => item.id === parentId)?.parent ?? null;
      }
    }

    for (const preset of species.presets) {
      for (const id of Object.keys(preset.pose)) {
        assert.ok(ids.has(id), `${species.id}/${preset.id}: unknown pose joint ${id}`);
      }
    }
    for (const membrane of species.membranes) {
      for (const id of membrane) {
        assert.ok(ids.has(id), `${species.id}: membrane references unknown joint ${id}`);
      }
    }
  }
});

test("all species define finite edge rest angles from their reference presets", () => {
  for (const species of SPECIES) {
    const preset = species.presets[0];
    const byId = new Map(species.joints.map((joint) => [joint.id, joint]));
    for (const joint of species.joints) {
      assert.ok(Number.isFinite(joint.restAngle), `${species.id}/${joint.id}: missing rest angle`);
      const pivot = byId.get(joint.parent);
      if (!pivot?.parent) continue;
      const grandparentPoint = preset.pose[pivot.parent];
      const pivotPoint = preset.pose[pivot.id];
      const childPoint = preset.pose[joint.id];
      const incoming = Math.atan2(pivotPoint.y - grandparentPoint.y, pivotPoint.x - grandparentPoint.x);
      const outgoing = Math.atan2(childPoint.y - pivotPoint.y, childPoint.x - pivotPoint.x);
      let delta = outgoing - incoming;
      while (delta > Math.PI) delta -= 2 * Math.PI;
      while (delta < -Math.PI) delta += 2 * Math.PI;
      const expected = delta * 180 / Math.PI * (joint.bendSign ?? 1);
      assert.ok(Math.abs(joint.restAngle - expected) < 1e-10,
        `${species.id}/${joint.id}: rest angle does not match reference pose`);
    }
  }
});

test("dragging a joint to its reference-pose position does not clamp it", () => {
  for (const species of SPECIES) {
    const referencePose = species.presets[0].pose;
    const lengths = restLengths(species, referencePose);
    for (const joint of species.joints) {
      const point = referencePose[joint.id];
      const moved = dragJoint(species, referencePose, lengths, joint.id, point.x, point.y, true);
      assert.ok(Math.abs(moved[joint.id].x - point.x) < 1e-10,
        `${species.id}/${joint.id}: reference X changed`);
      assert.ok(Math.abs(moved[joint.id].y - point.y) < 1e-10,
        `${species.id}/${joint.id}: reference Y changed`);
    }
  }
});


test("stored-pose normalization preserves old joints and fills newly added joints", () => {
  const species = SPECIES.find((item) => item.id === "human");
  const fallback = species.presets[0].pose;
  const saved = {
    pelvis: { x: 0.21, y: 0.31 },
    head: { x: 0.72, y: 0.18, z: 0.4 },
    removedFromCurrentSchema: { x: 99, y: 99 },
  };
  const restored = normalizeStoredPose(species, saved);
  assert.ok(restored);
  assert.deepEqual(restored.pelvis, { x: 0.21, y: 0.31, z: 0 });
  assert.deepEqual(restored.head, { x: 0.72, y: 0.18, z: 0.4 });
  assert.deepEqual(restored.rShoulder, {
    x: fallback.rShoulder.x, y: fallback.rShoulder.y, z: 0,
  });
  assert.deepEqual(restored.removedFromCurrentSchema, { x: 99, y: 99, z: 0 });
});

test("stored-pose normalization rejects empty or wholly invalid poses", () => {
  const species = SPECIES.find((item) => item.id === "human");
  assert.equal(normalizeStoredPose(species, null), null);
  assert.equal(normalizeStoredPose(species, {}), null);
  assert.equal(normalizeStoredPose(species, {
    pelvis: { x: "0.5", y: 0.5 },
  }), null);
});

test("stored-pose normalization replaces malformed points without losing valid ones", () => {
  const species = SPECIES.find((item) => item.id === "human");
  const restored = normalizeStoredPose(species, {
    pelvis: { x: 0.25, y: 0.75, z: 0.2 },
    head: { x: NaN, y: 0.2 },
  });
  assert.ok(restored);
  assert.deepEqual(restored.pelvis, { x: 0.25, y: 0.75, z: 0.2 });
  assert.deepEqual(restored.head, { ...species.presets[0].pose.head, z: 0 });
});

test("clonePose preserves the depth coordinate", () => {
  const source = { root: { x: 0.2, y: 0.3, z: 0.7 } };
  const cloned = clonePose(source);
  assert.deepEqual(cloned.root, source.root);
  assert.notEqual(cloned.root, source.root);
});

test("poseJson exports every joint in pixel coordinates and preserves depth", () => {
  const species = SPECIES.find((item) => item.id === "human");
  const preset = species.presets[0];
  const width = 512;
  const height = 768;
  const exported = poseJson(species, preset.pose, width, height);

  assert.equal(exported.species, species.id);
  assert.equal(exported.width, width);
  assert.equal(exported.height, height);
  assert.equal(exported.joints.length, species.joints.length);

  for (const joint of species.joints) {
    const source = preset.pose[joint.id];
    const output = exported.joints.find((item) => item.id === joint.id);
    assert.ok(output, `missing exported joint ${joint.id}`);
    assert.equal(output.parent, joint.parent);
    assert.equal(output.x, source.x * width);
    assert.equal(output.y, source.y * height);
    assert.equal(output.z, source.z ?? 0);
  }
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

test("flex limits are specific to the moved edge, not shared by a branched pivot", () => {
  const species = {
    joints: [
      { id: "root", parent: null, flex: 0, hyperext: 0 },
      { id: "pivot", parent: "root", flex: 30, hyperext: 10 },
      { id: "tip", parent: "pivot", flex: 170, hyperext: 80 },
      { id: "branch", parent: "pivot", flex: 45, hyperext: 5 },
    ],
  };
  const pose = {
    root: { x: 0.2, y: 0.5, z: 0 },
    pivot: { x: 0.4, y: 0.5, z: 0 },
    tip: { x: 0.6, y: 0.5, z: 0 },
    branch: { x: 0.6, y: 0.5, z: 0 },
  };
  const lengths = restLengths(species, pose);
  const movedTip = dragJoint(species, pose, lengths, "tip", 0.4, 0.9, true);
  const tipAngle = Math.atan2(movedTip.tip.y - movedTip.pivot.y, movedTip.tip.x - movedTip.pivot.x);
  assert.ok(Math.abs(tipAngle - Math.PI / 2) < 1e-10);

  const movedBranch = dragJoint(species, pose, lengths, "branch", 0.4, 0.9, true);
  const branchAngle = Math.atan2(movedBranch.branch.y - movedBranch.pivot.y, movedBranch.branch.x - movedBranch.pivot.x);
  assert.ok(Math.abs(branchAngle - Math.PI / 4) < 1e-10);
});

test("edge hyperextension limit constrains the opposite direction", () => {
  const species = {
    joints: [
      { id: "root", parent: null, flex: 0, hyperext: 0 },
      { id: "pivot", parent: "root", flex: 170, hyperext: 80 },
      { id: "tip", parent: "pivot", flex: 30, hyperext: 10 },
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

test("bendSign mirrors flexion direction without swapping flex and hyperextension", () => {
  const species = {
    joints: [
      { id: "root", parent: null, flex: 0, hyperext: 0 },
      { id: "pivot", parent: "root", flex: 170, hyperext: 80 },
      { id: "tip", parent: "pivot", flex: 30, hyperext: 10, bendSign: -1 },
    ],
  };
  const pose = {
    root: { x: 0.2, y: 0.5, z: 0 },
    pivot: { x: 0.4, y: 0.5, z: 0 },
    tip: { x: 0.6, y: 0.5, z: 0 },
  };
  const moved = dragJoint(species, pose, restLengths(species, pose), "tip", 0.4, 0.9, true);
  const angle = Math.atan2(moved.tip.y - moved.pivot.y, moved.tip.x - moved.pivot.x);
  assert.ok(Math.abs(angle - Math.PI / 18) < 1e-10);
});

test("human mirrored limb edges declare their flexion directions", () => {
  const human = SPECIES.find((item) => item.id === "human");
  const expected = {
    rShoulder: -1, lShoulder: 1,
    rElbow: 1, lElbow: -1,
    rWrist: -1, lWrist: 1,
    rKnee: 1, lKnee: -1,
    rAnkle: -1, lAnkle: 1,
  };
  for (const [id, bendSign] of Object.entries(expected)) {
    assert.equal(human.joints.find((joint) => joint.id === id).bendSign, bendSign, id);
  }
});


test("mermaid and centaur mirrored arm chains use mirrored flexion signs", () => {
  const expected = {
    rShoulder: -1, lShoulder: 1,
    rElbow: 1, lElbow: -1,
    rWrist: -1, lWrist: 1,
  };
  for (const speciesId of ["mermaid", "centaur"]) {
    const species = SPECIES.find((item) => item.id === speciesId);
    for (const [id, sign] of Object.entries(expected)) {
      assert.equal(species.joints.find((joint) => joint.id === id)?.bendSign, sign,
        `${speciesId}/${id}: mirrored arm flexion direction`);
    }
  }
});


test("dragon mirrored arms and wings and fairy wings use mirrored flexion signs", () => {
  const cases = {
    dragon: {
      rShoulder: -1, lShoulder: 1,
      rElbow: 1, lElbow: -1,
      rWrist: -1, lWrist: 1,
      rWing: -1, lWing: 1,
      rWingMid: -1, lWingMid: 1,
      rWingTip: -1, lWingTip: 1,
    },
    fairy: {
      rWing: -1, lWing: 1,
      rWingTip: -1, lWingTip: 1,
    },
  };
  for (const [speciesId, expected] of Object.entries(cases)) {
    const species = SPECIES.find((item) => item.id === speciesId);
    for (const [id, sign] of Object.entries(expected)) {
      assert.equal(species.joints.find((joint) => joint.id === id)?.bendSign, sign,
        `${speciesId}/${id}: mirrored flexion direction`);
    }
  }
});


test("mirrored digitigrade legs and mermaid fin lobes use opposite flexion signs", () => {
  const cases = {
    anthro: { rHock: 1, lHock: -1 },
    hybrid: { rHock: 1, lHock: -1 },
    dragon: {
      rKnee: 1, lKnee: -1,
      rHock: 1, lHock: -1,
      rAnkle: 1, lAnkle: -1,
    },
    mermaid: { finL: 1, finR: -1 },
    beast: { lHock: 1 }, // side-view fore/hind limb chains are staggered, not mirrored
  };
  for (const [speciesId, expected] of Object.entries(cases)) {
    const species = SPECIES.find((item) => item.id === speciesId);
    for (const [id, sign] of Object.entries(expected)) {
      assert.equal(species.joints.find((joint) => joint.id === id)?.bendSign, sign,
        `${speciesId}/${id}: mirrored flexion direction`);
    }
  }
});

test("human arm and leg presets respect their edge-specific signed limits", () => {
  const human = SPECIES.find((item) => item.id === "human");
  const joints = new Map(human.joints.map((joint) => [joint.id, joint]));
  for (const preset of human.presets) {
    for (const joint of human.joints) {
      if (!["arm", "leg"].includes(joint.kind) || !joint.parent) continue;
      const pivot = joints.get(joint.parent);
      if (!pivot?.parent) continue;
      const grandparentPoint = preset.pose[pivot.parent];
      const pivotPoint = preset.pose[pivot.id];
      const childPoint = preset.pose[joint.id];
      const incoming = Math.atan2(pivotPoint.y - grandparentPoint.y, pivotPoint.x - grandparentPoint.x);
      const outgoing = Math.atan2(childPoint.y - pivotPoint.y, childPoint.x - pivotPoint.x);
      let delta = outgoing - incoming;
      while (delta > Math.PI) delta -= 2 * Math.PI;
      while (delta < -Math.PI) delta += 2 * Math.PI;
      const signed = delta * (joint.bendSign ?? 1) - (joint.restAngle ?? 0) * Math.PI / 180;
      const flex = (joint.flex ?? 180) * Math.PI / 180;
      const hyperext = (joint.hyperext ?? 0) * Math.PI / 180;
      assert.ok(signed >= -hyperext - 1e-10,
        `${preset.id}/${joint.id}: ${signed * 180 / Math.PI}° exceeds hyperextension from rest`);
      assert.ok(signed <= flex + 1e-10,
        `${preset.id}/${joint.id}: ${signed * 180 / Math.PI}° exceeds flexion from rest`);
    }
  }
});


test("poseJson preserves forward-compatible joints outside the current species schema", () => {
  const species = SPECIES.find((item) => item.id === "human");
  const pose = clonePose(species.presets[0].pose);
  pose.futureTail = { x: 0.25, y: 0.75, z: 0.4 };
  pose.futureWing = { x: 0.8, y: 0.2 };
  pose.invalidExtra = { x: NaN, y: 0.5 };
  const exported = poseJson(species, pose, 512, 768);
  assert.deepEqual(exported.extraJoints.futureTail, {
    x: 128, y: 576, z: 0.4,
  });
  assert.ok(Math.abs(exported.extraJoints.futureWing.x - 409.6) < 1e-10);
  assert.ok(Math.abs(exported.extraJoints.futureWing.y - 153.6) < 1e-10);
  assert.equal(exported.extraJoints.futureWing.z, 0);
});


test("dragging from a committed 3D rotation uses that pose as the neutral limit baseline", () => {
  const species = SPECIES.find((item) => item.id === "human");
  const rotated = rotatePose3D(species.presets[0].pose, 18, -32, 47);
  const restAngles = poseRestAngles(species, rotated);
  const lengths = restLengths(species, rotated);
  const id = "rElbow";
  const point = rotated[id];
  const moved = dragJoint(
    species, rotated, lengths, id, point.x, point.y, true, restAngles,
  );
  for (const jointId of ["rElbow", "rWrist"]) {
    assert.ok(Math.abs(moved[jointId].x - rotated[jointId].x) < 1e-10, `${jointId}: x`);
    assert.ok(Math.abs(moved[jointId].y - rotated[jointId].y) < 1e-10, `${jointId}: y`);
    assert.ok(Math.abs(moved[jointId].z - rotated[jointId].z) < 1e-10, `${jointId}: z`);
  }
});


test("rotated neutral-angle baselines preserve every built-in species pose on a no-op drag", () => {
  for (const species of SPECIES) {
    const rotated = rotatePose3D(species.presets[0].pose, 23, -31, 17);
    const restAngles = poseRestAngles(species, rotated);
    const lengths = restLengths(species, rotated);
    for (const joint of species.joints) {
      const pivot = species.joints.find((item) => item.id === joint.parent);
      if (!pivot?.parent) continue;
      const point = rotated[joint.id];
      const moved = dragJoint(
        species, rotated, lengths, joint.id, point.x, point.y, true, restAngles,
      );
      assert.ok(Math.abs(moved[joint.id].x - point.x) < 1e-8, `${species.id}/${joint.id}: x`);
      assert.ok(Math.abs(moved[joint.id].y - point.y) < 1e-8, `${species.id}/${joint.id}: y`);
      assert.ok(Math.abs(moved[joint.id].z - point.z) < 1e-8, `${species.id}/${joint.id}: z`);
    }
  }
});

test("poseJson exports the current rotated pose rather than the unrotated preset", () => {
  const species = SPECIES.find((item) => item.id === "human");
  const rotated = rotatePose3D(species.presets[0].pose, 0, 0, 90);
  const exported = poseJson(species, rotated, 512, 512);
  const head = exported.joints.find((joint) => joint.id === "head");
  assert.ok(Math.abs(head.x - 512 * (0.5 + (0.5 - 0.16))) < 1e-10);
  assert.ok(Math.abs(head.y - 512 * 0.5) < 1e-10);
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

test("serialized storage round-trip preserves every species pose and unknown joint coordinates", () => {
  for (const species of SPECIES) {
    for (const preset of species.presets) {
      const extraId = "futureJoint_" + species.id;
      const extraPoint = { x: 0.713, y: 0.287, z: -0.125 };
      const stored = JSON.parse(JSON.stringify({
        speciesId: species.id,
        presetId: preset.id,
        pose: { ...preset.pose, [extraId]: extraPoint },
        rotX: 17,
        rotY: -23,
        rotZ: 41,
      }));

      const restored = normalizeStoredPose(species, stored.pose);
      assert.ok(restored, species.id + "/" + preset.id + " should restore");
      assert.deepEqual(restored[extraId], extraPoint);
      for (const joint of species.joints) {
        assert.deepEqual(
          restored[joint.id],
          { ...preset.pose[joint.id], z: preset.pose[joint.id].z ?? 0 },
          species.id + "/" + preset.id + "/" + joint.id,
        );
      }

      const rotation = normalizeStoredRotation(stored);
      assert.deepEqual(rotation, { rotX: 17, rotY: -23, rotZ: 41 });
      const exported = poseJson(species, restored, 800, 600);
      assert.deepEqual(exported.extraJoints[extraId], {
        x: extraPoint.x * 800,
        y: extraPoint.y * 600,
        z: extraPoint.z,
      });
    }
  }
});

test("stored-pose normalization isolates malformed known and unknown points", () => {
  const species = SPECIES.find((item) => item.id === "human");
  const validExtra = { x: 0.7, y: 0.2, z: 0.3, source: "future-schema", metadata: { confidence: 0.9 } };
  const restored = normalizeStoredPose(species, {
    pelvis: { x: 0.2, y: 0.4, z: 0.1 },
    head: { x: Infinity, y: 0.1 },
    futureTail: validExtra,
    malformedFutureWing: { x: 0.4, y: NaN, z: 0.2 },
  });
  assert.ok(restored);
  assert.deepEqual(restored.pelvis, { x: 0.2, y: 0.4, z: 0.1 });
  assert.deepEqual(restored.head, {
    ...species.presets[0].pose.head,
    z: species.presets[0].pose.head.z ?? 0,
  });
  assert.deepEqual(restored.futureTail, { x: 0.7, y: 0.2, z: 0.3 });
  assert.equal(Object.hasOwn(restored, "malformedFutureWing"), false);
  assert.equal(normalizeStoredPose(species, {
    futureTail: validExtra,
  }), null);
});

test("stored-pose normalization ignores prototype-sensitive unknown joint keys", () => {
  const species = SPECIES.find((item) => item.id === "human");
  const candidate = JSON.parse(JSON.stringify({
    pelvis: { x: 0.25, y: 0.75 },
    constructor: { x: 0.1, y: 0.2 },
    prototype: { x: 0.3, y: 0.4 },
  }));
  Object.defineProperty(candidate, "__proto__", {
    value: { polluted: true, x: 0.5, y: 0.5 },
    enumerable: true,
    configurable: true,
  });

  const restored = normalizeStoredPose(species, candidate);
  assert.ok(restored);
  assert.equal(Object.getPrototypeOf(restored), Object.prototype);
  assert.equal(Object.hasOwn(restored, "__proto__"), false);
  assert.equal(Object.hasOwn(restored, "constructor"), false);
  assert.equal(Object.hasOwn(restored, "prototype"), false);
  assert.equal({}.polluted, undefined);
});

test("species have independent joint definition objects", () => {
  const seen = new Set();
  for (const species of SPECIES) {
    for (const joint of species.joints) {
      assert.equal(seen.has(joint), false,
        `${species.id}/${joint.id}: joint definition is shared with another species`);
      seen.add(joint);
    }
  }
});

test("forward-compatible joints survive restore, 3D rotation, flip, and JSON export", () => {
  const species = SPECIES.find((item) => item.id === "human");
  const source = clonePose(species.presets[0].pose);
  source.futureTail = { x: 0.72, y: 0.61, z: 0.18 };

  const restored = normalizeStoredPose(species, source);
  assert.ok(restored);
  const rotated = rotatePose3D(restored, 17, -23, 41);
  assert.ok(rotated.futureTail);
  const flipped = flipPose(species, rotated);
  assert.ok(flipped.futureTail);
  const roundTripped = normalizeStoredPose(species, flipped);
  assert.ok(roundTripped);
  assert.ok(Math.abs(roundTripped.futureTail.x - (1 - rotated.futureTail.x)) < 1e-12);
  assert.ok(Math.abs(roundTripped.futureTail.y - rotated.futureTail.y) < 1e-12);
  assert.ok(Math.abs(roundTripped.futureTail.z - rotated.futureTail.z) < 1e-12);

  const exported = poseJson(species, roundTripped, 768, 768);
  assert.ok(exported.extraJoints.futureTail);
  assert.ok(Math.abs(exported.extraJoints.futureTail.x - roundTripped.futureTail.x * 768) < 1e-10);
  assert.ok(Math.abs(exported.extraJoints.futureTail.y - roundTripped.futureTail.y * 768) < 1e-10);
  assert.ok(Math.abs(exported.extraJoints.futureTail.z - roundTripped.futureTail.z) < 1e-12);
});

test("strict neutral-angle normalization preserves signed pi boundaries and wraps across them", () => {
  const species = { joints: [
    { id: "root", parent: null, bendSign: 1 },
    { id: "pivot", parent: "root", bendSign: 1 },
    { id: "tip", parent: "pivot", bendSign: 1 },
  ] };
  const makePose = (incoming, outgoing) => {
    const pivot = { x: Math.cos(incoming), y: Math.sin(incoming) };
    return {
      root: { x: 0, y: 0 }, pivot,
      tip: { x: pivot.x + Math.cos(outgoing), y: pivot.y + Math.sin(outgoing) },
    };
  };
  const positivePi = tryPoseRestAngles(species, makePose(0, Math.PI));
  const negativePi = tryPoseRestAngles(species, makePose(0, -Math.PI));
  assert.equal(positivePi.error, null);
  assert.equal(negativePi.error, null);
  assert.equal(positivePi.angles.tip, 180);
  assert.equal(negativePi.angles.tip, -180);
  const plusAcross = tryPoseRestAngles(species, makePose(179 * Math.PI / 180, -179 * Math.PI / 180));
  const minusAcross = tryPoseRestAngles(species, makePose(-179 * Math.PI / 180, 179 * Math.PI / 180));
  assert.ok(Math.abs(plusAcross.angles.tip - 2) < 1e-10);
  assert.ok(Math.abs(minusAcross.angles.tip + 2) < 1e-10);
});

test("rest-angle normalization preserves the legacy +180 and -180 boundary signs", () => {
  const species = {
    joints: [
      { id: "root", parent: null, bendSign: 1 },
      { id: "pivot", parent: "root", bendSign: 1 },
      { id: "tip", parent: "pivot", bendSign: 1 },
    ],
  };
  const positiveBoundary = poseRestAngles(species, {
    root: { x: 0.2, y: 0.5 },
    pivot: { x: 0.4, y: 0.5 },
    tip: { x: 0.2, y: 0.5 },
  });
  const negativeBoundary = poseRestAngles(species, {
    root: { x: 0.2, y: 0 },
    pivot: { x: 0.4, y: 0 },
    tip: { x: 0.2, y: -0 },
  });

  assert.equal(positiveBoundary.tip, 180);
  assert.equal(negativeBoundary.tip, -180);
});

test("dragging across the angle wrap boundary keeps the small signed delta for both bend directions", () => {
  const cases = [
    { rest: 179, target: -179, expected: -179 },
    { rest: -179, target: 179, expected: 179 },
  ];

  for (const bendSign of [1, -1]) {
    const species = {
      joints: [
        { id: "root", parent: null },
        { id: "pivot", parent: "root" },
        { id: "tip", parent: "pivot", flex: 5, hyperext: 5, bendSign },
      ],
    };

    for (const item of cases) {
      const restRadians = item.rest * Math.PI / 180;
      const pose = {
        root: { x: 0.2, y: 0.5, z: 0 },
        pivot: { x: 0.4, y: 0.5, z: 0 },
        tip: {
          x: 0.4 + 0.2 * Math.cos(restRadians),
          y: 0.5 + 0.2 * Math.sin(restRadians),
          z: 0,
        },
      };
      const targetRadians = item.target * Math.PI / 180;
      const moved = dragJoint(
        species,
        pose,
        restLengths(species, pose),
        "tip",
        0.4 + 0.2 * Math.cos(targetRadians),
        0.5 + 0.2 * Math.sin(targetRadians),
        true,
        { tip: item.rest * bendSign },
      );
      const actual = Math.atan2(
        moved.tip.y - moved.pivot.y,
        moved.tip.x - moved.pivot.x,
      ) * 180 / Math.PI;
      assert.ok(Math.abs(actual - item.expected) < 1e-8,
        `bendSign ${bendSign}, rest ${item.rest}°, target ${item.target}°: got ${actual}°`);
    }
  }
});

test("legacy drag uses atan2(0, 0) as the incoming angle for a zero-XY segment", () => {
  const species = {
    joints: [
      { id: "root", parent: null },
      { id: "pivot", parent: "root" },
      { id: "tip", parent: "pivot", flex: 30, hyperext: 10, bendSign: 1 },
    ],
  };
  const pose = {
    root: { x: 0.2, y: 0.5, z: 0 },
    pivot: { x: 0.2, y: 0.5, z: 0.2 },
    tip: { x: 0.4, y: 0.5, z: 0.2 },
  };
  const moved = dragJoint(
    species, pose, restLengths(species, pose), "tip", 0.2, 0.7, true, { tip: 0 },
  );
  const angle = Math.atan2(
    moved.tip.y - moved.pivot.y,
    moved.tip.x - moved.pivot.x,
  );
  assert.ok(Math.abs(angle - Math.PI / 6) < 1e-10);
});

test("legacy drag keeps a nonzero-depth segment with zero XY projection stationary in XY", () => {
  const species = {
    joints: [
      { id: "root", parent: null },
      { id: "pivot", parent: "root" },
      { id: "tip", parent: "pivot", flex: 180, hyperext: 180 },
    ],
  };
  const pose = {
    root: { x: 0.2, y: 0.5, z: 0 },
    pivot: { x: 0.4, y: 0.5, z: 0 },
    tip: { x: 0.4, y: 0.5, z: 0.2 },
  };
  const moved = dragJoint(
    species, pose, restLengths(species, pose), "tip", 0.4, 0.5, true, { tip: 0 },
  );
  assert.equal(moved.tip.x, pose.tip.x);
  assert.equal(moved.tip.y, pose.tip.y);
  assert.equal(moved.tip.z, pose.tip.z);
});

test("legacy drag preserves a shallow XY projection at extreme depth", () => {
  const species = {
    joints: [
      { id: "root", parent: null },
      { id: "pivot", parent: "root" },
      { id: "tip", parent: "pivot" },
    ],
  };
  const pose = {
    root: { x: 0.2, y: 0.5, z: 0 },
    pivot: { x: 0.4, y: 0.5, z: 0 },
    tip: { x: 0.4001, y: 0.5, z: 1e8 },
  };
  const original = structuredClone(pose);
  const lengths = restLengths(species, pose);
  const originalLength = lengths.tip;
  const moved = dragJoint(species, pose, lengths, "tip", 0.4, 0.5001, false);

  assert.ok(Math.abs(moved.tip.x - pose.pivot.x) < 1e-12);
  assert.ok(Math.abs(
    Math.hypot(moved.tip.x - moved.pivot.x, moved.tip.y - moved.pivot.y) - 1e-4,
  ) < 1e-12, "legacy drag must preserve the shallow XY projection");
  assert.equal(moved.tip.z, 1e8);
  assert.equal(Math.hypot(
    moved.tip.x - moved.pivot.x,
    moved.tip.y - moved.pivot.y,
    moved.tip.z - moved.pivot.z,
  ), originalLength);
  assert.deepEqual(pose, original, "legacy drag must not mutate its source pose");
});

test("legacy drag honors an externally supplied rest length when current geometry differs", () => {
  const species = {
    joints: [
      { id: "root", parent: null },
      { id: "pivot", parent: "root" },
      { id: "tip", parent: "pivot" },
    ],
  };
  const pose = {
    root: { x: 0.2, y: 0.5, z: 0 },
    pivot: { x: 0.4, y: 0.5, z: 0 },
    tip: { x: 0.6, y: 0.5, z: 0.3 },
  };
  const moved = dragJoint(
    species, pose, { root: 0, pivot: 0.2, tip: 0.5 },
    "tip", 0.4, 0.9, false,
  );

  assert.ok(Math.abs(moved.tip.x - moved.pivot.x) < 1e-12);
  assert.ok(Math.abs(moved.tip.y - (moved.pivot.y + 0.4)) < 1e-12);
  assert.ok(Math.abs(Math.hypot(
    moved.tip.x - moved.pivot.x,
    moved.tip.y - moved.pivot.y,
    moved.tip.z - moved.pivot.z,
  ) - 0.5) < 1e-12, "drag must preserve the supplied 3D rest length");
  assert.equal(moved.tip.z, pose.tip.z);
});

test("legacy bone-length fallback expands a zero-length segment to 0.08 on drag", () => {
  const species = {
    joints: [
      { id: "root", parent: null },
      { id: "child", parent: "root" },
    ],
  };
  const pose = {
    root: { x: 0.2, y: 0.5, z: 0 },
    child: { x: 0.2, y: 0.5, z: 0 },
  };
  const lengths = restLengths(species, pose);
  assert.equal(lengths.child, 0.08);
  const moved = dragJoint(species, pose, lengths, "child", 0.8, 0.5, false);
  assert.ok(Math.abs(moved.child.x - 0.28) < 1e-12);
  assert.equal(moved.child.y, 0.5);
});



test("strict drag preserves a small XY projection at extreme depth", () => {
  const species = {
    joints: [
      { id: "root" },
      { id: "pivot", parent: "root" },
      { id: "tip", parent: "pivot" },
    ],
  };
  const pose = {
    root: { x: 0.2, y: 0.5, z: 0 },
    pivot: { x: 0.4, y: 0.5, z: 0 },
    tip: { x: 0.4001, y: 0.5, z: 1e8 },
  };
  const original = structuredClone(pose);
  const originalLength = Math.hypot(
    pose.tip.x - pose.pivot.x,
    pose.tip.y - pose.pivot.y,
    pose.tip.z - pose.pivot.z,
  );

  const result = tryDragJoint(species, pose, "tip", 0.4, 0.5001, false);

  assert.equal(result.status, "applied");
  assert.ok(Math.abs(result.pose.tip.x - pose.pivot.x) < 1e-12);
  assert.ok(Math.abs(result.pose.tip.y - (pose.pivot.y + 1e-4)) < 1e-12);
  assert.equal(result.pose.tip.z, 1e8);
  assert.equal(Math.hypot(
    result.pose.tip.x - result.pose.pivot.x,
    result.pose.tip.y - result.pose.pivot.y,
    result.pose.tip.z - result.pose.pivot.z,
  ), originalLength);
  assert.deepEqual(pose, original, "strict drag must not mutate its source pose");
});

test("strict drag applies a valid move without mutating its source pose", () => {
  const species = {
    joints: [
      { id: "root", parent: null },
      { id: "pivot", parent: "root" },
      { id: "tip", parent: "pivot", flex: 180, hyperext: 180, bendSign: 1 },
    ],
  };
  const pose = {
    root: { x: 0.2, y: 0.5, z: 0 },
    pivot: { x: 0.4, y: 0.5, z: 0 },
    tip: { x: 0.6, y: 0.5, z: 0, custom: "preserved" },
    extra: { x: 0.7, y: 0.7, z: 0, marker: true },
  };
  const result = tryDragJoint(species, pose, "tip", 0.4, 0.7, false);
  assert.equal(result.status, "applied");
  assert.equal(result.error, null);
  assert.equal(result.pose.tip.custom, "preserved");
  assert.deepEqual(result.pose.extra, pose.extra);
  assert.deepEqual(pose.tip, { x: 0.6, y: 0.5, z: 0, custom: "preserved" });
  assert.ok(Math.abs(Math.hypot(
    result.pose.tip.x - result.pose.pivot.x,
    result.pose.tip.y - result.pose.pivot.y,
  ) - 0.2) < 1e-12);
});

test("strict drag translates the complete descendant subtree without changing its geometry", () => {
  const species = {
    joints: [
      { id: "root" },
      { id: "pivot", parent: "root" },
      { id: "child", parent: "pivot" },
      { id: "grandchild", parent: "child" },
      { id: "branch", parent: "pivot" },
    ],
  };
  const pose = {
    root: { x: 0.2, y: 0.5, z: 0 },
    pivot: { x: 0.4, y: 0.5, z: 0 },
    child: { x: 0.5, y: 0.6, z: 0, marker: "child" },
    grandchild: { x: 0.6, y: 0.6, z: 0 },
    branch: { x: 0.4, y: 0.7, z: 0 },
  };
  const result = tryDragJoint(species, pose, "pivot", 0.2, 0.7, false);
  assert.equal(result.status, "applied");
  const dx = result.pose.pivot.x - pose.pivot.x;
  const dy = result.pose.pivot.y - pose.pivot.y;
  assert.ok(Math.abs(dx + 0.2) < 1e-12);
  assert.ok(Math.abs(dy - 0.2) < 1e-12);
  assert.deepEqual(result.pose.root, pose.root);
  for (const id of ["child", "grandchild", "branch"]) {
    assert.ok(Math.abs(result.pose[id].x - (pose[id].x + dx)) < 1e-12, id + " x");
    assert.ok(Math.abs(result.pose[id].y - (pose[id].y + dy)) < 1e-12, id + " y");
  }
  assert.equal(result.pose.child.marker, "child");
  assert.deepEqual(pose.child, { x: 0.5, y: 0.6, z: 0, marker: "child" });
});

test("strict drag rejects zero 3D length without changing the source", () => {
  const species = { joints: [{ id: "root" }, { id: "tip", parent: "root" }] };
  const pose = {
    root: { x: 0.4, y: 0.5, z: 0 },
    tip: { x: 0.4, y: 0.5, z: 0 },
  };
  const result = tryDragJoint(species, pose, "tip", 0.8, 0.5, false);
  assert.equal(result.status, "rejected");
  assert.equal(result.error.code, "zero-bone-length");
  assert.equal(result.pose, pose);
  assert.deepEqual(pose.tip, { x: 0.4, y: 0.5, z: 0 });
});

test("strict drag rejects a zero target direction instead of choosing atan2(0, 0)", () => {
  const species = { joints: [{ id: "root" }, { id: "tip", parent: "root" }] };
  const pose = {
    root: { x: 0.4, y: 0.5, z: 0 },
    tip: { x: 0.6, y: 0.5, z: 0 },
  };
  const result = tryDragJoint(species, pose, "tip", 0.4, 0.5, false);
  assert.equal(result.status, "rejected");
  assert.equal(result.error.code, "zero-target-direction");
});

test("strict drag allows a zero current outgoing XY projection when the target direction is defined", () => {
  const species = { joints: [{ id: "root" }, { id: "tip", parent: "root" }] };
  const pose = {
    root: { x: 0.4, y: 0.5, z: 0 },
    tip: { x: 0.4, y: 0.5, z: 0.2 },
  };
  const result = tryDragJoint(species, pose, "tip", 0.7, 0.5, false);
  assert.equal(result.status, "unchanged");
  assert.equal(result.error, null);
  assert.ok(result.warnings.some((warning) => warning.code === "zero-planar-length"));
});

test("strict drag skips only the local hinge when incoming XY direction is degenerate", () => {
  const species = {
    joints: [
      { id: "root" },
      { id: "pivot", parent: "root" },
      { id: "tip", parent: "pivot", flex: 20, hyperext: 10, bendSign: 1 },
    ],
  };
  const pose = {
    root: { x: 0.4, y: 0.5, z: 0 },
    pivot: { x: 0.4, y: 0.5, z: 0.2 },
    tip: { x: 0.6, y: 0.5, z: 0.2 },
  };
  const result = tryDragJoint(species, pose, "tip", 0.4, 0.7, true, { tip: 0 });
  assert.equal(result.status, "applied");
  assert.ok(result.warnings.some((warning) => warning.code === "undefined-incoming-direction"));
});

test("strict drag skips hinge when rotated baseline has no defined neutral angle", () => {
  const species = {
    joints: [
      { id: "root" },
      { id: "pivot", parent: "root" },
      { id: "tip", parent: "pivot", flex: 20, hyperext: 10, bendSign: 1 },
    ],
  };
  const pose = {
    root: { x: 0.2, y: 0.5, z: 0 },
    pivot: { x: 0.4, y: 0.5, z: 0 },
    tip: { x: 0.6, y: 0.5, z: 0.2 },
  };
  const result = tryDragJoint(species, pose, "tip", 0.4, 0.7, true, {});
  assert.equal(result.status, "applied");
  assert.ok(result.warnings.some((warning) => warning.code === "undefined-neutral-angle"));
});

test("strict drag rejects malformed points and non-fitting subtrees transactionally", () => {
  const species = { joints: [{ id: "root" }, { id: "tip", parent: "root" }] };
  const malformed = {
    root: { x: 0.4, y: 0.5, z: 0 },
    tip: { x: NaN, y: 0.5, z: 0 },
  };
  assert.equal(tryDragJoint(species, malformed, "tip", 0.8, 0.5, false).error.code,
    "invalid-pose-point");

  const oversized = {
    root: { x: 0.3, y: 0.5, z: 0 },
    tip: { x: 0.5, y: 0.5, z: 0 },
    child: { x: 1.5, y: 0.5, z: 0 },
  };
  const branched = {
    joints: [
      { id: "root" },
      { id: "tip", parent: "root" },
      { id: "child", parent: "tip" },
    ],
  };
  const result = tryDragJoint(branched, oversized, "tip", 0.8, 0.5, false);
  assert.equal(result.status, "rejected");
  assert.equal(result.error.code, "subtree-out-of-bounds");
  assert.equal(result.pose, oversized);
});

test("strict drag validates epsilon and missing joints without throwing", () => {
  const species = { joints: [{ id: "root" }] };
  const pose = { root: { x: 0.5, y: 0.5, z: 0 } };
  assert.equal(tryDragJoint(species, pose, "root", 0.6, 0.5, false, null, { epsilon: 0 })
    .error.code, "invalid-epsilon");
  assert.equal(tryDragJoint(species, pose, "missing", 0.6, 0.5, false)
    .error.code, "missing-joint");
});

test("strict drag accepts reference-preset limbs across all eight species", () => {
  for (const species of SPECIES) {
    const preset = species.presets[0];
    const joint = species.joints.find((item) => item.parent);
    const point = preset.pose[joint.id];
    const result = tryDragJoint(
      species,
      preset.pose,
      joint.id,
      point.x + 0.01,
      point.y + 0.015,
      false,
    );
    assert.notEqual(result.status, "rejected", species.id + "/" + joint.id);
    assert.equal(result.error, null, species.id + "/" + joint.id);
  }
});


test("strict neutral-angle calculation reports degenerate directions instead of storing zero", () => {
  const species = {
    joints: [
      { id: "root" },
      { id: "pivot", parent: "root" },
      { id: "tip", parent: "pivot", bendSign: 1 },
    ],
  };
  const referencePose = {
    root: { x: 0.2, y: 0.5, z: 0 },
    pivot: { x: 0.4, y: 0.5, z: 0 },
    tip: { x: 0.4, y: 0.5, z: 0.2 },
  };
  const result = tryPoseRestAngles(species, referencePose);
  assert.equal(result.error, null);
  assert.equal(Object.hasOwn(result.angles, "tip"), false);
  assert.ok(result.warnings.some((warning) => warning.code === "undefined-outgoing-direction"));

  const currentPose = {
    root: { x: 0.2, y: 0.5, z: 0 },
    pivot: { x: 0.4, y: 0.5, z: 0 },
    tip: { x: 0.6, y: 0.5, z: 0.2 },
  };
  const moved = tryDragJoint(species, currentPose, "tip", 0.4, 0.7, true, result.angles);
  assert.equal(moved.status, "applied");
  assert.ok(moved.warnings.some((warning) => warning.code === "undefined-neutral-angle"));
});

test("strict neutral-angle calculation uses the configured epsilon", () => {
  const species = {
    joints: [
      { id: "root" },
      { id: "pivot", parent: "root" },
      { id: "tip", parent: "pivot" },
    ],
  };
  const pose = {
    root: { x: 0.4, y: 0.5, z: 0 },
    pivot: { x: 0.4 + 5e-9, y: 0.5, z: 0 },
    tip: { x: 0.6, y: 0.5, z: 0 },
  };
  const result = tryPoseRestAngles(species, pose, { epsilon: 1e-8 });
  assert.equal(Object.hasOwn(result.angles, "tip"), false);
  assert.ok(result.warnings.some((warning) => warning.code === "undefined-incoming-direction"));
});


test("strict drag rejects a missing descendant instead of leaving a broken chain", () => {
  const species = {
    joints: [
      { id: "root" },
      { id: "tip", parent: "root" },
      { id: "child", parent: "tip" },
    ],
  };
  const pose = {
    root: { x: 0.2, y: 0.5, z: 0 },
    tip: { x: 0.4, y: 0.5, z: 0 },
  };
  const result = tryDragJoint(species, pose, "tip", 0.6, 0.5, false);
  assert.equal(result.status, "rejected");
  assert.equal(result.error.code, "missing-descendant-point");
  assert.equal(result.pose, pose);
});

test("strict drag safely rejects a cyclic descendant topology", () => {
  const species = {
    joints: [
      { id: "root" },
      { id: "tip", parent: "root" },
      { id: "child", parent: "tip" },
      { id: "tip", parent: "child" },
    ],
  };
  const pose = {
    root: { x: 0.2, y: 0.5, z: 0 },
    tip: { x: 0.4, y: 0.5, z: 0 },
    child: { x: 0.6, y: 0.5, z: 0 },
  };
  const result = tryDragJoint(species, pose, "tip", 0.8, 0.5, false);
  assert.equal(result.status, "rejected");
  assert.equal(result.error.code, "invalid-topology");
});


test("strict drag preserves zero and greater-than-180-degree legacy hinge limits", () => {
  const species = { joints: [
    { id: "root" },
    { id: "pivot", parent: "root" },
    { id: "tip", parent: "pivot", flex: 720, hyperext: 540, bendSign: 1 },
  ] };
  const pose = {
    root: { x: 0.2, y: 0.5, z: 0 },
    pivot: { x: 0.4, y: 0.5, z: 0 },
    tip: { x: 0.6, y: 0.5, z: 0 },
  };
  const target = 170 * Math.PI / 180;
  const wide = tryDragJoint(species, pose, "tip",
    pose.pivot.x + 0.2 * Math.cos(target),
    pose.pivot.y + 0.2 * Math.sin(target), true, { tip: 0 });
  assert.equal(wide.status, "applied");
  const actual = Math.atan2(wide.pose.tip.y - wide.pose.pivot.y,
    wide.pose.tip.x - wide.pose.pivot.x) * 180 / Math.PI;
  assert.ok(Math.abs(actual - 170) < 1e-8);

  species.joints[2].flex = 0;
  species.joints[2].hyperext = 0;
  const zero = tryDragJoint(species, pose, "tip", 0.4, 0.7, true, { tip: 0 });
  assert.equal(zero.status, "unchanged");
  assert.equal(zero.pose, pose);
  assert.ok(Math.abs(zero.pose.tip.x - 0.6) < 1e-12);
  assert.ok(Math.abs(zero.pose.tip.y - 0.5) < 1e-12);
});

test("strict drag rejects out-of-range neutral angles before wrapping", () => {
  const species = {
    joints: [
      { id: "root" },
      { id: "pivot", parent: "root" },
      { id: "tip", parent: "pivot", flex: 20, hyperext: 10 },
    ],
  };
  const pose = {
    root: { x: 0.2, y: 0.5, z: 0 },
    pivot: { x: 0.4, y: 0.5, z: 0 },
    tip: { x: 0.6, y: 0.5, z: 0 },
  };
  const result = tryDragJoint(species, pose, "tip", 0.4, 0.7, true, { tip: 1e300 });
  assert.equal(result.status, "rejected");
  assert.equal(result.error.code, "invalid-constraint");
  assert.equal(result.pose, pose);
});
