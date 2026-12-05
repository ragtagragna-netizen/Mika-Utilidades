// Resolución geométrica del maniquí, compartida por el hilo principal y el
// worker de vista previa. No importa THREE ni nada del DOM: solo morphs,
// proporciones y visibilidad.
import { solveMorph, buildStaticModelData } from "./morph_runtime.mjs";
import {
	adjustLimbLengthBonePositions, buildCustomMorphs,
} from "../pose_studio_morphs.js";
import { applyAgeProportions } from "../pose_studio_proportions.js";
import { filterVisibleBodyIndices } from "../pose_studio_visibility.js";

export function boundsY(vertices) {
	let minY = Infinity, maxY = -Infinity;
	for (let i = 1; i < vertices.length; i += 3) {
		if (vertices[i] < minY) minY = vertices[i];
		if (vertices[i] > maxY) maxY = vertices[i];
	}
	return { minY, maxY };
}

export function solveCharacterGeometry(pack, params, visibility) {
	// La firmeza se aplica como traslado rígido de la copa en buildCustomMorphs.
	// El morph nativo maxfirmness/minfirmness estira la mama (la convierte en
	// gota al bajar o la despega al subir), así que se neutraliza aquí.
	const solved = solveMorph(pack, { ...params, firmness: 0.5 });
	const staticData = buildStaticModelData(pack, solved.includeGenitals);
	applyAgeProportions(pack, solved, staticData, params);
	const originalBonePositions = solved.bonePositions.slice();
	const originalMinY = boundsY(solved.vertices).minY;
	buildCustomMorphs(pack, solved, staticData, params);
	const boneNames = pack.bones.map((b) => b.name);
	adjustLimbLengthBonePositions(solved.bonePositions, boneNames, params.localDeform);
	const visibleIndices = filterVisibleBodyIndices(
		staticData.indices, staticData.skinIndices, staticData.skinWeights,
		boneNames, visibility, pack.genitalIndices);
	const height = boundsY(solved.vertices);
	const heightUnits = Math.max(0.001, height.maxY - height.minY);

	// Los pivotes reciben exactamente los mismos residuos que los vértices.
	const hd = params.localDeform?.height ?? 0.5;
	const hExtra = hd > 1 ? hd - 1 : hd < 0 ? hd : 0;
	const hStretch = 1 + hExtra * 0.22;
	if (hStretch !== 1) {
		for (let i = 0; i < solved.bonePositions.length; i += 6) {
			solved.bonePositions[i + 1] += (originalBonePositions[i + 1] - originalMinY) * (hStretch - 1);
			solved.bonePositions[i + 4] += (originalBonePositions[i + 4] - originalMinY) * (hStretch - 1);
		}
	}
	const wStretch = 1 + ((params.localDeform?.width ?? 0.5) - 0.5) * 0.45;
	if (wStretch !== 1) {
		for (let i = 0; i < solved.bonePositions.length; i += 6) {
			solved.bonePositions[i] += originalBonePositions[i] * (wStretch - 1);
			solved.bonePositions[i + 3] += originalBonePositions[i + 3] * (wStretch - 1);
		}
	}
	return { solved, staticData, visibleIndices, height, heightUnits };
}
