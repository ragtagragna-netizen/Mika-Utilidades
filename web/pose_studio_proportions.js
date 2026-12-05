// Proporciones residuales de edad. El morph nativo sigue siendo la base; esta
// capa compara el mismo cuerpo a 30 años y ajusta solo lo necesario para llegar
// a la tabla aprobada, con los mismos deltas en vértices y articulaciones.

import { solveMorph } from "./pose_studio/morph_runtime.mjs";

const CONTROLS = [
	[1, { head: 1.8, trunk: 0.8, upperarm: 0.68, lowerarm: 0.65, thigh: 0.68, calf: 0.65 }],
	[7, { head: 1.2, trunk: 0.9, upperarm: 0.84, lowerarm: 0.82, thigh: 0.86, calf: 0.84 }],
	[16, { head: 1.07, trunk: 0.98, upperarm: 0.96, lowerarm: 0.96, thigh: 0.97, calf: 0.97 }],
	[30, { head: 1, trunk: 1, upperarm: 1, lowerarm: 1, thigh: 1, calf: 1 }],
	[60, { head: 1, trunk: 1, upperarm: 1, lowerarm: 1, thigh: 1, calf: 1 }],
	[90, { head: 1.02, trunk: 0.96, upperarm: 0.97, lowerarm: 0.97, thigh: 0.97, calf: 0.96 }],
];
const FINGERS = ["index_", "middle_", "ring_", "pinky_", "thumb_"];
const REFERENCES = new Map();

export function ageProportionProfile(age) {
	const years = Math.max(1, Math.min(90, Number(age) || 30));
	let index = 0;
	while (index < CONTROLS.length - 2 && years > CONTROLS[index + 1][0]) index++;
	const [a, va] = CONTROLS[index];
	const [b, vb] = CONTROLS[index + 1];
	let t = Math.max(0, Math.min(1, (years - a) / (b - a)));
	t = t * t * (3 - 2 * t);
	return Object.fromEntries(Object.keys(va).map((key) => [key, va[key] + (vb[key] - va[key]) * t]));
}

function heightOf(vertices) {
	let min = Infinity, max = -Infinity;
	for (let i = 1; i < vertices.length; i += 3) {
		min = Math.min(min, vertices[i]);
		max = Math.max(max, vertices[i]);
	}
	return Math.max(0.001, max - min);
}

function point(positions, index, tail = false) {
	const o = index * 6 + (tail ? 3 : 0);
	return [positions[o], positions[o + 1], positions[o + 2]];
}

function distance(a, b) {
	return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}

function boneLength(positions, names, name) {
	const index = names.indexOf(name);
	return index < 0 ? 0.001 : Math.max(0.001, distance(point(positions, index), point(positions, index, true)));
}

function trunkLength(positions, names) {
	return ["spine_01", "spine_02", "spine_03", "neck_01"]
		.reduce((sum, name) => sum + boneLength(positions, names, name), 0);
}

function referenceFor(pack, params) {
	const height = Math.max(0, Math.min(1, Number(params.rawAnatomy?.height ?? params.height ?? 0.5)));
	const native = {
		gender: params.gender, weight: params.weight, muscle: params.muscle,
		height, breast_size: params.breast_size, firmness: 0.5,
	};
	const key = JSON.stringify(native);
	if (!REFERENCES.has(key)) {
		if (REFERENCES.size > 32) REFERENCES.clear();
		REFERENCES.set(key, solveMorph(pack, { ...native, age: 30, show_genitals: false }));
	}
	return REFERENCES.get(key);
}

// ---------------------------------------------------------------------------
// Máscaras de peso estáticas
//
// La edad residual recalcula el cuerpo entero hasta 12 veces por rebuild. Las
// pertenencias (qué vértex pesa en el torso, la cabeza o cada segmento) solo
// dependen del skin del pack, no de los sliders ni de la edad, así que se
// calculan una vez y se guardan como listas de índices + peso. Antes, cada
// pasada recorría los 19k vértices y comparaba nombres de hueso con
// startsWith; en presets de edad (edad ≠ 30) eso era el 70-90% del frame y
// hacía que los sliders fueran a 3-4 fps.
// ---------------------------------------------------------------------------

const SEGMENT_DESCENDANTS = {
	upperarm: ["lowerarm_", "hand_", ...FINGERS],
	lowerarm: ["hand_", ...FINGERS],
	thigh: ["calf_", "foot_", "ball_"],
	calf: ["foot_", "ball_"],
};
const SEGMENT_KEYS = [];
for (const segment of Object.keys(SEGMENT_DESCENDANTS)) {
	for (const side of ["l", "r"]) {
		SEGMENT_KEYS.push({
			key: segment + "_" + side,
			segment,
			side,
			chain: [segment + "_", ...SEGMENT_DESCENDANTS[segment]],
		});
	}
}

