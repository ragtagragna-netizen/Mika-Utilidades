/**
 * Barra plegable de las opciones avanzadas del tangent afinado del
 * Custom Sampler Tangent-Mika.
 *
 * Los widgets marcados `advanced` en el nodo se pliegan bajo una barra
 * "▸/▾ ajustes avanzados (N)" que se abre y se cierra con clic. El estado
 * vive en `node.properties.mika_show_advanced` (se guarda en el workflow).
 * Un input cableado queda siempre visible.
 *
 * El combo `preset` escribe los 7 valores de la curva al elegir uno; si se
 * toca un ajuste a mano, el combo pasa a "personalizado".
 *
 * Clic derecho sobre el nodo > "Presets de curva..." abre una ventana
 * flotante para añadir, editar, renombrar y borrar presets. Se guardan en el
 * equipo (presets/tangent_curve_presets.json, dentro del paquete pero fuera
 * del repositorio) a través de /mika/tangent_presets.
 *
 * Adaptado de was-node-suite-comfyui/web/was_advanced_inputs.js (MIT,
 * (c) WASasquatch), apoyado en `interface/decoration.js` y
 * `interface/visibility.js`.
 */
import { app } from "/scripts/app.js";
import { addSectionHeader } from "./interface/decoration.js";
import { isWidgetWired, setWidgetHidden } from "./interface/visibility.js";

const EXT_NAME = "Mika.CustomSamplerTangent.AdvancedInputs";

// Solo nuestros nodos: el Tangent y el Scheduler (misma barra de ajustes).
const OWNED = new Set(["CustomSamplerTangentMika", "CustomSamplerSchedulerMika"]);

const HEADER_NAME = "mika_advanced_header";
const OPEN_PROPERTY = "mika_show_advanced";

/**
 * Los nombres de los inputs marcados como avanzados, en orden de declaración.
 */
function advancedNames(nodeData) {
  const names = [];
  for (const group of ["required", "optional"]) {
    for (const [name, spec] of Object.entries(nodeData?.input?.[group] ?? {})) {
      if (Array.isArray(spec) && spec[1]?.advanced === true) names.push(name);
    }
  }
  return names;
}

/**
 * Los widgets dibujados para los inputs avanzados, con los controles que
 * viajan con ellos (p. ej. el combo de "control_after_generate").
 */
function advancedWidgets(node, names) {
  const found = [];
  for (const widget of node.widgets ?? []) {
    if (!names.has(widget.name)) continue;
    found.push([widget, widget]);
    for (const linked of widget.linkedWidgets ?? []) found.push([linked, widget]);
  }
  return found;
}

/**
 * Dibuja o pliega los widgets avanzados según el estado de la barra.
 * Un input cableado queda siempre dibujado.
 */
function fold(node, names) {
  const open = Boolean(node.properties?.[OPEN_PROPERTY]);
  let changed = false;
  for (const [widget, input] of advancedWidgets(node, names)) {
    // La barra manda, en cualquiera de los dos renderers.
    widget.advanced = false;
    if (widget.options) widget.options.advanced = false;
    const shown = open || isWidgetWired(input, node);
    if (setWidgetHidden(widget, !shown)) changed = true;
  }
  if (!changed) return;
  // Solo el alto se toma del tamaño recalculado.
  const computed = node.computeSize?.();
  if (computed) node.setSize([node.size[0], computed[1]]);
  node.graph?.setDirtyCanvas(true, true);
}

// -----------------------------------------------------------------------
// Presets de la curva
// -----------------------------------------------------------------------

const CURVE_KEYS = ["start", "middle", "end", "pivot_1", "pivot_2", "slope_1", "slope_2"];
const PRESET_WIDGET = "preset";
const PRESET_API = "/mika/tangent_presets";

