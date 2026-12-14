/* ========== UI — приложение Pose Studio (vanilla JS) ========== */
import { SPECIES, speciesById, clonePose, KIND_COLOR } from "./model-data.js";
import { createHistory } from "./history.js";
import { convertLegacySpecies } from "./legacy-anatomy-converter.js";
import { createAnatomyWorkspace } from "./anatomy-workspace.js";
import { calculateSegmentGeometryLength, validateAnatomyBundle } from "./anatomy-model.js";
import { createAnatomyDocument, decodeAnatomyDocument } from "./anatomy-document.js";
import { createProjectStorage } from "./project-storage.js";
import { createLegacyAnatomyDragAdapter } from "./legacy-anatomy-drag-adapter.js";
import { BODY_SHAPE_PARAMETERS, createDefaultBodyShapeProfile, normalizeBodyShapeProfile } from "./body-shape-profile.js";
import { createBodySurfaceGeometry } from "./body-surface-geometry.js";
import { renderBodySurface } from "./body-surface-renderer.js";
import {
  restLengths,
  flipPose,
  rotatePose3D,
  renderPose,
  poseJson,
  nearest,
  normalizeStoredPose,
  normalizeStoredRotation,
} from "./model-lib.js";

const STORAGE_KEY = "pose-studio-v2";
const BODY_SHAPE_STORAGE_KEY = "pose-studio-body-shapes-v1";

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
  chkBodySurface: document.getElementById("chkBodySurface"),
  bodyShapeControls: document.getElementById("bodyShapeControls"),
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
  anatomyJointSelect: document.getElementById("anatomyJointSelect"),
  anatomyJointLabel: document.getElementById("anatomyJointLabel"),
  anatomyJointRole: document.getElementById("anatomyJointRole"),
  anatomyJointSide: document.getElementById("anatomyJointSide"),
  anatomyReferencePoseInfo: document.getElementById("anatomyReferencePoseInfo"),
  anatomyPoseX: document.getElementById("anatomyPoseX"),
  anatomyPoseY: document.getElementById("anatomyPoseY"),
  anatomyPoseZ: document.getElementById("anatomyPoseZ"),
  anatomySavePosePoint: document.getElementById("anatomySavePosePoint"),
  anatomyJointProfile: document.getElementById("anatomyJointProfile"),
  anatomySaveJoint: document.getElementById("anatomySaveJoint"),
  anatomyRemoveJoint: document.getElementById("anatomyRemoveJoint"),
  anatomySurfaceSelect: document.getElementById("anatomySurfaceSelect"),
  anatomySurfaceId: document.getElementById("anatomySurfaceId"),
  anatomySurfaceType: document.getElementById("anatomySurfaceType"),
  anatomySurfaceAnchors: document.getElementById("anatomySurfaceAnchors"),
  anatomySurfaceClosed: document.getElementById("anatomySurfaceClosed"),
  anatomySurfaceProfile: document.getElementById("anatomySurfaceProfile"),
  anatomySurfaceAdd: document.getElementById("anatomySurfaceAdd"),
  anatomySurfaceSave: document.getElementById("anatomySurfaceSave"),
  anatomySurfaceRemove: document.getElementById("anatomySurfaceRemove"),
  anatomySymmetrySelect: document.getElementById("anatomySymmetrySelect"),
  anatomySymmetryA: document.getElementById("anatomySymmetryA"),
  anatomySymmetryB: document.getElementById("anatomySymmetryB"),
  anatomySymmetryAdd: document.getElementById("anatomySymmetryAdd"),
  anatomySymmetrySave: document.getElementById("anatomySymmetrySave"),
  anatomySymmetryRemove: document.getElementById("anatomySymmetryRemove"),
  anatomySegmentSelect: document.getElementById("anatomySegmentSelect"),
  anatomySegmentRole: document.getElementById("anatomySegmentRole"),
  anatomySegmentLength: document.getElementById("anatomySegmentLength"),
  anatomySegmentGeometryLength: document.getElementById("anatomySegmentGeometryLength"),
  anatomySegmentProfile: document.getElementById("anatomySegmentProfile"),
  anatomySaveSegment: document.getElementById("anatomySaveSegment"),
  anatomyConstraintContext: document.getElementById("anatomyConstraintContext"),
  anatomyConstraintType: document.getElementById("anatomyConstraintType"),
  anatomyConstraintMin: document.getElementById("anatomyConstraintMin"),
  anatomyConstraintMax: document.getElementById("anatomyConstraintMax"),
  anatomySaveConstraint: document.getElementById("anatomySaveConstraint"),
  anatomyRemoveConstraint: document.getElementById("anatomyRemoveConstraint"),
  anatomyReparentContext: document.getElementById("anatomyReparentContext"),
  anatomyReparentParent: document.getElementById("anatomyReparentParent"),
  anatomyReparentSegmentId: document.getElementById("anatomyReparentSegmentId"),
  anatomyReparentSegmentRole: document.getElementById("anatomyReparentSegmentRole"),
  anatomyReparentAddConstraint: document.getElementById("anatomyReparentAddConstraint"),
  anatomyReparentMin: document.getElementById("anatomyReparentMin"),
  anatomyReparentMax: document.getElementById("anatomyReparentMax"),
  anatomyReparentButton: document.getElementById("anatomyReparentButton"),
  anatomyUndo: document.getElementById("anatomyUndo"),
  anatomyRedo: document.getElementById("anatomyRedo"),
  anatomyAddId: document.getElementById("anatomyAddId"),
  anatomyAddLabel: document.getElementById("anatomyAddLabel"),
  anatomyAddParent: document.getElementById("anatomyAddParent"),
  anatomyAddX: document.getElementById("anatomyAddX"),
  anatomyAddY: document.getElementById("anatomyAddY"),
  anatomyAddZ: document.getElementById("anatomyAddZ"),
  anatomyAddButton: document.getElementById("anatomyAddButton"),
  anatomyStatus: document.getElementById("anatomyStatus"),
  anatomyPreview: document.getElementById("anatomyPreview"),
  anatomyPreviewInfo: document.getElementById("anatomyPreviewInfo"),
  anatomyVisualProfileType: document.getElementById("anatomyVisualProfileType"),
  anatomyVisualProfileSelect: document.getElementById("anatomyVisualProfileSelect"),
  anatomyVisualProfileId: document.getElementById("anatomyVisualProfileId"),
  anatomyVisualKind: document.getElementById("anatomyVisualKind"),
  anatomyVisualRadius: document.getElementById("anatomyVisualRadius"),
  anatomyVisualRadiusScale: document.getElementById("anatomyVisualRadiusScale"),
  anatomyVisualColor: document.getElementById("anatomyVisualColor"),
  anatomyVisualThickness: document.getElementById("anatomyVisualThickness"),
  anatomyVisualColorStart: document.getElementById("anatomyVisualColorStart"),
  anatomyVisualColorEnd: document.getElementById("anatomyVisualColorEnd"),
  anatomyVisualFill: document.getElementById("anatomyVisualFill"),
  anatomyVisualStroke: document.getElementById("anatomyVisualStroke"),
  anatomyVisualStrokeWidthScale: document.getElementById("anatomyVisualStrokeWidthScale"),
  anatomyVisualMinimumStrokeWidth: document.getElementById("anatomyVisualMinimumStrokeWidth"),
  anatomyVisualProfileAdd: document.getElementById("anatomyVisualProfileAdd"),
  anatomyVisualProfileSave: document.getElementById("anatomyVisualProfileSave"),
  anatomyVisualProfileRemove: document.getElementById("anatomyVisualProfileRemove"),
  anatomyEditorPanel: document.getElementById("anatomyEditor"),
  anatomyExport: document.getElementById("anatomyExport"),
  anatomyImportFile: document.getElementById("anatomyImportFile"),
};

// ---------- State ----------
let speciesId = "human";
let presetId = "stand";
let species = speciesById(speciesId);
let size = SIZES.find((s) => s.id === "768") ?? SIZES[1];
let basePose = clonePose(species.presets[0].pose);
let pose = basePose;
let lengths = restLengths(species, species.presets[0].pose);
let dragAdapter = null;
let active = null;
let sizeId = "768";
let labels = false;
let limits = true;
let mannequin = true;
let bodySurfaceEnabled = false;
let bodyShapeProfiles = {};
let bodyShapeProfile = createDefaultBodyShapeProfile(speciesId);
let rotX = 0;
let rotY = 0;
let rotZ = 0;
let statusText = "Тяни сустав — кость держит длину, сгиб ограничен.";
let storageWarningShown = false;
let view = { w: 640, h: 640 };
let dragId = null;
let dragPointerId = null;
let dragReferencePoseMap = null;
let dragChanged = false;
let editorHistory = null;
let historyGroupActive = false;
let anatomyWorkspace = null;
const projectStorage = createProjectStorage();
let anatomyProjectId = null;
let anatomyPersistenceState = "idle";
let anatomyPersistenceGeneration = 0;
let anatomySaveSequence = 0;
let anatomySelectedJointId = null;
let anatomySelectedSegmentId = null;
let anatomySelectedSurfaceId = null;
let anatomySelectedSymmetryPairKey = null;
let anatomySelectedVisualProfileId = null;
let pendingAnatomyRemovalId = null;

