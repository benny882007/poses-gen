import { validateAnatomyBundle } from "./anatomy-model.js";

export const PROJECT_FORMAT_VERSION = 1;
export const PROJECT_DATABASE_NAME = "pose-studio";
export const PROJECT_STORE_NAME = "projects";

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function cloneValue(value) {
  if (typeof structuredClone === "function") return structuredClone(value);
  if (value === undefined) return undefined;
  return JSON.parse(JSON.stringify(value));
}

function validTimestamp(value) {
  return typeof value === "string" && Number.isFinite(Date.parse(value));
}

export function validateProjectEnvelope(envelope, expectedProjectId = null) {
  const errors = [];
  const add = (code, path, message) => errors.push({ code, path, message });

  if (!isRecord(envelope)) {
    return {
      valid: false,
      errors: [{ code: "INVALID_PROJECT_ENVELOPE", path: "$", message: "Expected a project envelope object." }],
    };
  }
  if (envelope.formatVersion !== PROJECT_FORMAT_VERSION) {
    add("UNSUPPORTED_PROJECT_FORMAT", "$.formatVersion", "Unsupported project format version.");
  }
  if (typeof envelope.projectId !== "string" || !envelope.projectId.trim()) {
    add("INVALID_PROJECT_ID", "$.projectId", "Expected a non-empty project ID.");
  } else if (expectedProjectId !== null && envelope.projectId !== expectedProjectId) {
    add("PROJECT_ID_MISMATCH", "$.projectId", "Stored project ID does not match the requested project.");
  }
  if (!validTimestamp(envelope.createdAt)) {
    add("INVALID_PROJECT_TIMESTAMP", "$.createdAt", "Expected a valid creation timestamp.");
  }
  if (!validTimestamp(envelope.updatedAt)) {
    add("INVALID_PROJECT_TIMESTAMP", "$.updatedAt", "Expected a valid update timestamp.");
  }
  const bundleValidation = validateAnatomyBundle(envelope.bundle);
  if (!bundleValidation.valid) {
    for (const error of bundleValidation.errors) {
      errors.push({
        code: "INVALID_PROJECT_BUNDLE",
        path: "$.bundle" + error.path.slice(1),
        message: error.message,
      });
    }
  }
  return { valid: errors.length === 0, errors };
}

/**
 * Local IndexedDB storage for versioned AnatomyBundle project envelopes.
 * The caller supplies a stable projectId (currently one private workspace per
 * built-in species). No network or server API is used.
 */
