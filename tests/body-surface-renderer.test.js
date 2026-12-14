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


test("surface renderer suppresses intermediate joint discs but retains branch and terminal caps", () => {
  const ctx = createContext();
  const species = { joints: [] };
  const geometry = {
    torso: [],
    segments: [
      { id: "elbow", parentId: "root", kind: "arm", points: [{ x: 0, y: 0 }, { x: 1, y: 1 }, { x: 2, y: 0 }] },
      { id: "hand", parentId: "elbow", kind: "hand", points: [{ x: 1, y: 1 }, { x: 2, y: 2 }, { x: 3, y: 1 }] },
      { id: "branch", parentId: "root", kind: "torso", points: [{ x: 0, y: 0 }, { x: 1, y: 1 }, { x: 2, y: 0 }] },
      { id: "left", parentId: "branch", kind: "wing", points: [{ x: 2, y: 0 }, { x: 3, y: 1 }, { x: 4, y: 0 }] },
      { id: "right", parentId: "branch", kind: "wing", points: [{ x: 2, y: 0 }, { x: 3, y: -1 }, { x: 4, y: 0 }] },
    ],
    joints: [
      { id: "root", kind: "torso", center: { x: 10, y: 10 }, radius: 2 },
      { id: "elbow", kind: "arm", center: { x: 20, y: 20 }, radius: 3 },
      { id: "hand", kind: "hand", center: { x: 30, y: 30 }, radius: 2 },
      { id: "branch", kind: "torso", center: { x: 40, y: 40 }, radius: 4 },
      { id: "left", kind: "wing", center: { x: 50, y: 50 }, radius: 2 },
      { id: "right", kind: "wing", center: { x: 60, y: 60 }, radius: 2 },
    ],
  };
  renderBodySurface(ctx, species, geometry);
  const arcs = ctx.calls.filter((call) => call[0] === "arc");
  assert.equal(arcs.length, 4);
  assert.equal(arcs.some((call) => call[1] === 20 && call[2] === 20), false,
    "a degree-two elbow should blend the adjoining segment contours");
  assert.equal(arcs.some((call) => call[1] === 40 && call[2] === 40), true,
    "a branching joint should retain a cap to close the junction");
});

test("surface renderer safely accepts empty geometry", () => {
  const ctx = createContext();
  renderBodySurface(ctx, { joints: [], membranes: [] }, { torso: [], segments: [], joints: [] });
  assert.ok(ctx.calls.some((call) => call[0] === "fillRect"));
});
