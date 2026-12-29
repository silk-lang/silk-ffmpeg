#!/usr/bin/env python3
"""Makes packages/codecs/av1/src/itx_vectors.silk from itx_1d.silk: the same transforms on 8 rows or columns at once, for 8 bits a sample.

    av1_transforms.py && silk fmt packages/codecs/av1/src/itx_vectors.silk

A value is 16 bits wide (W) where it is an input or was clipped, which is so for each factor of a product, and else two vectors of 32 bits (D). So the
numbers are those of itx_1d.silk for all inputs of 16 bits. `(x >> s) + y` becomes `(x + (y << s)) >> s`, with a tap of its own for y.
"""
import ast, os, re

root = os.path.join(os.path.dirname(os.path.abspath(__file__)), "../..")
source = open(f"{root}/packages/codecs/av1/src/itx_1d.silk").read()
target = f"{root}/packages/codecs/av1/src/itx_vectors.silk"


class Maker:
    """The body of one function, with a new name for each value."""

    def __init__(self):
        self.lines, self.n, self.known, self.names = [], 0, {}, {}

    def op(self, op, a, b, kind):
        key = (op, a, b, kind)
        if key not in self.known:
            self.n += 1
            v = f"v{self.n}"
            self.lines.append(f"  var {v}: {kind} = {{}}")
            self.lines.append(f"  unsafe {{ @simd({op}, &mut {v}.data, &{a}.data, &{b}.data) }}")
            self.known[key] = v
        return self.known[key]

    def const(self, text, kind):
        key = ("const", text, kind)
        if key not in self.known:
            self.n += 1
            self.lines.append(f"  const v{self.n} = {text}")
            self.known[key] = f"v{self.n}"
        return self.known[key]

    def cast(self, v, to):
        key = ("cast", v, to)
        if key not in self.known:
            self.n += 1
            self.lines.append(f"  var v{self.n}: {to} = {{}}")
            self.lines.append(f"  unsafe {{ @simd(SIMD_CAST, &mut v{self.n}.data, &{v}.data, &{v}.data) }}")
            self.known[key] = f"v{self.n}"
        return self.known[key]

    def wide(self, v):
        """The two halves of a value with 32 bits."""
        if v[0] == "D":
            return v[1], v[2]
        sign = self.op("SIMD_ASHR", v[1], self.const("I16x8.splat(15)", "I16x8"), "I16x8")
        return tuple(self.cast(self.op(f"SIMD_INTERLEAVE_{half}", v[1], sign, "I16x8"), "I32x4") for half in ("LOW", "HIGH"))

    def products(self, taps, add, shift):
        """`(sum of taps + add) >> shift`; `taps` are a factor and a W each."""
        taps = [t for t in taps if t[0]]
        assert all(-32768 <= k <= 32767 for k, _ in taps), taps
        if len(taps) % 2:
            taps.append((add, self.const("I16x8.splat(1)", "I16x8")))
            add = 0
        sums = []
        for (k, a), (m, b) in zip(taps[::2], taps[1::2]):
            if (("SIMD_INTERLEAVE_LOW", b, a, "I16x8")) in self.known:
                k, a, m, b = m, b, k, a
            by = self.const(f"I32x4.splat({(k & 0xFFFF) | (m << 16)}).bitcast<i16>()", "I16x8")
            sums.append([self.op("SIMD_MUL_ADD_PAIRS", self.op(f"SIMD_INTERLEAVE_{half}", a, b, "I16x8"), by, "I32x4") for half in ("LOW", "HIGH")])
        out = []
        for part in range(2):
            v = sums[0][part]
            for s in sums[1:]:
                v = self.op("SIMD_ADD", v, s[part], "I32x4")
            if add:
                v = self.op("SIMD_ADD", v, self.const(f"I32x4.splat({add})", "I32x4"), "I32x4")
            if shift:
                v = self.op("SIMD_ASHR", v, self.const(f"I32x4.splat({shift})", "I32x4"), "I32x4")
            out.append(v)
        return ("D", *out)


def number(e):
    try:
        return eval(compile(ast.Expression(e), "", "eval"), {"__builtins__": {}})
    except NameError:
        return None


