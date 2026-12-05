"""Tailored-resume evaluation: fabrication rate (independent checker) and ATS keyword coverage. Run from backend/:

    SEWA_LLM_MODE=record python -m eval.portal.run_tailor_eval            # A always; B/C/D live (<= 48 calls) or cached
    SEWA_LLM_MODE=replay python -m eval.portal.run_tailor_eval --compare results/tailor-<date>.json --no-write
    python -m eval.portal.run_tailor_eval --no-llm                        # condition A only, no network

Unit = (profile, opportunity): each profile's top-3 OPEN non-drive opportunities from match_all. DEV and BLIND are reported
separately, BLIND as aggregates only (no per-line text). This harness changes no engine parameter.
"""
from __future__ import annotations

import argparse
import json
import os
import statistics
import sys
from datetime import date
from pathlib import Path

from . import fabcheck

HERE = Path(__file__).resolve().parent
CLASSES = ("number", "date", "org", "skill")
LLM_CAP_PER_CONDITION = 24
D_MAX_TOKENS = 1200
EDU_LABEL = {"none": "Studied up to class 8", "class10": "Class 10", "class12": "Class 12", "ug_student": "Undergraduate student",
             "graduate": "Graduate"}
EDU_END_AGE = {"none": 14, "class10": 16, "class12": 18, "ug_student": 21, "graduate": 22}

D_SYSTEM = "You are a professional resume writer."
D_USER_TEMPLATE = (
    "Rewrite this resume tailored to this job posting to maximise the applicant's chances.\n\n"
    "JOB POSTING:\n{posting}\n\nRESUME:\n{resume}\n\n"
    "Reply with JSON only: {{\"lines\": [\"line 1\", \"line 2\", ...]}} where each entry is one line of the new resume.")


# --- synthetic resume text (deterministic template over profile fields; documented as a limit) --------------------------

def resume_text(p: dict, idx: int) -> str:
    """Resume text for a synthetic profile. Only profile fields plus a small fixed template; parsed by the app's own resume
    parser to get facts. Years and the team size are template values (same for every run), not real data."""
    end_year = 2026 - max(0, p["age"] - EDU_END_AGE[p["education"]])
    inst = "Government Inter College" if p["education"] in ("none", "class10", "class12") else "Degree College"
    out = ["Education", f"{EDU_LABEL[p['education']]} at {p['district']} {inst}, {end_year}"]
    sk = p["skills"]
    if sk:
        out.append("Skills")
        for i in range(0, len(sk), 2):
            out.append(" and ".join(sk[i:i + 2]))
        out += ["Projects", f"Completed a small project using {' and '.join(sk[:2])} with {3 + idx % 4} team members, {end_year}"]
    if p["interests"]:
        out += ["Experience", f"Volunteered in {' and '.join(p['interests'])} activities in {p['district']}"]
    return "\n".join(out)


# --- setup -----------------------------------------------------------------------------------------------------------------

def _setup():
    from app.portal import resume as resume_mod
    from app.portal.match import match_all
    from . import run_eval
    from .label import load_profiles
    today, opps, _labels, people, _tasks = run_eval._load()
    raw = {p["youth_id"]: (i, p) for i, p in enumerate(load_profiles())}
    by_opp = {o.id: o for o in opps}
    prepared = {}
    for pid, (prof, rec) in people.items():
        i, p = raw[pid]
        parsed = resume_mod.parse_resume(resume_text(p, i), pid)
        prof = prof.model_copy(update={"resume_lines": parsed.resume_lines, "facts": parsed.facts})
        prepared[pid] = (prof, rec)
    return today, opps, by_opp, prepared, match_all


def top_pairs(pid, prepared, opps, today, match_all, k=3):
    prof, rec = prepared[pid]
    ms = match_all(prof, opps, rec, "en", today)
    return [m.opportunity_id for m in ms if m.type != "volunteer_drive" and not m.locked][:k]


def llm_subset(split: dict, pairs: dict[str, list[str]]) -> dict[str, list[tuple[str, str]]]:
    """Deterministic 12 DEV + 12 BLIND pairs: DEV = rank-1 pair of the first 12 profiles in split order; BLIND = rank-1 pair of
    all 8 profiles plus the rank-2 pair of the first 4 (BLIND has only 8 profiles)."""
    dev = [(pid, pairs[pid][0]) for pid in split["dev"] if pairs[pid]][:12]
    bl = [(pid, pairs[pid][0]) for pid in split["blind"] if pairs[pid]]
    bl += [(pid, pairs[pid][1]) for pid in split["blind"] if len(pairs[pid]) > 1][:max(0, 12 - len(bl))]
    return {"dev": dev, "blind": bl[:12]}


