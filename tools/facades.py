#!/usr/bin/env python3
"""Compiles every module that a package gives to others.

Silk does not look into a module of a library until a program names something of it. A package that no program uses yet can have errors in
it, and neither `silk build` nor `silk test` says so. TODO(silk unused_module): drop this when they do.

    python3 -I tools/facades.py [NAME...]        for example av_dsp; all packages without a name
"""
import os, pathlib, re, subprocess, sys, tempfile

ROOT = pathlib.Path(__file__).resolve().parent.parent
NAMES = re.compile(r'^pub import (\w+)(?: \{([^}]*)\})?$', re.M)


def main():
    members = dict(re.findall(r'^(\w+) = "(packages/[^"]+)"$', (ROOT / 'silk.work.toml').read_text(), re.M))
    wrong = [n for n in sys.argv[1:] if n not in members]
    if wrong:
        sys.exit('no such package: ' + ', '.join(wrong))
    done = failed = 0
    with tempfile.TemporaryDirectory() as t:
        d = pathlib.Path(t)
        (d / 'src').mkdir()
        # `apps/web` uses all of `av_wasm`, which does not link for another target.
        for name in sys.argv[1:] or [n for n in members if n != 'av_wasm']:
            facade = ROOT / members[name] / 'src/lib.silk'
            names = [n.strip() for m in NAMES.findall(facade.read_text()) for n in m[1].split(',') if n.strip()] if facade.exists() else []
            if not names:
                continue
            (d / 'silk.toml').write_text(f'[package]\nname = "facade"\n\n[dependencies]\n{name} = {{ path = "{os.path.relpath(ROOT / members[name], d)}" }}\n')
            (d / 'src/main.silk').write_text(f'import {name} {{ {", ".join(names)} }}\nfn main() -> i32 {{ return 0 }}\n')
            r = subprocess.run(['silk', 'build'], cwd=d, capture_output=True, text=True)
            done += 1
            if r.returncode != 0:
                failed += 1
                print(f'{name}:\n{r.stdout}{r.stderr}')
    print(f'{done} packages, {failed} with errors')
    return failed != 0


if __name__ == '__main__':
    sys.exit(main())
