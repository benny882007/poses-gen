import test from "node:test";
import assert from "node:assert/strict";
import { SPECIES, KIND_COLOR } from "../model-data.js";
import { flipPose, tryPoseRestAngles, poseJson } from "../model-lib.js";
import { validateAnatomyDefinition } from "../anatomy-model.js";
import { convertLegacySpecies } from "../legacy-anatomy-converter.js";

const EXPECTED_SPECIES = ["human", "anthro", "beast", "hybrid", "centaur", "mermaid", "dragon", "fairy"];

function assertSymmetryMatchesLegacy(bundle, pose) {
  const converted = Object.fromEntries(
    Object.entries(pose).map(([id, point]) => [id, { ...point, x: 1 - point.x }]),
  );
  for (const pair of bundle.anatomy.symmetryPairs) {
    const temporary = converted[pair.aJointId];
    converted[pair.aJointId] = converted[pair.bJointId];
    converted[pair.bJointId] = temporary;
  }
  assert.deepEqual(converted, flipPose(
    SPECIES.find((species) => species.id === bundle.anatomy.id),
    pose,
  ));
}

test("converter covers all eight legacy species and all nine presets", () => {
  assert.deepEqual(SPECIES.map((species) => species.id), EXPECTED_SPECIES);
  const bundles = SPECIES.map(convertLegacySpecies);
  assert.ok(bundles.every((bundle) => bundle.valid), bundles.flatMap((bundle) => bundle.errors));
  assert.equal(bundles.reduce((sum, bundle) => sum + bundle.poses.length, 0), 9);
  for (const bundle of bundles) {
    assert.equal(validateAnatomyDefinition(bundle.anatomy).valid, true);
    assert.equal(bundle.anatomy.referencePoseId, bundle.poses[0].id);
    assert.ok(bundle.poses.every((pose) => pose.anatomyId === bundle.anatomy.id));
    assert.ok(bundle.poses.every((pose) => bundle.anatomy.joints.every((joint) => pose.jointPositions[joint.id])));
  }
});

test("converter preserves every legacy parent edge with deterministic segment IDs", () => {
  for (const species of SPECIES) {
    const bundle = convertLegacySpecies(species);
    const expected = species.joints.filter((joint) => joint.parent != null);
    assert.deepEqual(bundle.anatomy.segments, expected.map((joint) => ({
      id: "segment:" + joint.id,
      fromJointId: joint.parent,
      toJointId: joint.id,
      visualProfileId: "visual:segment:" + joint.id,
    })));
  }
});

test("converter preserves edge-specific constraint semantics and signed ranges", () => {
  for (const species of SPECIES) {
    const bundle = convertLegacySpecies(species);
    const byId = new Map(species.joints.map((joint) => [joint.id, joint]));
    const expected = species.joints.filter((child) => byId.get(child.parent)?.parent);
    assert.equal(bundle.anatomy.constraints.length, expected.length);
    for (let index = 0; index < expected.length; index += 1) {
      const child = expected[index];
      const pivot = byId.get(child.parent);
      const constraint = bundle.anatomy.constraints[index];
      assert.deepEqual(constraint, {
        id: "constraint:" + child.id,
        pivotJointId: pivot.id,
        incomingSegmentId: "segment:" + pivot.id,
        outgoingSegmentId: "segment:" + child.id,
        type: "hinge",
        referenceFrame: "pose-xy",
        minAngle: -(child.hyperext ?? 0),
        maxAngle: child.flex ?? 180,
        bendDirection: child.bendSign === -1 ? "negative" : "positive",
      });
    }
  }
});

test("converter symmetry pairs reproduce legacy flipPose for every species preset", () => {
  for (const species of SPECIES) {
    const bundle = convertLegacySpecies(species);
    for (const preset of species.presets) assertSymmetryMatchesLegacy(bundle, preset.pose);
  }
});

test("converter preserves ordered membrane anchors and explicit closure", () => {
  for (const species of SPECIES) {
    const bundle = convertLegacySpecies(species);
    assert.deepEqual(bundle.anatomy.surfaces.map((surface) => surface.anchorJointIds), species.membranes);
    assert.ok(bundle.anatomy.surfaces.every((surface) => surface.closed === true));
    assert.equal(bundle.visualProfiles.surfaces.length, species.membranes.length);
  }
});

