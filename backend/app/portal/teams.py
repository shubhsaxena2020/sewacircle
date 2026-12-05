"""Team-up: balanced teams from the youth who applied or opted in to a community project.

What it balances (hard constraints plus a staged objective in ONE OR-Tools CP-SAT model, the same approach as solver/cp_sat.py:
single worker, fixed seed, so the same pool and seed always give the same teams):

* Size (hard): every team has floor(n/K) or ceil(n/K) members, K = round(n / target size).
* Skills, LEXICOGRAPHIC (see _build_and_solve): first the number of fully-covered teams (every required skill present), then
  covered (team, skill) pairs, then the balance terms below. A smaller bonus (DIVERSE) rewards distinct skills per team so no team
  is five copies of the same person.
* Experience (hard when possible): a youth with at least EXPERIENCED_HOURS verified hours is "experienced", otherwise a
  "first-timer". When there are at least K experienced youth every team gets one; otherwise each team that can gets one
  (soft). Experienced members are also spread evenly (penalty on the max-min spread).
* District, by an explicit rule from the opportunity's mode: onsite = co-locate (fewer distinct districts per team),
  remote = mix (more distinct districts per team), hybrid = ignored.

Fixed rules, not weighed: a youth under 18 is only teamed with guardian consent on file, and never on a hazardous
opportunity; postings on hold (scam shield or a drive report) never get teams; only the organiser demo role may form,
lock, swap or confirm (capabilities.form_teams). Locks pin a person to a team; the solver re-solves around them.

Explanations are templated from the structured reasons (code + params), in English and Hindi, so they cannot disagree
with the data. No LLM is involved anywhere. Everything is in memory, synthetic and cleared by the demo reset. The youth
view shows teammates' pseudonym label, skills and experience band only (no contact data exists in a profile).
"""
from __future__ import annotations

import math
import threading
import time
from dataclasses import dataclass, field
from typing import Any, Optional

from ortools.sat.python import cp_model

from ..i18n import skill_label
from .skilllex import canon

#: Opportunity types that run as a group project: community drives, workshops (group exercise), civic fellowships.
TEAM_TYPES: tuple[str, ...] = ("volunteer_drive", "workshop", "fellowship")
#: Verified hours at which a youth counts as experienced (the same 8 hours the portal uses for its first unlock).
EXPERIENCED_HOURS = 8.0
TARGET_SIZE_DEFAULT, TARGET_SIZE_MIN, TARGET_SIZE_MAX = 4, 3, 6
#: mode -> district rule. onsite: co-locate; remote: mix; hybrid: ignore.
DISTRICT_RULE: dict[str, str] = {"onsite": "colocate", "remote": "mix", "hybrid": "ignore"}
#: Weights of the balance terms (stage 3) and of greedy's one-pass score. "cover" is only used by greedy_assign: in the solver, coverage
#: is the lexicographic first priority (fully-covered teams, then pairs weighted above all balance terms), not a plain weight.
WEIGHTS = {"cover": 100, "diverse": 8, "district": 12, "exp_spread": 25, "has_exp_soft": 150, "keep": 3}

RULE_TEXT = {
    "colocate": {"en": "In-person work: teammates from the same district are preferred.",
                 "hi": "आमने-सामने का काम: एक ही ज़िले के साथी प्राथमिकता से एक टीम में रखे जाते हैं।"},
    "mix": {"en": "Remote work: teammates from different districts are preferred, so teams are mixed.",
            "hi": "ऑनलाइन काम: अलग-अलग ज़िलों के साथी प्राथमिकता से एक टीम में रखे जाते हैं, यानी टीमें मिली-जुली होती हैं।"},
    "ignore": {"en": "Hybrid work: district is not used to form teams.",
               "hi": "हाइब्रिड काम: टीम बनाने में ज़िले का उपयोग नहीं होता।"},
}


@dataclass
class Member:
    app_id: str
    youth_id: str                 # internal only; never sent to the organiser
    label: str
    age: int
    district: str
    skills: frozenset[str]        # canonical skill terms
    hours: float
    minor: bool = False
    consent: Optional[bool] = None

    @property
    def experienced(self) -> bool:
        return self.hours >= EXPERIENCED_HOURS


@dataclass
class Solution:
    teams: list[list[Member]]
    status: str
    solve_ms: float
    notes: list[str] = field(default_factory=list)


def team_count(n: int, target: int) -> int:
    return max(1, int(n / target + 0.5)) if n else 0