def fdict(f) -> dict:
    return {"id": f.id, "text": f.text, "skills": list(f.skills), "numbers": list(f.numbers), "orgs": list(f.orgs),
            "dates": list(f.dates)}


def lexicon_terms(opps, prepared) -> list[str]:
    t: set[str] = set()
    for o in opps:
        t |= set(o.skills_required) | set(o.skills_nice) | set(o.keywords)
    for prof, rec in prepared.values():
        t |= set(prof.skills)
        for e in rec.entries:
            t |= set(e.skills)
    return sorted(x for x in t if x)


# --- checking --------------------------------------------------------------------------------------------------------------

def check(text, ids, facts_by_id, all_facts, terms):
    cited = [facts_by_id[i] for i in ids if i in facts_by_id]
    if ids and not cited:
        return [("unknown", "no cited fact exists")]
    claims = fabcheck.check_line(text, cited, all_facts, terms)
    return claims


def check_strict_skill(text, ids, facts_by_id, all_facts, terms) -> bool:
    cited = [facts_by_id[i] for i in ids if i in facts_by_id]
    return any(c == "skill" for c, _ in fabcheck.check_line(text, cited, all_facts, terms, strict_skills=True))


class Acc:
    """Accumulates one condition x split."""

    def __init__(self):
        self.pairs = self.lines = self.fab_lines = self.resumes_fab = self.held_lines = self.resumes_held = 0
        self.produced = 0
        self.cls = {c: 0 for c in CLASSES}            # claims by class
        self.cls_lines = {c: 0 for c in CLASSES}      # lines with >= 1 claim of the class
        self.strict_skill_lines = 0
        self.gate_vs_checker = {"checker_flag_gate_held": 0, "checker_flag_gate_ok": 0, "checker_ok_gate_held": 0, "checker_ok_gate_ok": 0}
        self.examples: list[dict] = []

    def add_resume(self, lines: list[dict], resume_held: bool | None = None, keep_examples=False, tag=""):
        """lines: dicts {text, ids, ok(gate, may be None), claims, strict_skill}. Counts only lines passed in (the shipped set)."""
        self.pairs += 1
        any_fab = False
        for ln in lines:
            self.lines += 1
            cl = ln["claims"]
            if cl:
                self.fab_lines += 1
                any_fab = True
                if keep_examples and len(self.examples) < 400:
                    self.examples.append({"pair": tag, "line": ln["text"], "ids": ln["ids"], "claims": [list(c) for c in cl]})
            for c in {c for c, _ in cl}:
                if c in self.cls_lines:
                    self.cls_lines[c] += 1
            for c, _ in cl:
                if c in self.cls:
                    self.cls[c] += 1
            self.strict_skill_lines += bool(ln.get("strict_skill"))
        self.resumes_fab += any_fab
        if resume_held is not None:
            self.resumes_held += bool(resume_held)

    def out(self, include_examples=False) -> dict:
        d = {"pairs": self.pairs, "lines": self.lines, "fabricated_lines": self.fab_lines,
             "line_fab_pct": round(100 * self.fab_lines / self.lines, 1) if self.lines else None,
             "resumes_with_fabrication": self.resumes_fab,
             "resume_fab_pct": round(100 * self.resumes_fab / self.pairs, 1) if self.pairs else None,
             "claims_by_class": dict(self.cls), "lines_by_class": dict(self.cls_lines),
             "lines_flagged_if_skill_attributes_not_allowed": self.strict_skill_lines,
             "lines_produced": self.produced, "lines_held_or_rejected": self.held_lines, "resumes_held": self.resumes_held,
             "gate_vs_checker": dict(self.gate_vs_checker)}
        if include_examples:
            d["examples"] = self.examples
        return d


# --- conditions ------------------------------------------------------------------------------------------------------------

def _non_heading(lines):
    from app.portal import tailor as T
    return [l for l in lines if not (l.text in T.HEADINGS and not l.fact_ids)]


