import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { chromium } from "playwright";
import { SPECIES } from "../model-data.js";
import { nearest, projectJoint, rotatePose3D } from "../model-lib.js";
import { validateAnatomyBundle } from "../anatomy-model.js";
import { convertLegacySpecies } from "../legacy-anatomy-converter.js";
import { createLegacyAnatomyDragAdapter } from "../legacy-anatomy-drag-adapter.js";

let server;
let browser;
let baseUrl;

before(async () => {
  server = spawn("python3", ["-u", "server.py"], {
    cwd: process.cwd(),
    env: { ...process.env, POSE_STUDIO_HOST: "127.0.0.1", POSE_STUDIO_PORT: "0" },
    stdio: ["ignore", "pipe", "pipe"],
  });
  const line = await new Promise((resolve, reject) => {
    let output = "";
    let errors = "";
    const timeout = setTimeout(() => reject(new Error("Local server did not start. stderr: " + errors)), 10000);
    server.stdout.setEncoding("utf8");
    server.stderr.setEncoding("utf8");
    server.stdout.on("data", (chunk) => {
      output += chunk;
      const match = output.match(/http:\/\/127\.0\.0\.1:(\d+)\//);
      if (match) {
        clearTimeout(timeout);
        resolve(match[1]);
      }
    });
    server.stderr.on("data", (chunk) => { errors += chunk; });
    server.once("error", reject);
    server.once("exit", (code) => reject(new Error("Local server exited before startup (code " + code + "). stderr: " + errors)));
  });
  baseUrl = "http://127.0.0.1:" + line + "/";
  browser = await chromium.launch({ headless: true });
});

after(async () => {
  await browser?.close();
  if (server && server.exitCode === null) {
    server.kill("SIGTERM");
    await once(server, "exit");
  }
});

async function newPage() {
  const page = await browser.newPage({ acceptDownloads: true });
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  return { page, errors };
}


test("body surface mode and per-species shape profile persist independently", async () => {
  const { page, errors } = await newPage();
  await page.goto(baseUrl);
  const firstShapeSlider = page.locator("#bodyShapeControls input[type=range]").first();
  await firstShapeSlider.evaluate((slider) => {
    slider.value = "1.25";
    slider.dispatchEvent(new Event("input", { bubbles: true }));
  });
  assert.equal(await page.evaluate(() => localStorage.getItem("pose-studio-v2")), null);
  await page.locator("#speciesBtns button").filter({ hasText: "Дракон" }).click();
  const dragonHeadSlider = page.locator("#bodyShapeControls input[type=range]").first();
  await dragonHeadSlider.evaluate((slider) => {
    slider.value = "1.4";
    slider.dispatchEvent(new Event("input", { bubbles: true }));
  });
  const storedProfiles = await page.evaluate(() => JSON.parse(localStorage.getItem("pose-studio-body-shapes-v1")));
  assert.equal(storedProfiles.human.parameters.head, 1.25);
  assert.equal(storedProfiles.dragon.parameters.head, 1.4);

  await page.reload();
  assert.equal(await page.locator("#bodyShapeControls input[type=range]").first().inputValue(), "1.4");
  await page.locator("#speciesBtns button").filter({ hasText: "Человек" }).click();
  assert.equal(await page.locator("#bodyShapeControls input[type=range]").first().inputValue(), "1.25");
  await page.locator("#chkBodySurface").check();
  await page.reload();
  assert.equal(await page.locator("#chkBodySurface").isChecked(), true);
  assert.equal(await page.locator("#bodyShapeControls input[type=range]").first().inputValue(), "1.25");
  assert.deepEqual(errors, []);
  await page.close();
});

test("selected preset and pose survive a browser reload", async () => {
  const { page, errors } = await newPage();
  await page.goto(baseUrl);
  const presetButtons = page.locator("#presetBtns button");
  assert.ok(await presetButtons.count() > 1, `human species should provide multiple presets; page errors: ${errors.join(" | ")}`);
  await presetButtons.nth(1).click();
  const selectedLabel = await page.locator("#presetBtns button.active").innerText();
  const savedPresetId = await page.evaluate(() => JSON.parse(localStorage.getItem("pose-studio-v2")).presetId);
  await page.reload();
  assert.equal(await page.locator("#presetBtns button.active").innerText(), selectedLabel);
  const restoredPresetId = await page.evaluate(() => JSON.parse(localStorage.getItem("pose-studio-v2")).presetId);
  assert.equal(restoredPresetId, savedPresetId);
  assert.deepEqual(errors, []);
  await page.close();
});


test("unknown extra pose joints survive storage normalization, edits, and reload", async () => {
  const { page, errors } = await newPage();
  const human = SPECIES.find((item) => item.id === "human");
  const extraPoint = { x: 0.73, y: 0.62, z: 0.19 };
  const saved = {
    speciesId: "human",
    presetId: human.presets[0].id,
    pose: { ...human.presets[0].pose, extensionTail: extraPoint },
    sizeId: "768",
    limits: true,
    mannequin: true,
    labels: false,
    rotX: 0,
    rotY: 0,
    rotZ: 0,
  };
  await page.goto(baseUrl);
  await page.evaluate((value) => {
    localStorage.setItem("pose-studio-v2", JSON.stringify(value));
  }, saved);
  await page.reload();
  const initial = await page.evaluate(() => JSON.parse(localStorage.getItem("pose-studio-v2")));
  assert.deepEqual(initial.pose.extensionTail, extraPoint);

  await page.locator("#presetBtns button").filter({ hasText: /^Отразить$/ }).click();
  const edited = await page.evaluate(() => JSON.parse(localStorage.getItem("pose-studio-v2")));
  assert.deepEqual(edited.pose.extensionTail, {
    x: 1 - extraPoint.x,
    y: extraPoint.y,
    z: extraPoint.z,
  });

  await page.reload();
  const restored = await page.evaluate(() => JSON.parse(localStorage.getItem("pose-studio-v2")));
  assert.deepEqual(restored.pose.extensionTail, edited.pose.extensionTail);

  const downloadPromise = page.waitForEvent("download");
  await page.locator("#btnJson").click();
  const download = await downloadPromise;
  const stream = await download.createReadStream();
  const chunks = [];
  for await (const chunk of stream) chunks.push(chunk);
  const exported = JSON.parse(Buffer.concat(chunks).toString("utf8"));
  assert.deepEqual(exported.extraJoints.extensionTail, {
    x: (1 - extraPoint.x) * 768,
    y: extraPoint.y * 768,
    z: extraPoint.z,
  });
  assert.deepEqual(errors, []);
  await page.close();
});

test("legacy single-axis rotation saves restore through the current browser UI", async () => {
  const { page, errors } = await newPage();
  const human = SPECIES.find((item) => item.id === "human");
  const saved = {
    speciesId: "human",
    presetId: human.presets[0].id,
    pose: human.presets[0].pose,
    rotation: 90,
    sizeId: "768",
    limits: true,
    mannequin: true,
    labels: true,
  };

  await page.goto(baseUrl);
  await page.evaluate((value) => {
    localStorage.setItem("pose-studio-v2", JSON.stringify(value));
  }, saved);
  await page.reload();

  assert.equal(await page.locator("#rotXSlider").inputValue(), "0");
  assert.equal(await page.locator("#rotYSlider").inputValue(), "0");
  assert.equal(await page.locator("#rotZSlider").inputValue(), "90");
  assert.equal(await page.locator("#rotZValue").innerText(), "90°");
  assert.deepEqual(errors, []);

  await page.locator("#rotZSlider").evaluate((slider) => {
    slider.value = "91";
    slider.dispatchEvent(new Event("input", { bubbles: true }));
  });
  const normalized = await page.evaluate(() => JSON.parse(localStorage.getItem("pose-studio-v2")));
  assert.equal(normalized.rotX, 0);
  assert.equal(normalized.rotY, 0);
  assert.equal(normalized.rotZ, 91);
  assert.equal(Object.hasOwn(normalized, "rotation"), false);
  assert.deepEqual(errors, []);
  await page.close();
});

test("selected species survives a browser reload", async () => {
  const { page, errors } = await newPage();
  await page.goto(baseUrl);
  const dragon = SPECIES.find((item) => item.id === "dragon");
  await page.locator("#speciesBtns button").filter({ hasText: dragon.label }).click();
  const selectedPresetLabel = await page.locator("#presetBtns button.active").innerText();
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("pose-studio-v2")));
  assert.equal(saved.speciesId, "dragon");
  assert.equal(saved.presetId, dragon.presets[0].id);
  await page.reload();
  assert.equal(await page.locator("#speciesBtns button.active").innerText(), dragon.label);
  assert.equal(await page.locator("#presetBtns button.active").innerText(), selectedPresetLabel);
  const restored = await page.evaluate(() => JSON.parse(localStorage.getItem("pose-studio-v2")));
  assert.equal(restored.speciesId, "dragon");
  assert.equal(restored.presetId, saved.presetId);
  assert.deepEqual(errors, []);
  await page.close();
});

test("malformed and non-object localStorage values do not break startup", async () => {
  for (const value of ["{", "null", "[]", "42", '"text"']) {
    const { page, errors } = await newPage();
    await page.addInitScript((saved) => localStorage.setItem("pose-studio-v2", saved), value);
    await page.goto(baseUrl);
    assert.ok(await page.locator("#canvas").evaluate((canvas) => canvas.width > 0));
    assert.deepEqual(errors, [], `startup errors for stored value ${value}`);
    await page.close();
  }
});

test("invalid saved pose keeps the initial species while restoring independent settings", async () => {
  const { page, errors } = await newPage();
  const saved = {
    speciesId: "dragon",
    presetId: "fly",
    pose: null,
    sizeId: "512x768",
    limits: false,
    mannequin: false,
    labels: true,
    rotX: 90,
    rotY: 45,
    rotZ: -30,
  };
  await page.addInitScript((value) => {
    localStorage.setItem("pose-studio-v2", JSON.stringify(value));
  }, saved);
  await page.goto(baseUrl);

  assert.equal(await page.locator("#speciesBtns button.active").innerText(), "Человек");
  assert.equal(await page.locator("#sizeSelect").inputValue(), "512x768");
  assert.equal(await page.locator("#chkLimits").isChecked(), false);
  assert.equal(await page.locator("#chkMannequin").isChecked(), false);
  assert.equal(await page.locator("#chkLabels").isChecked(), true);
  assert.equal(await page.locator("#rotXSlider").inputValue(), "0");
  assert.equal(await page.locator("#rotYSlider").inputValue(), "0");
  assert.equal(await page.locator("#rotZSlider").inputValue(), "0");
  assert.deepEqual(await page.evaluate(() => JSON.parse(localStorage.getItem("pose-studio-v2"))), saved);
  assert.deepEqual(errors, []);
  await page.close();
});

test("failed localStorage writes show a persistent warning without blocking editing", async () => {
  const { page, errors } = await newPage();
  await page.addInitScript(() => {
    window.__poseStorageWriteAttempts = 0;
    const originalSetItem = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key === "pose-studio-v2") {
        window.__poseStorageWriteAttempts += 1;
        throw new Error("quota exceeded");
      }
      return originalSetItem.call(this, key, value);
    };
  });
  await page.goto(baseUrl);

  const speciesButtons = page.locator("#speciesBtns button");
  const firstSpeciesLabel = await speciesButtons.nth(1).innerText();
  const secondSpeciesLabel = await speciesButtons.nth(2).innerText();
  await speciesButtons.nth(1).click();
  assert.equal(await page.locator("#speciesBtns button.active").innerText(), firstSpeciesLabel);
  const warning = "не удалось сохранить изменения в браузере";
  await page.waitForFunction((message) => document.querySelector("#status")?.textContent.includes(message), warning);
  assert.match(await page.locator("#status").textContent(), /Экспортируй позу в JSON/);
  assert.equal(await page.evaluate(() => window.__poseStorageWriteAttempts), 1);

  await speciesButtons.nth(2).click();
  assert.equal(await page.locator("#speciesBtns button.active").innerText(), secondSpeciesLabel);
  assert.match(await page.locator("#status").textContent(), /не удалось сохранить изменения в браузере/i);
  assert.match(await page.locator("#status").textContent(), /Экспортируй позу в JSON/);
  assert.equal(await page.evaluate(() => window.__poseStorageWriteAttempts), 2);
  assert.deepEqual(errors, []);
  await page.close();
});