test("converter keeps joint, segment, and surface visuals in separate registries", () => {
  for (const species of SPECIES) {
    const bundle = convertLegacySpecies(species);
    assert.equal(bundle.visualProfiles.joints.length, species.joints.length);
    assert.equal(bundle.visualProfiles.segments.length, species.joints.length - 1);
    for (const joint of species.joints) {
      const jointProfile = bundle.visualProfiles.joints.find((profile) => profile.id === "visual:joint:" + joint.id);
      assert.equal(jointProfile.kind, joint.kind);
      assert.equal(jointProfile.radius, joint.thick);
      assert.equal(jointProfile.radiusScale, joint.kind === "head" ? 2.4 : 0.95);
      assert.equal(jointProfile.color, KIND_COLOR[joint.kind][1]);
      if (joint.parent) {
        const segmentProfile = bundle.visualProfiles.segments.find((profile) => profile.id === "visual:segment:" + joint.id);
        assert.equal(segmentProfile.thickness, joint.thick);
        assert.deepEqual([segmentProfile.colorStart, segmentProfile.colorEnd], KIND_COLOR[joint.kind]);
      }
    }
  }
});

test("converter reports undefined reference hinge directions instead of substituting zero", () => {
  const species = structuredClone(SPECIES[0]);
  const preset = species.presets[0];
  preset.pose.neck.x = preset.pose.pelvis.x;
  preset.pose.neck.y = preset.pose.pelvis.y;
  const result = convertLegacySpecies(species);
  assert.equal(result.valid, true);
  assert.ok(result.warnings.some((warning) => warning.code === "UNDEFINED_REFERENCE_ANGLE" && warning.jointId === "head"));
});

test("converter rejects malformed extra pose points without throwing or mutating input", () => {
  const species = structuredClone(SPECIES[0]);
  species.presets[0].pose.extensionJoint = null;
  const before = JSON.stringify(species);
  const result = convertLegacySpecies(species);
  assert.equal(result.valid, false);
  assert.ok(result.errors.some((error) => error.code === "INVALID_EXTRA_POSE_POINT"));
  assert.equal(JSON.stringify(species), before);
});

test("converter deeply preserves valid unknown extra pose points without sharing nested data", () => {
  const species = structuredClone(SPECIES[0]);
  const extraPoint = {
    x: 0.73,
    y: 0.62,
    z: 0.19,
    source: "newer-editor",
    metadata: { revision: 3, tags: ["forward-compatible"] },
  };
  species.presets[0].pose.extensionTail = extraPoint;
  const result = convertLegacySpecies(species);
  assert.equal(result.valid, true);
  assert.deepEqual(result.poses[0].jointPositions.extensionTail, extraPoint);
  assert.notEqual(result.poses[0].jointPositions.extensionTail, extraPoint);
  assert.notEqual(result.poses[0].jointPositions.extensionTail.metadata, extraPoint.metadata);
  result.poses[0].jointPositions.extensionTail.metadata.revision = 9;
  result.poses[0].jointPositions.extensionTail.metadata.tags.push("converted");
  assert.deepEqual(species.presets[0].pose.extensionTail, extraPoint);
});

test("converter preserves unmapped species, joint, preset, and point metadata", () => {
  const species = structuredClone(SPECIES[0]);
  species.futureSpeciesData = { source: "extension", flags: ["alpha"] };
  species.joints.find((joint) => joint.id === "head").futureJointData = {
    confidence: 0.97,
    tags: ["landmark"],
  };
  species.presets[0].futurePresetData = { revision: 4, notes: ["custom"] };
  species.presets[0].pose.head.futurePointData = { authoringTool: "next-editor" };

  const result = convertLegacySpecies(species);
  assert.equal(result.valid, true);
  assert.deepEqual(result.legacyExtras.species, {
    blurb: species.blurb,
    futureSpeciesData: { source: "extension", flags: ["alpha"] },
  });
  assert.deepEqual(result.legacyExtras.joints.head, {
    flex: 35,
    hyperext: 10,
    bendSign: 1,
    futureJointData: { confidence: 0.97, tags: ["landmark"] },
  });
  assert.deepEqual(result.legacyExtras.presets, {
    [species.presets[0].id]: { futurePresetData: { revision: 4, notes: ["custom"] } },
  });
  assert.deepEqual(
    result.poses[0].jointPositions.head.futurePointData,
    { authoringTool: "next-editor" },
  );

  result.legacyExtras.species.futureSpeciesData.flags.push("mutated");
  result.legacyExtras.joints.head.futureJointData.tags.push("mutated");
  result.legacyExtras.presets[species.presets[0].id].futurePresetData.notes.push("mutated");
  result.poses[0].jointPositions.head.futurePointData.authoringTool = "mutated";
  assert.deepEqual(species.futureSpeciesData.flags, ["alpha"]);
  assert.deepEqual(species.joints.find((joint) => joint.id === "head").futureJointData.tags, ["landmark"]);
  assert.deepEqual(species.presets[0].futurePresetData.notes, ["custom"]);
  assert.equal(species.presets[0].pose.head.futurePointData.authoringTool, "next-editor");
});

