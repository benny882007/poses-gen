import test from "node:test";
import assert from "node:assert/strict";
import { SPECIES } from "../model-data.js";
import {
  BODY_SHAPE_PARAMETERS,
  BODY_SHAPE_SCHEMA_VERSION,
  bodyShapeScale,
  createDefaultBodyShapeProfile,
  normalizeBodyShapeProfile,
  validateBodyShapeProfile,
} from "../body-shape-profile.js";

test("default body-shape profiles are versioned and complete for every species", () => {
  for (const species of SPECIES) {
    const profile = createDefaultBodyShapeProfile(species.id);
    assert.equal(profile.schemaVersion, BODY_SHAPE_SCHEMA_VERSION);
    assert.equal(profile.speciesId, species.id);
    assert.equal(Object.keys(profile.parameters).length, BODY_SHAPE_PARAMETERS.length);
    assert.deepEqual(validateBodyShapeProfile(profile, species.id), { valid: true, errors: [] });
  }
});

test("body-shape parameter definitions have unique IDs and safe finite ranges", () => {
  const ids = BODY_SHAPE_PARAMETERS.map((item) => item.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const item of BODY_SHAPE_PARAMETERS) {
    assert.ok(item.min > 0 && item.min < item.defaultValue);
    assert.ok(item.defaultValue < item.max && Number.isFinite(item.max));
  }
});

test("normalization applies partial overrides without mutating the source", () => {
  const source = {
    schemaVersion: 1,
    speciesId: "human",
    parameters: { shoulders: 1.4, thigh: 1.2 },
  };
  const normalized = normalizeBodyShapeProfile("human", source);
  assert.ok(normalized);
  assert.equal(normalized.parameters.shoulders, 1.4);
  assert.equal(normalized.parameters.thigh, 1.2);
  assert.equal(normalized.parameters.chest, 1);
  assert.deepEqual(source.parameters, { shoulders: 1.4, thigh: 1.2 });
});

test("normalization rejects mismatched species and unsupported schema versions", () => {
  const profile = createDefaultBodyShapeProfile("human");
  assert.equal(normalizeBodyShapeProfile("beast", profile), null);
  assert.equal(normalizeBodyShapeProfile("human", { ...profile, schemaVersion: 2 }), null);
});

test("normalization rejects unknown, non-finite, and out-of-range parameters", () => {
  const profile = createDefaultBodyShapeProfile("human");
  assert.equal(normalizeBodyShapeProfile("human", {
    ...profile, parameters: { ...profile.parameters, unknown: 1 },
  }), null);
  for (const value of [NaN, Infinity, -Infinity, 0.1, 5]) {
    assert.equal(normalizeBodyShapeProfile("human", {
      ...profile, parameters: { ...profile.parameters, shoulders: value },
    }), null);
  }
});

test("validation reports missing and invalid parameters", () => {
  const result = validateBodyShapeProfile({
    schemaVersion: 1,
    speciesId: "human",
    parameters: { shoulders: 2.5 },
  }, "human");
  assert.equal(result.valid, false);
  assert.ok(result.errors.some((error) => error.includes("head")));
  assert.ok(result.errors.some((error) => error.includes("shoulders")));
});

test("body-shape scale safely falls back for missing or invalid values", () => {
  const profile = createDefaultBodyShapeProfile("human");
  profile.parameters.shoulders = 1.35;
  assert.equal(bodyShapeScale(profile, "shoulders"), 1.35);
  assert.equal(bodyShapeScale(profile, "chest"), 1);
  assert.equal(bodyShapeScale(profile, "unknown"), null);
  assert.equal(bodyShapeScale({ parameters: { shoulders: 99 } }, "shoulders"), 1);
});