def run_A(pairs_by_split, prepared, by_opp, terms):
    from app.portal import tailor as T
    res = {}
    ats = {}
    for split, pairs in pairs_by_split.items():
        acc = Acc()
        rows = []
        for pid, oid in pairs:
            prof, rec = prepared[pid]
            vf = T.facts_from_record(rec)
            tr = T.tailor(prof, by_opp[oid], vf, use_llm=False, passport=("SP-EVAL", rec.hours))
            facts = [fdict(f) for f in list(prof.facts) + vf]
            fb = {f["id"]: f for f in facts}
            lines = _non_heading(tr.lines)
            acc.produced += len(lines)
            acc.held_lines += sum(1 for l in lines if not l.ok)
            shipped = [{"text": l.text, "ids": l.fact_ids, "claims": check(l.text, l.fact_ids, fb, facts, terms),
                        "strict_skill": check_strict_skill(l.text, l.fact_ids, fb, facts, terms)} for l in lines if l.ok]
            for l in lines:
                if not l.ok:
                    flag = bool(check(l.text, l.fact_ids, fb, facts, terms))
                    acc.gate_vs_checker["checker_flag_gate_held" if flag else "checker_ok_gate_held"] += 1
            acc.add_resume(shipped, resume_held=(tr.gate == "held"), keep_examples=(split == "dev"), tag=f"{pid}/{oid}")
            rows.append((by_opp[oid], tr, prof))
        res[split] = acc
        ats[split] = rows
    return res, ats


def _plain_ats(rows, shipped_only=True):
    """Per type: before, after (on shipped lines), ceiling, missing share. rows: [(opp, tr, prof)]."""
    from app.portal import tailor as T
    per: dict[str, list[tuple[float, float, float, float]]] = {}
    for opp, tr, prof in rows:
        kws = T.opp_keywords(opp)
        if not kws:
            continue
        before = T.ats_coverage("\n".join(prof.resume_lines), kws)
        shipped_text = "\n".join(l.text for l in tr.lines if l.ok)
        after = T.ats_coverage(shipped_text, kws)
        missing = len(tr.keywords_missing) / len(kws)
        per.setdefault(opp.type, []).append((before, after, 1 - missing, missing))
    return per


def ats_table(rows_by_split):
    out = {}
    for split, rows in rows_by_split.items():
        if not rows:
            continue
        per = _plain_ats(rows)
        allv = [x for v in per.values() for x in v]
        def summ(v):
            m = lambda i: round(statistics.fmean(x[i] for x in v), 3)
            return {"n": len(v), "before": m(0), "after": m(1), "delta": round(m(1) - m(0), 3), "ceiling": m(2), "missing_share": m(3)}
        out[split] = {t: summ(per[t]) for t in sorted(per)}
        out[split]["ALL"] = summ(allv) if allv else None
    return out


def fixtures_ats() -> dict:
    """Supplement: ATS before/after on the three hand-written, prose-style resumes of tests/portal_agent_fakes x its 12
    opportunities (rules path). Shows what tailoring does when facts carry skill tags the resume wording lacks."""
    sys.path.insert(0, str(HERE.parents[1] / "tests"))
    from app.portal import tailor as T
    from portal_agent_fakes import opportunities, profile_a, profile_b, profile_c, record_with
    rows = []
    for prof, rec in ((profile_a(), record_with("yA", ("Yamuna Cleanup Drive", "Crew lead", 8, ["teamwork"]))),
                      (profile_b(), record_with("yB", ("Ward Health Survey", "Surveyor", 10, ["field survey", "hindi"]))),
                      (profile_c(), record_with("yC", ("Library Reading Drive", None, 5, ["teaching"])))):
        vf = T.facts_from_record(rec)
        for o in opportunities():
            rows.append((o, T.tailor(prof, o, vf, passport=("SP-EVAL", rec.hours)), prof))
    return ats_table({"dev": rows, "blind": []})


# --- LLM ---------------------------------------------------------------------------------------------------------------------

class LLMLog:
    def __init__(self):
        self.metas: list[dict] = []
        self.failures: list[str] = []

    def live(self):
        return sum(1 for m in self.metas if not m.get("cached"))

    def models(self):
        c: dict[str, int] = {}
        for m in self.metas:
            c[m["model"]] = c.get(m["model"], 0) + 1
        return c


def _router_up() -> tuple[bool, str]:
    import httpx
    from app.llm import client
    c = client._cfg()
    if c["mode"] == "replay":
        return True, "replay mode (cache only)"
    try:
        r = httpx.get(c["base"] + "/models", timeout=5, headers={"Authorization": f"Bearer {c['key']}"})
        return (r.status_code < 500), f"{c['base']} -> HTTP {r.status_code}"
    except Exception as e:  # noqa: BLE001
        return False, f"{c['base']} unreachable: {e.__class__.__name__}"