const isUpperBone = (name) => name === "head" || name === "neck_01" || name.startsWith("spine_") ||
	name.startsWith("clavicle_") || name.startsWith("upperarm_") || name.startsWith("lowerarm_") ||
	name.startsWith("hand_") || FINGERS.some((prefix) => name.startsWith(prefix));

const MASK_CACHE = new WeakMap();

function weightMasksFor(pack, staticData) {
	const count = staticData.skinIndices.length / 4;
	let byCount = MASK_CACHE.get(pack);
	if (!byCount) {
		byCount = new Map();
		MASK_CACHE.set(pack, byCount);
	}
	const cached = byCount.get(count);
	if (cached) return cached;

	const names = pack.bones.map((bone) => bone.name);
	const skin = staticData.skinIndices;
	const skinWeights = staticData.skinWeights;
	const ops = [
		{ key: "upper", match: isUpperBone },
		{ key: "head", match: (name) => name === "head" },
		...SEGMENT_KEYS.map(({ key, chain, side }) => ({
			key,
			match: (name) => name.endsWith("_" + side) && chain.some((prefix) => name.startsWith(prefix)),
		})),
	];
	const byBone = names.map((name) => {
		const ids = [];
		for (let i = 0; i < ops.length; i++) if (ops[i].match(name)) ids.push(i);
		return ids;
	});

	const sums = ops.map(() => new Float64Array(count));
	for (let v = 0; v < count; v++) {
		const o = v * 4;
		for (let k = 0; k < 4; k++) {
			const weight = skinWeights[o + k];
			if (!weight) continue;
			const ids = byBone[skin[o + k]];
			for (let j = 0; j < ids.length; j++) sums[ids[j]][v] += weight;
		}
	}

	const masks = {};
	for (let i = 0; i < ops.length; i++) {
		const arr = sums[i];
		let size = 0;
		for (let v = 0; v < count; v++) if (arr[v] >= 0.001) size++;
		const indices = new Int32Array(size);
		const weights = new Float64Array(size);
		let at = 0;
		for (let v = 0; v < count; v++) {
			if (arr[v] >= 0.001) {
				indices[at] = v;
				weights[at] = arr[v];
				at++;
			}
		}
		masks[ops[i].key] = { indices, weights };
	}

	const upperBones = [];
	for (let i = 0; i < names.length; i++) if (isUpperBone(names[i])) upperBones.push(i);
	const entry = {
		count,
		names,
		masks,
		upperBones,
		headBoneIndex: names.indexOf("head"),
		pelvisBoneIndex: names.indexOf("pelvis"),
		nameSet: new Set(names),
	};
	byCount.set(count, entry);
	return entry;
}

function scaleMasked(vertices, mask, center, factor) {
	if (Math.abs(factor - 1) < 1e-8) return;
	const { indices, weights } = mask;
	for (let n = 0; n < indices.length; n++) {
		const i = indices[n] * 3;
		const weight = weights[n];
		for (let axis = 0; axis < 3; axis++) {
			vertices[i + axis] +=
				(center[axis] + (vertices[i + axis] - center[axis]) * factor - vertices[i + axis]) * weight;
		}
	}
}

function scaleBonePoints(bonePositions, boneIndices, center, factor) {
	if (Math.abs(factor - 1) < 1e-8) return;
	for (const index of boneIndices) {
		for (const tail of [0, 3]) {
			const o = index * 6 + tail;
			for (let axis = 0; axis < 3; axis++) {
				bonePositions[o + axis] = center[axis] + (bonePositions[o + axis] - center[axis]) * factor;
			}
		}
	}
}

function stretchMasked(vertices, mask, head, axis, length, factor) {
	if (Math.abs(factor - 1) < 1e-8) return;
	const { indices, weights } = mask;
	for (let n = 0; n < indices.length; n++) {
		const i = indices[n] * 3;
		const along = (vertices[i] - head[0]) * axis[0] +
			(vertices[i + 1] - head[1]) * axis[1] +
			(vertices[i + 2] - head[2]) * axis[2];
		const amount = Math.max(0, Math.min(length, along)) * (factor - 1) * weights[n];
		vertices[i] += axis[0] * amount;
		vertices[i + 1] += axis[1] * amount;
		vertices[i + 2] += axis[2] * amount;
	}
}

function shiftBone(bonePositions, names, name, delta, tail = false) {
	const index = names.indexOf(name);
	if (index < 0) return;
	const o = index * 6 + (tail ? 3 : 0);
	for (let axis = 0; axis < 3; axis++) bonePositions[o + axis] += delta[axis];
}

