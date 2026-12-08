/* ========== UI — приложение Pose Studio (vanilla JS) ========== */
import { SPECIES, speciesById, clonePose, KIND_COLOR } from "./model-data.js";
import { createHistory } from "./history.js";
import {
  restLengths,
  flipPose,
  rotatePose3D,
  renderPose,
  poseJson,
  nearest,
  normalizeStoredPose,
  normalizeStoredRotation,
  tryDragJoint,
  tryPoseRestAngles,
} from "./model-lib.js";

const STORAGE_KEY = "pose-studio-v2";

const SIZES = [
  { id: "512", label: "512 × 512", w: 512, h: 512 },
  { id: "768", label: "768 × 768", w: 768, h: 768 },
  { id: "1024", label: "1024 × 1024", w: 1024, h: 1024 },
  { id: "512x768", label: "512 × 768", w: 512, h: 768 },
  { id: "768x512", label: "768 × 512", w: 768, h: 512 },
];

// ---------- DOM ----------
const els = {
  speciesBtns: document.getElementById("speciesBtns"),
  speciesBlurb: document.getElementById("speciesBlurb"),
  presetBtns: document.getElementById("presetBtns"),
  chkLimits: document.getElementById("chkLimits"),
  chkMannequin: document.getElementById("chkMannequin"),
  chkLabels: document.getElementById("chkLabels"),
  sizeSelect: document.getElementById("sizeSelect"),
  btnMannequin: document.getElementById("btnMannequin"),
  btnSkeleton: document.getElementById("btnSkeleton"),
  btnJson: document.getElementById("btnJson"),
  rotXSlider: document.getElementById("rotXSlider"),
  rotXValue: document.getElementById("rotXValue"),
  rotYSlider: document.getElementById("rotYSlider"),
  rotYValue: document.getElementById("rotYValue"),
  rotZSlider: document.getElementById("rotZSlider"),
  rotZValue: document.getElementById("rotZValue"),
  infoText: document.getElementById("infoText"),
  canvas: document.getElementById("canvas"),
  status: document.getElementById("status"),
  stage: document.getElementById("stage"),
  btnUndo: document.getElementById("btnUndo"),
  btnRedo: document.getElementById("btnRedo"),
};

// ---------- State ----------
let speciesId = "human";
let presetId = "stand";
let species = speciesById(speciesId);
let size = SIZES.find((s) => s.id === "768") ?? SIZES[1];
let basePose = clonePose(species.presets[0].pose);
let pose = basePose;
let lengths = restLengths(species, species.presets[0].pose);
let active = null;
let sizeId = "768";
let labels = false;
let limits = true;
let mannequin = true;
let rotX = 0;
let rotY = 0;
let rotZ = 0;
let statusText = "Тяни сустав — кость держит длину, сгиб ограничен.";
let storageWarningShown = false;
let view = { w: 640, h: 640 };
let dragId = null;
let dragPointerId = null;
let dragRestAngles = null;
let dragChanged = false;
let editorHistory = null;
let historyGroupActive = false;

let canvas = els.canvas;
let ctx = canvas.getContext("2d");
let wrapRef = els.stage;

// ---------- Init ----------
function init() {
  loadStored();
  resetEditorHistory();
  renderSpecies();
  renderPresets();
  updateSizeSelect();
  attachListeners();
  fitCanvas();
  paint();

  const ro = new ResizeObserver(fitCanvas);
  ro.observe(wrapRef);
}

// ---------- Persistence ----------
function loadStored() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return;
    const data = JSON.parse(raw);
    if (
      data.speciesId &&
      SPECIES.some((s) => s.id === data.speciesId)
    ) {
      const spec = speciesById(data.speciesId);
      const restoredPose = normalizeStoredPose(spec, data.pose);
      if (restoredPose) {
        speciesId = data.speciesId;
        species = spec;
        basePose = restoredPose;
        ({ rotX, rotY, rotZ } = normalizeStoredRotation(data));
        pose = rotatePose3D(basePose, rotX, rotY, rotZ);
        lengths = restLengths(spec, pose);
        presetId = spec.presets.some((preset) => preset.id === data.presetId)
          ? data.presetId
          : spec.presets[0].id;
      }
    }
    if (data.sizeId && SIZES.some((s) => s.id === data.sizeId)) {
      sizeId = data.sizeId;
      size = SIZES.find((s) => s.id === sizeId) ?? SIZES[1];
    }
    if (typeof data.limits === "boolean") limits = data.limits;
    if (typeof data.mannequin === "boolean") mannequin = data.mannequin;
    if (typeof data.labels === "boolean") labels = data.labels;
  } catch {
    /* ignore */
  }
  els.chkLimits.checked = limits;
  els.chkMannequin.checked = mannequin;
  els.chkLabels.checked = labels;
  if (els.rotXSlider) {
    els.rotXSlider.value = rotX;
    els.rotXValue.textContent = `${rotX}°`;
  }
  if (els.rotYSlider) {
    els.rotYSlider.value = rotY;
    els.rotYValue.textContent = `${rotY}°`;
  }
  if (els.rotZSlider) {
    els.rotZSlider.value = rotZ;
    els.rotZValue.textContent = `${rotZ}°`;
  }
}