// Los presets base viven también en nodes.py (_MIKA_TANGENT_PRESETS). Esta
// copia sirve de respaldo si el backend no responde y de valores de
// "restaurar" mientras llega la respuesta del servidor.
const BUILTIN_PRESETS = {
  estable: { start: 1.0, middle: 0.50, end: 0.0, pivot_1: 0.50, pivot_2: 0.50, slope_1: 0.05, slope_2: 0.05 },
  medio: { start: 1.0, middle: 0.55, end: 0.0, pivot_1: 0.50, pivot_2: 0.50, slope_1: 0.07, slope_2: 0.05 },
  "más tags": { start: 1.0, middle: 0.58, end: 0.0, pivot_1: 0.50, pivot_2: 0.50, slope_1: 0.07, slope_2: 0.05 },
  original: { start: 1.0, middle: 0.50, end: 0.0, pivot_1: 0.60, pivot_2: 0.60, slope_1: 0.20, slope_2: 0.20 },
  // Meseta del shifted_tangent con refino suave (carácter artístico estable).
  artístico: { start: 1.0, middle: 0.50, end: 0.0, pivot_1: 0.60, pivot_2: 0.50, slope_1: 0.20, slope_2: 0.05 },
  // Bong simulado con la curva del modelo (shift 3 de Anima): imita al
  // bong raw con error ~0.01 sigmas, de 12 a 50 pasos.
  "bong (simulado)": { start: 1.0, middle: 0.22, end: 0.0, pivot_1: 0.65, pivot_2: 0.55, slope_1: 0.10, slope_2: 0.20 },
  // Bong con cola mas suave para manos/dedos/pies (salto 0.140 -> 0.102).
  "bong (estable)": { start: 1.0, middle: 0.24, end: 0.0, pivot_1: 0.62, pivot_2: 0.58, slope_1: 0.07, slope_2: 0.05 },
  // Artistico con un poco mas de expresion de estilo.
  "artístico 2": { start: 1.0, middle: 0.52, end: 0.0, pivot_1: 0.62, pivot_2: 0.52, slope_1: 0.22, slope_2: 0.06 },
  // 50/50 entre bong (estable) y artístico 2: estilo + obediencia al prompt.
  equilibrado: { start: 1.0, middle: 0.38, end: 0.0, pivot_1: 0.62, pivot_2: 0.55, slope_1: 0.15, slope_2: 0.06 },
  // Del equilibrado: arranque y cota final ligeramente por debajo del ruido
  // puro. Colores mas mates y cola de refino suave (menos dedos extra).
  natural: { start: 0.98, middle: 0.36, end: 0.002, pivot_1: 0.58, pivot_2: 0.52, slope_1: 0.14, slope_2: 0.045 },
  // Mas suave que natural: pendientes/pivotes bajos, salto max 0.087.
  suave: { start: 0.97, middle: 0.34, end: 0.002, pivot_1: 0.55, pivot_2: 0.50, slope_1: 0.10, slope_2: 0.03 },
  // Igual que artistico 2 pero con slope_2=0.10: mas pasos de sigma baja
  // para dedos y cola menos brusca.
  "artístico 2 (dedos)": { start: 1.0, middle: 0.52, end: 0.0, pivot_1: 0.62, pivot_2: 0.52, slope_1: 0.22, slope_2: 0.10 },
  // Igual que artistico 2 (dedos) con slope_1 = 0.26: mas meseta creativa.
  "artístico 2 (creativo)": { start: 1.0, middle: 0.52, end: 0.0, pivot_1: 0.62, pivot_2: 0.52, slope_1: 0.26, slope_2: 0.10 },
  // Refinamientos para manos y pies (sin dedos extras), conservando los
  // colores, la representacion del artista y la creatividad de cada base.
  "artístico (manos)": { start: 1.0, middle: 0.50, end: 0.0, pivot_1: 0.60, pivot_2: 0.50, slope_1: 0.20, slope_2: 0.08 },
  "bong (manos)": { start: 1.0, middle: 0.24, end: 0.0, pivot_1: 0.62, pivot_2: 0.55, slope_1: 0.07, slope_2: 0.08 },
  "equilibrado (manos)": { start: 1.0, middle: 0.38, end: 0.0, pivot_1: 0.62, pivot_2: 0.50, slope_1: 0.15, slope_2: 0.08 },
  // Igual que bong (manos) pero con start/end reducidos: menos plastico.
  "bong (natural)": { start: 0.98, middle: 0.24, end: 0.002, pivot_1: 0.62, pivot_2: 0.55, slope_1: 0.07, slope_2: 0.08 },
  // Meseta creativa moderada, color natural y cola suave para lineas y manos.
  "agahari (refinado)": { start: 0.98, middle: 0.48, end: 0.002, pivot_1: 0.60, pivot_2: 0.50, slope_1: 0.22, slope_2: 0.10 },
  // Primera etapa Bong natural exacta + segunda etapa Agahari refinada.
  "agahari (creativo exacto)": { start: 0.98, middle: 0.24, end: 0.002, pivot_1: 0.62, pivot_2: 0.50, slope_1: 0.07, slope_2: 0.10 },
  // Primera etapa intermedia para conservar mas obediencia al prompt.
  "agahari (creativo inter)": { start: 0.98, middle: 0.34, end: 0.002, pivot_1: 0.62, pivot_2: 0.50, slope_1: 0.14, slope_2: 0.10 },
  // Curva personal del usuario, con end 0.002 para evitar el acabado plastico.
  "Mi Fav": { start: 0.98, middle: 0.30, end: 0.002, pivot_1: 0.66, pivot_2: 0.42, slope_1: 0.15, slope_2: 0.12 },
  // Finetuneo para anima-aesthetic v1.0: solo sube slope_2 para refinar
  // manos, dedos y pies sin tocar el resto de la curva.
  "Mi Fav (manos)": { start: 0.98, middle: 0.30, end: 0.002, pivot_1: 0.66, pivot_2: 0.42, slope_1: 0.15, slope_2: 0.16 },
  // Misma cola de refino con slope_1 mas alto: meseta creativa mas larga.
  "Mi Fav (manos creativo)": { start: 0.98, middle: 0.30, end: 0.002, pivot_1: 0.66, pivot_2: 0.42, slope_1: 0.19, slope_2: 0.16 },
  // Preset del usuario para anima-aesthetic v1.0: mas meseta, pivot 1
  // centrado y pivote 2 en 0.38 para la cola de refino.
  "Fav AniV1": { start: 1.00, middle: 0.45, end: 0.00, pivot_1: 0.50, pivot_2: 0.38, slope_1: 0.15, slope_2: 0.12 },
  // Segundo preset del usuario para anima-aesthetic v1.0: meseta media algo
  // mas alta que "Fav AniV1" y pivotes escalonados (0.55 / 0.40).
  "Fav2 AniV1": { start: 1.00, middle: 0.50, end: 0.00, pivot_1: 0.55, pivot_2: 0.40, slope_1: 0.15, slope_2: 0.12 },
};

