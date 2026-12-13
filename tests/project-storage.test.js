import test from "node:test";
import assert from "node:assert/strict";
import {
  createProjectStorage,
  PROJECT_FORMAT_VERSION,
  validateProjectEnvelope,
} from "../project-storage.js";

function makeBundle() {
  return {
    anatomy: {
      id: "storage-rig",
      label: "Storage rig",
      schemaVersion: 1,
      referencePoseId: "storage-reference",
      joints: [
        { id: "root", label: "Root", side: "center" },
        { id: "tip", label: "Tip", side: "left" },
      ],
      segments: [{ id: "root-tip", fromJointId: "root", toJointId: "tip" }],
      constraints: [],
      surfaces: [],
      symmetryPairs: [],
    },
    poses: [{
      id: "storage-reference",
      label: "Reference",
      anatomyId: "storage-rig",
      jointPositions: {
        root: { x: 0.5, y: 0.8, z: 0 },
        tip: { x: 0.5, y: 0.4, z: 0 },
      },
    }],
    visualProfiles: { joints: [], segments: [], surfaces: [] },
  };
}

function createFakeIndexedDB() {
  const databases = new Map();
  let failWrites = false;

  class FakeDatabase {
    constructor(name) {
      this.name = name;
      this.stores = new Map();
      this.objectStoreNames = {
        contains: (storeName) => this.stores.has(storeName),
      };
    }

    createObjectStore(name, options) {
      const store = { keyPath: options.keyPath, records: new Map() };
      this.stores.set(name, store);
      return store;
    }

    transaction(storeName, mode) {
      const store = this.stores.get(storeName);
      const transaction = {
        error: null,
        oncomplete: null,
        onerror: null,
        onabort: null,
        objectStore: () => ({
          get: (key) => {
            const request = { result: undefined, error: null, onsuccess: null, onerror: null };
            queueMicrotask(() => {
              request.result = store.records.has(key)
                ? structuredClone(store.records.get(key))
                : undefined;
              request.onsuccess?.();
              queueMicrotask(() => transaction.oncomplete?.());
            });
            return request;
          },
          put: (value) => {
            queueMicrotask(() => {
              if (failWrites) {
                transaction.error = new Error("simulated quota failure");
                transaction.onerror?.();
                transaction.onabort?.();
                return;
              }
              store.records.set(value[store.keyPath], structuredClone(value));
              transaction.oncomplete?.();
            });
          },
        }),
      };
      assert.ok(mode === "readonly" || mode === "readwrite");
      return transaction;
    }

    close() {}
  }

  return {
    api: {
      open(name) {
        const request = {
          result: null,
          error: null,
          onupgradeneeded: null,
          onsuccess: null,
          onerror: null,
          onblocked: null,
        };
        queueMicrotask(() => {
          let db = databases.get(name);
          const isNew = !db;
          if (!db) {
            db = new FakeDatabase(name);
            databases.set(name, db);
          }
          request.result = db;
          if (isNew) request.onupgradeneeded?.();
          request.onsuccess?.();
        });
        return request;
      },
    },
    setFailWrites(value) {
      failWrites = value;
    },
    seed(name, storeName, projectId, record) {
      let db = databases.get(name);
      if (!db) {
        db = new FakeDatabase(name);
        databases.set(name, db);
      }
      if (!db.objectStoreNames.contains(storeName)) {
        db.createObjectStore(storeName, { keyPath: "projectId" });
      }
      db.stores.get(storeName).records.set(projectId, structuredClone(record));
    },
    read(name, storeName, projectId) {
      return structuredClone(databases.get(name)?.stores.get(storeName)?.records.get(projectId));
    },
  };
}

function makeEnvelope(projectId, bundle, overrides = {}) {
  return {
    formatVersion: PROJECT_FORMAT_VERSION,
    projectId,
    createdAt: "2026-12-10T10:00:00.000Z",
    updatedAt: "2026-12-10T10:00:00.000Z",
    bundle,
    ...overrides,
  };
}

test("project envelope validates format, identity, timestamps, and full AnatomyBundle", () => {
  const envelope = makeEnvelope("active-human", makeBundle());
  assert.equal(validateProjectEnvelope(envelope, "active-human").valid, true);
  assert.equal(validateProjectEnvelope(envelope, "other-project").errors[0].code, "PROJECT_ID_MISMATCH");
  assert.equal(validateProjectEnvelope({ ...envelope, formatVersion: 99 }).errors[0].code,
    "UNSUPPORTED_PROJECT_FORMAT");
  assert.equal(validateProjectEnvelope({ ...envelope, updatedAt: "not-a-date" }).valid, false);

  const invalid = makeEnvelope("active-human", makeBundle());
  invalid.bundle.poses[0].jointPositions.tip.x = Number.NaN;
  assert.equal(validateProjectEnvelope(invalid).valid, false);
});