function saveStored() {
  try {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ speciesId, presetId, pose: basePose, sizeId, limits, mannequin, labels, rotX, rotY, rotZ }),
    );
  } catch {
    if (!storageWarningShown) {
      storageWarningShown = true;
      setStatus(statusText);
    }
  }
}

function currentEditorSnapshot() {
  return {
    speciesId,
    presetId,
    pose: clonePose(basePose),
    rotX,
    rotY,
    rotZ,
  };
}

function updateHistoryUI() {
  if (!editorHistory) return;
  els.btnUndo.disabled = !editorHistory.canUndo;
  els.btnRedo.disabled = !editorHistory.canRedo;
  els.btnUndo.textContent = editorHistory.canUndo
    ? `↶ Отменить (${editorHistory.undoCount})`
    : "↶ Отменить";
  els.btnRedo.textContent = editorHistory.canRedo
    ? `↷ Повторить (${editorHistory.redoCount})`
    : "↷ Повторить";
}

function resetEditorHistory() {
  const snapshot = currentEditorSnapshot();
  if (editorHistory) editorHistory.reset(snapshot);
  else editorHistory = createHistory(snapshot);
  historyGroupActive = false;
  updateHistoryUI();
}

function recordEditorHistory() {
  if (!editorHistory) return false;
  const recorded = editorHistory.record(currentEditorSnapshot());
  updateHistoryUI();
  return recorded;
}

function beginHistoryGroup() {
  if (editorHistory) historyGroupActive = true;
}

function finishHistoryGroup() {
  if (!historyGroupActive) return;
  historyGroupActive = false;
  recordEditorHistory();
}

function restoreEditorSnapshot(snapshot, message) {
  if (!snapshot || snapshot.speciesId !== speciesId) return false;
  presetId = snapshot.presetId ?? species.presets[0].id;
  basePose = clonePose(snapshot.pose);
  rotX = snapshot.rotX;
  rotY = snapshot.rotY;
  rotZ = snapshot.rotZ;
  pose = rotatePose3D(basePose, rotX, rotY, rotZ);
  lengths = restLengths(species, pose);
  renderPresets();
  updateRotationUI();
  saveStored();
  paint();
  setStatus(message);
  updateHistoryUI();
  return true;
}

function undoEditor() {
  finishHistoryGroup();
  const snapshot = editorHistory?.undo();
  if (snapshot) restoreEditorSnapshot(snapshot, "Последнее действие отменено.");
  updateHistoryUI();
}

function redoEditor() {
  finishHistoryGroup();
  const snapshot = editorHistory?.redo();
  if (snapshot) restoreEditorSnapshot(snapshot, "Действие повторено.");
  updateHistoryUI();
}


function wrap180(a) {
  while (a > 180) a -= 360;
  while (a < -180) a += 360;
  return a;
}

function setRotation(x, y, z) {
  rotX = wrap180(x);
  rotY = wrap180(y);
  rotZ = wrap180(z);
  pose = rotatePose3D(basePose, rotX, rotY, rotZ);
  lengths = restLengths(species, pose);
  setStatus(`Поворот 3D: X=${rotX}° Y=${rotY}° Z=${rotZ}°`);
  updateRotationUI();
  saveStored();
  paint();
  if (!historyGroupActive) recordEditorHistory();
}

function updateRotationUI() {
  if (els.rotXSlider) {
    els.rotXSlider.value = rotX;
    els.rotXValue.textContent = `${rotX}°`;
  }
  if (els.rotYSlider) {
    els.rotYSlider.value = rotY;
    els.rotYValue.textContent = `${rotY}°`;
  }
  if (els.rotZSlider) {
    els.rotZSlider.value = rotZ;
    els.rotZValue.textContent = `${rotZ}°`;
  }
}

