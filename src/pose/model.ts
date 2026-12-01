export type SpeciesId =
  | "human"
  | "anthro"
  | "beast"
  | "hybrid"
  | "centaur"
  | "mermaid"
  | "dragon"
  | "fairy";

export type JointKind = "head" | "torso" | "arm" | "leg" | "tail" | "wing" | "fin" | "snout";

export type JointDef = {
  id: string;
  label: string;
  parent: string | null;
  /** Max bend away from a straight bone, degrees. */
  flex: number;
  /** How far the joint may bend past straight, degrees. */
  hyperext: number;
  kind: JointKind;
  thick: number;
};

export type Point = { x: number; y: number };
export type Pose = Record<string, Point>;

export type Species = {
  id: SpeciesId;
  label: string;
  blurb: string;
  joints: JointDef[];
  presets: { id: string; label: string; pose: Pose }[];
  /** Filled polygons: wing or fin membranes. */
  membranes: string[][];
};

const J = (
  id: string,
  label: string,
  parent: string | null,
  flex: number,
  hyperext: number,
  kind: JointKind,
  thick: number,
): JointDef => ({ id, label, parent, flex, hyperext, kind, thick });

function pose(pairs: [string, number, number][]): Pose {
  const out: Pose = {};
  for (const [id, x, y] of pairs) out[id] = { x, y };
  return out;
}

