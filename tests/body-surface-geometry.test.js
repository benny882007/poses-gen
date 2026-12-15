import test from "node:test";
import assert from "node:assert/strict";
import { SPECIES, clonePose } from "../model-data.js";
import { BODY_SHAPE_PARAMETERS, createDefaultBodyShapeProfile } from "../body-shape-profile.js";
import { createBodySurfaceGeometry } from "../body-surface-geometry.js";


function distanceToSegment(point, a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lengthSquared = dx * dx + dy * dy;
  const t = lengthSquared > 0
    ? Math.max(0, Math.min(1, ((point.x - a.x) * dx + (point.y - a.y) * dy) / lengthSquared))
    : 0;
  return Math.hypot(point.x - (a.x + t * dx), point.y - (a.y + t * dy));
}

function distanceToContour(point, contour) {
  let inside = false;
  let minimum = Infinity;
  for (let i = 0, j = contour.length - 1; i < contour.length; j = i, i += 1) {
    const a = contour[i];
    const b = contour[j];
    if ((a.y > point.y) !== (b.y > point.y) &&
        point.x < ((b.x - a.x) * (point.y - a.y)) / (b.y - a.y) + a.x) {
      inside = !inside;
    }
    minimum = Math.min(minimum, distanceToSegment(point, a, b));
  }
  return inside ? 0 : minimum;
}

function allFinite(points) {
  return points.every((point) => Number.isFinite(point.x) && Number.isFinite(point.y));
}

function geometryFor(speciesId, profile) {
  const species = SPECIES.find((item) => item.id === speciesId);
  return createBodySurfaceGeometry(species, species.presets[0].pose, profile, 768, 768);
}

