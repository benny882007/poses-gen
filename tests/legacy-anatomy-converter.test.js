import test from "node:test";
import assert from "node:assert/strict";
import { SPECIES, KIND_COLOR } from "../model-data.js";
import { flipPose } from "../model-lib.js";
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
        minAngle: -(child.hyperext ?? 0),
        maxAngle: child.flex ?? 18,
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