// Tabla efectiva: base + overrides locales - ocultos. La reemplaza la
// respuesta de /mika/tangent_presets (que es la fuente de verdad).
let PRESETS = { ...BUILTIN_PRESETS };
const PRESET_STATE = {
  loaded: false,
  builtins: Object.keys(BUILTIN_PRESETS),
  basePresets: { ...BUILTIN_PRESETS },
  custom: {},
  hidden: [],
};

function basePreset(name) {
  return PRESET_STATE.basePresets[name] || BUILTIN_PRESETS[name] || null;
}

function widgetNamed(node, name) {
  return (node.widgets ?? []).find((widget) => widget.name === name);
}

function ownedNodes() {
  const graph = app.graph;
  const list = graph?._nodes ?? graph?.nodes ?? [];
  return list.filter((node) => OWNED.has(String(node?.comfyClass ?? node?.type ?? "")));
}

/** Nombres del combo: "personalizado" + presets efectivos en orden. */
function presetComboValues() {
  return ["personalizado", ...Object.keys(PRESETS)];
}

/** Escribe la lista de presets en el combo del nodo (sin tocar la curva). */
function setPresetOptions(node) {
  const widget = widgetNamed(node, PRESET_WIDGET);
  if (!widget) return;
  const names = presetComboValues();
  if (widget.options) widget.options.values = names;
  // Un preset borrado deja el workflow en "personalizado" y conserva los
  // 7 valores que ya tenía en los widgets.
  if (!names.includes(widget.value)) widget.value = "personalizado";
  node.setDirtyCanvas?.(true, true);
}

function refreshComboOptions() {
  for (const node of ownedNodes()) setPresetOptions(node);
}

function cleanPresetValues(raw) {
  if (!raw || typeof raw !== "object") return null;
  const values = {};
  for (const key of CURVE_KEYS) {
    const value = Number(raw[key]);
    if (!Number.isFinite(value)) return null;
    values[key] = value;
  }
  return values;
}