function stretchSegment(vertices, bonePositions, masks, nameSet, names, segment, side, factor) {
	if (Math.abs(factor - 1) < 1e-8) return;
	const index = names.indexOf(segment + "_" + side);
	if (index < 0) return;
	const head = point(bonePositions, index);
	const tail = point(bonePositions, index, true);
	const length = Math.max(0.001, distance(head, tail));
	const axis = tail.map((value, i) => (value - head[i]) / length);
	const delta = axis.map((value) => value * length * (factor - 1));
	const descendants = SEGMENT_DESCENDANTS[segment];
	shiftBone(bonePositions, names, segment + "_" + side, delta, true);
	for (const prefix of descendants) {
		for (const suffix of ["01_", "02_", "03_", ""]) {
			const name = prefix + suffix + side;
			if (!nameSet.has(name)) continue;
			shiftBone(bonePositions, names, name, delta);
			shiftBone(bonePositions, names, name, delta, true);
		}
	}
	stretchMasked(vertices, masks[segment + "_" + side], head, axis, length, factor);
}

function refreshLandmarks(solved) {
	if (!solved.landmarkIndices) return;
	for (const [name, indices] of Object.entries(solved.landmarkIndices)) {
		if (!indices?.length) continue;
		const center = [0, 0, 0];
		let count = 0;
		for (const v of indices) {
			if (v * 3 + 2 >= solved.vertices.length) continue;
			for (let axis = 0; axis < 3; axis++) center[axis] += solved.vertices[v * 3 + axis];
			count++;
		}
		if (count) solved.landmarks[name] = center.map((value) => value / count);
	}
}

export function applyAgeProportions(pack, solved, staticData, params = {}) {
	const years = Math.max(1, Math.min(90, Number(params.age ?? 30)));
	if (Math.abs(years - 30) < 1e-8) return;
	const profile = ageProportionProfile(years);
	const reference = referenceFor(pack, params);
	const { names, masks, upperBones, headBoneIndex, pelvisBoneIndex, nameSet } =
		weightMasksFor(pack, staticData);
	const referenceHeight = heightOf(reference.vertices);
	const nativeVertices = solved.vertices.slice();
	const nativeBones = solved.bonePositions.slice();
	// El reset de cada iteración vuelve siempre a los mismos vértices, así que
	// esta altura no cambia: se mide una sola vez en lugar de 12.
	const currentHeight = heightOf(nativeVertices);
	let normalizationHeight = currentHeight;

	const target = (key, positions) => {
		const current = key === "trunk" ? trunkLength(positions, names)
			: key === "head" ? boneLength(positions, names, "head") : boneLength(positions, names, key + "_l");
		const adult = key === "trunk" ? trunkLength(reference.bonePositions, names)
			: key === "head" ? boneLength(reference.bonePositions, names, "head") : boneLength(reference.bonePositions, names, key + "_l");
		return profile[key] * (adult / referenceHeight) * normalizationHeight / Math.max(0.001, current);
	};

	for (let iteration = 0; iteration < 12; iteration++) {
		solved.vertices.set(nativeVertices);
		solved.bonePositions.set(nativeBones);
		const pelvis = pelvisBoneIndex >= 0 ? point(solved.bonePositions, pelvisBoneIndex) : [0, 0, 0];
		const trunkFactor = target("trunk", solved.bonePositions);
		scaleMasked(solved.vertices, masks.upper, pelvis, trunkFactor);
		scaleBonePoints(solved.bonePositions, upperBones, pelvis, trunkFactor);
		for (const segment of ["upperarm", "lowerarm", "thigh", "calf"]) {
			const factor = target(segment, solved.bonePositions);
			for (const side of ["l", "r"]) {
				stretchSegment(solved.vertices, solved.bonePositions, masks, nameSet, names, segment, side, factor);
			}
		}
		const headCenter = headBoneIndex >= 0 ? point(solved.bonePositions, headBoneIndex) : [0, 0, 0];
		const headFactor = target("head", solved.bonePositions);
		scaleMasked(solved.vertices, masks.head, headCenter, headFactor);
		if (headBoneIndex >= 0) {
			const o = headBoneIndex * 6 + 3;
			for (let axis = 0; axis < 3; axis++) {
				solved.bonePositions[o + axis] = headCenter[axis] +
					(solved.bonePositions[o + axis] - headCenter[axis]) * headFactor;
			}
		}
		normalizationHeight = heightOf(solved.vertices);
		if (Math.abs(normalizationHeight - currentHeight) < 0.0001) break;
	}
	refreshLandmarks(solved);
}
