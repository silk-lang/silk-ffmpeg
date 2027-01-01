#!/usr/bin/env python3
"""Makes packages/codecs/av1/src/itx_vectors.silk from itx_1d.silk: the same transforms on as many rows or columns at once as a vector has
numbers, for 8 bits a sample.

    av1_transforms.py && silk fmt packages/codecs/av1/src/itx_vectors.silk

A value is 16 bits wide (W) where it is an input or was clipped, which is so for each factor of a product, and else two vectors of 32 bits (D). So the
numbers are those of itx_1d.silk for all inputs of 16 bits. `(x >> s) + y` becomes `(x + (y << s)) >> s`, with a tap of its own for y.

`(x * k + (1 << (s - 1))) >> s` with |k| < 1 << s fits in 16 bits and is one rounded high product with k << (15 - s).
For each value it is known which sum of clipped values it is, and so how large it can get. Two that fit in 16 bits are added there.
A transform whose inputs are 0 from a half, quarter or eighth on is made of the same formulas with what is 0 (Z) left out.
Those of 32 and 64 numbers call that of half the size, so that there is only one copy of it. For that their even inputs stand first (PLACES).
"""
import ast, os, re

root = os.path.join(os.path.dirname(os.path.abspath(__file__)), "../..")
source = open(f"{root}/packages/codecs/av1/src/itx_1d.silk").read()
target = f"{root}/packages/codecs/av1/src/itx_vectors.silk"


ZERO = ("Z",)
# The names of the transforms whose inputs are 0 from a part of them on.
LEVELS = {1: "", 2: "Half", 4: "Quarter", 8: "Eighth"}
W16, W32 = "Vector<i16, W>", "Vector<i32, W>"
# Operations whose order of lanes is that of each half of a vector.
CALLS = {"LOW": "unpackLow<i16, W>", "HIGH": "unpackHigh<i16, W>", "PACK": "packWords<W>"}


class Maker:
    """The body of one function, with a new name for each value."""

    def __init__(self):
        self.lines, self.n, self.known, self.names = [], 0, {}, {}
        # value: ({clipped value: factor}, what rounding adds at most)
        self.sums = {}

    def sum_of(self, v):
        return self.sums.get(v, ({v: 1.0}, 0.0))

    def fits(self, v):
        of, more = self.sum_of(v)
        return sum(abs(f) for f in of.values()) * 32768 + more <= 32767

    def note(self, v, parts, more=0.0):
        """`v` is the sum of the values times factors in `parts`."""
        of = {}
        for p, k in parts:
            terms, error = self.sum_of(p)
            more += abs(k) * error
            for t, f in terms.items():
                of[t] = of.get(t, 0.0) + k * f
        self.sums[v] = (of, more)
        return v

    def narrow(self, v):
        """The same in 16 bits, where it fits."""
        if v[0] == "W":
            return v[1]
        return self.op("PACK", v[1], v[2], W16)

    def op(self, op, a, b, kind):
        key = (op, a, b, kind)
        if key not in self.known:
            self.n += 1
            v = f"v{self.n}"
            if op == "ROUNDED":
                self.lines.append(f"  const {v} = {a}.multiplyHighRounded({b})")
            elif op in CALLS:
                self.lines.append(f"  const {v} = {CALLS[op]}({a}, {b})")
            else:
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
        sign = self.op("SIMD_ASHR", v[1], self.const(f"{W16}.splat(15)", W16), W16)
        return tuple(self.cast(self.op(half, v[1], sign, W16), W32) for half in ("LOW", "HIGH"))

    def products(self, taps, add, shift):
        """`(sum of taps + add) >> shift`; `taps` are a factor and a W each."""
        taps = [t for t in taps if t[0]]
        if len(taps) == 1 and shift and add == 1 << (shift - 1) and abs(taps[0][0]) < 1 << shift:
            return ("W", self.op("ROUNDED", taps[0][1], self.const(f"{W16}.splat({taps[0][0] << (15 - shift)})", W16), W16))
        assert all(-32768 <= k <= 32767 for k, _ in taps), taps
        if len(taps) % 2:
            taps.append((add, self.const(f"{W16}.splat(1)", W16)))
            add = 0
        sums = []
        for (k, a), (m, b) in zip(taps[::2], taps[1::2]):
            if (("LOW", b, a, W16)) in self.known:
                k, a, m, b = m, b, k, a
            by = self.const(f"{W32}.splat({(k & 0xFFFF) | (m << 16)}).bitcast<i16>()", W16)
            sums.append([self.op("SIMD_MUL_ADD_PAIRS", self.op(half, a, b, W16), by, W32) for half in ("LOW", "HIGH")])
        out = []
        for part in range(2):
            v = sums[0][part]
            for s in sums[1:]:
                v = self.op("SIMD_ADD", v, s[part], W32)
            if add:
                v = self.op("SIMD_ADD", v, self.const(f"{W32}.splat({add})", W32), W32)
            if shift:
                v = self.op("SIMD_ASHR", v, self.const(f"{W32}.splat({shift})", W32), W32)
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
    terms = {k: v for k, v in terms.items() if v and not (isinstance(k, str) and m.names[k] == ZERO)}
    if not terms:
        return ZERO
    if len(terms) == 1:
        (k, f), = terms.items()
        if isinstance(k, str) and f == 1:
            return m.names[k]
        if isinstance(k, tuple) and k[0] == "clip":
            v = clip(m, dict(k[2]))
            if f == 1 or v == ZERO:
                return v
            assert f == -1
            zero = m.const(f"{W32}.splat(0)", W32)
            return m.note(("D", *(m.op("SIMD_SUB", zero, h, W32) for h in m.wide(v))), [(v, -1)])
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
        if v == ZERO:
            return v
        if v[0] == "W":
            # Not -32768, as the factor is less than 1.
            return m.note(("W", m.op("SIMD_SUB", m.const(f"{W16}.splat(0)", W16), v[1], W16)), [(v, -1)])
        zero = m.const(f"{W32}.splat(0)", W32)
        return m.note(("D", m.op("SIMD_SUB", zero, v[1], W32), m.op("SIMD_SUB", zero, v[2], W32)), [(v, -1)])
    raise ValueError(terms)