def linear(e):
    """A sum as {name or shifted expression: factor}, with None for the constant."""
    n = number(e)
    if n is not None:
        return {None: n}
    if isinstance(e, ast.Name):
        return {e.id: 1}
    if isinstance(e, ast.UnaryOp) and isinstance(e.op, ast.USub):
        return {k: -v for k, v in linear(e.operand).items()}
    if isinstance(e, ast.BinOp):
        if isinstance(e.op, (ast.Add, ast.Sub)):
            out = dict(linear(e.left))
            for k, v in linear(e.right).items():
                out[k] = out.get(k, 0) + (v if isinstance(e.op, ast.Add) else -v)
            return out
        if isinstance(e.op, ast.Mult):
            for a, b in ((e.left, e.right), (e.right, e.left)):
                n = number(a)
                if n is not None:
                    return {k: v * n for k, v in linear(b).items()}
        if isinstance(e.op, ast.RShift):
            return {("shift", ast.dump(e), number(e.right), tuple(linear(e.left).items())): 1}
    if isinstance(e, ast.Call):
        return {("clip", ast.dump(e), tuple(linear(e.args[0]).items())): 1}
    raise ValueError(ast.dump(e))


def value(m, terms):
    """The value of a sum: W or D."""
    terms = {k: v for k, v in terms.items() if v}
    if len(terms) == 1:
        (k, f), = terms.items()
        if isinstance(k, str) and f == 1:
            return m.names[k]
        if isinstance(k, tuple) and k[0] == "clip":
            v = clip(m, dict(k[2]))
            if f == 1:
                return v
            assert f == -1
            zero = m.const("I32x4.splat(0)", "I32x4")
            return ("D", *(m.op("SIMD_SUB", zero, h, "I32x4") for h in m.wide(v)))
    shifts = [k for k in terms if isinstance(k, tuple) and k[0] == "shift"]
    if shifts:
        (k,) = shifts
        shift, inner = k[2], dict(k[3])
        v = None
        if terms[k] == 1:
            # What is added to it goes into the products.
            for n, f in terms.items():
                if n is not k:
                    inner[n] = inner.get(n, 0) + (f << shift)
            return shifted(m, inner, shift)
        assert terms[k] == -1 and len(terms) == 1
        v = shifted(m, inner, shift)
        zero = m.const("I32x4.splat(0)", "I32x4")
        return ("D", m.op("SIMD_SUB", zero, v[1], "I32x4"), m.op("SIMD_SUB", zero, v[2], "I32x4"))
    raise ValueError(terms)


def shifted(m, inner, shift):
    add = inner.pop(None, 0)
    for n in inner:
        assert m.names[n][0] == "W", f"{n} is a factor and was not clipped"
    return m.products([(f, m.names[n][1]) for n, f in inner.items()], add, shift)


def clip(m, terms):
    (a, fa), (b, fb) = terms.items()
    assert fa == 1 and abs(fb) == 1
    x, y = m.names[a], m.names[b]
    if x[0] == y[0] == "W":
        return ("W", m.op("SIMD_SADD_SATURATE" if fb == 1 else "SIMD_SSUB_SATURATE", x[1], y[1], "I16x8"))
    p, q = m.wide(x), m.wide(y)
    both = [m.op("SIMD_ADD" if fb == 1 else "SIMD_SUB", u, v, "I32x4") for u, v in zip(p, q)]
    return ("W", m.op("SIMD_NARROW_SIGNED", *both, "I16x8"))


