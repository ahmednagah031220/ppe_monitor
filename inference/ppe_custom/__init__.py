"""
ppe_custom — Custom modules and parse_model patch for PPE-YOLOv11s-AFPN-CA.

Keep this package importable from the inference root (parent of ``ppe_custom/``)
on ``sys.path``. Importing :mod:`ppe_custom` monkey-patches
``ultralytics.nn.tasks.parse_model`` and ``ultralytics.utils.dist.generate_ddp_file``.
"""
import ast
import contextlib
import math as _math
import os as _os

import torch
import torch.nn as nn
import torch.nn.functional as F

import ultralytics.nn.modules as ynn
import ultralytics.nn.tasks as yolo_tasks
from ultralytics.nn.modules import (
    Bottleneck,
    BottleneckCSP,
    C1,
    C2,
    C2f,
    C3,
    C3Ghost,
    C3k2,
    C3TR,
    C3x,
    Classify,
    Concat,
    ConvTranspose,
    Detect,
    DWConv,
    Focus,
    GhostBottleneck,
    GhostConv,
    OBB,
    Pose,
    RepC3,
    Segment,
    SPP,
    SPPF,
)
from ultralytics.nn.modules.conv import Conv
from ultralytics.utils import LOGGER
from ultralytics.utils.ops import make_divisible

try:
    from ultralytics.nn.modules import C2fCIB
except Exception:
    C2fCIB = None
try:
    from ultralytics.nn.modules import C2fPSA
except Exception:
    C2fPSA = None
try:
    from ultralytics.nn.modules import C2PSA
except Exception:
    C2PSA = None
try:
    from ultralytics.nn.modules import PSA
except Exception:
    PSA = None
try:
    from ultralytics.nn.modules import RepNCSPELAN4
except Exception:
    RepNCSPELAN4 = None
try:
    from ultralytics.nn.modules import SCDown
except Exception:
    SCDown = None


# ===========================================================================
# Coordinate Attention (Hou et al., CVPR 2021)
# ===========================================================================
class _hsigmoid(nn.Module):
    def forward(self, x):
        return F.relu6(x + 3.0, inplace=True) / 6.0


class _hswish(nn.Module):
    def forward(self, x):
        return x * (F.relu6(x + 3.0, inplace=True) / 6.0)