let canvas = els.canvas;
let ctx = canvas.getContext("2d");
let wrapRef = els.stage;

// ---------- Init ----------
function init() {
  loadStored();
  dragAdapter = createLegacyAnatomyDragAdapter(species);
  resetEditorHistory();
  resetAnatomyWorkspace();
  restoreAnatomyWorkspace();
  renderSpecies();
  renderPresets();
  renderBodyShapeControls();
  updateSizeSelect();
  attachListeners();
  fitCanvas();
  paint();

  const ro = new ResizeObserver(fitCanvas);
  ro.observe(wrapRef);

  const anatomyPreviewObserver = new ResizeObserver(() => {
    const bundle = anatomyBundle();
    if (bundle) renderAnatomyPreview(bundle);
  });
  if (els.anatomyPreview) {
    anatomyPreviewObserver.observe(els.anatomyPreview);
    const previewDetails = els.anatomyPreview.closest("details");
    previewDetails?.addEventListener("toggle", () => {
      if (!previewDetails.open) return;
      const bundle = anatomyBundle();
      if (bundle) renderAnatomyPreview(bundle);
    });
  }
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
    if (typeof data.bodySurfaceEnabled === "boolean") bodySurfaceEnabled = data.bodySurfaceEnabled;
    if (typeof data.labels === "boolean") labels = data.labels;
  } catch {
    /* ignore */
  }
  try {
    const rawProfiles = localStorage.getItem(BODY_SHAPE_STORAGE_KEY);
    const storedProfiles = rawProfiles ? JSON.parse(rawProfiles) : {};
    if (storedProfiles && typeof storedProfiles === "object" && !Array.isArray(storedProfiles)) {
      for (const item of SPECIES) {
        const normalized = normalizeBodyShapeProfile(item.id, storedProfiles[item.id]);
        if (normalized) bodyShapeProfiles[item.id] = normalized;
      }
    }
  } catch {
    bodyShapeProfiles = {};
  }
  bodyShapeProfile = bodyShapeProfiles[speciesId] ?? createDefaultBodyShapeProfile(speciesId);
  els.chkLimits.checked = limits;
  els.chkMannequin.checked = mannequin;
  if (els.chkBodySurface) els.chkBodySurface.checked = bodySurfaceEnabled;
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
      JSON.stringify({ speciesId, presetId, pose: basePose, sizeId, limits, mannequin, bodySurfaceEnabled, labels, rotX, rotY, rotZ }),
    );
  } catch {
    if (!storageWarningShown) {
      storageWarningShown = true;
      setStatus(statusText);
    }
  }
}

function saveBodyShapeProfiles() {
  bodyShapeProfiles[speciesId] = bodyShapeProfile;
  try {
    localStorage.setItem(BODY_SHAPE_STORAGE_KEY, JSON.stringify(bodyShapeProfiles));
  } catch {
    setStatus("Не удалось сохранить профиль формы тела.");
  }
}