def shifted(m, inner, shift):
    add = inner.pop(None, 0)
    inner = {n: f for n, f in inner.items() if m.names[n] != ZERO}
    if not inner:
        assert add >> shift == 0
        return ZERO
    for n in inner:
        assert m.names[n][0] == "W", f"{n} is a factor and was not clipped"
    out = m.products([(f, m.names[n][1]) for n, f in inner.items()], add, shift)
    return m.note(out, [(m.names[n], f / (1 << shift)) for n, f in inner.items()], 1.0)


def clip(m, terms):
    (a, fa), (b, fb) = terms.items()
    assert fa == 1 and abs(fb) == 1
    x, y = m.names[a], m.names[b]
    if y == ZERO:
        return x if x[0] != "D" else ends(m, ("W", m.op("PACK", x[1], x[2], W16)), [(x, 1)])
    if x == ZERO:
        if fb == 1:
            return y if y[0] == "W" else ends(m, ("W", m.op("PACK", y[1], y[2], W16)), [(y, 1)])
        if y[0] == "W" or m.fits(y):
            zero = m.const(f"{W16}.splat(0)", W16)
            return ends(m, ("W", m.op("SIMD_SSUB_SATURATE", zero, m.narrow(y), W16)), [(y, -1)])
        zero = m.const(f"{W32}.splat(0)", W32)
        return ("W", m.op("PACK", *(m.op("SIMD_SUB", zero, h, W32) for h in y[1:]), W16))
    parts = [(x, 1), (y, fb)]
    if all(v[0] == "W" or m.fits(v) for v in (x, y)):
        return ends(m, ("W", m.op("SIMD_SADD_SATURATE" if fb == 1 else "SIMD_SSUB_SATURATE", m.narrow(x), m.narrow(y), W16)), parts)
    p, q = m.wide(x), m.wide(y)
    both = [m.op("SIMD_ADD" if fb == 1 else "SIMD_SUB", u, v, W32) for u, v in zip(p, q)]
    return ends(m, ("W", m.op("PACK", *both, W16)), parts)


def ends(m, v, parts):
    """A clipped value is still the sum of its parts when that fits, and else one of its own."""
    m.note(v, parts)
    if not m.fits(v):
        del m.sums[v]
    return v


