import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { chromium } from "playwright";
import { SPECIES } from "../model-data.js";
import { nearest, projectJoint, rotatePose3D } from "../model-lib.js";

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

test("selected preset and pose survive a browser reload", async () => {
  const { page, errors } = await newPage();
  await page.goto(baseUrl);
  const presetButtons = page.locator("#presetBtns button");
  assert.ok(await presetButtons.count() > 1, "human species should provide multiple presets");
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
