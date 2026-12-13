import test from "node:test";
import assert from "node:assert/strict";
import {
  ANATOMY_DOCUMENT_FORMAT,
  ANATOMY_DOCUMENT_VERSION,
  createAnatomyDocument,
  decodeAnatomyDocument,
} from "../anatomy-document.js";

function makeBundle() {
  return {
    anatomy: {
      id: "document-rig",
      label: "Document rig",
      schemaVersion: 1,
      referencePoseId: "document-reference",
      joints: [{ id: "root", label: "Root", side: "center" }],
      segments: [],
      constraints: [],
      surfaces: [],
      symmetryPairs: [],
    },
    poses: [{
      id: "document-reference",
      label: "Reference",
      anatomyId: "document-rig",
      jointPositions: { root: { x: 0.5, y: 0.5, z: 0 } },
    }],
    visualProfiles: { joints: [], segments: [], surfaces: [] },
  };
}

test("AnatomyDocument wraps a valid bundle in an independently versioned format", () => {
  const bundle = makeBundle();
  const document = createAnatomyDocument(bundle);
  assert.deepEqual(document, {
    format: ANATOMY_DOCUMENT_FORMAT,
    formatVersion: ANATOMY_DOCUMENT_VERSION,
    bundle,
  });
  assert.deepEqual(decodeAnatomyDocument(document), {
    valid: true,
    legacy: false,
    bundle,
    errors: [],
  });
});

test("legacy unwrapped AnatomyBundle remains importable", () => {
  const bundle = makeBundle();
  const decoded = decodeAnatomyDocument(bundle);
  assert.equal(decoded.valid, true);
  assert.equal(decoded.legacy, true);
  assert.deepEqual(decoded.bundle, bundle);
});

test("unknown document identifiers and future versions are rejected, not treated as legacy", () => {
  const bundle = makeBundle();
  const unknownFormat = decodeAnatomyDocument({
    format: "other.application.document",
    formatVersion: 1,
    bundle,
  });
  assert.equal(unknownFormat.valid, false);
  assert.ok(unknownFormat.errors.some((error) => error.code === "UNKNOWN_ANATOMY_DOCUMENT_FORMAT"));

  const futureVersion = decodeAnatomyDocument({
    format: ANATOMY_DOCUMENT_FORMAT,
    formatVersion: ANATOMY_DOCUMENT_VERSION + 1,
    bundle,
  });
  assert.equal(futureVersion.valid, false);
  assert.equal(futureVersion.bundle, null);
  assert.ok(futureVersion.errors.some((error) => error.code === "UNSUPPORTED_ANATOMY_DOCUMENT_VERSION"));
});

test("invalid wrapped and legacy bundles are rejected", () => {
  const invalid = makeBundle();
  invalid.poses[0].jointPositions.root.x = Number.NaN;
  assert.equal(decodeAnatomyDocument({
    format: ANATOMY_DOCUMENT_FORMAT,
    formatVersion: ANATOMY_DOCUMENT_VERSION,
    bundle: invalid,
  }).valid, false);
  assert.equal(decodeAnatomyDocument(invalid).valid, false);
});

test("document creation refuses invalid bundles", () => {
  const invalid = makeBundle();
  invalid.poses[0].jointPositions.root.x = Number.NaN;
  assert.throws(() => createAnatomyDocument(invalid), /Cannot create an invalid AnatomyDocument/);
});
