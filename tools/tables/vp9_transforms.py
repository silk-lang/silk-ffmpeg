#!/usr/bin/env python3
"""Makes packages/codecs/vp9/src/transform_vectors.silk from transform.silk: the same transforms on as many rows or columns at once as a
vector has numbers of 16 bits, for 8 bits a sample.

    vp9_transforms.py && silk fmt packages/codecs/vp9/src/transform_vectors.silk

The scalar transforms have 32 bits for each value, these have 16 for all but the sums of products. Each value is a sum of the inputs with a factor
for each. So the largest factor, and how much the roundings can add, give the sum of all coefficients of a block for which no value of either pass
needs more than 16 bits: MOST_SUM. Both give the same numbers up to there.
"""
import ast, os, re

root = os.path.join(os.path.dirname(os.path.abspath(__file__)), "../..")
source = open(f"{root}/packages/codecs/vp9/src/transform.silk").read()
target = f"{root}/packages/codecs/vp9/src/transform_vectors.silk"


class Value:
    """Vectors, or None for 0: one of 16 bits, or two of 32 bits. `of` has the factor of each input, `off` is what roundings add at most."""

    def __init__(self, parts, of, off):
        self.parts, self.of, self.off = parts, of, off


class Maker:
    def __init__(self, inputs):
        self.inputs, self.lines, self.n, self.known, self.names = inputs, [], 0, {}, {}
        self.factor = self.factors = self.off = 0  # the largest ones of all values of 16 bits

    def line(self, key, *lines):
        if key not in self.known:
            self.n += 1
            self.lines += [l.replace("$", f"v{self.n}") for l in lines]
            self.known[key] = f"v{self.n}"
        return self.known[key]

    def op(self, op, a, b, kind):
        named = {"SIMD_INTERLEAVE_LOW": "unpackLow<i16, W>", "SIMD_INTERLEAVE_HIGH": "unpackHigh<i16, W>", "SIMD_NARROW_SIGNED": "packWords<W>"}.get(op)
        if named:
            return self.line((op, a, b, kind), f"  const $ = {named}({a}, {b})")
        return self.line((op, a, b, kind), f"  var $: {kind} = {{}}", f"  unsafe {{ @simd({op}, &mut $.data, &{a}.data, &{b}.data) }}")

    def const(self, text):
        return self.line(("const", text), f"  const $ = {text}")

    def word(self, v):
        """`v` as a value of 16 bits, which has to fit."""
        size = [abs(f) for f in v.of.values()]
        self.factor, self.factors, self.off = max([self.factor, *size]), max(self.factors, sum(size)), max(self.off, v.off)
        return v

    def sum(self, terms):
        """The sum of `(value, factor)` before a shift, with 32 bits; or with 16 if each factor is 1 or -1 and the values have 16."""
        of, off = {}, 0
        for v, f in terms:
            off += abs(f) * v.off
            for k, g in v.of.items():
                of[k] = of.get(k, 0) + f * g
        terms = [(v, f) for v, f in terms if v.parts]
        if not terms:
            return Value(None, of, off)
        terms.sort(key=lambda t: t[1] < 0)
        if all(abs(f) == 1 for _, f in terms) and len({len(v.parts) for v, _ in terms}) == 1:
            kind = "Vector<i16, W>" if len(terms[0][0].parts) == 1 else "Vector<i32, W>"
            parts = []
            for p in range(len(terms[0][0].parts)):
                total = None
                for v, f in terms:
                    if total is None:
                        total = v.parts[p] if f == 1 else self.op("SIMD_SUB", self.const("Vector<i16, W>.splat(0)" if kind == "Vector<i16, W>" else "Vector<i32, W>.splat(0)"), v.parts[p], kind)
                    else:
                        total = self.op("SIMD_ADD" if f == 1 else "SIMD_SUB", total, v.parts[p], kind)
                parts.append(total)
            return Value(parts, of, off)
        assert all(len(v.parts) == 1 for v, _ in terms)
        taps = [(v.parts[0], f) for v, f in terms]
        sums = [None, None]
        for i in range(0, len(taps), 2):
            (a, k), (b, m) = sorted(taps[i:i + 2]) if i + 1 < len(taps) else (taps[i], (self.const("Vector<i16, W>.splat(0)"), 0))
            by = self.const(f"Vector<i32, W>.splat({(k & 0xFFFF) | (m << 16)}).bitcast<i16>()")
            for p, half in enumerate(("LOW", "HIGH")):
                one = self.op("SIMD_MUL_ADD_PAIRS", self.op(f"SIMD_INTERLEAVE_{half}", a, b, "Vector<i16, W>"), by, "Vector<i32, W>")
                sums[p] = one if sums[p] is None else self.op("SIMD_ADD", sums[p], one, "Vector<i32, W>")
        return Value(sums, of, off)

    def shifted(self, terms, add, by):
        """`(sum + add) >> by` with 16 bits."""
        v = self.sum(terms)
        assert add == 1 << by - 1
        of, off = {k: f / (1 << by) for k, f in v.of.items()}, v.off / (1 << by) + 0.5
        if not v.parts:
            return Value(None, of, 0)
        assert len(v.parts) == 2
        parts = [self.op("SIMD_ASHR", self.op("SIMD_ADD", p, self.const(f"Vector<i32, W>.splat({add})"), "Vector<i32, W>"), self.const(f"Vector<i32, W>.splat({by})"), "Vector<i32, W>") for p in v.parts]
        return self.word(Value([self.op("SIMD_NARROW_SIGNED", *parts, "Vector<i16, W>")], of, off))

    def terms(self, e):
        """An expression as `{value: factor}`, with None for the constant."""
        if isinstance(e, ast.Constant):
            return {None: e.value}
        if isinstance(e, ast.Name):
            return {self.names[e.id]: 1}
        if isinstance(e, ast.UnaryOp):
            return {k: -f for k, f in self.terms(e.operand).items()}
        if isinstance(e.op, (ast.Add, ast.Sub)):
            out = dict(self.terms(e.left))
            for k, f in self.terms(e.right).items():
                out[k] = out.get(k, 0) + (f if isinstance(e.op, ast.Add) else -f)
            return out
        if isinstance(e.op, ast.Mult):
            n, other = (e.right, e.left) if isinstance(e.right, ast.Constant) else (e.left, e.right)
            return {k: f * n.value for k, f in self.terms(other).items()}
        assert isinstance(e.op, ast.RShift), ast.dump(e)
        inner = self.terms(e.left)
        add = inner.pop(None)
        return {self.shifted(list(inner.items()), add, e.right.value): 1}

    def value(self, text):
        terms = self.terms(ast.parse(text, mode="eval").body)
        if len(terms) == 1 and list(terms.values()) == [1]:
            return next(iter(terms))
        v = self.sum(list(terms.items()))
        return self.word(v) if v.parts and len(v.parts) == 1 else v


