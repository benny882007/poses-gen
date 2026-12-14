import test from "node:test";
import assert from "node:assert/strict";
import { renderBodySurface } from "../body-surface-renderer.js";

function createContext() {
  const calls = [];
  const gradient = { addColorStop: (...args) => calls.push(["addColorStop", ...args]) };
  const ctx = {
    canvas: { width: 640, height: 640 },
    calls,
    beginPath: () => calls.push(["beginPath"]),
    moveTo: (...args) => calls.push(["moveTo", ...args]),
    lineTo: (...args) => calls.push(["lineTo", ...args]),
    closePath: () => calls.push(["closePath"]),
    fill: () => calls.push(["fill"]),
    stroke: () => calls.push(["stroke"]),
    fillRect: (...args) => calls.push(["fillRect", ...args]),
    arc: (...args) => calls.push(["arc", ...args]),
    fillText: (...args) => calls.push(["fillText", ...args]),
    createLinearGradient: (...args) => { calls.push(["linearGradient", ...args]); return gradient; },
    createRadialGradient: (...args) => { calls.push(["radialGradient", ...args]); return gradient; },
  };
  return ctx;
}

test("surface renderer draws torso, segments, joints, membranes and labels", () => {
  const ctx = createContext();
  const species = {
    joints: [{ id: "head", label: "Голова" }, { id: "wing", label: "Крыло" }],
    membranes: [["head", "wing", "head"]],
  };
  const geometry = {
    torso: [{ points: [{ x: 1, y: 1 }, { x: 5, y: 1 }, { x: 5, y: 5 }, { x: 1, y: 5 }], centerline: [{ x: 3, y: 1 }, { x: 3, y: 5 }] }],
    segments: [{ id: "wing", kind: "wing", points: [{ x: 1, y: 1 }, { x: 5, y: 1 }, { x: 5, y: 5 }, { x: 1, y: 5 }] }],
    joints: [
      { id: "head", kind: "head", center: { x: 3, y: 2 }, radius: 4 },
      { id: "wing", kind: "wing", center: { x: 8, y: 8 }, radius: 2 },
    ],
  };
  renderBodySurface(ctx, species, geometry, { labels: true });
  assert.ok(ctx.calls.some((call) => call[0] === "fillRect"));
  assert.ok(ctx.calls.some((call) => call[0] === "fillText"));
  assert.ok(ctx.calls.filter((call) => call[0] === "fill").length >= 4);
  assert.equal(ctx.calls.filter((call) => call[0] === "stroke").length, 1,
    "only the independent membrane outline is stroked; overlapping body contours must not show internal seams");
});

test("surface renderer safely accepts empty geometry", () => {
  const ctx = createContext();
  renderBodySurface(ctx, { joints: [], membranes: [] }, { torso: [], segments: [], joints: [] });
  assert.ok(ctx.calls.some((call) => call[0] === "fillRect"));
});