test("converter preserves original joint limit fields for constrained and unconstrained joints", () => {
  const species = structuredClone(SPECIES[0]);
  const root = species.joints.find((joint) => joint.id === "pelvis");
  const rootChild = species.joints.find((joint) => joint.id === "neck");
  const constrained = species.joints.find((joint) => joint.id === "head");
  delete root.flex;
  root.hyperext = null;
  rootChild.flex = 42;
  constrained.flex = 180;
  delete constrained.hyperext;

  const result = convertLegacySpecies(species);
  assert.equal(result.valid, true);
  assert.deepEqual(result.legacyExtras.joints.pelvis, {
    hyperext: null,
    bendSign: 1,
  });
  assert.deepEqual(result.legacyExtras.joints.neck, {
    flex: 42,
    hyperext: 8,
    bendSign: 1,
  });
  assert.deepEqual(result.legacyExtras.joints.head, {
    flex: 180,
    bendSign: 1,
  });
});

test("converter rejects missing reference coordinates and does not mutate input", () => {
  const species = structuredClone(SPECIES[0]);
  delete species.presets[0].pose.head;
  const before = JSON.stringify(species);
  const result = convertLegacySpecies(species);
  assert.equal(result.valid, false);
  assert.ok(result.errors.some((error) => error.code === "MISSING_OR_INVALID_POSE_POINT"));
  assert.equal(JSON.stringify(species), before);
});

test("converter rejects a species without a reference preset", () => {
  const species = structuredClone(SPECIES[0]);
  species.presets = [];
  const result = convertLegacySpecies(species);
  assert.equal(result.valid, false);
  assert.ok(result.errors.some((error) => error.code === "MISSING_REFERENCE_PRESET"));
});

test("converter derives neutral angles from the reference pose with legacy signs", () => {
  const wrap = (angle) => {
    while (angle > Math.PI) angle -= Math.PI * 2;
    while (angle < -Math.PI) angle += Math.PI * 2;
    return angle;
  };
  for (const species of SPECIES) {
    const bundle = convertLegacySpecies(species);
    const reference = bundle.poses.find((pose) => pose.id === bundle.anatomy.referencePoseId);
    const legacyRest = tryPoseRestAngles(species, reference.jointPositions);
    assert.equal(legacyRest.error, null);
    const segments = new Map(bundle.anatomy.segments.map((segment) => [segment.id, segment]));
    for (const constraint of bundle.anatomy.constraints) {
      const incoming = segments.get(constraint.incomingSegmentId);
      const outgoing = segments.get(constraint.outgoingSegmentId);
      const g = reference.jointPositions[incoming.fromJointId];
      const p = reference.jointPositions[constraint.pivotJointId];
      const c = reference.jointPositions[outgoing.toJointId];
      const incomingAngle = Math.atan2(p.y - g.y, p.x - g.x);
      const outgoingAngle = Math.atan2(c.y - p.y, c.x - p.x);
      const sign = constraint.bendDirection === "negative" ? -1 : 1;
      const migratedAngle = wrap(outgoingAngle - incomingAngle) * sign;
      const legacyAngle = legacyRest.angles[outgoing.toJointId] * Math.PI / 180;
      assert.ok(Math.abs(wrap(migratedAngle - legacyAngle)) < 1e-12, species.id + ":" + outgoing.toJointId);
    }
  }
});

test("converter applies the exact legacy fallback for absent angle limits", () => {
  const species = structuredClone(SPECIES[0]);
  delete species.joints.find((joint) => joint.id === "head").flex;
  delete species.joints.find((joint) => joint.id === "head").hyperext;
  const result = convertLegacySpecies(species);
  assert.equal(result.valid, true);
  const constraint = result.anatomy.constraints.find((item) => item.id === "constraint:head");
  assert.equal(constraint.maxAngle, 180);
  assert.ok(constraint.minAngle === 0);
});

test("converter rejects duplicate preset IDs and invalid legacy angle limits", () => {
  const duplicate = structuredClone(SPECIES[0]);
  duplicate.presets[1].id = duplicate.presets[0].id;
  assert.ok(convertLegacySpecies(duplicate).errors.some((error) => error.code === "DUPLICATE_LEGACY_PRESET"));

  const negativeFlex = structuredClone(SPECIES[0]);
  negativeFlex.joints.find((joint) => joint.id === "head").flex = -1;
  assert.ok(convertLegacySpecies(negativeFlex).errors.some((error) => error.code === "INVALID_LEGACY_FLEXION"));

  const negativeHyperextension = structuredClone(SPECIES[0]);
  negativeHyperextension.joints.find((joint) => joint.id === "head").hyperext = -1;
  assert.ok(convertLegacySpecies(negativeHyperextension).errors.some((error) => error.code === "INVALID_LEGACY_HYPEREXTENSION"));
});