def make(kind, size, inputs):
    """The transform, for blocks where only the first `inputs` numbers of a row or column can be other than 0."""
    body = re.search(r"^pub fn _i" + kind + str(size) + r"<.*?\{\n(.*?)^\}\n", source, re.S | re.M).group(1)
    m = Maker(inputs)
    outs = []
    for line in body.strip().split("\n"):
        line = line.strip()
        g = re.match(r"const (x\d+) = @cast<I>\(b\[at(?: \+ (?:(\d+) \* )?stride)?\]\)$", line)
        if g:
            i = int(g[1][1:])
            assert i == (0 if "stride" not in line else int(g[2] or 1))
            part = None
            if i < inputs:
                m.n += 1
                m.lines.append(f"  const v{m.n} = _take<W>(r, base + {i})")
                part = [f"v{m.n}"]
            m.names[g[1]] = Value(part, {i: 1.0} if part else {}, 0)
            continue
        g = re.match(r"out\[to(?: \+ (\d+))?\] = @cast<C>\((.*)\)$", line)
        if g:
            outs.append((int(g[1] or 0), m.value(g[2]).parts[0]))
            continue
        g = re.match(r"(?:(?:const|var) )?(\w+) = (.*)$", line)
        m.names[g[1]] = m.value(g[2])
    assert sorted(i for i, _ in outs) == list(range(size))
    m.lines += [f"  _put<W>(r, base + {i}, {v})" for i, v in outs]
    name = f"{kind}{size}" + (f"of{inputs}" if inputs != size else "")
    return m, f"[[gnu::noinline]]\npub fn {name}<W>(r: &mut [Vector<i16, W>], base: usize) {{\n" + "\n".join(m.lines) + "\n}\n"


made = [make(*k) for k in (("dct", 4, 4), ("adst", 4, 4), ("dct", 8, 8), ("adst", 8, 8), ("dct", 16, 8), ("dct", 16, 16), ("adst", 16, 16),
                           ("dct", 32, 8), ("dct", 32, 16), ("dct", 32, 32))]
factor, factors, off = (max(getattr(m, k) for m, _ in made) for k in ("factor", "factors", "off"))
# A value of the second pass, and 32 for the last rounding: factor * factor * sum + factors * off + off + 32 < 32768
most = int((32767 - 32 - off - factors * off) / (factor * factor))
out = source[:source.index("\n// Port of")].rstrip() + f"""

// Generated by tools/tables/vp9_transforms.py from transform.silk.
//! The transforms of `transform` for 8 or 16 rows or columns at once with 8 bits a sample: `r` has a vector for each number of a row or column from
//! `base` on. In `dct32of8` all but the first 8 are 0.
import av_core {{ packWords, put, putOf, take, unpackHigh, unpackLow }}
import std.simd.vector {{ SIMD_ADD, SIMD_ASHR, SIMD_MUL_ADD_PAIRS, SIMD_SUB, Vector }}

/// Up to this sum of all coefficients of a block, without their signs, no number in either pass needs more than 16 bits: a coefficient adds at most
/// {factor:.4f} times itself to a number of a pass, and the roundings at most {off:.2f}.
pub const MOST_SUM: u32 = {most}

/// `r[i]`. For Direct the short vectors have functions of their own.
[[gnu::always_inline]]
pub fn _take<W>(r: &[Vector<i16, W>], i: usize) -> Vector<i16, W> {{
  static if (Type.same<W, u128>()) {{ return take<i16>(r, i) }}
  else {{ return r[i] }}
}}
[[gnu::always_inline]]
pub fn _put<W>(r: &mut [Vector<i16, W>], i: usize, v: Vector<i16, W>) {{
  static if (Type.same<W, u128>()) {{ put<i16>(r, i, v) }}
  else {{ putOf<i16, W>(r, i, v) }}
}}

""" + "\n".join(t for _, t in made)
open(target, "w").write(out)
print(factor, factors, off, most)
