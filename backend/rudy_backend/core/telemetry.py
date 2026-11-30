from __future__ import annotations

import subprocess
from typing import Any

import psutil


def get_system_telemetry() -> dict[str, Any]:
    """Read local RAM and NVIDIA RTX GPU VRAM metrics with zero heavy dependencies."""
    vm = psutil.virtual_memory()
    telemetry: dict[str, Any] = {
        "ram_total_mb": round(vm.total / (1024 * 1024)),
        "ram_used_mb": round(vm.used / (1024 * 1024)),
        "ram_percent": round(vm.percent, 1),
        "gpu_name": None,
        "vram_total_mb": None,
        "vram_used_mb": None,
        "vram_free_mb": None,
        "gpu_util_percent": None,
    }

    try:
        proc = subprocess.run(
            [
                "nvidia-smi",
                "--query-gpu=name,memory.total,memory.used,memory.free,utilization.gpu",
                "--format=csv,noheader,nounits",
            ],
            capture_output=True,
            text=True,
            timeout=2,
            check=False,
        )
        if proc.returncode == 0 and proc.stdout.strip():
            first_line = proc.stdout.strip().splitlines()[0]
            parts = [p.strip() for p in first_line.split(",")]
            if len(parts) >= 5:
                telemetry["gpu_name"] = parts[0]
                telemetry["vram_total_mb"] = int(float(parts[1]))
                telemetry["vram_used_mb"] = int(float(parts[2]))
                telemetry["vram_free_mb"] = int(float(parts[3]))
                telemetry["gpu_util_percent"] = int(float(parts[4]))
    except Exception:
        pass

    return telemetry
