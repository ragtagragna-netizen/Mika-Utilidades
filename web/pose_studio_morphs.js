import { calculateMorphFactors } from "./pose_studio/morph_runtime.mjs";

// Genera targets de morph por parte del cuerpo, como los que usan MakeHuman,
// COM3D2 o Character Creator: cada target guarda SOLO el desplazamiento de los
// vértices de esa zona y el slider mezcla targets. La pertenencia se toma de los
// pesos de piel del propio rig (skinIndex/skinWeight) y el engrosamiento se
// calcula en el eje real de cada hueso, nunca en ejes globales.

const C = {
	waist: ["spine_01", "spine_02"],
	stomach: ["spine_01", "spine_02"],
	hips: ["pelvis", "thigh_l", "thigh_r"],
	glutes: ["pelvis", "thigh_l", "thigh_r"],
	arm: ["upperarm_l", "upperarm_r", "lowerarm_l", "lowerarm_r", "hand_l", "hand_r"],
	thigh: ["thigh_l", "thigh_r"],
	calf: ["calf_l", "calf_r", "foot_l", "foot_r"],
	armLength: ["lowerarm_l", "lowerarm_r", "hand_l", "hand_r"],
	legLength: ["calf_l", "calf_r", "foot_l", "foot_r"],
	pubis: ["pelvis"],
};

const smooth = (d) => {
	const t = Math.max(0, Math.min(1, d));
	return (1 - t * t) * (1 - t * t);
};

const smoothstep = (d) => {
	const t = Math.max(0, Math.min(1, d));
	return t * t * (3 - 2 * t);
};

const segmentLengthFactor = (value) => 1 + ((value ?? 0.5) - 0.5) * 1.1;
const NEIGHBOR_CACHE = new WeakMap();
// Targets ya suavizados, por pack y por clave. Al mover un slider que no
// cambia ese target (cadera, cintura, pecho, glúteos...) el target crudo sale
// idéntico, así que se reutiliza el suavizado en lugar de repetir las pasadas
// en cada frame.
const SMOOTH_CACHE = new WeakMap();
// Campo de firmeza (160 pasadas de difusión) y relleno de redondez (decenas de
// pasadas más). Ambos dependen de la malla nativa y no del valor del slider:
// se calculan una vez y se reutilizan mientras el cuerpo no cambie.
const FIRMNESS_FIELD_CACHE = new WeakMap();
// Partes del relleno de redondez que solo dependen de la malla (área/máscara)
// o de los vértices antes de aplicar la redondez (normales y rejilla).
const CUP_AREA_CACHE = new WeakMap();
const CUP_NORMAL_CACHE = new WeakMap();
const CUP_GRID_CACHE = new WeakMap();
const CUP_SMOOTH_AREA_CACHE = new WeakMap();
// Buffers de trabajo reutilizados por pack para no asignar y liberar varios
// MB en cada frame mientras se arrastra un slider.
const REST_CACHE = new WeakMap();
const SMOOTH_SCRATCH = new WeakMap();
const sameFloats = (a, b) => {
	if (!a || !b || a.length !== b.length) return false;
	for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
	return true;
};

function meshNeighbors(pack, staticData, count) {
	const indexLength = staticData.indices.length;
	let byLength = NEIGHBOR_CACHE.get(pack);
	if (!byLength) {
		byLength = new Map();
		NEIGHBOR_CACHE.set(pack, byLength);
	}
	if (byLength.has(indexLength)) return byLength.get(indexLength);
	const neighbors = new Array(count);
	for (let i = 0; i < count; i++) neighbors[i] = [];
	const idx = staticData.indices;
	for (let i = 0; i < idx.length; i += 3) {
		const a = idx[i], b = idx[i + 1], c = idx[i + 2];
		neighbors[a].push(b, c);
		neighbors[b].push(a, c);
		neighbors[c].push(a, b);
	}
	byLength.set(indexLength, neighbors);
	return neighbors;
}

// Mantiene los pivotes sobre la malla alargada: el siguiente tramo recibe el
// desplazamiento completo del anterior, pero conserva su propia longitud.
export function adjustLimbLengthBonePositions(bonePositions, boneNames, localDeform = {}) {
	for (const side of ["l", "r"]) {
		const deltas = {};
		const wholeFactor = 1 + ((localDeform.legLength ?? 0.5) - 0.5) * 0.55;
		for (const segment of ["thigh", "calf"]) {
			const index = boneNames.indexOf(segment + "_" + side);
			if (index < 0) continue;
			const o = index * 6;
			const dx = bonePositions[o + 3] - bonePositions[o];
			const dy = bonePositions[o + 4] - bonePositions[o + 1];
			const dz = bonePositions[o + 5] - bonePositions[o + 2];
			const factor = segmentLengthFactor(localDeform[segment + "Length"]);
			const combined = factor + wholeFactor - 2;
			deltas[segment] = [dx * combined, dy * combined, dz * combined];
		}
		const thigh = deltas.thigh || [0, 0, 0];
		const calf = deltas.calf || [0, 0, 0];
		const shift = (name, tail, delta) => {
			const index = boneNames.indexOf(name);
			if (index < 0) return;
			const o = index * 6 + (tail ? 3 : 0);
			for (let axis = 0; axis < 3; axis++) bonePositions[o + axis] += delta[axis];
		};
		shift("thigh_" + side, true, thigh);
		for (const name of ["calf_", "foot_", "ball_"]) {
			const full = name === "calf_" ? thigh : thigh.map((v, i) => v + calf[i]);
			shift(name + side, false, full);
			shift(name + side, true, full);
			if (name === "calf_") shift(name + side, true, calf);
		}
	}
}

