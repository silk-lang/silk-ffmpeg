#!/usr/bin/env python3
"""Run cases.json against any ffmpeg/ffprobe pair and compare with FFmpeg's references.

    run_cases.py --cases cases.json [cases-av1.json] --src FFMPEG_SRC --samples DIR --gen REF_BUILD_DIR
                 --ffmpeg "CMD" --ffprobe "CMD" [--seek CMD] [--select RE] [--tier T]
                 [--fast fast.json --coverage 0.9]
                 [--have FILE] [-j N] [--results out.jsonl] [--keep DIR]

CMD may hold several words ("node host.mjs ffmpeg.wasm"). --have names a file with
one implemented component per line; only cases whose 'requires' are all listed run.
"""

import argparse, collections, concurrent.futures, difflib, hashlib, json, os, re, shlex, shutil, subprocess, sys, tempfile, time

ap = argparse.ArgumentParser()
ap.add_argument("--cases", nargs="+", required=True)
ap.add_argument("--fast", help="fast.json from select_fast.py")
ap.add_argument("--coverage", type=float, default=0.9)
for o in ("src", "samples", "gen", "ffmpeg", "ffprobe"):
    ap.add_argument("--" + o, required=True)
ap.add_argument("--extra", default="refs-extra")
ap.add_argument("--seek")
ap.add_argument("--select", default="")
ap.add_argument("--tier", action="append")
ap.add_argument("--have")
ap.add_argument("-j", type=int, default=2)
ap.add_argument("--results")
ap.add_argument("--keep")
ap.add_argument("--timeout", type=float, default=600)
ap.add_argument("-v", action="store_true")
a = ap.parse_args()
A = os.path.abspath
roots = {"src": A(a.src), "samples": A(a.samples), "gen": A(a.gen), "extra": A(a.extra)}
tools = {"ffmpeg": shlex.split(a.ffmpeg), "ffprobe": shlex.split(a.ffprobe), "seek": shlex.split(a.seek or "")}
ENV = dict(os.environ, LC_ALL="C")


def fill(x, m):
    if isinstance(x, str):
        return re.sub(r"\{(src|samples|gen|extra|work)\}", lambda k: m[k[1]], x)
    if isinstance(x, list):
        return [fill(i, m) for i in x]
    if isinstance(x, dict):
        return {k: fill(i, m) for k, i in x.items()}
    return x


def util(name, *args, cwd):
    return subprocess.run(
        [f"{roots['gen']}/tests/{name}", *map(str, args)], cwd=cwd, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, env=ENV
    ).stdout


def run(case):
    work = os.path.join(a.keep, case["id"]) if a.keep else tempfile.mkdtemp(prefix="case-")
    m = dict(roots, work=A(work))
    t0 = time.monotonic()
    for d in {"tests/data/fate"} | {
        os.path.dirname(p)
        for s in case["steps"]
        for w in [*s.get("args", []), s.get("file", "")]
        for p in re.findall(r"(?:\{work\}/|^)(tests/[^\s|]+)", w)
    }:
        os.makedirs(f"{work}/{d}", exist_ok=True)
    out, err, code = b"", b"", 0
    try:
        for s in fill(case["steps"], m):
            op, path = s["op"], lambda k="file": os.path.join(work, s[k])
            if op in tools:
                if not tools[op]:
                    return "skip", f"no {op} tool", 0
                p = subprocess.run(
                    tools[op] + s["args"],
                    cwd=work,
                    env=ENV,
                    stdin=subprocess.DEVNULL,
                    stdout=subprocess.PIPE,
                    stderr=subprocess.PIPE,
                    timeout=a.timeout,
                )
                o = p.stdout
                err += p.stderr
                code = p.returncode
                if "lines" in s:
                    l = o.splitlines(True)
                    o = b"".join(l[: s["lines"][0]] + l[-s["lines"][1] :])
                if "to" in s:
                    open(path("to"), "wb").write(o)
                    o = b""
                if not s.get("quiet"):
                    out += s.get("prefix", "").encode() + o
                if code:
                    break
            elif op == "md5":
                h = hashlib.md5(open(path(), "rb").read()).hexdigest()
                out += (h if s.get("bare") else f"{h} *{s['file']}").encode() + b"\n"
            elif op == "size":
                out += f"{os.path.getsize(path())} {s['file']}\n".encode()
            elif op == "psnr":
                out += util("tiny_psnr", s["a"], s["b"], s["unit"], s["shift"], 0, cwd=work)
            elif op == "audiomatch":
                out += util("audiomatch", s["a"], s["b"], cwd=work)
            elif op == "copy":
                shutil.copyfile(s["from"], path())
            elif op == "patch":
                with open(path(), "r+b") as f:
                    f.seek(s["offset"])
                    f.write(bytes.fromhex(s["hex"]))
            elif op == "template":
                t = open(s["template"]).read()
                for k, v in s["replace"].items():
                    t = t.replace(k, v)
                open(path(), "w").write(t)
            else:
                return "error", f"unknown op {op}", 0
        ok, why = compare(fill(case["expect"], m), out, err, work)
        want = case.get("exit", 0)
        if want != "any" and not (code != 0 if want == "nonzero" else code == want):
            ok, why = False, f"exit status {code}, expected {want}\n" + err.decode("utf8", "replace")[-1500:]
        return ("pass" if ok else "fail"), why, time.monotonic() - t0
    except subprocess.TimeoutExpired:
        return "fail", "timeout", time.monotonic() - t0
    except OSError as e:
        return "fail", f"{e}\n" + err.decode("utf8", "replace")[-1500:], time.monotonic() - t0
    finally:
        if not a.keep:
            shutil.rmtree(work, ignore_errors=True)


