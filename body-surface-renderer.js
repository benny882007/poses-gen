import { KIND_COLOR } from "./model-data.js";

function fillPolygon(ctx, points, fillStyle, strokeStyle = "rgba(255,255,255,0.18)") {
  if (!Array.isArray(points) || points.length < 3) return;
  ctx.beginPath();
  points.forEach((point, index) => {
    if (index === 0) ctx.moveTo(point.x, point.y);
    else ctx.lineTo(point.x, point.y);
  });
  ctx.closePath();
  ctx.fillStyle = fillStyle;
  ctx.fill();
  if (strokeStyle) {
    ctx.strokeStyle = strokeStyle;
    ctx.lineWidth = 1;
    ctx.stroke();
  }
}

export function renderBodySurface(ctx, species, geometry, options = {}) {
  const { labels = false, active = null } = options;
  ctx.fillStyle = "#000";
  ctx.fillRect(0, 0, ctx.canvas?.width ?? 0, ctx.canvas?.height ?? 0);

  const jointById = new Map((geometry?.joints ?? []).map((joint) => [joint.id, joint]));
  for (const membrane of species?.membranes ?? []) {
    const points = membrane.map((id) => jointById.get(id)?.center).filter(Boolean);
    if (points.length === membrane.length) {
      fillPolygon(ctx, points, "rgba(150,130,200,0.24)", "rgba(210,200,240,0.55)");
    }
  }

  for (const torso of geometry?.torso ?? []) {
    const first = torso.centerline?.[0] ?? torso.points[0];
    const last = torso.centerline?.[torso.centerline.length - 1] ?? torso.points[torso.points.length - 1];
    const gradient = ctx.createLinearGradient(first.x, first.y, last.x, last.y);
    gradient.addColorStop(0, KIND_COLOR.torso[0]);
    gradient.addColorStop(1, KIND_COLOR.torso[1]);
    fillPolygon(ctx, torso.points, gradient, "rgba(255,235,220,0.3)");
  }

  for (const segment of geometry?.segments ?? []) {
    const colors = KIND_COLOR[segment.kind] ?? KIND_COLOR.torso;
    const first = segment.points[0];
    const last = segment.points[Math.floor(segment.points.length / 2)];
    const gradient = ctx.createLinearGradient(first.x, first.y, last.x, last.y);
    gradient.addColorStop(0, colors[0]);
    gradient.addColorStop(1, colors[1]);
    fillPolygon(ctx, segment.points, gradient);
  }

  for (const joint of geometry?.joints ?? []) {
    const radius = Math.max(2, joint.radius * (joint.kind === "head" ? 1 : 1));
    const gradient = ctx.createRadialGradient(
      joint.center.x - radius * 0.3,
      joint.center.y - radius * 0.3,
      Math.max(1, radius * 0.12),
      joint.center.x,
      joint.center.y,
      radius,
    );
    const colors = KIND_COLOR[joint.kind] ?? KIND_COLOR.torso;
    gradient.addColorStop(0, "#fff4ec");
    gradient.addColorStop(1, colors[1]);
    ctx.beginPath();
    ctx.arc(joint.center.x, joint.center.y, radius, 0, Math.PI * 2);
    ctx.fillStyle = active === joint.id ? "#fff" : gradient;
    ctx.fill();
  }

  if (labels) {
    ctx.fillStyle = "#fff";
    ctx.font = `${Math.max(11, Math.round((ctx.canvas?.width ?? 768) / 70))}px sans-serif`;
    for (const joint of species?.joints ?? []) {
      const point = jointById.get(joint.id)?.center;
      if (point) ctx.fillText(joint.label, point.x + 6, point.y - 6);
    }
  }
}
