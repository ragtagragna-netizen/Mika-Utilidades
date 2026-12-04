"""Registro de preprocesadores de profundidad para el canvas ControlNet.

Los detectores no se vendorizan (los pesos son grandes): se reutilizan los de
`comfyui_controlnet_aux` cuando está instalado. La primera vez que se usa cada
detector se descarga su modelo. `run(name, image_pil, resolution)` devuelve
PIL RGB con la convención de depth de ControlNet: blanco = cerca, negro = lejos.
"""

import os
import sys
import threading
import tempfile

import numpy as np
from PIL import Image

# Nombres estables (los mismos que muestra el selector del canvas). El orden es
# el del combo cuando el modo es "depth".
PREPROCESSORS = [
    "DepthAnythingPreprocessor",
    "DepthAnythingV2Preprocessor",
    "Zoe_DepthAnythingPreprocessor",
    "MiDaS-DepthMapPreprocessor",
]

# build: importa y construye el detector la primera vez (descarga si hace falta).
_SPECS = {
    "DepthAnythingPreprocessor": {
        "build": lambda: _build_depth_anything(),
    },
    "DepthAnythingV2Preprocessor": {
        "build": lambda: _build_depth_anything_v2(),
    },
    "Zoe_DepthAnythingPreprocessor": {
        "build": lambda: _build_zoe(),
    },
    "MiDaS-DepthMapPreprocessor": {
        "build": lambda: _build_midas(),
    },
}

_CACHE = {}
_LOCK = threading.RLock()
_AUX_READY = False


def _find_aux_src():
    """Ruta a `comfyui_controlnet_aux/src` (None si el paquete no está)."""
    here = os.path.dirname(os.path.abspath(__file__))
    custom_nodes = os.path.dirname(os.path.dirname(here))
    direct = os.path.join(custom_nodes, "comfyui_controlnet_aux", "src")
    if os.path.isdir(os.path.join(direct, "custom_controlnet_aux")):
        return direct
    try:
        for name in os.listdir(custom_nodes):
            src = os.path.join(custom_nodes, name, "src")
            if os.path.isdir(os.path.join(src, "custom_controlnet_aux")):
                return src
    except OSError:
        pass
    return None


def _prepare_aux():
    """Deja importable `custom_controlnet_aux` y configura sus rutas."""
    global _AUX_READY
    if _AUX_READY:
        return True
    src = _find_aux_src()
    if src is None:
        raise RuntimeError(
            "Los preprocesadores de profundidad necesitan la extensión "
            "comfyui_controlnet_aux instalada."
        )
    if src not in sys.path:
        sys.path.insert(0, src)
    aux_root = os.path.dirname(src)
    # custom_controlnet_aux lee estas variables al importarse; definirlas evita
    # que busque los pesos en una ruta temporal.
    os.environ.setdefault("AUX_ANNOTATOR_CKPTS_PATH", os.path.join(aux_root, "ckpts"))
    os.environ.setdefault("AUX_USE_SYMLINKS", "False")
    os.environ.setdefault("AUX_TEMP_DIR", tempfile.gettempdir())
    _AUX_READY = True
    return True


def _build_depth_anything():
    _prepare_aux()
    from custom_controlnet_aux.depth_anything import DepthAnythingDetector

    # vits: el checkpoint más chico, suficiente para un calco de referencia.
    return DepthAnythingDetector.from_pretrained("depth_anything_vits14.pth")


def _build_depth_anything_v2():
    _prepare_aux()
    from custom_controlnet_aux.depth_anything_v2 import DepthAnythingV2Detector

    return DepthAnythingV2Detector.from_pretrained(
        filename="depth_anything_v2_vits.pth")


def _build_zoe():
    _prepare_aux()
    from custom_controlnet_aux.zoe import ZoeDepthAnythingDetector

    return ZoeDepthAnythingDetector.from_pretrained()


def _build_midas():
    _prepare_aux()
    from custom_controlnet_aux.midas import MidasDetector

    return MidasDetector.from_pretrained(model_type="dpt_hybrid")


def _get_detector(name):
    spec = _SPECS.get(name)
    if spec is None:
        raise ValueError(f"preprocesador desconocido: {name}")
    with _LOCK:
        det = _CACHE.get(name)
        if det is None:
            det = spec["build"]()
            _CACHE[name] = det
        return det


def _device():
    try:
        import comfy.model_management as model_management

        return model_management.get_torch_device()
    except Exception:
        import torch

        return torch.device("cpu")


def _free_device():
    try:
        import comfy.model_management as model_management

        model_management.soft_empty_cache()
    except Exception:
        pass


def _sync_pipe_device(det, device):
    """Los detectores con `pipeline` mueven el modelo pero no su `device`.

    Sin esto el pipeline seguiría preparando las entradas en CPU y el modelo
    en GPU fallaría por dispositivos distintos.
    """
    pipe = getattr(det, "pipe", None)
    if pipe is None:
        return
    try:
        import torch

        pipe.device = device if isinstance(device, torch.device) else torch.device(device)
    except Exception:
        pass


def run(name, image_pil, resolution=512):
    """Mapa de profundidad (PIL RGB, blanco = cerca) del detector elegido."""
    if name not in _SPECS:
        raise ValueError(f"preprocesador desconocido: {name}")

    # Un detector por vez: comparten GPU y el canvas puede pedir dos a la vez.
    with _LOCK:
        det = _get_detector(name)
        device = _device()
        moved = False
        try:
            if device.type != "cpu":
                det.to(device)
                _sync_pipe_device(det, device)
                moved = True
            out = det(
                np.array(image_pil.convert("RGB")),
                detect_resolution=int(resolution or 512),
                output_type="np",
            )
        finally:
            if moved:
                # El canvas y el modelo de Anima comparten la GPU: al terminar
                # se devuelve el detector a CPU para no dejar VRAM ocupada.
                try:
                    det.to("cpu")
                    _sync_pipe_device(det, "cpu")
                except Exception:
                    pass
                _free_device()

    x = np.asarray(out)
    if x.ndim == 2:
        x = np.stack([x, x, x], axis=2)
    x = x[:, :, :3].astype(np.uint8)
    return Image.fromarray(np.ascontiguousarray(x), "RGB")
