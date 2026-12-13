import { validateAnatomyBundle } from "./anatomy-model.js";

export const ANATOMY_DOCUMENT_FORMAT = "poses-gen.anatomy-document";
export const ANATOMY_DOCUMENT_VERSION = 1;

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

export function createAnatomyDocument(bundle) {
  const validation = validateAnatomyBundle(bundle);
  if (!validation.valid) {
    const error = new TypeError("Cannot create an invalid AnatomyDocument.");
    error.validationErrors = validation.errors;
    throw error;
  }
  return {
    format: ANATOMY_DOCUMENT_FORMAT,
    formatVersion: ANATOMY_DOCUMENT_VERSION,
    bundle,
  };
}

export function decodeAnatomyDocument(value) {
  if (!isRecord(value)) {
    return {
      valid: false,
      legacy: false,
      bundle: null,
      errors: [{ code: "INVALID_ANATOMY_DOCUMENT", path: "$", message: "Expected an AnatomyDocument or legacy AnatomyBundle object." }],
    };
  }

  const isDocument = Object.hasOwn(value, "format") || Object.hasOwn(value, "formatVersion");
  if (isDocument) {
    const errors = [];
    if (value.format !== ANATOMY_DOCUMENT_FORMAT) {
      errors.push({
        code: "UNKNOWN_ANATOMY_DOCUMENT_FORMAT",
        path: "$.format",
        message: "Unrecognized AnatomyDocument format identifier.",
      });
    }
    if (value.formatVersion !== ANATOMY_DOCUMENT_VERSION) {
      errors.push({
        code: "UNSUPPORTED_ANATOMY_DOCUMENT_VERSION",
        path: "$.formatVersion",
        message: "Unsupported AnatomyDocument version.",
      });
    }
    if (!isRecord(value.bundle)) {
      errors.push({
        code: "INVALID_ANATOMY_DOCUMENT_BUNDLE",
        path: "$.bundle",
        message: "AnatomyDocument must contain a bundle object.",
      });
    } else {
      const validation = validateAnatomyBundle(value.bundle);
      for (const error of validation.errors) {
        errors.push({
          code: "INVALID_ANATOMY_DOCUMENT_BUNDLE",
          path: "$.bundle" + error.path.slice(1),
          message: error.message,
        });
      }
    }
    return {
      valid: errors.length === 0,
      legacy: false,
      bundle: errors.length === 0 ? value.bundle : null,
      errors,
    };
  }

  const validation = validateAnatomyBundle(value);
  return {
    valid: validation.valid,
    legacy: true,
    bundle: validation.valid ? value : null,
    errors: validation.errors,
  };
}
