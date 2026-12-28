"""Rebuild the Content-Security-Policy in index.html.

Run this after editing any inline <script> in index.html, or the browser will
block the edited script:   python3 tools/update-csp.py
"""
import base64, hashlib, pathlib, re

page = pathlib.Path(__file__).resolve().parent.parent / "index.html"
html = page.read_bytes().decode("utf-8")
html = re.sub(r'<meta http-equiv="Content-Security-Policy"[^>]*>\r?\n', "", html)

hashes = []
for attributes, body in re.findall(r"<script\b([^>]*)>(.*?)</script>", html, re.S):
    if "src=" in attributes or "application/octet-stream" in attributes:
        continue
    text = body.replace("\r\n", "\n").encode("utf-8")  # browsers hash LF line endings
    hashes.append("'sha256-" + base64.b64encode(hashlib.sha256(text).digest()).decode() + "'")

policy = "; ".join([
    "default-src 'self'",
    "script-src 'self' blob: 'wasm-unsafe-eval' " + " ".join(hashes),
    "worker-src 'self' blob:",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob: https:",
    "font-src 'self' data: blob:",
    "media-src 'self' data: blob:",
    "connect-src 'self' data: blob:",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
])
tag = '<meta http-equiv="Content-Security-Policy" content="' + policy + '">'
newline = "\r\n" if "\r\n" in html else "\n"
html = html.replace('<meta charset="utf-8">', '<meta charset="utf-8">' + newline + tag, 1)
page.write_bytes(html.encode("utf-8"))
print("CSP updated with", len(hashes), "script hashes")