def _solver(seed: int, limit: float) -> cp_model.CpSolver:
    s = cp_model.CpSolver()
    s.parameters.num_search_workers = 1          # deterministic, like solver/cp_sat.py
    s.parameters.random_seed = seed
    s.parameters.keep_all_feasible_solutions_in_presolve = True   # so the warm-start hint survives presolve
    s.parameters.max_time_in_seconds = max(0.02, limit)
    return s


#: Default solve budget: 2 s for pools of 24 or more (the CP-SAT search is time-limited there), 1 s for smaller pools, which
#: normally prove optimality in a fraction of that. The budget is shared by the two lexicographic stages (see _build_and_solve).
def default_time_limit(n: int) -> float:
    return 2.0 if n >= 24 else 1.0


def primary_metric(teams: list[list[Member]], targets: list[str]) -> tuple[int, int]:
    """The solver's primary objective as a tuple compared lexicographically: (fully-covered teams, covered (team, skill) pairs).
    A team is fully covered when every required skill is held by at least one member."""
    full = pairs = 0
    for tm in teams:
        have = set().union(*(m.skills for m in tm)) if tm else set()
        c = sum(1 for s in targets if s in have)
        pairs += c
        full += int(c == len(targets))
    return full, pairs


def solve(members: list[Member], targets: list[str], rule: str, target_size: int = TARGET_SIZE_DEFAULT,
          locks: Optional[dict[str, int]] = None, seed: int = 7, time_limit: Optional[float] = None,
          prev: Optional[dict[str, int]] = None) -> Solution:
    """Form teams. ``locks`` maps app_id -> 0-based team index. Raises ValueError when locks cannot be honoured.
    ``prev`` (app_id -> team index of the draft being edited) adds a small bonus for keeping people where they were, so a
    swap or lock changes few teams and the team numbers stay put.

    Greedy guard: on a fresh solve (no locks, no previous draft) the result is compared with the greedy assignment on the primary
    metric (fully-covered teams, then covered pairs). If the solver result is lexicographically worse, greedy is returned and the
    notes say so, so the answer is never worse than greedy on that metric by construction (not just in practice)."""
    locks = locks or {}
    ms = sorted(members, key=lambda m: m.app_id)
    n = len(ms)
    if n == 0:
        return Solution([], "EMPTY", 0.0)
    if time_limit is None:
        time_limit = default_time_limit(n)
    K = team_count(n, target_size)
    lo, hi = n // K, math.ceil(n / K)
    for a, t in locks.items():
        if not 0 <= t < K:
            raise ValueError(f"team {t + 1} does not exist: there are {K} teams")
    if any(a not in {m.app_id for m in ms} for a in locks):
        raise ValueError("a locked member is not in the pool")
    for t in range(K):
        if sum(1 for v in locks.values() if v == t) > hi:
            raise ValueError(f"too many members locked to team {t + 1} (a team holds at most {hi})")
    t0 = time.perf_counter()
    exp_total = sum(1 for m in ms if m.experienced)
    for hard_exp in ((True, False) if exp_total >= K else (False,)):
        sol = _build_and_solve(ms, K, lo, hi, targets, rule, locks, seed, time_limit, hard_exp, prev or {})
        if sol is not None:
            if exp_total >= K and not hard_exp:
                sol.notes.append("An experienced member in every team was not possible with these locks, so it was relaxed.")
            if not locks and not prev:                       # greedy ignores locks and a previous draft, so it is only comparable here
                g = greedy_assign(ms, targets, rule, K)
                if primary_metric(g, targets) > primary_metric(sol.teams, targets):
                    gt = [sorted(tm, key=lambda q: (-q.hours, q.app_id)) for tm in g]
                    gt.sort(key=lambda tm: tm[0].app_id)
                    sol = Solution(gt, "FEASIBLE", 0.0, [*sol.notes, "greedy kept: solver did not improve on it"])
            sol.solve_ms = round((time.perf_counter() - t0) * 1000, 1)
            return sol
    raise ValueError("these locks cannot be combined with equal-sized teams; unlock someone and try again")


