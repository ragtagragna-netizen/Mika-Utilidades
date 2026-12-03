# Mika Utilidades — Paquete de nodos para ComfyUI

Colección de nodos de utilidad para ComfyUI: texto y prompts, tags, listas,
índices, imágenes, sampling, resoluciones, bypass/mute y medición de tiempos.

Todos los nodos aparecen en la categoría **`Mika Utilidades/...`**.

## Instalación

1. Copiá o cloná la carpeta como `ComfyUI/custom_nodes/Mika-Utilidades`.
2. Reiniciá ComfyUI y recargá el navegador con `Ctrl + F5`.

Sin dependencias extra: usa lo que ComfyUI ya trae. La traducción requiere
`transformers`.

La carpeta `presets/` **no se incluye** en el repositorio: se crea sola la
primera vez que usás los nodos de presets. Poné ahí tus listas
(`.txt`/`.yaml`/`.yml`) o apuntá a una carpeta externa con `absolute_path`.

## Nodos

### Tags y Prompts

| Nodo | Descripción |
|---|---|
| **FILTROS-Mika** | Filtros GEN/CARA/ROPA/LUGAR sobre el prompt, extras de personajes por conteo, detección de lenguaje natural y 14 salidas. |
| **FILTROS Select-Mika** | Igual que FILTROS-Mika, con la salida elegida por combo (8 opciones). |
| **FILTROS Prompt-Mika** | Solo extrae los 4 filtros + TAGS SIN FILTRO + TAGS NATURAL. |
| **Prompt Reorganize-Mika** | Ordena el prompt por secciones y agrupa tags similares. |
| **Anima Prompt Organizer** | Reordena un prompt libre al formato de tags de Anima. |
| **Text Clean & Organize-Mika** | Limpia listas: sin repetidos, sin colores, agrupadas; muestra IN/QUITADOS/OUT. |
| **Text Clean & Organize Concat-Mika** | Igual, pero concatena varias listas antes de limpiar. |
| **Text Cleaner Compare-Mika** | Quita de `tags_in` lo repetido en `base`. |
| **Smart Tag Filter-Mika** | Filtro de tags con pesos y prefijos de color, include/exclude. |
| **Tag If-Mika** | Condicional por presencia de tags (hasta 6 pares). |
| **Tag Remover-Mika** | Remueve tags de un prompt. |
| **Tag Enchant-Mika** | Encanta un tag o palabra con sintaxis `(tag:peso)`: rango automático (`start`/`step`/`count` tan largo como quieras), salida simple (primer peso) + `prompt_list` (lista, ideal para XY plot) + `weights`. Si el tag no está, el prompt sale intacto. |
| **Tag Swap List-Mika** | Cambia el tag seleccionado por una serie de tags: lista `repl_1..N` expandible manualmente con `replacement_count`, salida simple (primer reemplazo) + `prompt_list` (lista) + `replaced` (lista con los tags de reemplazo). |
| **Tag Enchant List-Mika** | Variante sobre lista (un item por línea): sin expandir, cada línea sale encantada con su peso (`incremental`: `start + i·step`; `fijo`: `start` en todas) + `weights` con los pesos usados. |
| **Prompt Clean & Dedupe-Mika** | Normaliza separadores y quita duplicados. |
| **Prompt Edit (Loop)-Mika** | Edita el prompt con memoria entre ejecuciones. |

### String / Texto