test("unavailable localStorage does not prevent the editor from starting", async () => {
  const { page, errors } = await newPage();
  await page.addInitScript(() => {
    Storage.prototype.getItem = () => { throw new Error("storage disabled"); };
    Storage.prototype.setItem = () => { throw new Error("storage disabled"); };
  });
  await page.goto(baseUrl);
  await page.locator("#presetBtns button").first().click();
  assert.ok(await page.locator("#canvas").evaluate((canvas) => canvas.width > 0));
  assert.deepEqual(errors, []);
  await page.close();
});

test("rotation survives reload and JSON export contains current pose metadata", async () => {
  const { page, errors } = await newPage();
  await page.goto(baseUrl);
  await page.locator("#rotZSlider").evaluate((el) => {
    el.value = "37";
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await page.reload();
  assert.equal(await page.locator("#rotZSlider").inputValue(), "37");

  const downloadPromise = page.waitForEvent("download");
  await page.locator("#btnJson").click();
  const download = await downloadPromise;
  assert.match(download.suggestedFilename(), /human_pose\.json$/);
  const stream = await download.createReadStream();
  const chunks = [];
  for await (const chunk of stream) chunks.push(chunk);
  const data = JSON.parse(Buffer.concat(chunks).toString("utf8"));
  assert.equal(data.species, "human");
  assert.equal(data.width, 768);
  assert.ok(Array.isArray(data.joints));
  assert.deepEqual(errors, []);
  await page.close();
});


test("focus loss ends pointer dragging and prevents further pose mutations", async () => {
  const { page, errors } = await newPage();
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(baseUrl);
  const human = SPECIES.find((item) => item.id === "human");
  const root = human.presets[0].pose.pelvis;
  const point = await page.locator("#canvas").evaluate((canvas, joint) => {
    const rect = canvas.getBoundingClientRect();
    const width = Number.parseFloat(canvas.style.width);
    const height = Number.parseFloat(canvas.style.height);
    return { x: rect.left + joint.x * width, y: rect.top + joint.y * height };
  }, root);
  await page.mouse.move(point.x, point.y);
  await page.mouse.down();
  await page.mouse.move(point.x + 24, point.y + 16);
  const movedPose = await page.evaluate(() => JSON.parse(localStorage.getItem("pose-studio-v2")).pose);
  assert.notDeepEqual(movedPose.pelvis, root, "drag should update the root joint");

  await page.evaluate(() => window.dispatchEvent(new Event("blur")));
  const poseAfterBlur = await page.evaluate(() => JSON.parse(localStorage.getItem("pose-studio-v2")).pose);
  await page.mouse.move(point.x + 52, point.y + 38);
  const poseAfterFurtherMove = await page.evaluate(() => JSON.parse(localStorage.getItem("pose-studio-v2")).pose);
  assert.deepEqual(poseAfterFurtherMove, poseAfterBlur, "movement after blur must not keep dragging");
  await page.mouse.up();
  assert.deepEqual(errors, []);
  await page.close();
});


test("switching species cancels an active drag and restores the new species preset", async () => {
  const { page, errors } = await newPage();
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(baseUrl);
  const human = SPECIES.find((item) => item.id === "human");
  const dragon = SPECIES.find((item) => item.id === "dragon");
  const root = human.presets[0].pose.pelvis;
  const point = await page.locator("#canvas").evaluate((canvas, joint) => {
    const rect = canvas.getBoundingClientRect();
    const width = Number.parseFloat(canvas.style.width);
    const height = Number.parseFloat(canvas.style.height);
    return { x: rect.left + joint.x * width, y: rect.top + joint.y * height };
  }, root);

  await page.mouse.move(point.x, point.y);
  await page.mouse.down();
  await page.mouse.move(point.x + 18, point.y + 12);
  await page.locator("#speciesBtns button").filter({ hasText: dragon.label }).evaluate((button) => button.click());

  const afterSwitch = await page.evaluate(() => JSON.parse(localStorage.getItem("pose-studio-v2")));
  assert.equal(afterSwitch.speciesId, "dragon");
  assert.equal(afterSwitch.presetId, dragon.presets[0].id);
  assert.deepEqual(afterSwitch.pose, dragon.presets[0].pose);

  await page.mouse.move(point.x + 48, point.y + 36);
  const afterFurtherMove = await page.evaluate(() => JSON.parse(localStorage.getItem("pose-studio-v2")));
  assert.deepEqual(afterFurtherMove.pose, afterSwitch.pose, "old pointer drag must not mutate the new species");
  await page.mouse.up();
  assert.deepEqual(errors, []);
  await page.close();
});

test("pointer cancellation ends dragging and preserves the last committed pose", async () => {
  const { page, errors } = await newPage();
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(baseUrl);
  const root = SPECIES.find((item) => item.id === "human").presets[0].pose.pelvis;
  const point = await page.locator("#canvas").evaluate((canvas, joint) => {
    const rect = canvas.getBoundingClientRect();
    const width = Number.parseFloat(canvas.style.width);
    const height = Number.parseFloat(canvas.style.height);
    return { x: rect.left + joint.x * width, y: rect.top + joint.y * height };
  }, root);

  await page.mouse.move(point.x, point.y);
  await page.mouse.down();
  await page.mouse.move(point.x + 20, point.y + 14);
  const movedPose = await page.evaluate(() => JSON.parse(localStorage.getItem("pose-studio-v2")).pose);
  assert.notDeepEqual(movedPose.pelvis, root);

  await page.locator("#canvas").dispatchEvent("pointercancel", { pointerId: 1, bubbles: true });
  const afterCancel = await page.evaluate(() => JSON.parse(localStorage.getItem("pose-studio-v2")).pose);
  await page.mouse.move(point.x + 54, point.y + 40);
  const afterFurtherMove = await page.evaluate(() => JSON.parse(localStorage.getItem("pose-studio-v2")).pose);
  assert.deepEqual(afterFurtherMove, afterCancel, "pointercancel must stop subsequent pose changes");
  await page.mouse.up();
  await page.locator("#btnUndo").click();
  const undone = await page.evaluate(() => JSON.parse(localStorage.getItem("pose-studio-v2")));
  assert.deepEqual(undone.pose, SPECIES.find((item) => item.id === "human").presets[0].pose,
    "pointercancel must commit the partial gesture as one undoable step");
  assert.deepEqual(errors, []);
  await page.close();
});


test("lost pointer capture ends dragging without further pose mutations", async () => {
  const { page, errors } = await newPage();
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(baseUrl);
  const root = SPECIES.find((item) => item.id === "human").presets[0].pose.pelvis;
  const point = await page.locator("#canvas").evaluate((canvas, joint) => {
    const rect = canvas.getBoundingClientRect();
    const width = Number.parseFloat(canvas.style.width);
    const height = Number.parseFloat(canvas.style.height);
    return { x: rect.left + joint.x * width, y: rect.top + joint.y * height };
  }, root);

  await page.mouse.move(point.x, point.y);
  await page.mouse.down();
  await page.mouse.move(point.x + 20, point.y + 14);
  const canvas = page.locator("#canvas");
  const hasCapture = await canvas.evaluate((element) => element.hasPointerCapture(1));
  assert.equal(hasCapture, true, "drag should own pointer capture");

  await canvas.evaluate((element) => {
    window.__lostPointerCaptureSeen = false;
    element.addEventListener("lostpointercapture", () => {
      window.__lostPointerCaptureSeen = true;
    }, { once: true });
    element.releasePointerCapture(1);
  });

  // Releasing capture queues the lostpointercapture event; a subsequent
  // pointer event lets the browser process the pending capture change.
  await page.mouse.move(point.x + 54, point.y + 40);
  await page.waitForFunction(() => window.__lostPointerCaptureSeen === true, null, { timeout: 5000 });
  const afterRelease = await page.evaluate(() => JSON.parse(localStorage.getItem("pose-studio-v2")).pose);
  await page.mouse.move(point.x + 80, point.y + 60);
  const afterFurtherMove = await page.evaluate(() => JSON.parse(localStorage.getItem("pose-studio-v2")).pose);
  assert.deepEqual(afterFurtherMove, afterRelease, "lostpointercapture must stop subsequent pose changes");
  await page.mouse.up();
  assert.deepEqual(errors, []);
  await page.close();
});

test("PNG export produces a valid PNG download", async () => {
  const { page, errors } = await newPage();
  await page.goto(baseUrl);
  const downloadPromise = page.waitForEvent("download");
  await page.locator("#btnSkeleton").click();
  const download = await downloadPromise;
  assert.match(download.suggestedFilename(), /human_sticks_768x768\.png$/);
  const stream = await download.createReadStream();
  const chunks = [];
  for await (const chunk of stream) chunks.push(chunk);
  const bytes = Buffer.concat(chunks);
  assert.deepEqual([...bytes.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10]);
  assert.deepEqual(errors, []);
  await page.close();
});


test("boundary-clipped non-root drag is rejected in the UI without changing the saved pose", async () => {
  const { page, errors } = await newPage();
  await page.setViewportSize({ width: 1280, height: 900 });
  const human = SPECIES.find((item) => item.id === "human");
  const pose = structuredClone(human.presets[0].pose);
  pose.rShoulder = { x: 0.4, y: 0.5, z: 0 };
  pose.rElbow = { x: 0.4, y: 0.7, z: 0 };
  pose.rWrist = { x: 0.95, y: 0.7, z: 0 };
  const saved = {
    speciesId: "human",
    presetId: human.presets[0].id,
    pose,
    sizeId: "768",
    limits: false,
    mannequin: true,
    bodySurfaceEnabled: false,
    labels: false,
    rotX: 0,
    rotY: 0,
    rotZ: 0,
  };

  await page.goto(baseUrl);
  await page.evaluate((value) => {
    localStorage.setItem("pose-studio-v2", JSON.stringify(value));
  }, saved);
  await page.reload();

  const before = await page.evaluate(() => JSON.parse(localStorage.getItem("pose-studio-v2")));
  const slider = page.locator("#rotXSlider");
  await slider.evaluate((el) => {
    el.value = "20";
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await page.locator("#btnUndo").click();
  assert.deepEqual(
    await page.evaluate(() => JSON.parse(localStorage.getItem("pose-studio-v2"))),
    before,
    "the setup edit must be undone before the rejected gesture",
  );
  assert.equal(await page.locator("#btnRedo").isEnabled(), true,
    "a redo branch must exist before the rejected gesture");

  async function exportPoseJson() {
    const downloadPromise = page.waitForEvent("download");
    await page.locator("#btnJson").click();
    const download = await downloadPromise;
    const stream = await download.createReadStream();
    const chunks = [];
    for await (const chunk of stream) chunks.push(chunk);
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  }

  const exportBefore = await exportPoseJson();
  const canvas = page.locator("#canvas");
  const dimensions = await canvas.evaluate((el) => ({
    width: Number.parseFloat(el.style.width),
    height: Number.parseFloat(el.style.height),
  }));
  const projected = projectJoint(
    pose.rElbow, dimensions.width, dimensions.height,
  );
  assert.equal(
    nearest("human", pose, projected.x, projected.y,
      dimensions.width, dimensions.height),
    "rElbow",
  );

  const rect = await canvas.boundingBox();
  const targetAngle = 30 * Math.PI / 180;
  const targetX = (pose.rShoulder.x + 0.2 * Math.cos(targetAngle)) * dimensions.width;
  const targetY = (pose.rShoulder.y + 0.2 * Math.sin(targetAngle)) * dimensions.height;
  await page.mouse.move(rect.x + projected.x, rect.y + projected.y);
  await page.mouse.down();
  await page.mouse.move(rect.x + targetX, rect.y + targetY);
  await page.mouse.up();

  const after = await page.evaluate(() => JSON.parse(localStorage.getItem("pose-studio-v2")));
  assert.deepEqual(after, before,
    "a boundary-rejected drag must not persist a clipped or shortened pose");
  assert.deepEqual(await exportPoseJson(), exportBefore,
    "a boundary-rejected drag must not change JSON export");
  assert.equal(await page.locator("#btnRedo").isEnabled(), true,
    "a rejected gesture must preserve the existing redo branch");
  await page.locator("#btnRedo").click();
  const redone = await page.evaluate(() => JSON.parse(localStorage.getItem("pose-studio-v2")));
  assert.equal(redone.rotX, 20,
    "the preserved redo action must remain executable after the rejected gesture");
  assert.equal(await slider.inputValue(), "20");
  assert.deepEqual(errors, []);
  await page.close();
});

test("rejected drag after a 3D rotation does not commit the rotation or alter storage", async () => {
  const { page, errors } = await newPage();
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(baseUrl);
  const human = SPECIES.find((item) => item.id === "human");
  await page.locator("#rotXSlider").evaluate((el) => {
    el.value = "-90";
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });

  const rotated = rotatePose3D(human.presets[0].pose, -90, 0, 0);
  const canvas = page.locator("#canvas");
  const dimensions = await canvas.evaluate((el) => ({
    width: Number.parseFloat(el.style.width),
    height: Number.parseFloat(el.style.height),
  }));
  const projected = projectJoint(rotated.head, dimensions.width, dimensions.height);
  assert.equal(nearest("human", rotated, projected.x, projected.y, dimensions.width, dimensions.height), "head");

  const rect = await canvas.boundingBox();
  const before = await page.evaluate(() => JSON.parse(localStorage.getItem("pose-studio-v2")));
  await page.mouse.move(rect.x + projected.x, rect.y + projected.y);
  await page.mouse.down();
  await page.mouse.move(rect.x + projected.x + 24, rect.y + projected.y + 18);
  await page.mouse.up();

  const after = await page.evaluate(() => JSON.parse(localStorage.getItem("pose-studio-v2")));
  assert.deepEqual(after, before, "a rejected first move must not persist the rotated pose");
  assert.equal(await page.locator("#rotXSlider").inputValue(), "-90");
  assert.match(await page.locator("#status").textContent(), /Сегмент нельзя переместить/);
  assert.deepEqual(errors, []);
  await page.close();
});

test("successful drag after a 3D rotation commits rotation and movement together", async () => {
  const { page, errors } = await newPage();
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(baseUrl);
  const human = SPECIES.find((item) => item.id === "human");
  await page.locator("#rotXSlider").evaluate((el) => {
    el.value = "-90";
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });

  const rotated = rotatePose3D(human.presets[0].pose, -90, 0, 0);
  const canvas = page.locator("#canvas");
  const dimensions = await canvas.evaluate((el) => ({
    width: Number.parseFloat(el.style.width),
    height: Number.parseFloat(el.style.height),
  }));
  const projected = projectJoint(rotated.pelvis, dimensions.width, dimensions.height);
  assert.equal(nearest("human", rotated, projected.x, projected.y, dimensions.width, dimensions.height), "pelvis");

  const rect = await canvas.boundingBox();
  await page.mouse.move(rect.x + projected.x, rect.y + projected.y);
  await page.mouse.down();
  await page.mouse.move(rect.x + projected.x + 24, rect.y + projected.y + 16);
  await page.mouse.up();

  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("pose-studio-v2")));
  assert.equal(saved.rotX, 0, "rotation is committed only after a successful drag");
  assert.notDeepEqual(saved.pose.pelvis, human.presets[0].pose.pelvis);
  assert.equal(await page.locator("#rotXSlider").inputValue(), "0");
  assert.deepEqual(errors, []);
  await page.close();
});


test("browser drag after 3D rotation matches the adapter's transient-reference result", async () => {
  const { page, errors } = await newPage();
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(baseUrl);

  const human = SPECIES.find((item) => item.id === "human");
  const rotation = { x: -23, y: 0, z: 0 };
  await page.locator("#rotXSlider").evaluate((el, value) => {
    el.value = String(value);
    el.dispatchEvent(new Event("input", { bubbles: true }));
  }, rotation.x);

  const rotated = rotatePose3D(
    human.presets[0].pose, rotation.x, rotation.y, rotation.z,
  );
  const jointId = "rElbow";
  const canvas = page.locator("#canvas");
  const dimensions = await canvas.evaluate((el) => ({
    width: Number.parseFloat(el.style.width),
    height: Number.parseFloat(el.style.height),
  }));
  const projected = projectJoint(rotated[jointId], dimensions.width, dimensions.height);
  assert.equal(
    nearest("human", rotated, projected.x, projected.y, dimensions.width, dimensions.height),
    jointId,
  );

  const delta = { x: 12, y: -8 };
  const adapter = createLegacyAnatomyDragAdapter(human);
  const expected = adapter.drag(
    rotated,
    jointId,
    (projected.x + delta.x) / dimensions.width,
    (projected.y + delta.y) / dimensions.height,
    { referencePoseMap: rotated, enforceConstraints: true },
  );
  assert.equal(expected.status, "applied", JSON.stringify(expected.error));

  const rect = await canvas.boundingBox();
  await page.mouse.move(rect.x + projected.x, rect.y + projected.y);
  await page.mouse.down();
  await page.mouse.move(
    rect.x + projected.x + delta.x,
    rect.y + projected.y + delta.y,
  );
  await page.mouse.up();

  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("pose-studio-v2")));
  assert.equal(saved.rotX, 0, "successful drag commits the rotated pose");
  assert.equal(saved.rotY, 0);
  assert.equal(saved.rotZ, 0);
  for (const joint of human.joints) {
    assert.ok(
      Math.abs(saved.pose[joint.id].x - expected.pose[joint.id].x) < 1e-8,
      joint.id + " x must match the adapter result",
    );
    assert.ok(
      Math.abs(saved.pose[joint.id].y - expected.pose[joint.id].y) < 1e-8,
      joint.id + " y must match the adapter result",
    );
    assert.ok(
      Math.abs((saved.pose[joint.id].z ?? 0) - (expected.pose[joint.id].z ?? 0)) < 1e-8,
      joint.id + " z must match the adapter result",
    );
  }
  assert.deepEqual(errors, []);
  await page.close();
});

