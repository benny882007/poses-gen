import { tryDragAnatomyJoint } from "./anatomy-solver.js";
import { convertLegacySpecies } from "./legacy-anatomy-converter.js";

/**
 * Compatibility adapter for the built-in pose editor.
 *
 * It translates legacy pose maps into PoseDefinition values and delegates
 * geometry/constraint handling to the AnatomyDefinition solver. The adapter
 * deliberately uses a fresh conversion of the built-in species: edits in the
 * separate Anatomy Editor draft must not silently change the live pose editor.
 */
export function createLegacyAnatomyDragAdapter(species) {
  const converted = convertLegacySpecies(species);
  if (!converted.valid) {
    return {
      valid: false,
      errors: converted.errors,
      drag() {
        return {
          status: "rejected",
          pose: null,
          warnings: [],
          error: {
            code: "invalid-legacy-species",
            message: "Legacy species could not be converted to AnatomyDefinition",
          },
        };
      },
    };
  }

  const anatomy = converted.anatomy;
  const referencePose = converted.poses.find(
    (item) => item.id === anatomy.referencePoseId,
  );
  if (!referencePose) {
    return {
      valid: false,
      errors: [{ code: "missing-reference-pose", message: "Converted reference pose is missing" }],
      drag() {
        return {
          status: "rejected",
          pose: null,
          warnings: [],
          error: {
            code: "missing-reference-pose",
            message: "Converted reference pose is missing",
          },
        };
      },
    };
  }

  const toPoseDefinition = (poseMap, id) => ({
    id,
    anatomyId: anatomy.id,
    label: id,
    jointPositions: Object.fromEntries(
      Object.entries(poseMap ?? {}).map(([jointId, point]) => [
        jointId,
        point && typeof point === "object" ? { ...point } : point,
      ]),
    ),
  });

  return {
    valid: true,
    errors: [],
    anatomy,
    referencePose,
    createReferencePose(poseMap, id = "legacy-drag-reference") {
      return toPoseDefinition(poseMap, id);
    },
    drag(poseMap, jointId, targetX, targetY, options = {}) {
      const currentPose = toPoseDefinition(poseMap, "legacy-current-pose");
      const dragReference = options.referencePoseMap
        ? toPoseDefinition(options.referencePoseMap, "legacy-transient-reference")
        : referencePose;
      const result = tryDragAnatomyJoint(
        anatomy,
        dragReference,
        currentPose,
        jointId,
        targetX,
        targetY,
        { enforceConstraints: options.enforceConstraints !== false },
      );
      return {
        ...result,
        pose: result.status === "applied" ? result.pose.jointPositions : poseMap,
      };
    },
  };
}