| Nodo | Descripción |
|---|---|
| **String Selector-Mika** | Una línea por índice, con control fixed/increment/decrement/randomize. |
| **String Selector Cut-Mika** | Igual, más botón para cortar la primera línea. |
| **String Selector Multi-Mika** | Igual, más selección de varias líneas (count + modo). |
| **File Picker-Mika** | Elige archivos de una carpeta con preview; click = uno, Ctrl+click + ✔ = varios como lista. |
| **Text Box-Mika** | Caja de texto con botones copiar/seleccionar/pegar. Clic derecho → 🔒 Bloquear borrado (impide borrar, deja escribir y pegar; se guarda en el workflow), solo o en grupo (seleccionados). Bloqueado muestra candado en el header (clic = desbloquear) y contador de líneas sobre la salida. Colapsado de ancho adaptativo al título (con tope). |
| **Text Box Paste-Mika** | Igual, con botón de pegar que reemplaza todo. |
| **Note-Mika** | Nota con botones de portapapeles. |
| **Visor-Mika** | Muestra cualquier valor con preview en vivo. |
| **Tag Filter-Mika** | Conserva los primeros N segmentos de un texto. |
| **Text Affix-Mika** | Añade texto al inicio/final o reemplaza, en modo párrafo o por línea (lista). |
| **Text Replace Dynamic-Mika** | Pares find/replace dinámicos, regex opcional. |
| **Text Concatenate-Mika** | Concatena varios textos con separador. |
| **Text Slot-Mika** | Arma texto por partes: cada parte tiene un `texto` editable (con las comillas `""` donde va el valor) y un slot `valor` que es caja editable *y* socket (escribís o linkeás). Si el slot tiene valor (`aguila`), la parte sale `floating text "aguila"`; si está vacío, la parte no aporta nada. `part_count` expande/colapsa las partes; `separator` (coma por defecto) une las que salen y `trailing_comma` agrega o no la coma final. Ojo: bajar `part_count` por debajo de una parte **linkeada** la deja visible (para no perder el link) pero esa parte no entra en la salida, mismo criterio que Text Concatenate-Mika. |
| **Prompt Preset Selector-Mika** | Clon del Prompt Preset Selector. Lee presets (.txt/.yaml/.yml) desde la carpeta dedicada `presets/` o desde una carpeta externa escrita en `absolute_path` (el dropdown `preset_file` se rellena con sus archivos; recursivo). |
| **Prompt Preset Stepper-Mika** | Prompt Preset Selector-Mika con el motor escalonado del Index Stepper: selecciona bloques de `steps` presets (salida `text` como lista) y auto-avanza. |
| **Text Line Selector-Mika** | Rango de líneas como LISTA. |
| **Text Line Stepper-Mika** | Recorrido escalonado de líneas con auto-avance. |
| **Text Save-Mika** | Guarda texto en un archivo local. |
| **Primitive-Mika** | Primitivo genérico que adopta las opciones del slot conectado. |

### Traducción

| Nodo | Descripción |
|---|---|
| **Load MarianMT CheckPoint-Mika** | Carga un modelo MarianMT desde `models/MikaTranslator/`. |
| **Smart Prompt Translate-Mika** | Traduce al inglés solo lo que está en español, respetando tags. |
| **Prompt Translate to Text-Mika** | Traduce el texto completo. |

### Score / Listas

| Nodo | Descripción |
|---|---|
| **Score List** | Filas nombre+valor (hasta 50) con botones +/−. |
| **Excel-Mika** | Tabla estilo Excel para anotar pruebas (4×2 por defecto): celdas editables, filas/columnas expandibles (+Fila/–Fila/+Col/–Col), Enter baja de celda, pegar multilínea rellena hacia abajo desde la celda con foco (tabs a la derecha). Steppers ▲▼ interiores en cada celda (vacía → 0, número → ±1). Sin salidas. |
| **Float OutputList** | Texto de números → lista de FLOAT. |
| **List Unpack-Mika** | Unpack de listas/batches a N salidas. |

### Imagen

