"""Writes sample_resume_bca.pdf from sample_resume_bca.txt with no third-party library (raw PDF, Helvetica, one page).
Run: python make_sample_pdf.py   (deterministic). Text is extractable with pypdf."""
from pathlib import Path

here = Path(__file__).resolve().parent
lines = (here / "sample_resume_bca.txt").read_text(encoding="utf-8").splitlines()


def esc(s: str) -> str:
    return s.encode("latin-1", "replace").decode("latin-1").replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")


content = ["BT", "/F1 9 Tf", "11 TL", "40 800 Td"]
for ln in lines:
    content.append(f"({esc(ln)}) Tj T*")
content.append("ET")
stream = "\n".join(content).encode("latin-1")
objs = [b"<< /Type /Catalog /Pages 2 0 R >>", b"<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
        b"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
        b"<< /Length %d >>\nstream\n" % len(stream) + stream + b"\nendstream",
        b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>"]
out = bytearray(b"%PDF-1.4\n")
offs = []
for i, o in enumerate(objs, 1):
    offs.append(len(out))
    out += b"%d 0 obj\n" % i + o + b"\nendobj\n"
x = len(out)
out += b"xref\n0 %d\n0000000000 65535 f \n" % (len(objs) + 1)
for o in offs:
    out += b"%010d 00000 n \n" % o
out += b"trailer\n<< /Size %d /Root 1 0 R >>\nstartxref\n%d\n%%%%EOF\n" % (len(objs) + 1, x)
(here / "sample_resume_bca.pdf").write_bytes(bytes(out))
print("wrote", len(out), "bytes")
