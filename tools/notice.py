#!/usr/bin/env python3
"""notice.py FILE...: prints the notices of C files, to put them at the top of their port.
notice.py --check FFMPEG_SOURCE: says which ported files lack a copyright line of a C file that their "Port of" line names, or name
a file under the GPL outside of packages/gpl. When the licence is the same, one notice with all copyright lines is enough."""

import os, re, sys


def notice(file):
    return re.match(r"\s*/\*.*?\*/", open(file, errors="replace").read(), re.S).group(0).strip()


def owners(text):
    return {" ".join(m.split()) for m in re.findall(r"(?:Copyright|\(c\) \d).*", text)}


def sources(text):
    """The C files of the first "Port of" sentence. A name without a directory is in the directory of the one before it."""
    found = re.search(r"^// (?:Port of|The texts are those of) (.*?)\(FFmpeg 9\.1\)", text, re.S | re.M)
    directory = ""
    for name in re.findall(r"[\w/-]+\.[ch]\b", found.group(1)) if found else []:
        directory = os.path.dirname(name) or directory
        yield f"{directory}/{os.path.basename(name)}"


def check(c):
    root, wrong = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")), 0
    for path, _, files in os.walk(os.path.join(root, "packages")):
        for file in sorted(f for f in files if f.endswith(".silk") and ".silk-cache" not in path):
            text = open(os.path.join(path, file)).read()
            place = os.path.relpath(os.path.join(path, file), root)
            for source in sources(text):
                if not os.path.exists(os.path.join(c, source)):
                    problems = [f"names {source}, which does not exist"]
                else:
                    original = notice(os.path.join(c, source))
                    problems = [f"lacks from {source}: {o}" for o in sorted(owners(original) - owners(text))]
                    if "GNU General Public" in original and not place.startswith("packages/gpl/"):
                        problems.append(f"comes from {source}, which is under the GPL")
                for p in problems:
                    print(f"{place} {p}")
                wrong += len(problems)
    sys.exit(1 if wrong else 0)


if sys.argv[1:2] == ["--check"]:
    check(sys.argv[2])
for name in sys.argv[1:]:
    print(notice(name) + "\n")