test("body surface and torso geometry are generated for every built-in species", () => {
  for (const species of SPECIES) {
    const pose = species.presets[0].pose;
    const profile = createDefaultBodyShapeProfile(species.id);
    const geometry = createBodySurfaceGeometry(species, pose, profile, 768, 768);
    const expectedEdges = species.joints.filter((joint) => joint.parent && pose[joint.id] && pose[joint.parent]);
    assert.equal(geometry.segments.length, expectedEdges.length, species.id);
    assert.equal(geometry.joints.length, species.joints.length, species.id);
    assert.ok(geometry.torso.length > 0, `${species.id}: torso contour missing`);
    for (const segment of geometry.segments) {
      assert.ok(segment.points.length >= 12, `${species.id}/${segment.id}: incomplete contour`);
      assert.ok(allFinite(segment.points), `${species.id}/${segment.id}: non-finite contour`);
      assert.ok(segment.startRadius > 0 && segment.endRadius > 0);
    }
    for (const torso of geometry.torso) {
      assert.ok(torso.points.length >= 40, `${species.id}/${torso.id}: incomplete torso contour`);
      assert.ok(allFinite(torso.points), `${species.id}/${torso.id}: non-finite torso contour`);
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

test("torso profile controls alter contour widths without mutating pose", () => {
  const species = SPECIES.find((item) => item.id === "human");
  const pose = clonePose(species.presets[0].pose);
  const original = clonePose(pose);
  const profile = createDefaultBodyShapeProfile(species.id);
  const before = createBodySurfaceGeometry(species, pose, profile, 768, 768);
  profile.parameters.waist = 1.6;
  const after = createBodySurfaceGeometry(species, pose, profile, 768, 768);
  assert.notDeepEqual(after.torso[0].points, before.torso[0].points);
  assert.deepEqual(pose, original);
});

test("torso preserves shoulder breadth and tapers only toward the neck", () => {
  const species = SPECIES.find((item) => item.id === "human");
  const baselineProfile = createDefaultBodyShapeProfile("human");
  const baseline = geometryFor("human", baselineProfile).torso[0];
  assert.ok(baseline.widths[16] > baseline.widths[20] * 1.8);

  const widerShouldersProfile = createDefaultBodyShapeProfile("human");
  widerShouldersProfile.parameters.shoulders = 1.5;
  const widerShoulders = geometryFor("human", widerShouldersProfile).torso[0];
  assert.ok(widerShoulders.widths[16] > baseline.widths[16]);

  const narrowerNeckProfile = createDefaultBodyShapeProfile("human");
  narrowerNeckProfile.parameters.neck = 0.6;
  const narrowerNeck = geometryFor("human", narrowerNeckProfile).torso[0];
  assert.ok(narrowerNeck.widths[20] < baseline.widths[20]);
});

test("centaur produces separate equine and humanoid torso contours", () => {
  const geometry = geometryFor("centaur", createDefaultBodyShapeProfile("centaur"));
  assert.deepEqual(geometry.torso.map((item) => item.id), ["equine-torso", "human-torso"]);
});


test("torso centerline tolerates coincident intermediate joints", () => {
  const species = SPECIES.find((item) => item.id === "dragon");
  const pose = clonePose(species.presets[0].pose);
  pose.spine = { ...pose.pelvis };
  const geometry = createBodySurfaceGeometry(
    species, pose, createDefaultBodyShapeProfile("dragon"), 768, 768,
  );
  assert.equal(geometry.torso.length, 1);
  assert.equal(geometry.torso[0].id, "draconic-torso");
  assert.ok(allFinite(geometry.torso[0].points));
});

test("torso is omitted when its centerline collapses to one point", () => {
  const species = SPECIES.find((item) => item.id === "human");
  const pose = clonePose(species.presets[0].pose);
  pose.neck = { ...pose.pelvis };
  const geometry = createBodySurfaceGeometry(
    species, pose, createDefaultBodyShapeProfile("human"), 768, 768,
  );
  assert.deepEqual(geometry.torso, []);
});

test("pose movement changes contour placement but does not mutate the source pose", () => {
  const species = SPECIES.find((item) => item.id === "human");
  const pose = clonePose(species.presets[0].pose);
  const before = createBodySurfaceGeometry(species, pose, createDefaultBodyShapeProfile(species.id), 768, 768);
  pose.rWrist.x += 0.08;
  const after = createBodySurfaceGeometry(species, pose, createDefaultBodyShapeProfile(species.id), 768, 768);
  assert.notDeepEqual(after.segments.find((segment) => segment.id === "rWrist").points,
    before.segments.find((segment) => segment.id === "rWrist").points);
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
  const pose = { root: { x: 0.5, y: 0.5 }, child: { x: 0.5, y: 0.5 } };
  const geometry = createBodySurfaceGeometry(species, pose, createDefaultBodyShapeProfile("test"), 512, 512);
  assert.equal(geometry.segments.length, 0);
  assert.equal(geometry.joints.length, 2);
  assert.deepEqual(geometry.torso, []);
  assert.ok(geometry.joints.every((joint) => Number.isFinite(joint.center.x)));
});


test("folded torso centerlines do not emit self-intersecting contours", () => {
  const species = SPECIES.find((item) => item.id === "dragon");
  const pose = clonePose(species.presets[0].pose);
  pose.pelvis = { x: 0.5, y: 0.5 };
  pose.spine = { x: 0.5, y: 0.35 };
  pose.chest = { x: 0.5, y: 0.5 };
  const geometry = createBodySurfaceGeometry(
    species, pose, createDefaultBodyShapeProfile("dragon"), 768, 768,
  );
  assert.deepEqual(geometry.torso, []);
  assert.ok(geometry.segments.length > 0,
    "limb and axial segment geometry should remain available when the torso contour is rejected");
});


test("torso contour narrows rather than disappearing for a recoverable sharp bend", () => {
  const species = SPECIES.find((item) => item.id === "dragon");
  const pose = clonePose(species.presets[0].pose);
  pose.spine = { x: 0.62, y: 0.42 };
  const geometry = createBodySurfaceGeometry(
    species, pose, createDefaultBodyShapeProfile("dragon"), 768, 768,
  );
  assert.equal(geometry.torso.length, 1);
  assert.ok(geometry.torso[0].widthFactor < 1);
  assert.ok(allFinite(geometry.torso[0].points));
});


test("torso geometry remains available across every built-in preset", () => {
  for (const species of SPECIES) {
    const expectedContours = species.id === "centaur" ? 2 : 1;
    for (const preset of species.presets) {
      const geometry = createBodySurfaceGeometry(
        species,
        preset.pose,
        createDefaultBodyShapeProfile(species.id),
        768,
        768,
      );
      assert.equal(
        geometry.torso.length,
        expectedContours,
        `${species.id}/${preset.id}: unexpected torso contour count`,
      );
      for (const torso of geometry.torso) {
        assert.ok(torso.points.length >= 40, `${species.id}/${preset.id}/${torso.id}: incomplete contour`);
        assert.ok(allFinite(torso.points), `${species.id}/${preset.id}/${torso.id}: non-finite contour`);
        assert.ok(Number.isFinite(torso.widthFactor) && torso.widthFactor > 0 && torso.widthFactor <= 1);
      }
    }
  }
});

test("torso geometry remains valid at every torso profile parameter limit", () => {
  const torsoParameters = new Set(["pelvis", "waist", "chest", "shoulders", "neck"]);
  for (const species of SPECIES) {
    const expectedContours = species.id === "centaur" ? 2 : 1;
    for (const preset of species.presets) {
      for (const definition of BODY_SHAPE_PARAMETERS) {
        if (!torsoParameters.has(definition.id)) continue;
        for (const value of [definition.min, definition.max]) {
          const profile = createDefaultBodyShapeProfile(species.id);
          profile.parameters[definition.id] = value;
          const geometry = createBodySurfaceGeometry(
            species, preset.pose, profile, 768, 768,
          );
          assert.equal(
            geometry.torso.length,
            expectedContours,
            `${species.id}/${preset.id}/${definition.id}=${value}: unexpected torso contour count`,
          );
          for (const torso of geometry.torso) {
            assert.ok(torso.points.length >= 40,
              `${species.id}/${preset.id}/${definition.id}=${value}/${torso.id}: incomplete contour`);
            assert.ok(allFinite(torso.points),
              `${species.id}/${preset.id}/${definition.id}=${value}/${torso.id}: non-finite contour`);
            assert.ok(Number.isFinite(torso.widthFactor) &&
              torso.widthFactor > 0 && torso.widthFactor <= 1);
          }
        }
      }
    }
  }
});

test("torso contours meet their limb attachment joints across every built-in preset", () => {
  const attachments = {
    human: [["human-torso", ["rHip", "lHip", "rShoulder", "lShoulder"]]],
    anthro: [["human-torso", ["rHip", "lHip", "rShoulder", "lShoulder"]]],
    hybrid: [["human-torso", ["rHip", "lHip", "rShoulder", "lShoulder"]]],
    fairy: [["human-torso", ["rHip", "lHip", "rShoulder", "lShoulder"]]],
    mermaid: [["human-torso", ["pelvis", "rShoulder", "lShoulder"]]],
    beast: [["quadruped-torso", ["rHip", "lHip", "rShoulder", "lShoulder"]]],
    dragon: [["draconic-torso", ["rHip", "lHip", "rShoulder", "lShoulder"]]],
    centaur: [
      ["equine-torso", ["rrHip", "rlHip", "frHip", "flHip"]],
      ["human-torso", ["pelvis", "rShoulder", "lShoulder"]],
    ],
  };

  const torsoParameters = new Set(["pelvis", "waist", "chest", "shoulders", "neck"]);
  for (const species of SPECIES) {
    for (const preset of species.presets) {
      const profiles = [{ id: "default", profile: createDefaultBodyShapeProfile(species.id) }];
      for (const definition of BODY_SHAPE_PARAMETERS) {
        if (!torsoParameters.has(definition.id)) continue;
        for (const value of [definition.min, definition.max]) {
          const profile = createDefaultBodyShapeProfile(species.id);
          profile.parameters[definition.id] = value;
          profiles.push({ id: `${definition.id}=${value}`, profile });
        }
      }
      for (const { id: profileId, profile } of profiles) {
        const geometry = createBodySurfaceGeometry(
          species, preset.pose, profile, 768, 768,
        );
        const joints = new Map(geometry.joints.map((joint) => [joint.id, joint]));
        for (const [torsoId, jointIds] of attachments[species.id]) {
          const torso = geometry.torso.find((item) => item.id === torsoId);
          assert.ok(torso, `${species.id}/${preset.id}/${profileId}/${torsoId}: torso contour missing`);
          for (const jointId of jointIds) {
            const joint = joints.get(jointId);
            assert.ok(joint, `${species.id}/${preset.id}/${profileId}/${jointId}: attachment joint missing`);
            const gap = distanceToContour(joint.center, torso.points);
            assert.ok(gap <= joint.radius,
              `${species.id}/${preset.id}/${profileId}/${torsoId}/${jointId}: torso-to-joint gap ${gap.toFixed(2)} exceeds joint radius ${joint.radius.toFixed(2)}`);
          }
        }
      }
    }
  }
});