class CoordAtt(nn.Module):
    """Coordinate Attention. Input/Output: (B, C, H, W)."""

    def __init__(self, c1, c2=None, reduction=32):
        super().__init__()
        c2 = c2 or c1
        assert c1 == c2, "CoordAtt expects same in/out channels"
        mip = max(8, c1 // reduction)
        self.pool_h = nn.AdaptiveAvgPool2d((None, 1))
        self.pool_w = nn.AdaptiveAvgPool2d((1, None))
        self.conv1 = nn.Conv2d(c1, mip, 1, bias=False)
        self.bn1 = nn.BatchNorm2d(mip)
        self.act = _hswish()
        self.conv_h = nn.Conv2d(mip, c1, 1, bias=False)
        self.conv_w = nn.Conv2d(mip, c1, 1, bias=False)
        self.sigm = _hsigmoid()

    def forward(self, x):
        n, c, h, w = x.size()
        x_h = self.pool_h(x)
        x_w = self.pool_w(x).permute(0, 1, 3, 2)
        y = torch.cat([x_h, x_w], dim=2)
        y = self.act(self.bn1(self.conv1(y)))
        x_h, x_w = torch.split(y, [h, w], dim=2)
        x_w = x_w.permute(0, 1, 3, 2)
        a_h = self.sigm(self.conv_h(x_h))
        a_w = self.sigm(self.conv_w(x_w))
        return x * a_h * a_w


# ===========================================================================
# Efficient Channel Attention (Wang et al., CVPR 2020)
# ===========================================================================
class ECABlock(nn.Module):
    """Efficient Channel Attention. Input/Output: (B, C, H, W)."""

    def __init__(self, c1, c2=None, gamma=2, b=1, k_size=None):
        super().__init__()
        c2 = c2 or c1
        assert c1 == c2, "ECABlock expects same in/out channels"
        if k_size is None:
            t = int(abs(_math.log2(c1) / gamma + b / gamma))
            k_size = t if t % 2 else t + 1
            k_size = max(k_size, 3)
        self.avg_pool = nn.AdaptiveAvgPool2d(1)
        self.conv = nn.Conv1d(1, 1, kernel_size=k_size, padding=k_size // 2, bias=False)
        self.sigmoid = nn.Sigmoid()

    def forward(self, x):
        y = self.avg_pool(x)
        y = y.squeeze(-1).transpose(-1, -2)
        y = self.conv(y)
        y = y.transpose(-1, -2).unsqueeze(-1)
        y = self.sigmoid(y)
        return x * y.expand_as(x)


# ===========================================================================
# AFPN helpers
# ===========================================================================
class UpsampleConv(nn.Module):
    """1x1 channel re-mapping conv + bilinear upsample by `scale_factor`."""

    def __init__(self, c1, c2, scale_factor=2):
        super().__init__()
        self.conv = Conv(c1, c2, 1, 1)
        self.scale = scale_factor

    def forward(self, x):
        return F.interpolate(
            self.conv(x), scale_factor=self.scale, mode="bilinear", align_corners=False
        )


class DownsampleConv(nn.Module):
    """Strided 3x3 conv(s) producing `scale_factor` x downsampling (2 or 4)."""

    def __init__(self, c1, c2, scale_factor=2):
        super().__init__()
        if scale_factor == 2:
            self.down = Conv(c1, c2, 3, 2)
        elif scale_factor == 4:
            self.down = nn.Sequential(Conv(c1, c2, 3, 2), Conv(c2, c2, 3, 2))
        else:
            raise ValueError("Unsupported scale_factor=" + str(scale_factor))

    def forward(self, x):
        return self.down(x)


class ASFF2(nn.Module):
    """ASFF fusing 2 maps of identical shape."""

    def __init__(self, c1, c2=None):
        super().__init__()
        c2 = c2 or c1
        compress_c = 8
        self.weight_0 = Conv(c1, compress_c, 1, 1)
        self.weight_1 = Conv(c1, compress_c, 1, 1)
        self.weight_levels = nn.Conv2d(compress_c * 2, 2, 1)
        self.conv = Conv(c1, c2, 3, 1)

    def forward(self, x):
        f0, f1 = x[0], x[1]
        w = torch.cat([self.weight_0(f0), self.weight_1(f1)], dim=1)
        w = F.softmax(self.weight_levels(w), dim=1)
        return self.conv(f0 * w[:, 0:1] + f1 * w[:, 1:2])


class ASFF3(nn.Module):
    """ASFF fusing 3 maps of identical shape."""

    def __init__(self, c1, c2=None):
        super().__init__()
        c2 = c2 or c1
        compress_c = 8
        self.weight_0 = Conv(c1, compress_c, 1, 1)
        self.weight_1 = Conv(c1, compress_c, 1, 1)
        self.weight_2 = Conv(c1, compress_c, 1, 1)
        self.weight_levels = nn.Conv2d(compress_c * 3, 3, 1)
        self.conv = Conv(c1, c2, 3, 1)

    def forward(self, x):
        f0, f1, f2 = x[0], x[1], x[2]
        w = torch.cat([self.weight_0(f0), self.weight_1(f1), self.weight_2(f2)], dim=1)
        w = F.softmax(self.weight_levels(w), dim=1)
        return self.conv(f0 * w[:, 0:1] + f1 * w[:, 1:2] + f2 * w[:, 2:3])


for _mod in (CoordAtt, ECABlock, UpsampleConv, DownsampleConv, ASFF2, ASFF3):
    setattr(yolo_tasks, _mod.__name__, _mod)
    setattr(ynn, _mod.__name__, _mod)


# ===========================================================================
# Custom parse_model — handles our modules + falls through to standard logic
# ===========================================================================
CUSTOM_SINGLE_IN = {CoordAtt, ECABlock, UpsampleConv, DownsampleConv}
CUSTOM_MULTI_IN = {ASFF2, ASFF3}

CONV_LIKE = {
    Classify,
    Conv,
    ConvTranspose,
    GhostConv,
    Bottleneck,
    GhostBottleneck,
    SPP,
    SPPF,
    DWConv,
    Focus,
    BottleneckCSP,
    C1,
    C2,
    C2f,
    C3,
    C3TR,
    C3Ghost,
    C3x,
    C3k2,
    RepC3,
}
for _opt in (C2PSA, C2fPSA, PSA, SCDown, C2fCIB, RepNCSPELAN4):
    if _opt is not None:
        CONV_LIKE.add(_opt)

REPEATABLE = {BottleneckCSP, C1, C2, C2f, C3, C3TR, C3Ghost, C3x, C3k2, RepC3}
for _opt in (C2PSA, C2fPSA, C2fCIB):
    if _opt is not None:
        REPEATABLE.add(_opt)

_ORIGINAL_PARSE_MODEL = yolo_tasks.parse_model


def parse_model_custom(d, ch, verbose=True):
    max_channels = float("inf")
    nc = d.get("nc")
    act = d.get("activation")
    scales = d.get("scales")
    depth, width = d.get("depth_multiple", 1.0), d.get("width_multiple", 1.0)
    if scales:
        scale = d.get("scale") or tuple(scales.keys())[0]
        depth, width, max_channels = scales[scale]
    if act:
        Conv.default_act = eval(act)

    if verbose:
        LOGGER.info(
            "\n"
            + "%3s%20s%3s%10s  %-45s%-30s"
            % ("", "from", "n", "params", "module", "arguments")
        )

    ch = [ch]
    layers, save = [], []

    name_to_cls = {
        "Conv": Conv,
        "ConvTranspose": ConvTranspose,
        "GhostConv": GhostConv,
        "Bottleneck": Bottleneck,
        "GhostBottleneck": GhostBottleneck,
        "SPP": SPP,
        "SPPF": SPPF,
        "DWConv": DWConv,
        "Focus": Focus,
        "BottleneckCSP": BottleneckCSP,
        "C1": C1,
        "C2": C2,
        "C2f": C2f,
        "C3": C3,
        "C3TR": C3TR,
        "C3Ghost": C3Ghost,
        "C3x": C3x,
        "C3k2": C3k2,
        "RepC3": RepC3,
        "Concat": Concat,
        "Detect": Detect,
        "Segment": Segment,
        "Pose": Pose,
        "OBB": OBB,
        "Classify": Classify,
        "CoordAtt": CoordAtt,
        "ECABlock": ECABlock,
        "UpsampleConv": UpsampleConv,
        "DownsampleConv": DownsampleConv,
        "ASFF2": ASFF2,
        "ASFF3": ASFF3,
    }
    for _name, _cls in (
        ("C2PSA", C2PSA),
        ("C2fPSA", C2fPSA),
        ("PSA", PSA),
        ("SCDown", SCDown),
        ("C2fCIB", C2fCIB),
        ("RepNCSPELAN4", RepNCSPELAN4),
    ):
        if _cls is not None:
            name_to_cls[_name] = _cls

    for i, (f, n, m_ref, args) in enumerate(d["backbone"] + d["head"]):
        if isinstance(m_ref, str):
            if m_ref.startswith("nn."):
                m = getattr(nn, m_ref[3:])
            else:
                m = name_to_cls.get(m_ref)
                if m is None:
                    m = _ORIGINAL_PARSE_MODEL.__globals__.get(m_ref)
                if m is None:
                    raise KeyError("Unknown module in YAML: " + str(m_ref))
        else:
            m = m_ref

        args = list(args)
        _scope = {"nc": nc, "depth": depth, "width": width, "max_channels": max_channels}
        for j, a in enumerate(args):
            if isinstance(a, str):
                if a in _scope:
                    args[j] = _scope[a]
                else:
                    with contextlib.suppress(ValueError, SyntaxError):
                        args[j] = ast.literal_eval(a)

        n_orig = n
        n = max(round(n * depth), 1) if n > 1 else n

        if m in CONV_LIKE:
            c1, c2 = ch[f], args[0]
            if c2 != nc:
                c2 = make_divisible(min(c2, max_channels) * width, 8)
            args = [c1, c2, *args[1:]]
            if m in REPEATABLE:
                args.insert(2, n)
                n = 1

        elif m in CUSTOM_SINGLE_IN:
            c1 = ch[f]
            if m in (CoordAtt, ECABlock):
                c2 = c1
                args = [c1]
            else:
                c2 = args[0]
                if c2 != nc:
                    c2 = make_divisible(min(c2, max_channels) * width, 8)
                args = [c1, c2, *args[1:]]

        elif m in CUSTOM_MULTI_IN:
            assert isinstance(f, list), "ASFF expects list `f`"
            c1 = ch[f[-1]]
            c2 = args[0]
            if c2 != nc:
                c2 = make_divisible(min(c2, max_channels) * width, 8)
            args = [c1, c2]

        elif m is nn.Upsample:
            c2 = ch[f]

        elif m is nn.BatchNorm2d:
            c2 = ch[f]
            args = [ch[f]]

        elif m is Concat:
            c2 = sum(ch[x] for x in f)

        elif m in {Detect, Segment, Pose, OBB}:
            args.append([ch[x] for x in f])

        else:
            c2 = ch[f] if isinstance(f, int) else ch[f[-1]]

        m_ = nn.Sequential(*(m(*args) for _ in range(n))) if n > 1 else m(*args)
        t = str(m)[8:-2].replace("__main__.", "")
        m_.np = sum(x.numel() for x in m_.parameters())
        m_.i, m_.f, m_.type = i, f, t
        if verbose:
            LOGGER.info(
                "%3d%20s%3d%10.0f  %-45s%-30s" % (i, str(f), n_orig, m_.np, t, str(args))
            )
        save.extend(x % i for x in ([f] if isinstance(f, int) else f) if x != -1)
        layers.append(m_)
        if i == 0:
            ch = []
        ch.append(c2)

    return nn.Sequential(*layers), sorted(save)


yolo_tasks.parse_model = parse_model_custom


def _install_ddp_patch() -> None:
    try:
        import ultralytics.utils.dist as udist
    except Exception:
        return
    if getattr(udist, "_ppe_patched", False):
        return
    _orig = udist.generate_ddp_file
    _inference_root = _os.path.dirname(_os.path.dirname(_os.path.abspath(__file__)))

    def _patched(trainer):
        path = _orig(trainer)
        try:
            with open(path, "r") as fh:
                content = fh.read()
            inject_lines = [
                "import sys\n",
                "sys.path.insert(0, " + repr(_inference_root) + ")\n",
                "import ppe_custom  # registers custom modules + parse_model patch\n",
            ]
            inject = "".join(inject_lines)
            lines = content.splitlines(keepends=True)
            inserted = False
            for k, ln in enumerate(lines):
                if ln.lstrip().startswith("if __name__"):
                    lines.insert(k, inject)
                    inserted = True
                    break
            if not inserted:
                lines.append("\n" + inject)
            with open(path, "w") as fh:
                fh.write("".join(lines))
        except Exception as e:
            print("[ppe_custom] WARN: failed to patch DDP file " + str(path) + ": " + str(e))
        return path

    udist.generate_ddp_file = _patched
    udist._ppe_patched = True


_install_ddp_patch()