def _build_and_solve(ms: list[Member], K: int, lo: int, hi: int, targets: list[str], rule: str, locks: dict[str, int],
                     seed: int, limit: float, hard_exp: bool, prev: dict[str, int]) -> Optional[Solution]:
    """Lexicographic objective (fully-covered teams, then covered pairs, then balance), solved as TWO STAGES on one model:

    1. maximise the number of FULLY-covered teams (every required skill present), F*; then fix ``fully-covered >= F*``;
    2. maximise ``W * covered_pairs + balance`` where W exceeds the whole range of the balance terms (variety, experienced spread,
       district rule, stay-put bonus; W = sum of their individual ranges + 1). One extra covered pair is therefore worth more than any
       possible balance gain, so stage 2 is provably lexicographic on (pairs, balance) with no further constraint needed.

    Why a stage break between fully-covered teams and pairs, and not one big weight for that too: the fully-covered weight would
    have to exceed W * max_pairs (millions on a 96-person pool), which makes the LP relaxation numerically poor and slows the search.
    Fixing stage 1's achieved value as a constraint is exact whatever its status: even when it stops on the time limit (FEASIBLE) the
    constraint uses the value actually reached, so the priority order can never be violated. A weighted sum is kept for stage 2 (rather
    than a third stage) so that the greedy assignment, when it is feasible for stage 2, is a complete hint for the SAME objective the
    search optimises: stage 2 then starts from at least greedy's pairs and balance, not from an arbitrary stage-1 solution.
    The time budget is shared: a third for stage 1, everything left for stage 2 (a stage that proves optimality early hands its
    unused time on)."""
    n = len(ms)
    m = cp_model.CpModel()
    x = [[m.NewBoolVar(f"x{i}_{t}") for t in range(K)] for i in range(n)]
    for i in range(n):
        m.Add(sum(x[i]) == 1)
    for t in range(K):
        m.Add(sum(x[i][t] for i in range(n)) >= lo)
        m.Add(sum(x[i][t] for i in range(n)) <= hi)
    for i, mem in enumerate(ms):
        if mem.app_id in locks:
            m.Add(x[i][locks[mem.app_id]] == 1)
    low: list[Any] = []                                      # balance terms (stage 2, below the covered pairs)
    low_range = 0                                            # sum of the terms' individual ranges: bounds max(low) - min(low)
    pair_terms: list[Any] = []                               # covered (team, required skill) pairs (stage 2)
    full_terms: list[Any] = []                               # fully-covered teams (stage 1)
    aux: list[tuple[Any, Any]] = []      # (auxiliary variable, value from a team -> member-index-set list), for the warm start

    def holders(skill: str) -> list[int]:
        return [i for i, mem in enumerate(ms) if skill in mem.skills]

    ys: list[list[Any]] = [[] for _ in range(K)]
    for s in targets:                                        # skill coverage per team
        hs = holders(s)
        for t in range(K):
            y = m.NewBoolVar(f"cov_{s}_{t}")
            m.Add(y <= sum(x[i][t] for i in hs))
            aux.append((y, lambda T, hs=hs, t=t: int(any(i in T[t] for i in hs))))
            pair_terms.append(y)
            ys[t].append(y)
    if targets:
        for t in range(K):
            f = m.NewBoolVar(f"full_{t}")
            for y in ys[t]:
                m.Add(f <= y)
            aux.append((f, lambda T, t=t: int(all(any(i in T[t] for i in holders(s)) for s in targets))))
            full_terms.append(f)
    universe = sorted({s for mem in ms for s in mem.skills} - set(targets))[:24]
    for s in [*targets, *universe]:                          # distinct skills per team (bonus)
        hs = holders(s)
        for t in range(K):
            d = m.NewBoolVar(f"div_{s}_{t}")
            m.Add(d <= sum(x[i][t] for i in hs))
            aux.append((d, lambda T, hs=hs, t=t: int(any(i in T[t] for i in hs))))
            low.append(WEIGHTS["diverse"] * d)
            low_range += WEIGHTS["diverse"]
    exp = [i for i, mem in enumerate(ms) if mem.experienced]
    ecount = [sum(x[i][t] for i in exp) for t in range(K)]
    if exp:
        for t in range(K):
            if hard_exp:
                m.Add(ecount[t] >= 1)
            else:
                h = m.NewBoolVar(f"hasexp_{t}")
                m.Add(h <= ecount[t])
                aux.append((h, lambda T, t=t: int(any(i in T[t] for i in exp))))
                low.append(WEIGHTS["has_exp_soft"] * h)
                low_range += WEIGHTS["has_exp_soft"]
        emax, emin = m.NewIntVar(0, len(exp), "emax"), m.NewIntVar(0, len(exp), "emin")
        for t in range(K):
            m.Add(emax >= ecount[t])
            m.Add(emin <= ecount[t])
        aux.append((emax, lambda T: max(sum(1 for i in T[t] if i in exp) for t in range(K))))
        aux.append((emin, lambda T: min(sum(1 for i in T[t] if i in exp) for t in range(K))))
        low.append(-WEIGHTS["exp_spread"] * (emax - emin))
        low_range += WEIGHTS["exp_spread"] * len(exp)
    if rule != "ignore":
        for dist in sorted({mem.district for mem in ms}):
            idx = [i for i, mem in enumerate(ms) if mem.district == dist]
            for t in range(K):
                u = m.NewBoolVar(f"dist_{dist}_{t}")
                aux.append((u, lambda T, idx=idx, t=t: int(any(i in T[t] for i in idx))))
                if rule == "colocate":                       # u is forced up when anyone from the district is in the team
                    for i in idx:
                        m.Add(u >= x[i][t])
                    low.append(-WEIGHTS["district"] * u)
                    low_range += WEIGHTS["district"]
                else:                                        # mix: u may only be 1 when someone from the district is in the team
                    m.Add(u <= sum(x[i][t] for i in idx))
                    low.append(WEIGHTS["district"] * u)
                    low_range += WEIGHTS["district"]
    for i, mem in enumerate(ms):
        if prev.get(mem.app_id, K) < K:
            low.append(WEIGHTS["keep"] * x[i][prev[mem.app_id]])
            low_range += WEIGHTS["keep"]

    def as_teams(assign: dict[str, int]) -> list[list[Member]]:
        out: list[list[Member]] = [[] for _ in range(K)]
        for mem in ms:
            out[assign[mem.app_id]].append(mem)
        return out

    def as_teams_sorted(assign: dict[str, int]) -> list[list[Member]]:
        out = [sorted(tm, key=lambda q: (-q.hours, q.app_id)) for tm in as_teams(assign)]
        if not locks and not prev:
            out.sort(key=lambda tm: tm[0].app_id)            # first solve: number teams by their first applicant
        return out

    def hint(assign: dict[str, int]) -> None:
        in_team = [{i for i, mem in enumerate(ms) if assign.get(mem.app_id) == t} for t in range(K)]
        m.clear_hints()
        for i in range(n):
            for t in range(K):
                m.AddHint(x[i][t], 1 if i in in_team[t] else 0)
        for var, value in aux:
            m.AddHint(var, value(in_team))

    # Warm start (AddHint): the previous draft when editing, else the greedy assignment. Stage 2 re-hints with the best known
    # assignment that satisfies the constraint added after stage 1, so the search starts from at least that quality.
    greedy = {mem.app_id: t for t, tm in enumerate(greedy_assign(ms, targets, rule, K)) for mem in tm}
    best: dict[str, int] = prev if prev else greedy
    solver = _solver(seed, limit)
    t_start = time.perf_counter()
    pair_w = low_range + 1                                   # provably dominates every possible balance gain (see docstring)
    stages = [(full_terms, 1 / 3), ([pair_w * y for y in pair_terms] + low, 1.0)] if targets else [(low, 1.0)]
    assign: Optional[dict[str, int]] = None
    all_optimal = True
    for si, (terms, share) in enumerate(stages):
        remaining = max(0.02, limit - (time.perf_counter() - t_start))
        solver.parameters.max_time_in_seconds = max(0.02, remaining * share)
        hint(best)
        m.Maximize(sum(terms))
        st = solver.Solve(m)
        if st not in (cp_model.OPTIMAL, cp_model.FEASIBLE):
            if assign is None:
                if st == cp_model.UNKNOWN and not locks and not prev:
                    # the time limit ran out before ANY solution (presolve alone can exceed a tiny limit): greedy is a valid assignment
                    return Solution(as_teams_sorted(greedy), "FEASIBLE", 0.0, ["greedy kept: solver found no solution within the time limit"])
                return None                                  # infeasible (e.g. the locks conflict with the hard experience rule)
            all_optimal = False
            break                                            # a later stage found nothing in its slice: keep the previous stage's result
        all_optimal = all_optimal and st == cp_model.OPTIMAL
        assign = {mem.app_id: next(t for t in range(K) if solver.Value(x[i][t])) for i, mem in enumerate(ms)}
        if si < len(stages) - 1:                             # lock in stage 1's achieved value before stage 2
            f_star = int(round(solver.ObjectiveValue()))
            m.Add(sum(terms) >= f_star)
            # stage 2 hints the greedy assignment whenever it is feasible there (fully-covered teams >= F*), else stage 1's result
            best = greedy if (not locks and not prev and primary_metric(as_teams(greedy), targets)[0] >= f_star) else assign
    return Solution(as_teams_sorted(assign), "OPTIMAL" if all_optimal else "FEASIBLE", 0.0)