def compare(e, out, err, work):
    if e["kind"] == "none":
        return True, ""
    if e["kind"] == "stderr-contains":
        return e["text"].encode() in err, "text not in stderr"
    if e["kind"] == "samples":
        f = work + "/out.raw"
        open(f, "wb").write(out)
        r = util("tiny_psnr", e["ref"], f, e["unit"], e["shift"], 0, cwd=work).decode()
        g = re.search(r"stddev:\s*([\d.]+) PSNR:\s*(\S+) MAXDIFF:\s*(\d+) bytes:\s*(\d+)/\s*(\d+)", r)
        if not g:
            return False, r or "tiny_psnr gave nothing"
        val = float(g[1] if e["metric"] == "stddev" else g[3])
        ok = abs(val - e["target"]) <= e["tolerance"] and abs(int(g[4]) - int(g[5])) <= e["size_tolerance"]
        return ok, r.strip()
    ref = open(e["ref"], "rb").read() if "ref" in e else e["text"].encode()
    if e.get("exact_space"):
        norm = lambda b: b.decode("latin-1").split("\n")
    else:
        norm = lambda b: [re.sub(r"[ \t\r\v\f]+", " ", l).rstrip() for l in b.decode("latin-1").split("\n")]  # diff -b
    x, y = norm(ref), norm(out)
    return x == y, "" if x == y else "\n".join(list(difflib.unified_diff(x, y, "expected", "actual", lineterm="", n=1))[:20])


have = set(open(a.have).read().split()) if a.have else None
fast = json.load(open(a.fast)) if a.fast else None
allowed = {p["id"] for p in fast["picks"] if p["cum_coverage"] - p["new_edges"] / fast["edges"] < a.coverage} if fast else None
cases = [
    c
    for f in a.cases
    for c in json.load(open(f))["cases"]
    if (allowed is None or c["id"] in allowed)
    and re.search(a.select, c["id"])
    and (not a.tier or c["tier"] in a.tier)
    and (have is None or set(c["requires"]) <= have)
]
if a.keep:
    a.keep = A(a.keep)
tally, res = collections.Counter(), open(a.results, "w") if a.results else None
with concurrent.futures.ThreadPoolExecutor(a.j) as ex:
    for c, (st, why, dt) in zip(cases, ex.map(run, cases)):
        tally[st] += 1
        if res:
            res.write(
                json.dumps({"id": c["id"], "status": st, "ms": round(dt * 1000), "why": why if st != "pass" else ""}) + "\n"
            )
            res.flush()
        if st != "pass" or a.v:
            print(f"{st.upper():5} {c['id']}" + (f"\n{why}" if st != "pass" else ""))
print(dict(tally))
sys.exit(1 if tally["fail"] or tally["error"] else 0)
