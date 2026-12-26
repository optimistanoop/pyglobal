"""Record what real Python does, for test/python.test.js. Run: python test/generate.py"""
import contextlib, io, json, os, random, sys

here = os.path.dirname(os.path.abspath(__file__))

def outcome(fn):
    try:
        with contextlib.redirect_stdout(io.StringIO()):
            return repr(fn())
    except Exception as e:
        return f"!{type(e).__name__}: {e}"

cases = []
for line in open(os.path.join(here, "cases.txt"), encoding="utf-8"):
    line = line.rstrip("\n")
    if not line or line.startswith("#"):
        continue
    js, _, py = line.partition(" ### ")
    cases.append([js, outcome(lambda: eval(py or js))])

rnd = random.Random(20261226)
n = int(sys.argv[1]) if len(sys.argv) > 1 else 60
out = sys.argv[2] if len(sys.argv) > 2 else os.path.join(here, "expected.json")

def flt():
    k = rnd.random()
    if k < .3: return rnd.uniform(-1000, 1000)
    if k < .5: return rnd.randint(-10**6, 10**6) / 1000 + .0005   # near ties
    if k < .7: return rnd.randint(-999, 999) / 8 + 1 / 16            # exact ties
    return rnd.uniform(-10, 10) * 10.0 ** rnd.randint(-300, 290)
def whole():
    return rnd.choice([rnd.randint(-50, 50), rnd.randint(-10**9, 10**9), rnd.randint(-10**30, 10**30)])
def num(x):  # JS source for a number
    return f"({x}n)" if isinstance(x, int) and abs(x) >= 2**53 else f"({x!r})"
def spec(is_float):
    s = rnd.choice(["", "", "<", ">", "^", "=", "*>", "0=", "x^"]) + rnd.choice(["", "", "+", " ", "-"])
    s += rnd.choice(["", "", "", "#"]) + rnd.choice(["", "", "0"]) + rnd.choice(["", "", "12", "25"])
    s += rnd.choice(["", "", ",", "_"])
    if is_float: return s + rnd.choice(["", ".0", ".1", ".3", ".10", ".20"]) + rnd.choice(["", *"eEfFgG%"])
    return s + rnd.choice(["", *"bdoxX"])

for _ in range(n):
    x, y, a, b = flt(), flt(), whole(), whole()
    k = rnd.randint(-4, 6)
    fs, is_ = spec(True), spec(False)
    for js, fn in [
        (f"repr({num(x)})", lambda: repr(x)),
        (f"round({num(x)},{k})", lambda: round(x, k)),
        (f"round({num(x)})", lambda: round(x)),
        (f"round({num(a)},{-abs(k)})", lambda: round(a, -abs(k))),
        (f"divmod({num(x)},{num(y)})", lambda: divmod(x, y)),
        (f"divmod({num(a)},{num(b)})", lambda: divmod(a, b)),
        (f"hash({num(x)})", lambda: hash(x)),
        (f"hash({num(a)})", lambda: hash(a)),
        (f"hash(tuple([{num(a)},{num(x)}]))", lambda: hash((a, x))),
        (f"int({num(x)})", lambda: int(x)),
        (f"pow({num(a)},{abs(k)})", lambda: pow(a, abs(k))),
        (f"pow({num(a)},{abs(b)}n,{num(b)})", lambda: pow(a, abs(b), b)),
        (f"sum([{num(x)},{num(y)},{num(-x)}])", lambda: sum([x, y, -x])),
        (f"format({num(x)},'{fs}')", lambda: format(x, fs)),
        (f"format({num(a)},'{is_}')", lambda: format(a, is_)),
        (f"sorted([{num(x)},{num(a)},{num(y)},{num(b)}])", lambda: sorted([x, a, y, b])),
    ]:
        cases.append([js, outcome(fn)])

with open(out, "w", encoding="utf-8", newline="\n") as f:
    f.write('{"python": "%d.%d", "cases": [\n' % sys.version_info[:2])
    f.write(",\n".join(json.dumps(c, ensure_ascii=True) for c in cases))
    f.write("\n]}\n")
print(len(cases), "cases")