function resetRotation() {
  finishHistoryGroup();
  finishActiveDrag();
  rotX = 0;
  rotY = 0;
  rotZ = 0;
  pose = basePose;
  lengths = restLengths(species, pose);
  setStatus('Поворот сброшен');
  updateRotationUI();
  saveStored();
  paint();
  recordEditorHistory();
}

// ---------- Render UI ----------
function renderSpecies() {
  els.speciesBtns.innerHTML = "";
  for (const item of SPECIES) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.textContent = item.label;
    btn.className = item.id === speciesId ? "active" : "";
    btn.addEventListener("click", () => loadSpecies(item.id));
    els.speciesBtns.appendChild(btn);
  }
  els.speciesBlurb.textContent = species.blurb;
}

function renderPresets() {
  els.presetBtns.innerHTML = "";
  for (const preset of species.presets) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.textContent = preset.label;
    btn.className = preset.id === presetId ? "active" : "";
    btn.addEventListener("click", () => loadPreset(preset.id));
    els.presetBtns.appendChild(btn);
  }
  // flip + reset
  const flipBtn = document.createElement("button");
  flipBtn.type = "button";
  flipBtn.textContent = "Отразить";
  flipBtn.addEventListener("click", () => {
    finishHistoryGroup();
    finishActiveDrag();
    // Commit the reflected, currently visible pose as the new base pose.
    // This keeps persistence correct even when a 3D rotation was active.
    basePose = clonePose(flipPose(species, pose));
    pose = basePose;
    rotX = rotY = rotZ = 0;
    lengths = restLengths(species, pose);
    updateRotationUI();
    setStatus("Отражено");
    saveStored();
    paint();
    recordEditorHistory();
  });
  els.presetBtns.appendChild(flipBtn);

  const rotMinusBtn = document.createElement("button");
  rotMinusBtn.type = "button";
  rotMinusBtn.textContent = "Повернуть −90° (Z)";
  rotMinusBtn.addEventListener("click", () => setRotation(rotX, rotY, rotZ - 90));
  els.presetBtns.appendChild(rotMinusBtn);

  const rotPlusBtn = document.createElement("button");
  rotPlusBtn.type = "button";
  rotPlusBtn.textContent = "Повернуть +90° (Z)";
  rotPlusBtn.addEventListener("click", () => setRotation(rotX, rotY, rotZ + 90));
  els.presetBtns.appendChild(rotPlusBtn);

  const resetRotBtn = document.createElement("button");
  resetRotBtn.type = "button";
  resetRotBtn.textContent = "Сброс поворота";
  resetRotBtn.className = "reset-rot";
  resetRotBtn.addEventListener("click", resetRotation);
  els.presetBtns.appendChild(resetRotBtn);

  const resetBtn = document.createElement("button");
  resetBtn.type = "button";
  resetBtn.textContent = "Сброс";
  resetBtn.addEventListener("click", () => {
    loadPreset(species.presets[0].id);
  });
  els.presetBtns.appendChild(resetBtn);

}

function updateSizeSelect() {
  els.sizeSelect.value = sizeId;
}

function setStatus(text) {
  statusText = text;
  els.status.textContent = storageWarningShown
    ? `${text} Предупреждение: не удалось сохранить изменения в браузере. Экспортируй позу в JSON, чтобы не потерять её.`
    : text;
}

// ---------- Species / preset ----------
function loadSpecies(id) {
  if (id === speciesId) return;
  finishHistoryGroup();
  finishActiveDrag();
  const spec = speciesById(id);
  const preset = spec.presets[0];
  speciesId = id;
  species = spec;
  presetId = preset.id;
  basePose = clonePose(preset.pose);
  rotX = 0;
  rotY = 0;
  rotZ = 0;
  pose = basePose;
  lengths = restLengths(spec, preset.pose);
  setStatus(spec.blurb);
  active = null;
  renderSpecies();
  renderPresets();
  updateRotationUI();
  saveStored();
  resetEditorHistory();
  paint();
}

function loadPreset(id) {
  finishHistoryGroup();
  finishActiveDrag();
  const preset = species.presets.find((p) => p.id === id) ?? species.presets[0];
  presetId = preset.id;
  basePose = clonePose(preset.pose);
  rotX = 0;
  rotY = 0;
  rotZ = 0;
  pose = basePose;
  lengths = restLengths(species, preset.pose);
  setStatus(preset.label);
  active = null;
  renderPresets();
  updateRotationUI();
  saveStored();
  paint();
  recordEditorHistory();
}