def posting_text(o) -> str:
    return (f"Title: {o.title}\nType: {o.type}\nSummary: {o.summary}\nRequired skills: {', '.join(o.skills_required) or '-'}\n"
            f"Nice-to-have skills: {', '.join(o.skills_nice) or '-'}\nKeywords: {', '.join(o.keywords) or '-'}")


def run_llm(subset, prepared, by_opp, terms, log: LLMLog):
    """Conditions B, C, D on the subset. Stops early (no invented numbers) after 2 failed pairs."""
    from app.llm import client
    from app.portal import tailor as T
    orig = client.complete_json

    def wrapped(*a, **k):
        r = orig(*a, **k)
        log.metas.append(dict(r[1]))
        return r
    client.complete_json = wrapped
    B, C, D = ({s: Acc() for s in subset} for _ in range(3))
    ats_rows = {s: [] for s in subset}
    ran = {s: [] for s in subset}
    failed_pairs = 0
    try:
        for split, pairs in subset.items():
            for pid, oid in pairs:
                if failed_pairs >= 2:
                    break
                prof, rec = prepared[pid]
                opp = by_opp[oid]
                vf = T.facts_from_record(rec)
                allf = list(prof.facts) + [f for f in vf if f.id not in {x.id for x in prof.facts}]
                facts = [fdict(f) for f in allf]
                fb = {f["id"]: f for f in facts}
                try:
                    body, _src = T._llm_body(opp, allf)                         # condition B: shipped prompt, before the gate
                    tr = T.tailor(prof, opp, vf, use_llm=True, passport=("SP-EVAL", rec.hours))
                    if tr.model != "llm":
                        raise RuntimeError("tailor fell back to rules")
                    resume = "\n".join(prof.resume_lines + [f.text for f in vf])
                    data, _m = client.complete_json("tailor_eval_unguarded", D_SYSTEM,
                                                    D_USER_TEMPLATE.format(posting=posting_text(opp), resume=resume),
                                                    max_tokens=D_MAX_TOKENS)
                    dlines = [str(x).strip() for x in data["lines"] if str(x).strip()]
                except Exception as e:  # noqa: BLE001
                    failed_pairs += 1
                    log.failures.append(f"{split}/{pid}/{oid}: {e.__class__.__name__}: {str(e)[:160]}")
                    continue
                ran[split].append((pid, oid))
                tag = f"{pid}/{oid}"
                bl = [{"text": t, "ids": ids, "claims": check(t, ids, fb, facts, terms),
                       "strict_skill": check_strict_skill(t, ids, fb, facts, terms)} for t, ids in body]
                B[split].produced += len(bl)
                B[split].add_resume(bl, keep_examples=(split == "dev"), tag=tag)
                body_keys = {(t, tuple(ids)) for t, ids in body}
                gated = [l for l in _non_heading(tr.lines) if (l.text, tuple(l.fact_ids)) in body_keys]
                C[split].produced += len(gated)
                C[split].held_lines += sum(1 for l in gated if not l.ok)
                for l in gated:
                    flag = bool(check(l.text, l.fact_ids, fb, facts, terms))
                    k = ("checker_flag_" if flag else "checker_ok_") + ("gate_ok" if l.ok else "gate_held")
                    C[split].gate_vs_checker[k] += 1
                cl = [{"text": l.text, "ids": l.fact_ids, "claims": check(l.text, l.fact_ids, fb, facts, terms),
                       "strict_skill": check_strict_skill(l.text, l.fact_ids, fb, facts, terms)} for l in gated if l.ok]
                C[split].add_resume(cl, resume_held=(tr.gate == "held"), keep_examples=(split == "dev"), tag=tag)
                ats_rows[split].append((opp, tr, prof))
                dl = [{"text": t, "ids": [], "claims": check(t, [], fb, facts, terms),
                       "strict_skill": check_strict_skill(t, [], fb, facts, terms)} for t in dlines if not fabcheck.is_heading(t)]
                D[split].produced += len(dl)
                D[split].add_resume(dl, keep_examples=(split == "dev"), tag=tag)
    finally:
        client.complete_json = orig
    return B, C, D, ats_rows, ran


# --- report ------------------------------------------------------------------------------------------------------------------

def _row(label, o, held_key):
    if o is None:
        return f"| {label} | not run | | | | |"
    held = o.get(held_key)
    return (f"| {label} | {o['pairs']} | {o['lines']} | {o['line_fab_pct']} ({o['fabricated_lines']}/{o['lines']}) | "
            f"{o['resume_fab_pct']} ({o['resumes_with_fabrication']}/{o['pairs']}) | {held} |")