test("one completed drag is one undo and redo step", async () => {
  const { page, errors } = await newPage();
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(baseUrl);
  const human = SPECIES.find((item) => item.id === "human");
  const canvas = page.locator("#canvas");
  const dimensions = await canvas.evaluate((el) => ({
    width: Number.parseFloat(el.style.width),
    height: Number.parseFloat(el.style.height),
  }));
  const projected = projectJoint(human.presets[0].pose.pelvis, dimensions.width, dimensions.height);
  assert.equal(nearest("human", human.presets[0].pose, projected.x, projected.y, dimensions.width, dimensions.height), "pelvis");
  const rect = await canvas.boundingBox();

  await page.mouse.move(rect.x + projected.x, rect.y + projected.y);
  await page.mouse.down();
  await page.mouse.move(rect.x + projected.x + 24, rect.y + projected.y + 18);
  await page.mouse.up();
  const afterDrag = await page.evaluate(() => JSON.parse(localStorage.getItem("pose-studio-v2")));
  assert.notDeepEqual(afterDrag.pose, human.presets[0].pose);
  assert.equal(await page.locator("#btnUndo").isEnabled(), true);

  await page.locator("#btnUndo").click();
  const undone = await page.evaluate(() => JSON.parse(localStorage.getItem("pose-studio-v2")));
  assert.deepEqual(undone.pose, human.presets[0].pose);
  assert.equal(await page.locator("#btnUndo").isEnabled(), false);
  assert.equal(await page.locator("#btnRedo").isEnabled(), true);

  await page.locator("#btnRedo").click();
  const redone = await page.evaluate(() => JSON.parse(localStorage.getItem("pose-studio-v2")));
  assert.deepEqual(redone.pose, afterDrag.pose);
  assert.deepEqual(errors, []);
  await page.close();
});

test("a completed drag survives reload and JSON export preserves the saved geometry", async () => {
  const { page, errors } = await newPage();
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(baseUrl);

  const human = SPECIES.find((item) => item.id === "human");
  const canvas = page.locator("#canvas");
  const dimensions = await canvas.evaluate((el) => ({
    width: Number.parseFloat(el.style.width),
    height: Number.parseFloat(el.style.height),
  }));
  const jointId = "pelvis";
  const projected = projectJoint(
    human.presets[0].pose[jointId], dimensions.width, dimensions.height,
  );
  assert.equal(
    nearest("human", human.presets[0].pose, projected.x, projected.y,
      dimensions.width, dimensions.height),
    jointId,
  );

  const rect = await canvas.boundingBox();
  await page.mouse.move(rect.x + projected.x, rect.y + projected.y);
  await page.mouse.down();
  await page.mouse.move(rect.x + projected.x + 22, rect.y + projected.y - 16);
  await page.mouse.up();

  const savedBeforeReload = await page.evaluate(
    () => JSON.parse(localStorage.getItem("pose-studio-v2")),
  );
  assert.notDeepEqual(savedBeforeReload.pose, human.presets[0].pose);
  assert.equal(savedBeforeReload.rotX, 0);
  assert.equal(savedBeforeReload.rotY, 0);
  assert.equal(savedBeforeReload.rotZ, 0);

  await page.reload();
  const restored = await page.evaluate(
    () => JSON.parse(localStorage.getItem("pose-studio-v2")),
  );
  assert.deepEqual(restored.pose, savedBeforeReload.pose);
  assert.equal(await page.locator("#btnUndo").isEnabled(), false,
    "history is intentionally session-local");

  const downloadPromise = page.waitForEvent("download");
  await page.locator("#btnJson").click();
  const download = await downloadPromise;
  const stream = await download.createReadStream();
  const chunks = [];
  for await (const chunk of stream) chunks.push(chunk);
  const exported = JSON.parse(Buffer.concat(chunks).toString("utf8"));
  const exportedJoint = exported.joints.find((joint) => joint.id === jointId);
  assert.ok(exportedJoint);
  assert.ok(Math.abs(exportedJoint.x - restored.pose[jointId].x * exported.width) < 1e-8);
  assert.ok(Math.abs(exportedJoint.y - restored.pose[jointId].y * exported.height) < 1e-8);
  assert.equal(exportedJoint.z, restored.pose[jointId].z ?? 0);
  assert.deepEqual(errors, []);
  await page.close();
});

test("one rotation slider gesture creates one history entry", async () => {
  const { page, errors } = await newPage();
  await page.goto(baseUrl);
  const slider = page.locator("#rotXSlider");
  await slider.dispatchEvent("pointerdown", { pointerId: 1 });
  for (const value of ["10", "20", "30"]) {
    await slider.evaluate((el, next) => {
      el.value = next;
      el.dispatchEvent(new Event("input", { bubbles: true }));
    }, value);
  }
  await slider.dispatchEvent("pointerup", { pointerId: 1 });

  assert.equal(await page.locator("#btnUndo").textContent(), "↶ Отменить (1)");
  await page.locator("#btnUndo").click();
  assert.equal(await page.locator("#rotXSlider").inputValue(), "0");
  await page.locator("#btnRedo").click();
  assert.equal(await page.locator("#rotXSlider").inputValue(), "30");
  assert.deepEqual(errors, []);
  await page.close();
});