// ---------- Canvas fit ----------
function fitCanvas() {
  const rect = wrapRef.getBoundingClientRect();
  const maxW = Math.max(240, rect.width - 8);
  const maxH = Math.max(240, rect.height - 8);
  const aspect = size.w / size.h;
  let w = maxW;
  let h = w / aspect;
  if (h > maxH) {
    h = maxH;
    w = h * aspect;
  }
  view = { w: Math.floor(w), h: Math.floor(h) };
  paint();
}

// ---------- Paint ----------
function paint() {
  const scale = window.devicePixelRatio || 1;
  canvas.width = Math.floor(view.w * scale);
  canvas.height = Math.floor(view.h * scale);
  canvas.style.width = `${view.w}px`;
  canvas.style.height = `${view.h}px`;
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  renderPose(ctx, species, pose, view.w, view.h, { labels, active, mannequin });
}

// ---------- Pointer / drag ----------
function pointerPos(e) {
  const rect = canvas.getBoundingClientRect();
  return { x: e.clientX - rect.left, y: e.clientY - rect.top };
}

function cancelDrag() {
  const pointerId = dragPointerId;
  dragId = null;
  dragPointerId = null;
  dragRestAngles = null;
  dragChanged = false;
  active = null;
  if (pointerId !== null) {
    try {
      if (canvas.hasPointerCapture(pointerId)) canvas.releasePointerCapture(pointerId);
    } catch {
      /* the browser may already have released capture */
    }
  }
}

function finishActiveDrag() {
  if (dragId === null) return;
  const changed = dragChanged;
  cancelDrag();
  if (changed) {
    basePose = clonePose(pose);
    saveStored();
    recordEditorHistory();
  }
  paint();
}

function cancelActiveDrag() {
  finishActiveDrag();
}

function dragResultMessage(result) {
  const messages = {
    "zero-bone-length": "Нельзя переместить сустав: сегмент имеет нулевую длину.",
    "zero-target-direction": "Укажи направление перемещения.",
    "invalid-constraint": "Перемещение отменено: некорректные ограничения сустава.",
    "subtree-out-of-bounds": "Поддерево не помещается в границах холста.",
    "missing-descendant-point": "Перемещение отменено: не хватает координат дочернего сустава.",
    "invalid-topology": "Перемещение отменено: обнаружена циклическая связь суставов.",
    "missing-parent": "Перемещение отменено: не найден родительский сустав.",
  };
  if (result.error) {
    return messages[result.error.code] ?? "Не удалось переместить сустав.";
  }
  if (result.warnings.some((warning) =>
    ["undefined-incoming-direction", "undefined-neutral-angle", "missing-incoming-reference"]
      .includes(warning.code)
  )) {
    return "Ограничение сгиба пропущено: направление не определено.";
  }
  if (result.warnings.some((warning) => warning.code === "zero-planar-length")) {
    return "Сегмент нельзя переместить в плоскости XY при текущей глубине.";
  }
  return "";
}

function onDown(e) {
  if (dragId !== null) return;
  const { x, y } = pointerPos(e);
  const id = nearest(speciesId, pose, x, y, view.w, view.h);
  if (!id) return;

  // Prepare the rotated reference angles before capture, but do not commit the
  // rotation until the first move has passed strict solver preflight.
  const hadRotation = rotX !== 0 || rotY !== 0 || rotZ !== 0;
  const restResult = hadRotation ? tryPoseRestAngles(species, pose) : null;
  if (restResult?.error) {
    setStatus("Не удалось подготовить базовые углы для перемещения.");
    return;
  }

  try {
    canvas.setPointerCapture(e.pointerId);
  } catch {
    setStatus("Не удалось захватить указатель — попробуй ещё раз.");
    return;
  }

  dragRestAngles = restResult?.angles ?? null;
  dragChanged = false;
  dragId = id;
  dragPointerId = e.pointerId;
  active = id;
  paint();
}

function onMove(e) {
  if (!dragId || e.pointerId !== dragPointerId) return;
  const { x, y } = pointerPos(e);
  const result = tryDragJoint(
    species,
    pose,
    dragId,
    x / view.w,
    y / view.h,
    limits,
    dragRestAngles,
  );
  if (result.status !== "applied") {
    const message = dragResultMessage(result);
    if (message) setStatus(message);
    return;
  }

  const hadRotation = rotX !== 0 || rotY !== 0 || rotZ !== 0;
  pose = result.pose;
  if (hadRotation) {
    rotX = rotY = rotZ = 0;
    updateRotationUI();
  }
  basePose = clonePose(pose);
  lengths = restLengths(species, pose);
  dragChanged = true;
  const message = dragResultMessage(result);
  if (message) setStatus(message);
  else if (hadRotation) setStatus("Поворот зафиксирован, поза изменена.");
  saveStored();
  paint();
}