function renderBodyShapeControls() {
  if (!els.bodyShapeControls) return;
  els.bodyShapeControls.replaceChildren();
  for (const definition of BODY_SHAPE_PARAMETERS) {
    const field = document.createElement("label");
    field.className = "field body-shape-field";
    const heading = document.createElement("span");
    heading.className = "body-shape-heading";
    const name = document.createElement("span");
    name.textContent = definition.label;
    const value = document.createElement("output");
    value.textContent = bodyShapeProfile.parameters[definition.id].toFixed(2);
    heading.append(name, value);
    const input = document.createElement("input");
    input.type = "range";
    input.min = String(definition.min);
    input.max = String(definition.max);
    input.step = "0.01";
    input.value = String(bodyShapeProfile.parameters[definition.id]);
    input.setAttribute("aria-label", definition.label);
    input.addEventListener("input", () => {
      const nextValue = Number(input.value);
      bodyShapeProfile.parameters[definition.id] = nextValue;
      value.textContent = nextValue.toFixed(2);
      saveBodyShapeProfiles();
      paint();
    });
    field.append(heading, input);
    els.bodyShapeControls.appendChild(field);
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
  bodyShapeProfile = bodyShapeProfiles[speciesId] ?? createDefaultBodyShapeProfile(speciesId);
  dragAdapter = createLegacyAnatomyDragAdapter(species);
  presetId = preset.id;
  basePose = clonePose(preset.pose);
  rotX = 0;
  rotY = 0;
  rotZ = 0;
  pose = basePose;
  lengths = restLengths(spec, preset.pose);
  setStatus(spec.blurb);
  active = null;
  resetAnatomyWorkspace();
  restoreAnatomyWorkspace();
  renderSpecies();
  renderPresets();
  renderBodyShapeControls();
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


function resetAnatomyWorkspace() {
  const converted = convertLegacySpecies(species);
  if (!converted.valid) {
    anatomyWorkspace = null;
    anatomySelectedJointId = null;
    if (els.anatomyStatus) {
      els.anatomyStatus.textContent = "Не удалось подготовить анатомию: " +
        converted.errors.map((error) => error.message).join("; ");
    }
    renderAnatomyEditor();
    return;
  }
  anatomyWorkspace = createAnatomyWorkspace({
    anatomy: converted.anatomy,
    poses: converted.poses,
    visualProfiles: converted.visualProfiles,
  });
  anatomySelectedJointId = converted.anatomy.joints[0]?.id ?? null;
  renderAnatomyEditor();
}

function anatomyProjectKey() {
  // The editor currently resets its draft when the built-in species changes.
  // Keep one hidden autosave slot per built-in species; this is not a project library UI.
  return `anatomy:${speciesId}`;
}

async function restoreAnatomyWorkspace() {
  const generation = ++anatomyPersistenceGeneration;
  anatomySaveSequence += 1;
  const projectId = anatomyProjectKey();
  anatomyProjectId = projectId;
  anatomyPersistenceState = "loading";
  if (els.anatomyEditorPanel) els.anatomyEditorPanel.inert = true;
  setAnatomyStatus("Проверка локального проекта…");

  const result = await projectStorage.load(projectId);
  if (generation !== anatomyPersistenceGeneration || projectId !== anatomyProjectKey()) return;

  if (result.status === "loaded") {
    try {
      const restoredWorkspace = createAnatomyWorkspace(result.envelope.bundle);
      anatomyWorkspace = restoredWorkspace;
      anatomySelectedJointId = result.envelope.bundle.anatomy.joints[0]?.id ?? null;
      pendingAnatomyRemovalId = null;
      anatomyPersistenceState = "ready";
      setAnatomyStatus(`Локальный проект «${result.envelope.bundle.anatomy.label}» восстановлен.`);
    } catch (error) {
      anatomyPersistenceState = "blocked";
      setAnatomyStatus(`Локальный проект не восстановлен и не будет перезаписан: ${error.message}`, true);
    }
  } else if (result.status === "empty") {
    anatomyPersistenceState = "ready";
    setAnatomyStatus("Локального проекта пока нет. Изменения конструктора будут сохраняться автоматически.");
  } else if (result.status === "blocked") {
    anatomyPersistenceState = "blocked";
    const detail = result.errors?.[0]?.message ?? "неизвестная ошибка проверки";
    setAnatomyStatus(`Сохранение найдено, но его формат или данные не поддерживаются (${detail}). Оно защищено от перезаписи; экспортируйте текущую копию или импортируйте проверенный проект.`, true);
  } else {
    anatomyPersistenceState = "unavailable";
    setAnatomyStatus(`Локальное хранилище недоступно: ${result.error ?? "ошибка IndexedDB"}. Редактор продолжит работу в памяти; используйте JSON-экспорт.`, true);
  }

  renderAnatomyEditor();
  if (els.anatomyEditorPanel) els.anatomyEditorPanel.inert = false;
}

async function persistAnatomyWorkspace(successMessage, options = {}) {
  const bundle = anatomyBundle();
  if (!bundle || !anatomyProjectId) return;
  if (anatomyPersistenceState === "loading") return;
  if (anatomyPersistenceState === "unavailable") {
    setAnatomyStatus(`${successMessage} Не сохранено: IndexedDB недоступна. Экспортируйте AnatomyBundle JSON.`, true);
    return;
  }
  if (anatomyPersistenceState === "blocked" && options.allowReplaceInvalid !== true) {
    setAnatomyStatus(`${successMessage} Автосохранение заблокировано, чтобы не затереть неподдерживаемое сохранение. Сначала экспортируйте или импортируйте проверенный JSON.`, true);
    return;
  }

  const sequence = ++anatomySaveSequence;
  const projectId = anatomyProjectId;
  setAnatomyStatus(`${successMessage} Сохранение…`);
  const result = await projectStorage.save(projectId, bundle, {
    allowReplaceInvalid: options.allowReplaceInvalid === true,
  });
  if (sequence !== anatomySaveSequence || projectId !== anatomyProjectId) return;

  if (result.status === "saved") {
    anatomyPersistenceState = "ready";
    setAnatomyStatus(`${successMessage} Локально сохранено.`);
  } else if (result.status === "blocked") {
    anatomyPersistenceState = "blocked";
    setAnatomyStatus(`${successMessage} Сохранение защищено от перезаписи. Экспортируйте данные и проверьте формат.`, true);
  } else {
    setAnatomyStatus(`${successMessage} Не удалось сохранить локально: ${result.error ?? result.errors?.[0]?.message ?? result.status}. Изменения пока находятся в памяти; экспортируйте JSON.`, true);
  }
}

function anatomyBundle() {
  return anatomyWorkspace?.getBundle() ?? null;
}

function anatomyJointParent(bundle, jointId) {
  return bundle?.anatomy.segments.find((segment) => segment.toJointId === jointId)?.fromJointId ?? null;
}

function updateAnatomyHistoryUI() {
  if (!anatomyWorkspace) {
    els.anatomyUndo.disabled = true;
    els.anatomyRedo.disabled = true;
    return;
  }
  els.anatomyUndo.disabled = !anatomyWorkspace.canUndo;
  els.anatomyRedo.disabled = !anatomyWorkspace.canRedo;
  els.anatomyUndo.textContent = anatomyWorkspace.canUndo
    ? `↶ Отменить (${anatomyWorkspace.undoCount})`
    : "↶ Отменить";
  els.anatomyRedo.textContent = anatomyWorkspace.canRedo
    ? `↷ Повторить (${anatomyWorkspace.redoCount})`
    : "↷ Повторить";
}

const SVG_NS = "http://www.w3.org/2000/svg";

function svgNode(name, attributes = {}) {
  const node = document.createElementNS(SVG_NS, name);
  for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, String(value));
  return node;
}

function renderAnatomyPreview(bundle) {
  const svg = els.anatomyPreview;
  if (!svg || !els.anatomyPreviewInfo) return;
  svg.replaceChildren();
  if (!bundle) {
    els.anatomyPreviewInfo.textContent = "Предпросмотр недоступен: рабочая анатомия не подготовлена.";
    return;
  }
  const referencePose = bundle.poses.find((pose) => pose.id === bundle.anatomy.referencePoseId);
  if (!referencePose) {
    els.anatomyPreviewInfo.textContent = "Опорная поза не найдена.";
    return;
  }
  els.anatomyPreviewInfo.textContent =
    `Опорная поза: ${referencePose.label}. XY-проекция. Применены профили AnatomyBundle; Z не отображается.`;

  const profiles = {
    joints: new Map(bundle.visualProfiles.joints.map((profile) => [profile.id, profile])),
    segments: new Map(bundle.visualProfiles.segments.map((profile) => [profile.id, profile])),
    surfaces: new Map(bundle.visualProfiles.surfaces.map((profile) => [profile.id, profile])),
  };
  const group = svgNode("g", { transform: "translate(0 1) scale(1 -1)" });
  const defs = svgNode("defs");
  bundle.anatomy.segments.forEach((segment, index) => {
    const profile = segment.visualProfileId ? profiles.segments.get(segment.visualProfileId) : null;
    if (!profile) return;
    const from = referencePose.jointPositions[segment.fromJointId];
    const to = referencePose.jointPositions[segment.toJointId];
    const gradient = svgNode("linearGradient", {
      id: `anatomy-segment-gradient-${index}`,
      gradientUnits: "userSpaceOnUse",
      x1: from.x, y1: from.y, x2: to.x, y2: to.y,
    });
    gradient.appendChild(svgNode("stop", { offset: "0%", "stop-color": profile.colorStart }));
    gradient.appendChild(svgNode("stop", { offset: "100%", "stop-color": profile.colorEnd }));
    defs.appendChild(gradient);
  });
  svg.appendChild(defs);

  for (const surface of bundle.anatomy.surfaces) {
    const profile = surface.visualProfileId ? profiles.surfaces.get(surface.visualProfileId) : null;
    const points = surface.anchorJointIds.map((jointId) => {
      const point = referencePose.jointPositions[jointId];
      return `${point.x},${point.y}`;
    }).join(" ");
    const shape = svgNode(surface.closed ? "polygon" : "polyline", {
      points,
      "data-surface-id": surface.id,
      "data-anchor-order": surface.anchorJointIds.join("|"),
      fill: surface.closed ? (profile?.fill ?? "rgba(124,92,255,0.16)") : "none",
      stroke: profile?.stroke ?? "#9a82ff",
      "stroke-width": profile ? Math.max(profile.strokeWidthScale, profile.minimumStrokeWidth / (svg.clientWidth || 768)) : 0.004,
      "stroke-linejoin": "round",
      "stroke-linecap": "round",
    });
    const title = svgNode("title");
    title.textContent = `${surface.id}: ${surface.anchorJointIds.join(" → ")}`;
    shape.appendChild(title);
    group.appendChild(shape);
  }

  bundle.anatomy.segments.forEach((segment, index) => {
    const from = referencePose.jointPositions[segment.fromJointId];
    const to = referencePose.jointPositions[segment.toJointId];
    const profile = segment.visualProfileId ? profiles.segments.get(segment.visualProfileId) : null;
    group.appendChild(svgNode("line", {
      x1: from.x, y1: from.y, x2: to.x, y2: to.y,
      "data-segment-id": segment.id,
      stroke: profile ? `url(#anatomy-segment-gradient-${index})` : "#9ba3b4",
      "stroke-width": profile ? profile.thickness * 2 : 0.004,
      "stroke-linecap": "round",
    }));
  });

  const rootId = bundle.anatomy.joints.find((joint) =>
    !bundle.anatomy.segments.some((segment) => segment.toJointId === joint.id)
  )?.id;
  for (const joint of bundle.anatomy.joints) {
    const point = referencePose.jointPositions[joint.id];
    const profile = joint.visualProfileId ? profiles.joints.get(joint.visualProfileId) : null;
    const circle = svgNode("circle", {
      cx: point.x,
      cy: point.y,
      r: profile ? profile.radius * profile.radiusScale : (joint.id === rootId ? 0.012 : 0.008),
      "data-joint-id": joint.id,
      fill: profile?.color ?? (joint.id === rootId ? "#f0d78a" : "#f0f0f2"),
      stroke: "#282832",
      "stroke-width": "0.003",
    });
    const title = svgNode("title");
    title.textContent = `${joint.label} · ${joint.id}`;
    circle.appendChild(title);
    group.appendChild(circle);
  }
  svg.appendChild(group);
}

function renderAnatomyEditor() {
  const bundle = anatomyBundle();
  const select = els.anatomyJointSelect;
  if (!select) return;
  select.replaceChildren();
  if (!bundle) {
    renderAnatomyPreview(null);
    select.disabled = true;
    els.anatomySaveJoint.disabled = true;
    els.anatomyPoseX.disabled = true;
    els.anatomyPoseY.disabled = true;
    els.anatomyPoseZ.disabled = true;
    els.anatomySavePosePoint.disabled = true;
    els.anatomySegmentGeometryLength.textContent = "Геометрическая длина недоступна.";
    els.anatomyRemoveJoint.disabled = true;
    els.anatomyAddButton.disabled = true;
    updateAnatomyHistoryUI();
    return;
  }

  select.disabled = false;
  const joints = bundle.anatomy.joints;
  if (!joints.some((joint) => joint.id === anatomySelectedJointId)) {
    anatomySelectedJointId = joints[0]?.id ?? null;
  }
  for (const joint of joints) {
    const option = document.createElement("option");
    const parentId = anatomyJointParent(bundle, joint.id);
    option.value = joint.id;
    option.textContent = parentId
      ? `${joint.label} · ${joint.id} ← ${parentId}`
      : `${joint.label} · ${joint.id} (корень)`;
    option.selected = joint.id === anatomySelectedJointId;
    select.appendChild(option);
  }
  const selected = joints.find((joint) => joint.id === anatomySelectedJointId);
  els.anatomyJointLabel.value = selected?.label ?? "";
  els.anatomyJointRole.value = selected?.role ?? "";
  els.anatomyJointSide.value = selected?.side ?? "center";
  const referencePose = bundle.poses.find((pose) => pose.id === bundle.anatomy.referencePoseId);
  const referencePoint = referencePose?.jointPositions[selected?.id];
  els.anatomyReferencePoseInfo.textContent = referencePose
    ? `Опорная поза: ${referencePose.label} (${referencePose.id}). Изменение затронет только эту позу.`
    : "Опорная поза не найдена.";
  els.anatomyPoseX.value = referencePoint ? String(referencePoint.x) : "";
  els.anatomyPoseY.value = referencePoint ? String(referencePoint.y) : "";
  els.anatomyPoseZ.value = referencePoint?.z === undefined ? "" : String(referencePoint.z);
  els.anatomyPoseX.disabled = !referencePoint;
  els.anatomyPoseY.disabled = !referencePoint;
  els.anatomyPoseZ.disabled = !referencePoint;
  els.anatomySavePosePoint.disabled = !referencePoint;
  els.anatomyJointProfile.replaceChildren();
  const noJointProfile = document.createElement("option");
  noJointProfile.value = "";
  noJointProfile.textContent = "Без профиля";
  els.anatomyJointProfile.appendChild(noJointProfile);
  for (const profile of bundle.visualProfiles.joints) {
    const option = document.createElement("option");
    option.value = profile.id;
    option.textContent = profile.id;
    els.anatomyJointProfile.appendChild(option);
  }
  els.anatomyJointProfile.value = selected?.visualProfileId ?? "";
  els.anatomyJointProfile.disabled = !selected;
  els.anatomySaveJoint.disabled = !selected;
  const oldParentId = selected ? anatomyJointParent(bundle, selected.id) : null;
  const subtree = new Set();
  if (selected) {
    const children = new Map(joints.map((joint) => [joint.id, []]));
    for (const segment of bundle.anatomy.segments) children.get(segment.fromJointId)?.push(segment.toJointId);
    const stack = [selected.id];
    while (stack.length) {
      const current = stack.pop();
      if (subtree.has(current)) continue;
      subtree.add(current);
      stack.push(...(children.get(current) ?? []));
    }
  }
  const requestedParentId = els.anatomyReparentParent.value;
  els.anatomyReparentParent.replaceChildren();
  for (const joint of joints) {
    const option = document.createElement("option");
    option.value = joint.id;
    option.textContent = `${joint.label} · ${joint.id}`;
    option.disabled = subtree.has(joint.id) || joint.id === oldParentId;
    option.selected = joint.id === requestedParentId;
    els.anatomyReparentParent.appendChild(option);
  }
  const eligibleParents = [...els.anatomyReparentParent.options].filter((option) => !option.disabled);
  if (eligibleParents.length && !eligibleParents.some((option) => option.value === els.anatomyReparentParent.value)) {
    els.anatomyReparentParent.value = eligibleParents[0].value;
  }
  els.anatomyReparentContext.textContent = selected
    ? oldParentId
      ? `Переносится «${selected.label}» и всё поддерево; старый родитель: ${oldParentId}. Координаты во всех позах останутся прежними.`
      : "Корневой сустав переносить нельзя."
    : "Нет выбранного сустава.";
  els.anatomyReparentParent.disabled = !oldParentId || eligibleParents.length === 0;
  els.anatomyReparentSegmentId.disabled = !oldParentId;
  els.anatomyReparentSegmentRole.disabled = !oldParentId;
  els.anatomyReparentAddConstraint.disabled = !oldParentId;
  const addConstraint = els.anatomyReparentAddConstraint.checked && Boolean(oldParentId);
  els.anatomyReparentMin.disabled = !addConstraint;
  els.anatomyReparentMax.disabled = !addConstraint;
  els.anatomyReparentButton.disabled = !oldParentId || eligibleParents.length === 0;
  els.anatomyRemoveJoint.disabled = !selected || !oldParentId;
  els.anatomyRemoveJoint.textContent = pendingAnatomyRemovalId === selected?.id
    ? "Подтвердить удаление"
    : "Удалить поддерево";

  els.anatomyAddParent.replaceChildren();
  for (const joint of joints) {
    const option = document.createElement("option");
    option.value = joint.id;
    option.textContent = `${joint.label} · ${joint.id}`;
    els.anatomyAddParent.appendChild(option);
  }
  if (anatomySelectedJointId) els.anatomyAddParent.value = anatomySelectedJointId;

  if (!bundle.anatomy.segments.some((segment) => segment.id === anatomySelectedSegmentId)) {
    anatomySelectedSegmentId = bundle.anatomy.segments[0]?.id ?? null;
  }
  els.anatomySegmentSelect.replaceChildren();
  for (const segment of bundle.anatomy.segments) {
    const from = joints.find((joint) => joint.id === segment.fromJointId);
    const to = joints.find((joint) => joint.id === segment.toJointId);
    const option = document.createElement("option");
    option.value = segment.id;
    option.textContent = `${from?.label ?? segment.fromJointId} → ${to?.label ?? segment.toJointId} · ${segment.id}`;
    option.selected = segment.id === anatomySelectedSegmentId;
    els.anatomySegmentSelect.appendChild(option);
  }
  const selectedSegment = bundle.anatomy.segments.find((segment) => segment.id === anatomySelectedSegmentId);
  if (selectedSegment && referencePose) {
    const geometricLength = calculateSegmentGeometryLength(referencePose, selectedSegment);
    els.anatomySegmentGeometryLength.textContent = geometricLength === null
      ? "Геометрическая длина недоступна: некорректные координаты."
      : `Геометрическая длина в опорной позе (3D): ${Number(geometricLength.toFixed(6))}`;
  } else {
    els.anatomySegmentGeometryLength.textContent = "Геометрическая длина недоступна.";
  }
  els.anatomySegmentRole.value = selectedSegment?.role ?? "";
  els.anatomySegmentLength.value = selectedSegment?.length ?? "";
  els.anatomySegmentProfile.replaceChildren();
  const noSegmentProfile = document.createElement("option");
  noSegmentProfile.value = "";
  noSegmentProfile.textContent = "Без профиля";
  els.anatomySegmentProfile.appendChild(noSegmentProfile);
  for (const profile of bundle.visualProfiles.segments) {
    const option = document.createElement("option");
    option.value = profile.id;
    option.textContent = profile.id;
    els.anatomySegmentProfile.appendChild(option);
  }
  els.anatomySegmentProfile.value = selectedSegment?.visualProfileId ?? "";
  els.anatomySegmentProfile.disabled = !selectedSegment;
  els.anatomySegmentRole.disabled = !selectedSegment;
  els.anatomySegmentLength.disabled = !selectedSegment;
  els.anatomySaveSegment.disabled = !selectedSegment;

  const incoming = selectedSegment
    ? bundle.anatomy.segments.find((segment) => segment.toJointId === selectedSegment.fromJointId)
    : null;
  const constraint = selectedSegment
    ? bundle.anatomy.constraints.find((item) => item.outgoingSegmentId === selectedSegment.id)
    : null;
  els.anatomyConstraintContext.textContent = selectedSegment
    ? incoming
      ? `Ветвь: ${incoming.id} → ${selectedSegment.fromJointId} → ${selectedSegment.id}`
      : `У сегмента ${selectedSegment.id} нет входящей ветви у pivot; ограничение не применяется.`
    : "Нет выбранного сегмента.";
  els.anatomyConstraintType.value = constraint?.type ?? "hinge";
  els.anatomyConstraintMin.value = constraint?.minAngle ?? -30;
  els.anatomyConstraintMax.value = constraint?.maxAngle ?? 120;
  const angular = els.anatomyConstraintType.value === "hinge";
  els.anatomyConstraintMin.disabled = !angular || !incoming;
  els.anatomyConstraintMax.disabled = !angular || !incoming;
  els.anatomyConstraintType.disabled = !incoming;
  els.anatomySaveConstraint.disabled = !incoming;
  els.anatomySaveConstraint.textContent = constraint ? "Сохранить ограничение" : "Добавить ограничение";
  els.anatomyRemoveConstraint.disabled = !constraint;
  els.anatomyConstraintContext.dataset.constraintId = constraint?.id ?? "";

  const surfaces = bundle.anatomy.surfaces;
  if (anatomySelectedSurfaceId && !surfaces.some((surface) => surface.id === anatomySelectedSurfaceId)) {
    anatomySelectedSurfaceId = null;
  }
  els.anatomySurfaceSelect.replaceChildren();
  const newSurfaceOption = document.createElement("option");
  newSurfaceOption.value = "";
  newSurfaceOption.textContent = "Новая поверхность";
  newSurfaceOption.selected = !anatomySelectedSurfaceId;
  els.anatomySurfaceSelect.appendChild(newSurfaceOption);
  for (const surface of surfaces) {
    const option = document.createElement("option");
    option.value = surface.id;
    option.textContent = `${surface.id} · ${surface.anchorJointIds.length} anchors`;
    option.selected = surface.id === anatomySelectedSurfaceId;
    els.anatomySurfaceSelect.appendChild(option);
  }
  const selectedSurface = surfaces.find((surface) => surface.id === anatomySelectedSurfaceId);
  els.anatomySurfaceId.value = selectedSurface?.id ?? "";
  els.anatomySurfaceType.value = selectedSurface?.type ?? "polygon";
  els.anatomySurfaceAnchors.value = selectedSurface?.anchorJointIds.join("\n") ?? "";
  els.anatomySurfaceClosed.checked = selectedSurface?.closed ?? true;
  els.anatomySurfaceProfile.replaceChildren();
  const noProfile = document.createElement("option");
  noProfile.value = "";
  noProfile.textContent = "Без профиля";
  els.anatomySurfaceProfile.appendChild(noProfile);
  for (const profile of bundle.visualProfiles.surfaces) {
    const option = document.createElement("option");
    option.value = profile.id;
    option.textContent = profile.id;
    els.anatomySurfaceProfile.appendChild(option);
  }
  els.anatomySurfaceProfile.value = selectedSurface?.visualProfileId ?? "";
  els.anatomySurfaceId.disabled = Boolean(selectedSurface);
  els.anatomySurfaceType.disabled = !bundle;
  els.anatomySurfaceAnchors.disabled = !bundle;
  els.anatomySurfaceClosed.disabled = !bundle;
  els.anatomySurfaceProfile.disabled = !bundle;
  els.anatomySurfaceAdd.disabled = false;
  els.anatomySurfaceSave.disabled = !selectedSurface;
  els.anatomySurfaceRemove.disabled = !selectedSurface;
  els.anatomySurfaceSave.textContent = selectedSurface ? "Сохранить выбранную" : "Сохранить выбранную";

  const profileType = els.anatomyVisualProfileType.value || "joints";
  const profileCollection = bundle.visualProfiles[profileType] ?? [];
  if (anatomySelectedVisualProfileId && !profileCollection.some((profile) => profile.id === anatomySelectedVisualProfileId)) {
    anatomySelectedVisualProfileId = null;
  }
  els.anatomyVisualProfileSelect.replaceChildren();
  const newProfileOption = document.createElement("option");
  newProfileOption.value = "";
  newProfileOption.textContent = "Новый профиль";
  newProfileOption.selected = !anatomySelectedVisualProfileId;
  els.anatomyVisualProfileSelect.appendChild(newProfileOption);
  for (const profile of profileCollection) {
    const option = document.createElement("option");
    option.value = profile.id;
    option.textContent = profile.id;
    option.selected = profile.id === anatomySelectedVisualProfileId;
    els.anatomyVisualProfileSelect.appendChild(option);
  }
  const profileDefaults = {
    joints: { kind: "head", radius: 0.02, radiusScale: 1, color: "#c9957a" },
    segments: { kind: "arm", thickness: 0.01, colorStart: "#f0cbb8", colorEnd: "#c4927c" },
    surfaces: { fill: "rgba(150, 130, 200, 0.35)", stroke: "rgba(210, 200, 240, 0.7)", strokeWidthScale: 0.003, minimumStrokeWidth: 1 },
  };
  const selectedVisualProfile = profileCollection.find((profile) => profile.id === anatomySelectedVisualProfileId);
  els.anatomyVisualProfileId.value = selectedVisualProfile?.id ?? "";
  els.anatomyVisualProfileId.disabled = Boolean(selectedVisualProfile);
  const visualFields = {
    kind: els.anatomyVisualKind,
    radius: els.anatomyVisualRadius,
    radiusScale: els.anatomyVisualRadiusScale,
    color: els.anatomyVisualColor,
    thickness: els.anatomyVisualThickness,
    colorStart: els.anatomyVisualColorStart,
    colorEnd: els.anatomyVisualColorEnd,
    fill: els.anatomyVisualFill,
    stroke: els.anatomyVisualStroke,
    strokeWidthScale: els.anatomyVisualStrokeWidthScale,
    minimumStrokeWidth: els.anatomyVisualMinimumStrokeWidth,
  };
  const fieldsByType = {
    joints: ["kind", "radius", "radiusScale", "color"],
    segments: ["kind", "thickness", "colorStart", "colorEnd"],
    surfaces: ["fill", "stroke", "strokeWidthScale", "minimumStrokeWidth"],
  };
  for (const [field, input] of Object.entries(visualFields)) {
    const visible = fieldsByType[profileType].includes(field);
    input.closest("[data-visual-field]").hidden = !visible;
    input.disabled = !visible;
    const value = selectedVisualProfile?.[field] ?? profileDefaults[profileType][field];
    input.value = value === undefined ? "" : String(value);
  }
  els.anatomyVisualProfileAdd.disabled = false;
  els.anatomyVisualProfileSave.disabled = !selectedVisualProfile;
  els.anatomyVisualProfileRemove.disabled = !selectedVisualProfile;

  const symmetryPairs = bundle.anatomy.symmetryPairs;
  const pairKey = (pair) => JSON.stringify([pair.aJointId, pair.bJointId]);
  if (!symmetryPairs.some((pair) => pairKey(pair) === anatomySelectedSymmetryPairKey)) {
    anatomySelectedSymmetryPairKey = symmetryPairs[0] ? pairKey(symmetryPairs[0]) : null;
  }
  els.anatomySymmetrySelect.replaceChildren();
  for (const pair of symmetryPairs) {
    const option = document.createElement("option");
    option.value = pairKey(pair);
    option.textContent = `${pair.aJointId} ↔ ${pair.bJointId}`;
    option.selected = option.value === anatomySelectedSymmetryPairKey;
    els.anatomySymmetrySelect.appendChild(option);
  }
  const selectedPair = symmetryPairs.find((pair) => pairKey(pair) === anatomySelectedSymmetryPairKey);
  for (const selectEl of [els.anatomySymmetryA, els.anatomySymmetryB]) {
    const requested = selectEl.value;
    selectEl.replaceChildren();
    for (const joint of joints) {
      const option = document.createElement("option");
      option.value = joint.id;
      option.textContent = `${joint.label} · ${joint.id}`;
      selectEl.appendChild(option);
    }
    if (requested && joints.some((joint) => joint.id === requested)) selectEl.value = requested;
  }
  if (selectedPair) {
    els.anatomySymmetryA.value = selectedPair.aJointId;
    els.anatomySymmetryB.value = selectedPair.bJointId;
  } else {
    if (anatomySelectedJointId) els.anatomySymmetryA.value = anatomySelectedJointId;
    const otherJoint = joints.find((joint) => joint.id !== els.anatomySymmetryA.value);
    if (otherJoint && els.anatomySymmetryB.value === els.anatomySymmetryA.value) {
      els.anatomySymmetryB.value = otherJoint.id;
    }
  }
  els.anatomySymmetryAdd.disabled = joints.length < 2;
  els.anatomySymmetrySave.disabled = !selectedPair;
  els.anatomySymmetryRemove.disabled = !selectedPair;

  els.anatomyAddButton.disabled = false;
  renderAnatomyPreview(bundle);
  updateAnatomyHistoryUI();
}

function setAnatomyStatus(message, isError = false) {
  els.anatomyStatus.textContent = message;
  els.anatomyStatus.dataset.state = isError ? "error" : "ok";
}

function applyAnatomyEdit(operation, successMessage) {
  if (!anatomyWorkspace) return false;
  const result = anatomyWorkspace.apply(operation);
  if (!result.valid) {
    setAnatomyStatus(result.errors.map((error) => error.message).join(" "), true);
    return false;
  }
  if (result.recorded) {
    renderAnatomyEditor();
    persistAnatomyWorkspace(successMessage);
  } else {
    setAnatomyStatus("Изменений нет.");
    renderAnatomyEditor();
  }
  return true;
}

function visualProfileFromForm(profileType, current = {}) {
  const definition = { ...current, id: current.id ?? els.anatomyVisualProfileId.value.trim() };
  const fieldsByType = {
    joints: ["kind", "radius", "radiusScale", "color"],
    segments: ["kind", "thickness", "colorStart", "colorEnd"],
    surfaces: ["fill", "stroke", "strokeWidthScale", "minimumStrokeWidth"],
  };
  const fieldInputs = {
    kind: els.anatomyVisualKind,
    radius: els.anatomyVisualRadius,
    radiusScale: els.anatomyVisualRadiusScale,
    color: els.anatomyVisualColor,
    thickness: els.anatomyVisualThickness,
    colorStart: els.anatomyVisualColorStart,
    colorEnd: els.anatomyVisualColorEnd,
    fill: els.anatomyVisualFill,
    stroke: els.anatomyVisualStroke,
    strokeWidthScale: els.anatomyVisualStrokeWidthScale,
    minimumStrokeWidth: els.anatomyVisualMinimumStrokeWidth,
  };
  for (const field of fieldsByType[profileType]) {
    const raw = fieldInputs[field].value.trim();
    definition[field] = field === "kind" || field === "color" || field === "colorStart" ||
      field === "colorEnd" || field === "fill" || field === "stroke"
      ? raw
      : Number(raw);
  }
  return definition;
}

function addAnatomyVisualProfile() {
  const profileType = els.anatomyVisualProfileType.value;
  const id = els.anatomyVisualProfileId.value.trim();
  if (!id) {
    setAnatomyStatus("Укажи стабильный ID визуального профиля.", true);
    return;
  }
  const profile = visualProfileFromForm(profileType, { id });
  const added = applyAnatomyEdit({
    type: "add-visual-profile",
    profileType,
    definition: profile,
  }, "Визуальный профиль добавлен.");
  if (added) {
    anatomySelectedVisualProfileId = id;
    renderAnatomyEditor();
  }
}

function saveSelectedAnatomyVisualProfile() {
  const profileType = els.anatomyVisualProfileType.value;
  const current = anatomyBundle()?.visualProfiles[profileType].find((profile) =>
    profile.id === anatomySelectedVisualProfileId
  );
  if (!current) return;
  applyAnatomyEdit({
    type: "update-visual-profile",
    profileType,
    definitionId: current.id,
    definition: visualProfileFromForm(profileType, current),
  }, "Визуальный профиль сохранён.");
}

function removeSelectedAnatomyVisualProfile() {
  const profileType = els.anatomyVisualProfileType.value;
  const collection = anatomyBundle()?.visualProfiles[profileType] ?? [];
  const index = collection.findIndex((profile) => profile.id === anatomySelectedVisualProfileId);
  if (index < 0) return;
  const nextId = collection[index + 1]?.id ?? collection[index - 1]?.id ?? null;
  const removed = applyAnatomyEdit({
    type: "remove-visual-profile",
    profileType,
    definitionId: collection[index].id,
  }, "Визуальный профиль удалён.");
  if (removed) {
    anatomySelectedVisualProfileId = nextId;
    renderAnatomyEditor();
  }
}

function parseSurfaceAnchors() {
  return els.anatomySurfaceAnchors.value
    .split(/\r?\n/)
    .map((id) => id.trim())
    .filter(Boolean);
}

function surfaceDefinitionFromForm(current = {}) {
  const definition = {
    ...current,
    id: current.id ?? els.anatomySurfaceId.value.trim(),
    type: els.anatomySurfaceType.value,
    anchorJointIds: parseSurfaceAnchors(),
    closed: els.anatomySurfaceClosed.checked,
  };
  if (els.anatomySurfaceProfile.value) {
    definition.visualProfileId = els.anatomySurfaceProfile.value;
  } else {
    delete definition.visualProfileId;
  }
  return definition;
}

function addAnatomySurface() {
  const id = els.anatomySurfaceId.value.trim();
  if (!id) {
    setAnatomyStatus("Укажи стабильный ID поверхности.", true);
    return;
  }
  anatomySelectedSurfaceId = id;
  applyAnatomyEdit({
    type: "add-surface",
    definition: surfaceDefinitionFromForm({ id }),
  }, "Поверхность добавлена.");
}

function saveSelectedAnatomySurface() {
  const current = anatomyBundle()?.anatomy.surfaces.find((surface) => surface.id === anatomySelectedSurfaceId);
  if (!current) return;
  applyAnatomyEdit({
    type: "update-surface",
    definitionId: current.id,
    definition: surfaceDefinitionFromForm(current),
  }, "Поверхность сохранена.");
}

function removeSelectedAnatomySurface() {
  if (!anatomySelectedSurfaceId) return;
  const id = anatomySelectedSurfaceId;
  const bundle = anatomyBundle();
  const index = bundle.anatomy.surfaces.findIndex((surface) => surface.id === id);
  anatomySelectedSurfaceId = bundle.anatomy.surfaces[index + 1]?.id ??
    bundle.anatomy.surfaces[index - 1]?.id ?? null;
  applyAnatomyEdit({
    type: "remove-surface",
    definitionId: id,
  }, "Поверхность удалена. Остальные анатомические данные не изменены.");
}

function addAnatomySymmetryPair() {
  applyAnatomyEdit({
    type: "add-symmetry-pair",
    definition: {
      aJointId: els.anatomySymmetryA.value,
      bJointId: els.anatomySymmetryB.value,
    },
  }, "Пара симметрии добавлена.");
}

function saveSelectedAnatomySymmetryPair() {
  const bundle = anatomyBundle();
  const previous = bundle?.anatomy.symmetryPairs.find((pair) =>
    JSON.stringify([pair.aJointId, pair.bJointId]) === anatomySelectedSymmetryPairKey
  );
  if (!previous) return;
  const definition = {
    ...previous,
    aJointId: els.anatomySymmetryA.value,
    bJointId: els.anatomySymmetryB.value,
  };
  anatomySelectedSymmetryPairKey = JSON.stringify([definition.aJointId, definition.bJointId]);
  applyAnatomyEdit({
    type: "update-symmetry-pair",
    previous,
    definition,
  }, "Пара симметрии изменена.");
}

function removeSelectedAnatomySymmetryPair() {
  const bundle = anatomyBundle();
  const pair = bundle?.anatomy.symmetryPairs.find((item) =>
    JSON.stringify([item.aJointId, item.bJointId]) === anatomySelectedSymmetryPairKey
  );
  if (!pair) return;
  anatomySelectedSymmetryPairKey = null;
  applyAnatomyEdit({
    type: "remove-symmetry-pair",
    aJointId: pair.aJointId,
    bJointId: pair.bJointId,
  }, "Пара симметрии удалена.");
}

function saveSelectedAnatomyJoint() {
  const bundle = anatomyBundle();
  const current = bundle?.anatomy.joints.find((joint) => joint.id === anatomySelectedJointId);
  if (!current) return;
  const definition = { ...current, label: els.anatomyJointLabel.value.trim() };
  const role = els.anatomyJointRole.value.trim();
  if (role) definition.role = role;
  else delete definition.role;
  definition.side = els.anatomyJointSide.value;
  if (els.anatomyJointProfile.value) definition.visualProfileId = els.anatomyJointProfile.value;
  else delete definition.visualProfileId;
  applyAnatomyEdit(
    { type: "update-joint", jointId: current.id, definition },
    "Параметры сустава обновлены.",
  );
}

function saveSelectedAnatomyPosePoint() {
  const bundle = anatomyBundle();
  const referencePose = bundle?.poses.find((pose) => pose.id === bundle.anatomy.referencePoseId);
  const current = referencePose?.jointPositions[anatomySelectedJointId];
  if (!current) return;
  const xRaw = els.anatomyPoseX.value.trim();
  const yRaw = els.anatomyPoseY.value.trim();
  const zRaw = els.anatomyPoseZ.value.trim();
  if (!xRaw || !yRaw || !Number.isFinite(Number(xRaw)) || !Number.isFinite(Number(yRaw))) {
    setAnatomyStatus("Координаты X и Y должны быть конечными числами.", true);
    return;
  }
  const point = { x: Number(xRaw), y: Number(yRaw) };
  if (zRaw) {
    if (!Number.isFinite(Number(zRaw))) {
      setAnatomyStatus("Координата Z должна быть конечным числом.", true);
      return;
    }
    point.z = Number(zRaw);
  }
  applyAnatomyEdit({
    type: "update-pose",
    poseId: referencePose.id,
    jointPositions: { [anatomySelectedJointId]: point },
  }, "Координаты сустава в опорной позе сохранены.");
}

function reparentSelectedAnatomySubtree() {
  const bundle = anatomyBundle();
  const joint = bundle?.anatomy.joints.find((item) => item.id === anatomySelectedJointId);
  if (!joint) return;
  const oldSegment = bundle.anatomy.segments.find((item) => item.toJointId === joint.id);
  if (!oldSegment) {
    setAnatomyStatus("Корневой сустав переносить нельзя.", true);
    return;
  }
  const newParentJointId = els.anatomyReparentParent.value;
  const segmentId = els.anatomyReparentSegmentId.value.trim();
  if (!newParentJointId || !/^[A-Za-z][A-Za-z0-9:_-]*$/.test(segmentId)) {
    setAnatomyStatus("Укажи нового родителя и уникальный ID новой связи.", true);
    return;
  }
  const segment = { id: segmentId };
  const role = els.anatomyReparentSegmentRole.value.trim();
  if (role) segment.role = role;
  const operation = { type: "reparent-subtree", jointId: joint.id, newParentJointId, segment };
  if (els.anatomyReparentAddConstraint.checked) {
    const incoming = bundle.anatomy.segments.find((item) => item.toJointId === newParentJointId);
    if (!incoming) {
      setAnatomyStatus("Для hinge-ограничения новый родитель должен иметь входящий сегмент.", true);
      return;
    }
    const minAngle = Number(els.anatomyReparentMin.value);
    const maxAngle = Number(els.anatomyReparentMax.value);
    if (!els.anatomyReparentMin.value.trim() || !els.anatomyReparentMax.value.trim() ||
        !Number.isFinite(minAngle) || !Number.isFinite(maxAngle) || minAngle > maxAngle) {
      setAnatomyStatus("Укажи корректные границы hinge: минимум не больше максимума.", true);
      return;
    }
    let constraintId = `constraint:${segmentId}`;
    let suffix = 1;
    while (bundle.anatomy.constraints.some((item) => item.id === constraintId)) {
      constraintId = `constraint:${segmentId}:${suffix++}`;
    }
    operation.constraint = {
      id: constraintId,
      pivotJointId: newParentJointId,
      incomingSegmentId: incoming.id,
      outgoingSegmentId: segmentId,
      type: "hinge",
      minAngle,
      maxAngle,
    };
  }
  if (applyAnatomyEdit(operation, "Поддерево перенесено. Координаты всех поз сохранены; действие можно отменить.")) {
    anatomySelectedSegmentId = segmentId;
    els.anatomyReparentSegmentId.value = "";
    els.anatomyReparentSegmentRole.value = "";
    els.anatomyReparentAddConstraint.checked = false;
    renderAnatomyEditor();
  }
}

function saveSelectedAnatomySegment() {
  const bundle = anatomyBundle();
  const current = bundle?.anatomy.segments.find((segment) => segment.id === anatomySelectedSegmentId);
  if (!current) return;
  const definition = { ...current };
  const role = els.anatomySegmentRole.value.trim();
  if (role) definition.role = role;
  else delete definition.role;
  if (els.anatomySegmentProfile.value) definition.visualProfileId = els.anatomySegmentProfile.value;
  else delete definition.visualProfileId;
  const rawLength = els.anatomySegmentLength.value.trim();
  if (rawLength) {
    const length = Number(rawLength);
    if (!Number.isFinite(length) || length <= 0) {
      setAnatomyStatus("Длина сегмента должна быть положительным конечным числом.", true);
      return;
    }
    definition.length = length;
  } else {
    delete definition.length;
  }
  applyAnatomyEdit(
    { type: "update-segment", segmentId: current.id, definition },
    "Параметры сегмента обновлены.",
  );
}

function saveSelectedAnatomyConstraint() {
  const bundle = anatomyBundle();
  const segment = bundle?.anatomy.segments.find((item) => item.id === anatomySelectedSegmentId);
  if (!segment) return;
  const incoming = bundle.anatomy.segments.find((item) => item.toJointId === segment.fromJointId);
  if (!incoming) {
    setAnatomyStatus("Для ограничения ветви необходим входящий сегмент у pivot.", true);
    return;
  }
  const existing = bundle.anatomy.constraints.find((item) => item.outgoingSegmentId === segment.id);
  const type = els.anatomyConstraintType.value;
  let constraintId = existing?.id ?? `constraint:${segment.id}`;
  if (!existing) {
    let suffix = 1;
    while (bundle.anatomy.constraints.some((item) => item.id === constraintId)) {
      constraintId = `constraint:${segment.id}:${suffix++}`;
    }
  }
  const definition = {
    id: constraintId,
    pivotJointId: segment.fromJointId,
    incomingSegmentId: incoming.id,
    outgoingSegmentId: segment.id,
    type,
  };
  if (type === "hinge") {
    const minAngle = Number(els.anatomyConstraintMin.value);
    const maxAngle = Number(els.anatomyConstraintMax.value);
    if (!els.anatomyConstraintMin.value.trim() || !els.anatomyConstraintMax.value.trim() ||
        !Number.isFinite(minAngle) || !Number.isFinite(maxAngle) || minAngle > maxAngle) {
      setAnatomyStatus("Для hinge укажи конечные границы угла: минимум не больше максимума.", true);
      return;
    }
    definition.minAngle = minAngle;
    definition.maxAngle = maxAngle;
  } else if (type === "fixed") {
    definition.minAngle = 0;
    definition.maxAngle = 0;
  }
  if (existing) {
    const updated = { ...existing, ...definition };
    if (type === "free") {
      delete updated.minAngle;
      delete updated.maxAngle;
    }
    const operation = { type: "update-constraint", definitionId: existing.id, definition: updated };
    applyAnatomyEdit(operation, "Ограничение ветви обновлено.");
    return;
  }
  const operation = { type: "add-constraint", definition };
  applyAnatomyEdit(operation, existing ? "Ограничение ветви обновлено." : "Ограничение ветви добавлено.");
}

function removeSelectedAnatomyConstraint() {
  const bundle = anatomyBundle();
  const existing = bundle?.anatomy.constraints.find((item) => item.outgoingSegmentId === anatomySelectedSegmentId);
  if (!existing) return;
  if (applyAnatomyEdit(
    { type: "remove-constraint", definitionId: existing.id },
    "Ограничение ветви удалено.",
  )) renderAnatomyEditor();
}

function addAnatomyJointFromForm() {
  const bundle = anatomyBundle();
  if (!bundle) return;
  const id = els.anatomyAddId.value.trim();
  const label = els.anatomyAddLabel.value.trim();
  const parentJointId = els.anatomyAddParent.value;
  const x = Number(els.anatomyAddX.value);
  const y = Number(els.anatomyAddY.value);
  const z = Number(els.anatomyAddZ.value);
  if (!/^[A-Za-z][A-Za-z0-9_-]*$/.test(id) || !label || !parentJointId ||
      !els.anatomyAddX.value.trim() || !els.anatomyAddY.value.trim() || !els.anatomyAddZ.value.trim() ||
      ![x, y, z].every(Number.isFinite) ||
      x < 0 || x > 1 || y < 0 || y > 1) {
    setAnatomyStatus("Укажи ID, название, родителя и конечные координаты; X/Y должны быть в диапазоне 0–1.", true);
    return;
  }
  const posePositions = Object.fromEntries(
    bundle.poses.map((poseDefinition) => [
      poseDefinition.id,
      { x, y, z },
    ]),
  );
  const added = applyAnatomyEdit({
    type: "add-joint",
    parentJointId,
    joint: { id, label, side: "center" },
    segment: { id: `segment:${id}` },
    posePositions,
  }, "Сустав добавлен во все позы.");
  if (added) {
    anatomySelectedJointId = id;
    els.anatomyAddId.value = "";
    els.anatomyAddLabel.value = "";
    renderAnatomyEditor();
  }
}

function removeSelectedAnatomySubtree() {
  const bundle = anatomyBundle();
  const joint = bundle?.anatomy.joints.find((item) => item.id === anatomySelectedJointId);
  if (!joint || !anatomyJointParent(bundle, joint.id)) return;
  if (pendingAnatomyRemovalId !== joint.id) {
    pendingAnatomyRemovalId = joint.id;
    setAnatomyStatus(`Повторно нажми «Подтвердить удаление», чтобы удалить «${joint.label}» и всё поддерево.`);
    renderAnatomyEditor();
    return;
  }
  pendingAnatomyRemovalId = null;
  const parentId = anatomyJointParent(bundle, joint.id);
  if (applyAnatomyEdit({ type: "remove-subtree", jointId: joint.id },
    "Поддерево удалено. Его можно восстановить через Undo.")) {
    anatomySelectedJointId = parentId;
    renderAnatomyEditor();
  }
}

async function importAnatomyBundleFile(event) {
  const input = event.currentTarget;
  const file = input.files?.[0];
  if (!file) return;

  // A pending autosave may finish after the import result and overwrite its status.
  anatomySaveSequence += 1;

  try {
    if (file.size > 10 * 1024 * 1024) {
      setAnatomyStatus("Файл слишком большой. Максимальный размер — 10 МБ.", true);
      return;
    }

    const parsed = JSON.parse(await file.text());
    const decoded = decodeAnatomyDocument(parsed);
    const validation = decoded;
    if (!validation.valid) {
      const details = validation.errors
        .slice(0, 5)
        .map((error) => `${error.path}: ${error.message}`)
        .join("; ");
      const remaining = validation.errors.length > 5
        ? ` Ещё ошибок: ${validation.errors.length - 5}.`
        : "";
      setAnatomyStatus(`Импорт отклонён: ${details}.${remaining} Текущая сессия не изменена.`, true);
      return;
    }

    // Prepare the replacement completely before touching the active workspace.
    const nextWorkspace = createAnatomyWorkspace(decoded.bundle);
    const nextBundle = nextWorkspace.getBundle();
    anatomyWorkspace = nextWorkspace;
    anatomySelectedJointId = nextBundle.anatomy.joints[0]?.id ?? null;
    pendingAnatomyRemovalId = null;
    renderAnatomyEditor();
    anatomyPersistenceState = anatomyPersistenceState === "unavailable" ? "unavailable" : anatomyPersistenceState;
    persistAnatomyWorkspace(`Загружена анатомия «${nextBundle.anatomy.label}». История конструктора сброшена.`, {
      allowReplaceInvalid: true,
    });
  } catch (error) {
    setAnatomyStatus(
      `Не удалось импортировать AnatomyBundle: ${error?.message || "ошибка чтения файла"}. Текущая сессия не изменена.`,
      true,
    );
  } finally {
    input.value = "";
  }
}

function downloadAnatomyBundle() {
  const bundle = anatomyBundle();
  if (!bundle) {
    setAnatomyStatus("Нет доступной рабочей анатомии для экспорта.", true);
    return;
  }
  const validation = validateAnatomyBundle(bundle);
  if (!validation.valid) {
    setAnatomyStatus("Экспорт отменён: " + validation.errors.map((error) => error.message).join("; "), true);
    return;
  }
  let url = null;
  try {
    const anatomyDocument = createAnatomyDocument(bundle);
    const blob = new Blob([JSON.stringify(anatomyDocument, null, 2)], {
      type: "application/json",
    });
    url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    const safeId = bundle.anatomy.id.replace(/[^A-Za-z0-9_-]/g, "_") || "anatomy";
    link.download = `${safeId}_anatomy-bundle.json`;
    link.click();
    setAnatomyStatus("Проверенный AnatomyBundle JSON экспортирован.");
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  } catch (error) {
    if (url) URL.revokeObjectURL(url);
    setAnatomyStatus(`Ошибка экспорта анатомии: ${error?.message || "неизвестная ошибка"}`, true);
  }
}

function undoAnatomyEdit() {
  const restored = anatomyWorkspace?.undo();
  if (!restored) return;
  if (!restored.anatomy.joints.some((joint) => joint.id === anatomySelectedJointId)) {
    anatomySelectedJointId = restored.anatomy.joints[0]?.id ?? null;
  }
  renderAnatomyEditor();
  persistAnatomyWorkspace("Изменение анатомии отменено.");
}

function redoAnatomyEdit() {
  const restored = anatomyWorkspace?.redo();
  if (!restored) return;
  if (!restored.anatomy.joints.some((joint) => joint.id === anatomySelectedJointId)) {
    anatomySelectedJointId = restored.anatomy.joints[0]?.id ?? null;
  }
  renderAnatomyEditor();
  persistAnatomyWorkspace("Изменение анатомии повторено.");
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
  if (mannequin && bodySurfaceEnabled) {
    const geometry = createBodySurfaceGeometry(species, pose, bodyShapeProfile, view.w, view.h);
    renderBodySurface(ctx, species, geometry, { labels, active });
  } else {
    renderPose(ctx, species, pose, view.w, view.h, { labels, active, mannequin });
  }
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
  dragReferencePoseMap = null;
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
    "zero-segment-length": "Нельзя переместить сустав: сегмент имеет нулевую длину.",
    "zero-target-direction": "Укажи направление перемещения.",
    "invalid-constraint": "Перемещение отменено: некорректные ограничения сустава.",
    "subtree-out-of-bounds": "Поддерево не помещается в границах холста без деформации сегментов.",
    "missing-descendant-point": "Перемещение отменено: не хватает координат дочернего сустава.",
    "invalid-topology": "Перемещение отменено: обнаружена циклическая связь суставов.",
    "missing-parent": "Перемещение отменено: не найден родительский сустав.",
  };
  if (result.error) {
    return messages[result.error.code] ?? "Не удалось переместить сустав.";
  }
  if (result.warnings.some((warning) =>
    ["undefined-incoming-direction", "undefined-neutral-angle", "missing-incoming-reference",
      "undefined-reference-incoming-direction", "undefined-reference-outgoing-direction",
      "undefined-current-incoming-direction"]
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

  // Keep the visible rotated pose as a stable hinge reference for this drag.
  // The rotation is committed only after the first successful solver move.
  const hadRotation = rotX !== 0 || rotY !== 0 || rotZ !== 0;

  try {
    canvas.setPointerCapture(e.pointerId);
  } catch {
    setStatus("Не удалось захватить указатель — попробуй ещё раз.");
    return;
  }

  dragReferencePoseMap = hadRotation ? clonePose(pose) : null;
  dragChanged = false;
  dragId = id;
  dragPointerId = e.pointerId;
  active = id;
  paint();
}

function onMove(e) {
  if (!dragId || e.pointerId !== dragPointerId) return;
  const { x, y } = pointerPos(e);
  const result = dragAdapter?.drag(
    pose,
    dragId,
    x / view.w,
    y / view.h,
    {
      referencePoseMap: dragReferencePoseMap,
      enforceConstraints: limits,
    },
  ) ?? {
    status: "rejected",
    pose,
    warnings: [],
    error: { code: "invalid-legacy-species" },
  };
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
  dragReferencePoseMap = null;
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
  if (asMannequin && bodySurfaceEnabled) {
    const geometry = createBodySurfaceGeometry(species, pose, bodyShapeProfile, size.w, size.h);
    renderBodySurface(cctx, species, geometry, { labels: withLabels, active: null });
  } else {
    renderPose(cctx, species, pose, size.w, size.h, {
      labels: withLabels,
      active: null,
      mannequin: asMannequin,
    });
  }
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
  if (els.chkBodySurface) {
    els.chkBodySurface.addEventListener("change", (e) => {
      bodySurfaceEnabled = e.target.checked;
      saveStored();
      paint();
    });
  }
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
  els.anatomyJointSelect.addEventListener("change", (event) => {
    anatomySelectedJointId = event.target.value;
    pendingAnatomyRemovalId = null;
    renderAnatomyEditor();
  });
  els.anatomySaveJoint.addEventListener("click", saveSelectedAnatomyJoint);
  els.anatomySavePosePoint.addEventListener("click", saveSelectedAnatomyPosePoint);
  els.anatomyRemoveJoint.addEventListener("click", removeSelectedAnatomySubtree);
  els.anatomySegmentSelect.addEventListener("change", (event) => {
    anatomySelectedSegmentId = event.target.value;
    renderAnatomyEditor();
  });
  els.anatomySaveSegment.addEventListener("click", saveSelectedAnatomySegment);
  els.anatomyVisualProfileType.addEventListener("change", () => {
    anatomySelectedVisualProfileId = null;
    renderAnatomyEditor();
  });
  els.anatomyVisualProfileSelect.addEventListener("change", (event) => {
    anatomySelectedVisualProfileId = event.target.value || null;
    renderAnatomyEditor();
  });
  els.anatomyVisualProfileAdd.addEventListener("click", addAnatomyVisualProfile);
  els.anatomyVisualProfileSave.addEventListener("click", saveSelectedAnatomyVisualProfile);
  els.anatomyVisualProfileRemove.addEventListener("click", removeSelectedAnatomyVisualProfile);
  els.anatomySurfaceSelect.addEventListener("change", (event) => {
    anatomySelectedSurfaceId = event.target.value || null;
    renderAnatomyEditor();
  });
  els.anatomySurfaceAdd.addEventListener("click", addAnatomySurface);
  els.anatomySurfaceSave.addEventListener("click", saveSelectedAnatomySurface);
  els.anatomySurfaceRemove.addEventListener("click", removeSelectedAnatomySurface);
  els.anatomySymmetrySelect.addEventListener("change", (event) => {
    anatomySelectedSymmetryPairKey = event.target.value || null;
    renderAnatomyEditor();
  });
  els.anatomySymmetryAdd.addEventListener("click", addAnatomySymmetryPair);
  els.anatomySymmetrySave.addEventListener("click", saveSelectedAnatomySymmetryPair);
  els.anatomySymmetryRemove.addEventListener("click", removeSelectedAnatomySymmetryPair);
  els.anatomyReparentAddConstraint.addEventListener("change", () => renderAnatomyEditor());
  els.anatomyReparentButton.addEventListener("click", reparentSelectedAnatomySubtree);
  els.anatomyConstraintType.addEventListener("change", (event) => {
    const angular = event.target.value === "hinge";
    const hasIncoming = Boolean(anatomyBundle()?.anatomy.segments.some((segment) =>
      segment.toJointId === anatomyBundle()?.anatomy.segments.find((item) => item.id === anatomySelectedSegmentId)?.fromJointId
    ));
    els.anatomyConstraintMin.disabled = !angular || !hasIncoming;
    els.anatomyConstraintMax.disabled = !angular || !hasIncoming;
    if (event.target.value === "fixed") {
      els.anatomyConstraintMin.value = "0";
      els.anatomyConstraintMax.value = "0";
    }
  });
  els.anatomySaveConstraint.addEventListener("click", saveSelectedAnatomyConstraint);
  els.anatomyRemoveConstraint.addEventListener("click", removeSelectedAnatomyConstraint);
  els.anatomyAddButton.addEventListener("click", addAnatomyJointFromForm);
  els.anatomyUndo.addEventListener("click", undoAnatomyEdit);
  els.anatomyRedo.addEventListener("click", redoAnatomyEdit);
  els.anatomyExport.addEventListener("click", downloadAnatomyBundle);
  els.anatomyImportFile.addEventListener("change", importAnatomyBundleFile);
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