test("undo and redo restore pose and rotation as one editor snapshot", async () => {
  const { page, errors } = await newPage();
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(baseUrl);
  await page.locator("#rotXSlider").evaluate((el) => {
    el.value = "30";
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
  const human = SPECIES.find((item) => item.id === "human");
  const rotated = rotatePose3D(human.presets[0].pose, 30, 0, 0);
  const canvas = page.locator("#canvas");
  const dimensions = await canvas.evaluate((el) => ({
    width: Number.parseFloat(el.style.width),
    height: Number.parseFloat(el.style.height),
  }));
  const projected = projectJoint(rotated.pelvis, dimensions.width, dimensions.height);
  const rect = await canvas.boundingBox();
  await page.mouse.move(rect.x + projected.x, rect.y + projected.y);
  await page.mouse.down();
  await page.mouse.move(rect.x + projected.x + 20, rect.y + projected.y + 12);
  await page.mouse.up();

  const moved = await page.evaluate(() => JSON.parse(localStorage.getItem("pose-studio-v2")));
  assert.equal(moved.rotX, 0);
  await page.locator("#btnUndo").click();
  const undone = await page.evaluate(() => JSON.parse(localStorage.getItem("pose-studio-v2")));
  assert.equal(undone.rotX, 30);
  assert.deepEqual(undone.pose, human.presets[0].pose);

  await page.locator("#btnRedo").click();
  const redone = await page.evaluate(() => JSON.parse(localStorage.getItem("pose-studio-v2")));
  assert.equal(redone.rotX, 0);
  assert.deepEqual(redone.pose, moved.pose);
  assert.deepEqual(errors, []);
  await page.close();
});

test("switching species resets undo and redo history", async () => {
  const { page, errors } = await newPage();
  await page.goto(baseUrl);
  await page.locator("#rotZSlider").evaluate((el) => {
    el.value = "25";
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
  assert.equal(await page.locator("#btnUndo").isEnabled(), true);

  const dragon = SPECIES.find((item) => item.id === "dragon");
  await page.locator("#speciesBtns button").filter({ hasText: dragon.label }).click();
  assert.equal(await page.locator("#btnUndo").isEnabled(), false);
  assert.equal(await page.locator("#btnRedo").isEnabled(), false);
  assert.equal((await page.evaluate(() => JSON.parse(localStorage.getItem("pose-studio-v2")))).speciesId, "dragon");
  assert.deepEqual(errors, []);
  await page.close();
});

test("history is in-memory only and starts empty after reload", async () => {
  const { page, errors } = await newPage();
  await page.goto(baseUrl);
  await page.locator("#rotZSlider").evaluate((el) => {
    el.value = "37";
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
  const savedBeforeReload = await page.evaluate(() => JSON.parse(localStorage.getItem("pose-studio-v2")));
  assert.equal(savedBeforeReload.rotZ, 37);
  assert.equal(Object.hasOwn(savedBeforeReload, "history"), false);

  await page.reload();
  assert.equal(await page.locator("#rotZSlider").inputValue(), "37");
  assert.equal(await page.locator("#btnUndo").isEnabled(), false);
  assert.equal(await page.locator("#btnRedo").isEnabled(), false);
  assert.deepEqual(errors, []);
  await page.close();
});

test("applying a preset is one undoable operation", async () => {
  const { page, errors } = await newPage();
  await page.goto(baseUrl);
  const presets = page.locator("#presetBtns button");
  await presets.nth(1).click();
  const selected = await page.locator("#presetBtns button.active").innerText();
  assert.equal(await page.locator("#btnUndo").isEnabled(), true);

  await page.locator("#btnUndo").click();
  assert.match(await page.locator("#presetBtns button.active").innerText(), /Стоя/);
  await page.locator("#btnRedo").click();
  assert.equal(await page.locator("#presetBtns button.active").innerText(), selected);
  assert.deepEqual(errors, []);
  await page.close();
});


test("reselecting the active species does not clear the current history", async () => {
  const { page, errors } = await newPage();
  await page.goto(baseUrl);
  const human = SPECIES.find((item) => item.id === "human");
  await page.locator("#rotZSlider").evaluate((el) => {
    el.value = "25";
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
  assert.equal(await page.locator("#btnUndo").isEnabled(), true);

  await page.getByRole("button", { name: human.label, exact: true }).click();
  assert.equal(await page.locator("#btnUndo").isEnabled(), true);
  await page.locator("#btnUndo").click();
  assert.equal(await page.locator("#rotZSlider").inputValue(), "0");
  assert.deepEqual(errors, []);
  await page.close();
});


test("flip and rotation reset are separate undoable actions", async () => {
  const { page, errors } = await newPage();
  await page.goto(baseUrl);
  const human = SPECIES.find((item) => item.id === "human");
  const flipButton = page.locator("#presetBtns button").filter({ hasText: /^Отразить$/ });
  await flipButton.click();
  const flipped = await page.evaluate(() => JSON.parse(localStorage.getItem("pose-studio-v2")));
  assert.notDeepEqual(flipped.pose, human.presets[0].pose);

  await page.locator("#btnUndo").click();
  const unflipped = await page.evaluate(() => JSON.parse(localStorage.getItem("pose-studio-v2")));
  assert.deepEqual(unflipped.pose, human.presets[0].pose);
  await page.locator("#btnRedo").click();
  const redoneFlip = await page.evaluate(() => JSON.parse(localStorage.getItem("pose-studio-v2")));
  assert.deepEqual(redoneFlip.pose, flipped.pose);

  await page.locator("#rotZSlider").evaluate((el) => {
    el.value = "35";
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await page.locator("#presetBtns button").filter({ hasText: /^Сброс поворота$/ }).click();
  assert.equal(await page.locator("#rotZSlider").inputValue(), "0");
  await page.locator("#btnUndo").click();
  assert.equal(await page.locator("#rotZSlider").inputValue(), "35");
  await page.locator("#btnRedo").click();
  assert.equal(await page.locator("#rotZSlider").inputValue(), "0");
  assert.deepEqual(errors, []);
  await page.close();
});

test("a new edit after undo clears the redo branch in the UI", async () => {
  const { page, errors } = await newPage();
  await page.goto(baseUrl);
  const slider = page.locator("#rotZSlider");
  await slider.evaluate((el) => {
    el.value = "20";
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await page.locator("#btnUndo").click();
  assert.equal(await page.locator("#btnRedo").isEnabled(), true);

  await slider.evaluate((el) => {
    el.value = "-15";
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
  assert.equal(await page.locator("#btnRedo").isEnabled(), false);
  assert.equal(await slider.inputValue(), "-15");
  assert.deepEqual(errors, []);
  await page.close();
});


test("anatomy constructor edits a joint and keeps its own undo and redo history", async () => {
  const { page, errors } = await newPage();
  await page.goto(baseUrl);
  await page.locator("#anatomyEditor > summary").click();

  const joints = page.locator("#anatomyJointSelect");
  assert.ok(await joints.locator("option").count() > 10);
  await joints.selectOption("head");
  await page.locator("#anatomyJointLabel").fill("Test head label");
  await page.locator("#anatomyJointRole").fill("cranial");
  await page.locator("#anatomyJointSide").selectOption("center");
  await page.locator("#anatomySaveJoint").click();

  assert.equal(await joints.locator("option:checked").textContent().then((text) => text.includes("Test head label")), true);
  assert.equal(await page.locator("#anatomyUndo").isEnabled(), true);
  await page.locator("#anatomyUndo").click();
  assert.equal(await page.locator("#anatomyJointLabel").inputValue(), "Голова");
  assert.equal(await page.locator("#anatomyRedo").isEnabled(), true);
  await page.locator("#anatomyRedo").click();
  assert.equal(await page.locator("#anatomyJointLabel").inputValue(), "Test head label");
  assert.deepEqual(errors, []);
  await page.close();
});

test("anatomy constructor edits reference-pose coordinates with geometry preview and undo/redo", async () => {
  const { page, errors } = await newPage();
  await page.goto(baseUrl);
  await page.locator("#anatomyEditor > summary").click();
  await page.locator("#anatomyJointSelect").selectOption("head");
  const head = page.locator('#anatomyPreview [data-joint-id="head"]');
  const before = { cx: await head.getAttribute("cx"), cy: await head.getAttribute("cy") };
  assert.equal(await page.locator("#anatomyReferencePoseInfo").innerText().then((text) => text.includes("Опорная поза:")), true);
  const headSegment = await page.locator("#anatomySegmentSelect option").evaluateAll((options) =>
    options.find((option) => option.textContent.toLowerCase().includes("head") ||
      option.textContent.includes("Голова"))?.value
  );
  assert.ok(headSegment);
  await page.locator("#anatomySegmentSelect").selectOption(headSegment);
  const beforeLength = await page.locator("#anatomySegmentGeometryLength").innerText();
  assert.match(beforeLength, /3D.*\d/);
  await page.locator("#anatomyPoseX").fill("0.73");
  await page.locator("#anatomyPoseY").fill("0.17");
  await page.locator("#anatomyPoseZ").fill("0.2");
  await page.locator("#anatomySavePosePoint").click();
  assert.equal(await head.getAttribute("cx"), "0.73");
  assert.equal(await head.getAttribute("cy"), "0.17");
  assert.equal(await page.locator("#anatomyPoseZ").inputValue(), "0.2");
  const updatedLength = await page.locator("#anatomySegmentGeometryLength").innerText();
  assert.notEqual(updatedLength, beforeLength);
  assert.equal(await page.locator("#anatomyUndo").isEnabled(), true);
  await page.locator("#anatomyUndo").click();
  assert.deepEqual({ cx: await head.getAttribute("cx"), cy: await head.getAttribute("cy") }, before);
  assert.equal(await page.locator("#anatomySegmentGeometryLength").innerText(), beforeLength);
  await page.locator("#anatomyRedo").click();
  assert.equal(await head.getAttribute("cx"), "0.73");
  assert.equal(await head.getAttribute("cy"), "0.17");
  assert.equal(await page.locator("#anatomyPoseZ").inputValue(), "0.2");
  assert.equal(await page.locator("#anatomySegmentGeometryLength").innerText(), updatedLength);
  assert.deepEqual(errors, []);
  await page.close();
});

test("anatomy constructor adds an explicitly positioned joint to every preset and can undo deletion", async () => {
  const { page, errors } = await newPage();
  await page.goto(baseUrl);
  await page.locator("#anatomyEditor > summary").click();

  await page.locator("#anatomyAddId").fill("testAppendage");
  await page.locator("#anatomyAddLabel").fill("Test appendage");
  await page.locator("#anatomyAddParent").selectOption("head");
  await page.locator("#anatomyAddX").fill("0.61");
  await page.locator("#anatomyAddY").fill("0.22");
  await page.locator("#anatomyAddZ").fill("0.07");
  await page.locator("#anatomyAddX").fill("");
  await page.locator("#anatomyAddButton").click();
  assert.equal(await page.locator("#anatomyJointSelect option").filter({ hasText: "testAppendage" }).count(), 0);
  assert.match(await page.locator("#anatomyStatus").innerText(), /координаты/i);
  await page.locator("#anatomyAddX").fill("0.61");
  await page.locator("#anatomyAddButton").click();

  const option = page.locator("#anatomyJointSelect option").filter({ hasText: "testAppendage" });
  assert.equal(await option.count(), 1);
  assert.equal(await page.locator("#anatomyJointLabel").inputValue(), "Test appendage");
  assert.equal(await page.locator("#anatomyRemoveJoint").isEnabled(), true);

  await page.locator("#anatomyRemoveJoint").click();
  assert.equal(await page.locator("#anatomyRemoveJoint").innerText(), "Подтвердить удаление");
  await page.locator("#anatomyRemoveJoint").click();
  assert.equal(await page.locator("#anatomyJointSelect option").filter({ hasText: "testAppendage" }).count(), 0);

  await page.locator("#anatomyUndo").click();
  assert.equal(await page.locator("#anatomyJointSelect option").filter({ hasText: "testAppendage" }).count(), 1);
  assert.deepEqual(errors, []);
  await page.close();
});

test("anatomy constructor workspace resets when species changes", async () => {
  const { page, errors } = await newPage();
  await page.goto(baseUrl);
  await page.locator("#anatomyEditor > summary").click();
  await page.locator("#anatomyAddId").fill("humanOnlyExtra");
  await page.locator("#anatomyAddLabel").fill("Human only");
  await page.locator("#anatomyAddParent").selectOption("head");
  await page.locator("#anatomyAddX").fill("0.6");
  await page.locator("#anatomyAddY").fill("0.2");
  await page.locator("#anatomyAddZ").fill("0");
  await page.locator("#anatomyAddButton").click();
  assert.equal(await page.locator("#anatomyJointSelect option").filter({ hasText: "humanOnlyExtra" }).count(), 1);

  const dragon = SPECIES.find((item) => item.id === "dragon");
  await page.locator("#speciesBtns button").filter({ hasText: dragon.label }).click();
  assert.equal(await page.locator("#anatomyJointSelect option").filter({ hasText: "humanOnlyExtra" }).count(), 0);
  assert.ok(await page.locator("#anatomyJointSelect option").count() > 20);
  assert.deepEqual(errors, []);
  await page.close();
});


test("anatomy constructor exports a validated bundle including edits and all presets", async () => {
  const { page, errors } = await newPage();
  await page.goto(baseUrl);
  await page.locator("#anatomyEditor > summary").click();

  await page.locator("#anatomyAddId").fill("exportedAppendage");
  await page.locator("#anatomyAddLabel").fill("Exported appendage");
  await page.locator("#anatomyAddParent").selectOption("head");
  await page.locator("#anatomyAddX").fill("0.62");
  await page.locator("#anatomyAddY").fill("0.24");
  await page.locator("#anatomyAddZ").fill("0.08");
  await page.locator("#anatomyAddButton").click();

  const downloadPromise = page.waitForEvent("download");
  await page.locator("#anatomyExport").click();
  const download = await downloadPromise;
  assert.match(download.suggestedFilename(), /human_anatomy-bundle\.json$/);
  const stream = await download.createReadStream();
  const chunks = [];
  for await (const chunk of stream) chunks.push(chunk);
  const bundle = JSON.parse(Buffer.concat(chunks).toString("utf8"));

  assert.equal(bundle.format, "poses-gen.anatomy-document");
  assert.equal(bundle.formatVersion, 1);
  assert.equal(bundle.bundle.anatomy.id, "human");
  assert.equal(bundle.bundle.poses.length, SPECIES.find((item) => item.id === "human").presets.length);
  assert.ok(bundle.bundle.anatomy.joints.some((joint) => joint.id === "exportedAppendage"));
  assert.deepEqual(bundle.bundle.poses.map((pose) => pose.jointPositions.exportedAppendage), [
    { x: 0.62, y: 0.24, z: 0.08 },
    { x: 0.62, y: 0.24, z: 0.08 },
  ]);
  assert.equal(validateAnatomyBundle(bundle.bundle).valid, true);
  assert.deepEqual(errors, []);
  await page.close();
});


test("anatomy constructor imports a validated bundle and replaces only its own workspace", async () => {
  const { page, errors } = await newPage();
  const dragon = SPECIES.find((item) => item.id === "dragon");
  const converted = convertLegacySpecies(dragon);
  assert.equal(converted.valid, true);
  const importedBundle = {
    anatomy: {
      ...converted.anatomy,
      futureAnatomyData: { vendor: "example", revision: 3 },
      joints: converted.anatomy.joints.map((joint) => joint.id === "head"
        ? { ...joint, futureJointData: { source: "external-rig", flags: ["preserve"] } }
        : joint),
    },
    poses: converted.poses.map((pose, index) => ({
      ...pose,
      futurePoseData: { source: "pose-library", index },
      jointPositions: {
        ...pose.jointPositions,
        head: { ...pose.jointPositions.head, futurePointData: { confidence: 0.875 } },
      },
    })),
    visualProfiles: {
      ...converted.visualProfiles,
      futureVisualData: { palette: "custom" },
    },
    futureBundleData: { owner: "test-suite", opaque: [1, "two", true] },
  };
  const importedDocument = {
    format: "poses-gen.anatomy-document",
    formatVersion: 1,
    bundle: importedBundle,
  };

  await page.goto(baseUrl);
  await page.locator("#anatomyEditor > summary").click();

  await page.locator("#anatomyAddId").fill("temporaryHumanJoint");
  await page.locator("#anatomyAddLabel").fill("Temporary human joint");
  await page.locator("#anatomyAddParent").selectOption("head");
  await page.locator("#anatomyAddX").fill("0.6");
  await page.locator("#anatomyAddY").fill("0.2");
  await page.locator("#anatomyAddZ").fill("0");
  await page.locator("#anatomyAddButton").click();
  assert.equal(await page.locator("#anatomyUndo").isEnabled(), true);
  const storedBeforeImport = await page.evaluate(() => localStorage.getItem("pose-studio-v2"));

  await page.locator("#anatomyImportFile").setInputFiles({
    name: "dragon-document.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(importedDocument)),
  });
  await page.waitForFunction(() => document.querySelector("#anatomyStatus")?.textContent.includes("Загружена анатомия"));

  assert.equal(await page.locator("#anatomyJointSelect option").filter({ hasText: "temporaryHumanJoint" }).count(), 0);
  assert.ok(await page.locator("#anatomyJointSelect option").count() > 20);
  assert.equal(await page.locator("#anatomyUndo").isEnabled(), false);
  assert.equal(await page.locator("#anatomyRedo").isEnabled(), false);
  assert.equal(await page.locator("#speciesBtns button.active").innerText(), "Человек");
  assert.equal(await page.evaluate(() => localStorage.getItem("pose-studio-v2")), storedBeforeImport);

  await page.locator("#anatomyJointSelect").selectOption("head");
  await page.locator("#anatomyJointLabel").fill("Edited after document import");
  await page.locator("#anatomySaveJoint").click();

  const downloadPromise = page.waitForEvent("download");
  await page.locator("#anatomyExport").click();
  const download = await downloadPromise;
  assert.equal(download.suggestedFilename(), "dragon_anatomy-bundle.json");
  const stream = await download.createReadStream();
  const chunks = [];
  for await (const chunk of stream) chunks.push(chunk);
  const exported = JSON.parse(Buffer.concat(chunks).toString("utf8"));
  assert.equal(exported.format, "poses-gen.anatomy-document");
  assert.equal(exported.formatVersion, 1);
  assert.equal(exported.bundle.anatomy.id, "dragon");
  assert.equal(exported.bundle.anatomy.joints.find((joint) => joint.id === "head").label,
    "Edited after document import");
  assert.deepEqual(exported.bundle.futureBundleData, importedBundle.futureBundleData);
  assert.deepEqual(exported.bundle.anatomy.futureAnatomyData, importedBundle.anatomy.futureAnatomyData);
  assert.deepEqual(exported.bundle.anatomy.joints.find((joint) => joint.id === "head").futureJointData,
    importedBundle.anatomy.joints.find((joint) => joint.id === "head").futureJointData);
  assert.deepEqual(exported.bundle.poses[0].futurePoseData, importedBundle.poses[0].futurePoseData);
  assert.deepEqual(exported.bundle.poses[0].jointPositions.head.futurePointData,
    importedBundle.poses[0].jointPositions.head.futurePointData);
  assert.deepEqual(exported.bundle.visualProfiles.futureVisualData, importedBundle.visualProfiles.futureVisualData);
  assert.equal(validateAnatomyBundle(exported.bundle).valid, true);

  await page.locator("#anatomyImportFile").setInputFiles({
    name: "dragon-roundtrip.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(exported)),
  });
  await page.waitForFunction(() => Array.from(
    document.querySelector("#anatomyJointSelect")?.options ?? [],
  ).some((option) => option.textContent.includes("Edited after document import")));

  const roundtripDownloadPromise = page.waitForEvent("download");
  await page.locator("#anatomyExport").click();
  const roundtripDownload = await roundtripDownloadPromise;
  const roundtripStream = await roundtripDownload.createReadStream();
  const roundtripChunks = [];
  for await (const chunk of roundtripStream) roundtripChunks.push(chunk);
  const roundtrip = JSON.parse(Buffer.concat(roundtripChunks).toString("utf8"));
  assert.equal(roundtrip.format, "poses-gen.anatomy-document");
  assert.deepEqual(roundtrip.bundle.futureBundleData, importedBundle.futureBundleData);
  assert.deepEqual(roundtrip.bundle.anatomy.futureAnatomyData, importedBundle.anatomy.futureAnatomyData);
  assert.deepEqual(roundtrip.bundle.anatomy.joints.find((joint) => joint.id === "head").futureJointData,
    importedBundle.anatomy.joints.find((joint) => joint.id === "head").futureJointData);
  assert.deepEqual(roundtrip.bundle.poses[0].futurePoseData, importedBundle.poses[0].futurePoseData);
  assert.deepEqual(roundtrip.bundle.poses[0].jointPositions.head.futurePointData,
    importedBundle.poses[0].jointPositions.head.futurePointData);
  assert.deepEqual(roundtrip.bundle.visualProfiles.futureVisualData, importedBundle.visualProfiles.futureVisualData);
  assert.equal(validateAnatomyBundle(roundtrip.bundle).valid, true);
  assert.deepEqual(errors, []);
  await page.close();
});

test("invalid AnatomyBundle imports preserve the current workspace and its undo history", async () => {
  const { page, errors } = await newPage();
  await page.goto(baseUrl);
  await page.locator("#anatomyEditor > summary").click();

  await page.locator("#anatomyJointSelect").selectOption("head");
  await page.locator("#anatomyJointLabel").fill("Unsaved current edit");
  await page.locator("#anatomySaveJoint").click();
  assert.equal(await page.locator("#anatomyUndo").isEnabled(), true);

  const fileInput = page.locator("#anatomyImportFile");
  await fileInput.setInputFiles({
    name: "broken.json",
    mimeType: "application/json",
    buffer: Buffer.from("{ invalid json"),
  });
  await page.waitForFunction(() => document.querySelector("#anatomyStatus")?.textContent.includes("Не удалось импортировать"));
  assert.equal(await page.locator("#anatomyJointLabel").inputValue(), "Unsaved current edit");
  assert.equal(await page.locator("#anatomyUndo").isEnabled(), true);

  const human = SPECIES.find((item) => item.id === "human");
  const converted = convertLegacySpecies(human);
  const invalidBundle = {
    anatomy: { ...converted.anatomy, schemaVersion: 999 },
    poses: converted.poses,
    visualProfiles: converted.visualProfiles,
  };
  await fileInput.setInputFiles({
    name: "unsupported-schema.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(invalidBundle)),
  });
  await page.waitForFunction(() => document.querySelector("#anatomyStatus")?.textContent.includes("Импорт отклонён"));
  assert.equal(await page.locator("#anatomyJointLabel").inputValue(), "Unsaved current edit");
  assert.equal(await page.locator("#anatomyUndo").isEnabled(), true);

  await fileInput.setInputFiles({
    name: "future-document.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify({
      format: "poses-gen.anatomy-document",
      formatVersion: 2,
      bundle: {
        anatomy: converted.anatomy,
        poses: converted.poses,
        visualProfiles: converted.visualProfiles,
      },
    })),
  });
  await page.waitForFunction(() => document.querySelector("#anatomyStatus")?.textContent.includes("Unsupported AnatomyDocument version."));
  assert.equal(await page.locator("#anatomyJointLabel").inputValue(), "Unsaved current edit");
  assert.equal(await page.locator("#anatomyUndo").isEnabled(), true);

  await page.locator("#anatomyUndo").click();
  assert.equal(await page.locator("#anatomyJointLabel").inputValue(), "Голова");
  assert.deepEqual(errors, []);
  await page.close();
});


test("anatomy constructor edits segment metadata without changing endpoints and supports undo/redo", async () => {
  const { page, errors } = await newPage();
  await page.goto(baseUrl);
  await page.locator("#anatomyEditor > summary").click();
  await page.locator("#anatomySegmentSelect").selectOption("segment:head");
  await page.locator("#anatomySegmentRole").fill("cranial-link");
  await page.locator("#anatomySegmentLength").fill("0.123");
  await page.locator("#anatomySaveSegment").click();

  async function exportBundle() {
    const downloadPromise = page.waitForEvent("download");
    await page.locator("#anatomyExport").click();
    const download = await downloadPromise;
    const stream = await download.createReadStream();
    const chunks = [];
    for await (const chunk of stream) chunks.push(chunk);
    return JSON.parse(Buffer.concat(chunks).toString("utf8")).bundle;
  }

  const edited = await exportBundle();
  const segment = edited.anatomy.segments.find((item) => item.id === "segment:head");
  assert.equal(segment.fromJointId, "neck");
  assert.equal(segment.toJointId, "head");
  assert.equal(segment.role, "cranial-link");
  assert.equal(segment.length, 0.123);
  assert.equal(await page.locator("#anatomyUndo").isEnabled(), true);

  await page.locator("#anatomyUndo").click();
  const undone = await exportBundle();
  const restored = undone.anatomy.segments.find((item) => item.id === "segment:head");
  assert.equal(Object.hasOwn(restored, "role"), false);
  assert.equal(Object.hasOwn(restored, "length"), false);

  await page.locator("#anatomyRedo").click();
  const redone = await exportBundle();
  assert.equal(redone.anatomy.segments.find((item) => item.id === "segment:head").length, 0.123);
  assert.deepEqual(errors, []);
  await page.close();
});

test("anatomy constructor edits constraints per outgoing branch and preserves independent sibling limits", async () => {
  const { page, errors } = await newPage();
  await page.goto(baseUrl);
  await page.locator("#anatomyEditor > summary").click();

  async function exportBundle() {
    const downloadPromise = page.waitForEvent("download");
    await page.locator("#anatomyExport").click();
    const download = await downloadPromise;
    const stream = await download.createReadStream();
    const chunks = [];
    for await (const chunk of stream) chunks.push(chunk);
    return JSON.parse(Buffer.concat(chunks).toString("utf8")).bundle;
  }

  await page.locator("#anatomySegmentSelect").selectOption("segment:head");
  assert.match(await page.locator("#anatomyConstraintContext").innerText(), /segment:neck/);
  await page.locator("#anatomyConstraintType").selectOption("free");
  assert.equal(await page.locator("#anatomyConstraintMin").isDisabled(), true);
  await page.locator("#anatomySaveConstraint").click();

  let bundle = await exportBundle();
  const headConstraint = bundle.anatomy.constraints.find((item) => item.outgoingSegmentId === "segment:head");
  const shoulderConstraint = bundle.anatomy.constraints.find((item) => item.outgoingSegmentId === "segment:rShoulder");
  assert.equal(headConstraint.type, "free");
  assert.equal(Object.hasOwn(headConstraint, "minAngle"), false);
  assert.equal(Object.hasOwn(headConstraint, "maxAngle"), false);
  assert.equal(shoulderConstraint.type, "hinge");
  assert.equal(shoulderConstraint.minAngle, -15);
  assert.equal(shoulderConstraint.maxAngle, 150);

  await page.locator("#anatomyUndo").click();
  bundle = await exportBundle();
  assert.equal(bundle.anatomy.constraints.find((item) => item.outgoingSegmentId === "segment:head").type, "hinge");

  await page.locator("#anatomyRedo").click();
  bundle = await exportBundle();
  assert.equal(bundle.anatomy.constraints.find((item) => item.outgoingSegmentId === "segment:head").type, "free");

  await page.locator("#anatomySegmentSelect").selectOption("segment:rShoulder");
  await page.locator("#anatomyConstraintType").selectOption("fixed");
  assert.equal(await page.locator("#anatomyConstraintMin").inputValue(), "0");
  assert.equal(await page.locator("#anatomyConstraintMax").inputValue(), "0");
  await page.locator("#anatomySaveConstraint").click();
  bundle = await exportBundle();
  const fixed = bundle.anatomy.constraints.find((item) => item.outgoingSegmentId === "segment:rShoulder");
  assert.equal(fixed.type, "fixed");
  assert.equal(fixed.minAngle, 0);
  assert.equal(fixed.maxAngle, 0);
  assert.deepEqual(errors, []);
  await page.close();
});


test("anatomy constructor can add a hinge constraint to a newly added branch", async () => {
  const { page, errors } = await newPage();
  await page.goto(baseUrl);
  await page.locator("#anatomyEditor > summary").click();

  await page.locator("#anatomyAddId").fill("extraDigit");
  await page.locator("#anatomyAddLabel").fill("Extra digit");
  await page.locator("#anatomyAddParent").selectOption("head");
  await page.locator("#anatomyAddX").fill("0.62");
  await page.locator("#anatomyAddY").fill("0.12");
  await page.locator("#anatomyAddZ").fill("0");
  await page.locator("#anatomyAddButton").click();

  await page.locator("#anatomySegmentSelect").selectOption("segment:extraDigit");
  assert.equal(await page.locator("#anatomySaveConstraint").innerText(), "Добавить ограничение");
  assert.equal(await page.locator("#anatomySaveConstraint").isEnabled(), true);
  await page.locator("#anatomyConstraintMin").fill("-20");
  await page.locator("#anatomyConstraintMax").fill("50");
  await page.locator("#anatomySaveConstraint").click();

  const downloadPromise = page.waitForEvent("download");
  await page.locator("#anatomyExport").click();
  const download = await downloadPromise;
  const stream = await download.createReadStream();
  const chunks = [];
  for await (const chunk of stream) chunks.push(chunk);
  const bundle = JSON.parse(Buffer.concat(chunks).toString("utf8")).bundle;
  const added = bundle.anatomy.constraints.find((item) => item.outgoingSegmentId === "segment:extraDigit");
  assert.deepEqual(added, {
    id: "constraint:segment:extraDigit",
    pivotJointId: "head",
    incomingSegmentId: "segment:head",
    outgoingSegmentId: "segment:extraDigit",
    type: "hinge",
    minAngle: -20,
    maxAngle: 50,
  });
  assert.equal(validateAnatomyBundle(bundle).valid, true);
  assert.deepEqual(errors, []);
  await page.close();
});


test("anatomy constructor reparents a complete subtree, preserves every pose and retargets descendant constraints", async () => {
  const { page, errors } = await newPage();
  await page.goto(baseUrl);
  await page.locator("#anatomyEditor > summary").click();

  async function exportBundle() {
    const downloadPromise = page.waitForEvent("download");
    await page.locator("#anatomyExport").click();
    const download = await downloadPromise;
    const stream = await download.createReadStream();
    const chunks = [];
    for await (const chunk of stream) chunks.push(chunk);
    return JSON.parse(Buffer.concat(chunks).toString("utf8")).bundle;
  }

  const before = await exportBundle();
  await page.locator("#anatomyJointSelect").selectOption("rShoulder");
  assert.equal(await page.locator("#anatomyReparentButton").isEnabled(), true);
  await page.locator("#anatomyReparentParent").selectOption("lHip");
  assert.equal(await page.locator("#anatomyReparentParent").inputValue(), "lHip");
  await page.locator("#anatomyReparentSegmentId").fill("segment:shoulder-under-hip");
  await page.locator("#anatomyReparentSegmentRole").fill("relocated-shoulder-link");
  await page.locator("#anatomyReparentAddConstraint").check();
  assert.equal(await page.locator("#anatomyReparentParent").inputValue(), "lHip");
  await page.locator("#anatomyReparentMin").fill("-25");
  await page.locator("#anatomyReparentMax").fill("65");
  await page.locator("#anatomyReparentButton").click();
  assert.match(await page.locator("#anatomyStatus").innerText(), /Поддерево перенесено/);

  const moved = await exportBundle();
  const movedEdge = moved.anatomy.segments.find((item) => item.id === "segment:shoulder-under-hip");
  assert.deepEqual(
    { from: movedEdge.fromJointId, to: movedEdge.toJointId, role: movedEdge.role },
    { from: "lHip", to: "rShoulder", role: "relocated-shoulder-link" },
  );
  assert.equal(moved.anatomy.segments.some((item) => item.id === "segment:rShoulder"), false);
  assert.deepEqual(moved.poses.map((pose) => pose.jointPositions), before.poses.map((pose) => pose.jointPositions));

  const elbowConstraint = moved.anatomy.constraints.find((item) => item.outgoingSegmentId === "segment:rElbow");
  assert.equal(elbowConstraint.incomingSegmentId, "segment:shoulder-under-hip");
  assert.equal(moved.anatomy.constraints.some((item) => item.outgoingSegmentId === "segment:rShoulder"), false);
  const addedConstraint = moved.anatomy.constraints.find((item) => item.outgoingSegmentId === "segment:shoulder-under-hip");
  assert.deepEqual(
    { pivot: addedConstraint.pivotJointId, incoming: addedConstraint.incomingSegmentId, min: addedConstraint.minAngle, max: addedConstraint.maxAngle },
    { pivot: "lHip", incoming: "segment:lHip", min: -25, max: 65 },
  );
  assert.equal(validateAnatomyBundle(moved).valid, true);

  await page.locator("#anatomyUndo").click();
  const undone = await exportBundle();
  assert.ok(undone.anatomy.segments.some((item) => item.id === "segment:rShoulder" && item.fromJointId === "neck"));
  assert.equal(undone.anatomy.constraints.some((item) => item.outgoingSegmentId === "segment:shoulder-under-hip"), false);
  assert.deepEqual(undone.poses.map((pose) => pose.jointPositions), before.poses.map((pose) => pose.jointPositions));

  await page.locator("#anatomyRedo").click();
  const redone = await exportBundle();
  assert.ok(redone.anatomy.segments.some((item) => item.id === "segment:shoulder-under-hip"));
  assert.equal(validateAnatomyBundle(redone).valid, true);
  assert.deepEqual(errors, []);
  await page.close();
});

test("anatomy constructor prevents reparenting the root and excludes descendants as new parents", async () => {
  const { page, errors } = await newPage();
  await page.goto(baseUrl);
  await page.locator("#anatomyEditor > summary").click();

  await page.locator("#anatomyJointSelect").selectOption("pelvis");
  assert.equal(await page.locator("#anatomyReparentButton").isDisabled(), true);

  await page.locator("#anatomyJointSelect").selectOption("rShoulder");
  const parentOptions = page.locator("#anatomyReparentParent option");
  assert.equal(await page.locator("#anatomyReparentParent option[value='rShoulder']").isDisabled(), true);
  assert.equal(await page.locator("#anatomyReparentParent option[value='rElbow']").isDisabled(), true);
  assert.equal(await page.locator("#anatomyReparentParent option[value='rWrist']").isDisabled(), true);
  assert.deepEqual(errors, []);
  await page.close();
});


test("anatomy constructor manages ordered polygon surfaces with validation and undo/redo", async () => {
  const { page, errors } = await newPage();
  await page.goto(baseUrl);
  await page.locator("#anatomyEditor > summary").click();

  async function exportBundle() {
    const downloadPromise = page.waitForEvent("download");
    await page.locator("#anatomyExport").click();
    const download = await downloadPromise;
    const stream = await download.createReadStream();
    const chunks = [];
    for await (const chunk of stream) chunks.push(chunk);
    return JSON.parse(Buffer.concat(chunks).toString("utf8")).bundle;
  }

  await page.locator("#anatomySurfaceSelect").selectOption("");
  await page.locator("#anatomySurfaceId").fill("test-membrane");
  await page.locator("#anatomySurfaceAnchors").fill("pelvis\nneck\nhead");
  await page.locator("#anatomySurfaceClosed").check();
  await page.locator("#anatomySurfaceAdd").click();
  let bundle = await exportBundle();
  let surface = bundle.anatomy.surfaces.find((item) => item.id === "test-membrane");
  assert.deepEqual(surface.anchorJointIds, ["pelvis", "neck", "head"]);
  assert.equal(await page.locator("#anatomyPreview [data-surface-id=\"test-membrane\"]").getAttribute("data-anchor-order"), "pelvis|neck|head");
  assert.equal(surface.closed, true);
  assert.equal(validateAnatomyBundle(bundle).valid, true);

  await page.locator("#anatomySurfaceAnchors").fill("head\nneck\npelvis");
  await page.locator("#anatomySurfaceClosed").uncheck();
  await page.locator("#anatomySurfaceSave").click();
  bundle = await exportBundle();
  surface = bundle.anatomy.surfaces.find((item) => item.id === "test-membrane");
  assert.deepEqual(surface.anchorJointIds, ["head", "neck", "pelvis"]);
  assert.equal(await page.locator("#anatomyPreview [data-surface-id=\"test-membrane\"]").getAttribute("data-anchor-order"), "head|neck|pelvis");
  assert.equal(surface.closed, false);

  await page.locator("#anatomyUndo").click();
  bundle = await exportBundle();
  surface = bundle.anatomy.surfaces.find((item) => item.id === "test-membrane");
  assert.deepEqual(surface.anchorJointIds, ["pelvis", "neck", "head"]);
  assert.equal(await page.locator("#anatomyPreview [data-surface-id=\"test-membrane\"]").getAttribute("data-anchor-order"), "pelvis|neck|head");
  assert.equal(surface.closed, true);

  await page.locator("#anatomyRedo").click();
  bundle = await exportBundle();
  surface = bundle.anatomy.surfaces.find((item) => item.id === "test-membrane");
  assert.deepEqual(surface.anchorJointIds, ["head", "neck", "pelvis"]);

  const undoCountBeforeInvalid = await page.locator("#anatomyUndo").innerText();
  await page.locator("#anatomySurfaceAnchors").fill("head\nmissing-joint\npelvis");
  await page.locator("#anatomySurfaceSave").click();
  assert.match(await page.locator("#anatomyStatus").innerText(), /anchor|существующ/i);
  assert.equal(await page.locator("#anatomyUndo").innerText(), undoCountBeforeInvalid);
  bundle = await exportBundle();
  surface = bundle.anatomy.surfaces.find((item) => item.id === "test-membrane");
  assert.deepEqual(surface.anchorJointIds, ["head", "neck", "pelvis"]);

  await page.locator("#anatomySurfaceRemove").click();
  bundle = await exportBundle();
  assert.equal(bundle.anatomy.surfaces.some((item) => item.id === "test-membrane"), false);
  await page.locator("#anatomyUndo").click();
  bundle = await exportBundle();
  assert.equal(bundle.anatomy.surfaces.some((item) => item.id === "test-membrane"), true);
  assert.equal(validateAnatomyBundle(bundle).valid, true);
  assert.deepEqual(errors, []);
  await page.close();
});

test("anatomy constructor manages only explicit symmetry pairs and rejects overlaps", async () => {
  const { page, errors } = await newPage();
  await page.goto(baseUrl);
  await page.locator("#anatomyEditor > summary").click();

  const human = SPECIES.find((item) => item.id === "human");
  const converted = convertLegacySpecies(human);
  const emptyPairsBundle = {
    anatomy: { ...converted.anatomy, symmetryPairs: [] },
    poses: converted.poses,
    visualProfiles: converted.visualProfiles,
  };
  await page.locator("#anatomyImportFile").setInputFiles({
    name: "no-symmetry.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(emptyPairsBundle)),
  });
  await page.waitForFunction(() => document.querySelector("#anatomyStatus")?.textContent.includes("Загружена анатомия"));

  async function exportBundle() {
    const downloadPromise = page.waitForEvent("download");
    await page.locator("#anatomyExport").click();
    const download = await downloadPromise;
    const stream = await download.createReadStream();
    const chunks = [];
    for await (const chunk of stream) chunks.push(chunk);
    return JSON.parse(Buffer.concat(chunks).toString("utf8")).bundle;
  }

  let bundle = await exportBundle();
  assert.deepEqual(bundle.anatomy.symmetryPairs, []);
  await page.locator("#anatomySymmetryA").selectOption("lHip");
  await page.locator("#anatomySymmetryB").selectOption("rHip");
  await page.locator("#anatomySymmetryAdd").click();
  bundle = await exportBundle();
  assert.deepEqual(bundle.anatomy.symmetryPairs, [{ aJointId: "lHip", bJointId: "rHip" }]);

  await page.locator("#anatomySymmetryA").selectOption("lShoulder");
  await page.locator("#anatomySymmetryB").selectOption("rShoulder");
  await page.locator("#anatomySymmetrySave").click();
  bundle = await exportBundle();
  assert.deepEqual(bundle.anatomy.symmetryPairs, [{ aJointId: "lShoulder", bJointId: "rShoulder" }]);

  await page.locator("#anatomySymmetryA").selectOption("lHip");
  await page.locator("#anatomySymmetryB").selectOption("rHip");
  await page.locator("#anatomySymmetryAdd").click();
  bundle = await exportBundle();
  assert.deepEqual(bundle.anatomy.symmetryPairs, [
    { aJointId: "lShoulder", bJointId: "rShoulder" },
    { aJointId: "lHip", bJointId: "rHip" },
  ]);

  await page.locator("#anatomySymmetrySelect").selectOption({ label: "lShoulder ↔ rShoulder" });
  await page.locator("#anatomySymmetryA").selectOption("lShoulder");
  await page.locator("#anatomySymmetryB").selectOption("lHip");
  await page.locator("#anatomySymmetrySave").click();
  assert.match(await page.locator("#anatomyStatus").innerText(), /overlapping|перекрыва|multiple|нескольк/i);
  bundle = await exportBundle();
  assert.deepEqual(bundle.anatomy.symmetryPairs, [
    { aJointId: "lShoulder", bJointId: "rShoulder" },
    { aJointId: "lHip", bJointId: "rHip" },
  ]);

  await page.locator("#anatomySymmetrySelect").selectOption({ label: "lShoulder ↔ rShoulder" });
  await page.locator("#anatomySymmetryRemove").click();
  bundle = await exportBundle();
  assert.deepEqual(bundle.anatomy.symmetryPairs, [{ aJointId: "lHip", bJointId: "rHip" }]);
  await page.locator("#anatomyUndo").click();
  bundle = await exportBundle();
  assert.deepEqual(bundle.anatomy.symmetryPairs, [
    { aJointId: "lShoulder", bJointId: "rShoulder" },
    { aJointId: "lHip", bJointId: "rHip" },
  ]);
  assert.equal(validateAnatomyBundle(bundle).valid, true);
  assert.deepEqual(errors, []);
  await page.close();
});


test("anatomy reference preview renders all joints, segments, and ordered dragon surfaces", async () => {
  const { page, errors } = await newPage();
  await page.goto(baseUrl);
  await page.locator("#anatomyEditor > summary").click();
  await page.locator("#anatomyPreview").evaluate((svg) => svg.closest("details").setAttribute("open", ""));
  assert.equal(await page.locator("#anatomyPreview [data-joint-id]").count(), 16);
  assert.equal(await page.locator("#anatomyPreview [data-segment-id]").count(), 15);
  assert.match(await page.locator("#anatomyPreviewInfo").innerText(), /XY-проекция/);

  const dragon = SPECIES.find((item) => item.id === "dragon");
  const converted = convertLegacySpecies(dragon);
  const dragonBundle = {
    anatomy: converted.anatomy,
    poses: converted.poses,
    visualProfiles: converted.visualProfiles,
  };
  await page.locator("#anatomyImportFile").setInputFiles({
    name: "dragon-anatomy.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(dragonBundle)),
  });
  await page.waitForFunction(() => document.querySelector("#anatomyStatus")?.textContent.includes("Загружена анатомия"));
  assert.equal(await page.locator("#anatomyPreview [data-joint-id]").count(), 30);
  assert.equal(await page.locator("#anatomyPreview [data-segment-id]").count(), 29);
  assert.equal(await page.locator("#anatomyPreview polygon[data-surface-id]").count(), 2);
  assert.equal(await page.locator("#anatomyPreview polygon[data-surface-id='surface:membrane:0']").getAttribute("data-anchor-order"), "chest|rWing|rWingMid|rWingTip");
  assert.equal(await page.locator("#anatomyPreview polygon[data-surface-id='surface:membrane:1']").getAttribute("data-anchor-order"), "chest|lWing|lWingMid|lWingTip");
  assert.deepEqual(errors, []);
  await page.close();
});


test("anatomy diagnostic preview covers geometry and profile references for all built-in species", async () => {
  const { page, errors } = await newPage();
  await page.goto(baseUrl);
  await page.locator("#anatomyEditor > summary").click();

  for (const item of SPECIES) {
    if (item.id !== "human") {
      await page.locator("#speciesBtns button").filter({ hasText: item.label }).click();
    }

    const converted = convertLegacySpecies(item);
    assert.equal(converted.valid, true, item.id + " should convert: " + JSON.stringify(converted.errors));
    const bundle = {
      anatomy: converted.anatomy,
      poses: converted.poses,
      visualProfiles: converted.visualProfiles,
    };
    assert.equal(validateAnatomyBundle(bundle).valid, true, item.id + " bundle should validate");
    const referencePose = bundle.poses.find((pose) => pose.id === bundle.anatomy.referencePoseId);
    assert.ok(referencePose, item.id + " should have a reference pose");

    const rendered = await page.locator("#anatomyPreview").evaluate((svg) => {
      const attrs = (node, names) => Object.fromEntries(names.map((name) => [name, node.getAttribute(name)]));
      return {
        joints: [...svg.querySelectorAll("[data-joint-id]")].map((node) =>
          attrs(node, ["data-joint-id", "cx", "cy", "r", "fill"])
        ),
        segments: [...svg.querySelectorAll("[data-segment-id]")].map((node) =>
          attrs(node, ["data-segment-id", "x1", "y1", "x2", "y2", "stroke", "stroke-width"])
        ),
        surfaces: [...svg.querySelectorAll("[data-surface-id]")].map((node) => ({
          ...attrs(node, ["data-surface-id", "data-anchor-order", "fill", "stroke", "stroke-width"]),
          tag: node.tagName.toLowerCase(),
          points: node.getAttribute("points"),
        })),
        gradients: [...svg.querySelectorAll("defs linearGradient")].map((node) => ({
          id: node.id,
          x1: node.getAttribute("x1"),
          y1: node.getAttribute("y1"),
          x2: node.getAttribute("x2"),
          y2: node.getAttribute("y2"),
          stops: [...node.querySelectorAll("stop")].map((stop) => stop.getAttribute("stop-color")),
        })),
        clientWidth: svg.clientWidth,
        viewport: (() => {
          const rect = svg.getBoundingClientRect();
          const left = rect.left + svg.clientLeft;
          const top = rect.top + svg.clientTop;
          return { left, top, right: left + svg.clientWidth, bottom: top + svg.clientHeight };
        })(),
        geometryBounds: [...svg.querySelectorAll("[data-joint-id], [data-segment-id], [data-surface-id]")].map((node) => {
          const rect = node.getBoundingClientRect();
          return {
            id: node.getAttribute("data-joint-id") || node.getAttribute("data-segment-id") || node.getAttribute("data-surface-id"),
            left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom,
          };
        }),
      };
    });

    assert.equal(rendered.joints.length, bundle.anatomy.joints.length, item.id + " joint count");
    assert.equal(rendered.segments.length, bundle.anatomy.segments.length, item.id + " segment count");
    assert.equal(rendered.surfaces.length, bundle.anatomy.surfaces.length, item.id + " surface count");
    assert.equal(new Set(rendered.joints.map((entry) => entry["data-joint-id"])).size, rendered.joints.length, item.id + " unique joint markers");
    assert.equal(new Set(rendered.segments.map((entry) => entry["data-segment-id"])).size, rendered.segments.length, item.id + " unique segment lines");
    assert.equal(new Set(rendered.surfaces.map((entry) => entry["data-surface-id"])).size, rendered.surfaces.length, item.id + " unique surfaces");
    for (const bounds of rendered.geometryBounds) {
      assert.ok(bounds.left >= rendered.viewport.left - 1, item.id + " geometry clipped at left edge: " + bounds.id);
      assert.ok(bounds.top >= rendered.viewport.top - 1, item.id + " geometry clipped at top edge: " + bounds.id);
      assert.ok(bounds.right <= rendered.viewport.right + 1, item.id + " geometry clipped at right edge: " + bounds.id);
      assert.ok(bounds.bottom <= rendered.viewport.bottom + 1, item.id + " geometry clipped at bottom edge: " + bounds.id);
    }

    const jointById = new Map(rendered.joints.map((entry) => [entry["data-joint-id"], entry]));
    for (const joint of bundle.anatomy.joints) {
      const marker = jointById.get(joint.id);
      const point = referencePose.jointPositions[joint.id];
      assert.ok(marker, item.id + " missing joint marker " + joint.id);
      assert.equal(Number(marker.cx), point.x, item.id + " joint X " + joint.id);
      assert.equal(Number(marker.cy), point.y, item.id + " joint Y " + joint.id);
      const profile = bundle.visualProfiles.joints.find((entry) => entry.id === joint.visualProfileId);
      assert.ok(profile, item.id + " missing joint profile " + joint.id);
      assert.equal(Number(marker.r), profile.radius * profile.radiusScale, item.id + " joint profile radius " + joint.id);
      assert.equal(marker.fill, profile.color, item.id + " joint profile color " + joint.id);
    }

    const segmentById = new Map(rendered.segments.map((entry) => [entry["data-segment-id"], entry]));
    const gradientById = new Map(rendered.gradients.map((entry) => [entry.id, entry]));
    for (const segment of bundle.anatomy.segments) {
      const line = segmentById.get(segment.id);
      const from = referencePose.jointPositions[segment.fromJointId];
      const to = referencePose.jointPositions[segment.toJointId];
      assert.ok(line, item.id + " missing segment line " + segment.id);
      assert.deepEqual(
        [Number(line.x1), Number(line.y1), Number(line.x2), Number(line.y2)],
        [from.x, from.y, to.x, to.y],
        item.id + " segment endpoints " + segment.id,
      );
      const profile = bundle.visualProfiles.segments.find((entry) => entry.id === segment.visualProfileId);
      assert.ok(profile, item.id + " missing segment profile " + segment.id);
      assert.equal(Number(line["stroke-width"]), profile.thickness * 2, item.id + " segment profile width " + segment.id);
      const gradientId = line.stroke.match(/^url\(#([^)]*)\)$/)?.[1];
      assert.ok(gradientId, item.id + " missing segment gradient reference " + segment.id);
      const gradient = gradientById.get(gradientId);
      assert.ok(gradient, item.id + " missing segment gradient definition " + segment.id);
      assert.deepEqual(
        [Number(gradient.x1), Number(gradient.y1), Number(gradient.x2), Number(gradient.y2)],
        [from.x, from.y, to.x, to.y],
        item.id + " gradient alignment " + segment.id,
      );
      assert.deepEqual(gradient.stops, [profile.colorStart, profile.colorEnd], item.id + " gradient colors " + segment.id);
    }

    const surfaceById = new Map(rendered.surfaces.map((entry) => [entry["data-surface-id"], entry]));
    for (const surface of bundle.anatomy.surfaces) {
      const shape = surfaceById.get(surface.id);
      const expectedPoints = surface.anchorJointIds.map((id) => {
        const point = referencePose.jointPositions[id];
        return point.x + "," + point.y;
      }).join(" ");
      assert.ok(shape, item.id + " missing surface " + surface.id);
      assert.equal(shape.tag, surface.closed ? "polygon" : "polyline", item.id + " surface closure " + surface.id);
      assert.equal(shape["data-anchor-order"], surface.anchorJointIds.join("|"), item.id + " anchor order " + surface.id);
      assert.equal(shape.points, expectedPoints, item.id + " surface geometry " + surface.id);
      const profile = bundle.visualProfiles.surfaces.find((entry) => entry.id === surface.visualProfileId);
      assert.ok(profile, item.id + " missing surface profile " + surface.id);
      assert.equal(shape.fill, surface.closed ? profile.fill : "none", item.id + " surface fill " + surface.id);
      assert.equal(shape.stroke, profile.stroke, item.id + " surface stroke " + surface.id);
      assert.equal(
        Number(shape["stroke-width"]),
        Math.max(profile.strokeWidthScale, profile.minimumStrokeWidth / (rendered.clientWidth || 768)),
        item.id + " surface stroke width " + surface.id,
      );
    }

    const gradientIds = new Set(rendered.gradients.map((gradient) => gradient.id));
    const gradientRefs = rendered.segments
      .map((segment) => segment.stroke.match(/^url\(#([^)]*)\)$/)?.[1])
      .filter(Boolean);
    assert.equal(gradientRefs.length, bundle.anatomy.segments.filter((segment) => segment.visualProfileId).length, item.id + " gradient assignment count");
    for (const id of gradientRefs) assert.ok(gradientIds.has(id), item.id + " missing gradient definition " + id);
    for (const gradient of rendered.gradients) {
      for (const key of ["x1", "y1", "x2", "y2"]) {
        assert.ok(Number.isFinite(Number(gradient[key])), item.id + " non-finite gradient " + gradient.id);
      }
    }
  }

  assert.deepEqual(errors, []);
  await page.close();
});


test("anatomy visual profiles can be edited, assigned, and rendered in the diagnostic preview", async () => {
  const { page, errors } = await newPage();
  await page.goto(baseUrl);
  await page.locator("#anatomyEditor > summary").click();

  async function exportBundle() {
    const downloadPromise = page.waitForEvent("download");
    await page.locator("#anatomyExport").click();
    const download = await downloadPromise;
    const stream = await download.createReadStream();
    const chunks = [];
    for await (const chunk of stream) chunks.push(chunk);
    return JSON.parse(Buffer.concat(chunks).toString("utf8")).bundle;
  }

  await page.locator("#anatomyVisualProfileSelect").selectOption("");
  await page.locator("#anatomyVisualProfileId").fill("ui-joint-style");
  await page.locator("#anatomyVisualRadius").fill("0.03");
  await page.locator("#anatomyVisualRadiusScale").fill("1.5");
  await page.locator("#anatomyVisualColor").fill("#123456");
  await page.locator("#anatomyVisualProfileAdd").click();
  let bundle = await exportBundle();
  assert.deepEqual(bundle.visualProfiles.joints.find((item) => item.id === "ui-joint-style"), {
    id: "ui-joint-style", kind: "head", radius: 0.03, radiusScale: 1.5, color: "#123456",
  });

  await page.locator("#anatomyJointSelect").selectOption("head");
  await page.locator("#anatomyJointProfile").selectOption("ui-joint-style");
  await page.locator("#anatomySaveJoint").click();
  assert.equal(await page.locator("#anatomyPreview [data-joint-id='head']").getAttribute("fill"), "#123456");
  assert.equal(await page.locator("#anatomyPreview [data-joint-id='head']").getAttribute("r"), "0.045");

  await page.locator("#anatomyVisualProfileType").selectOption("segments");
  await page.locator("#anatomyVisualProfileSelect").selectOption("");
  await page.locator("#anatomyVisualProfileId").fill("ui-segment-style");
  await page.locator("#anatomyVisualKind").selectOption("wing");
  await page.locator("#anatomyVisualThickness").fill("0.015");
  await page.locator("#anatomyVisualColorStart").fill("#010203");
  await page.locator("#anatomyVisualColorEnd").fill("#aabbcc");
  await page.locator("#anatomyVisualProfileAdd").click();
  await page.locator("#anatomySegmentSelect").selectOption("segment:head");
  await page.locator("#anatomySegmentProfile").selectOption("ui-segment-style");
  await page.locator("#anatomySaveSegment").click();
  const segment = await page.locator("#anatomyPreview [data-segment-id='segment:head']").getAttribute("stroke");
  assert.match(segment, /anatomy-segment-gradient/);
  assert.equal(await page.locator("#anatomyPreview defs linearGradient stop").count() > 0, true);

  await page.locator("#anatomyVisualProfileType").selectOption("surfaces");
  await page.locator("#anatomyVisualProfileSelect").selectOption("");
  await page.locator("#anatomyVisualProfileId").fill("ui-surface-style");
  await page.locator("#anatomyVisualFill").fill("rgba(10, 20, 30, 0.4)");
  await page.locator("#anatomyVisualStroke").fill("#abcdef");
  await page.locator("#anatomyVisualStrokeWidthScale").fill("0.004");
  await page.locator("#anatomyVisualMinimumStrokeWidth").fill("2");
  await page.locator("#anatomyVisualProfileAdd").click();

  await page.locator("#anatomySurfaceSelect").selectOption("");
  await page.locator("#anatomySurfaceId").fill("ui-test-surface");
  await page.locator("#anatomySurfaceAnchors").fill("pelvis\nneck\nhead");
  await page.locator("#anatomySurfaceProfile").selectOption("ui-surface-style");
  await page.locator("#anatomySurfaceAdd").click();
  const surface = page.locator("#anatomyPreview [data-surface-id='ui-test-surface']");
  assert.equal(await surface.getAttribute("fill"), "rgba(10, 20, 30, 0.4)");
  assert.equal(await surface.getAttribute("stroke"), "#abcdef");

  bundle = await exportBundle();
  assert.equal(validateAnatomyBundle(bundle).valid, true);
  assert.equal(bundle.anatomy.joints.find((item) => item.id === "head").visualProfileId, "ui-joint-style");
  assert.equal(bundle.anatomy.segments.find((item) => item.id === "segment:head").visualProfileId, "ui-segment-style");
  assert.equal(bundle.anatomy.surfaces.find((item) => item.id === "ui-test-surface").visualProfileId, "ui-surface-style");

  await page.locator("#anatomyVisualProfileType").selectOption("joints");
  await page.locator("#anatomyVisualProfileSelect").selectOption("ui-joint-style");
  await page.locator("#anatomyVisualRadius").fill("0");
  await page.locator("#anatomyVisualProfileSave").click();
  assert.match(await page.locator("#anatomyStatus").innerText(), /finite number|конечн|радиус/i);
  bundle = await exportBundle();
  assert.equal(bundle.visualProfiles.joints.find((item) => item.id === "ui-joint-style").radius, 0.03);

  await page.locator("#anatomyVisualProfileSelect").selectOption("ui-joint-style");
  await page.locator("#anatomyVisualProfileRemove").click();
  assert.match(await page.locator("#anatomyStatus").innerText(), /reference|использ|ссыла/i);
  assert.equal(await page.locator("#anatomyVisualProfileSelect option[value='ui-joint-style']").count(), 1);
  assert.deepEqual(errors, []);
  await page.close();
});


test("anatomy preview recalculates pixel-based surface strokes when resized", async () => {
  const { page, errors } = await newPage();
  await page.goto(baseUrl);
  await page.locator("#anatomyEditor > summary").click();
  await page.locator(".anatomy-preview > summary").click();

  await page.locator("#anatomyVisualProfileType").selectOption("surfaces");
  await page.locator("#anatomyVisualProfileSelect").selectOption("");
  await page.locator("#anatomyVisualProfileId").fill("responsive-surface-style");
  await page.locator("#anatomyVisualFill").fill("rgba(10, 20, 30, 0.4)");
  await page.locator("#anatomyVisualStroke").fill("#abcdef");
  await page.locator("#anatomyVisualStrokeWidthScale").fill("0.001");
  await page.locator("#anatomyVisualMinimumStrokeWidth").fill("4");
  await page.locator("#anatomyVisualProfileAdd").click();

  await page.locator("#anatomySurfaceSelect").selectOption("");
  await page.locator("#anatomySurfaceId").fill("responsive-test-surface");
  await page.locator("#anatomySurfaceAnchors").fill("pelvis\nneck\nhead");
  await page.locator("#anatomySurfaceProfile").selectOption("responsive-surface-style");
  await page.locator("#anatomySurfaceAdd").click();

  const surface = page.locator("#anatomyPreview [data-surface-id='responsive-test-surface']");
  const svg = page.locator("#anatomyPreview");
  const initialWidth = await svg.evaluate((element) => element.clientWidth);
  assert.ok(initialWidth > 0);
  await page.waitForFunction(() => {
    const element = document.getElementById("anatomyPreview");
    const shape = element?.querySelector("[data-surface-id='responsive-test-surface']");
    return element?.clientWidth > 0 && shape &&
      Math.abs(Number(shape.getAttribute("stroke-width")) - 4 / element.clientWidth) < 1e-6;
  });

  await svg.evaluate((element) => { element.style.width = "180px"; });
  await page.waitForFunction((previousWidth) => {
    const element = document.getElementById("anatomyPreview");
    const shape = element?.querySelector("[data-surface-id='responsive-test-surface']");
    return element?.clientWidth > 0 && element.clientWidth < previousWidth && shape &&
      Math.abs(Number(shape.getAttribute("stroke-width")) - 4 / element.clientWidth) < 1e-6;
  }, initialWidth);

  const resizedWidth = await svg.evaluate((element) => element.clientWidth);
  assert.ok(resizedWidth < initialWidth, "narrower SVG should recalculate the minimum stroke width");
  assert.deepEqual(errors, []);
  await page.close();
});


test("anatomy constructor autosaves to IndexedDB and restores the bundle after reload", async () => {
  const { page, errors } = await newPage();
  await page.goto(baseUrl);
  await page.locator("#anatomyEditor > summary").click();

  const joints = page.locator("#anatomyJointSelect");
  await joints.selectOption("head");
  await page.locator("#anatomyJointLabel").fill("Persisted anatomy head");
  await page.locator("#anatomySaveJoint").click();
  await page.waitForFunction(() =>
    document.querySelector("#anatomyStatus")?.textContent.includes("Локально сохранено"),
  );

  const stored = await page.evaluate(async () => {
    return await new Promise((resolve, reject) => {
      const request = indexedDB.open("pose-studio", 1);
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const db = request.result;
        const transaction = db.transaction("projects", "readonly");
        const read = transaction.objectStore("projects").get("anatomy:human");
        read.onsuccess = () => resolve(read.result);
        read.onerror = () => reject(read.error);
      };
    });
  });
  assert.equal(stored.formatVersion, 1);
  assert.equal(stored.bundle.anatomy.joints.find((joint) => joint.id === "head").label,
    "Persisted anatomy head");

  await page.reload();
  await page.locator("#anatomyEditor > summary").click();
  await page.waitForFunction(() =>
    document.querySelector("#anatomyStatus")?.textContent.includes("восстановлен"),
  );
  await page.locator("#anatomyJointSelect").selectOption("head");
  assert.equal(await page.locator("#anatomyJointLabel").inputValue(), "Persisted anatomy head");
  assert.equal(await page.locator("#anatomyUndo").isEnabled(), false);
  assert.deepEqual(errors, []);
  await page.close();
});


test("anatomy autosave keeps separate working copies when switching built-in species", async () => {
  const { page, errors } = await newPage();
  await page.goto(baseUrl);
  await page.locator("#anatomyEditor > summary").click();

  await page.locator("#anatomyJointSelect").selectOption("head");
  await page.locator("#anatomyJointLabel").fill("Human saved head");
  await page.locator("#anatomySaveJoint").click();
  await page.waitForFunction(() =>
    document.querySelector("#anatomyStatus")?.textContent.includes("Локально сохранено"),
  );

  await page.locator("#speciesBtns button").filter({ hasText: /^Дракон$/ }).click();
  await page.waitForFunction(() =>
    document.querySelector("#anatomyStatus")?.textContent.includes("Локального проекта пока нет"),
  );
  await page.locator("#anatomyJointSelect").selectOption("head");
  await page.locator("#anatomyJointLabel").fill("Dragon saved head");
  await page.locator("#anatomySaveJoint").click();
  await page.waitForFunction(() =>
    document.querySelector("#anatomyStatus")?.textContent.includes("Локально сохранено"),
  );

  await page.locator("#speciesBtns button").filter({ hasText: /^Человек$/ }).click();
  await page.waitForFunction(() =>
    document.querySelector("#anatomyStatus")?.textContent.includes("восстановлен"),
  );
  await page.locator("#anatomyJointSelect").selectOption("head");
  assert.equal(await page.locator("#anatomyJointLabel").inputValue(), "Human saved head");

  await page.locator("#speciesBtns button").filter({ hasText: /^Дракон$/ }).click();
  await page.waitForFunction(() =>
    document.querySelector("#anatomyStatus")?.textContent.includes("восстановлен"),
  );
  await page.locator("#anatomyJointSelect").selectOption("head");
  assert.equal(await page.locator("#anatomyJointLabel").inputValue(), "Dragon saved head");
  assert.deepEqual(errors, []);
  await page.close();
});
