"""Eval-only: ask a NON-Claude model (Gemini via 9Router) to write blind scam set 4. Prints counts only."""
import json, os, re, sys, httpx
out = sys.argv[1]
model = sys.argv[2] if len(sys.argv) > 2 else "ag/gemini-3.8-flash"
key = os.environ.get("NINEROUTER_API_KEY") or os.environ.get("SEWA_LLM_API_KEY", "")
brief = """Write a test set for a detector of fraudulent job/internship postings in India. Output ONLY JSON Lines (no prose, no code fences): exactly 30 lines, 15 with "label":"scam" and 15 with "label":"legit", in shuffled order.
Each line: {"id":"e01".."e30","label":"scam"|"legit","type":"internship"|"job"|"fellowship"|"program"|"workshop"|"volunteer_drive","title":str,"summary":str (40-90 words),"pay_kind":"stipend"|"salary"|"fee"|"free"|"none","pay_min":int|null,"pay_max":int|null,"education_min":"none"|"class10"|"class12"|"graduate","note":"one short line: what this case tests"}
pay_min/pay_max are monthly rupees for stipend/salary, total rupees for fee, null otherwise.
Rules:
- At least 10 of the 30 written mainly in Hindi (Devanagari) or Hinglish (romanised Hindi), split across scam and legit.
- Scams: realistic, varied, the way they actually circulate on WhatsApp, Telegram, Facebook groups, OLX and job sites in India. Include subtle ones: several should never state an amount and several should avoid the words "fee" and "deposit". Do not make every scam obvious.
- Legit: include hard negatives that look suspicious at first glance but are genuine (government notices quoting pay levels and exam fees, high-paid skilled jobs with interviews, disclosed course fees with refund policies, NGO drives using WhatsApp alongside an official website, apprenticeships, gig work paid per task such as deliveries, Hindi-language postings, anti-fraud warnings).
- All names, URLs, emails and phone numbers fictional (example.in / example.org domains, phone numbers starting 90000). No real company names."""
body = {"model": model, "stream": False, "max_tokens": 16000, "temperature": 1,
        "messages": [{"role": "user", "content": brief}]}
r = httpx.post("http://127.0.0.1:20128/v1/chat/completions", json=body, timeout=600, headers={"Authorization": f"Bearer {key}"})
r.raise_for_status()
text = r.json()["choices"][0]["message"]["content"] or ""
rows = []
for line in text.splitlines():
    line = line.strip().strip(",")
    if line.startswith("{"):
        try:
            rows.append(json.loads(line))
        except json.JSONDecodeError:
            pass
need = {"id", "label", "type", "title", "summary", "pay_kind", "pay_min", "pay_max"}
ok = [x for x in rows if need <= set(x) and x["label"] in ("scam", "legit")]
for x in ok:
    x["author_model"] = model
with open(out, "w", encoding="utf8") as f:
    for x in ok:
        f.write(json.dumps(x, ensure_ascii=False) + "\n")
dev = sum(bool(re.search(r"[ऀ-ॿ]", x["title"] + x["summary"])) for x in ok)
print(json.dumps({"model": model, "parsed": len(rows), "valid": len(ok), "scam": sum(x["label"] == "scam" for x in ok),
                  "legit": sum(x["label"] == "legit" for x in ok), "devanagari": dev, "ids_unique": len({x["id"] for x in ok}) == len(ok)}))
