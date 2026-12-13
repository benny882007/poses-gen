/**
 * Short in-memory undo/redo history for Pose Studio editor snapshots.
 *
 * A snapshot is an editor state:
 * {
 *   speciesId: string,
 *   presetId?: string | null,
 *   pose: Record<string, { x: number, y: number, z?: number }>,
 *   rotX: number,
 *   rotY: number,
 *   rotZ: number
 * }
 *
 * The module has no DOM, storage, rendering, or solver dependencies.
 */

const DEFAULT_LIMIT = 10;
const MIN_LIMIT = 5;
const MAX_LIMIT = 15;

function isRecord(value) {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function cloneValue(value, ancestors = new WeakSet()) {
  if (
    value === null ||
    typeof value === "string" ||
    typeof value === "boolean" ||
    typeof value === "undefined"
  ) {
    return value;
  }
  if (typeof value === "number") {
    if (!Number.isFinite(value)) throw new TypeError("Snapshot contains a non-finite number");
    return value;
  }
  if (typeof value !== "object") {
    throw new TypeError("Snapshot contains a non-data value");
  }
  if (ancestors.has(value)) throw new TypeError("Snapshot must not contain circular references");

  ancestors.add(value);
  let result;
  if (Array.isArray(value)) {
    result = value.map((item) => cloneValue(item, ancestors));
  } else {
    if (!isRecord(value)) throw new TypeError("Snapshot objects must be plain objects");
    result = Object.fromEntries(
      Object.keys(value).map((key) => [key, cloneValue(value[key], ancestors)]),
    );
  }
  ancestors.delete(value);
  return result;
}

function validateSnapshot(snapshot) {
  if (!isRecord(snapshot)) throw new TypeError("Editor snapshot must be a plain object");
  if (typeof snapshot.speciesId !== "string" || snapshot.speciesId.trim() === "") {
    throw new TypeError("Editor snapshot requires a non-empty speciesId");
  }
  if (
    snapshot.presetId !== undefined &&
    snapshot.presetId !== null &&
    typeof snapshot.presetId !== "string"
  ) {
    throw new TypeError("presetId must be a string or null");
  }
  if (!isRecord(snapshot.pose)) throw new TypeError("Editor snapshot requires a pose object");

  for (const [jointId, point] of Object.entries(snapshot.pose)) {
    if (jointId.trim() === "" || !isRecord(point)) {
      throw new TypeError("Pose entries must map non-empty joint IDs to coordinate objects");
    }
    if (!Number.isFinite(point.x) || !Number.isFinite(point.y)) {
      throw new TypeError(`Pose point "${jointId}" requires finite x and y coordinates`);
    }
    if (point.z !== undefined && !Number.isFinite(point.z)) {
      throw new TypeError(`Pose point "${jointId}" has a non-finite z coordinate`);
    }
  }

  for (const key of ["rotX", "rotY", "rotZ"]) {
    if (!Number.isFinite(snapshot[key])) {
      throw new TypeError(`Editor snapshot requires a finite ${key}`);
    }
  }
}

function snapshotsEqual(left, right) {
  if (Object.is(left, right)) return true;
  if (left === null || right === null || typeof left !== "object" || typeof right !== "object") {
    return false;
  }
  if (Array.isArray(left) !== Array.isArray(right)) return false;

  const leftKeys = Object.keys(left).sort();
  const rightKeys = Object.keys(right).sort();
  if (leftKeys.length !== rightKeys.length) return false;
  for (let index = 0; index < leftKeys.length; index += 1) {
    const key = leftKeys[index];
    if (key !== rightKeys[index] || !snapshotsEqual(left[key], right[key])) return false;
  }
  return true;
}

function prepareSnapshot(snapshot) {
  validateSnapshot(snapshot);
  const copy = cloneValue(snapshot);
  validateSnapshot(copy);
  return copy;
}

/**
 * Create a bounded undo/redo history around an initial editor snapshot.
 *
 * record(nextSnapshot) records one completed operation and returns false for
 * a no-op. Use reset(nextSnapshot) when the editor switches anatomy or loads
 * a project that must become a new history starting point.
 */
export function createHistory(initialSnapshot, options = {}) {
  const limit = options.limit ?? DEFAULT_LIMIT;
  if (!Number.isInteger(limit) || limit < MIN_LIMIT || limit > MAX_LIMIT) {
    throw new RangeError(`History limit must be an integer from ${MIN_LIMIT} to ${MAX_LIMIT}`);
  }

  let current = prepareSnapshot(initialSnapshot);
  let past = [];
  let future = [];

  function record(nextSnapshot) {
    const next = prepareSnapshot(nextSnapshot);
    if (next.speciesId !== current.speciesId) {
      throw new RangeError("Cannot record a different species; reset history for the new species");
    }
    if (snapshotsEqual(current, next)) return false;

    past.push(current);
    if (past.length > limit) past.shift();
    current = next;
    future = [];
    return true;
  }

  function undo() {
    if (past.length === 0) return null;
    future.push(current);
    current = past.pop();
    return cloneValue(current);
  }

  function redo() {
    if (future.length === 0) return null;
    past.push(current);
    if (past.length > limit) past.shift();
    current = future.pop();
    return cloneValue(current);
  }

  function reset(nextSnapshot) {
    current = prepareSnapshot(nextSnapshot);
    past = [];
    future = [];
    return cloneValue(current);
  }

  return Object.freeze({
    record,
    undo,
    redo,
    reset,
    getState: () => cloneValue(current),
    get canUndo() {
      return past.length > 0;
    },
    get canRedo() {
      return future.length > 0;
    },
    get undoCount() {
      return past.length;
    },
    get redoCount() {
      return future.length;
    },
    limit,
  });
}
