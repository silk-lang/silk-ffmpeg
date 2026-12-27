#!/usr/bin/env python3
"""Crawl the FATE suite HTTPS mirror into an index: path, bytes (rounded as listed), date.

Usage: suite_index.py OUT.tsv [BASE_URL]
Apache listings round sizes (54K, 1.2M); fetch_samples.py records exact sizes.
"""

import html, re, subprocess, sys, urllib.parse

BASE = sys.argv[2] if len(sys.argv) > 2 else "https://fate-suite.ffmpeg.org/"
ROW = re.compile(r'alt="\[(.{3})\]"> <a href="([^"]+)">.*?</a>\s+(\d{4}-\d\d-\d\d \d\d:\d\d)\s+(\S+)')
MULT = {"K": 1024, "M": 1024**2, "G": 1024**3}


def size(s):
    if s == "-":
        return 0
    return int(float(s[:-1]) * MULT[s[-1]]) if s[-1] in MULT else int(s)


def fetch_many(urls):
    """Return {url: body}; curl reuses connections and handles the proxy."""
    mark = "@@URL@@"
    cfg = "".join(f'url = "{u}"\n' for u in urls)
    out = subprocess.run(
        [
            "curl",
            "-sS",
            "--fail",
            "--retry",
            "4",
            "--retry-all-errors",
            "-m",
            "600",
            "-w",
            f"\n{mark}%{{http_code}} %{{url}}\n",
            "-K",
            "-",
        ],
        input=cfg.encode(),
        stdout=subprocess.PIPE,
        check=True,
    ).stdout.decode("latin-1")
    res, body = {}, []
    for line in out.split("\n"):
        if line.startswith(mark):
            code, url = line[len(mark) :].split(" ", 1)
            if code != "200":
                raise SystemExit(f"{code} {url}")
            res[url] = "\n".join(body)
            body = []
        else:
            body.append(line)
    return res


files, level = [], [""]
while level:
    urls = {BASE + d: d for d in level}
    pages = fetch_many(list(urls))
    if len(pages) != len(urls):
        raise SystemExit(f"got {len(pages)} of {len(urls)} listings")
    nxt = []
    for u, page in pages.items():
        for kind, href, date, sz in ROW.findall(page):
            if href.startswith(("?", "/")):
                continue
            path = urls[u] + html.unescape(href)
            if kind == "DIR":
                nxt.append(path)
            else:
                files.append((urllib.parse.unquote(path), size(sz), date))
    level = nxt
files.sort()
with open(sys.argv[1], "w") as f:
    for p, s, d in files:
        f.write(f"{p}\t{s}\t{d}\n")
print(f"{len(files)} files, {sum(s for _, s, _ in files)/1024**3:.2f} GiB (rounded listing sizes)")
