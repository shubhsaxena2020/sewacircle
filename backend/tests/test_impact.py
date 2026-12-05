"""Per-drive impact report: figures computed from stored records only, unconfirmed work excluded, absent data omitted,
organiser only, and no personal name or raw id anywhere in the JSON or the CSV."""
from __future__ import annotations

import csv
import io
import json
from datetime import datetime, timezone

import pytest
from fastapi.testclient import TestClient

from app import impact, main
from app.portal import record as precord
from app.schemas import ContributionCard, DriveShareSummary

TASK_ID = "task-02"   # Blood donation camp: First-aid support x2, Donor registration, Community mobiliser, Supplies (should)
YOUTH = "youth-secret-id-77"


def _card(vid: str, role: str, hours: float, status: str, recorded: float | None = None, task: str = TASK_ID) -> ContributionCard:
    return ContributionCard(id=f"card-{task}-{vid}-{role.lower().replace(' ', '-')}", task_id=task, volunteer_id=vid, role=role,
                            claimed_hours=hours, recorded_hours=recorded, status=status, confirmed_by="host" if status in ("confirmed", "corrected") else None)


@pytest.fixture()
def client(tmp_path, monkeypatch):
    monkeypatch.setattr(main, "DATA_DIR", tmp_path)
    monkeypatch.setattr(main, "CARDS_PATH", tmp_path / "cards.json")
    main.S.cards, main.S.ledger, main.S.share_snapshots, main.S.latest_plan = None, None, None, None
    precord.reset()
    yield TestClient(main.app)
    main.S.cards, main.S.ledger, main.S.share_snapshots, main.S.latest_plan = None, None, None, None
    precord.reset()


def _seed(extra_unknown_volunteer: bool = False):
    store = main.cards()
    for c in (_card("v-001", "First-aid support", 4, "confirmed", recorded=4),
              _card("v-002", "First-aid support", 3, "corrected", recorded=5),
              _card("v-003", "Donor registration", 5, "draft"),                    # not host-confirmed: excluded
              _card("v-004", "Community mobiliser", 6, "rejected"),                # excluded
              _card("v-005", "Supplies", 2, "flagged"),                            # excluded
              _card("v-006", "Community mobiliser", 2.5, "confirmed", recorded=2.0),   # confirmed above the sheet
              _card("v-007", "Supplies", 9, "revision_requested"),                 # excluded
              _card("v-001", "Tree planting", 8, "confirmed", task="task-01")):    # another drive: excluded
        store[c.id] = c
    if extra_unknown_volunteer:
        c = _card("zz-unknown", "Supplies", 1, "confirmed")
        store[c.id] = c
    precord.add_entry(YOUTH, TASK_ID, "Blood donation camp", 3, "Donor registration", ["teamwork", "first_aid"],
                      confirmed_at=datetime(2026, 12, 6, tzinfo=timezone.utc))


def _get(client, role="organiser", path=f"/api/impact/{TASK_ID}"):
    return client.get(path, headers={"X-Demo-Role": role})


def test_figures_computed_from_confirmed_records_only(client):
    _seed()
    r = _get(client)
    assert r.status_code == 200, r.text
    rep = r.json()
    m = rep["metrics"]
    assert rep["drive"]["district"] == "Lucknow" and rep["drive"]["block"] == "Chinhat" and rep["drive"]["slot"] == "sun_morning"
    # hours: 4 + 3 (corrected) + 2.5 on crew cards, + 3 from the pathway record; the draft/rejected/flagged/revision cards add nothing
    assert m["hours_confirmed"] == {"total": 12.5, "crew_cards": 9.5, "pathway": 3.0}
    assert m["volunteers"] == {"total": 4, "crew_cards": 3, "pathway": 1}
    assert rep["excluded_not_confirmed"] == {"total": 4, "by_status": {"draft": 1, "rejected": 1, "flagged": 1, "revision_requested": 1}}
    assert m["confirmed_over_attendance"] == 1            # only the 2.5 h card vs 2.0 h recorded (the 3 h card is below its 5 h sheet)
    # roles: needs 2+1+2+1 = 6 slots (5 must); filled 2 + 1 (pathway role match) + 1 + 0
    roles = {r["role"]: r for r in m["roles"]["rows"]}
    assert (roles["First-aid support"]["required"], roles["First-aid support"]["filled"]) == (2, 2)
    assert (roles["Donor registration"]["required"], roles["Donor registration"]["filled"]) == (1, 1)
    assert (roles["Community mobiliser"]["required"], roles["Community mobiliser"]["filled"]) == (2, 1)
    assert (roles["Supplies"]["required"], roles["Supplies"]["filled"], roles["Supplies"]["priority"]) == (1, 0, "should")
    assert {k: m["roles"][k] for k in ("required", "filled", "must_required", "must_filled")} == {"required": 6, "filled": 4, "must_required": 5, "must_filled": 4}
    # first time: past_drives == 0 on the stored volunteer record, crew cards only
    vols = {v.id: v for v in main.volunteers()}
    expect_first = sum(1 for vid in ("v-001", "v-002", "v-006") if vols[vid].past_drives == 0)
    assert m["first_time"] == {"count": expect_first, "of": 3, "basis": "crew_card"}
    # skills used come from the roles that have a confirmed holder (Supplies has none)
    used = {s["id"]: s["contributions"] for s in m["skills_used"]}
    assert used == {"first_aid": 2, "documentation_reporting": 1, "tech_digital_support": 1, "community_mobilisation": 1}
    assert {s["id"]: s["contributions"] for s in m["skills_built"]} == {"teamwork": 1, "first_aid": 1}
    expect_districts = {}
    for vid in ("v-001", "v-002", "v-006"):
        expect_districts[vols[vid].district] = expect_districts.get(vols[vid].district, 0) + 1
    assert {d["district"]: d["count"] for d in m["home_districts"]} == expect_districts
    assert rep["computed_by"] == "rules" and "no AI" in rep["footer"] and rep["synthetic"] is True