def greedy_assign(ms: list[Member], targets: list[str], rule: str, k: int) -> list[list[Member]]:
    """One-pass heuristic: experienced members dealt round-robin, then each other member (fewest skills first) goes to the open
    team with the best immediate gain (new required skill 100, new skill 8, district 12 by the rule). Used as the solver's warm start
    and as the greedy baseline in eval/teams."""
    n = len(ms)
    cap = [n // k + (1 if t < n % k else 0) for t in range(k)]
    teams: list[list[Member]] = [[] for _ in range(k)]
    exp = sorted((m for m in ms if m.experienced), key=lambda m: m.app_id)
    rest = sorted((m for m in ms if not m.experienced), key=lambda m: (len(m.skills), m.app_id))
    for j, mem in enumerate(exp):
        teams[j % k].append(mem)
    for mem in rest:
        best, best_score = -1, -1
        for t in range(k):
            if len(teams[t]) >= cap[t]:
                continue
            have = set().union(*(o.skills for o in teams[t])) if teams[t] else set()
            score = WEIGHTS["cover"] * len((mem.skills & set(targets)) - have) + WEIGHTS["diverse"] * len(mem.skills - have)
            same = any(o.district == mem.district for o in teams[t])
            if rule == "colocate" and same:
                score += WEIGHTS["district"]
            elif rule == "mix" and not same:
                score += WEIGHTS["district"]
            if score > best_score:
                best, best_score = t, score
        teams[best].append(mem)
    return teams


# ---------------------------------------------------------------- measurement (same function for solver and baselines)

def team_stats(teams: list[list[Member]], targets: list[str]) -> dict[str, Any]:
    """Balance metrics of any assignment. Used for the API, the tests and the baseline comparison."""
    sizes = [len(t) for t in teams]
    mean = sum(sizes) / len(sizes) if sizes else 0.0
    cov = []
    for t in teams:
        have = set().union(*(m.skills for m in t)) if t else set()
        cov.append(sum(1 for s in targets if s in have) / len(targets) if targets else 1.0)
    return {
        "team_count": len(teams),
        "size_min": min(sizes, default=0), "size_max": max(sizes, default=0),
        "size_variance": round(sum((s - mean) ** 2 for s in sizes) / len(sizes), 3) if sizes else 0.0,
        "coverage_avg": round(sum(cov) / len(cov), 3) if cov else 0.0,
        "teams_full_coverage": sum(1 for c in cov if c >= 1.0),
        "teams_without_experienced": sum(1 for t in teams if not any(m.experienced for m in t)),
        "districts_per_team_avg": round(sum(len({m.district for m in t}) for t in teams) / len(teams), 3) if teams else 0.0,
        "teams_single_district": sum(1 for t in teams if len({m.district for m in t}) == 1),
        "distinct_skills_avg": round(sum(len(set().union(*(m.skills for m in t))) for t in teams) / len(teams), 3) if teams else 0.0,
    }


# ---------------------------------------------------------------- explanations (templated from structured reasons)

def _sk(skill: str, lang: str) -> str:
    return skill_label(skill, lang).lower() if lang == "en" else skill_label(skill, lang)


def _list(items: list[str], lang: str) -> str:
    items = [i for i in items if i]
    if len(items) <= 1:
        return "".join(items)
    return ", ".join(items[:-1]) + (" और " if lang == "hi" else " and ") + items[-1]


def reasons_for(mem: Member, team: list[Member], targets: list[str], rule: str) -> list[dict[str, Any]]:
    """Structured reasons for one member: skills, experience pairing, district, minor consent."""
    out: list[dict[str, Any]] = []
    mine = sorted(s for s in targets if s in mem.skills)
    others = set().union(*(o.skills for o in team if o is not mem)) if len(team) > 1 else set()
    unique = [s for s in mine if s not in others]
    if mine:
        out.append({"code": "covers", "params": {"skills": mine, "only_here": unique}})
    elif mem.skills:
        extra = sorted(s for s in mem.skills if s not in others) or sorted(mem.skills)
        out.append({"code": "adds", "params": {"skills": extra[:2]}})
    else:
        out.append({"code": "no_skills", "params": {}})
    mentors = sorted((o for o in team if o is not mem and o.experienced), key=lambda o: (-o.hours, o.app_id))
    if mem.experienced:
        fts = sum(1 for o in team if o is not mem and not o.experienced)
        out.append({"code": "experienced", "params": {"hours": mem.hours, "first_timers": fts}})
    elif mentors:
        out.append({"code": "first_timer_paired", "params": {"hours": mem.hours, "mentor": mentors[0].label, "mentor_hours": mentors[0].hours}})
    else:
        out.append({"code": "first_timer_alone", "params": {"hours": mem.hours}})
    if rule != "ignore":
        same = [o for o in team if o is not mem and o.district == mem.district]
        if rule == "colocate":
            out.append({"code": "same_district" if same else "other_district",
                        "params": {"district": mem.district, "count": len(same)}})
        else:
            out.append({"code": "mixed_district", "params": {"district": mem.district,
                                                              "districts": len({o.district for o in team})}})
    if mem.minor:
        out.append({"code": "minor_consent", "params": {}})
    return out


def render_reason(r: dict[str, Any], lang: str) -> str:
    c, p = r["code"], r["params"]
    h = f"{p.get('hours', 0):g}"
    if c == "covers":
        sk = _list([_sk(s, lang) for s in p["skills"]], lang)
        solo = f" ({_list([_sk(s, lang) for s in p['only_here']], lang)} {'सिर्फ़ इन्हीं के पास' if lang == 'hi' else 'only they have'})" if p["only_here"] else ""
        return (f"{sk} में सक्षम{solo}" if lang == "hi" else f"covers {sk}{solo}")
    if c == "adds":
        sk = _list([_sk(s, lang) for s in p["skills"]], lang)
        return f"टीम में {sk} जोड़ते हैं" if lang == "hi" else f"adds {sk} to the team"
    if c == "no_skills":
        return "कोई कौशल दर्ज नहीं; टीम का आकार संतुलित करते हैं" if lang == "hi" else "no skills listed; fills a seat to keep team sizes even"
    if c == "experienced":
        return (f"अनुभवी ({h} सत्यापित घंटे); टीम में {p['first_timers']} नए सदस्य" if lang == "hi"
                else f"experienced ({h} verified hours), the team has {p['first_timers']} first-timer{'s' if p['first_timers'] != 1 else ''}")
    if c == "first_timer_paired":
        return (f"पहली बार, {p['mentor']} के साथ जोड़ा गया जिनके {p['mentor_hours']:g} सत्यापित घंटे हैं" if lang == "hi"
                else f"first-timer paired with {p['mentor']} who has {p['mentor_hours']:g} verified hours")
    if c == "first_timer_alone":
        return ("पहली बार; इस समूह में कोई अनुभवी साथी उपलब्ध नहीं था" if lang == "hi"
                else "first-timer; no experienced teammate was available in this pool")
    if c == "same_district":
        return (f"उसी ज़िले ({p['district']}) के {p['count']} साथी" if lang == "hi"
                else f"same district ({p['district']}) as {p['count']} teammate{'s' if p['count'] != 1 else ''}")
    if c == "other_district":
        return (f"ज़िला {p['district']}; साथियों के ज़िले से अलग (इस समूह में सबसे अच्छा विकल्प)" if lang == "hi"
                else f"district {p['district']}, different from the teammates (best fit available in this pool)")
    if c == "mixed_district":
        return (f"ऑनलाइन टीम में ज़िला {p['district']} जोड़ते हैं ({p['districts']} ज़िले)" if lang == "hi"
                else f"brings {p['district']} to a remote team spanning {p['districts']} district{'s' if p['districts'] != 1 else ''}")
    if c == "minor_consent":
        return "18 से कम उम्र, अभिभावक की सहमति दर्ज है" if lang == "hi" else "under 18, guardian consent on file"
    return c


def explain(reasons: list[dict[str, Any]], label: str) -> dict[str, str]:
    return {lang: f"{label}: " + ", ".join(render_reason(r, lang) for r in reasons) for lang in ("en", "hi")}


# ---------------------------------------------------------------- state: pool, drafts, confirmation

_LOCK = threading.RLock()
_STATE: dict[str, dict[str, Any]] = {}      # opportunity_id -> {settings, locks, solution, confirmed}


def reset() -> None:
    with _LOCK:
        _STATE.clear()


def pool_for(opp_id: str) -> tuple[list[Member], list[dict[str, Any]]]:
    """(eligible members, excluded with reasons) from the active applications to this opportunity."""
    from .. import applications as apps_mod
    from . import profiles, record, seed
    opp = seed.get_opportunity(opp_id)
    members: list[Member] = []
    excluded: list[dict[str, Any]] = []
    with apps_mod._LOCK:
        mine = sorted((a for a in apps_mod._APPS.values() if a.opportunity_id == opp_id and a.status not in apps_mod.INACTIVE),
                      key=lambda a: a.id)
    for a in mine:
        p = profiles.get_profile(a.youth_id)
        age = p.age if p else a.age
        consent = p.guardian_consent if p else None
        skills = {canon(s) for s in (p.skills if p else a.skills)}
        rec = record.get_record(a.youth_id)
        skills |= {canon(s) for e in rec.entries for s in e.skills}
        label = a.youth_label
        if age < 18 and opp is not None and opp.hazardous:
            excluded.append({"app_id": a.id, "label": label, "code": "hazardous_minor",
                             "reason": {"en": "Under 18 and this work is hazardous: not teamed.", "hi": "18 से कम उम्र और काम जोखिम भरा है: टीम में नहीं।"}})
        elif age < 18 and consent is not True:
            excluded.append({"app_id": a.id, "label": label, "code": "needs_guardian_consent",
                             "reason": {"en": "Under 18 without guardian consent on file: not teamed until consent is recorded.",
                                        "hi": "18 से कम उम्र और अभिभावक की सहमति दर्ज नहीं: सहमति दर्ज होने तक टीम में नहीं।"}})
        else:
            members.append(Member(app_id=a.id, youth_id=a.youth_id, label=label, age=age, district=(p.district if p and p.district else a.district) or "",
                                  skills=frozenset(skills), hours=rec.hours, minor=age < 18, consent=consent))
    return members, excluded


def targets_for(opp: Any) -> list[str]:
    raw = opp.skills_required or opp.skills_nice
    return sorted({canon(s) for s in raw})


def _view(opp: Any, st: dict[str, Any]) -> dict[str, Any]:
    sol: Solution = st["solution"]
    rule = DISTRICT_RULE.get(opp.mode, "ignore")
    targets = st["targets"]
    teams_out = []
    for i, tm in enumerate(sol.teams, 1):
        have = set().union(*(m.skills for m in tm)) if tm else set()
        members = []
        for mem in tm:
            rs = reasons_for(mem, tm, targets, rule)
            members.append({"app_id": mem.app_id, "label": mem.label, "district": mem.district, "skills": sorted(mem.skills),
                            "hours": mem.hours, "first_timer": not mem.experienced, "locked": mem.app_id in st["locks"],
                            "reasons": rs, "explain": explain(rs, mem.label)})
        teams_out.append({"index": i, "members": members,
                          "covered": [s for s in targets if s in have], "uncovered": [s for s in targets if s not in have],
                          "districts": sorted({m.district for m in tm if m.district})})
    return {"opportunity_id": opp.id, "title": opp.title, "type": opp.type, "mode": opp.mode, "rule": rule, "rule_text": RULE_TEXT[rule],
            "target_size": st["target_size"], "seed": st["seed"], "targets": targets,
            "target_labels": {s: {"en": skill_label(s, "en"), "hi": skill_label(s, "hi")} for s in targets},
            "experienced_hours": EXPERIENCED_HOURS, "teams": teams_out, "metrics": {**team_stats(sol.teams, targets), "status": sol.status,
            "solve_ms": sol.solve_ms}, "excluded": st["excluded"], "notes": sol.notes, "confirmed": st["confirmed"] is not None,
            "locks": dict(st["locks"]), "synthetic": True}


def form(opp: Any, target_size: Optional[int] = None, locks: Optional[dict[str, int]] = None, seed: Optional[int] = None,
         sticky: bool = False) -> dict[str, Any]:
    """(Re)solve for one opportunity. Settings and locks not passed are kept from the previous draft."""
    with _LOCK:
        prev = _STATE.get(opp.id, {})
        size = target_size if target_size is not None else prev.get("target_size", TARGET_SIZE_DEFAULT)
        sd = seed if seed is not None else prev.get("seed", 7)
        lk = dict(locks if locks is not None else prev.get("locks", {}))
        members, excluded = pool_for(opp.id)
        present = {m.app_id for m in members}
        if locks is not None and any(a not in present for a in locks):
            raise ValueError("a locked member is not in the pool")
        lk = {a: t for a, t in lk.items() if a in present}          # a withdrawn applicant's old lock is dropped
        targets = targets_for(opp)
        prev = ({m.app_id: i for i, tm in enumerate(prev["solution"].teams) for m in tm}
                if sticky and prev and prev["solution"].teams and size == prev["target_size"] else None)
        sol = solve(members, targets, DISTRICT_RULE.get(opp.mode, "ignore"), size, lk, sd, prev=prev)
        st = {"target_size": size, "seed": sd, "locks": lk, "solution": sol, "targets": targets, "excluded": excluded, "confirmed": None}
        _STATE[opp.id] = st
        return _view(opp, st)


def current(opp: Any) -> Optional[dict[str, Any]]:
    with _LOCK:
        st = _STATE.get(opp.id)
        return _view(opp, st) if st else None


def lock_member(opp: Any, app_id: str, team: Optional[int]) -> dict[str, Any]:
    """Pin ``app_id`` to team number ``team`` (1-based) and re-solve; team None removes the lock."""
    with _LOCK:
        st = _STATE.get(opp.id)
        if st is None:
            raise KeyError("no teams formed yet")
        lk = dict(st["locks"])
        if team is None:
            lk.pop(app_id, None)
        else:
            lk[app_id] = team - 1
        return form(opp, locks=lk, sticky=True)


def swap_members(opp: Any, a: str, b: str) -> dict[str, Any]:
    """Swap two members' teams: lock each to the other's team and re-solve (everyone else may move)."""
    with _LOCK:
        st = _STATE.get(opp.id)
        if st is None:
            raise KeyError("no teams formed yet")
        where = {m.app_id: i for i, tm in enumerate(st["solution"].teams) for m in tm}
        if a not in where or b not in where:
            raise ValueError("both members must be in the current teams")
        lk = dict(st["locks"])
        lk[a], lk[b] = where[b], where[a]
        return form(opp, locks=lk, sticky=True)


def confirm(opp: Any) -> dict[str, Any]:
    with _LOCK:
        st = _STATE.get(opp.id)
        if st is None:
            raise KeyError("no teams formed yet")
        st["confirmed"] = {"solution": st["solution"]}
        return _view(opp, st)


def team_for_youth(youth_id: str) -> list[dict[str, Any]]:
    """The youth's own "Your team" cards from CONFIRMED teams. First label, skills and experience band only."""
    from . import seed
    cards = []
    with _LOCK:
        for opp_id, st in _STATE.items():
            conf = st["confirmed"]
            if conf is None:
                continue
            opp = seed.get_opportunity(opp_id)
            rule = DISTRICT_RULE.get(opp.mode, "ignore") if opp else "ignore"
            for tm in conf["solution"].teams:
                me = next((m for m in tm if m.youth_id == youth_id), None)
                if me is None:
                    continue
                rs = reasons_for(me, tm, st["targets"], rule)
                cards.append({"opportunity_id": opp_id, "title": opp.title if opp else opp_id, "type": opp.type if opp else "",
                              "mates": [{"label": o.label, "skills": sorted(o.skills), "first_timer": not o.experienced}
                                        for o in tm if o is not me],
                              "me": {"label": me.label, "skills": sorted(me.skills)},
                              "why": {lang: ", ".join(render_reason(r, lang) for r in rs) for lang in ("en", "hi")},
                              "rule_text": RULE_TEXT[rule], "synthetic": True})
    return cards


def forget_apps(app_ids: set[str]) -> int:
    """Drop the team draft of every opportunity that still names one of these (erased) applications, so no erased member stays in a
    solution, a lock or an exclusion list. The organiser re-forms those teams from the remaining applicants. Returns drafts dropped."""
    gone = []
    with _LOCK:
        for opp_id, st in _STATE.items():
            named = {m.app_id for tm in st["solution"].teams for m in tm} | {e["app_id"] for e in st["excluded"]} | set(st["locks"])
            if named & app_ids:
                gone.append(opp_id)
        for opp_id in gone:
            del _STATE[opp_id]
    return len(gone)
