/* ========== MODEL ========== */
const RAD = Math.PI / 180;

function J(id, label, parent, flex, hyperext, kind, thick) {
  return { id, label, parent, flex, hyperext, kind, thick };
}
function pose(pairs) {
  const out = {};
  for (const [id, x, y] of pairs) out[id] = { x, y };
  return out;
}

const humanJoints = [
  J("pelvis", "Таз", null, 0, 0, "torso", 0.055),
  J("neck", "Шея", "pelvis", 28, 8, "torso", 0.028),
  J("head", "Голова", "neck", 35, 10, "head", 0.04),
  J("nose", "Нос", "head", 25, 8, "snout", 0.012),
  J("rShoulder", "Пр. плечо", "neck", 150, 15, "arm", 0.032),
  J("rElbow", "Пр. локоть", "rShoulder", 150, 6, "arm", 0.024),
  J("rWrist", "Пр. кисть", "rElbow", 70, 15, "arm", 0.016),
  J("lShoulder", "Лев. плечо", "neck", 150, 15, "arm", 0.032),
  J("lElbow", "Лев. локоть", "lShoulder", 150, 6, "arm", 0.024),
  J("lWrist", "Лев. кисть", "lElbow", 70, 15, "arm", 0.016),
  J("rHip", "Пр. бедро", "pelvis", 120, 12, "leg", 0.034),
  J("rKnee", "Пр. колено", "rHip", 150, 4, "leg", 0.026),
  J("rAnkle", "Пр. стопа", "rKnee", 50, 20, "leg", 0.016),
  J("lHip", "Лев. бедро", "pelvis", 120, 12, "leg", 0.034),
  J("lKnee", "Лев. колено", "lHip", 150, 4, "leg", 0.026),
  J("lAnkle", "Лев. стопа", "lKnee", 50, 20, "leg", 0.016),
];

const anthroExtra = [
  J("muzzle", "Морда", "nose", 20, 5, "snout", 0.014),
  J("rHock", "Пр. скакательный", "rKnee", 70, 8, "leg", 0.018),
  J("lHock", "Лев. скакательный", "lKnee", 70, 8, "leg", 0.018),
  J("tail1", "Хвост 1", "pelvis", 50, 20, "tail", 0.02),
  J("tail2", "Хвост 2", "tail1", 55, 15, "tail", 0.014),
  J("tail3", "Хвост 3", "tail2", 60, 15, "tail", 0.01),
];

const beastJoints = [
  J("pelvis", "Крестец", null, 0, 0, "torso", 0.05),
  J("spine", "Спина", "pelvis", 30, 12, "torso", 0.048),
  J("withers", "Холка", "spine", 28, 10, "torso", 0.046),
  J("neck", "Шея", "withers", 45, 12, "torso", 0.03),
  J("head", "Голова", "neck", 40, 10, "head", 0.036),
  J("muzzle", "Морда", "head", 18, 6, "snout", 0.016),
  J("rShoulder", "Пр. лопатка", "withers", 70, 15, "leg", 0.028),
  J("rElbow", "Пр. локоть", "rShoulder", 80, 8, "leg", 0.02),
  J("rWrist", "Пр. запястье", "rElbow", 40, 12, "leg", 0.014),
  J("rPaw", "Пр. лапа", "rWrist", 30, 10, "leg", 0.012),
  J("lShoulder", "Лев. лопатка", "withers", 70, 15, "leg", 0.028),
  J("lElbow", "Лев. локоть", "lShoulder", 80, 8, "leg", 0.02),
  J("lWrist", "Лев. запястье", "lElbow", 40, 12, "leg", 0.014),
  J("lPaw", "Лев. лапа", "lWrist", 30, 10, "leg", 0.012),
  J("rHip", "Пр. бедро", "pelvis", 70, 12, "leg", 0.03),
  J("rKnee", "Пр. колено", "rHip", 80, 6, "leg", 0.02),
  J("rHock", "Пр. скакательный", "rKnee", 55, 8, "leg", 0.014),
  J("rHoof", "Пр. лапа зад", "rHock", 25, 8, "leg", 0.012),
  J("lHip", "Лев. бедро", "pelvis", 70, 12, "leg", 0.03),
  J("lKnee", "Лев. колено", "lHip", 80, 6, "leg", 0.02),
  J("lHock", "Лев. скакательный", "lKnee", 55, 8, "leg", 0.014),
  J("lHoof", "Лев. лапа зад", "lHock", 25, 8, "leg", 0.012),
  J("tail1", "Хвост 1", "pelvis", 45, 20, "tail", 0.018),
  J("tail2", "Хвост 2", "tail1", 50, 15, "tail", 0.012),
  J("tail3", "Хвост 3", "tail2", 55, 12, "tail", 0.008),
];

// NOTE: Full SPECIES array and all functions continue in complete local file.
// This push was size-limited; uploading complete app.js next.
console.error('Incomplete app.js placeholder — use local artifacts version');