function onUp(e) {
  if (!dragId || e.pointerId !== dragPointerId) return;
  const changed = dragChanged;
  dragId = null;
  dragPointerId = null;
  dragRestAngles = null;
  dragChanged = false;
  active = null;
  if (changed) {
    basePose = clonePose(pose);
    saveStored();
    recordEditorHistory();
  }
  paint();
}

// ---------- Export ----------
function exportCanvas(withLabels, asMannequin) {
  const c = document.createElement("canvas");
  c.width = size.w;
  c.height = size.h;
  const cctx = c.getContext("2d");
  if (!cctx) return null;
  renderPose(cctx, species, pose, size.w, size.h, {
    labels: withLabels,
    active: null,
    mannequin: asMannequin,
  });
  return c;
}

function downloadPng(asMannequin) {
  try {
    const c = exportCanvas(false, asMannequin);
    if (!c) {
      setStatus("Не удалось создать canvas для PNG.");
      return;
    }
    const dataUrl = c.toDataURL("image/png");
    const a = document.createElement("a");
    a.href = dataUrl;
    a.download = `${species.id}_${asMannequin ? "mannequin" : "sticks"}_${size.w}x${size.h}.png`;
    a.click();
    setStatus(asMannequin ? "PNG манекена скачан" : "PNG скелета скачан");
  } catch (error) {
    setStatus(`Ошибка экспорта PNG: ${error?.message || "неизвестная ошибка"}`);
  }
}

function downloadJson() {
  let url = null;
  try {
    const blob = new Blob([JSON.stringify(poseJson(species, pose, size.w, size.h), null, 2)], {
      type: "application/json",
    });
    url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${species.id}_pose.json`;
    a.click();
    // Release the temporary object URL after the browser has started the download.
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setStatus("JSON скачан");
  } catch (error) {
    if (url) URL.revokeObjectURL(url);
    setStatus(`Ошибка экспорта JSON: ${error?.message || "неизвестная ошибка"}`);
  }
}

// ---------- Listeners ----------
function attachListeners() {
  els.chkLimits.addEventListener("change", (e) => {
    limits = e.target.checked;
    saveStored();
  });
  els.chkMannequin.addEventListener("change", (e) => {
    mannequin = e.target.checked;
    saveStored();
    paint();
  });
  els.chkLabels.addEventListener("change", (e) => {
    labels = e.target.checked;
    saveStored();
    paint();
  });
  els.sizeSelect.addEventListener("change", (e) => {
    sizeId = e.target.value;
    size = SIZES.find((s) => s.id === sizeId) ?? SIZES[1];
    saveStored();
    fitCanvas();
  });
  els.btnMannequin.addEventListener("click", () => downloadPng(true));
  els.btnSkeleton.addEventListener("click", () => downloadPng(false));
  els.btnJson.addEventListener("click", downloadJson);
  els.btnUndo.addEventListener("click", undoEditor);
  els.btnRedo.addEventListener("click", redoEditor);
  for (const slider of [els.rotXSlider, els.rotYSlider, els.rotZSlider]) {
    if (!slider) continue;
    slider.addEventListener("pointerdown", beginHistoryGroup);
    slider.addEventListener("keydown", beginHistoryGroup);
    slider.addEventListener("pointerup", finishHistoryGroup);
    slider.addEventListener("pointercancel", finishHistoryGroup);
    slider.addEventListener("keyup", finishHistoryGroup);
    slider.addEventListener("change", finishHistoryGroup);
    slider.addEventListener("blur", finishHistoryGroup);
  }
  if (els.rotXSlider) {
    els.rotXSlider.addEventListener("input", (e) => setRotation(Number(e.target.value), rotY, rotZ));
  }
  if (els.rotYSlider) {
    els.rotYSlider.addEventListener("input", (e) => setRotation(rotX, Number(e.target.value), rotZ));
  }
  if (els.rotZSlider) {
    els.rotZSlider.addEventListener("input", (e) => setRotation(rotX, rotY, Number(e.target.value)));
  }

  canvas.addEventListener("pointerdown", onDown);
  canvas.addEventListener("pointermove", onMove);
  canvas.addEventListener("pointerup", onUp);
  canvas.addEventListener("pointercancel", onUp);
  canvas.addEventListener("lostpointercapture", onUp);
  // A tab switch or browser focus loss must not leave a stale drag active.
  window.addEventListener("blur", cancelActiveDrag);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) cancelActiveDrag();
  });
}

// ---------- Start ----------
init();
