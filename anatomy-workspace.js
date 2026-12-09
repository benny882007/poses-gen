import { applyAnatomyOperation } from "./anatomy-operations.js";
import { validateAnatomyBundle } from "./anatomy-model.js";

const DEFAULT_LIMIT = 10;
const MIN_LIMIT = 5;
const MAX_LIMIT = 15;

function cloneValue(value, seen = new WeakMap()) {
  if (value === null || typeof value !== "object") return value;
  if (seen.has(value)) return seen.get(value);

  const copy = Array.isArray(value) ? [] : {};
  seen.set(value, copy);
  for (const [key, nested] of Object.entries(value)) {
    Object.defineProperty(copy, key, {
      value: cloneValue(nested, seen),
      enumerable: true,
      configurable: true,
      writable: true,
    });
  }
  return copy;
}

function bundlesEqual(left, right, seen = new WeakMap()) {
  if (Object.is(left, right)) return true;
  if (left === null || right === null || typeof left !== "object" || typeof right !== "object") {
    return false;
  }
  if (Array.isArray(left) !== Array.isArray(right)) return false;

  const known = seen.get(left);
  if (known) return known === right;
  seen.set(left, right);

  const leftKeys = Object.keys(left).sort();
  const rightKeys = Object.keys(right).sort();
  if (leftKeys.length !== rightKeys.length) return false;
  for (let index = 0; index < leftKeys.length; index += 1) {
    const key = leftKeys[index];
    if (key !== rightKeys[index] || !bundlesEqual(left[key], right[key], seen)) return false;
  }
  return true;
}

function prepareBundle(bundle) {
  const result = validateAnatomyBundle(bundle);
  if (!result.valid) {
    const error = new TypeError("Cannot create or restore an invalid anatomy bundle");
    error.validationErrors = cloneValue(result.errors);
    throw error;
  }
  return cloneValue(bundle);
}

/**
 * Create a bounded transactional workspace for AnatomyBundle editing.
 *
 * The workspace owns its current bundle and its undo/redo snapshots. Callers
 * only receive defensive copies. A failed operation or a no-op never changes
 * the current bundle or either history stack.
 */
export function createAnatomyWorkspace(initialBundle, options = {}) {
  const limit = options.limit ?? DEFAULT_LIMIT;
  if (!Number.isInteger(limit) || limit < MIN_LIMIT || limit > MAX_LIMIT) {
    throw new RangeError(`Anatomy history limit must be an integer from ${MIN_LIMIT} to ${MAX_LIMIT}`);
  }

  let current = prepareBundle(initialBundle);
  let past = [];
  let future = [];

  function apply(operation) {
    const result = applyAnatomyOperation(current, operation);
    if (!result.valid) {
      return {
        valid: false,
        bundle: cloneValue(current),
        removed: null,
        errors: cloneValue(result.errors),
        recorded: false,
      };
    }

    if (bundlesEqual(current, result.bundle)) {
      return {
        valid: true,
        bundle: cloneValue(current),
        removed: cloneValue(result.removed),
        errors: [],
        recorded: false,
      };
    }

    past.push(current);
    if (past.length > limit) past.shift();
    current = cloneValue(result.bundle);
    future = [];

    return {
      valid: true,
      bundle: cloneValue(current),
      removed: cloneValue(result.removed),
      errors: [],
      recorded: true,
    };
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

  function reset(nextBundle) {
    const prepared = prepareBundle(nextBundle);
    current = prepared;
    past = [];
    future = [];
    return cloneValue(current);
  }

  return Object.freeze({
    apply,
    undo,
    redo,
    reset,
    getBundle: () => cloneValue(current),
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