def test_absent_data_is_omitted_and_named(client):
    store = main.cards()
    c = _card("zz-unknown", "Supplies", 1, "confirmed")        # a volunteer the pool does not know: first-time status is unknowable
    store[c.id] = c
    rep = _get(client).json()
    m = rep["metrics"]
    for absent in ("first_time", "standby", "skills_built"):
        assert absent not in m
    assert {o["field"] for o in rep["omitted"]} == {"date", "people_reached", "first_time", "standby", "skills_built"}
    assert all(o["reason"] for o in rep["omitted"])
    # nothing is ever invented for these
    flat = json.dumps(rep)
    for forbidden in ("people_reached\":", "reached\": ", "\"date\":", "\"start_date\""):
        assert forbidden not in flat.replace('"field": "people_reached"', "").replace('"field": "date"', "")


def test_empty_drive_reports_zero_not_a_guess(client):
    rep = _get(client, path="/api/impact/task-03").json()
    assert rep["metrics"]["hours_confirmed"]["total"] == 0 and rep["metrics"]["volunteers"]["total"] == 0
    assert rep["metrics"]["roles"]["filled"] == 0 and rep["rows"] == []


def test_standby_verdict_comes_from_the_stored_plan_snapshot(client):
    _seed()
    main.share_snapshots()[TASK_ID] = DriveShareSummary(title="x", district="Lucknow", block="Chinhat", slot="sun_morning", ready=True,
                                                       computed_at=datetime(2026, 12, 6, tzinfo=timezone.utc), plan_version="v1")
    main.latest_plan()[TASK_ID] = "v2"
    sb = _get(client).json()["metrics"]["standby"]
    assert sb["ready"] is True and sb["stale"] is True and sb["computed_at"].startswith("2026-12-06")


def test_organiser_only(client):
    _seed()
    for role in ("host", "volunteer", "viewer"):
        assert _get(client, role).status_code == 403
        assert _get(client, role, f"/api/impact/{TASK_ID}/csv").status_code == 403
    assert _get(client, "nobody").status_code == 403
    assert _get(client, "organiser").status_code == 200
    assert client.get(f"/api/impact/{TASK_ID}").status_code == 200      # the default role is organiser, like every other route
    assert _get(client, path="/api/impact/task-99").status_code == 404
    assert "read_impact_report" in client.get("/api/capabilities?role=organiser").json()["actions"]
    for role in ("host", "volunteer", "viewer"):
        assert "read_impact_report" not in client.get(f"/api/capabilities?role={role}").json()["actions"]


def test_no_names_or_raw_ids_in_payload_or_csv(client):
    _seed()
    payload = _get(client).text
    text = _get(client, path=f"/api/impact/{TASK_ID}/csv").text
    names = {v.display_name for v in main.volunteers()}
    first_names = {n.split()[0] for n in names}
    for blob in (payload, text):
        for n in names:
            assert n not in blob
        for fn in first_names:
            assert fn not in blob, fn
        for vid in ("v-001", "v-002", "v-006", "zz-unknown", YOUTH):
            assert vid not in blob
        assert "card-" not in blob
    assert "Volunteer " in text and "Youth " in text           # pseudonymous labels only


def test_csv_rows_match_the_report(client):
    _seed()
    rep = _get(client).json()
    r = _get(client, path=f"/api/impact/{TASK_ID}/csv")
    assert r.headers["content-type"].startswith("text/csv") and "attachment" in r.headers["content-disposition"]
    lines = [row for row in csv.reader(io.StringIO(r.text)) if row and not row[0].startswith("#")]
    head, rows = lines[0], lines[1:]
    assert tuple(head) == impact.CSV_COLUMNS
    assert len(rows) == rep["metrics"]["volunteers"]["total"] == 4
    assert round(sum(float(x[head.index("confirmed_hours")]) for x in rows), 1) == rep["metrics"]["hours_confirmed"]["total"] == 12.5
    assert "no AI" in r.text.splitlines()[-1]


def test_hindi_labels_same_numbers(client):
    _seed()
    en, hi = _get(client).json(), _get(client, path=f"/api/impact/{TASK_ID}?lang=hi").json()
    assert hi["lang"] == "hi" and hi["footer"].startswith("होस्ट")
    assert en["metrics"]["hours_confirmed"] == hi["metrics"]["hours_confirmed"] and en["metrics"]["roles"]["filled"] == hi["metrics"]["roles"]["filled"]
    assert hi["drive"]["title"] != en["drive"]["title"]