| Nodo | Descripción |
|---|---|
| **Load Image Path-Mika** | Carga desde ruta local o URL (RGBA, máscara, nombre). Sin preview. |
| **Load Image-Mika** | Como el Load Image nativo, pero además devuelve el nombre de la imagen. Compatible con inpaint/mask editor. |
| **Load Image from Dir-Mika** | Carga una imagen desde un directorio, por nombre de archivo o por índice. |
| **Clipboard to MultiRef-Mika** | La imagen del portapapeles cae en la ranura elegida (`image_1..10`) del nodo Multi Image Reference indicado por título. |
| **Load Image Mask-Mika** | Igual que Load Image-Mika, con botón para abrir el MaskEditor. |
| **Image Region Select-Mika** | Carga, pega o arrastra **una o varias imágenes** (galería de miniaturas) y marcá zonas (▭ rectángulo, ◯ círculo, ✎ lazo) en cualquiera de ellas. Cada zona **recuerda su imagen** y la lista de salida puede mezclar recortes de todas, a tamaño exacto, con relleno transparente/blanco/negro para las formas. Mover, redimensionar, reordenar, borrar, quitar imagen y deshacer. |
| **Region Unpack-Mika** | Parte la lista del selector en N salidas `IMAGE` (`imagen_1..N`) para conectar cada zona a otro nodo (p. ej. las 3 entradas del SnapRef). Si hay **menos zonas que salidas**, las de más salen como una **imagen negra de 64×64** (no rompen el grafo). |
| **Image Preview Clean-Mika** | Preview sin metadata ni workflow. |
| **Image Save Auto-Mika** | Guarda automáticamente cada imagen. |
| **Pose Gallery-Mika** | Galería de **779 poses** de dos fuentes separadas por combo: 491 de [WaveSpeed AI](https://wavespeed.ai/free-tools/ai-pose-gallery) y 288 de [POSE-DB-01](https://ai-pose-gallery.pages.dev/) (catálogo de ギア; nombres en japonés, descripción y buscador en español, sin estilo 3D). Buscador, filtro por fuente, categoría y estilo (line art / 3D), y ángulos **propios de cada sitio**: WaveSpeed Front/3/4/Side, POSE-DB suma Desde arriba y Desde abajo. Al elegir una pose se ve en el panel, se **copia al portapapeles** (📋, lista para pegar en el Anima Lineart Canvas-Mika) y con **🖼️ A calco** se manda directo como **capa de calco nueva** del **Anima Lineart Canvas-Mika** (si hay uno, ese; si hay varios, se elige por **ID** del nodo; sin portapapeles y sin cerrar la galería) y sale como `image` (900×1200) más `nombre` y `descripcion`. Las imágenes se bajan del origen de cada galería y se cachean en `user/mika_pose_gallery/`; el botón **⬇ Descargar todas** las baja de una para usarlo **sin internet**. |
| **Anima Lineart Canvas-Mika** | Resoluciones de Anima Resolutions-Mika + lienzo para dibujar/editar lineart a mano. Botón **Abrir editor**: abre una ventana flotante (no modal) con las mismas herramientas, las capas con preview, opacidad del calco, lineart, transformar y salida; el **Archivo** de la ventana suma un botón **🧍 Galería de poses** (WaveSpeed + POSE-DB) que manda la pose elegida como capa de calco; el **borrador borra también las capas de calco seleccionadas** (el área borrada queda transparente, con deshacer); se puede dibujar en el nodo y en la ventana a la vez (**Ctrl+Z** dentro de la ventana deshace el lienzo, no el grafo); la ventana abre al **90 % × 85 %** de la pantalla con el lenguaje del **editor de máscaras**, **recuerda tamaño y posición** (doble clic en el título vuelve al centro), **rueda = zoom** (20 %–1000 %, centrado en el cursor, con **botón central o Espacio + arrastre** para desplazar y un indicador que resetea al encajar), las **figuras quedan flotantes** con manijas hasta fijarlas (**Enter**, clic fuera de la figura, cambio de herramienta o de resolución) y **un clic fuera de la ventana la cierra sin perder nada** (salvo sobre el lienzo del nodo o el chip; la ✕ también fija lo flotante); el **tamaño del lienzo** se elige desde la propia ventana (sección **Tamaño**, la misma resolución del nodo, así los dos lados comparten el valor). **⚡ Lineart desde el calco**: un selector con los **7 preprocesadores de `controlnet_aux`** (`AnyLineArtPreprocessor_aux`, `CannyEdgePreprocessor`, `AnimeLineArtPreprocessor`, `LineArtPreprocessor`, `Manga2Anime_LineArt_Preprocessor`, `LineartStandardPreprocessor`, `PyraCannyPreprocessor`) y un botón que generan un lineart de las **capas de calco seleccionadas** (una o varias, base y/o capas, con sus transformaciones) y lo dejan en el **trazo** (coloreado según el modo); **no ejecuta el workflow**, solo preprocesa. Vienen **vendorizados** en `mika_lineart/` (Apache-2.0), así que **no hace falta el paquete `comfyui_controlnet_aux`**; los pesos (≈ 389 MB) se **descargan solos** la primera vez a `models/lineart/` (o con `scripts/download_lineart_models.py`). Los 3 sin modelo (Canny, PyraCanny, Standard) andan offline; los otros 4 (Realistic, Anime, Manga, AnyLine) necesitan esa descarga. Pincel y borrador con grosor propio (dos sliders **con el valor en número**) y **cursor circular** que sigue al mouse con el tamaño de la herramienta (y una cruz chica como cursor); el borrador marca en color la zona antes de borrar. **Pincel difuminado** (botón con ícono de pincel) con **tres sliders propios**: **Grosor**, **Difuminado** (borde suave sobre un núcleo nítido) y **Grano** (textura tipo lápiz/carboncillo); con difuminado y grano en 0 se comporta como el lápiz. **Cada herramienta muestra solo su slider de grosor** (lápiz —y formas—, borrador, pincel difuminado, máscara). Los ajustes de la barra (herramienta, grosores, difuminado, grano, figura, fuente, color y opacidad del calco) **se guardan dentro del workflow**, así el nodo reabre tal como lo dejaste, y el **pincel difuminado es la herramienta por defecto**. **Figuras del Paint** (línea, curva, círculo, rectángulo, rect. redondeado, polígono, triángulo, triángulo rect., rombo, pentágono, hexágono, 4 flechas, estrellas 4/5/6, bocadillos, nube, corazón, rayo) y **texto con fuentes del Paint y de cómic** (selector con vista previa de cada fuente y tamaño configurable; ~109 fuentes de cómic de gcomics/dafont se cargan con `@font-face`, y un menú **➕** permite agregar más por archivo local o por nombre). Las capas **seleccionadas se pueden invertir** (↔ horizontal / ↕ vertical). El **texto** queda editable al colocarlo: se **mueve, escala e invierte** con su marco y se **fija con Enter** (Escape lo cancela). Botón **📐** para ajustar la resolución al tamaño de la capa seleccionada (o del trazo o del calco). La herramienta **▚** permite **seleccionar a mano alzada (lazo)** un área del trazo o del calco y tratarla como **pieza flotante** (mover, escalar, rotar, espejar; Enter la fija, Escape la cancela). Al cargar una imagen, la salida **`nombre_archivo`** devuelve su nombre. **Capas**: la tira lista `trazo`, `calco`, `calco2`… con el nombre debajo y **arriba del área de dibujo**; clic selecciona, **Ctrl+clic** multi-selecciona, y **✥ / libre / ⟲ / ⛶ / ↔ / ↕** transforman **lo seleccionado** (todas juntas). Pegá (📋🖼️) o cargá (🖼️) una imagen **como calco**: se agrega como capa nueva (calco, calco2…) y se ve **tenue** (referencia para calcar, según el slider de opacidad), no como contenido editable; cada capa tiene 👁/✕/↑↓. **⤓** funde las capas seleccionadas en el **calco base**. El lazo **▚** corta de **todas las seleccionadas** (así se mueve un área del trazo y del calco a la vez) y al fijar vuelve a cada una en su lugar. **Clic derecho sobre el nodo**: *Importar proyecto…*, *Exportar proyecto (trazo + calco)* (un `.mika.json` con el trazo, el calco, sus capas, la resolución y el modo), *Guardar trazo como imagen* y *Guardar calco como imagen*. Salida **`calco`** (IMAGE): el calco compuesto sobre fondo blanco, para conectar a un autotagger (queda solo en la sesión, no en el workflow). El `image` del trazo ahora **refleja sus transformaciones** (escala/rotación/espejo). Al cambiar la resolución, el contenido (trazo y calco) se **reencaja (contain)**, así no queda recortado. El lienzo **limita su alto al ancho del nodo**: las resoluciones verticales lo **angostan** en vez de estirar el nodo hacia abajo. Con el mouse sobre el nodo: **rueda = zoom**, **botón central o Alt+arrastrar = desplazar el lienzo**. Color de trazo, limpiar, deshacer/rehacer. Modo `lineart` (fondo negro, trazos blancos) o `dibujo normal` (fondo blanco, color libre). Cargá una imagen para editarla (📂) o para calcar (🖼️), pegala del portapapeles (📋✏️ editar / 📋🖼️ calcar), o **arrastrala sobre el nodo** (entra como calco). El calco se **mueve/escala (4 esquinas, con opción de resize libre X/Y en “libre”)/rota** con ✥, se **reestablece** con ⟲, se **estira para llenar el lienzo** con ⛶ y no sale en la salida. 📄 copia la imagen resultado al portapapeles. El **Pose Studio 3D** agrupa en **Visibilidad del cuerpo** —plegada por defecto— los interruptores de **manos, pies, cabeza, brazos, piernas, muslos, pantorrillas, torso, cuello y pene**, por lado cuando corresponde y también en la captura al calco. **Pene es independiente de Torso**, el gizmo permanece anclado a pelvis y los puntos usan **colores por zona corporal**. Su punta se arrastra directamente siguiendo al cursor con compensación del clic, incluso con la cámara orbitada. Incluye **rotación de cabeza X/Y/Z**, **pecho con dos sliders** (tamaño y firmeza, morphs nativos de MakeHuman; el tamaño llega a ×2.5 del máximo nativo, el doble del margen anterior, y la firmeza sostiene la forma en los máximos), **glúteos con largo, ancho y alto**, **hombros con correctores al elevar los brazos**, **cadera y grosor de muslos independientes: la cadera ensancha la pelvis y el trocánter, el grosor engorda el muslo desde ahí hasta la rodilla y el reparto deja la silueta cadera-muslo continua (sin escalón) sin mover la rodilla o el pie**, **largo general de piernas con malla y articulaciones alineadas**, y pene hasta **×2 de largo / ×5 de grosor**. **Edad** ajusta proporciones de cabeza, tronco, brazos, antebrazos, muslos y pantorrillas respecto al mismo cuerpo adulto, conservando los ajustes manuales. Cada mano tiene **Giro** sobre su eje longitudinal además de XYZ. El botón **POV** coloca la vista y la captura entre los ojos del personaje seleccionado, sigue su cabeza y **Salir POV** restaura la cámara anterior. Salida `image` + `width`/`height`; el dibujo se guarda dentro del workflow. |
| **Anima Inpaint Canvas-Mika** | Resoluciones de Anima Resolutions-Mika + lienzo para preparar el **inpaint y la edición** de una imagen con Anima (ControlNet-LLLite). Reusa **todas** las herramientas del Lineart Canvas y suma una **máscara**: pincel 🖌️ y borrador 🧼 con **su propio slider de grosor**, overlay rojo al 45 %, botones **🧹** (limpiar) e **⇆** (invertir); la máscara entra en **deshacer** y se guarda en el workflow. La **imagen de entrada** (`imagen`, opcional) la compone el nodo en la salida `image` (escalada "contain" y centrada) y el lienzo la muestra como fondo; al cambiar la resolución, imagen y máscara se reencajan juntas para no desalinearse. Salidas: **`image`** (fondo + foto: va al LLLite de inpaint y al `VAEEncode`), **`mask`** (blanco = zona a regenerar, negro = conservar) y **`trazo`** (el dibujo solo, sobre el fondo del modo: va al LLLite de forma; usá `anima-lllite-lineart-1`, que espera justo líneas negras sobre blanco). Para que el inpaint **respete la forma del trazo** se encadenan dos `Apply Anima Control-LLLite (sd-scripts)` (el de *inpainting-v2* con `image` + `mask`, y el *lineart-1* con `trazo`), con `VAEEncode` + `SetLatentNoiseMask` para que afuera de la máscara no se toque nada. Clic derecho: importar/exportar proyecto (trazo + calco + **máscara**), guardar imagen fuente / trazo / máscara. La ventana **Abrir editor** también está disponible acá, con las herramientas de **máscara** incluidas, con el mismo tamaño, zoom, paneo, figuras flotantes, cierre por clic afuera y el **tamaño del lienzo** elegible desde la ventana.

**Receta de edición recomendada**: el *Anima Inpaint Canvas-Mika* pensado para **editar siguiendo el trazo dibujado** (como un ControlNet de lineart) sin romper el estilo, con una nota larga adentro que explica cada ajuste. Lo que se midió con una imagen real y quedó así:

- **El trazo va a `anima-lllite-lineart-1`**, que espera **líneas negras sobre fondo blanco** — exactamente lo que produce el lienzo en modo *dibujo normal* con el color negro por defecto. La **`FUERZA DEL TRAZO`** (un `Float`) arranca en **1.0**: 0 = el trazo no hace nada; 0.6–1.2 = el modelo sigue el dibujo.
- **La máscara tiene que ser ajustada.** Cuanta más área cubre, más reinventa el modelo la ropa y el color de alrededor (medido: con la máscara de todo el torso la remera pasaba de roja a verde; con la máscara justa al pecho se mantuvo roja).
- **`GrowMaskWithBlur` expand 10 / blur 10** para que no quede costura. Fuera de la máscara **no cambia nada** (medido: 0.88 de diferencia media, el ruido del VAE).
- **`animaTileRepair_v20` a 0.45 sobre la imagen original**: es el ancla de **estilo y color**. Sin él, la zona inventada (piel nueva donde había ropa) sale **plana y pálida** y se nota el parche; con él toma el sombreado y los tonos de la escena. Convive con el trazo porque los dos son LLLite.
- **LoRA de edición** (`deskup-anima-edit-general` 0.7) + positivo con el estilo plano (`flat colors, cel shading, cartoon`) y negativos anti-brillo (`3d, shiny skin, oily, glossy, plastic, render`).
- **cfg 6** (con 4.5 la edición es inestable entre semillas), steps 25, `euler_ancestral` + `sgm_uniform`, **denoise 1.0**. `anima-turbo-lora` sigue siendo compatible (bajá cfg a 1 y pasos a ~16).

**Ojo con la referencia de estilo (`Apply Cosmos Reference Latent`): es incompatible con el trazo.** Cosmos concatena un frame de referencia al latente, y eso **apaga todos los LLLite** (tanto el del trazo como el de inpaint dejan de influir: medido, diferencia 0.0 entre poner el trazo en 0 y en 2). Por eso en el workflow el nodo queda en **Bypass** y el estilo lo cuida el **tile-repair**, que sí convive con el trazo. Si activás Cosmos, el trazo y el tile **no** se usan.

También ojo con el **trazo vacío**: si no dibujás nada y `FUERZA DEL TRAZO` está en 1, el LLLite de lineart recibe un control en blanco y **aplana** la zona. Dibujá el contorno o dejá la fuerza en 0. Y el color de lo que inventa el modelo sale del prompt: si querés que combine con la escena, nombralo (p. ej. `dark blue pleated skirt`).

### Loaders

| Nodo | Descripción |
|---|---|
| **Load Lora-Mika** | LoRA con combo buscable de rutas completas (`carpeta\archivo.safetensors`), incluye `strength_model` y `strength_clip`. |
| **Load Lora (no CLIP)-Mika** | Igual que arriba pero solo MODEL (sin CLIP). |
| **Load Lora Stack-Mika** | Apila LoRAs en orden (1 → N), cada slot con combo en cascada, fuerzas propias y toggle para prender/apagar; `lora_count` controla cuántos se usan y se ven. |
| **Load Lora Stack (no CLIP)-Mika** | Igual que arriba pero solo MODEL (sin CLIP). |

### Varios

| Nodo | Descripción |
|---|---|
| **⏱ Tiempos de Ejecución** | Panel flotante y badges de tiempo por nodo. |
| **Switch-Mika** | Switch de hasta 50 inputs dinámicos con modos by index / by random / automatic. |
| **Switch Bypass-Mika** | Switch que devuelve el primer input cuyo nodo origen no está en bypass/mute. |
| **Bypass Detector-Mika** | Detecta si el nodo indicado (por título o id) está en bypass y devuelve el texto según el estado. |
| **If Any-Mika** | Condicional sobre una entrada ANY: devuelve un valor/texto u otro según condición. |
| **Fast Groups/Nodes Bypasser/Muter-Mika** | Toggles de bypass/mute por grupo o por nodo. |
| **Anima Resolutions-Mika** | Resoluciones Anima (~1 MP, 19 ratios), **ordenadas por ancho**, con el mismo control que un nodo INT: widget **fixed / increment / decrement / randomize** que mueve el ratio después de cada generación (por defecto `fixed`). |
| **Sampler/Scheduler Selector-Mika** | Lista los samplers y schedulers instalados. |
| **Custom Sampler Tangent-Mika** | Sampler + scheduler **tangent afinado** (dos etapas) en un solo nodo: genera el latente y lo decodifica (salidas `image` y `latent`). Widgets en orden tipo KSampler (`seed`, `steps`, `cfg`, `sampler`, `denoise`, `add_noise`) y los ajustes del tangent (`start`, `middle`, `end`, `pivot_1`, `pivot_2`, `slope_1`, `slope_2`) plegados en la barra de opciones avanzadas, **conectables** desde un *Sigma Curve-Mika*. Previsualiza el latente como el KSampler (si el preview está activado en ComfyUI). Sin depender de was-node-suite. |
| **Custom Sampler Scheduler-Mika** | El Custom Sampler Tangent-Mika, pero **con combo de scheduler**: mismas salidas (`image` + `latent`), mismos widgets y preview del latente, con el schedule de **cualquier scheduler del menú** (normal, karras, beta_1_1, shifted_tangent, los de otros custom nodes...). Los 7 ajustes de la curva **re-reparten las sigmas de ese scheduler** y también son conectables desde un *Sigma Curve-Mika*. |
| **Sigma Curve-Mika** | Los **7 ajustes de la curva sigma** (`start`, `middle`, `end`, `pivot_1`, `pivot_2`, `slope_1`, `slope_2`) como salidas FLOAT: una sola curva alimenta **varios** Custom Sampler Tangent/Scheduler-Mika conectando sus inputs avanzados. |
| **KSampler VAE-Mika** | Un **KSampler normal** con el **VAE integrado**: mismos widgets que el KSampler (`seed`, `steps`, `cfg`, `sampler`, `scheduler`, `denoise`), más la entrada `vae`, y salidas `image` (ya decodificada) y `latent`. Preview del latente como el KSampler. |
| **Combo PlotXY-Mika** | Listas tipadas para plots: x/y universales `*` ya con el producto cruzado (un valor sale normal, varios salen combo: texto, sampler, scheduler, cfg, steps, seed, denoise, **model**, **checkpoint**, **none**) directo al KSampler, sin loops; cada eje puede quedar vacío. `row/col_labels` a XY Grid-Mika o XYZ-GridPlot. Ojo: model/checkpoint cargan todo en RAM (2-4 como mucho) y checkpoint compara solo el MODEL con tu CLIP/VAE fijos. |
| **Single PlotXY-Mika** | Versión de un eje: una salida universal `*` (normal/combo dinámica) + labels. Para plots 1D. |
| **XY Grid-Mika** | Cuadrícula rows×cols real desde batch en orden de filas + etiquetas compactas (PIL, sin skia). **Las etiquetas mandan**: con row/col_labels conectados definen la forma (con solo `row_labels` deduce las columnas; el `columns` solo vale sin etiquetas). Celdas sobrantes se recortan, faltantes en blanco. Mezcla de tamaños se auto-ajusta a la menor. |
| **Inspector-Mika** | Inspector de slots: conectá su única salida a cualquier slot y copia SUS opciones a su caja `text` (una por línea), lista para copiar con el botón del header. El cable es solo el gesto de inspección y se quita solo. |
| **List Pick-Mika** | Item i-ésimo de una lista (con wrap). Para leer parámetros hermanos con el index del loop. |
| **Text List-Mika** | Multilínea a lista de strings (para row/col labels manuales de XYZ-GridPlot). |
| **Index Int-Mika / Index Stepper-Mika** | Índices con modos fixed/increment/random y auto-avance. |

## Notas

- El **Pose Studio 3D** del *Anima Lineart Canvas-Mika* controla el pecho con **tres sliders**: **Pecho tamaño**, **Pecho firmeza** y **Pecho redondez**. Los dos primeros usan los morphs nativos de MakeHuman (`maxcup`/`mincup` y `maxfirmness`/`minfirmness`), así que la forma base la define el propio asset y no una deformación procedural. El tamaño llega a **×5 del máximo nativo** para dejar margen de crecimiento. Por encima de la copa natural (×1) el volumen extra **escala el delta de la propia copa nativa** (`maxcup`), sin deformación procedural, así que conserva el pliegue, la pendiente del esternón y la forma de gota; a partir de la mitad del recorrido crece **en todas las direcciones**, no solo hacia delante. Hay una copa por lado, centrada en la mama nativa (no en el esternón), con un **surco fino** en la línea media, y el empuje se apaga hacia el flanco y la espalda (sin eso la piel del costado se plegaba y aparecían caras invertidas). La **firmeza** mueve la mama arriba/abajo **sin deformarla**. La **redondez** lleva el perfil lateral hacia un **círculo** anclado a la copa ya crecida: rellena la **mitad superior** hasta la axila, deja el punto más adelantado a media altura y marca el pliegue bajo la mama, de forma **gradual** (sin escalón). Como la elipse se mide sobre la copa aumentada, la bola **se adapta al tamaño**: en bust intermedio es una bola más pequeña y en bust 5 la grande, y en todos los casos el perfil se lee como un círculo en vez de una rampa. El ajuste se guarda independientemente en cada personaje.
- El **Pose Studio 3D** reparte la **cadera y el grosor del muslo** a lo largo del fémur: la cadera ensancha la pelvis y el trocánter **solo a lo ancho**, y el muslo engorda **hacia los lados** con un desvanecido largo que cubre todo el fémur (arranca en el trocánter y se apaga poco a poco hacia la rodilla), sin empujar el frente ni la espalda de la pierna: el **perfil de costado no cambia**. En el cruce cada slider aporta su parte y un **suavizado extra** reparte el cambio de dueño, así la silueta cadera-muslo queda **homogénea** (sin el escalón ni la arruga que aparecían al subir los dos a la vez) y la cara interna del muslo no se mueve.
- El workflow `workflows/custom_samplers_schedulers_mika.json` trae **un nodo por cada scheduler** del menú (los 7 del core + `beta_1_1` y `shifted_tangent`), todos con sus valores por default y alimentados por una única **Sigma Curve-Mika**, para compararlos de un vistazo.
- Los samplers con curva (Tangent y Scheduler) traen un **combo de presets** junto a la barra de ajustes avanzados: `estable`, `medio`, `más tags`, `artístico` (meseta del shifted tangent con refino suave), `original` (defaults de RES4LYF/WAS), `bong (simulado)` (imita al bong raw invirtiendo el shift del modelo), `bong (estable)` (variante con la cola más suave para manos, dedos y pies), `artístico 2` (más expresión de estilo) `equilibrado` (punto medio entre ambos: estilo del bong con mejor obediencia al prompt) `natural` (derivado del equilibrado con arranque/cota final reducidos: colores más mates y refino más suave para manos y pies) `suave` (variante aún más plana de `natural`, con menos saltos entre pasos) `artístico 2 (dedos)` (el artístico 2 con la pendiente de refino más alta, para dedos más coherentes) `artístico 2 (creativo)` (el anterior con más meseta en ruido alto, para un poco más de creatividad sin perder estabilidad) los refinamientos `artístico (manos)`, `bong (manos)` y `equilibrado (manos)` (mismas características de sus bases con más pasos de refino para manos y pies sin dedos extras) `bong (natural)` (el bong manos con start/end reducidos para colores y piel menos plásticos) y `agahari (refinado)` (curva `0.98 / 0.48 / 0.002 / 0.60 / 0.50 / 0.22 / 0.10`: creatividad moderada, definición del prompt/personaje, color natural y cola suave para líneas, manos y dedos), entre otros. Sus variantes `agahari (creativo exacto)` (`0.98 / 0.24 / 0.002 / 0.62 / 0.50 / 0.07 / 0.10`) toman la primera etapa de `bong (natural)` y `agahari (creativo inter)` (`0.98 / 0.34 / 0.002 / 0.62 / 0.50 / 0.14 / 0.10`) usa una primera etapa intermedia para conservar más obediencia al prompt; ambas mantienen la segunda etapa de Agahari refinado. `Mi Fav` es una curva personal (`0.98 / 0.30 / 0.002 / 0.66 / 0.42 / 0.15 / 0.12`) con `end=0.002` para evitar el acabado plástico. Sus finetuneos para `anima-aesthetic v1.0` son `Mi Fav (manos)` (`… / 0.15 / 0.16`: más pasos de sigma baja para manos, dedos y pies) y `Mi Fav (manos creativo)` (`… / 0.19 / 0.16`: la misma cola de refino con una meseta creativa más larga). `Fav AniV1` (`1.00 / 0.45 / 0.00 / 0.50 / 0.38 / 0.15 / 0.12`) es otro preset del usuario para `anima-aesthetic v1.0`, con más meseta que `Mi Fav` y `pivot_2` bajo para la cola de refino. Estas curvas favorecen esas cualidades, pero no garantizan una anatomía o un color concretos en todos los modelos y prompts. Elegir uno escribe los 7 ajustes; tocar cualquiera vuelve a `personalizado`.
- El paquete **registra el scheduler `shifted_tangent`** (el del *Custom Sampler Tangent-Mika*) en el menú de schedulers de ComfyUI, con su propia matemática: los KSampler lo pueden usar **sin was-node-suite**. Si WAS está instalado, se respeta el que cargue primero (la curva es la misma), así que no se duplica.
- Los nodos con avance (steppers, index) persisten su posición en el workflow.
- Si instalás extensiones con samplers/schedulers nuevos, reiniciá ComfyUI
  para que los selectores los detecten.
