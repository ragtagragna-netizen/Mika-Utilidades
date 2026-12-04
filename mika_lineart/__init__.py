import warnings

# Los detectores vendorizados emiten FutureWarnings en el import (torch.jit, skimage):
# no aportan nada y ensucian la salida de los tests.
with warnings.catch_warnings():
    warnings.simplefilter("ignore", FutureWarning)
    from .registry import PREPROCESSORS, run
    from .depth import PREPROCESSORS as DEPTH_PREPROCESSORS, run as run_depth

__all__ = ["PREPROCESSORS", "DEPTH_PREPROCESSORS", "run", "run_depth"]