def make(name, isHalf):
    """The function `name` of itx_1d.silk. `isHalf` is its `tx64`: the inputs of the second half are 0."""
    body = re.search(r"^fn " + name + r"\(.*?\)\s*\{\n(.*?)^\}\n", source, re.S | re.M).group(1)
    parts = re.split(r"^  if \(tx64\) \{\n(.*?)^  \} else \{\n(.*?)^  \}\n", body, flags=re.S | re.M)
    body = "".join(p for i, p in enumerate(parts) if i % 3 == 0 or i % 3 == (1 if isHalf else 2))
    isOdd = "adst" in name
    m = Maker()
    # A statement goes on in the next line while its brackets are open or its last character is an operator.
    text = re.sub(r"([-+])\n\s+", r"\1 ", body)
    calls = []
    for line in text.split("\n"):
        line = line.strip()
        if not line:
            continue
        g = re.match(r"inv_dct(\d+)_1d_internal_c\(c, base, stride << 1, min, max, (\w+)\)$", line)
        if g:
            half = isHalf if g[2] == "tx64" else g[2] == "true"
            calls.append(f"  dct{g[1]}{'Half' if half else ''}<T>(c, base, stride << 1)")
            continue
        g = re.match(r"(?:const|var) (\w+): i32 = c\[base \+ (\d+) \* (?:stride|inS)\]$", line)
        if g:
            m.n += 1
            m.lines.append(f"  const v{m.n} = c[base + {g[2]} * stride]")
            m.names[g[1]] = ("W", f"v{m.n}")
            continue
        g = re.match(r"(?:(?:const|var) )?(\w+)(?:: i32)? = (.*)$", line)
        if g:
            if g[2] != "0":
                m.names[g[1]] = value(m, linear(ast.parse(g[2], mode="eval").body))
            continue
        g = re.match(r"c\[(?:base \+ (\d+) \* stride|.*?\+ (\d+) \* outS\))\] = (.*)$", line)
        v = value(m, linear(ast.parse(g[3], mode="eval").body))
        if isOdd:
            m.lines.append("  c[@cast<usize>(@cast<isize>(first) + %s * step)] = _shifted(%s, %s, round, by)" % (g[2], *m.wide(v)))
        else:
            assert v[0] == "W"
            m.lines.append(f"  c[base + {g[1]} * stride] = {v[1]}")
    size = re.search(r"\d+", name)[0]
    if isOdd:
        return f"[[gnu::noinline]]\npub fn _adst{size}<T>(c: &mut [T], base: usize, stride: usize, first: usize, step: isize, round: I32x4, by: I32x4) {{\n" + "\n".join(m.lines) + "\n}\n"
    head = f"[[gnu::noinline]]\npub fn dct{size}{'Half' if isHalf else ''}<T>(c: &mut [T], base: usize, stride: usize) {{\n"
    return head + "\n".join(calls + m.lines) + "\n}\n"


out = source[:source.index("\nimport ")].rstrip().replace("//!", "//")
out += """
// Generated by tools/tables/av1_transforms.py from itx_1d.silk.
//! The transforms of `itx_1d` for 8 rows or columns at once with 8 bits a sample. `c` has a vector for each number of a row or column, and `T` is
//! always `I16x8`. The transforms that do not clip their results shift them here, before they become 16 bits: `(v + round) >> by`.
import av_core { I16x8, I32x4 }
import std.simd.vector {
  SIMD_ADD, SIMD_ASHR, SIMD_CAST, SIMD_INTERLEAVE_HIGH, SIMD_INTERLEAVE_LOW, SIMD_MUL_ADD_PAIRS, SIMD_NARROW_SIGNED, SIMD_SADD_SATURATE,
  SIMD_SSUB_SATURATE, SIMD_SUB
}

[[gnu::always_inline]]
pub fn _shifted<V>(low: Vector<i32, V>, high: Vector<i32, V>, round: Vector<i32, V>, by: Vector<i32, V>) -> Vector<i16, V> {
  const a = low.add(round)
  const b = high.add(round)
  var x: Vector<i32, V> = {}
  var y: Vector<i32, V> = {}
  unsafe {
    @simd(SIMD_ASHR, &mut x.data, &a.data, &by.data)
    @simd(SIMD_ASHR, &mut y.data, &b.data, &by.data)
  }
  return x.narrowSaturate<i16>(y)
}

""".replace("SIMD_SUB\n}", "SIMD_SUB, Vector\n}")
for size in (4, 8, 16, 32):
    out += make(f"inv_dct{size}_1d_internal_c", False) + "\n" + make(f"inv_dct{size}_1d_internal_c", True) + "\n"
out += make("inv_dct64_1d_c", False) + "\n"
for size in (4, 8, 16):
    out += make(f"inv_adst{size}_1d_internal_c", False) + "\n"
out = out.rstrip() + "\n"
open(target, "w").write(out)
