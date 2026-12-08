/* ========== MODEL-DATA — виды, суставы, пресеты, цвета ========== */

const RAD = Math.PI / 180;

function J(id, label, parent, flex, hyperext, kind, thick, bendSign = 1) {
  return { id, label, parent, flex, hyperext, kind, thick, bendSign };
}
function pose(pairs) {
  const out = {};
  for (const [id, x, y, z = 0] of pairs) out[id] = { x, y, z };
  return out;
}

const humanJoints = [
  J("pelvis", "Таз", null, 0, 0, "torso", 0.055),
  J("neck", "Шея", "pelvis", 28, 8, "torso", 0.028),
  J("head", "Голова", "neck", 35, 10, "head", 0.04),
  J("nose", "Нос", "head", 25, 8, "snout", 0.012),
  J("rShoulder", "Пр. плечо", "neck", 150, 15, "arm", 0.032, -1),
  J("rElbow", "Пр. локоть", "rShoulder", 150, 6, "arm", 0.024),
  J("rWrist", "Пр. кисть", "rElbow", 70, 15, "arm", 0.016, -1),
  J("lShoulder", "Лев. плечо", "neck", 150, 15, "arm", 0.032),
  J("lElbow", "Лев. локоть", "lShoulder", 150, 6, "arm", 0.024, -1),
  J("lWrist", "Лев. кисть", "lElbow", 70, 15, "arm", 0.016),
  J("rHip", "Пр. бедро", "pelvis", 120, 12, "leg", 0.034),
  J("rKnee", "Пр. колено", "rHip", 150, 4, "leg", 0.026),
  J("rAnkle", "Пр. стопа", "rKnee", 50, 20, "leg", 0.016, -1),
  J("lHip", "Лев. бедро", "pelvis", 120, 12, "leg", 0.034),
  J("lKnee", "Лев. колено", "lHip", 150, 4, "leg", 0.026, -1),
  J("lAnkle", "Лев. стопа", "lKnee", 50, 20, "leg", 0.016),
];