def named(size, level):
    return f"dct{size}{LEVELS[min(level, 4) if size == 4 else level]}"


def make(name, level):
    """The function `name` of itx_1d.silk for inputs that are 0 from 1 / `level` of them on. Its `tx64` stands for a half."""
    isHalf = level > 1
    size = int(re.search(r"\d+", name)[0])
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
            assert g[2] == "tx64" or level > 1
            calls.append(f"  {named(int(g[1]), level)}<W>(c" + (")" if size >= 32 else ", 0, 2)" if size == 16 else ", base, stride << 1)"))
            continue
        g = re.match(r"(?:const|var) (\w+): i32 = c\[base \+ (\d+) \* (?:stride|inS)\]$", line)
        if g and g[1].startswith("in") and int(g[2]) * level >= size:
            m.names[g[1]] = ZERO
            continue
        if g:
            m.n += 1
            at = int(g[2])
            m.lines.append(f"  const v{m.n} = c[{places(size)[at] if at % 2 or size == 16 else at // 2}]" if size >= 16 and not isOdd else f"  const v{m.n} = c[base + {at} * stride]")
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
            m.lines.append("  putOf<i16, W>(c, @cast<usize>(@cast<isize>(first) + %s * step), packWords<W>(shiftOf<i32, W>(%s.add(round), by), shiftOf<i32, W>(%s.add(round), by)))" % (g[2], *m.wide(v)))
        else:
            assert v[0] == "W"
            m.lines.append(f"  putOf<i16, W>(c, {g[1]}, {v[1]})" if size >= 16 else f"  putOf<i16, W>(c, base + {g[1]} * stride, {v[1]})")
    if isOdd:
        return f"[[gnu::noinline]]\npub fn _adst{size}<W>(c: &mut [Vector<i16, W>], base: usize, stride: usize, first: usize, step: isize, round: Vector<i32, W>, by: u32) {{\n" + "\n".join(m.lines) + "\n}\n"
    calls = [c if size >= 32 else c.replace("  dct", "  _dct") for c in calls]
    if size >= 16:
        head = f"[[gnu::noinline]]\npub fn {named(size, level)}<W>(c: &mut [Vector<i16, W>]) {{\n"
    else:
        head = f"[[gnu::always_inline]]\npub fn _{named(size, level)}<W>(c: &mut [Vector<i16, W>], base: usize, stride: usize) {{\n"
    return head + "\n".join(calls + m.lines) + "\n}\n"


def places(n):
    """Where the inputs of a transform of `n` numbers stand."""
    if n <= 16:
        return list(range(n))
    half = places(n // 2)
    return [n // 2 + i // 2 if i % 2 else half[i // 2] for i in range(n)]


out = source[:source.index("\nimport ")].rstrip().replace("//!", "//")
out += """
// Generated by tools/tables/av1_transforms.py from itx_1d.silk.
//! The transforms of `itx_1d` for as many rows or columns at once as a vector has numbers, with 8 bits a sample. `c` has a vector for
//! each number of a row or column. The transforms that do not clip their results shift them here, before they become 16 bits: `(v + round) >> by`.
import av_core { packWords, putOf, shiftOf, unpackHigh, unpackLow }
import std.simd.vector { SIMD_ADD, SIMD_ASHR, SIMD_CAST, SIMD_MUL_ADD_PAIRS, SIMD_SADD_SATURATE, SIMD_SSUB_SATURATE, SIMD_SUB, Vector }

"""
out += "/// Where the inputs of a transform of up to 16, of 32 and of 64 numbers stand: the even ones are in front, for a transform of half the size.\n"
out += "pub const PLACES: [3][64]u8 = {\n" + "".join("  { " + ", ".join(map(str, p + list(range(len(p), 64)))) + " },\n" for p in map(places, (16, 32, 64))) + "}\n\n"
for size in (4, 8, 16, 32):
    for level in LEVELS:
        if (size, level) != (4, 8):
            out += make(f"inv_dct{size}_1d_internal_c", level) + "\n"
for level in (2, 4, 8):
    out += make("inv_dct64_1d_c", level) + "\n"
for size in (4, 8, 16):
    out += make(f"inv_adst{size}_1d_internal_c", 1) + "\n"
out = out.rstrip() + "\n"
open(target, "w").write(out)
