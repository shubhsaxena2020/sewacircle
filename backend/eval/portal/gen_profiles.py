"""One-off writer for profiles.jsonl (kept so the set is reviewable as code). Not used by the harness."""
import json
C = {"Lucknow": (26.843, 80.907), "Kanpur Dehat": (26.437, 79.862), "Varanasi": (25.318, 82.974), "Gorakhpur": (26.760, 83.373),
     "Unnao": (26.547, 80.488), "Barabanki": (26.924, 81.184), "Sitapur": (27.567, 80.683), "Prayagraj": (25.435, 81.846),
     "Kanpur Nagar": (26.449, 80.331), "Deoria": (26.502, 83.779)}
SM, SU, SA, SnA, WE = "sat_morning", "sun_morning", "sat_afternoon", "sun_afternoon", "wed_evening"
P = [
 ("p01", 16, "Kanpur Dehat", "class10", True, [], ["environment"], [SU], ["helper"], []),
 ("p02", 17, "Lucknow", "class12", True, ["first aid", "communication", "team leadership"], ["health", "education"], [SM, SU], ["health worker"],
  [("Cleanliness drive", 6, ["teamwork"])]),
 ("p03", 18, "Varanasi", "class12", True, ["typing", "computer basics"], ["education"], [SA], ["data entry operator"], []),
 ("p04", 19, "Gorakhpur", "ug_student", True, ["python", "html", "css", "javascript", "git"], ["education"], [SM, SU, WE], ["web developer"], []),
 ("p05", 20, "Lucknow", "ug_student", True, ["python", "excel", "testing", "communication"], ["education"], [SU, SA], ["software tester"], []),
 ("p06", 23, "Kanpur Nagar", "graduate", True, ["tally", "ms excel", "accounting", "gst", "typing", "communication"], [], [SA], ["accounts executive"], []),
 ("p07", 22, "Varanasi", "class10", True, ["electrical wiring", "soldering", "driving"], [], [SU, SnA], ["electrician"], []),
 ("p08", 24, "Lucknow", "graduate", True, ["teaching", "english", "hindi", "public speaking", "team leadership"], ["education"], [SM, SU, SA], ["teacher"],
  [("Evening literacy class", 14, ["teaching", "hindi"])]),
 ("p09", 27, "Unnao", "graduate", True, ["community mobilisation", "report writing", "hindi", "awadhi"], ["health", "education"], [SM, SU], ["field officer"],
  [("Health awareness camp", 10, ["community mobilisation", "report writing"])]),
 ("p10", 18, "Gorakhpur", "class12", True, [], [], [], [], []),
 ("p11", 25, "Prayagraj", "graduate", True, ["data analysis", "python", "sql", "ms excel", "pandas"], [], [SU], ["data analyst"], []),
 ("p12", 17, "Varanasi", "class12", True, ["canva", "social media", "photography"], ["education", "environment"], [SA, SnA], ["graphic designer"], []),
 ("p13", 28, "Lucknow", "graduate", True, ["project management", "communication", "event coordination", "fundraising"], ["education", "environment"], [SM, SU],
  ["programme manager"], [("Block sports day", 5, ["event coordination"])]),
 ("p14", 19, "Kanpur Dehat", "ug_student", True, ["html", "css", "content writing", "canva"], ["environment"], [WE, SM], ["content writer"], []),
 ("p15", 20, "Lucknow", "ug_student", False, ["ms word", "computer basics", "english"], ["education"], [SU], ["office assistant"], []),
 ("p16", 16, "Gorakhpur", "class10", True, ["sports coaching"], ["sports"], [SM], ["sports coach"], []),
 ("p17", 15, "Varanasi", "class10", True, ["drawing"], ["education"], [SA], [], []),
 ("p18", 25, "Gorakhpur", "graduate", True, ["first aid", "health education", "nursing basics", "hygiene promotion"], ["health"], [SM, SU, SA], ["community health worker"],
  [("Health awareness camp", 3, ["health education"])]),
 ("p19", 22, "Varanasi", "ug_student", True, ["hindi", "bhojpuri", "teaching", "ms word"], ["education"], [SA, SU], ["teacher"], []),
 ("p20", 18, "Kanpur Dehat", "class12", True, [], ["environment", "elderly_care"], [SM, SU], [], [("Cleanliness drive", 8, ["teamwork"])]),
 ("p21", 26, "Lucknow", "graduate", True, ["counselling", "documentation", "event coordination", "hindi", "english", "team leadership", "community mobilisation"],
  ["health", "education", "elderly_care"], [SM, SU, SA], ["social worker"], [("Elderly care visits", 16, ["counselling", "documentation"])]),
 ("p22", 23, "Barabanki", "graduate", True, ["photography", "video editing", "social media", "canva", "digital marketing", "english"], ["environment"], [SU, SA],
  ["social media manager"], []),
 ("p23", 16, "Sitapur", "class10", True, ["computer basics", "typing"], ["education"], [SnA], ["computer operator"], []),
 ("p24", 18, "Deoria", "class12", True, ["driving", "logistics", "has vehicle"], ["food", "disaster_relief"], [SM, SU], ["driver"], []),
]
with open("profiles.jsonl", "w", encoding="utf-8") as f:
    for (pid, age, d, edu, up, sk, it, sl, tr, ver) in P:
        lat, lon = C[d]
        f.write(json.dumps({"youth_id": pid, "age": age, "district": d, "lat": lat, "lon": lon, "education": edu, "domicile_up": up,
                            "skills": sk, "interests": it, "slots": sl, "target_roles": tr,
                            "verified": [{"title": t, "hours": h, "skills": s} for t, h, s in ver]}, ensure_ascii=False) + "\n")
json.dump({"dev": [f"p{i:02d}" for i in range(1, 25) if f"p{i:02d}" not in {"p04", "p07", "p11", "p13", "p17", "p19", "p22", "p24"}],
           "blind": ["p04", "p07", "p11", "p13", "p17", "p19", "p22", "p24"],
           "note": "Fixed before any run or tuning. BLIND is never used to choose a parameter."}, open("splits.json", "w"), indent=1)