test("converter preserves zero and unbounded non-negative legacy angle limits", () => {
  const species = structuredClone(SPECIES[0]);
  const head = species.joints.find((joint) => joint.id === "head");
  head.flex = 720;
  head.hyperext = 540;
  const wide = convertLegacySpecies(species);
  assert.equal(wide.valid, true);
  const wideConstraint = wide.anatomy.constraints.find((item) => item.id === "constraint:head");
  assert.equal(wideConstraint.maxAngle, 720);
  assert.equal(wideConstraint.minAngle, -540);
  head.flex = 0;
  head.hyperext = 0;
  const zero = convertLegacySpecies(species);
  assert.equal(zero.valid, true);
  const zeroConstraint = zero.anatomy.constraints.find((item) => item.id === "constraint:head");
  assert.equal(zeroConstraint.maxAngle, 0);
  assert.ok(zeroConstraint.minAngle === 0);
});

test("converter rejects legacy bend signs that cannot be represented by the v2 solver", () => {
  for (const bendSign of [0, 2, -2, "−1", "1"]) {
    const species = structuredClone(SPECIES[0]);
    species.joints.find((joint) => joint.id === "head").bendSign = bendSign;
    const result = convertLegacySpecies(species);
    assert.equal(result.valid, false);
    assert.ok(result.errors.some((error) => error.code === "INVALID_LEGACY_BEND_SIGN"));
  }

  for (const bendSign of [undefined, null, -1, 1]) {
    const species = structuredClone(SPECIES[0]);
    const head = species.joints.find((joint) => joint.id === "head");
    if (bendSign === undefined) delete head.bendSign;
    else head.bendSign = bendSign;
    assert.equal(convertLegacySpecies(species).valid, true);
  }
});

test("converter rejects presets without labels", () => {
  const species = structuredClone(SPECIES[0]);
  delete species.presets[0].label;
  const result = convertLegacySpecies(species);
  assert.equal(result.valid, false);
  assert.ok(result.errors.some((error) => error.code === "INVALID_LEGACY_PRESET_LABEL"));
});

test("valid conversion preserves source presets and leaves legacy JSON export unchanged", () => {
  for (const species of SPECIES) {
    const before = JSON.stringify(species);
    const exportsBefore = species.presets.map((preset) =>
      poseJson(species, preset.pose, 1024, 768),
    );
    const result = convertLegacySpecies(species);
    assert.equal(result.valid, true);
    assert.equal(JSON.stringify(species), before, species.id + " source mutation");
    assert.deepEqual(
      result.poses.map((pose) => pose.jointPositions),
      species.presets.map((preset) => preset.pose),
      species.id + " pose data",
    );
    assert.deepEqual(
      species.presets.map((preset) => poseJson(species, preset.pose, 1024, 768)),
      exportsBefore,
      species.id + " legacy export",
    );
  }
});

test("legacy JSON export preserves unknown joint coordinates through serialization", () => {
  const species = SPECIES.find((item) => item.id === "human");
  const pose = structuredClone(species.presets[0].pose);
  pose.extensionTail = { x: 0.73, y: 0.62, z: 0.19, source: "newer-editor" };
  pose.futureWing = { x: 0.31, y: 0.27 };

  const exported = poseJson(species, pose, 1200, 800);
  const serialized = JSON.stringify(exported);
  const restored = JSON.parse(serialized);

  assert.deepEqual(restored.extraJoints, {
    extensionTail: { x: 0.73 * 1200, y: 0.62 * 800, z: 0.19 },
    futureWing: { x: 0.31 * 1200, y: 0.27 * 800, z: 0 },
  });
  assert.equal(restored.joints.some((joint) => joint.id === "extensionTail"), false);
});

test("converter preserves the exact legacy surface visual style", () => {
  const expected = {
    fill: "rgba(150, 130, 200, 0.35)",
    stroke: "rgba(210, 200, 240, 0.7)",
    strokeWidthScale: 0.003,
    minimumStrokeWidth: 1,
  };
  for (const species of SPECIES) {
    const result = convertLegacySpecies(species);
    assert.ok(result.valid);
    assert.deepEqual(result.visualProfiles.surfaces, species.membranes.map((_, index) => ({
      id: "visual:surface:membrane:" + index,
      ...expected,
    })));
  }
});
