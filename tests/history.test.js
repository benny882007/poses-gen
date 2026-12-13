import test from "node:test";
import assert from "node:assert/strict";
import { createHistory } from "../history.js";

function snapshot(x = 0, options = {}) {
  return {
    speciesId: options.speciesId ?? "human",
    presetId: options.presetId ?? "stand",
    pose: {
      pelvis: { x, y: 0.5, z: 0 },
      customJoint: { x: x + 0.1, y: 0.25 },
    },
    rotX: options.rotX ?? 0,
    rotY: options.rotY ?? 0,
    rotZ: options.rotZ ?? 0,
  };
}

test("new history starts with no undo or redo steps", () => {
  const history = createHistory(snapshot());
  assert.equal(history.limit, 10);
  assert.equal(history.canUndo, false);
  assert.equal(history.canRedo, false);
  assert.equal(history.undoCount, 0);
  assert.equal(history.redoCount, 0);
  assert.deepEqual(history.getState(), snapshot());
  assert.equal(history.undo(), null);
  assert.equal(history.redo(), null);
});

test("record, undo, and redo restore complete snapshots", () => {
  const history = createHistory(snapshot());
  assert.equal(history.record(snapshot(0.2, { rotX: 15 })), true);
  assert.equal(history.canUndo, true);
  assert.deepEqual(history.getState(), snapshot(0.2, { rotX: 15 }));

  assert.deepEqual(history.undo(), snapshot());
  assert.equal(history.canRedo, true);
  assert.deepEqual(history.redo(), snapshot(0.2, { rotX: 15 }));
  assert.equal(history.canRedo, false);
});

test("recording a no-op does not add a history step", () => {
  const history = createHistory(snapshot());
  assert.equal(history.record(snapshot()), false);
  assert.equal(history.undoCount, 0);
  assert.equal(history.canUndo, false);
});

test("a new edit after undo clears the redo branch", () => {
  const history = createHistory(snapshot());
  history.record(snapshot(0.2));
  history.record(snapshot(0.3));

  assert.deepEqual(history.undo(), snapshot(0.2));
  assert.equal(history.canRedo, true);
  assert.equal(history.record(snapshot(0.25)), true);
  assert.equal(history.canRedo, false);
  assert.deepEqual(history.getState(), snapshot(0.25));
  assert.deepEqual(history.undo(), snapshot(0.2));
});

test("history is bounded by the configured limit and discards only oldest states", () => {
  const history = createHistory(snapshot(), { limit: 5 });
  for (let step = 1; step <= 8; step += 1) {
    history.record(snapshot(step / 10));
  }

  assert.equal(history.undoCount, 5);
  assert.deepEqual(history.undo(), snapshot(0.7));
  assert.deepEqual(history.undo(), snapshot(0.6));
  assert.deepEqual(history.undo(), snapshot(0.5));
  assert.deepEqual(history.undo(), snapshot(0.4));
  assert.deepEqual(history.undo(), snapshot(0.3));
  assert.equal(history.undo(), null);
});

test("history accepts both supported boundary limits", () => {
  assert.equal(createHistory(snapshot(), { limit: 5 }).limit, 5);
  assert.equal(createHistory(snapshot(), { limit: 15 }).limit, 15);
});

test("history rejects limits outside the supported range", () => {
  for (const limit of [0, 4, 16, 1.5, "10", NaN]) {
    assert.throws(() => createHistory(snapshot(), { limit }), RangeError);
  }
});

test("snapshots are copied on input and output", () => {
  const initial = snapshot();
  const history = createHistory(initial);
  initial.pose.pelvis.x = 0.99;

  const exposed = history.getState();
  exposed.pose.pelvis.x = 0.88;
  assert.equal(history.getState().pose.pelvis.x, 0);

  const next = snapshot(0.2);
  history.record(next);
  next.pose.pelvis.x = 0.77;
  assert.deepEqual(history.undo(), snapshot());
});

test("unknown extra joints survive record, undo, and redo", () => {
  const initial = snapshot();
  initial.pose.userDefinedWingTip = { x: 0.9, y: 0.1, z: 0.3 };
  const history = createHistory(initial);
  const next = snapshot(0.2);
  next.pose.userDefinedWingTip = { x: 0.8, y: 0.2, z: 0.4 };

  history.record(next);
  assert.deepEqual(history.undo().pose.userDefinedWingTip, initial.pose.userDefinedWingTip);
  assert.deepEqual(history.redo().pose.userDefinedWingTip, next.pose.userDefinedWingTip);
});

test("history refuses to record a different species until reset", () => {
  const history = createHistory(snapshot());
  assert.throws(
    () => history.record(snapshot(0.2, { speciesId: "dragon" })),
    /reset history/,
  );
  assert.equal(history.undoCount, 0);
  assert.equal(history.getState().speciesId, "human");

  history.reset(snapshot(0.4, { speciesId: "dragon" }));
  assert.equal(history.canUndo, false);
  assert.equal(history.canRedo, false);
  assert.equal(history.getState().speciesId, "dragon");
});

test("reset replaces the starting point and clears both stacks", () => {
  const history = createHistory(snapshot());
  history.record(snapshot(0.2));
  history.undo();
  assert.equal(history.canRedo, true);

  assert.deepEqual(history.reset(snapshot(0.7, { rotZ: 45 })), snapshot(0.7, { rotZ: 45 }));
  assert.equal(history.canUndo, false);
  assert.equal(history.canRedo, false);
  assert.deepEqual(history.getState(), snapshot(0.7, { rotZ: 45 }));
});

test("invalid snapshots are rejected without changing the current history", () => {
  const history = createHistory(snapshot());
  const invalid = [
    null,
    {},
    { ...snapshot(), speciesId: "" },
    { ...snapshot(), pose: [] },
    { ...snapshot(), pose: { elbow: { x: 0, y: Infinity } } },
    { ...snapshot(), rotY: NaN },
    { ...snapshot(), rotZ: "90" },
  ];

  for (const candidate of invalid) {
    assert.throws(() => history.record(candidate), TypeError);
  }
  assert.equal(history.undoCount, 0);
  assert.deepEqual(history.getState(), snapshot());
});

test("cyclic and non-plain snapshot data are rejected", () => {
  const history = createHistory(snapshot());
  const cyclic = snapshot(0.2);
  cyclic.extra = cyclic;
  assert.throws(() => history.record(cyclic), /circular/);

  const withDate = snapshot(0.2);
  withDate.extra = new Date();
  assert.throws(() => history.record(withDate), /plain objects/);
  assert.equal(history.undoCount, 0);
});

test("undo and redo preserve rotation values as well as pose coordinates", () => {
  const history = createHistory(snapshot());
  const rotated = snapshot(0.2, { rotX: 30, rotY: -45, rotZ: 90 });
  history.record(rotated);

  assert.deepEqual(history.undo(), snapshot());
  assert.deepEqual(history.redo(), rotated);
});