export function buildCustomMorphs(pack, solved, staticData, params = {}) {
	const verts = solved.vertices;
	let rest = REST_CACHE.get(pack);
	if (!rest || rest.length !== verts.length) {
		rest = new Float32Array(verts.length);
		REST_CACHE.set(pack, rest);
	}
	rest.set(verts);
	const count = verts.length / 3;
	const skin = staticData.skinIndices;
	const weights = staticData.skinWeights;
	const names = pack.bones.map((b) => b.name);
	const bonePos = solved.bonePositions;
	const byName = new Map(names.map((n, i) => [i, n]));
	// Pertenencia por hueso precalculada: el bucle por vértice comprobaba
	// `C.x.includes(nombre)` cuatro veces por vértice y era uno de los puntos
	// calientes al arrastrar un slider.
	const boneFlags = (list) => {
		const flags = new Uint8Array(names.length);
		const wanted = new Set(list);
		for (let b = 0; b < names.length; b++) if (wanted.has(names[b])) flags[b] = 1;
		return flags;
	};
	const F_WAIST = boneFlags(C.waist);
	const F_STOMACH = boneFlags(C.stomach);
	const F_ARM = boneFlags(C.arm);
	const F_THIGH = boneFlags(C.thigh);
	const F_CALF = boneFlags(C.calf);
	const F_GLUTES = boneFlags(C.glutes);
	const boneSet = (prefixes) => new Set(
		names.filter((n) => prefixes.some((p) => n.startsWith(p))));
	// Incluye TODOS los huesos del miembro (dedos, pie, ball): si el peso de
	// un dedo no se cuenta, la mano se queda atrás y se ve un desgarro.
	const ARM_SET = boneSet(["upperarm_", "lowerarm_", "hand_", "index_",
		"middle_", "ring_", "pinky_", "thumb_"]);
	const HAND_SET = boneSet(["hand_", "index_", "middle_", "ring_", "pinky_", "thumb_"]);
	const FOOT_SET = boneSet(["foot_", "ball_"]);
	const THIGH_CHAIN_SET = boneSet(["thigh_", "calf_", "foot_", "ball_"]);
	const CALF_CHAIN_SET = boneSet(["calf_", "foot_", "ball_"]);

	let minY = Infinity;
	let maxY = -Infinity;
	for (let i = 1; i < verts.length; i += 3) {
		minY = Math.min(minY, verts[i]);
		maxY = Math.max(maxY, verts[i]);
	}
	const span = Math.max(0.001, maxY - minY);
	const pubisY = minY + 0.53 * span;
	// Centro de los glúteos medido sobre el asset en reposo
	// (glute peak ≈ [±0.36, -1.32, -0.75]), en fracción de la altura para que
	// siga al cuerpo cuando cambian gender/weight/altura nativa.
	const gluteY = minY + 0.52 * span;
	const gluteX = 0.033 * span;
	const gluteZ = -0.025 * span;

	const keys = ["waist", "stomach", "hips", "glutes", "gluteWidth", "gluteHeight", "arm", "thigh",
		"calf", "armLength", "legLength", "thighLength", "calfLength", "pubis", "height", "width",
		"handSize", "footSize", "penisRot"];
	const targets = {};
	const delta = (k, i, x, y, z) => {
		const a = targets[k] || (targets[k] = new Float32Array(verts.length));
		a[i] += x;
		a[i + 1] += y;
		a[i + 2] += z;
	};

	const d = params.localDeform || {};
	const rotX = (d.penisRotX ?? 0) * Math.PI / 180;
	const rotY = (d.penisRotY ?? 0) * Math.PI / 180;
	const rotZ = (d.penisRotZ ?? 0) * Math.PI / 180;
	// Por encima de 1 el target procedural sigue al morph nativo: en 2.5 el
	// largo llega a ×2 y el grosor a ×5, medidos desde el ancla.
	const lenExtra = Math.max(0, (d.penisLength ?? 0.5) - 1);
	const girthExtra = Math.max(0, (d.penisGirth ?? 0.5) - 1);
	const fLen = 1 + lenExtra * 2 / 3;
	const fGirth = 1 + girthExtra * 8 / 3;
	const fWaist = Math.max(0.3, 1 + (0.5 - (d.waist ?? 0.5)) * 0.5);
	const fStomach = 1 + ((d.stomach ?? 0.5) - 0.5) * 0.65;
	const fHand = 1 + ((d.handSize ?? 0.5) - 0.5) * 0.6;
	const fFoot = 1 + ((d.footSize ?? 0.5) - 0.5) * 0.6;
	const hipScale = ((d.hips ?? 0.5) - 0.5) / 1.1;
	const fGlute = 1 + ((d.glutes ?? 0.5) - 0.5) * 1.7;
	const fGluteWidth = 1 + ((d.gluteWidth ?? 0.5) - 0.5) * 1.0;
	const fGluteHeight = 1 + ((d.gluteHeight ?? 0.5) - 0.5) * 1.0;
	const raw = params.rawAnatomy || {};
	const fArm = 1 + ((d.armThickness ?? 0.5) - 0.5) * 0.5;
	const fThigh = 1 + ((d.thighThickness ?? 0.5) - 0.5) * 0.5;
	const fCalf = 1 + ((d.calfThickness ?? 0.5) - 0.5) * 0.5;
	const fArmLen = 1 + ((d.armLength ?? 0.5) - 0.5) * 0.55;
	const fLegLen = 1 + ((d.legLength ?? 0.5) - 0.5) * 0.55;
	const fThighLen = segmentLengthFactor(d.thighLength);
	const fCalfLen = segmentLengthFactor(d.calfLength);
	const fPubis = 1 + ((d.genitalSize ?? 0.5) - 0.5) * 0.35;
	// La altura nativa (MakeHuman) cubre 0..1. Fuera de ese rango un residuo
	// continuo estira desde los pies: antes había un salto del 30% al cruzar 0/1.
	const h = d.height ?? 0.5;
	const extraH = h > 1 ? h - 1 : h < 0 ? h : 0;
	const fHeight = 1 + extraH * 0.22;
	// Anchura global: mismo rango y neutral que altura, sin morph nativo.
	const fWidth = 1 + ((d.width ?? 0.5) - 0.5) * 0.45;

	// Eje de cada hueso (cabeza -> cola) en espacio de malla. Se calcula una
	// vez por rebuild; antes se creaba un objeto nuevo por vértice y hueso.
	const AXES = new Array(names.length);
	for (let b = 0; b < names.length; b++) {
		const o = b * 6;
		AXES[b] = {
			hx: bonePos[o], hy: bonePos[o + 1], hz: bonePos[o + 2],
			tx: bonePos[o + 3], ty: bonePos[o + 4], tz: bonePos[o + 5],
		};
	}
	const boneIndex = (name) => names.indexOf(name);
	const upperarmIdxL = boneIndex("upperarm_l"), upperarmIdxR = boneIndex("upperarm_r");
	const thighIdxL = boneIndex("thigh_l"), thighIdxR = boneIndex("thigh_r");
	const calfIdxL = boneIndex("calf_l"), calfIdxR = boneIndex("calf_r");
	const handIdxL = boneIndex("hand_l"), handIdxR = boneIndex("hand_r");
	const footIdxL = boneIndex("foot_l"), footIdxR = boneIndex("foot_r");
	const handFootTargets = [
		["handSize", fHand, HAND_SET, handIdxL, handIdxR],
		["footSize", fFoot, FOOT_SET, footIdxL, footIdxR],
	];
	// Constantes que antes se recalculaban en cada vértice.
	const bellyF = fStomach * (1 + ((d.weight ?? 0.5) - 0.5) * 0.5);
	const bellyY = minY + 0.6 * span;
	const bellyZ = 0.055 * span;
	const gluteWiden = 1 + (fGlute - 1) * 0.3;
	const stretchLimb = (target, idx, factor, limbBones, x, y, z, i, o) => {
		if (Math.abs(factor - 1) < 0.001 || idx < 0) return;
		const a = AXES[idx];
		let dx = a.tx - a.hx, dy = a.ty - a.hy, dz = a.tz - a.hz;
		const len = Math.hypot(dx, dy, dz) || 1;
		dx /= len; dy /= len; dz /= len;
		const along = (x - a.hx) * dx + (y - a.hy) * dy + (z - a.hz) * dz;
		if (along <= 0) return;
		let wLimb = 0;
		for (let k = 0; k < 4; k++) {
			if (limbBones.has(byName.get(skin[o + k]))) wLimb += weights[o + k];
		}
		if (wLimb < 0.01) return;
		const ease = smooth(Math.min(1, along / (0.06 * span)));
		const f = (factor - 1) * along * wLimb * ease;
		delta(target, i, dx * f, dy * f, dz * f);
	};
	const stretchSegment = (target, idx, factor, chain, x, y, z, i, o) => {
		if (Math.abs(factor - 1) < 0.001 || idx < 0) return;
		const a = AXES[idx];
		let dx = a.tx - a.hx, dy = a.ty - a.hy, dz = a.tz - a.hz;
		const len = Math.hypot(dx, dy, dz) || 1;
		dx /= len; dy /= len; dz /= len;
		const along = (x - a.hx) * dx + (y - a.hy) * dy + (z - a.hz) * dz;
		if (along <= 0) return;
		let chainWeight = 0;
		for (let k = 0; k < 4; k++) {
			if (chain.has(byName.get(skin[o + k]))) chainWeight += weights[o + k];
		}
		if (chainWeight < 0.01) return;
		const amount = (factor - 1) * Math.min(along, len) * chainWeight;
		delta(target, i, dx * amount, dy * amount, dz * amount);
	};
	for (let v = 0; v < count; v++) {
		const i = v * 3;
		const x = verts[i];
		const y = verts[i + 1];
		const z = verts[i + 2];
		const t = (y - minY) / span;
		const o = v * 4;

		for (let k = 0; k < 4; k++) {
			const w = weights[o + k];
			if (w < 0.02) continue;
			const name = byName.get(skin[o + k]);
			if (!name) continue;

			if (fWaist !== 1 && F_WAIST[skin[o + k]] && t > 0.52 && t < 0.76) {
				const fall = smooth((Math.abs(t - 0.65) - 0.03) / 0.09) * w;
				delta("waist", i, x * (fWaist - 1) * fall, 0, z * (fWaist - 1) * fall);
			}

			// Vientre / peso: volumen elipsoidal redondeado desde las costillas
			// hasta el pubis, con el frente como eje principal (guías de
			// aumento de peso). El peso nativo también engorda el vientre.
			if (F_STOMACH[skin[o + k]] && t > 0.45 && t < 0.78 && bellyF !== 1) {
				const dx = x / (0.09 * span);
				const dy = (y - bellyY) / (0.14 * span);
				const dz = (z - bellyZ) / (0.11 * span);
				const fall = Math.exp(-(dx * dx + dy * dy + dz * dz) * 1.1) * w;
				delta("stomach", i,
					x * (bellyF - 1) * 0.7 * fall,
					(y - bellyY) * (bellyF - 1) * 0.25 * fall,
					(z - bellyZ) * (bellyF - 1) * 0.8 * fall);
			}

			if (fPubis !== 1 && name === "pelvis" && z > 0 && t > 0.49 && t < 0.57) {
				const fall = smooth((Math.abs(t - pubisY) - 0.01) / 0.04) * w;
				delta("pubis", i, x * (fPubis - 1) * fall, 0, z * (fPubis - 1) * fall);
			}

			if (F_ARM[skin[o + k]] && fArm !== 1) {
				const a = AXES[skin[o + k]];
				let dx = a.tx - a.hx;
				let dy = a.ty - a.hy;
				let dz = a.tz - a.hz;
				const len = Math.hypot(dx, dy, dz) || 1;
				dx /= len; dy /= len; dz /= len;
				const px = x - a.hx, py = y - a.hy, pz = z - a.hz;
				const along = px * dx + py * dy + pz * dz;
				const rx = px - dx * along;
				const ry = py - dy * along;
				const rz = pz - dz * along;
				delta("arm", i, rx * (fArm - 1) * w, ry * (fArm - 1) * w, rz * (fArm - 1) * w);
			}

			if (F_THIGH[skin[o + k]] && fThigh !== 1) {
				const a = AXES[skin[o + k]];
				let dx = a.tx - a.hx, dy = a.ty - a.hy, dz = a.tz - a.hz;
				const len = Math.hypot(dx, dy, dz) || 1;
				dx /= len; dy /= len; dz /= len;
				const px = x - a.hx, py = y - a.hy, pz = z - a.hz;
				const along = px * dx + py * dy + pz * dz;
				const u = along / len;
				// El grosor recorre el muslo entero: arranca por debajo de la
				// cadera (el slider no debe inflar la pelvis) y se apaga poco a
				// poco hacia la rodilla. El desvanecido es largo (más de medio
				// fémur) para que la silueta exterior sea una curva continua: con
				// un corte corto justo encima de la rodilla aparecía un escalón.
				const alongGate = smoothstep((u - 0.14) / 0.06) *
					(1 - smoothstep((u - 0.35) / 0.55));
				// Los vértices que pesan sobre todo en la pelvis no acompañan al
				// muslo: la cadera conserva su forma.
				let pelvisMix = 0, thighMix = 0;
				for (let j = 0; j < 4; j++) {
					const boneName = byName.get(skin[o + j]);
					if (boneName === "pelvis") pelvisMix += weights[o + j];
					if (boneName === "thigh_l" || boneName === "thigh_r") thighMix += weights[o + j];
				}
				const hipGuard = smoothstep((thighMix - pelvisMix) / 0.4);
				// La cara interna crece menos que la externa para que los muslos
				// no se fundan en la entrepierna; la transición es continua.
				const radialX = px - dx * along;
				const inward = Math.max(0, Math.min(1, ((x >= 0 ? -1 : 1) * radialX) / (0.05 * span)));
				const innerScale = 1 - 0.65 * inward;
				// Reparto con la cadera: el muslo manda de la mitad del muslo
				// hacia abajo y la cadera de la articulación hacia arriba, con
				// un cruce suave para que la silueta no haga escalón.
				const thighBlend = smoothstep((u - 0.10) / 0.20);
				const g = alongGate * hipGuard * innerScale * thighBlend;
				if (g > 0) {
					// Solo lateral (X): el muslo engorda hacia los lados sin
					// empujar el frente ni la parte de atrás, así el perfil
					// lateral no cambia y la pierna no se deforma de costado.
					delta("thigh", i,
						(px - dx * along) * (fThigh - 1) * w * g,
						0,
						0);
				}
			}

			if (F_CALF[skin[o + k]] && fCalf !== 1) {
				const a = AXES[skin[o + k]];
				let dx = a.tx - a.hx, dy = a.ty - a.hy, dz = a.tz - a.hz;
				const len = Math.hypot(dx, dy, dz) || 1;
				dx /= len; dy /= len; dz /= len;
				const px = x - a.hx, py = y - a.hy, pz = z - a.hz;
				const along = px * dx + py * dy + pz * dz;
				delta("calf", i,
					(px - dx * along) * (fCalf - 1) * w,
					(py - dy * along) * (fCalf - 1) * w,
					(pz - dz * along) * (fCalf - 1) * w);
			}
		}

		// Largo de miembros: estiramiento desde el hombro / la cadera a lo
		// largo del eje del hueso raíz de CADA miembro (target, no huesos).
		const leftSide = x >= 0;
		if (fArmLen !== 1) {
			stretchLimb("armLength", leftSide ? upperarmIdxL : upperarmIdxR,
				fArmLen, ARM_SET, x, y, z, i, o);
		}

		// Largo por tramo: dentro del hueso el desplazamiento crece desde su
		// cabeza; a partir de la articulación se limita a su longitud, así los
		// tramos descendientes se trasladan rígidamente y no se despegan.
		// El largo general recorre los mismos dos segmentos que los sliders
		// individuales: cada articulación recibe el delta completo del tramo anterior.
		const thighIdx = leftSide ? thighIdxL : thighIdxR;
		const calfIdx = leftSide ? calfIdxL : calfIdxR;
		if (fLegLen !== 1) {
			stretchSegment("legLength", thighIdx, fLegLen, THIGH_CHAIN_SET, x, y, z, i, o);
			stretchSegment("legLength", calfIdx, fLegLen, CALF_CHAIN_SET, x, y, z, i, o);
		}
		stretchSegment("thighLength", thighIdx, fThighLen, THIGH_CHAIN_SET, x, y, z, i, o);
		stretchSegment("calfLength", calfIdx, fCalfLen, CALF_CHAIN_SET, x, y, z, i, o);

		// Glúteos: dos lóbulos redondeados en lugar de una banda plana. Cada
		// mejilla crece desde su propio centro (eje Z hacia atrás, algo de X y
		// Y) con una campana que se ensancha al exagerar, y un pliegue central
		// para que no se fundan en una sola masa.
		if ((fGlute !== 1 || fGluteWidth !== 1 || fGluteHeight !== 1) &&
			z < -0.01 && t > 0.42 && t < 0.63) {
			let wg = 0;
			for (let k = 0; k < 4; k++) {
				if (F_GLUTES[skin[o + k]]) wg += weights[o + k];
			}
			if (wg > 0.01) {
				const cx = (x >= 0 ? 1 : -1) * gluteX;
				const dx = (x - cx) / (0.09 * span);
				const dy = (y - gluteY) / (0.095 * span);
				const dz = (z - gluteZ) / (0.085 * span);
				const r2 = dx * dx + dy * dy + dz * dz;
				const cleft = Math.min(1, Math.abs(x) / (0.022 * span));
				const fall = Math.exp(-r2 * 1.2 / (gluteWiden * gluteWiden)) * cleft * wg;
				// Proyección radial acotada: la mejilla crece hacia atrás (−Z) con
				// una cota y acompaña en X e Y, de modo que el lóbulo nace redondeado
				// y muere suave en la espalda y la cadera en vez de una aleta.
				const zu = Math.max(0, Math.min(1, (z - (gluteZ - 0.08 * span)) / (0.16 * span)));
				const backRamp = 1 - zu * zu * (3 - 2 * zu);
				const projectionFall = Math.exp(-(dx * dx + dy * dy) * 1.2 / (gluteWiden * gluteWiden))
					* cleft * backRamp * wg;
				delta("glutes", i,
					(x - cx) * 0.10 * (fGlute - 1) * fall,
					(y - gluteY) * 0.10 * (fGlute - 1) * fall,
					-(fGlute - 1) * 0.039 * span * projectionFall);
				delta("gluteWidth", i, (x - cx) * (fGluteWidth - 1) * 0.9 * fall, 0, 0);
				delta("gluteHeight", i, 0, (y - gluteY) * (fGluteHeight - 1) * 0.7 * fall, 0);
			}
		}

		if (fHeight !== 1) delta("height", i, 0, (y - minY) * (fHeight - 1), 0);
		if (fWidth !== 1) delta("width", i, x * (fWidth - 1), 0, 0);

		// Tamaño de manos y pies: escalado radial desde la muñeca / el tobillo.
		// Se cuentan todos los huesos de la parte (dedos incluidos) para que
		// no queden despegados del resto de la mano.
		for (let hf = 0; hf < handFootTargets.length; hf++) {
			const entry = handFootTargets[hf];
			const factor = entry[1];
			if (factor === 1) continue;
			const set = entry[2];
			let wPart = 0;
			for (let k = 0; k < 4; k++) {
				if (set.has(byName.get(skin[o + k]))) wPart += weights[o + k];
			}
			if (wPart < 0.01) continue;
			const idx = leftSide ? entry[3] : entry[4];
			if (idx < 0) continue;
			const a = AXES[idx];
			delta(entry[0], i,
				(x - a.hx) * (factor - 1) * wPart,
				(y - a.hy) * (factor - 1) * wPart,
				(z - a.hz) * (factor - 1) * wPart);
		}
	}

	// El pene gira alrededor de su ancla en la entrepierna, como un hueso: la
	// raíz (vértice más peso del pelvis) se queda fija y el resto oscila.
	// Es un componente separado, así que no se arrastra el bajo vientre.
	if ((rotX || rotY || rotZ || fLen !== 1 || fGirth !== 1) && pack.genitalIndices?.length) {
		const pelvisIdx = names.indexOf("pelvis");
		const gset = new Set(pack.genitalIndices);
		let ax = 0, ay = pubisY, az = 0, best = -1;
		for (const gi of gset) {
			let wp = 0;
			const o = gi * 4;
			for (let k = 0; k < 4; k++) {
				if (skin[o + k] === pelvisIdx) wp += weights[o + k];
			}
			if (wp > best) {
				best = wp;
				ax = verts[gi * 3];
				ay = verts[gi * 3 + 1];
				az = verts[gi * 3 + 2];
			}
		}
		// Eje del miembro: del ancla al vértice más alejado. El escalado se
		// aplica antes que la rotación para que giren las proporciones ya
		// exageradas y no al revés.
		let tx = ax, ty = ay + 1, tz = az, far = -1;
		for (const gi of gset) {
			const dx = verts[gi * 3] - ax;
			const dy = verts[gi * 3 + 1] - ay;
			const dz = verts[gi * 3 + 2] - az;
			const d2 = dx * dx + dy * dy + dz * dz;
			if (d2 > far) { far = d2; tx = verts[gi * 3]; ty = verts[gi * 3 + 1]; tz = verts[gi * 3 + 2]; }
		}
		let ux = tx - ax, uy = ty - ay, uz = tz - az;
		const ul = Math.hypot(ux, uy, uz) || 1;
		ux /= ul; uy /= ul; uz /= ul;
		const cx = Math.cos(rotX), sx = Math.sin(rotX);
		const cy = Math.cos(rotY), sy = Math.sin(rotY);
		const cz = Math.cos(rotZ), sz = Math.sin(rotZ);
		// Mismo orden que THREE.Euler("XYZ"): q = qx·qy·qz, es decir se
		// aplica Z, luego Y y por último X. Así el hueso del tirador y el
		// target giran exactamente igual.
		const rotate = (x, y, z) => {
			let nx = x * cz - y * sz; let ny = x * sz + y * cz;
			x = nx; y = ny;
			nx = x * cy + z * sy; let nz = -x * sy + z * cy;
			x = nx; z = nz;
			ny = y * cx - z * sx; nz = y * sx + z * cx;
			return [x, ny, nz];
		};
		for (const gi of gset) {
			const i = gi * 3;
			const vx = verts[i] - ax, vy = verts[i + 1] - ay, vz = verts[i + 2] - az;
			const along = vx * ux + vy * uy + vz * uz;
			const rx0 = vx - ux * along, ry0 = vy - uy * along, rz0 = vz - uz * along;
			const sx0 = ux * along * fLen + rx0 * fGirth;
			const sy0 = uy * along * fLen + ry0 * fGirth;
			const sz0 = uz * along * fLen + rz0 * fGirth;
			const r = rotate(sx0, sy0, sz0);
			delta("penisRot", i, r[0] - vx, r[1] - vy, r[2] - vz);
		}
	}

	const accumulateNativeTarget = (out, target, factors, scale = 1, sagDamp = 0) => {
		let weight = scale;
		for (const factor of target.factorValues) weight *= factors[factor] ?? 0;
		if (Math.abs(weight) < 0.001) return;
		for (let i = 0; i < target.count; i++) {
			const vo = target.indices[i] * 3, d = i * 3;
			const dy = target.deltas[d + 1] * weight;
			out[vo] += target.deltas[d] * weight;
			// sagDamp > 0 recorta solo la caída (Y negativa): la copa crece
			// hacia delante y a los lados sin venirse abajo.
			out[vo + 1] += dy < 0 ? dy * (1 - sagDamp) : dy;
			out[vo + 2] += target.deltas[d + 2] * weight;
		}
	};

	// Adyacencia real de la malla, compartida por el campo local de cadera y
	// por el resto de targets.
	const neighbors = meshNeighbors(pack, staticData, count);
	// Suaviza un campo escalar (una entrada por vértice) con los vecinos
	// reales de la malla: quita costuras sin desplazar el conjunto.
	const smoothMaskedField = (field, mask, passes) => {
		const copy = new Float32Array(field.length);
		for (let pass = 0; pass < passes; pass++) {
			copy.set(field);
			for (let v = 0; v < count; v++) {
				if (mask[v] <= 0) continue;
				const ns = neighbors[v];
				if (!ns.length) continue;
				let sum = 0;
				for (let k = 0; k < ns.length; k++) sum += copy[ns[k]];
				field[v] = copy[v] * 0.5 + (sum / ns.length) * 0.5;
			}
		}
	};

	// ------------------------------------------------------------------
	// Pecho
	// ------------------------------------------------------------------
	// El pecho lo genera el morph pack nativo de MakeHuman, igual que el nodo
	// base del que sale este estudio: `breast_size` (0..1.5) elige los targets
	// maxcup/mincup y `solveMorph` los aplica. Así la mama nace con el pliegue
	// submamario, la pendiente del esternón y la forma de gota de un busto
	// real. Un campo radial propio, como el que había antes, la convertía en
	// una montaña: el volumen extra se sumaba sobre el pecho como un cono.
	//
	// Por encima de la talla nativa máxima el volumen se añade escalando el
	// propio delta nativo de la copa, no con una forma nueva. Al ser el mismo
	// delta, la mama crece conservando su silueta y su pliegue, y el abdomen,
	// el flanco y la espalda no se mueven: fuera de la copa el delta es nulo.
	const bustRaw = Math.max(0, Number(raw.bust ?? 0.5));
	// Firmeza: traslado rígido de la copa (arriba/abajo), sin deformarla.
	const firmRaw = Math.max(0, Math.min(1, Number(raw.firmness ?? params.firmness ?? 0.5)));
	const firmDelta = (firmRaw - 0.5) * 2;
	const firmScale = Math.min(1, bustRaw / 1.5);
	// Redondez: 0 deja la copa nativa; 1 rellena el perfil hasta una bola,
	// como en el dibujo de referencia. El tamaño lo fija `bust`.
	const roundness = Math.max(0, Math.min(1, Number(raw.bustRound ?? 0)));
	if (bustRaw > 0.001 || roundness > 0.001 || Math.abs(firmDelta) * firmScale > 0.001) {
		// Delta nativo de la copa con la talla actual: es exactamente el que
		// solveMorph ya aplicó (firmeza neutra), y sirve a la vez de peso para
		// la firmeza (0 en la raíz y el pliegue, 1 en el pezón).
		const cupFactors = calculateMorphFactors({ ...params, firmness: 0.5 });
		const cupDelta = new Float32Array(count * 3);
		const cupRegion = new Uint8Array(count);
		for (const target of pack.targets) {
			if (!target.factorValues.includes("maxcup")) continue;
			accumulateNativeTarget(cupDelta, target, cupFactors, 1);
			for (let i = 0; i < target.count; i++) cupRegion[target.indices[i]] = 1;
		}
		const cupField = new Float32Array(count);
		// Los vértices fantasma (fuera de las caras) no se dibujan, pero el
		// target nativo los incluye. Se marcan los que sí forman malla para
		// medir la punta del pecho y no la de un fantasma.
		const usedVert = new Uint8Array(count);
		for (let i = 0; i < staticData.indices.length; i++) usedVert[staticData.indices[i]] = 1;
		let cupPeak = 0;
		for (let v = 0; v < count; v++) {
			if (!cupRegion[v]) continue;
			const i = v * 3;
			cupField[v] = Math.hypot(cupDelta[i], cupDelta[i + 1], cupDelta[i + 2]);
			if (cupField[v] > cupPeak) cupPeak = cupField[v];
		}
		if (cupPeak > 1e-6) for (let v = 0; v < count; v++) cupField[v] /= cupPeak;
		// Centro y tamaño de la copa nativa, para que la firmeza se mida en
		// proporción al cuerpo y no en unidades absolutas.
		let cupWeight = 0, cupX = 0, cupY = 0, cupXX = 0, cupYY = 0;
		for (let v = 0; v < count; v++) {
			const w = cupField[v];
			if (w < 0.05) continue;
			const i = v * 3;
			const x = Math.abs(verts[i]), y = verts[i + 1];
			cupWeight += w;
			cupX += w * x; cupY += w * y;
			cupXX += w * x * x; cupYY += w * y * y;
		}
		const cupCX = cupWeight > 0 ? cupX / cupWeight : 0.92;
		const cupCY = cupWeight > 0 ? cupY / cupWeight : 2.34;
		const cupSX = cupWeight > 0 ? Math.sqrt(Math.max(1e-6, cupXX / cupWeight - cupCX * cupCX)) : 0.34;
		const cupSY = cupWeight > 0 ? Math.sqrt(Math.max(1e-6, cupYY / cupWeight - cupCY * cupCY)) : 0.34;
		const S = Math.max(0.2, (cupSX + cupSY) / 0.676);
		// Estiramiento hacia delante por encima de la talla nativa. La copa
		// nativa está completa en bust 1.5 (donde el factor maxcup llega a su
		// tope) y a partir de ahí el volumen extra crece de forma lineal hasta
		// bust 5: el slider responde en todo su recorrido y al final la mama
		// se lleva muy por delante del tórax, como en el dibujo.
		const cupT = Math.max(0, Math.min(1, (bustRaw - 1.5) / 3.5));
		const extraZ = 2.0 * cupT;
		const kz = 1 + extraZ;
		if (kz > 1.0001) {
			for (let v = 0; v < count; v++) {
				if (cupField[v] <= 1e-5) continue;
				const i = v * 3;
				verts[i + 2] += (kz - 1) * cupDelta[i + 2];
			}
		}
		// ------------------------------------------------------------------
		// Crecimiento en todas direcciones (segunda mitad del slider)
		// ------------------------------------------------------------------
		// Hasta bust 2.5 el volumen extra va hacia delante, como la copa
		// nativa. De 2.5 a 5 el crecimiento se reparte también en ancho y en
		// alto: la mama se expande como una esfera, no solo hacia delante. El
		// pico frontal no cambia, porque el estirón de arriba ya fija la talla
		// aprobada a bust 5.
		const overAll = Math.max(0, Math.min(1, (bustRaw - 2.5) / 2.5));
		const allDir = overAll * overAll * (3 - 2 * overAll);
		if (allDir > 1e-5) {
			const kSide = 0.55 * allDir;
			const kUp = 0.34 * allDir;
			const kDown = 0.14 * allDir;
			for (let v = 0; v < count; v++) {
				if (cupField[v] <= 1e-5) continue;
				const i = v * 3;
				// En el borde de la copa el campo es pequeño: se apaga el
				// crecimiento para no arrastrar el flanco ni la clavícula.
				const w = smoothstep(cupField[v] / 0.15);
				if (w <= 1e-5) continue;
				// Ancho: solo hacia fuera, para no cerrar el surco.
				const ax = Math.abs(verts[i]);
				const out = smoothstep((ax - (cupCX - 0.25 * S)) / (0.35 * S));
				if (out > 1e-5) {
					const grow = kSide * w * out * Math.max(0, ax - cupCX);
					verts[i] += Math.sign(verts[i]) * grow;
				}
				// Alto: crece sobre todo hacia arriba; hacia abajo solo un
				// poco, para no bajar el pliegue hacia el ombligo.
				const dy = verts[i + 1] - cupCY;
				verts[i + 1] += (dy >= 0 ? kUp : kDown) * w * dy;
			}
		}
		// ------------------------------------------------------------------
		// Redondez: perfil de bola
		// ------------------------------------------------------------------
		// La copa nativa es una gota: el punto más adelantado queda bajo y la
		// parte alta se repliega. La redondez rellena la parte alta hasta una
		// elipse centrada en la mitad de la mama y recoge un poco la parte
		// baja, así el frente pasa al centro y la silueta se vuelve un
		// círculo. El relleno se apaga hacia el esternón y la axila (cúpula
		// a lo ancho), de modo que el pliegue y el voladizo se conservan y el
		// frente queda redondo también de frente y en tres cuartos.
		const applyRoundness = () => {
			if (roundness <= 1e-5) return;
			// Pared del pecho sin la mama, por vértice.
			let wallSum = 0, wallN = 0;
			for (let v = 0; v < count; v++) {
				if (!usedVert[v] || cupField[v] < 0.25) continue;
				wallSum += rest[v * 3 + 2] - cupDelta[v * 3 + 2];
				wallN++;
			}
			const wallZ = wallN > 0 ? wallSum / wallN : 1.05 * S;
			// Solo se rellena la cara frontal del pecho. En el costado y la
			// axila la "pared" queda mucho más atrás y el relleno las empujaría
			// hacia delante como un bulto pegado al pecho.
			const fgCut = 0.55;
			const fgWid = 0.30;
			const wallAt = (v) => rest[v * 3 + 2] - cupDelta[v * 3 + 2];
			const frontW = (v) => smoothstep((wallAt(v) - (wallZ - fgCut * S)) / (fgWid * S));
			let zPeak = 0;
			for (let v = 0; v < count; v++) {
				if (!usedVert[v] || cupField[v] <= 0.25) continue;
				if (frontW(v) < 0.5) continue;
				// Solo la franja central de la mama fija la punta: el borde
				// exterior (axila) tiene valores altos pero no es el pecho.
				if (Math.abs(Math.abs(verts[v * 3]) - cupCX) > 0.40 * S) continue;
				if (verts[v * 3 + 2] > zPeak) zPeak = verts[v * 3 + 2];
			}
			const D = Math.max(0.15 * S, zPeak - wallZ);
			// Extensión vertical de la mama visible. Se mide con un umbral de
			// campo bajo para incluir el borde alto, que es donde la mama se
			// reúne con el pecho: si se corta ahí, la mitad superior no se
			// rellena y la silueta sigue en gota.
			// El alto de la bola es el de la copa nativa: su borde inferior es
			// el pliegue submamario y el superior, la unión con el pecho. Se
			// mide con el campo de la copa y no con "lo que sobresale", porque
			// el abdomen también sobresale y alargaba la elipse hacia abajo:
			// el relleno acababa empujando la barriga y no la mama.
			let yBot = 1e9, yTop = -1e9, axLo = 1e9, axHi = -1e9;
			for (let v = 0; v < count; v++) {
				if (!usedVert[v] || cupField[v] < 0.04) continue;
				if (frontW(v) < 0.5) continue;
				const i = v * 3;
				const d = verts[i + 2] - (rest[i + 2] - cupDelta[i + 2]);
				if (d > 0.08 * D) {
					if (verts[i + 1] < yBot) yBot = verts[i + 1];
					if (verts[i + 1] > yTop) yTop = verts[i + 1];
					const axv = Math.abs(verts[i]);
					if (axv < axLo) axLo = axv;
					if (axv > axHi) axHi = axv;
				}
			}
			if (!(yTop > yBot + 0.1 * S)) { yBot = cupCY - 0.8 * S; yTop = cupCY + 0.8 * S; }
			if (!(axHi > axLo + 0.2 * S)) { axLo = cupCX - 0.62 * S; axHi = cupCX + 0.42 * S; }
			// La bola se ancla en el pliegue (abajo) y crece hacia arriba: el
			// alto sale de la profundidad, no de la copa nativa, para que el
			// perfil sea un círculo y no una gota achatada.
			const hspan = 1.35 - 0.20 * allDir;
			const pexp = 0.5;
			const span = Math.max(0.2 * S, D * hspan);
			const yC = yBot + 0.5 * span;
			const halfH = 0.5 * span;
			// El relleno se calcula como un campo de desplazamiento y se difunde
			// antes de aplicarlo. Sin esto, en el borde alto de la copa el
			// desplazamiento caía de golpe a cero y el pecho terminaba en un
			// escalón recto; difundido, la mama se une al pecho en pendiente.
			// rArea y cupMask dependen solo de cupField: al arrastrar la
			// redondez no cambian, así que se calculan una vez por cuerpo.
			let rArea, cupMask;
			const areaCached = CUP_AREA_CACHE.get(pack);
			if (areaCached && sameFloats(areaCached.cupField, cupField)) {
				rArea = areaCached.rArea;
				cupMask = areaCached.cupMask;
			} else {
				rArea = new Uint8Array(count);
				for (let v = 0; v < count; v++) rArea[v] = cupField[v] > 0.004 ? 1 : 0;
				const rRings = 10;
				const ringCopy = new Uint8Array(count);
				for (let ring = 0; ring < rRings; ring++) {
					ringCopy.set(rArea);
					for (let v = 0; v < count; v++) {
						if (ringCopy[v]) continue;
						const ns = neighbors[v];
						for (let k = 0; k < ns.length; k++) {
							if (ringCopy[ns[k]]) { rArea[v] = 1; break; }
						}
					}
				}
				// Máscara suave de la copa: la región nativa termina en un borde
				// duro y el relleno cortaba ahí en ángulo. Difundida, el relleno se
				// apaga en pendiente dentro de la propia mama.
				cupMask = new Float32Array(count);
				for (let v = 0; v < count; v++) cupMask[v] = cupField[v] > 0.01 ? 1 : 0;
				const mPass = 40;
				const maskCopy = new Float32Array(count);
				for (let pass = 0; pass < mPass; pass++) {
					maskCopy.set(cupMask);
					for (let v = 0; v < count; v++) {
						if (!rArea[v]) continue;
						const ns = neighbors[v];
						if (!ns.length) continue;
						const inv = 1 / ns.length;
						let sum = 0;
						for (let k = 0; k < ns.length; k++) sum += maskCopy[ns[k]];
						cupMask[v] = maskCopy[v] * 0.5 + sum * inv * 0.5;
					}
				}
				CUP_AREA_CACHE.set(pack, {
					cupField: new Float32Array(cupField), rArea, cupMask,
				});
			}
			const rDisp = new Float32Array(count * 3);
			// Normales de la malla (ponderadas por área). El relleno debe
			// empujar solo la cara que mira al frente: el socavón bajo la mama
			// está a la misma altura pero detrás y mirando hacia abajo, y si
			// también se empuja, el voladizo se convierte en una pared y el
			// pliegue se parte en dos (150° de diedro).
			// Las normales se calculan con los vértices de antes de la
			// redondez: al arrastrar ese slider no cambian y se reutilizan.
			let vn;
			const normalCached = CUP_NORMAL_CACHE.get(pack);
			if (normalCached && sameFloats(normalCached.verts, verts) &&
				sameFloats(normalCached.cupField, cupField)) {
				vn = normalCached.vn;
			} else {
				const tri = staticData.indices;
				vn = new Float32Array(count * 3);
				for (let t = 0; t < tri.length; t += 3) {
					const a = tri[t] * 3, b = tri[t + 1] * 3, c = tri[t + 2] * 3;
					const abx = verts[b] - verts[a], aby = verts[b + 1] - verts[a + 1], abz = verts[b + 2] - verts[a + 2];
					const acx = verts[c] - verts[a], acy = verts[c + 1] - verts[a + 1], acz = verts[c + 2] - verts[a + 2];
					const nx = aby * acz - abz * acy;
					const ny = abz * acx - abx * acz;
					const nzc = abx * acy - aby * acx;
					vn[a] += nx; vn[a + 1] += ny; vn[a + 2] += nzc;
					vn[b] += nx; vn[b + 1] += ny; vn[b + 2] += nzc;
					vn[c] += nx; vn[c + 1] += ny; vn[c + 2] += nzc;
				}
				// Las normales se suavizan sobre la malla antes de usarlas: en el
				// pliegue la normal salta de "frontal" a "socavón" entre dos
				// vértices y el peso caía de 1 a 0 en una arista. Suavizada, la
				// transición ocupa varias aristas y el triángulo no se voltea.
				for (let v = 0; v < count; v++) {
					const i = v * 3;
					const l = Math.hypot(vn[i], vn[i + 1], vn[i + 2]);
					if (l > 1e-12) { vn[i] /= l; vn[i + 1] /= l; vn[i + 2] /= l; }
				}
				const nPass = 40;
				const normalCopy = new Float32Array(count * 3);
				for (let pass = 0; pass < nPass; pass++) {
					normalCopy.set(vn);
					for (let v = 0; v < count; v++) {
						if (!rArea[v]) continue;
						const ns = neighbors[v];
						if (!ns.length) continue;
						const inv = 1 / ns.length;
						for (let a = 0; a < 3; a++) {
							let sum = 0;
							for (let k = 0; k < ns.length; k++) sum += normalCopy[ns[k] * 3 + a];
							vn[v * 3 + a] = normalCopy[v * 3 + a] * 0.5 + sum * inv * 0.5;
						}
					}
				}
				CUP_NORMAL_CACHE.set(pack, {
					verts: new Float32Array(verts), cupField: new Float32Array(cupField), vn,
				});
			}
			const rlo = 0.55;
			// Máximo de z por celda (x,y): la cara frontal de la mama es la que
			// está en el máximo local de su celda. El socavón queda a la misma
			// altura pero 1.5 unidades detrás y así se distingue sin depender
			// de la normal, que en la pared interior apunta hacia delante.
			const cell = 0.10 * S;
			const gx0 = -3 * S, gy0 = -0.5, gx1 = 3 * S, gy1 = 5 * S;
			const gw = Math.ceil((gx1 - gx0) / cell), gh = Math.ceil((gy1 - gy0) / cell);
			let gmax;
			const gridCached = CUP_GRID_CACHE.get(pack);
			if (gridCached && gridCached.S === S && sameFloats(gridCached.verts, verts) &&
				sameFloats(gridCached.cupField, cupField)) {
				gmax = gridCached.gmax;
			} else {
				gmax = new Float32Array(gw * gh).fill(-1e9);
				for (let v = 0; v < count; v++) {
					if (!usedVert[v] || cupField[v] <= 0.004) continue;
					const gi = Math.min(gw - 1, Math.max(0, Math.floor((Math.abs(verts[v * 3]) - gx0) / cell)));
					const gj = Math.min(gh - 1, Math.max(0, Math.floor((verts[v * 3 + 1] - gy0) / cell)));
					const k = gi * gh + gj;
					if (verts[v * 3 + 2] > gmax[k]) gmax[k] = verts[v * 3 + 2];
				}
				CUP_GRID_CACHE.set(pack, {
					S, verts: new Float32Array(verts), cupField: new Float32Array(cupField), gmax,
				});
			}
			// Relleno iterativo: cada ciclo empuja hacia la elipse, difunde el
			// desplazamiento para repartirlo y lo aplica. Una sola pasada
			// difundida se queda corta en la punta (promedia con vecinos que
			// aún no han subido); repetir el empuje recupera ese hueco sin
			// perder la suavidad.
			const wField = new Float32Array(count);
			const pushField = new Float32Array(count);
			const wPass = 20;
			const rPass = 9;
			const cycles = 3;
			const softK = 0.02 * S;
			// Buffers de difusión reutilizados en todos los ciclos: antes se
			// creaba una copia completa por pasada (decenas de MB por frame).
			const wCopy = new Float32Array(count);
			const rCopy = new Float32Array(count * 3);
			for (let cycle = 0; cycle < cycles; cycle++) {
				wField.fill(0);
				pushField.fill(0);
				for (let v = 0; v < count; v++) {
					if (!rArea[v]) continue;
					const i = v * 3;
					const nl = Math.hypot(vn[i], vn[i + 1], vn[i + 2]);
					const nz = nl > 1e-12 ? vn[i + 2] / nl : 0;
					// La normal solo limita el relleno (empuje hacia delante). El
					// recogido de la mitad baja sí debe alcanzar el socavón: es el
					// que sube el polo inferior y forma la bola.
					const gi = Math.min(gw - 1, Math.max(0, Math.floor((Math.abs(verts[i]) - gx0) / cell)));
					const gj = Math.min(gh - 1, Math.max(0, Math.floor((verts[i + 1] - gy0) / cell)));
					const localMax = gmax[gi * gh + gj];
					const wFace = smoothstep((verts[i + 2] - (localMax - 0.30 * D)) / (0.30 * D));
					const wN = smoothstep((nz - 0.05) / 0.30) * wFace;
					const wall = rest[i + 2] - cupDelta[i + 2];
					const d = verts[i + 2] - wall;
					// En el borde alto de la copa la superficie queda por detrás
					// de la referencia de pared; antes se saltaba y la mitad
					// superior solo recibía el relleno difundido (quedaba en
					// pendiente). Se permite rellenar también ahí para que la
					// bola suba hasta la axila como en el dibujo.
					if (d <= -0.6 * S) continue;
					const t = (verts[i + 1] - yC) / halfH;
					if (t <= -1 || t >= 1) continue;
					// El objetivo es una elipse en z absoluta: en la parte alta y
					// baja es tangente al pecho, así que la mama se une a él sin
					// escalón y el perfil se lee como una bola.
					const Dv = Math.max(0.15 * S, D);
					const dT = Dv * Math.pow(Math.max(0, 1 - t * t), pexp) - (wall - wallZ);
					const push = dT - d;
					const wEdge = smoothstep(cupMask[v] / 0.5);
					// La redondez se reparte en una cúpula a lo ancho de la mama:
					// llena el centro y se apaga hacia el esternón y la axila, así
					// el frente queda redondo también de frente y en tres cuartos
					// y no aparece un escalón en el borde interior.
					const ax = Math.abs(verts[i]);
					const u = Math.min(1, Math.max(0, (ax - axLo) / (axHi - axLo)));
					// Meseta central con caída suave a los lados. Una potencia de
					// `sin` se apaga con pendiente infinita en el borde y partía el
					// pecho contra el esternón (pared vertical).
					const wxr = 0.45;
					const wX = smoothstep(u / wxr) * smoothstep((1 - u) / wxr);
					// Cerca del borde superior de la bola el relleno se apaga en
					// pendiente: así la mama se une al pecho sin un escalón.
					const wyf = 0.18;
					const wY = wyf > 1e-6 ? smoothstep((yC + halfH - verts[i + 1]) / (wyf * S)) : 1;
					const wPush = wN * wEdge * wX * wY * frontW(v);
					const wPull = wEdge * wX * frontW(v);
					const w = push > 0 ? wPush : wPull;
					if (w <= 1e-4) continue;
					if (push > 1e-4 || (push < -1e-4 && t < 0)) {
						// La mitad baja se recoge hacia la elipse: así el punto más
						// adelantado sube al centro y el borde inferior se redondea.
						pushField[v] = push * (t < 0 && push < 0 ? rlo : 1);
						wField[v] = w;
					}
				}
				for (let pass = 0; pass < wPass; pass++) {
					wCopy.set(wField);
					for (let v = 0; v < count; v++) {
						if (!rArea[v]) continue;
						const ns = neighbors[v];
						if (!ns.length) continue;
						const inv = 1 / ns.length;
						let sum = 0;
						for (let k = 0; k < ns.length; k++) sum += wCopy[ns[k]];
						wField[v] = wCopy[v] * 0.5 + sum * inv * 0.5;
					}
				}
				rDisp.fill(0);
				for (let v = 0; v < count; v++) {
					if (wField[v] > 1e-5) rDisp[v * 3 + 2] = pushField[v] * wField[v];
				}
				// Se difunde el desplazamiento: así el relleno se reparte en
				// pendiente sobre el pecho y el borde alto no termina en un escalón.
				for (let pass = 0; pass < rPass; pass++) {
					rCopy.set(rDisp);
					for (let v = 0; v < count; v++) {
						if (!rArea[v]) continue;
						const ns = neighbors[v];
						if (!ns.length) continue;
						const inv = 1 / ns.length;
						let sum = 0;
						for (let k = 0; k < ns.length; k++) sum += rCopy[ns[k] * 3 + 2];
						rDisp[v * 3 + 2] = rCopy[v * 3 + 2] * 0.5 + sum * inv * 0.5;
					}
				}
				// La difusión reparte el relleno y puede pasar la punta aprobada.
				// Se limita cada vértice al hueco que le queda hasta `zPeak` con
				// un mínimo suave: el frente no supera la punta aprobada y el
				// tope no deja un borde duro.
				for (let v = 0; v < count; v++) {
					const disp = rDisp[v * 3 + 2];
					if (disp <= 1e-6) continue;
					const room = zPeak - verts[v * 3 + 2];
					if (disp > room - softK) {
						const e1 = Math.exp(-room / softK);
						const e2 = Math.exp(-disp / softK);
						rDisp[v * 3 + 2] = -softK * Math.log(e1 + e2);
					}
				}
				for (let v = 0; v < count; v++) {
					if (!rArea[v] || rDisp[v * 3 + 2] === 0) continue;
					verts[v * 3 + 2] += rDisp[v * 3 + 2] * roundness;
				}
			}
		};
		// Firmeza: la copa se traslada arriba/abajo como un bloque. El peso es
		// el campo nativo (1 en el cuerpo de la mama, 0 en la raíz y el
		// pliegue), así la base se estira en pendiente y la mama no se deforma.
		const firmShiftY = (firmDelta >= 0 ? 0.36 : 0.26) * firmDelta * firmScale * S;
		const firmShiftZ = 0.12 * Math.abs(firmDelta) * firmScale * S;
		if (Math.abs(firmShiftY) > 1e-6 || Math.abs(firmShiftZ) > 1e-6) {
			// El campo suavizado no depende del valor de firmeza: solo del
			// campo de la copa. Se calcula una vez por cuerpo y luego se
			// escala por `firmShiftY/Z`. Las 160 pasadas de difusión eran el
			// mayor coste al arrastrar el slider de firmeza.
			let firmCache = FIRMNESS_FIELD_CACHE.get(pack);
			let unit;
			if (firmCache && sameFloats(firmCache.cupField, cupField)) {
				unit = firmCache.unit;
			} else {
				unit = new Float32Array(count);
				for (let v = 0; v < count; v++) unit[v] = smoothstep(cupField[v] / 0.45);
				const copy = new Float32Array(count);
				for (let pass = 0; pass < 160; pass++) {
					copy.set(unit);
					for (let v = 0; v < count; v++) {
						if (cupField[v] <= 0.02) continue;
						const ns = neighbors[v];
						if (!ns.length) continue;
						let sum = 0;
						for (let k = 0; k < ns.length; k++) sum += copy[ns[k]];
						unit[v] = copy[v] * 0.45 + (sum / ns.length) * 0.55;
					}
				}
				firmCache = { cupField: new Float32Array(cupField), unit };
				FIRMNESS_FIELD_CACHE.set(pack, firmCache);
			}
			for (let v = 0; v < count; v++) {
				if (cupField[v] <= 1e-5) continue;
				const i = v * 3;
				verts[i + 1] += firmShiftY * unit[v];
				verts[i + 2] += firmShiftZ * unit[v];
			}
		}
		// Relajación suave de la copa y su borde. La malla del tórax es gruesa
		// y el delta nativo escalado puede dejar dos triángulos girados en el
		// pliegue interior (se ve como un hoyuelo). Se reparte la curva entre
		// los vecinos: el volumen no cambia de forma apreciable y el pliegue
		// queda continuo.
		let smoothArea;
		const smoothCached = CUP_SMOOTH_AREA_CACHE.get(pack);
		if (smoothCached && sameFloats(smoothCached.cupField, cupField)) {
			smoothArea = smoothCached.smoothArea;
		} else {
			smoothArea = new Uint8Array(count);
			for (let v = 0; v < count; v++) smoothArea[v] = cupField[v] > 0.004 ? 1 : 0;
			const ringCopy = new Uint8Array(count);
			for (let ring = 0; ring < 3; ring++) {
				ringCopy.set(smoothArea);
				for (let v = 0; v < count; v++) {
					if (ringCopy[v]) continue;
					const ns = neighbors[v];
					for (let k = 0; k < ns.length; k++) {
						if (ringCopy[ns[k]]) { smoothArea[v] = 1; break; }
					}
				}
			}
			CUP_SMOOTH_AREA_CACHE.set(pack, {
				cupField: new Float32Array(cupField), smoothArea,
			});
		}
		// Relajación de la copa antes del relleno de redondez.
		const relaxCopy = new Float32Array(verts.length);
		const relaxPasses = 6;
		for (let pass = 0; pass < relaxPasses; pass++) {
			relaxCopy.set(verts);
			for (let v = 0; v < count; v++) {
				if (!smoothArea[v]) continue;
				const ns = neighbors[v];
				if (!ns.length) continue;
				const inv = 1 / ns.length;
				for (let axis = 0; axis < 3; axis++) {
					let sum = 0;
					for (let k = 0; k < ns.length; k++) sum += relaxCopy[ns[k] * 3 + axis];
					verts[v * 3 + axis] = relaxCopy[v * 3 + axis] * 0.65 + sum * inv * 0.35;
				}
			}
		}
		// La redondez se aplica al final, sobre la copa ya relajada: si se
		// aplicara antes, la relajación se comería el relleno del perfil.
		applyRoundness();
		// Un par de pasadas suaves después del relleno: quitan los triángulos
		// girados del pliegue sin comerse el perfil de bola. A redondez 0 no
		// se ejecutan, para no tocar la talla aprobada.
		if (roundness > 1e-5) {
			for (let pass = 0; pass < 6; pass++) {
				relaxCopy.set(verts);
				for (let v = 0; v < count; v++) {
					if (!smoothArea[v]) continue;
					const ns = neighbors[v];
					if (!ns.length) continue;
					const inv = 1 / ns.length;
					for (let axis = 0; axis < 3; axis++) {
						let sum = 0;
						for (let k = 0; k < ns.length; k++) sum += relaxCopy[ns[k] * 3 + axis];
						verts[v * 3 + axis] = relaxCopy[v * 3 + axis] * 0.75 + sum * inv * 0.25;
					}
				}
			}
		}
	}

	// ------------------------------------------------------------------
	// Caderas
	// ------------------------------------------------------------------
	// Ensanchamiento lateral (X) de la pelvis y de la cara EXTERNA del
	// muslo. La cara interior, la rodilla y la parte baja no se mueven; la
	// transición hacia el muslo es progresiva y sin escalones: la cadera cede
	// su parte a lo largo del fémur al grosor del muslo (reparto 1 - thighBlend).
	if (hipScale !== 0) {
		const hipField = new Float32Array(count);
		const hipMask = new Float32Array(count);
		const outer = new Float32Array(count);
		const innerGate = 0.045 * span, outerGate = 0.085 * span;
		for (let v = 0; v < count; v++) {
			const i = v * 3, o = v * 4, t = (rest[i + 1] - minY) / span;
			if (t <= 0.38 || t >= 0.64) continue;
			let pelvis = 0, thigh = 0, side = null;
			for (let k = 0; k < 4; k++) {
				const name = byName.get(skin[o + k]);
				if (name === "pelvis") pelvis += weights[o + k];
				if (name === "thigh_l" || name === "thigh_r") {
					thigh += weights[o + k];
					side = name.endsWith("_l") ? "l" : "r";
				}
			}
			if (pelvis <= 0 && thigh <= 0) continue;
			// Solo la cara exterior: la interior queda intacta.
			const gate = smoothstep((Math.abs(rest[i]) - innerGate) / (outerGate - innerGate));
			if (gate <= 0) continue;
			outer[v] = gate;
			const band = smoothstep((t - 0.36) / 0.12) * smoothstep((0.62 - t) / 0.06);
			let weight = pelvis * band;
			let thighBlend = 0;
			if (thigh > 0 && side) {
				// Desvanecido a lo largo del muslo: fuerte arriba, cero en la
				// rodilla (transición suave hacia el muslo).
				const bi = names.indexOf("thigh_" + side) * 6;
				const ax = bonePos[bi + 3] - bonePos[bi];
				const ay = bonePos[bi + 4] - bonePos[bi + 1];
				const az = bonePos[bi + 5] - bonePos[bi + 2];
				const length = Math.hypot(ax, ay, az) || 1;
				const along = ((rest[i] - bonePos[bi]) * ax + (rest[i + 1] - bonePos[bi + 1]) * ay +
					(rest[i + 2] - bonePos[bi + 2]) * az) / (length * length);
				const thighFade = smoothstep((0.55 - along) / 0.25);
				thighBlend = smoothstep((along - 0.10) / 0.20);
				weight += thigh * gate * thighFade * 0.45 * band;
			}
			// Reparto con el grosor del muslo: en el cruce cada slider aporta
			// su parte. La cadera cede solo una fracción al muslo (0.25) para
			// que la suma de ambos no haga un bache ni una arruga de normales
			// justo en la unión cadera-muslo.
			weight *= 1 - 0.25 * thighBlend;
			if (weight <= 0) continue;
			hipMask[v] = Math.min(1, weight);
			hipField[v] = rest[i] * hipMask[v];
		}
		smoothMaskedField(hipField, hipMask, 3);
		// El suavizado puede filtrar hacia la cara interior: se vuelve a
		// aplicar la puerta exterior para que el muslo interno no se mueva.
		for (let v = 0; v < count; v++) hipField[v] *= outer[v];
		let hipPeak = 0;
		for (let v = 0; v < count; v++) hipPeak = Math.max(hipPeak, Math.abs(hipField[v]));
		let smoothHipPeak = 0;
		for (let v = 0; v < count; v++) smoothHipPeak = Math.max(smoothHipPeak, Math.abs(hipField[v]));
		const hipRestore = smoothHipPeak > 1e-8 ? hipPeak / smoothHipPeak : 1;
		for (let v = 0; v < count; v++) verts[v * 3] += hipField[v] * hipRestore * 0.45 * hipScale;
	}

	// Un target neutro no deforma: se descarta para no gastar slots de morph.
	for (const k of keys) {
		let any = false;
		const a = targets[k];
		if (!a) continue;
		for (let j = 0; j < a.length; j++) {
			if (Math.abs(a[j]) > 1e-5) { any = true; break; }
		}
		if (!any) delete targets[k];
	}

	if (!keys.some((key) => targets[key])) return { order: [], vertices: verts, count };

	// Suavizado con la adyacencia real de la malla: quita las costuras donde
	// cambia el hueso dominante (hombro, cadera) sin desplazar el conjunto.
	// `axes` limita el trabajo a los ejes que el target realmente usa: el
	// muslo solo desplaza X, así que promediar Y/Z (siempre cero) era un
	// tercio del coste tirado. Seis pases en X hacen el mismo trabajo que los
	// dos pases en XYZ de antes, así que el rebuild no se encarece.
	const idx = staticData.indices;
	const smoothTarget = (arr, passes = 2, axes = null) => {
		let copy = SMOOTH_SCRATCH.get(pack);
		if (!copy || copy.length !== arr.length) {
			copy = new Float32Array(arr.length);
			SMOOTH_SCRATCH.set(pack, copy);
		}
		const first = axes ? axes[0] : 0;
		const last = axes ? axes[axes.length - 1] : 2;
		for (let pass = 0; pass < passes; pass++) {
			copy.set(arr);
			for (let v = 0; v < count; v++) {
				const ns = neighbors[v];
				if (!ns.length) continue;
				for (let axis = first; axis <= last; axis++) {
					let sum = 0;
					for (let k = 0; k < ns.length; k++) sum += copy[ns[k] * 3 + axis];
					arr[v * 3 + axis] = copy[v * 3 + axis] * 0.55 + (sum / ns.length) * 0.45;
				}
			}
		}
	};
	// Mismo target = mismo suavizado. Comparar 57k floats es mucho más barato
	// que repetir las pasadas sobre la malla.
	const smoothedKeys = new Set(["glutes", "gluteWidth", "gluteHeight", "stomach", "thigh"]);
	let smoothCache = SMOOTH_CACHE.get(pack);
	if (!smoothCache) {
		smoothCache = new Map();
		SMOOTH_CACHE.set(pack, smoothCache);
	}
	const order = keys.filter((k) => targets[k]);
	for (const k of order) {
		if (smoothedKeys.has(k)) {
			const raw = targets[k];
			const cached = smoothCache.get(k);
			if (cached && sameFloats(cached.raw, raw)) {
				targets[k] = cached.smooth;
			} else {
				const rawCopy = raw.slice();
				// El muslo necesita más pasadas que el resto: en la unión con la
				// cadera el desplazamiento lateral cambia de dueño y, con solo dos,
				// quedaba un escalón visible en la silueta exterior. Seis pasadas
				// bastan para repartir ese cambio y dejar la curva continua.
				if (k === "thigh") smoothTarget(raw, 6, [0]);
				else smoothTarget(raw);
				smoothCache.set(k, { raw: rawCopy, smooth: raw });
			}
		}
		const a = targets[k];
		for (let j = 0; j < a.length; j++) verts[j] += a[j];
	}

	// La relajación solo existe si hay una deformación que la necesita. Su
	// máscara es común a todos los sliders y se precalcula una sola vez.
	const relaxLobes = (passes) => {
		let copy = SMOOTH_SCRATCH.get(pack);
		if (!copy || copy.length !== verts.length) {
			copy = new Float32Array(verts.length);
			SMOOTH_SCRATCH.set(pack, copy);
		}
		const active = [];
		for (let v = 0; v < count; v++) {
			const i = v * 3, o = v * 4;
			const x = rest[i], y = rest[i + 1], z = rest[i + 2];
			const t = (y - minY) / span;
			let regionWeight = 0;
			for (let k = 0; k < 4; k++) {
				if (F_GLUTES[skin[o + k]]) regionWeight += weights[o + k];
			}
			if (regionWeight < 0.3) continue;
			let fall = 0;
			if (z < -0.01 && t > 0.42 && t < 0.63) {
				const cx = (x >= 0 ? 1 : -1) * gluteX;
				const dx = (x - cx) / (0.09 * span);
				const dy = (y - gluteY) / (0.095 * span);
				const dz = (z - gluteZ) / (0.085 * span);
				const cleft = Math.min(1, Math.abs(x) / (0.022 * span));
				fall = Math.exp(-(dx * dx + dy * dy + dz * dz) * 1.2 / (1.6 * 1.6))
					* cleft * regionWeight;
			}
			const blend = Math.min(0.72, fall * 0.72);
			const ns = neighbors[v];
			if (blend >= 0.005 && ns.length) active.push({ i, blend, ns });
		}
		for (let pass = 0; pass < passes; pass++) {
			copy.set(verts);
			for (const { i, blend, ns } of active) {
				for (let axis = 0; axis < 3; axis++) {
					let sum = 0;
					for (let k = 0; k < ns.length; k++) sum += copy[ns[k] * 3 + axis];
					const average = sum / ns.length;
					verts[i + axis] = copy[i + axis] * (1 - blend) + average * blend;
				}
			}
		}
	};
	const gluteActive = fGlute !== 1 || fGluteWidth !== 1 || fGluteHeight !== 1;
	if (gluteActive) relaxLobes(8);

	// Corrección local de seguridad: solo los vértices de caras invertidas se
	// acercan a sus vecinos. Si un solo eje está activo, la corrección se limita
	// a ese eje para no romper la independencia XYZ.
	const untangleLobes = (maxPasses) => {
		const triangles = [];
		const reference = rest;
		const normal = (a, ia, ib, ic) => {
			const ax = a[ia * 3], ay = a[ia * 3 + 1], az = a[ia * 3 + 2];
			const ux = a[ib * 3] - ax, uy = a[ib * 3 + 1] - ay, uz = a[ib * 3 + 2] - az;
			const vx = a[ic * 3] - ax, vy = a[ic * 3 + 1] - ay, vz = a[ic * 3 + 2] - az;
			return [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
		};
		for (let j = 0; j < idx.length; j += 3) {
			const ia = idx[j], ib = idx[j + 1], ic = idx[j + 2];
			const cy = (rest[ia * 3 + 1] + rest[ib * 3 + 1] + rest[ic * 3 + 1]) / 3;
			const cz = (rest[ia * 3 + 2] + rest[ib * 3 + 2] + rest[ic * 3 + 2]) / 3;
			const t = (cy - minY) / span;
			if (!(cz < -0.01 && t > 0.42 && t < 0.63)) continue;
			let regionWeight = 0;
			for (const v of [ia, ib, ic]) {
				for (let k = 0; k < 4; k++) {
					if (F_GLUTES[skin[v * 4 + k]]) regionWeight += weights[v * 4 + k];
				}
			}
			if (regionWeight < 0.15) continue;
			const n = normal(reference, ia, ib, ic);
			const length = Math.hypot(...n);
			if (length > 1e-7) triangles.push({ ia, ib, ic, n: n.map((x) => x / length) });
		}
		const activeAxes = [fGluteWidth !== 1, fGluteHeight !== 1, fGlute !== 1];
		const copy = new Float32Array(verts.length);
		const marked = new Set();
		for (let pass = 0; pass < maxPasses; pass++) {
			marked.clear();
			for (const { ia, ib, ic, n } of triangles) {
				const current = normal(verts, ia, ib, ic);
				const length = Math.hypot(...current);
				if (length < 1e-7 || current[0] * n[0] + current[1] * n[1] + current[2] * n[2] < 0) {
					marked.add(ia); marked.add(ib); marked.add(ic);
				}
			}
			if (!marked.size) break;
			copy.set(verts);
			for (const v of marked) {
				const ns = neighbors[v];
				if (!ns.length) continue;
				for (let axis = 0; axis < 3; axis++) {
					if (!activeAxes[axis]) continue;
					let sum = 0;
					for (let k = 0; k < ns.length; k++) sum += copy[ns[k] * 3 + axis];
					const average = sum / ns.length;
					verts[v * 3 + axis] = copy[v * 3 + axis] * 0.55 + average * 0.45;
				}
			}
		}
	};

	if (gluteActive) untangleLobes(16);
	return { order, vertices: verts, count };
}
