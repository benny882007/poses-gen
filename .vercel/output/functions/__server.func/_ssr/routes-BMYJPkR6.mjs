import { i as __toESM } from "../_runtime.mjs";
import { K as require_react, b as require_jsx_runtime } from "../_libs/@tanstack/react-router+[...].mjs";
//#region node_modules/.nitro/vite/services/ssr/assets/routes-BMYJPkR6.js
var import_react = /* @__PURE__ */ __toESM(require_react());
var import_jsx_runtime = require_jsx_runtime();
var J = (id, label, parent, flex, hyperext, kind, thick) => ({
	id,
	label,
	parent,
	flex,
	hyperext,
	kind,
	thick
});
function pose(pairs) {
	const out = {};
	for (const [id, x, y] of pairs) out[id] = {
		x,
		y
	};
	return out;
}
var humanJoints = [
	J("pelvis", "Таз", null, 0, 0, "torso", .055),
	J("neck", "Шея", "pelvis", 28, 8, "torso", .028),
	J("head", "Голова", "neck", 35, 10, "head", .04),
	J("nose", "Нос", "head", 25, 8, "snout", .012),
	J("rShoulder", "Пр. плечо", "neck", 150, 15, "arm", .032),
	J("rElbow", "Пр. локоть", "rShoulder", 150, 6, "arm", .024),
	J("rWrist", "Пр. кисть", "rElbow", 70, 15, "arm", .016),
	J("lShoulder", "Лев. плечо", "neck", 150, 15, "arm", .032),
	J("lElbow", "Лев. локоть", "lShoulder", 150, 6, "arm", .024),
	J("lWrist", "Лев. кисть", "lElbow", 70, 15, "arm", .016),
	J("rHip", "Пр. бедро", "pelvis", 120, 12, "leg", .034),
	J("rKnee", "Пр. колено", "rHip", 150, 4, "leg", .026),
	J("rAnkle", "Пр. стопа", "rKnee", 50, 20, "leg", .016),
	J("lHip", "Лев. бедро", "pelvis", 120, 12, "leg", .034),
	J("lKnee", "Лев. колено", "lHip", 150, 4, "leg", .026),
	J("lAnkle", "Лев. стопа", "lKnee", 50, 20, "leg", .016)
];
var anthroExtra = [
	J("muzzle", "Морда", "nose", 20, 5, "snout", .014),
	J("rHock", "Пр. скакательный", "rKnee", 70, 8, "leg", .018),
	J("lHock", "Лев. скакательный", "lKnee", 70, 8, "leg", .018),
	J("tail1", "Хвост 1", "pelvis", 50, 20, "tail", .02),
	J("tail2", "Хвост 2", "tail1", 55, 15, "tail", .014),
	J("tail3", "Хвост 3", "tail2", 60, 15, "tail", .01)
];
var beastJoints = [
	J("pelvis", "Крестец", null, 0, 0, "torso", .05),
	J("spine", "Спина", "pelvis", 30, 12, "torso", .048),
	J("withers", "Холка", "spine", 28, 10, "torso", .046),
	J("neck", "Шея", "withers", 45, 12, "torso", .03),
	J("head", "Голова", "neck", 40, 10, "head", .036),
	J("muzzle", "Морда", "head", 18, 6, "snout", .016),
	J("rShoulder", "Пр. лопатка", "withers", 70, 15, "leg", .028),
	J("rElbow", "Пр. локоть", "rShoulder", 80, 8, "leg", .02),
	J("rWrist", "Пр. запястье", "rElbow", 40, 12, "leg", .014),
	J("rPaw", "Пр. лапа", "rWrist", 30, 10, "leg", .012),
	J("lShoulder", "Лев. лопатка", "withers", 70, 15, "leg", .028),
	J("lElbow", "Лев. локоть", "lShoulder", 80, 8, "leg", .02),
	J("lWrist", "Лев. запястье", "lElbow", 40, 12, "leg", .014),
	J("lPaw", "Лев. лапа", "lWrist", 30, 10, "leg", .012),
	J("rHip", "Пр. бедро", "pelvis", 70, 12, "leg", .03),
	J("rKnee", "Пр. колено", "rHip", 80, 6, "leg", .02),
	J("rHock", "Пр. скакательный", "rKnee", 55, 8, "leg", .014),
	J("rHoof", "Пр. лапа зад", "rHock", 25, 8, "leg", .012),
	J("lHip", "Лев. бедро", "pelvis", 70, 12, "leg", .03),
	J("lKnee", "Лев. колено", "lHip", 80, 6, "leg", .02),
	J("lHock", "Лев. скакательный", "lKnee", 55, 8, "leg", .014),
	J("lHoof", "Лев. лапа зад", "lHock", 25, 8, "leg", .012),
	J("tail1", "Хвост 1", "pelvis", 45, 20, "tail", .018),
	J("tail2", "Хвост 2", "tail1", 50, 15, "tail", .012),
	J("tail3", "Хвост 3", "tail2", 55, 12, "tail", .008)
];
var SPECIES = [
	{
		id: "human",
		label: "Человек",
		blurb: "Локти и колени почти не разгибаются назад",
		joints: humanJoints,
		membranes: [],
		presets: [{
			id: "stand",
			label: "Стоя",
			pose: pose([
				[
					"pelvis",
					.5,
					.52
				],
				[
					"neck",
					.5,
					.28
				],
				[
					"head",
					.5,
					.16
				],
				[
					"nose",
					.56,
					.17
				],
				[
					"rShoulder",
					.4,
					.3
				],
				[
					"rElbow",
					.36,
					.42
				],
				[
					"rWrist",
					.34,
					.54
				],
				[
					"lShoulder",
					.6,
					.3
				],
				[
					"lElbow",
					.64,
					.42
				],
				[
					"lWrist",
					.66,
					.54
				],
				[
					"rHip",
					.44,
					.54
				],
				[
					"rKnee",
					.43,
					.7
				],
				[
					"rAnkle",
					.42,
					.86
				],
				[
					"lHip",
					.56,
					.54
				],
				[
					"lKnee",
					.57,
					.7
				],
				[
					"lAnkle",
					.58,
					.86
				]
			])
		}, {
			id: "sit",
			label: "Сидя",
			pose: pose([
				[
					"pelvis",
					.48,
					.5
				],
				[
					"neck",
					.5,
					.3
				],
				[
					"head",
					.52,
					.18
				],
				[
					"nose",
					.58,
					.19
				],
				[
					"rShoulder",
					.4,
					.32
				],
				[
					"rElbow",
					.32,
					.4
				],
				[
					"rWrist",
					.3,
					.5
				],
				[
					"lShoulder",
					.6,
					.32
				],
				[
					"lElbow",
					.7,
					.38
				],
				[
					"lWrist",
					.74,
					.46
				],
				[
					"rHip",
					.44,
					.52
				],
				[
					"rKnee",
					.34,
					.58
				],
				[
					"rAnkle",
					.32,
					.7
				],
				[
					"lHip",
					.56,
					.52
				],
				[
					"lKnee",
					.66,
					.58
				],
				[
					"lAnkle",
					.68,
					.7
				]
			])
		}]
	},
	{
		id: "anthro",
		label: "Антро",
		blurb: "Морда, хвост, скакательные суставы",
		joints: [...humanJoints.map((j) => j.id === "rAnkle" ? {
			...j,
			parent: "rHock"
		} : j.id === "lAnkle" ? {
			...j,
			parent: "lHock"
		} : j), ...anthroExtra],
		membranes: [],
		presets: [{
			id: "stand",
			label: "Стоя",
			pose: pose([
				[
					"pelvis",
					.5,
					.5
				],
				[
					"neck",
					.5,
					.28
				],
				[
					"head",
					.52,
					.16
				],
				[
					"nose",
					.58,
					.17
				],
				[
					"muzzle",
					.66,
					.18
				],
				[
					"rShoulder",
					.4,
					.3
				],
				[
					"rElbow",
					.35,
					.42
				],
				[
					"rWrist",
					.33,
					.52
				],
				[
					"lShoulder",
					.6,
					.3
				],
				[
					"lElbow",
					.66,
					.4
				],
				[
					"lWrist",
					.7,
					.48
				],
				[
					"rHip",
					.44,
					.52
				],
				[
					"rKnee",
					.4,
					.66
				],
				[
					"rHock",
					.46,
					.76
				],
				[
					"rAnkle",
					.4,
					.88
				],
				[
					"lHip",
					.56,
					.52
				],
				[
					"lKnee",
					.6,
					.66
				],
				[
					"lHock",
					.54,
					.76
				],
				[
					"lAnkle",
					.6,
					.88
				],
				[
					"tail1",
					.42,
					.58
				],
				[
					"tail2",
					.34,
					.66
				],
				[
					"tail3",
					.28,
					.58
				]
			])
		}]
	},
	{
		id: "beast",
		label: "Животное",
		blurb: "Четвероногое: лопатки, скакательные, хвост",
		joints: beastJoints,
		membranes: [],
		presets: [{
			id: "stand",
			label: "Стоя",
			pose: pose([
				[
					"pelvis",
					.58,
					.42
				],
				[
					"spine",
					.46,
					.4
				],
				[
					"withers",
					.34,
					.38
				],
				[
					"neck",
					.28,
					.3
				],
				[
					"head",
					.22,
					.24
				],
				[
					"muzzle",
					.14,
					.26
				],
				[
					"rShoulder",
					.32,
					.42
				],
				[
					"rElbow",
					.3,
					.56
				],
				[
					"rWrist",
					.32,
					.68
				],
				[
					"rPaw",
					.3,
					.82
				],
				[
					"lShoulder",
					.38,
					.44
				],
				[
					"lElbow",
					.4,
					.58
				],
				[
					"lWrist",
					.42,
					.7
				],
				[
					"lPaw",
					.44,
					.84
				],
				[
					"rHip",
					.6,
					.46
				],
				[
					"rKnee",
					.66,
					.58
				],
				[
					"rHock",
					.6,
					.7
				],
				[
					"rHoof",
					.64,
					.84
				],
				[
					"lHip",
					.54,
					.48
				],
				[
					"lKnee",
					.5,
					.6
				],
				[
					"lHock",
					.54,
					.72
				],
				[
					"lHoof",
					.5,
					.86
				],
				[
					"tail1",
					.68,
					.4
				],
				[
					"tail2",
					.76,
					.36
				],
				[
					"tail3",
					.84,
					.32
				]
			])
		}]
	},
	{
		id: "hybrid",
		label: "Получеловек",
		blurb: "Человеческий верх, звериные ноги и хвост",
		joints: [
			...humanJoints.map((j) => j.id === "rAnkle" ? {
				...j,
				parent: "rHock"
			} : j.id === "lAnkle" ? {
				...j,
				parent: "lHock"
			} : j),
			J("rHock", "Пр. скакательный", "rKnee", 70, 8, "leg", .018),
			J("lHock", "Лев. скакательный", "lKnee", 70, 8, "leg", .018),
			J("tail1", "Хвост 1", "pelvis", 50, 18, "tail", .018),
			J("tail2", "Хвост 2", "tail1", 55, 14, "tail", .012),
			J("tail3", "Хвост 3", "tail2", 60, 12, "tail", .008)
		],
		membranes: [],
		presets: [{
			id: "stand",
			label: "Стоя",
			pose: pose([
				[
					"pelvis",
					.5,
					.48
				],
				[
					"neck",
					.5,
					.26
				],
				[
					"head",
					.5,
					.14
				],
				[
					"nose",
					.56,
					.15
				],
				[
					"rShoulder",
					.4,
					.28
				],
				[
					"rElbow",
					.34,
					.4
				],
				[
					"rWrist",
					.32,
					.5
				],
				[
					"lShoulder",
					.6,
					.28
				],
				[
					"lElbow",
					.66,
					.38
				],
				[
					"lWrist",
					.7,
					.46
				],
				[
					"rHip",
					.44,
					.5
				],
				[
					"rKnee",
					.4,
					.64
				],
				[
					"rHock",
					.46,
					.74
				],
				[
					"rAnkle",
					.4,
					.88
				],
				[
					"lHip",
					.56,
					.5
				],
				[
					"lKnee",
					.6,
					.64
				],
				[
					"lHock",
					.54,
					.74
				],
				[
					"lAnkle",
					.6,
					.88
				],
				[
					"tail1",
					.4,
					.56
				],
				[
					"tail2",
					.32,
					.64
				],
				[
					"tail3",
					.26,
					.56
				]
			])
		}]
	},
	{
		id: "centaur",
		label: "Кентавр",
		blurb: "Человеческий торс на лошадином корпусе",
		joints: [
			J("horsePelvis", "Круп", null, 0, 0, "torso", .05),
			J("horseSpine", "Спина", "horsePelvis", 22, 8, "torso", .048),
			J("withers", "Холка", "horseSpine", 18, 8, "torso", .044),
			J("pelvis", "Пояс", "withers", 20, 6, "torso", .04),
			J("neck", "Шея", "pelvis", 30, 8, "torso", .026),
			J("head", "Голова", "neck", 35, 10, "head", .034),
			J("nose", "Нос", "head", 20, 6, "snout", .01),
			J("rShoulder", "Пр. плечо", "neck", 140, 12, "arm", .026),
			J("rElbow", "Пр. локоть", "rShoulder", 145, 5, "arm", .018),
			J("rWrist", "Пр. кисть", "rElbow", 65, 12, "arm", .012),
			J("lShoulder", "Лев. плечо", "neck", 140, 12, "arm", .026),
			J("lElbow", "Лев. локоть", "lShoulder", 145, 5, "arm", .018),
			J("lWrist", "Лев. кисть", "lElbow", 65, 12, "arm", .012),
			J("frHip", "Пр. перед", "withers", 50, 10, "leg", .024),
			J("frKnee", "Пр. перед колено", "frHip", 60, 6, "leg", .016),
			J("frHoof", "Пр. перед копыто", "frKnee", 30, 8, "leg", .012),
			J("flHip", "Лев. перед", "withers", 50, 10, "leg", .024),
			J("flKnee", "Лев. перед колено", "flHip", 60, 6, "leg", .016),
			J("flHoof", "Лев. перед копыто", "flKnee", 30, 8, "leg", .012),
			J("rrHip", "Пр. зад", "horsePelvis", 55, 10, "leg", .026),
			J("rrKnee", "Пр. зад колено", "rrHip", 70, 5, "leg", .016),
			J("rrHock", "Пр. скакательный", "rrKnee", 50, 6, "leg", .013),
			J("rrHoof", "Пр. зад копыто", "rrHock", 24, 6, "leg", .011),
			J("rlHip", "Лев. зад", "horsePelvis", 55, 10, "leg", .026),
			J("rlKnee", "Лев. зад колено", "rlHip", 70, 5, "leg", .016),
			J("rlHock", "Лев. скакательный", "rlKnee", 50, 6, "leg", .013),
			J("rlHoof", "Лев. зад копыто", "rlHock", 24, 6, "leg", .011),
			J("tail1", "Хвост 1", "horsePelvis", 40, 18, "tail", .012),
			J("tail2", "Хвост 2", "tail1", 50, 14, "tail", .008)
		],
		membranes: [],
		presets: [{
			id: "stand",
			label: "Стоя",
			pose: pose([
				[
					"horsePelvis",
					.66,
					.48
				],
				[
					"horseSpine",
					.52,
					.46
				],
				[
					"withers",
					.4,
					.44
				],
				[
					"pelvis",
					.38,
					.32
				],
				[
					"neck",
					.36,
					.22
				],
				[
					"head",
					.34,
					.12
				],
				[
					"nose",
					.4,
					.13
				],
				[
					"rShoulder",
					.3,
					.24
				],
				[
					"rElbow",
					.26,
					.34
				],
				[
					"rWrist",
					.24,
					.42
				],
				[
					"lShoulder",
					.44,
					.24
				],
				[
					"lElbow",
					.48,
					.33
				],
				[
					"lWrist",
					.5,
					.42
				],
				[
					"frHip",
					.36,
					.5
				],
				[
					"frKnee",
					.34,
					.66
				],
				[
					"frHoof",
					.36,
					.84
				],
				[
					"flHip",
					.46,
					.5
				],
				[
					"flKnee",
					.48,
					.66
				],
				[
					"flHoof",
					.5,
					.84
				],
				[
					"rrHip",
					.68,
					.52
				],
				[
					"rrKnee",
					.74,
					.64
				],
				[
					"rrHock",
					.68,
					.74
				],
				[
					"rrHoof",
					.72,
					.86
				],
				[
					"rlHip",
					.6,
					.54
				],
				[
					"rlKnee",
					.56,
					.66
				],
				[
					"rlHock",
					.6,
					.76
				],
				[
					"rlHoof",
					.56,
					.88
				],
				[
					"tail1",
					.76,
					.46
				],
				[
					"tail2",
					.84,
					.52
				]
			])
		}]
	},
	{
		id: "mermaid",
		label: "Русалка",
		blurb: "Руки человека, хвост гнётся волной",
		joints: [
			J("pelvis", "Пояс", null, 0, 0, "torso", .05),
			J("neck", "Шея", "pelvis", 30, 8, "torso", .028),
			J("head", "Голова", "neck", 36, 10, "head", .038),
			J("nose", "Нос", "head", 22, 6, "snout", .01),
			J("rShoulder", "Пр. плечо", "neck", 150, 12, "arm", .028),
			J("rElbow", "Пр. локоть", "rShoulder", 150, 5, "arm", .02),
			J("rWrist", "Пр. кисть", "rElbow", 70, 12, "arm", .014),
			J("lShoulder", "Лев. плечо", "neck", 150, 12, "arm", .028),
			J("lElbow", "Лев. локоть", "lShoulder", 150, 5, "arm", .02),
			J("lWrist", "Лев. кисть", "lElbow", 70, 12, "arm", .014),
			J("tail1", "Хвост 1", "pelvis", 40, 15, "tail", .04),
			J("tail2", "Хвост 2", "tail1", 42, 12, "tail", .032),
			J("tail3", "Хвост 3", "tail2", 48, 12, "tail", .022),
			J("finL", "Плавник лев", "tail3", 35, 10, "fin", .01),
			J("finR", "Плавник пр", "tail3", 35, 10, "fin", .01)
		],
		membranes: [[
			"tail3",
			"finL",
			"finR"
		]],
		presets: [{
			id: "float",
			label: "В воде",
			pose: pose([
				[
					"pelvis",
					.5,
					.46
				],
				[
					"neck",
					.5,
					.28
				],
				[
					"head",
					.5,
					.16
				],
				[
					"nose",
					.56,
					.17
				],
				[
					"rShoulder",
					.4,
					.3
				],
				[
					"rElbow",
					.32,
					.38
				],
				[
					"rWrist",
					.28,
					.32
				],
				[
					"lShoulder",
					.6,
					.3
				],
				[
					"lElbow",
					.68,
					.36
				],
				[
					"lWrist",
					.74,
					.3
				],
				[
					"tail1",
					.5,
					.6
				],
				[
					"tail2",
					.54,
					.72
				],
				[
					"tail3",
					.48,
					.84
				],
				[
					"finL",
					.38,
					.92
				],
				[
					"finR",
					.58,
					.92
				]
			])
		}]
	},
	{
		id: "dragon",
		label: "Дракон",
		blurb: "Крылья, хвост, шея и когтистые лапы",
		joints: [
			J("pelvis", "Таз", null, 0, 0, "torso", .05),
			J("spine", "Спина", "pelvis", 30, 10, "torso", .046),
			J("chest", "Грудь", "spine", 24, 8, "torso", .05),
			J("neck", "Шея", "chest", 40, 12, "torso", .028),
			J("head", "Голова", "neck", 35, 10, "head", .034),
			J("muzzle", "Морда", "head", 16, 5, "snout", .014),
			J("rShoulder", "Пр. плечо", "chest", 110, 15, "arm", .026),
			J("rElbow", "Пр. локоть", "rShoulder", 120, 8, "arm", .018),
			J("rWrist", "Пр. коготь", "rElbow", 60, 12, "arm", .014),
			J("lShoulder", "Лев. плечо", "chest", 110, 15, "arm", .026),
			J("lElbow", "Лев. локоть", "lShoulder", 120, 8, "arm", .018),
			J("lWrist", "Лев. коготь", "lElbow", 60, 12, "arm", .014),
			J("rWing", "Пр. крыло", "chest", 130, 20, "wing", .02),
			J("rWingMid", "Пр. крыло сгиб", "rWing", 80, 15, "wing", .012),
			J("rWingTip", "Пр. кончик", "rWingMid", 50, 15, "wing", .008),
			J("lWing", "Лев. крыло", "chest", 130, 20, "wing", .02),
			J("lWingMid", "Лев. крыло сгиб", "lWing", 80, 15, "wing", .012),
			J("lWingTip", "Лев. кончик", "lWingMid", 50, 15, "wing", .008),
			J("rHip", "Пр. бедро", "pelvis", 80, 12, "leg", .028),
			J("rKnee", "Пр. колено", "rHip", 90, 6, "leg", .018),
			J("rHock", "Пр. скакательный", "rKnee", 55, 8, "leg", .014),
			J("rAnkle", "Пр. лапа", "rHock", 30, 8, "leg", .012),
			J("lHip", "Лев. бедро", "pelvis", 80, 12, "leg", .028),
			J("lKnee", "Лев. колено", "lHip", 90, 6, "leg", .018),
			J("lHock", "Лев. скакательный", "lKnee", 55, 8, "leg", .014),
			J("lAnkle", "Лев. лапа", "lHock", 30, 8, "leg", .012),
			J("tail1", "Хвост 1", "pelvis", 40, 16, "tail", .022),
			J("tail2", "Хвост 2", "tail1", 45, 14, "tail", .016),
			J("tail3", "Хвост 3", "tail2", 50, 12, "tail", .012),
			J("tail4", "Хвост 4", "tail3", 55, 12, "tail", .008)
		],
		membranes: [[
			"chest",
			"rWing",
			"rWingMid",
			"rWingTip"
		], [
			"chest",
			"lWing",
			"lWingMid",
			"lWingTip"
		]],
		presets: [{
			id: "stand",
			label: "Стоя",
			pose: pose([
				[
					"pelvis",
					.5,
					.52
				],
				[
					"spine",
					.5,
					.42
				],
				[
					"chest",
					.5,
					.32
				],
				[
					"neck",
					.52,
					.22
				],
				[
					"head",
					.56,
					.14
				],
				[
					"muzzle",
					.66,
					.15
				],
				[
					"rShoulder",
					.4,
					.34
				],
				[
					"rElbow",
					.34,
					.44
				],
				[
					"rWrist",
					.3,
					.52
				],
				[
					"lShoulder",
					.6,
					.34
				],
				[
					"lElbow",
					.66,
					.44
				],
				[
					"lWrist",
					.7,
					.52
				],
				[
					"rWing",
					.32,
					.24
				],
				[
					"rWingMid",
					.18,
					.16
				],
				[
					"rWingTip",
					.08,
					.28
				],
				[
					"lWing",
					.68,
					.24
				],
				[
					"lWingMid",
					.82,
					.16
				],
				[
					"lWingTip",
					.92,
					.28
				],
				[
					"rHip",
					.44,
					.54
				],
				[
					"rKnee",
					.4,
					.66
				],
				[
					"rHock",
					.46,
					.76
				],
				[
					"rAnkle",
					.4,
					.88
				],
				[
					"lHip",
					.56,
					.54
				],
				[
					"lKnee",
					.6,
					.66
				],
				[
					"lHock",
					.54,
					.76
				],
				[
					"lAnkle",
					.6,
					.88
				],
				[
					"tail1",
					.42,
					.58
				],
				[
					"tail2",
					.34,
					.66
				],
				[
					"tail3",
					.26,
					.6
				],
				[
					"tail4",
					.2,
					.5
				]
			])
		}]
	},
	{
		id: "fairy",
		label: "Фея",
		blurb: "Крупная голова, тонкие руки, крылья",
		joints: [
			...humanJoints.map((j) => ({
				...j,
				thick: j.thick * .72
			})),
			J("rWing", "Пр. крыло", "neck", 120, 20, "wing", .01),
			J("rWingTip", "Пр. кончик", "rWing", 40, 15, "wing", .006),
			J("lWing", "Лев. крыло", "neck", 120, 20, "wing", .01),
			J("lWingTip", "Лев. кончик", "lWing", 40, 15, "wing", .006)
		],
		membranes: [[
			"neck",
			"rWing",
			"rWingTip"
		], [
			"neck",
			"lWing",
			"lWingTip"
		]],
		presets: [{
			id: "stand",
			label: "Парит",
			pose: pose([
				[
					"pelvis",
					.5,
					.56
				],
				[
					"neck",
					.5,
					.36
				],
				[
					"head",
					.5,
					.2
				],
				[
					"nose",
					.56,
					.22
				],
				[
					"rShoulder",
					.42,
					.38
				],
				[
					"rElbow",
					.34,
					.46
				],
				[
					"rWrist",
					.3,
					.4
				],
				[
					"lShoulder",
					.58,
					.38
				],
				[
					"lElbow",
					.66,
					.46
				],
				[
					"lWrist",
					.7,
					.4
				],
				[
					"rHip",
					.46,
					.58
				],
				[
					"rKnee",
					.44,
					.7
				],
				[
					"rAnkle",
					.46,
					.84
				],
				[
					"lHip",
					.54,
					.58
				],
				[
					"lKnee",
					.56,
					.7
				],
				[
					"lAnkle",
					.54,
					.84
				],
				[
					"rWing",
					.34,
					.28
				],
				[
					"rWingTip",
					.18,
					.4
				],
				[
					"lWing",
					.66,
					.28
				],
				[
					"lWingTip",
					.82,
					.4
				]
			])
		}]
	}
];
function speciesById(id) {
	return SPECIES.find((s) => s.id === id) ?? SPECIES[0];
}
function clonePose(poseMap) {
	const next = {};
	for (const [k, v] of Object.entries(poseMap)) next[k] = {
		x: v.x,
		y: v.y
	};
	return next;
}
var RAD = Math.PI / 180;
function wrap(a) {
	while (a > Math.PI) a -= Math.PI * 2;
	while (a < -Math.PI) a += Math.PI * 2;
	return a;
}
function clamp(n, a, b) {
	return Math.min(b, Math.max(a, n));
}
function boneLength(species, poseMap, id) {
	const joint = species.joints.find((j) => j.id === id);
	if (!joint?.parent) return 0;
	const a = poseMap[joint.parent];
	const b = poseMap[id];
	if (!a || !b) return .08;
	return Math.hypot(b.x - a.x, b.y - a.y) || .08;
}
function restLengths(species, poseMap) {
	const lens = {};
	for (const j of species.joints) lens[j.id] = boneLength(species, poseMap, j.id);
	return lens;
}
/** Move one joint. Children follow. Bone length stays. Optional angle limits. */
function dragJoint(species, poseMap, lengths, id, tx, ty, limits) {
	const next = clonePose(poseMap);
	const joint = species.joints.find((j) => j.id === id);
	if (!joint || !next[id]) return next;
	const old = { ...next[id] };
	if (!joint.parent || !next[joint.parent]) next[id] = {
		x: clamp(tx, .02, .98),
		y: clamp(ty, .02, .98)
	};
	else {
		const p = next[joint.parent];
		const parentDef = species.joints.find((j) => j.id === joint.parent);
		let ang = Math.atan2(ty - p.y, tx - p.x);
		const len = lengths[id] || .08;
		if (limits && parentDef?.parent && next[parentDef.parent]) {
			const g = next[parentDef.parent];
			const pang = Math.atan2(p.y - g.y, p.x - g.x);
			const delta = wrap(ang - pang);
			ang = pang + (delta < 0 ? -1 : 1) * Math.min(Math.abs(delta), joint.flex * RAD);
		}
		next[id] = {
			x: clamp(p.x + Math.cos(ang) * len, .02, .98),
			y: clamp(p.y + Math.sin(ang) * len, .02, .98)
		};
	}
	const dx = next[id].x - old.x;
	const dy = next[id].y - old.y;
	const kids = descendantIds(species, id);
	for (const kid of kids) {
		if (!next[kid]) continue;
		next[kid] = {
			x: clamp(next[kid].x + dx, .02, .98),
			y: clamp(next[kid].y + dy, .02, .98)
		};
	}
	return next;
}
function descendantIds(species, id) {
	const out = [];
	const walk = (parent) => {
		for (const j of species.joints) if (j.parent === parent) {
			out.push(j.id);
			walk(j.id);
		}
	};
	walk(id);
	return out;
}
function flipPose(species, poseMap) {
	const next = clonePose(poseMap);
	for (const id of Object.keys(next)) next[id] = {
		x: 1 - next[id].x,
		y: next[id].y
	};
	const seen = /* @__PURE__ */ new Set();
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
	for (const [a, b] of [
		["frHip", "flHip"],
		["frKnee", "flKnee"],
		["frHoof", "flHoof"],
		["rrHip", "rlHip"],
		["rrKnee", "rlKnee"],
		["rrHock", "rlHock"],
		["rrHoof", "rlHoof"],
		["finL", "finR"]
	]) {
		if (!next[a] || !next[b]) continue;
		const tmp = next[a];
		next[a] = next[b];
		next[b] = tmp;
	}
	return next;
}
var KIND_COLOR = {
	head: ["#f3d5c4", "#c9957a"],
	torso: ["#e7c2ad", "#b98b74"],
	arm: ["#f0cbb8", "#c4927c"],
	leg: ["#e4bba6", "#b88870"],
	tail: ["#d7a892", "#a87560"],
	wing: ["#c9b6e8", "#8d78c4"],
	fin: ["#9fd8cf", "#5eaaa0"],
	snout: ["#efc3b0", "#c48b74"]
};
function renderPose(ctx, species, poseMap, w, h, opts) {
	ctx.fillStyle = "#000";
	ctx.fillRect(0, 0, w, h);
	const X = (id) => (poseMap[id]?.x ?? .5) * w;
	const Y = (id) => (poseMap[id]?.y ?? .5) * h;
	if (opts.mannequin) {
		for (const poly of species.membranes) {
			ctx.beginPath();
			poly.forEach((id, i) => i === 0 ? ctx.moveTo(X(id), Y(id)) : ctx.lineTo(X(id), Y(id)));
			ctx.closePath();
			ctx.fillStyle = "rgba(150, 130, 200, 0.35)";
			ctx.fill();
			ctx.strokeStyle = "rgba(210, 200, 240, 0.7)";
			ctx.lineWidth = Math.max(1, w * .003);
			ctx.stroke();
		}
		const torso = species.joints.filter((j) => j.kind === "torso");
		if (torso.length >= 2) {
			ctx.beginPath();
			torso.forEach((j, i) => i === 0 ? ctx.moveTo(X(j.id), Y(j.id)) : ctx.lineTo(X(j.id), Y(j.id)));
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
			ctx.lineWidth = Math.max(1, thick * .35);
			ctx.beginPath();
			ctx.moveTo(x0, y0);
			ctx.lineTo(x1, y1);
			ctx.stroke();
		}
		for (const joint of species.joints) {
			if (!poseMap[joint.id]) continue;
			const r = Math.max(3, joint.thick * h * (joint.kind === "head" ? 2.4 : .95));
			const x = X(joint.id);
			const y = Y(joint.id);
			const g = ctx.createRadialGradient(x - r * .3, y - r * .3, r * .2, x, y, r);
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
			ctx.lineWidth = Math.max(3, w * .008);
			ctx.lineCap = "round";
			ctx.stroke();
		}
		for (const joint of species.joints) {
			if (!poseMap[joint.id]) continue;
			ctx.beginPath();
			ctx.arc(X(joint.id), Y(joint.id), Math.max(4, w * .008), 0, Math.PI * 2);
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
function poseJson(species, poseMap, w, h) {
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
			y: (poseMap[j.id]?.y ?? 0) * h
		}))
	};
}
var STORAGE_KEY = "pose-studio-v2";
var SIZES = [
	{
		id: "512",
		label: "512 × 512",
		w: 512,
		h: 512
	},
	{
		id: "768",
		label: "768 × 768",
		w: 768,
		h: 768
	},
	{
		id: "1024",
		label: "1024 × 1024",
		w: 1024,
		h: 1024
	},
	{
		id: "512x768",
		label: "512 × 768",
		w: 512,
		h: 768
	},
	{
		id: "768x512",
		label: "768 × 512",
		w: 768,
		h: 512
	}
];
function nearest(speciesId, pose, x, y, w, h) {
	const species = speciesById(speciesId);
	let best = null;
	let bestD = 676;
	for (const joint of species.joints) {
		const p = pose[joint.id];
		if (!p) continue;
		const dx = p.x * w - x;
		const dy = p.y * h - y;
		const d = dx * dx + dy * dy;
		if (d < bestD) {
			bestD = d;
			best = joint.id;
		}
	}
	return best;
}
function PoseStudio() {
	const canvasRef = (0, import_react.useRef)(null);
	const wrapRef = (0, import_react.useRef)(null);
	const [speciesId, setSpeciesId] = (0, import_react.useState)("human");
	const [presetId, setPresetId] = (0, import_react.useState)("stand");
	const [pose, setPose] = (0, import_react.useState)(() => clonePose(SPECIES[0].presets[0].pose));
	const [lengths, setLengths] = (0, import_react.useState)(() => restLengths(SPECIES[0], SPECIES[0].presets[0].pose));
	const [active, setActive] = (0, import_react.useState)(null);
	const [sizeId, setSizeId] = (0, import_react.useState)("768");
	const [labels, setLabels] = (0, import_react.useState)(false);
	const [limits, setLimits] = (0, import_react.useState)(true);
	const [mannequin, setMannequin] = (0, import_react.useState)(true);
	const [status, setStatus] = (0, import_react.useState)("Тяни сустав — кость держит длину, сгиб ограничен.");
	const [view, setView] = (0, import_react.useState)({
		w: 640,
		h: 640
	});
	const drag = (0, import_react.useRef)(null);
	const species = speciesById(speciesId);
	const size = SIZES.find((s) => s.id === sizeId) ?? SIZES[1];
	(0, import_react.useEffect)(() => {
		const raw = localStorage.getItem(STORAGE_KEY);
		if (!raw) return;
		try {
			const data = JSON.parse(raw);
			if (data.speciesId && SPECIES.some((s) => s.id === data.speciesId)) {
				const spec = speciesById(data.speciesId);
				if (data.pose && spec.joints.every((j) => data.pose?.[j.id])) {
					setSpeciesId(data.speciesId);
					setPose(data.pose);
					setLengths(restLengths(spec, data.pose));
				}
			}
			if (data.sizeId && SIZES.some((s) => s.id === data.sizeId)) setSizeId(data.sizeId);
			if (typeof data.limits === "boolean") setLimits(data.limits);
			if (typeof data.mannequin === "boolean") setMannequin(data.mannequin);
		} catch {}
	}, []);
	(0, import_react.useEffect)(() => {
		localStorage.setItem(STORAGE_KEY, JSON.stringify({
			speciesId,
			pose,
			sizeId,
			limits,
			mannequin
		}));
	}, [
		speciesId,
		pose,
		sizeId,
		limits,
		mannequin
	]);
	(0, import_react.useEffect)(() => {
		const el = wrapRef.current;
		if (!el) return;
		const fit = () => {
			const rect = el.getBoundingClientRect();
			const maxW = Math.max(240, rect.width - 8);
			const maxH = Math.max(240, rect.height - 8);
			const aspect = size.w / size.h;
			let w = maxW;
			let h = w / aspect;
			if (h > maxH) {
				h = maxH;
				w = h * aspect;
			}
			setView({
				w: Math.floor(w),
				h: Math.floor(h)
			});
		};
		fit();
		const obs = new ResizeObserver(fit);
		obs.observe(el);
		return () => obs.disconnect();
	}, [size.w, size.h]);
	const paint = (0, import_react.useCallback)(() => {
		const canvas = canvasRef.current;
		if (!canvas) return;
		const ctx = canvas.getContext("2d");
		if (!ctx) return;
		const scale = window.devicePixelRatio || 1;
		canvas.width = Math.floor(view.w * scale);
		canvas.height = Math.floor(view.h * scale);
		canvas.style.width = `${view.w}px`;
		canvas.style.height = `${view.h}px`;
		ctx.setTransform(scale, 0, 0, scale, 0, 0);
		renderPose(ctx, species, pose, view.w, view.h, {
			labels,
			active,
			mannequin
		});
	}, [
		pose,
		view,
		labels,
		active,
		species,
		mannequin
	]);
	(0, import_react.useEffect)(() => {
		paint();
	}, [paint]);
	function loadSpecies(id) {
		const spec = speciesById(id);
		const preset = spec.presets[0];
		setSpeciesId(id);
		setPresetId(preset.id);
		setPose(clonePose(preset.pose));
		setLengths(restLengths(spec, preset.pose));
		setStatus(spec.blurb);
	}
	function loadPreset(id) {
		const preset = species.presets.find((p) => p.id === id) ?? species.presets[0];
		setPresetId(preset.id);
		setPose(clonePose(preset.pose));
		setLengths(restLengths(species, preset.pose));
		setStatus(preset.label);
	}
	function pointerPos(e) {
		const rect = canvasRef.current.getBoundingClientRect();
		return {
			x: e.clientX - rect.left,
			y: e.clientY - rect.top
		};
	}
	function onDown(e) {
		const { x, y } = pointerPos(e);
		const id = nearest(speciesId, pose, x, y, view.w, view.h);
		if (!id) return;
		drag.current = id;
		setActive(id);
		e.currentTarget.setPointerCapture(e.pointerId);
	}
	function onMove(e) {
		const id = drag.current;
		if (!id) return;
		const { x, y } = pointerPos(e);
		setPose((prev) => dragJoint(species, prev, lengths, id, x / view.w, y / view.h, limits));
	}
	function onUp() {
		drag.current = null;
		setActive(null);
	}
	function exportCanvas(withLabels, asMannequin) {
		const c = document.createElement("canvas");
		c.width = size.w;
		c.height = size.h;
		const ctx = c.getContext("2d");
		if (!ctx) return null;
		renderPose(ctx, species, pose, size.w, size.h, {
			labels: withLabels,
			active: null,
			mannequin: asMannequin
		});
		return c;
	}
	function download(asMannequin) {
		const c = exportCanvas(false, asMannequin);
		if (!c) return;
		const a = document.createElement("a");
		a.href = c.toDataURL("image/png");
		a.download = `${species.id}_${asMannequin ? "mannequin" : "sticks"}_${size.w}x${size.h}.png`;
		a.click();
		setStatus(asMannequin ? "PNG манекена скачан" : "PNG скелета скачан");
	}
	function downloadJSON() {
		const blob = new Blob([JSON.stringify(poseJson(species, pose, size.w, size.h), null, 2)], { type: "application/json" });
		const a = document.createElement("a");
		a.href = URL.createObjectURL(blob);
		a.download = `${species.id}_pose.json`;
		a.click();
		setStatus("JSON скачан");
	}
	const flexNote = active ? species.joints.find((j) => j.id === active) : null;
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
		className: "flex h-full min-h-0 flex-col bg-bg text-fg md:flex-row",
		children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("aside", {
			className: "flex max-h-[46vh] w-full shrink-0 flex-col gap-3 overflow-y-auto border-b border-border bg-surface p-3 md:h-full md:max-h-none md:w-80 md:border-r md:border-b-0",
			children: [
				/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h1", {
					className: "text-lg font-semibold tracking-tight",
					children: "Pose Studio"
				}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
					className: "text-sm text-muted",
					children: "Строение суставов и манекен для ComfyUI"
				})] }),
				/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("section", { children: [
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
						className: "mb-1.5 text-xs tracking-wide text-muted uppercase",
						children: "Тип"
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
						className: "grid grid-cols-2 gap-1.5",
						children: SPECIES.map((item) => /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
							type: "button",
							className: `rounded-md border px-2 py-2 text-left text-sm ${item.id === speciesId ? "border-primary bg-primary text-primary-fg" : "border-border bg-raised hover:border-primary"}`,
							onClick: () => loadSpecies(item.id),
							children: item.label
						}, item.id))
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
						className: "mt-1.5 text-xs text-muted",
						children: species.blurb
					})
				] }),
				/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("section", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
					className: "mb-1.5 text-xs tracking-wide text-muted uppercase",
					children: "Поза"
				}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "flex flex-wrap gap-1.5",
					children: [
						species.presets.map((preset) => /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
							type: "button",
							className: "rounded-md border border-border bg-raised px-3 py-2 text-sm hover:border-primary",
							onClick: () => loadPreset(preset.id),
							children: preset.label
						}, preset.id)),
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
							type: "button",
							className: "rounded-md border border-border bg-raised px-3 py-2 text-sm",
							onClick: () => {
								setPose((p) => flipPose(species, p));
								setStatus("Отражено");
							},
							children: "Отразить"
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
							type: "button",
							className: "rounded-md border border-border bg-raised px-3 py-2 text-sm",
							onClick: () => loadPreset(species.presets[0].id),
							children: "Сброс"
						})
					]
				})] }),
				/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("label", {
					className: "flex items-center gap-2 text-sm",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("input", {
						type: "checkbox",
						checked: limits,
						onChange: (e) => setLimits(e.target.checked)
					}), "Лимиты сгиба"]
				}),
				/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("label", {
					className: "flex items-center gap-2 text-sm",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("input", {
						type: "checkbox",
						checked: mannequin,
						onChange: (e) => setMannequin(e.target.checked)
					}), "Объёмный манекен"]
				}),
				/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("label", {
					className: "flex items-center gap-2 text-sm",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("input", {
						type: "checkbox",
						checked: labels,
						onChange: (e) => setLabels(e.target.checked)
					}), "Подписи"]
				}),
				/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("label", {
					className: "text-sm text-muted",
					children: ["Экспорт", /* @__PURE__ */ (0, import_jsx_runtime.jsx)("select", {
						value: sizeId,
						onChange: (e) => setSizeId(e.target.value),
						className: "mt-1 w-full rounded-md border border-border bg-raised px-2 py-2 text-sm text-fg",
						children: SIZES.map((s) => /* @__PURE__ */ (0, import_jsx_runtime.jsx)("option", {
							value: s.id,
							children: s.label
						}, s.id))
					})]
				}),
				/* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
					type: "button",
					className: "rounded-md bg-primary px-3 py-2.5 text-sm font-medium text-primary-fg",
					onClick: () => download(true),
					children: "Скачать манекен PNG"
				}),
				/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "grid grid-cols-2 gap-1.5",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
						type: "button",
						className: "rounded-md border border-border bg-raised px-2 py-2 text-sm",
						onClick: () => download(false),
						children: "Скелет PNG"
					}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
						type: "button",
						className: "rounded-md border border-border bg-raised px-2 py-2 text-sm",
						onClick: downloadJSON,
						children: "JSON"
					})]
				}),
				/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
					className: "text-xs leading-relaxed text-muted",
					children: active && flexNote ? `${flexNote.label} · сгиб до ${flexNote.flex}° · длина ${boneLength(species, pose, active).toFixed(2)}` : "Кости не растягиваются. Дочерние суставы едут вместе с родителем."
				})
			]
		}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
			ref: wrapRef,
			className: "relative flex min-h-0 flex-1 items-center justify-center bg-bg p-2",
			children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("canvas", {
				ref: canvasRef,
				className: "touch-none rounded-lg border border-border bg-black",
				onPointerDown: onDown,
				onPointerMove: onMove,
				onPointerUp: onUp,
				onPointerCancel: onUp
			}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
				className: "pointer-events-none absolute bottom-3 left-1/2 max-w-[92%] -translate-x-1/2 truncate rounded-md bg-black/70 px-3 py-1 text-xs text-fg",
				children: status
			})]
		})]
	});
}
function Home() {
	return /* @__PURE__ */ (0, import_jsx_runtime.jsx)("main", {
		className: "h-[100dvh] overflow-hidden",
		children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(PoseStudio, {})
	});
}
//#endregion
export { Home as component };
