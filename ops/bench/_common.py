"""Shared helpers for the scale benchmarks: shared run lock, CPU gate, BelowNormal priority, process memory, synthetic data.

Everything here is synthetic and seeded. No model is called (SEWA_LLM_MODE=replay is set by the API bench).
Windows only (ctypes kernel32/psapi), because the benchmarked laptop is Windows.
"""
from __future__ import annotations

import contextlib
import ctypes
import os
import random
import statistics
import subprocess
import sys
import time
from ctypes import wintypes
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "backend"))
LOCK_DIR = Path(r"C:\Users\shubh\Projects\_sewa_e2e.lock")   # shared with the other sessions that run e2e / load work
CPU_LIMIT = 55                                               # do not start a run at or above this total CPU %
BELOW_NORMAL = 0x4000


def below_normal(pid: int | None = None) -> None:
    k = ctypes.windll.kernel32
    h = k.OpenProcess(0x0200 | 0x1000, False, pid) if pid else k.GetCurrentProcess()   # SET_INFORMATION | QUERY_LIMITED
    k.SetPriorityClass(h, BELOW_NORMAL)


def cpu_percent() -> float:
    out = subprocess.run(["powershell", "-NoProfile", "-Command",
                          "(Get-CimInstance Win32_Processor | Measure-Object LoadPercentage -Average).Average"],
                         capture_output=True, text=True).stdout.strip()
    return float(out or 0)


def wait_for_cpu(limit: int = CPU_LIMIT, max_wait_s: int = 1800) -> float:
    t0 = time.time()
    while True:
        c = cpu_percent()
        if c < limit:
            return c
        if time.time() - t0 > max_wait_s:
            raise SystemExit(f"CPU stayed >= {limit}% for {max_wait_s}s; not starting")
        print(f"  CPU {c:.0f}% >= {limit}%, waiting 20 s ...", flush=True)
        time.sleep(20)


@contextlib.contextmanager
def run_lock(max_wait_s: int = 3600):
    """mkdir-based lock shared with other sessions; always released, also after a failure."""
    t0 = time.time()
    while True:
        try:
            os.mkdir(LOCK_DIR)
            break
        except FileExistsError:
            if time.time() - t0 > max_wait_s:
                raise SystemExit("could not take the run lock")
            print("  run lock held by someone else, waiting 30 s ...", flush=True)
            time.sleep(30)
    try:
        yield
    finally:
        with contextlib.suppress(OSError):
            os.rmdir(LOCK_DIR)


class _PMC(ctypes.Structure):
    _fields_ = [("cb", wintypes.DWORD), ("PageFaultCount", wintypes.DWORD), ("PeakWorkingSetSize", ctypes.c_size_t),
                ("WorkingSetSize", ctypes.c_size_t), ("QuotaPeakPagedPoolUsage", ctypes.c_size_t),
                ("QuotaPagedPoolUsage", ctypes.c_size_t), ("QuotaPeakNonPagedPoolUsage", ctypes.c_size_t),
                ("QuotaNonPagedPoolUsage", ctypes.c_size_t), ("PagefileUsage", ctypes.c_size_t),
                ("PeakPagefileUsage", ctypes.c_size_t)]


def mem_mb(pid: int) -> tuple[float, float]:
    """(current working set, peak working set) in MB for a process id."""
    h = ctypes.windll.kernel32.OpenProcess(0x0400 | 0x0010, False, pid)   # QUERY_INFORMATION | VM_READ
    pmc = _PMC(); pmc.cb = ctypes.sizeof(_PMC)
    ctypes.windll.psapi.GetProcessMemoryInfo(h, ctypes.byref(pmc), pmc.cb)
    ctypes.windll.kernel32.CloseHandle(h)
    return pmc.WorkingSetSize / 1048576, pmc.PeakWorkingSetSize / 1048576


def med(xs): return statistics.median(xs)


def pct(xs, q):
    s = sorted(xs)
    return s[min(len(s) - 1, int(round(q * (len(s) - 1))))]