const humanJoints: JointDef[] = [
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

const anthroExtra: JointDef[] = [
  J("muzzle", "Морда", "nose", 20, 5, "snout", 0.014),
  J("rHock", "Пр. скакательный", "rKnee", 70, 8, "leg", 0.018),
  J("lHock", "Лев. скакательный", "lKnee", 70, 8, "leg", 0.018),
  J("tail1", "Хвост 1", "pelvis", 50, 20, "tail", 0.02),
  J("tail2", "Хвост 2", "tail1", 55, 15, "tail", 0.014),
  J("tail3", "Хвост 3", "tail2", 60, 15, "tail", 0.01),
];

const beastJoints: JointDef[] = [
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

export const SPECIES: Species[] = [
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
        j.id === "rAnkle" ? { ...j, parent: "rHock" } : j.id === "lAnkle" ? { ...j, parent: "lHock" } : j,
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
        j.id === "rAnkle" ? { ...j, parent: "rHock" } : j.id === "lAnkle" ? { ...j, parent: "lHock" } : j,
      ),
      J("rHock", "Пр. скакательный", "rKnee", 70, 8, "leg", 0.018),
      J("lHock", "Лев. скакательный", "lKnee", 70, 8, "leg", 0.018),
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
      J("rShoulder", "Пр. плечо", "neck", 140, 12, "arm", 0.026),
      J("rElbow", "Пр. локоть", "rShoulder", 145, 5, "arm", 0.018),
      J("rWrist", "Пр. кисть", "rElbow", 65, 12, "arm", 0.012),
      J("lShoulder", "Лев. плечо", "neck", 140, 12, "arm", 0.026),
      J("lElbow", "Лев. локоть", "lShoulder", 145, 5, "arm", 0.018),
      J("lWrist", "Лев. кисть", "lElbow", 65, 12, "arm", 0.012),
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
      J("rShoulder", "Пр. плечо", "neck", 150, 12, "arm", 0.028),
      J("rElbow", "Пр. локоть", "rShoulder", 150, 5, "arm", 0.02),
      J("rWrist", "Пр. кисть", "rElbow", 70, 12, "arm", 0.014),
      J("lShoulder", "Лев. плечо", "neck", 150, 12, "arm", 0.028),
      J("lElbow", "Лев. локоть", "lShoulder", 150, 5, "arm", 0.02),
      J("lWrist", "Лев. кисть", "lElbow", 70, 12, "arm", 0.014),
      J("tail1", "Хвост 1", "pelvis", 40, 15, "tail", 0.04),
      J("tail2", "Хвост 2", "tail1", 42, 12, "tail", 0.032),
      J("tail3", "Хвост 3", "tail2", 48, 12, "tail", 0.022),
      J("finL", "Плавник лев", "tail3", 35, 10, "fin", 0.01),
      J("finR", "Плавник пр", "tail3", 35, 10, "fin", 0.01),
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
      J("rShoulder", "Пр. плечо", "chest", 110, 15, "arm", 0.026),
      J("rElbow", "Пр. локоть", "rShoulder", 120, 8, "arm", 0.018),
      J("rWrist", "Пр. коготь", "rElbow", 60, 12, "arm", 0.014),
      J("lShoulder", "Лев. плечо", "chest", 110, 15, "arm", 0.026),
      J("lElbow", "Лев. локоть", "lShoulder", 120, 8, "arm", 0.018),
      J("lWrist", "Лев. коготь", "lElbow", 60, 12, "arm", 0.014),
      J("rWing", "Пр. крыло", "chest", 130, 20, "wing", 0.02),
      J("rWingMid", "Пр. крыло сгиб", "rWing", 80, 15, "wing", 0.012),
      J("rWingTip", "Пр. кончик", "rWingMid", 50, 15, "wing", 0.008),
      J("lWing", "Лев. крыло", "chest", 130, 20, "wing", 0.02),
      J("lWingMid", "Лев. крыло сгиб", "lWing", 80, 15, "wing", 0.012),
      J("lWingTip", "Лев. кончик", "lWingMid", 50, 15, "wing", 0.008),
      J("rHip", "Пр. бедро", "pelvis", 80, 12, "leg", 0.028),
      J("rKnee", "Пр. колено", "rHip", 90, 6, "leg", 0.018),
      J("rHock", "Пр. скакательный", "rKnee", 55, 8, "leg", 0.014),
      J("rAnkle", "Пр. лапа", "rHock", 30, 8, "leg", 0.012),
      J("lHip", "Лев. бедро", "pelvis", 80, 12, "leg", 0.028),
      J("lKnee", "Лев. колено", "lHip", 90, 6, "leg", 0.018),
      J("lHock", "Лев. скакательный", "lKnee", 55, 8, "leg", 0.014),
      J("lAnkle", "Лев. лапа", "lHock", 30, 8, "leg", 0.012),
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
      J("rWing", "Пр. крыло", "neck", 120, 20, "wing", 0.01),
      J("rWingTip", "Пр. кончик", "rWing", 40, 15, "wing", 0.006),
      J("lWing", "Лев. крыло", "neck", 120, 20, "wing", 0.01),
      J("lWingTip", "Лев. кончик", "lWing", 40, 15, "wing", 0.006),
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

export function speciesById(id: SpeciesId): Species {
  return SPECIES.find((s) => s.id === id) ?? SPECIES[0];
}

export function clonePose(poseMap: Pose): Pose {
  const next: Pose = {};
  for (const [k, v] of Object.entries(poseMap)) next[k] = { x: v.x, y: v.y };
  return next;
}

const RAD = Math.PI / 180;

function wrap(a: number) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

function clamp(n: number, a: number, b: number) {
  return Math.min(b, Math.max(a, n));
}

export function boneLength(species: Species, poseMap: Pose, id: string): number {
  const joint = species.joints.find((j) => j.id === id);
  if (!joint?.parent) return 0;
  const a = poseMap[joint.parent];
  const b = poseMap[id];
  if (!a || !b) return 0.08;
  return Math.hypot(b.x - a.x, b.y - a.y) || 0.08;
}

export function restLengths(species: Species, poseMap: Pose): Record<string, number> {
  const lens: Record<string, number> = {};
  for (const j of species.joints) lens[j.id] = boneLength(species, poseMap, j.id);
  return lens;
}

/** Move one joint. Children follow. Bone length stays. Optional angle limits. */
export function dragJoint(
  species: Species,
  poseMap: Pose,
  lengths: Record<string, number>,
  id: string,
  tx: number,
  ty: number,
  limits: boolean,
): Pose {
  const next = clonePose(poseMap);
  const joint = species.joints.find((j) => j.id === id);
  if (!joint || !next[id]) return next;
  const old = { ...next[id] };
  if (!joint.parent || !next[joint.parent]) {
    next[id] = { x: clamp(tx, 0.02, 0.98), y: clamp(ty, 0.02, 0.98) };
  } else {
    const p = next[joint.parent];
    const parentDef = species.joints.find((j) => j.id === joint.parent);
    let ang = Math.atan2(ty - p.y, tx - p.x);
    const len = lengths[id] || 0.08;
    if (limits && parentDef?.parent && next[parentDef.parent]) {
      const g = next[parentDef.parent];
      const pang = Math.atan2(p.y - g.y, p.x - g.x);
      const delta = wrap(ang - pang);
      const sign = delta < 0 ? -1 : 1;
      const cone = Math.min(Math.abs(delta), joint.flex * RAD);
      ang = pang + sign * cone;
    }
    next[id] = {
      x: clamp(p.x + Math.cos(ang) * len, 0.02, 0.98),
      y: clamp(p.y + Math.sin(ang) * len, 0.02, 0.98),
    };
  }
  const dx = next[id].x - old.x;
  const dy = next[id].y - old.y;
  const kids = descendantIds(species, id);
  for (const kid of kids) {
    if (!next[kid]) continue;
    next[kid] = {
      x: clamp(next[kid].x + dx, 0.02, 0.98),
      y: clamp(next[kid].y + dy, 0.02, 0.98),
    };
  }
  return next;
}

function descendantIds(species: Species, id: string): string[] {
  const out: string[] = [];
  const walk = (parent: string) => {
    for (const j of species.joints) {
      if (j.parent === parent) {
        out.push(j.id);
        walk(j.id);
      }
    }
  };
  walk(id);
  return out;
}

export function flipPose(species: Species, poseMap: Pose): Pose {
  const next = clonePose(poseMap);
  for (const id of Object.keys(next)) next[id] = { x: 1 - next[id].x, y: next[id].y };
  const seen = new Set<string>();
  for (const j of species.joints) {
    if (seen.has(j.id) || !j.id.startsWith("r")) continue;
    const other = "l" + j.id.slice(1);
    if (!next[other]) continue;
    seen.add(j.id);
    seen.add(other);
    const tmp = next[j.id];
    next[j.id] = next[other];
    next[other] = tmp;
  }
  // centaur fr/fl rr/rl
  const pairs: [string, string][] = [
    ["frHip", "flHip"],
    ["frKnee", "flKnee"],
    ["frHoof", "flHoof"],
    ["rrHip", "rlHip"],
    ["rrKnee", "rlKnee"],
    ["rrHock", "rlHock"],
    ["rrHoof", "rlHoof"],
    ["finL", "finR"],
  ];
  for (const [a, b] of pairs) {
    if (!next[a] || !next[b]) continue;
    const tmp = next[a];
    next[a] = next[b];
    next[b] = tmp;
  }
  return next;
}

const KIND_COLOR: Record<JointKind, [string, string]> = {
  head: ["#f3d5c4", "#c9957a"],
  torso: ["#e7c2ad", "#b98b74"],
  arm: ["#f0cbb8", "#c4927c"],
  leg: ["#e4bba6", "#b88870"],
  tail: ["#d7a892", "#a87560"],
  wing: ["#c9b6e8", "#8d78c4"],
  fin: ["#9fd8cf", "#5eaaa0"],
  snout: ["#efc3b0", "#c48b74"],
};

export type DrawOpts = {
  labels: boolean;
  active: string | null;
  mannequin: boolean;
};

export function renderPose(
  ctx: CanvasRenderingContext2D,
  species: Species,
  poseMap: Pose,
  w: number,
  h: number,
  opts: DrawOpts,
) {
  ctx.fillStyle = "#000";
  ctx.fillRect(0, 0, w, h);
  const X = (id: string) => (poseMap[id]?.x ?? 0.5) * w;
  const Y = (id: string) => (poseMap[id]?.y ?? 0.5) * h;

  if (opts.mannequin) {
    for (const poly of species.membranes) {
      ctx.beginPath();
      poly.forEach((id, i) => (i === 0 ? ctx.moveTo(X(id), Y(id)) : ctx.lineTo(X(id), Y(id))));
      ctx.closePath();
      ctx.fillStyle = "rgba(150, 130, 200, 0.35)";
      ctx.fill();
      ctx.strokeStyle = "rgba(210, 200, 240, 0.7)";
      ctx.lineWidth = Math.max(1, w * 0.003);
      ctx.stroke();
    }
    const torso = species.joints.filter((j) => j.kind === "torso");
    if (torso.length >= 2) {
      ctx.beginPath();
      torso.forEach((j, i) => (i === 0 ? ctx.moveTo(X(j.id), Y(j.id)) : ctx.lineTo(X(j.id), Y(j.id))));
      ctx.strokeStyle = "rgba(0,0,0,0.01)";
      ctx.stroke();
    }
    for (const joint of species.joints) {
      if (!joint.parent || !poseMap[joint.id] || !poseMap[joint.parent]) continue;
      const thick = joint.thick * h;
      const x0 = X(joint.parent);
      const y0 = Y(joint.parent);
      const x1 = X(joint.id);
      const y1 = Y(joint.id);
      const [c0, c1] = KIND_COLOR[joint.kind];
      const grad = ctx.createLinearGradient(x0, y0, x1, y1);
      grad.addColorStop(0, c0);
      grad.addColorStop(1, c1);
      ctx.strokeStyle = grad;
      ctx.lineWidth = thick * 2;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.lineTo(x1, y1);
      ctx.stroke();
      ctx.strokeStyle = "rgba(255,255,255,0.18)";
      ctx.lineWidth = Math.max(1, thick * 0.35);
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.lineTo(x1, y1);
      ctx.stroke();
    }
    for (const joint of species.joints) {
      if (!poseMap[joint.id]) continue;
      const r = Math.max(3, joint.thick * h * (joint.kind === "head" ? 2.4 : 0.95));
      const x = X(joint.id);
      const y = Y(joint.id);
      const g = ctx.createRadialGradient(x - r * 0.3, y - r * 0.3, r * 0.2, x, y, r);
      g.addColorStop(0, "#fff4ec");
      g.addColorStop(1, KIND_COLOR[joint.kind][1]);
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fillStyle = opts.active === joint.id ? "#ffffff" : g;
      ctx.fill();
    }
  } else {
    for (const joint of species.joints) {
      if (!joint.parent || !poseMap[joint.id] || !poseMap[joint.parent]) continue;
      ctx.beginPath();
      ctx.moveTo(X(joint.parent), Y(joint.parent));
      ctx.lineTo(X(joint.id), Y(joint.id));
      ctx.strokeStyle = KIND_COLOR[joint.kind][1];
      ctx.lineWidth = Math.max(3, w * 0.008);
      ctx.lineCap = "round";
      ctx.stroke();
    }
    for (const joint of species.joints) {
      if (!poseMap[joint.id]) continue;
      ctx.beginPath();
      ctx.arc(X(joint.id), Y(joint.id), Math.max(4, w * 0.008), 0, Math.PI * 2);
      ctx.fillStyle = opts.active === joint.id ? "#fff" : "#ff4d6d";
      ctx.fill();
    }
  }

  if (opts.labels) {
    ctx.fillStyle = "#fff";
    ctx.font = `${Math.max(11, Math.round(w / 70))}px sans-serif`;
    for (const joint of species.joints) {
      if (!poseMap[joint.id]) continue;
      ctx.fillText(joint.label, X(joint.id) + 6, Y(joint.id) - 6);
    }
  }
}

export function poseJson(species: Species, poseMap: Pose, w: number, h: number) {
  return {
    species: species.id,
    width: w,
    height: h,
    joints: species.joints.map((j) => ({
      id: j.id,
      label: j.label,
      parent: j.parent,
      kind: j.kind,
      x: (poseMap[j.id]?.x ?? 0) * w,
      y: (poseMap[j.id]?.y ?? 0) * h,
    })),
  };
}
