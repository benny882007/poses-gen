export const BODY_SHAPE_SCHEMA_VERSION = 1;

export const BODY_SHAPE_PARAMETERS = Object.freeze([
  { id: "head", label: "Голова", min: 0.65, max: 1.6, defaultValue: 1 },
  { id: "neck", label: "Шея", min: 0.5, max: 1.8, defaultValue: 1 },
  { id: "shoulders", label: "Плечи", min: 0.5, max: 1.8, defaultValue: 1 },
  { id: "chest", label: "Грудная клетка", min: 0.5, max: 1.8, defaultValue: 1 },
  { id: "waist", label: "Талия", min: 0.5, max: 1.8, defaultValue: 1 },
  { id: "pelvis", label: "Таз", min: 0.5, max: 1.8, defaultValue: 1 },
  { id: "upperArm", label: "Плечо руки", min: 0.5, max: 1.8, defaultValue: 1 },
  { id: "forearm", label: "Предплечье", min: 0.5, max: 1.8, defaultValue: 1 },
  { id: "hand", label: "Кисть", min: 0.5, max: 1.8, defaultValue: 1 },
  { id: "thigh", label: "Бедро", min: 0.5, max: 1.8, defaultValue: 1 },
  { id: "calf", label: "Голень", min: 0.5, max: 1.8, defaultValue: 1 },
  { id: "foot", label: "Стопа", min: 0.5, max: 1.8, defaultValue: 1 },
  { id: "tail", label: "Хвост", min: 0.5, max: 2, defaultValue: 1 },
  { id: "wing", label: "Крылья", min: 0.5, max: 2, defaultValue: 1 },
  { id: "fin", label: "Плавники", min: 0.5, max: 2, defaultValue: 1 },
]);

const parameterById = new Map(BODY_SHAPE_PARAMETERS.map((item) => [item.id, item]));

export function createDefaultBodyShapeProfile(speciesId) {
  if (typeof speciesId !== "string" || !speciesId.trim()) {
    throw new TypeError("speciesId must be a non-empty string");
  }
  return {
    schemaVersion: BODY_SHAPE_SCHEMA_VERSION,
    speciesId,
    parameters: Object.fromEntries(
      BODY_SHAPE_PARAMETERS.map(({ id, defaultValue }) => [id, defaultValue]),
    ),
  };
}

export function validateBodyShapeProfile(profile, expectedSpeciesId = null) {
  const errors = [];
  if (!profile || typeof profile !== "object" || Array.isArray(profile)) {
    return { valid: false, errors: ["profile must be an object"] };
  }
  if (profile.schemaVersion !== BODY_SHAPE_SCHEMA_VERSION) {
    errors.push("unsupported schemaVersion");
  }
  if (typeof profile.speciesId !== "string" || !profile.speciesId.trim()) {
    errors.push("speciesId must be a non-empty string");
  } else if (expectedSpeciesId !== null && profile.speciesId !== expectedSpeciesId) {
    errors.push("speciesId does not match the selected species");
  }
  if (!profile.parameters || typeof profile.parameters !== "object" ||
      Array.isArray(profile.parameters)) {
    errors.push("parameters must be an object");
    return { valid: errors.length === 0, errors };
  }

  for (const { id, min, max } of BODY_SHAPE_PARAMETERS) {
    const value = profile.parameters[id];
    if (!Number.isFinite(value) || value < min || value > max) {
      errors.push(`parameters.${id} must be a finite number between ${min} and ${max}`);
    }
  }
  for (const id of Object.keys(profile.parameters)) {
    if (!parameterById.has(id)) errors.push(`unknown parameter: ${id}`);
  }
  return { valid: errors.length === 0, errors };
}

export function normalizeBodyShapeProfile(speciesId, candidate) {
  if (!candidate || typeof candidate !== "object" || Array.isArray(candidate) ||
      candidate.schemaVersion !== BODY_SHAPE_SCHEMA_VERSION ||
      candidate.speciesId !== speciesId ||
      !candidate.parameters || typeof candidate.parameters !== "object" ||
      Array.isArray(candidate.parameters)) return null;

  const profile = createDefaultBodyShapeProfile(speciesId);
  for (const [id, value] of Object.entries(candidate.parameters)) {
    const definition = parameterById.get(id);
    if (!definition || !Number.isFinite(value) ||
        value < definition.min || value > definition.max) return null;
    profile.parameters[id] = value;
  }
  return validateBodyShapeProfile(profile, speciesId).valid ? profile : null;
}

export function bodyShapeScale(profile, parameterId) {
  const definition = parameterById.get(parameterId);
  if (!definition) return null;
  const value = profile?.parameters?.[parameterId];
  return Number.isFinite(value) && value >= definition.min && value <= definition.max
    ? value
    : definition.defaultValue;
}