const anthroExtra = [
  J("muzzle", "Морда", "nose", 20, 5, "snout", 0.014),
  J("rHock", "Пр. скакательный", "rKnee", 70, 8, "leg", 0.018),
  J("lHock", "Лев. скакательный", "lKnee", 70, 8, "leg", 0.018, -1),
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

export const SPECIES = [
  {
    id: "human",
    label: "Человек",
    blurb: "Локти и колени почти не разгибаются назад",
    joints: humanJoints,
    membranes: [],
    presets: [
      {
        id: "stand",
        label: "Стоя",
        pose: pose([
          ["pelvis", 0.5, 0.52],
          ["neck", 0.5, 0.28],
          ["head", 0.5, 0.16],
          ["nose", 0.56, 0.17],
          ["rShoulder", 0.4, 0.3],
          ["rElbow", 0.36, 0.42],
          ["rWrist", 0.34, 0.54],
          ["lShoulder", 0.6, 0.3],
          ["lElbow", 0.64, 0.42],
          ["lWrist", 0.66, 0.54],
          ["rHip", 0.44, 0.54],
          ["rKnee", 0.43, 0.7],
          ["rAnkle", 0.42, 0.86],
          ["lHip", 0.56, 0.54],
          ["lKnee", 0.57, 0.7],
          ["lAnkle", 0.58, 0.86],
        ]),
      },
      {
        id: "sit",
        label: "Сидя",
        pose: pose([
          ["pelvis", 0.48, 0.5],
          ["neck", 0.5, 0.3],
          ["head", 0.52, 0.18],
          ["nose", 0.58, 0.19],
          ["rShoulder", 0.4, 0.32],
          ["rElbow", 0.32, 0.4],
          ["rWrist", 0.3, 0.5],
          ["lShoulder", 0.6, 0.32],
          ["lElbow", 0.7, 0.38],
          ["lWrist", 0.74, 0.46],
          ["rHip", 0.44, 0.52],
          ["rKnee", 0.34, 0.58],
          ["rAnkle", 0.32, 0.7],
          ["lHip", 0.56, 0.52],
          ["lKnee", 0.66, 0.58],
          ["lAnkle", 0.68, 0.7],
        ]),
      },
    ],
  },
  {
    id: "anthro",
    label: "Антро",
    blurb: "Морда, хвост, скакательные суставы",
    joints: [
      ...humanJoints.map((j) =>
        j.id === "rAnkle" ? { ...j, parent: "rHock" } : j.id === "lAnkle" ? { ...j, parent: "lHock" } : j
      ),
      ...anthroExtra,
    ],
    membranes: [],
    presets: [
      {
        id: "stand",
        label: "Стоя",
        pose: pose([
          ["pelvis", 0.5, 0.5],
          ["neck", 0.5, 0.28],
          ["head", 0.52, 0.16],
          ["nose", 0.58, 0.17],
          ["muzzle", 0.66, 0.18],
          ["rShoulder", 0.4, 0.3],
          ["rElbow", 0.35, 0.42],
          ["rWrist", 0.33, 0.52],
          ["lShoulder", 0.6, 0.3],
          ["lElbow", 0.66, 0.4],
          ["lWrist", 0.7, 0.48],
          ["rHip", 0.44, 0.52],
          ["rKnee", 0.4, 0.66],
          ["rHock", 0.46, 0.76],
          ["rAnkle", 0.4, 0.88],
          ["lHip", 0.56, 0.52],
          ["lKnee", 0.6, 0.66],
          ["lHock", 0.54, 0.76],
          ["lAnkle", 0.6, 0.88],
          ["tail1", 0.42, 0.58],
          ["tail2", 0.34, 0.66],
          ["tail3", 0.28, 0.58],
        ]),
      },
    ],
  },
  {
    id: "beast",
    label: "Животное",
    blurb: "Четвероногое: лопатки, скакательные, хвост",
    joints: beastJoints,
    membranes: [],
    presets: [
      {
        id: "stand",
        label: "Стоя",
        pose: pose([
          ["pelvis", 0.58, 0.42],
          ["spine", 0.46, 0.4],
          ["withers", 0.34, 0.38],
          ["neck", 0.28, 0.3],
          ["head", 0.22, 0.24],
          ["muzzle", 0.14, 0.26],
          ["rShoulder", 0.32, 0.42],
          ["rElbow", 0.3, 0.56],
          ["rWrist", 0.32, 0.68],
          ["rPaw", 0.3, 0.82],
          ["lShoulder", 0.38, 0.44],
          ["lElbow", 0.4, 0.58],
          ["lWrist", 0.42, 0.7],
          ["lPaw", 0.44, 0.84],
          ["rHip", 0.6, 0.46],
          ["rKnee", 0.66, 0.58],
          ["rHock", 0.6, 0.7],
          ["rHoof", 0.64, 0.84],
          ["lHip", 0.54, 0.48],
          ["lKnee", 0.5, 0.6],
          ["lHock", 0.54, 0.72],
          ["lHoof", 0.5, 0.86],
          ["tail1", 0.68, 0.4],
          ["tail2", 0.76, 0.36],
          ["tail3", 0.84, 0.32],
        ]),
      },
    ],
  },
  {
    id: "hybrid",
    label: "Получеловек",
    blurb: "Человеческий верх, звериные ноги и хвост",
    joints: [
      ...humanJoints.map((j) =>
        j.id === "rAnkle" ? { ...j, parent: "rHock" } : j.id === "lAnkle" ? { ...j, parent: "lHock" } : j
      ),
      J("rHock", "Пр. скакательный", "rKnee", 70, 8, "leg", 0.018),
      J("lHock", "Лев. скакательный", "lKnee", 70, 8, "leg", 0.018, -1),
      J("tail1", "Хвост 1", "pelvis", 50, 18, "tail", 0.018),
      J("tail2", "Хвост 2", "tail1", 55, 14, "tail", 0.012),
      J("tail3", "Хвост 3", "tail2", 60, 12, "tail", 0.008),
    ],
    membranes: [],
    presets: [
      {
        id: "stand",
        label: "Стоя",
        pose: pose([
          ["pelvis", 0.5, 0.48],
          ["neck", 0.5, 0.26],
          ["head", 0.5, 0.14],
          ["nose", 0.56, 0.15],
          ["rShoulder", 0.4, 0.28],
          ["rElbow", 0.34, 0.4],
          ["rWrist", 0.32, 0.5],
          ["lShoulder", 0.6, 0.28],
          ["lElbow", 0.66, 0.38],
          ["lWrist", 0.7, 0.46],
          ["rHip", 0.44, 0.5],
          ["rKnee", 0.4, 0.64],
          ["rHock", 0.46, 0.74],
          ["rAnkle", 0.4, 0.88],
          ["lHip", 0.56, 0.5],
          ["lKnee", 0.6, 0.64],
          ["lHock", 0.54, 0.74],
          ["lAnkle", 0.6, 0.88],
          ["tail1", 0.4, 0.56],
          ["tail2", 0.32, 0.64],
          ["tail3", 0.26, 0.56],
        ]),
      },
    ],
  },
  {
    id: "centaur",
    label: "Кентавр",
    blurb: "Человеческий торс на лошадином корпусе",
    joints: [
      J("horsePelvis", "Круп", null, 0, 0, "torso", 0.05),
      J("horseSpine", "Спина", "horsePelvis", 22, 8, "torso", 0.048),
      J("withers", "Холка", "horseSpine", 18, 8, "torso", 0.044),
      J("pelvis", "Пояс", "withers", 20, 6, "torso", 0.04),
      J("neck", "Шея", "pelvis", 30, 8, "torso", 0.026),
      J("head", "Голова", "neck", 35, 10, "head", 0.034),
      J("nose", "Нос", "head", 20, 6, "snout", 0.01),
      J("rShoulder", "Пр. плечо", "neck", 140, 12, "arm", 0.026, -1),
      J("rElbow", "Пр. локоть", "rShoulder", 145, 5, "arm", 0.018, 1),
      J("rWrist", "Пр. кисть", "rElbow", 65, 12, "arm", 0.012, -1),
      J("lShoulder", "Лев. плечо", "neck", 140, 12, "arm", 0.026, 1),
      J("lElbow", "Лев. локоть", "lShoulder", 145, 5, "arm", 0.018, -1),
      J("lWrist", "Лев. кисть", "lElbow", 65, 12, "arm", 0.012, 1),
      J("frHip", "Пр. перед", "withers", 50, 10, "leg", 0.024),
      J("frKnee", "Пр. перед колено", "frHip", 60, 6, "leg", 0.016),
      J("frHoof", "Пр. перед копыто", "frKnee", 30, 8, "leg", 0.012),
      J("flHip", "Лев. перед", "withers", 50, 10, "leg", 0.024),
      J("flKnee", "Лев. перед колено", "flHip", 60, 6, "leg", 0.016),
      J("flHoof", "Лев. перед копыто", "flKnee", 30, 8, "leg", 0.012),
      J("rrHip", "Пр. зад", "horsePelvis", 55, 10, "leg", 0.026),
      J("rrKnee", "Пр. зад колено", "rrHip", 70, 5, "leg", 0.016),
      J("rrHock", "Пр. скакательный", "rrKnee", 50, 6, "leg", 0.013),
      J("rrHoof", "Пр. зад копыто", "rrHock", 24, 6, "leg", 0.011),
      J("rlHip", "Лев. зад", "horsePelvis", 55, 10, "leg", 0.026),
      J("rlKnee", "Лев. зад колено", "rlHip", 70, 5, "leg", 0.016),
      J("rlHock", "Лев. скакательный", "rlKnee", 50, 6, "leg", 0.013),
      J("rlHoof", "Лев. зад копыто", "rlHock", 24, 6, "leg", 0.011),
      J("tail1", "Хвост 1", "horsePelvis", 40, 18, "tail", 0.012),
      J("tail2", "Хвост 2", "tail1", 50, 14, "tail", 0.008),
    ],
    membranes: [],
    presets: [
      {
        id: "stand",
        label: "Стоя",
        pose: pose([
          ["horsePelvis", 0.66, 0.48],
          ["horseSpine", 0.52, 0.46],
          ["withers", 0.4, 0.44],
          ["pelvis", 0.38, 0.32],
          ["neck", 0.36, 0.22],
          ["head", 0.34, 0.12],
          ["nose", 0.4, 0.13],
          ["rShoulder", 0.3, 0.24],
          ["rElbow", 0.26, 0.34],
          ["rWrist", 0.24, 0.42],
          ["lShoulder", 0.44, 0.24],
          ["lElbow", 0.48, 0.33],
          ["lWrist", 0.5, 0.42],
          ["frHip", 0.36, 0.5],
          ["frKnee", 0.34, 0.66],
          ["frHoof", 0.36, 0.84],
          ["flHip", 0.46, 0.5],
          ["flKnee", 0.48, 0.66],
          ["flHoof", 0.5, 0.84],
          ["rrHip", 0.68, 0.52],
          ["rrKnee", 0.74, 0.64],
          ["rrHock", 0.68, 0.74],
          ["rrHoof", 0.72, 0.86],
          ["rlHip", 0.6, 0.54],
          ["rlKnee", 0.56, 0.66],
          ["rlHock", 0.6, 0.76],
          ["rlHoof", 0.56, 0.88],
          ["tail1", 0.76, 0.46],
          ["tail2", 0.84, 0.52],
        ]),
      },
    ],
  },
  {
    id: "mermaid",
    label: "Русалка",
    blurb: "Руки человека, хвост гнётся волной",
    joints: [
      J("pelvis", "Пояс", null, 0, 0, "torso", 0.05),
      J("neck", "Шея", "pelvis", 30, 8, "torso", 0.028),
      J("head", "Голова", "neck", 36, 10, "head", 0.038),
      J("nose", "Нос", "head", 22, 6, "snout", 0.01),
      J("rShoulder", "Пр. плечо", "neck", 150, 12, "arm", 0.028, -1),
      J("rElbow", "Пр. локоть", "rShoulder", 150, 5, "arm", 0.02, 1),
      J("rWrist", "Пр. кисть", "rElbow", 70, 12, "arm", 0.014, -1),
      J("lShoulder", "Лев. плечо", "neck", 150, 12, "arm", 0.028, 1),
      J("lElbow", "Лев. локоть", "lShoulder", 150, 5, "arm", 0.02, -1),
      J("lWrist", "Лев. кисть", "lElbow", 70, 12, "arm", 0.014, 1),
      J("tail1", "Хвост 1", "pelvis", 40, 15, "tail", 0.04),
      J("tail2", "Хвост 2", "tail1", 42, 12, "tail", 0.032),
      J("tail3", "Хвост 3", "tail2", 48, 12, "tail", 0.022),
      J("finL", "Плавник лев", "tail3", 35, 10, "fin", 0.01),
      J("finR", "Плавник пр", "tail3", 35, 10, "fin", 0.01, -1),
    ],
    membranes: [["tail3", "finL", "finR"]],
    presets: [
      {
        id: "float",
        label: "В воде",
        pose: pose([
          ["pelvis", 0.5, 0.46],
          ["neck", 0.5, 0.28],
          ["head", 0.5, 0.16],
          ["nose", 0.56, 0.17],
          ["rShoulder", 0.4, 0.3],
          ["rElbow", 0.32, 0.38],
          ["rWrist", 0.28, 0.32],
          ["lShoulder", 0.6, 0.3],
          ["lElbow", 0.68, 0.36],
          ["lWrist", 0.74, 0.3],
          ["tail1", 0.5, 0.6],
          ["tail2", 0.54, 0.72],
          ["tail3", 0.48, 0.84],
          ["finL", 0.38, 0.92],
          ["finR", 0.58, 0.92],
        ]),
      },
    ],
  },
  {
    id: "dragon",
    label: "Дракон",
    blurb: "Крылья, хвост, шея и когтистые лапы",
    joints: [
      J("pelvis", "Таз", null, 0, 0, "torso", 0.05),
      J("spine", "Спина", "pelvis", 30, 10, "torso", 0.046),
      J("chest", "Грудь", "spine", 24, 8, "torso", 0.05),
      J("neck", "Шея", "chest", 40, 12, "torso", 0.028),
      J("head", "Голова", "neck", 35, 10, "head", 0.034),
      J("muzzle", "Морда", "head", 16, 5, "snout", 0.014),
      J("rShoulder", "Пр. плечо", "chest", 110, 15, "arm", 0.026, -1),
      J("rElbow", "Пр. локоть", "rShoulder", 120, 8, "arm", 0.018, 1),
      J("rWrist", "Пр. коготь", "rElbow", 60, 12, "arm", 0.014, -1),
      J("lShoulder", "Лев. плечо", "chest", 110, 15, "arm", 0.026, 1),
      J("lElbow", "Лев. локоть", "lShoulder", 120, 8, "arm", 0.018, -1),
      J("lWrist", "Лев. коготь", "lElbow", 60, 12, "arm", 0.014, 1),
      J("rWing", "Пр. крыло", "chest", 130, 20, "wing", 0.02, -1),
      J("rWingMid", "Пр. крыло сгиб", "rWing", 80, 15, "wing", 0.012, -1),
      J("rWingTip", "Пр. кончик", "rWingMid", 50, 15, "wing", 0.008, -1),
      J("lWing", "Лев. крыло", "chest", 130, 20, "wing", 0.02, 1),
      J("lWingMid", "Лев. крыло сгиб", "lWing", 80, 15, "wing", 0.012, 1),
      J("lWingTip", "Лев. кончик", "lWingMid", 50, 15, "wing", 0.008, 1),
      J("rHip", "Пр. бедро", "pelvis", 80, 12, "leg", 0.028),
      J("rKnee", "Пр. колено", "rHip", 90, 6, "leg", 0.018),
      J("rHock", "Пр. скакательный", "rKnee", 55, 8, "leg", 0.014),
      J("rAnkle", "Пр. лапа", "rHock", 30, 8, "leg", 0.012),
      J("lHip", "Лев. бедро", "pelvis", 80, 12, "leg", 0.028),
      J("lKnee", "Лев. колено", "lHip", 90, 6, "leg", 0.018, -1),
      J("lHock", "Лев. скакательный", "lKnee", 55, 8, "leg", 0.014, -1),
      J("lAnkle", "Лев. лапа", "lHock", 30, 8, "leg", 0.012, -1),
      J("tail1", "Хвост 1", "pelvis", 40, 16, "tail", 0.022),
      J("tail2", "Хвост 2", "tail1", 45, 14, "tail", 0.016),
      J("tail3", "Хвост 3", "tail2", 50, 12, "tail", 0.012),
      J("tail4", "Хвост 4", "tail3", 55, 12, "tail", 0.008),
    ],
    membranes: [
      ["chest", "rWing", "rWingMid", "rWingTip"],
      ["chest", "lWing", "lWingMid", "lWingTip"],
    ],
    presets: [
      {
        id: "stand",
        label: "Стоя",
        pose: pose([
          ["pelvis", 0.5, 0.52],
          ["spine", 0.5, 0.42],
          ["chest", 0.5, 0.32],
          ["neck", 0.52, 0.22],
          ["head", 0.56, 0.14],
          ["muzzle", 0.66, 0.15],
          ["rShoulder", 0.4, 0.34],
          ["rElbow", 0.34, 0.44],
          ["rWrist", 0.3, 0.52],
          ["lShoulder", 0.6, 0.34],
          ["lElbow", 0.66, 0.44],
          ["lWrist", 0.7, 0.52],
          ["rWing", 0.32, 0.24],
          ["rWingMid", 0.18, 0.16],
          ["rWingTip", 0.08, 0.28],
          ["lWing", 0.68, 0.24],
          ["lWingMid", 0.82, 0.16],
          ["lWingTip", 0.92, 0.28],
          ["rHip", 0.44, 0.54],
          ["rKnee", 0.4, 0.66],
          ["rHock", 0.46, 0.76],
          ["rAnkle", 0.4, 0.88],
          ["lHip", 0.56, 0.54],
          ["lKnee", 0.6, 0.66],
          ["lHock", 0.54, 0.76],
          ["lAnkle", 0.6, 0.88],
          ["tail1", 0.42, 0.58],
          ["tail2", 0.34, 0.66],
          ["tail3", 0.26, 0.6],
          ["tail4", 0.2, 0.5],
        ]),
      },
    ],
  },
  {
    id: "fairy",
    label: "Фея",
    blurb: "Крупная голова, тонкие руки, крылья",
    joints: [
      ...humanJoints.map((j) => ({ ...j, thick: j.thick * 0.72 })),
      J("rWing", "Пр. крыло", "neck", 120, 20, "wing", 0.01, -1),
      J("rWingTip", "Пр. кончик", "rWing", 40, 15, "wing", 0.006, -1),
      J("lWing", "Лев. крыло", "neck", 120, 20, "wing", 0.01, 1),
      J("lWingTip", "Лев. кончик", "lWing", 40, 15, "wing", 0.006, 1),
    ],
    membranes: [
      ["neck", "rWing", "rWingTip"],
      ["neck", "lWing", "lWingTip"],
    ],
    presets: [
      {
        id: "stand",
        label: "Парит",
        pose: pose([
          ["pelvis", 0.5, 0.56],
          ["neck", 0.5, 0.36],
          ["head", 0.5, 0.2],
          ["nose", 0.56, 0.22],
          ["rShoulder", 0.42, 0.38],
          ["rElbow", 0.34, 0.46],
          ["rWrist", 0.3, 0.4],
          ["lShoulder", 0.58, 0.38],
          ["lElbow", 0.66, 0.46],
          ["lWrist", 0.7, 0.4],
          ["rHip", 0.46, 0.58],
          ["rKnee", 0.44, 0.7],
          ["rAnkle", 0.46, 0.84],
          ["lHip", 0.54, 0.58],
          ["lKnee", 0.56, 0.7],
          ["lAnkle", 0.54, 0.84],
          ["rWing", 0.34, 0.28],
          ["rWingTip", 0.18, 0.4],
          ["lWing", 0.66, 0.28],
          ["lWingTip", 0.82, 0.4],
        ]),
      },
    ],
  },
];

// Flexion limits are measured relative to each edge's default-preset angle.
// This keeps the reference pose stable and allows branches to have independent
// neutral directions even when they share the same pivot.
function wrapAngle(angle) {
  while (angle > Math.PI) angle -= Math.PI * 2;
  while (angle < -Math.PI) angle += Math.PI * 2;
  return angle;
}

for (const spec of SPECIES) {
  const byId = new Map(spec.joints.map((joint) => [joint.id, joint]));
  const referencePose = spec.presets[0]?.pose ?? {};
  for (const joint of spec.joints) {
    const pivot = byId.get(joint.parent);
    if (!pivot?.parent) {
      joint.restAngle = 0;
      continue;
    }
    const grandparentPoint = referencePose[pivot.parent];
    const pivotPoint = referencePose[pivot.id];
    const childPoint = referencePose[joint.id];
    if (!grandparentPoint || !pivotPoint || !childPoint) {
      joint.restAngle = 0;
      continue;
    }
    const incoming = Math.atan2(
      pivotPoint.y - grandparentPoint.y,
      pivotPoint.x - grandparentPoint.x,
    );
    const outgoing = Math.atan2(
      childPoint.y - pivotPoint.y,
      childPoint.x - pivotPoint.x,
    );
    joint.restAngle = wrapAngle(outgoing - incoming) * (180 / Math.PI) * (joint.bendSign ?? 1);
  }
}

export function speciesById(id) {
  return SPECIES.find((s) => s.id === id) ?? SPECIES[0];
}

export function clonePose(poseMap) {
  const next = {};
  for (const [k, v] of Object.entries(poseMap)) next[k] = { x: v.x, y: v.y, z: v.z ?? 0 };
  return next;
}

export const KIND_COLOR = {
  head: ["#f3d5c4", "#c9957a"],
  torso: ["#e7c2ad", "#b98b74"],
  arm: ["#f0cbb8", "#c4927c"],
  leg: ["#e4bba6", "#b88870"],
  tail: ["#d7a892", "#a87560"],
  wing: ["#c9b6e8", "#8d78c4"],
  fin: ["#9fd8cf", "#5eaaa0"],
  snout: ["#efc3b0", "#c48b74"],
};