/** Reemplaza la tabla local con el estado del servidor. */
function applyPresetState(data) {
  if (!data || typeof data.presets !== "object" || data.presets === null) return false;
  const table = {};
  for (const [name, raw] of Object.entries(data.presets)) {
    const values = cleanPresetValues(raw);
    if (name && name !== "personalizado" && values) table[name] = values;
  }
  PRESETS = table;
  PRESET_STATE.loaded = true;
  const baseTable = {};
  if (data.base_presets && typeof data.base_presets === "object") {
    for (const [name, raw] of Object.entries(data.base_presets)) {
      const values = cleanPresetValues(raw);
      if (name && values) baseTable[name] = values;
    }
  }
  PRESET_STATE.basePresets = Object.keys(baseTable).length
    ? baseTable
    : { ...BUILTIN_PRESETS };
  PRESET_STATE.builtins = Array.isArray(data.builtins) && data.builtins.length
    ? data.builtins.slice()
    : Object.keys(PRESET_STATE.basePresets);
  PRESET_STATE.custom = (data.custom && typeof data.custom === "object") ? data.custom : {};
  PRESET_STATE.hidden = Array.isArray(data.hidden) ? data.hidden.slice() : [];
  refreshComboOptions();
  return true;
}

async function loadPresetState() {
  try {
    const response = await fetch(PRESET_API, { cache: "no-store" });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return applyPresetState(await response.json());
  } catch (error) {
    console.warn(
      `[${EXT_NAME}] No se pudieron leer los presets locales; se usan los base.`, error);
    return false;
  }
}

