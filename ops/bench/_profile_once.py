"""One cProfile of solver.build_roster at pool=5000, 5 slots (where wall 5.9 s vs CP-SAT 0.3 s), to name the non-CP-SAT cost."""
import cProfile, pstats
import _common as C
from bench_solver import make_drive, pool
from app.schemas import RosterOptions
from app.solver import api as solver
C.below_normal()
with C.run_lock():
    C.wait_for_cpu()
    v = pool(5000, 7, False); t = make_drive(101, 5)
    pr = cProfile.Profile(); pr.enable(); solver.build_roster(t, v, RosterOptions()); pr.disable()
    pstats.Stats(pr).sort_stats("cumulative").print_stats(14)