test("project storage creates, saves, and restores an isolated versioned envelope", async () => {
  const fake = createFakeIndexedDB();
  let tick = 0;
  const storage = createProjectStorage({
    indexedDB: fake.api,
    databaseName: "project-storage-test",
    now: () => `2026-12-10T10:00:0${tick++}.000Z`,
  });

  assert.equal((await storage.load("active-human")).status, "empty");
  const saved = await storage.save("active-human", makeBundle());
  assert.equal(saved.status, "saved");
  assert.equal(saved.envelope.formatVersion, 1);
  assert.equal(saved.envelope.projectId, "active-human");
  assert.equal(saved.envelope.createdAt, "2026-12-10T10:00:00.000Z");
  assert.equal(saved.envelope.updatedAt, "2026-12-10T10:00:00.000Z");

  const restored = await storage.load("active-human");
  assert.equal(restored.status, "loaded");
  assert.deepEqual(restored.envelope.bundle, makeBundle());

  restored.envelope.bundle.anatomy.label = "External mutation";
  assert.equal((await storage.load("active-human")).envelope.bundle.anatomy.label, "Storage rig");
});

test("project storage preserves original creation time and serializes rapid writes", async () => {
  const fake = createFakeIndexedDB();
  const storage = createProjectStorage({
    indexedDB: fake.api,
    databaseName: "project-storage-queue-test",
    now: (() => {
      let second = 0;
      return () => `2026-12-10T11:00:0${second++}.000Z`;
    })(),
  });
  const first = makeBundle();
  const second = makeBundle();
  second.anatomy.label = "Second revision";
  const third = makeBundle();
  third.anatomy.label = "Third revision";

  const results = await Promise.all([
    storage.save("active-human", first),
    storage.save("active-human", second),
    storage.save("active-human", third),
  ]);
  assert.deepEqual(results.map((result) => result.status), ["saved", "saved", "saved"]);
  const restored = await storage.load("active-human");
  assert.equal(restored.envelope.bundle.anatomy.label, "Third revision");
  assert.equal(restored.envelope.createdAt, "2026-12-10T11:00:00.000Z");
  assert.equal(restored.envelope.updatedAt, "2026-12-10T11:00:02.000Z");
});

test("unsupported or corrupt stored projects are blocked from automatic overwrite", async () => {
  const fake = createFakeIndexedDB();
  const unsupported = makeEnvelope("active-human", makeBundle(), { formatVersion: 42 });
  fake.seed("project-storage-blocked-test", "projects", "active-human", unsupported);
  const storage = createProjectStorage({
    indexedDB: fake.api,
    databaseName: "project-storage-blocked-test",
  });

  const loaded = await storage.load("active-human");
  assert.equal(loaded.status, "blocked");
  assert.equal(loaded.errors[0].code, "UNSUPPORTED_PROJECT_FORMAT");
  assert.equal((await storage.save("active-human", makeBundle())).status, "blocked");
  assert.equal(fake.read("project-storage-blocked-test", "projects", "active-human").formatVersion, 42);

  const explicitReplacement = await storage.save("active-human", makeBundle(), { allowReplaceInvalid: true });
  assert.equal(explicitReplacement.status, "saved");
  assert.equal(fake.read("project-storage-blocked-test", "projects", "active-human").formatVersion, 1);
});

test("failed IndexedDB writes keep the previous saved project intact", async () => {
  const fake = createFakeIndexedDB();
  const storage = createProjectStorage({
    indexedDB: fake.api,
    databaseName: "project-storage-write-failure-test",
    now: () => "2026-12-10T12:00:00.000Z",
  });
  assert.equal((await storage.save("active-human", makeBundle())).status, "saved");
  fake.setFailWrites(true);
  const replacement = makeBundle();
  replacement.anatomy.label = "Unsaved revision";
  const result = await storage.save("active-human", replacement);
  assert.equal(result.status, "error");
  assert.equal(result.error, "simulated quota failure");
  fake.setFailWrites(false);
  assert.equal((await storage.load("active-human")).envelope.bundle.anatomy.label, "Storage rig");
});

test("project storage reports unavailable IndexedDB without throwing", async () => {
  const storage = createProjectStorage({ indexedDB: null });
  assert.equal((await storage.load("active-human")).status, "unavailable");
  assert.equal((await storage.save("active-human", makeBundle())).status, "unavailable");
});

test("invalid AnatomyBundle is rejected before touching IndexedDB", async () => {
  const fake = createFakeIndexedDB();
  const storage = createProjectStorage({
    indexedDB: fake.api,
    databaseName: "project-storage-invalid-test",
  });
  const invalid = makeBundle();
  invalid.anatomy.segments = [];
  const result = await storage.save("active-human", invalid);
  assert.equal(result.status, "invalid");
  assert.equal((await storage.load("active-human")).status, "empty");
});