async function mutatePresets(payload) {
  const response = await fetch(PRESET_API, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  let data = null;
  try {
    data = await response.json();
  } catch (error) {
    data = null;
  }
  if (!response.ok || !data) {
    throw new Error(data?.error || `No se pudo guardar (HTTP ${response.status}).`);
  }
  applyPresetState(data);
  return data;
}

/** Escribe los 7 valores del preset en los widgets (sin disparar callbacks). */
function applyPreset(node, name) {
  const values = PRESETS[name];
  if (!values) return;
  for (const key of CURVE_KEYS) {
    const widget = widgetNamed(node, key);
    // Un input cableado manda: su valor viene de Sigma Curve-Mika.
    if (!widget || isWidgetWired(widget, node)) continue;
    widget.value = values[key];
  }
  node.setDirtyCanvas?.(true, true);
}

/** Un ajuste manual deja el combo en "personalizado" (sin disparar callbacks). */
function markPersonalizado(node) {
  const widget = widgetNamed(node, PRESET_WIDGET);
  if (widget && widget.value !== "personalizado") {
    widget.value = "personalizado";
    node.setDirtyCanvas?.(true, true);
  }
}

/** Valores actuales de la curva en el nodo (punto de partida de un preset). */
function currentCurveValues(node) {
  const values = {};
  for (const key of CURVE_KEYS) {
    const value = Number(widgetNamed(node, key)?.value);
    values[key] = Number.isFinite(value) ? value : BUILTIN_PRESETS.estable[key];
  }
  return values;
}

// -----------------------------------------------------------------------
// Ventana flotante de presets
// -----------------------------------------------------------------------

const UI = {
  overlay: "position:fixed;inset:0;background:rgba(0,0,0,0.55);z-index:10000;" +
    "display:flex;align-items:center;justify-content:center;",
  box: "background:#1b1e24;color:#e6edf3;border:1px solid #444;border-radius:8px;" +
    "width:min(640px,94vw);max-height:84vh;display:flex;flex-direction:column;" +
    "box-shadow:0 8px 32px rgba(0,0,0,0.6);overflow:hidden;box-sizing:border-box;",
  header: "display:flex;align-items:center;gap:10px;padding:10px 12px;" +
    "border-bottom:1px solid #333;cursor:move;user-select:none;",
  body: "display:flex;flex:1 1 auto;min-height:0;",
  listCol: "width:236px;min-width:180px;border-right:1px solid #333;" +
    "display:flex;flex-direction:column;min-height:0;",
  list: "flex:1 1 auto;overflow-y:auto;padding:6px;",
  listFoot: "padding:8px;border-top:1px solid #333;display:flex;gap:6px;",
  editor: "flex:1 1 auto;padding:12px;overflow-y:auto;min-width:0;",
  field: "width:100%;box-sizing:border-box;background:#222;color:#eee;" +
    "border:1px solid #444;border-radius:4px;font:12px sans-serif;padding:5px 6px;outline:none;",
  label: "display:flex;flex-direction:column;gap:3px;font:11px sans-serif;color:#9aa7b4;",
  grid: "display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin-top:10px;",
  note: "font:10px sans-serif;color:#7f8c9a;margin-top:10px;line-height:1.4;",
  status: "min-height:16px;font:11px sans-serif;margin-top:8px;white-space:pre-wrap;",
  actions: "display:flex;gap:8px;margin-top:10px;flex-wrap:wrap;",
};

function makeButton(text, tone = "normal") {
  const palettes = {
    normal: ["#26303a", "#9cdcfe", "#3a4a5a"],
    ok: ["#2a5a2a", "#d8f5d8", "#4a4a4a"],
    danger: ["#3a2222", "#f8b0b0", "#644"],
    warn: ["#3a3422", "#f0d890", "#665"],
  };
  const [background, color, border] = palettes[tone] ?? palettes.normal;
  const el = document.createElement("button");
  el.type = "button";
  el.textContent = text;
  el.style.cssText =
    `background:${background};color:${color};border:1px solid ${border};` +
    "border-radius:4px;font:12px sans-serif;padding:5px 10px;cursor:pointer;";
  return el;
}

let presetModal = null;

function closePresetModal() {
  if (!presetModal) return;
  try { presetModal.overlay.remove(); } catch (error) { /* ya no está */ }
  try { window.removeEventListener("keydown", presetModal.onKey, true); } catch (error) { /* no-op */ }
  presetModal = null;
}

function openPresetManager(node) {
  closePresetModal();

  const overlay = document.createElement("div");
  overlay.style.cssText = UI.overlay;

  const box = document.createElement("div");
  box.style.cssText = UI.box;

  const header = document.createElement("div");
  header.style.cssText = UI.header;
  const title = document.createElement("div");
  title.style.cssText = "flex:1;font:600 14px sans-serif;";
  title.textContent = "Presets de curva";
  const closeBtn = makeButton("✖", "normal");
  closeBtn.title = "Cerrar (Esc)";
  closeBtn.style.padding = "2px 8px";
  closeBtn.onclick = closePresetModal;
  header.append(title, closeBtn);

  // Mover la ventana arrastrando la cabecera.
  header.addEventListener("mousedown", (event) => {
    if (event.target.closest("button")) return;
    const rect = box.getBoundingClientRect();
    box.style.position = "fixed";
    box.style.left = `${rect.left}px`;
    box.style.top = `${rect.top}px`;
    const dx = event.clientX - rect.left;
    const dy = event.clientY - rect.top;
    const onMove = (moveEvent) => {
      box.style.left = `${Math.max(0, moveEvent.clientX - dx)}px`;
      box.style.top = `${Math.max(0, moveEvent.clientY - dy)}px`;
    };
    const onUp = () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
    event.preventDefault();
  });

  const body = document.createElement("div");
  body.style.cssText = UI.body;

  const listCol = document.createElement("div");
  listCol.style.cssText = UI.listCol;
  const list = document.createElement("div");
  list.style.cssText = UI.list;
  const listFoot = document.createElement("div");
  listFoot.style.cssText = UI.listFoot;
  const newBtn = makeButton("+ Nuevo");
  listFoot.appendChild(newBtn);
  listCol.append(list, listFoot);

  const editor = document.createElement("div");
  editor.style.cssText = UI.editor;

  const nameLabel = document.createElement("label");
  nameLabel.style.cssText = UI.label;
  nameLabel.textContent = "Nombre";
  const nameInput = document.createElement("input");
  nameInput.type = "text";
  nameInput.placeholder = "Mi preset";
  nameInput.maxLength = 64;
  nameInput.style.cssText = UI.field;
  nameInput.style.marginTop = "3px";
  nameLabel.appendChild(nameInput);

  const grid = document.createElement("div");
  grid.style.cssText = UI.grid;
  const fields = {};
  for (const key of CURVE_KEYS) {
    const wrap = document.createElement("label");
    wrap.style.cssText = UI.label;
    const label = document.createElement("span");
    label.textContent = key;
    const input = document.createElement("input");
    input.type = "number";
    input.step = "0.01";
    input.min = key.startsWith("slope") ? "0.01" : "0";
    input.max = key.startsWith("slope") ? "10" : "1";
    input.style.cssText = UI.field;
    wrap.append(label, input);
    grid.appendChild(wrap);
    fields[key] = input;
  }

  const note = document.createElement("div");
  note.style.cssText = UI.note;
  note.textContent =
    "Se guardan en presets/tangent_curve_presets.json (local y versionado " +
    "con el paquete). Renombrar un preset base crea una copia; los tuyos se mueven.";

  const status = document.createElement("div");
  status.style.cssText = UI.status;

  const actions = document.createElement("div");
  actions.style.cssText = UI.actions;
  const saveBtn = makeButton("Guardar", "ok");
  const deleteBtn = makeButton("Borrar", "danger");
  const restoreBtn = makeButton("Restaurar base", "warn");
  actions.append(saveBtn, deleteBtn, restoreBtn);

  editor.append(nameLabel, grid, note, status, actions);
  body.append(listCol, editor);
  box.append(header, body);
  overlay.appendChild(box);
  document.body.appendChild(overlay);

  const modal = {
    overlay,
    onKey: (event) => {
      if (event.key === "Escape") closePresetModal();
    },
  };
  // En captura: algunos diálogos de ComfyUI cortan la propagación normal.
  window.addEventListener("keydown", modal.onKey, true);
  overlay.addEventListener("mousedown", (event) => {
    if (event.target === overlay) closePresetModal();
  });
  presetModal = modal;

  const selection = { name: null, original: null, isNew: true };
  let deleteArmed = false;
  let deleteTimer = null;
  let busy = false;

  function setStatus(text, isError = true) {
    status.textContent = text || "";
    status.style.color = isError ? "#f88" : "#8f8";
  }

  function disarmDelete() {
    deleteArmed = false;
    deleteBtn.textContent = "Borrar";
    if (deleteTimer) {
      clearTimeout(deleteTimer);
      deleteTimer = null;
    }
  }

  function updateButtons() {
    const hiddenSel = !selection.isNew && PRESET_STATE.hidden.includes(selection.name);
    deleteBtn.style.display = (selection.isNew || hiddenSel) ? "none" : "";
    const isBase = !selection.isNew && PRESET_STATE.builtins.includes(selection.name);
    const changed = isBase && (
      selection.name in PRESET_STATE.custom || hiddenSel);
    restoreBtn.style.display = changed ? "" : "none";
    saveBtn.disabled = busy;
    deleteBtn.disabled = busy;
    restoreBtn.disabled = busy;
  }

  function renderList() {
    list.innerHTML = "";
    for (const name of Object.keys(PRESETS)) {
      const selected = !selection.isNew && name === selection.name;
      const item = document.createElement("div");
      item.style.cssText =
        "padding:6px 8px;border-radius:4px;cursor:pointer;font:12px sans-serif;" +
        (selected ? "background:#2c3e50;color:#fff;" : "color:#cfd8e3;");
      const nameEl = document.createElement("div");
      nameEl.textContent = name;
      nameEl.style.cssText = "white-space:nowrap;overflow:hidden;text-overflow:ellipsis;";
      const meta = document.createElement("div");
      meta.style.cssText = "color:#7f8c9a;font:10px monospace;white-space:nowrap;" +
        "overflow:hidden;text-overflow:ellipsis;";
      meta.textContent = CURVE_KEYS.map((key) => Number(PRESETS[name][key]).toFixed(2)).join(" / ");
      item.append(nameEl, meta);
      item.onclick = () => selectPreset(name);
      list.appendChild(item);
    }
    // Los base borrados siguen a la vista (en gris) para poder
    // seleccionarlos y usar "Restaurar base".
    for (const name of PRESET_STATE.hidden) {
      const values = basePreset(name);
      if (!values || PRESETS[name]) continue;
      const selected = !selection.isNew && name === selection.name;
      const item = document.createElement("div");
      item.style.cssText =
        "padding:6px 8px;border-radius:4px;cursor:pointer;font:12px sans-serif;" +
        "opacity:0.55;" +
        (selected ? "background:#2c3e50;color:#fff;" : "color:#9aa7b4;");
      const nameEl = document.createElement("div");
      nameEl.textContent = `${name} (oculto)`;
      nameEl.style.cssText = "white-space:nowrap;overflow:hidden;text-overflow:ellipsis;";
      const meta = document.createElement("div");
      meta.style.cssText = "color:#6b7682;font:10px monospace;white-space:nowrap;" +
        "overflow:hidden;text-overflow:ellipsis;";
      meta.textContent = CURVE_KEYS.map((key) => Number(values[key]).toFixed(2)).join(" / ");
      item.append(nameEl, meta);
      item.onclick = () => selectPreset(name);
      list.appendChild(item);
    }
    if (!list.children.length) {
      const empty = document.createElement("div");
      empty.style.cssText = "padding:10px;color:#7f8c9a;font:11px sans-serif;";
      empty.textContent = "No hay presets. Usá «+ Nuevo».";
      list.appendChild(empty);
    }
  }

  function selectPreset(name) {
    disarmDelete();
    setStatus("");
    let values;
    if (name && PRESETS[name]) {
      values = PRESETS[name];
      selection.name = name;
      selection.original = name;
      selection.isNew = false;
    } else if (name && PRESET_STATE.hidden.includes(name) && basePreset(name)) {
      // Base borrado: se puede volver a guardar o restaurar.
      values = basePreset(name);
      selection.name = name;
      selection.original = name;
      selection.isNew = false;
    } else {
      values = currentCurveValues(node);
      selection.name = null;
      selection.original = null;
      selection.isNew = true;
    }
    nameInput.value = selection.isNew ? "" : (name || "");
    for (const key of CURVE_KEYS) {
      fields[key].value = Number(values[key]).toFixed(2);
    }
    updateButtons();
    renderList();
  }

  function readForm() {
    const name = nameInput.value.trim();
    if (!name) {
      setStatus("Escribí un nombre para el preset.");
      nameInput.focus();
      return null;
    }
    if (name.toLowerCase() === "personalizado") {
      setStatus("«personalizado» es una opción reservada.");
      return null;
    }
    const values = {};
    for (const key of CURVE_KEYS) {
      const raw = fields[key].value.trim().replace(",", ".");
      const value = Number(raw);
      const min = key.startsWith("slope") ? 0.01 : 0;
      const max = key.startsWith("slope") ? 10 : 1;
      if (!raw || !Number.isFinite(value) || value < min || value > max) {
        setStatus(`${key} debe ser un número entre ${min} y ${max}.`);
        fields[key].focus();
        return null;
      }
      values[key] = value;
    }
    return { name, values };
  }

  newBtn.onclick = () => {
    nameInput.value = "";
    selectPreset(null);
    nameInput.focus();
  };

  saveBtn.onclick = async () => {
    if (busy) return;
    const form = readForm();
    if (!form) return;
    const active = widgetNamed(node, PRESET_WIDGET)?.value;
    const payload = { action: "save", name: form.name, values: form.values };
    if (selection.original && selection.original !== form.name) {
      payload.original = selection.original;
    }
    busy = true;
    updateButtons();
    setStatus("Guardando...", false);
    try {
      await mutatePresets(payload);
      selectPreset(form.name);
      if (active === form.name || active === payload.original) {
        // Si venía de un renombre, el combo sigue apuntando al nombre viejo:
        // se pasa al nuevo antes de escribir la curva.
        const presetWidget = widgetNamed(node, PRESET_WIDGET);
        if (presetWidget) presetWidget.value = form.name;
        applyPreset(node, form.name);
      }
      setStatus(`«${form.name}» guardado.`, false);
    } catch (error) {
      setStatus(String(error?.message || error));
    } finally {
      busy = false;
      updateButtons();
    }
  };

  deleteBtn.onclick = async () => {
    if (busy || selection.isNew) return;
    if (!deleteArmed) {
      deleteArmed = true;
      deleteBtn.textContent = "¿Confirmar borrado?";
      deleteTimer = setTimeout(disarmDelete, 4000);
      return;
    }
    const name = selection.name;
    disarmDelete();
    const active = widgetNamed(node, PRESET_WIDGET)?.value;
    busy = true;
    updateButtons();
    setStatus("Borrando...", false);
    try {
      await mutatePresets({ action: "delete", name });
      if (active === name) markPersonalizado(node);
      const next = Object.keys(PRESETS)[0];
      selectPreset(next || null);
      setStatus(`«${name}» borrado.`, false);
    } catch (error) {
      setStatus(String(error?.message || error));
    } finally {
      busy = false;
      updateButtons();
    }
  };

  restoreBtn.onclick = async () => {
    if (busy || selection.isNew) return;
    const name = selection.name;
    if (!PRESET_STATE.builtins.includes(name)) return;
    busy = true;
    updateButtons();
    setStatus("Restaurando...", false);
    try {
      await mutatePresets({ action: "reset", name });
      const active = widgetNamed(node, PRESET_WIDGET)?.value;
      selectPreset(name);
      if (active === name) applyPreset(node, name);
      setStatus(`«${name}» volvió a su versión base.`, false);
    } catch (error) {
      setStatus(String(error?.message || error));
    } finally {
      busy = false;
      updateButtons();
    }
  };

  selectPreset(widgetNamed(node, PRESET_WIDGET)?.value);

  if (!PRESET_STATE.loaded) {
    setStatus("Cargando presets...", false);
    loadPresetState().then((ok) => {
      if (presetModal !== modal) return;
      if (!ok) setStatus("No se pudo leer el archivo local; se usan los base.");
      else setStatus("");
      selectPreset(selection.isNew ? null : selection.name);
    });
  }
}

// -----------------------------------------------------------------------
// Extensión
// -----------------------------------------------------------------------

app.registerExtension({
  name: EXT_NAME,

  async setup() {
    // Trae los presets locales (y refresca los combos ya dibujados).
    await loadPresetState();
  },

  async beforeRegisterNodeDef(nodeType, nodeData) {
    if (!OWNED.has(String(nodeData?.name ?? ""))) return;
    const declared = advancedNames(nodeData);
    if (!declared.length) return;

    const proto = nodeType.prototype;
    // Los defs se registran de nuevo en un refresh: no envolver dos veces.
    if (proto.__mika_advanced_inputs_wrapped) return;
    proto.__mika_advanced_inputs_wrapped = true;
    const names = new Set(declared);

    const originalOnNodeCreated = proto.onNodeCreated;
    proto.onNodeCreated = function () {
      const result = originalOnNodeCreated?.apply(this, arguments);
      try {
        this.properties = this.properties ?? {};
        if (!(OPEN_PROPERTY in this.properties)) this.properties[OPEN_PROPERTY] = false;
        const node = this;
        const first = (this.widgets ?? []).find((widget) => names.has(widget.name));
        if (first) {
          addSectionHeader(this, {
            name: HEADER_NAME,
            before: first.name,
            title: (node) => {
              const open = Boolean(node.properties?.[OPEN_PROPERTY]);
              return `${open ? "\u25be" : "\u25b8"} ajustes avanzados (${names.size})`;
            },
            onClick: (node) => {
              node.properties[OPEN_PROPERTY] = !node.properties[OPEN_PROPERTY];
              fold(node, names);
            },
          });
        }
        fold(this, names);

        // Combo de presets: escribe la curva y vuelve a "personalizado" si
        // el usuario toca un ajuste a mano.
        const preset = widgetNamed(node, PRESET_WIDGET);
        if (preset) {
          setPresetOptions(node);
          const originalPresetCb = preset.callback;
          preset.callback = function (value) {
            originalPresetCb?.apply(this, arguments);
            applyPreset(node, value);
          };
        }
        for (const key of CURVE_KEYS) {
          const widget = widgetNamed(node, key);
          if (!widget) continue;
          const originalCb = widget.callback;
          widget.callback = function (value) {
            originalCb?.apply(this, arguments);
            markPersonalizado(node);
          };
        }
      } catch (error) {
        console.error(`[${EXT_NAME}] Failed to fold ${this.type}:`, error);
      }
      return result;
    };

    const originalOnConfigure = proto.onConfigure;
    proto.onConfigure = function () {
      const result = originalOnConfigure?.apply(this, arguments);
      try {
        fold(this, names);
        setPresetOptions(this);
      } catch (error) {
        console.error(`[${EXT_NAME}] Failed to fold ${this.type}:`, error);
      }
      return result;
    };

    const originalOnConnectionsChange = proto.onConnectionsChange;
    proto.onConnectionsChange = function () {
      const result = originalOnConnectionsChange?.apply(this, arguments);
      try {
        fold(this, names);
      } catch (error) {
        console.error(`[${EXT_NAME}] Failed to fold ${this.type}:`, error);
      }
      return result;
    };

    // Clic derecho: abrir la ventana de presets.
    const originalGetExtraMenuOptions = proto.getExtraMenuOptions;
    proto.getExtraMenuOptions = function (canvas, options) {
      const result = originalGetExtraMenuOptions?.apply(this, arguments);
      if (Array.isArray(options)) {
        options.push(null);
        options.push({
          content: "Presets de curva...",
          callback: () => openPresetManager(this),
        });
      }
      return result;
    };
  },
});
