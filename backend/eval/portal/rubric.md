# Relevance rubric (written before any run)

Grades per (profile, opportunity): **0** irrelevant or ineligible, **1** plausible, **2** strong fit.
Implemented by `label.py`, which does not import `app.portal.match`. "Today" is the demo date (2026-12-08).
Profile target roles are stored but NOT used by the rubric (the engine does not read them either).

## Step 1. Eligibility (any failure -> grade 0, `eligible=false`)
1. Age below the opportunity minimum (drives: below 16, or below 18 when the drive does not allow minors).
2. Age above the opportunity maximum.
3. Hazardous opportunity and age under 18.
4. Education tier below the minimum (none < class10 < class12 < ug_student < graduate).
5. UP domicile required and the person is not a UP resident.
6. Deadline before today.
7. All seats taken.
8. Organiser-set minimum verified hours above the person's verified hours.
9. Drives only: straight-line distance above twice the drive's travel limit.

## Step 2. Four relevance points (only for eligible pairs)
**S, skills (0, 1 or 2).** Concepts are folded with the labeller's own synonym table. Each person skill is an exact match
for a required skill if it is the same concept, or "adjacent" (half a match) if both belong to the same skill cluster
(office, coding, media, health, teaching, outreach/admin, logistics, language).
- Opportunity lists required skills: coverage = (exact + 0.5 x adjacent) / required. coverage >= 0.99 -> 2; >= 0.5 -> 1; else 0.
- No required skills but nice-to-have skills listed: any exact or adjacent hit -> 2, none -> 1 (an open entry-level opportunity).
- No skills listed at all: 1.
- Drives: the best role decides. A role with no required skills -> 1; a role with any required skill exactly matched -> 2;
  adjacent only -> 1; none -> 0.

**I, interests (0 or 1).** 1 if a person's interest key is in the opportunity's interests, or one of the key's words appears
in the opportunity title. Else 0.

**L, location (0, 0.5 or 1).** Remote -> 1. Onsite: distance <= 40 km -> 1, <= 120 km -> 0.5, else 0. Hybrid: <= 120 km -> 1, else 0.5.

**T, education stage (0 or 1).** 0 when the person is three or more tiers above the opportunity minimum
(over-qualified, e.g. a graduate for a Class-10 programme) when the minimum is above "none"; otherwise 1.

## Step 3. Grade
Total P = S + I + L + T (maximum 5).
- Grade 2: P >= 3.5 and L >= 0.5.
- Grade 1: P >= 2.0.
- Grade 0: otherwise.
Caps and zero rules:
- L = 0 (onsite and more than 120 km away) -> grade 0.
- S = 0 where the opportunity lists required skills (for a drive: no role the person could take) -> grade 0.
- For drives, a drive slot that is not in the person's free slots caps the grade at 1.

Amendment log: the two zero rules above were added after the hand review of 20 random labels (see JOURNAL) and before any
engine run. The first draft capped these cases at grade 1; four of the 20 reviewed labels were implausible under that draft.