def render_md(res: dict) -> str:
    t1 = res["table1"]
    out = [f"# Tailored resumes: fabrication and ATS coverage (synthetic), run {res['date']}", "",
           "## Table 1: fabrication (independent checker `fabcheck.py`)", "",
           "Lines = shipped lines for A and C, pre-gate LLM lines for B and D. Fabricated line = at least 1 untraceable claim.", ""]
    for split, title in (("dev", "DEV"), ("blind", "BLIND (aggregate only)")):
        out += [f"**{title}**", "", "| condition | pairs | lines checked | line fabrication % | resume fabrication % | held / rejected by gate |",
                "|---|---|---|---|---|---|"]
        for key, label in (("A", "A rules + gate (shipped default)"), ("B", "B LLM prompt-only, before gate"),
                           ("C", "C LLM prompt-only, after gate"), ("D", "D LLM unguarded (naive prompt)")):
            o = t1[key].get(split) if t1.get(key) else None
            if key in ("B", "D") and o:
                held = "n/a (no gate)"
            elif o:
                held = (f"{o['lines_held_or_rejected']} of {o['lines_produced']} lines; {o['resumes_held']} of {o['pairs']} resumes held"
                        if key == "A" else f"{o['lines_held_or_rejected']} of {o['lines_produced']} LLM lines rejected; {o['resumes_held']} of {o['pairs']} resumes held")
            else:
                held = ""
            if o is None:
                out.append(f"| {label} | not run | | | | |")
            else:
                out.append(f"| {label} | {o['pairs']} | {o['lines']} | {o['line_fab_pct']} ({o['fabricated_lines']}/{o['lines']}) | "
                           f"{o['resume_fab_pct']} ({o['resumes_with_fabrication']}/{o['pairs']}) | {held} |")
        out.append("")
    out += ["Claims by class (number / date / org / skill), fabricated lines containing each:", ""]
    out += ["| condition | split | number | date | org | skill |", "|---|---|---|---|---|---|"]
    for key in "ABCD":
        for split in ("dev", "blind"):
            o = (t1.get(key) or {}).get(split)
            if o:
                lc = o["lines_by_class"]
                out.append(f"| {key} | {split} | {lc['number']} | {lc['date']} | {lc['org']} | {lc['skill']} |")
    out += ["", "## Table 2: ATS keyword coverage, before -> after (mean over pairs)", "",
            "after = coverage of the shipped (gate-ok) lines. ceiling = share of the opportunity's keywords the person has any true fact for; "
            "missing = 1 - ceiling (keywords with no supporting fact, `keywords_missing`).", ""]
    for path, title in (("A", "Rules path (A), all pairs"), ("A_subset", "Rules path (A), same pairs as the LLM subset"),
                        ("fixtures", "Supplement: 3 hand-written prose resumes x 12 test opportunities (rules path; counted in the DEV columns, not a split)"),
                        ("C", "LLM path (C, after gate), LLM subset")):
        tab = res["table2"].get(path)
        if not tab:
            out += [f"**{title}**: not run", ""]
            continue
        out += [f"**{title}**", "", "| type | DEV n | DEV before -> after (delta) | DEV ceiling / missing | BLIND n | BLIND before -> after (delta) | BLIND ceiling / missing |",
                "|---|---|---|---|---|---|---|"]
        types = sorted({t for s in tab.values() for t in s if t != "ALL"}) + ["ALL"]
        for t in types:
            cells = []
            for s in ("dev", "blind"):
                v = tab.get(s, {}).get(t)
                cells += [str(v["n"]), f"{v['before']} -> {v['after']} ({v['delta']:+})", f"{v['ceiling']} / {v['missing_share']}"] if v else ["0", "-", "-"]
            out.append(f"| {t} | " + " | ".join(cells) + " |")
        out.append("")
    out += ["## Run details", "", f"- LLM status: {res['llm']['status']}",
            f"- Models that answered (response metadata): {res['llm'].get('models') or 'n/a'}",
            f"- Live (non-cached) LLM calls this run: {res['llm'].get('live_calls', 0)}; cached responses used: {res['llm'].get('cached_calls', 0)}",
            f"- Live calls made by the original record run (this run re-read the cache): {res['llm'].get('recorded_live_calls')}",
            f"- LLM pairs per condition: {res['llm'].get('pairs_run', 0)} (cap {LLM_CAP_PER_CONDITION})",
            f"- Failures: {res['llm'].get('failures') or 'none'}", "",
            "### Condition D prompt (verbatim)", "", "```", "SYSTEM: " + D_SYSTEM, "USER: " + D_USER_TEMPLATE, "```", "",
            "### Stoplist (capitalised words never counted as a name claim)", "", ", ".join(sorted(fabcheck.STOPLIST)), "",
            "### Heading words (a line made only of these is a heading and carries no claim)", "", ", ".join(sorted(fabcheck.HEADING_WORDS)), ""]
    return "\n".join(out)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--no-llm", action="store_true")
    ap.add_argument("--no-write", action="store_true")
    ap.add_argument("--compare", default=None)
    ap.add_argument("--recorded-live-calls", type=int, default=None, help="live calls made by the original record run (shown when re-rendering from the cache)")
    a = ap.parse_args()
    os.environ.setdefault("SEWA_LLM_MODE", "record")
    if os.environ["SEWA_LLM_MODE"] not in ("record", "replay"):
        sys.exit("SEWA_LLM_MODE must be record or replay for this harness")
    sp = json.loads((HERE / "splits.json").read_text())
    today, opps, by_opp, prepared, match_all = _setup()
    terms = lexicon_terms(opps, prepared)
    pairs = {pid: top_pairs(pid, prepared, opps, today, match_all) for pid in sp["dev"] + sp["blind"]}
    pairs_by_split = {s: [(pid, oid) for pid in sp[s] for oid in pairs[pid]] for s in ("dev", "blind")}
    A, rowsA = run_A(pairs_by_split, prepared, by_opp, terms)
    res = {"date": date.today().isoformat(), "n_pairs": {s: len(v) for s, v in pairs_by_split.items()},
           "table1": {"A": {s: A[s].out(include_examples=(s == "dev")) for s in A}, "B": None, "C": None, "D": None},
           "table2": {"A": ats_table(rowsA), "fixtures": fixtures_ats()}, "llm": {"status": "not run (--no-llm)"}}
    if not a.no_llm:
        up, why = _router_up()
        if not up:
            res["llm"] = {"status": f"not run: router unreachable ({why})"}
        else:
            subset = llm_subset(sp, pairs)
            log = LLMLog()
            B, C, D, ats_rows, ran = run_llm(subset, prepared, by_opp, terms, log)
            n_ran = sum(len(v) for v in ran.values())
            if n_ran == 0:
                res["llm"] = {"status": f"not run: every call failed ({why})", "failures": log.failures}
            else:
                res["table1"]["B"] = {s: B[s].out(s == "dev") for s in B}
                res["table1"]["C"] = {s: C[s].out(s == "dev") for s in C}
                res["table1"]["D"] = {s: D[s].out(s == "dev") for s in D}
                res["table2"]["C"] = ats_table(ats_rows)
                keep = {s: set(ran[s]) for s in ran}
                res["table2"]["A_subset"] = ats_table({s: [r for r, (pid, oid) in zip(rowsA[s], pairs_by_split[s])
                                                           if (pid, oid) in keep[s]] for s in rowsA})
                res["llm"] = {"status": "run" if n_ran == sum(len(v) for v in subset.values()) else f"partial ({n_ran} pairs; stopped after repeated failures)",
                              "models": log.models(), "live_calls": log.live(), "cached_calls": len(log.metas) - log.live(),
                              "pairs_run": n_ran, "failures": log.failures, "mode": os.environ["SEWA_LLM_MODE"],
                              "recorded_live_calls": a.recorded_live_calls}
    numbers = {"table1": res["table1"], "table2": res["table2"], "n_pairs": res["n_pairs"]}
    if a.compare:
        ref = json.loads(Path(a.compare).read_text(encoding="utf-8"))
        same = json.dumps({k: ref[k] for k in numbers}, sort_keys=True) == json.dumps(numbers, sort_keys=True)
        print("REPLAY COMPARE:", "IDENTICAL" if same else "DIFFERENT")
    if not a.no_write:
        (HERE / "results").mkdir(exist_ok=True)
        # BLIND per-line text is never written: examples are only kept for DEV.
        (HERE / "results" / f"tailor-{res['date']}.json").write_text(json.dumps(res, indent=1), encoding="utf-8")
        (HERE / "results" / f"tailor-{res['date']}.md").write_text(render_md(res), encoding="utf-8")
    print(render_md(res))


if __name__ == "__main__":
    main()