export function createProjectStorage(options = {}) {
  const indexedDBApi = Object.hasOwn(options, "indexedDB") ? options.indexedDB : globalThis.indexedDB;
  const databaseName = options.databaseName ?? PROJECT_DATABASE_NAME;
  const storeName = options.storeName ?? PROJECT_STORE_NAME;
  const now = options.now ?? (() => new Date().toISOString());
  const states = new Map();
  let databasePromise = null;
  let writeQueue = Promise.resolve();
  let closed = false;

  function openDatabase() {
    if (closed) return Promise.reject(new Error("Project storage is closed."));
    if (!indexedDBApi || typeof indexedDBApi.open !== "function") {
      return Promise.reject(new Error("IndexedDB is unavailable in this browser context."));
    }
    if (!databasePromise) {
      databasePromise = new Promise((resolve, reject) => {
        let request;
        try {
          request = indexedDBApi.open(databaseName, 1);
        } catch (error) {
          reject(error);
          return;
        }
        request.onupgradeneeded = () => {
          const db = request.result;
          if (!db.objectStoreNames.contains(storeName)) {
            db.createObjectStore(storeName, { keyPath: "projectId" });
          }
        };
        request.onsuccess = () => {
          const db = request.result;
          db.onversionchange = () => {
            db.close();
            databasePromise = null;
          };
          resolve(db);
        };
        request.onerror = () => reject(request.error ?? new Error("Unable to open IndexedDB."));
        request.onblocked = () => reject(new Error("IndexedDB upgrade is blocked by another tab."));
      }).catch((error) => {
        databasePromise = null;
        throw error;
      });
    }
    return databasePromise;
  }

  async function load(projectId) {
    if (typeof projectId !== "string" || !projectId.trim()) {
      return { status: "error", envelope: null, error: "Project ID must be a non-empty string." };
    }
    try {
      const db = await openDatabase();
      const envelope = await new Promise((resolve, reject) => {
        const transaction = db.transaction(storeName, "readonly");
        const request = transaction.objectStore(storeName).get(projectId);
        request.onsuccess = () => resolve(request.result ?? null);
        request.onerror = () => reject(request.error ?? new Error("Unable to read the project."));
        transaction.onabort = () => reject(transaction.error ?? new Error("Project read transaction was aborted."));
      });
      if (envelope === null) {
        states.set(projectId, { status: "empty", envelope: null });
        return { status: "empty", envelope: null };
      }
      const validation = validateProjectEnvelope(envelope, projectId);
      if (!validation.valid) {
        states.set(projectId, { status: "blocked", envelope: null, errors: cloneValue(validation.errors) });
        return { status: "blocked", envelope: null, errors: validation.errors };
      }
      const safeEnvelope = cloneValue(envelope);
      states.set(projectId, { status: "loaded", envelope: safeEnvelope });
      return { status: "loaded", envelope: cloneValue(safeEnvelope) };
    } catch (error) {
      states.set(projectId, { status: "unavailable", envelope: null, error: error?.message ?? String(error) });
      return { status: "unavailable", envelope: null, error: error?.message ?? String(error) };
    }
  }

  async function write(projectId, bundle, allowReplaceInvalid) {
    if (typeof projectId !== "string" || !projectId.trim()) {
      return { status: "error", error: "Project ID must be a non-empty string." };
    }
    const bundleValidation = validateAnatomyBundle(bundle);
    if (!bundleValidation.valid) {
      return { status: "invalid", errors: bundleValidation.errors };
    }

    let state = states.get(projectId);
    if (!state) {
      const loaded = await load(projectId);
      if (loaded.status === "unavailable") return loaded;
      state = states.get(projectId);
    }
    if (state?.status === "blocked" && !allowReplaceInvalid) {
      return { status: "blocked", errors: cloneValue(state.errors) };
    }
    if (state?.status === "unavailable") {
      return { status: "unavailable", error: state.error };
    }

    const timestamp = now();
    const envelope = {
      formatVersion: PROJECT_FORMAT_VERSION,
      projectId,
      createdAt: state?.status === "loaded" ? state.envelope.createdAt : timestamp,
      updatedAt: timestamp,
      bundle: cloneValue(bundle),
    };
    const envelopeValidation = validateProjectEnvelope(envelope, projectId);
    if (!envelopeValidation.valid) {
      return { status: "invalid", errors: envelopeValidation.errors };
    }

    try {
      const db = await openDatabase();
      await new Promise((resolve, reject) => {
        const transaction = db.transaction(storeName, "readwrite");
        transaction.objectStore(storeName).put(envelope);
        transaction.oncomplete = resolve;
        transaction.onerror = () => reject(transaction.error ?? new Error("Project write failed."));
        transaction.onabort = () => reject(transaction.error ?? new Error("Project write transaction was aborted."));
      });
      const safeEnvelope = cloneValue(envelope);
      states.set(projectId, { status: "loaded", envelope: safeEnvelope });
      return { status: "saved", envelope: cloneValue(safeEnvelope) };
    } catch (error) {
      return { status: "error", error: error?.message ?? String(error) };
    }
  }

  function save(projectId, bundle, saveOptions = {}) {
    const allowReplaceInvalid = saveOptions.allowReplaceInvalid === true;
    const task = writeQueue.then(() => write(projectId, bundle, allowReplaceInvalid));
    writeQueue = task.then(() => undefined, () => undefined);
    return task;
  }

  function close() {
    closed = true;
    if (databasePromise) {
      databasePromise.then((db) => db.close()).catch(() => {});
    }
    databasePromise = null;
  }

  return Object.freeze({ load, save, close });
}
