import test from "node:test";
import assert from "node:assert/strict";
import { SPECIES, clonePose } from "../model-data.js";
import { createDefaultBodyShapeProfile } from "../body-shape-profile.js";
import { createBodySurfaceGeometry } from "../body-surface-geometry.js";

function allFinite(points) {
  return points.every((point) => Number.isFinite(point.x) && Number.isFinite(point.y));
}

function geometryFor(speciesId, profile) {
  const species = SPECIES.find((item) => item.id === speciesId);
  return createBodySurfaceGeometry(species, species.presets[0].pose, profile, 768, 768);
}

test("body surface geometry is generated for every built-in species", () => {
  for (const species of SPECIES) {
    const pose = species.presets[0].pose;
    const profile = createDefaultBodyShapeProfile(species.id);
    const geometry = createBodySurfaceGeometry(species, pose, profile, 768, 768);
    const expectedEdges = species.joints.filter((joint) => joint.parent && pose[joint.id] && pose[joint.parent]);
    assert.equal(geometry.segments.length, expectedEdges.length, species.id);
    assert.equal(geometry.joints.length, species.joints.length, species.id);
    for (const segment of geometry.segments) {
      assert.ok(segment.points.length >= 12, `${species.id}/${segment.id}: incomplete contour`);
      assert.ok(allFinite(segment.points), `${species.id}/${segment.id}: non-finite contour`);
      assert.ok(segment.startRadius > 0 && segment.endRadius > 0);
    }
    assert.ok(geometry.joints.every((joint) => Number.isFinite(joint.radius) && joint.radius > 0));
  }
});

test("profile parameters affect their corresponding anatomical segments", () => {
  const profile = createDefaultBodyShapeProfile("human");
  const baseline = geometryFor("human", profile);
  profile.parameters.upperArm = 1.5;
  profile.parameters.forearm = 1.6;
  profile.parameters.hand = 1.7;
  profile.parameters.thigh = 1.4;
  profile.parameters.calf = 1.3;
  profile.parameters.foot = 1.2;
  const changed = geometryFor("human", profile);

  const segment = (geometry, id) => geometry.segments.find((item) => item.id === id);
  const joint = (geometry, id) => geometry.joints.find((item) => item.id === id);
  assert.ok(segment(changed, "rElbow").endRadius > segment(baseline, "rElbow").endRadius);
  assert.ok(segment(changed, "rWrist").endRadius > segment(baseline, "rWrist").endRadius);
  assert.ok(joint(changed, "rWrist").radius > joint(baseline, "rWrist").radius);
  assert.ok(segment(changed, "rHip").endRadius > segment(baseline, "rHip").endRadius);
  assert.ok(segment(changed, "rKnee").endRadius > segment(baseline, "rKnee").endRadius);
  assert.ok(segment(changed, "rAnkle").endRadius > segment(baseline, "rAnkle").endRadius);
});

test("body shape parameters change surface width without changing pose coordinates", () => {
  const species = SPECIES.find((item) => item.id === "human");
  const pose = clonePose(species.presets[0].pose);
  const before = clonePose(pose);
  const profile = createDefaultBodyShapeProfile(species.id);
  const initial = createBodySurfaceGeometry(species, pose, profile, 768, 768);
  profile.parameters.shoulders = 1.5;
  const changed = createBodySurfaceGeometry(species, pose, profile, 768, 768);
  const initialShoulder = initial.segments.find((segment) => segment.id === "rShoulder");
  const changedShoulder = changed.segments.find((segment) => segment.id === "rShoulder");
  assert.ok(changedShoulder.endRadius > initialShoulder.endRadius);
  assert.deepEqual(pose, before);
});

test("pose movement changes contour placement but does not mutate the source pose", () => {
  const species = SPECIES.find((item) => item.id === "human");
  const pose = clonePose(species.presets[0].pose);
  const before = createBodySurfaceGeometry(species, pose, createDefaultBodyShapeProfile(species.id), 768, 768);
  pose.rWrist.x += 0.08;
  const after = createBodySurfaceGeometry(species, pose, createDefaultBodyShapeProfile(species.id), 768, 768);
  assert.notDeepEqual(
    after.segments.find((segment) => segment.id === "rWrist").points,
    before.segments.find((segment) => segment.id === "rWrist").points,
  );
  assert.equal(pose.rWrist.x, species.presets[0].pose.rWrist.x + 0.08);
});

test("degenerate or missing segments are skipped without invalid coordinates", () => {
  const species = {
    joints: [
      { id: "root", parent: null, kind: "torso", thick: 0.05 },
      { id: "child", parent: "root", kind: "arm", thick: 0.02 },
      { id: "missing", parent: "child", kind: "arm", thick: 0.02 },
    ],
  };
  const pose = {
    root: { x: 0.5, y: 0.5 },
    child: { x: 0.5, y: 0.5 },
  };
  const profile = createDefaultBodyShapeProfile("test");
  const geometry = createBodySurfaceGeometry(species, pose, profile, 512, 512);
  assert.equal(geometry.segments.length, 0);
  assert.equal(geometry.joints.length, 2);
  assert.ok(geometry.joints.every((joint) => Number.isFinite(joint.center.x)));
});
