'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const py = require('..');

const throws = (fn, name, re = /^/) => assert.throws(fn, (e) => e.name === name && re.test(e.message));
const capture = (fn) => {
  const { write } = process.stdout;
  let out = '';
  process.stdout.write = (s) => { out += s; return true; };
  try { fn(); } finally { process.stdout.write = write; }
  return out;
};

test('every CPython built-in is exported', () => {
  const names = `abs aiter all anext any ascii bin bool breakpoint bytearray bytes callable chr classmethod compile
    complex delattr dict dir divmod enumerate eval exec filter float format frozenset getattr globals hasattr hash help
    hex id input int isinstance issubclass iter len list locals map max memoryview min next object oct open ord pow print
    property range repr reversed round set setattr slice sorted staticmethod str sum super tuple type vars zip __import__`;
  const { docs } = require('../lib/docs');
  for (const n of names.trim().split(/\s+/)) {
    assert.strictEqual(typeof py[n], 'function', n);
    assert.ok(docs[n], `docs for ${n}`);
  }
});

test('1.x usage still works', () => {
  assert.deepStrictEqual([...py.range(5)], [0, 1, 2, 3, 4]);
  const r = py.range(5);
  assert.strictEqual(r[2], 2);
  assert.strictEqual(r.length, 5);
  assert.deepStrictEqual(r.map((x) => x * 2), [0, 2, 4, 6, 8]);
  assert.strictEqual(JSON.stringify(r), '[0,1,2,3,4]');
  assert.strictEqual(py.max(5, 7), 7);
});

test('range is lazy, and indexes like Python', () => {
  const r = py.range(0, 1e15, 2);
  assert.strictEqual(r[-1], 1e15 - 2);
  assert.ok(r.includes(1e14) && !r.includes(3) && !r.includes(2.5));
  assert.strictEqual(py.len(r), 5e14);
  assert.strictEqual(py.range(3)[3], undefined);
});

test('iterators are lazy, single-use and survive a break', () => {
  let calls = 0;
  const m = py.map((x) => { calls++; return x; }, py.range(1e9));
  assert.strictEqual(calls, 0);
  for (const x of m) if (x === 2) break;
  assert.strictEqual(py.next(m), 3);
  const gen = (function* g() { yield* [0, 1, 2, 3]; }());
  assert.ok(py.any(gen));
  assert.deepStrictEqual(py.list(gen), [2, 3]);
  assert.deepStrictEqual(py.list(gen), []);
  throws(() => py.next(gen), 'StopIteration');
  let n = 0;
  assert.deepStrictEqual(py.list(py.iter(() => n++, 3)), [0, 1, 2]);
});

test('tuples are immutable arrays', () => {
  const [i, v] = py.next(py.enumerate(['a']));
  assert.deepStrictEqual([i, v], [0, 'a']);
  const t = py.tuple([1, 2]);
  assert.ok(Array.isArray(t));
  assert.throws(() => t.push(3), TypeError);
  assert.deepStrictEqual(t.map((x) => x + 1), [2, 3]);
});

test('dicts and sets compare keys by value', () => {
  const d = py.dict([[py.tuple([1, 2]), 'x']]);
  assert.strictEqual(d.get(py.tuple([1, 2])), 'x');
  assert.strictEqual(d.get('nope'), null);
  assert.strictEqual(d.get('nope', 0), 0);
  d.set(1, 'one');
  assert.strictEqual(d.get(true), 'one');
  assert.ok(d.delete(1n) && !d.has(1));
  assert.strictEqual(py.repr([...d.items()]), "[((1, 2), 'x')]");
  assert.strictEqual(d.pop(py.tuple([1, 2])), 'x');
  throws(() => d.pop('q'), 'KeyError');
  const s = py.set([1, 2, 3]);
  assert.strictEqual(py.repr(s.intersection([2, 3, 4])), '{2, 3}');
  assert.strictEqual(py.repr(s.difference([1])), '{2, 3}');
  s.discard(9); s.remove(1);
  throws(() => s.remove(1), 'KeyError');
  assert.ok(s.issubset([2, 3, 4]));
  throws(() => py.frozenset([1]).add(2), 'AttributeError');
  const nan = NaN;
  assert.strictEqual(py.len(py.set([nan, nan])), 1);
});

test('objects with Python special methods', () => {
  class P {
    constructor(x) { this.x = x; }
    __eq__(o) { return o instanceof P && o.x === this.x; }
    __hash__() { return 1; }
    __lt__(o) { return this.x < o.x; }
    __repr__() { return `P(${this.x})`; }
    __len__() { return this.x; }
    __format__(s) { return `<${s}>`; }
  }
  assert.strictEqual(py.repr(py.set([new P(1), new P(1), new P(2)])), '{P(1), P(2)}');
  assert.strictEqual(py.repr(py.sorted([new P(2), new P(1)])), '[P(1), P(2)]');
  assert.strictEqual(py.bool(new P(0)), false);
  assert.strictEqual(py.format(new P(0), 'q'), '<q>');
  class Seq { __getitem__(i) { if (i > 2) throw new py.IndexError(); return i; } }
  assert.deepStrictEqual(py.list(new Seq()), [0, 1, 2]);
  class Count {
    constructor() { this.n = 0; }
    __iter__() { return this; }
    __next__() { if (this.n > 2) throw new py.StopIteration(); return this.n++; }
  }
  assert.deepStrictEqual(py.list(new Count()), [0, 1, 2]);
  assert.strictEqual(py.next(new Count()), 0);
});

test('attributes', () => {
  class A { constructor() { this.a = 1; } hi() { return this.a; } }
  const o = new A();
  assert.strictEqual(py.getattr(o, 'hi')(), 1);
  py.setattr(o, 'b', 2);
  assert.ok(py.hasattr(o, 'b'));
  assert.strictEqual(py.repr(py.vars(o)), "{'a': 1, 'b': 2}");
  py.delattr(o, 'b');
  throws(() => py.delattr(o, 'b'), 'AttributeError', /'A' object has no attribute 'b'/);
  throws(() => py.setattr(Object.freeze({ a: 1 }), 'a', 2), 'AttributeError');
  assert.deepStrictEqual(py.dir(o), ['a', 'constructor', 'hi']);
  const plain = {};
  py.setattr(plain, '__proto__', { polluted: 1 });
  assert.strictEqual(plain.polluted, undefined);
});

test('type(), property, classmethod, staticmethod and super', () => {
  assert.strictEqual(py.type(5), py.int);
  class A { hi() { return `A${this.v}`; } }
  assert.strictEqual(py.type(new A()), A);
  const B = py.type('B', [A], {
    __init__: (self, v) => { self.v = v; },
    hi: (self) => `B(${py.super(B, self).hi()})`,
    twice: py.property((self) => self.v * 2, (self, v) => { self.v = v / 2; }),
    make: py.classmethod((cls, v) => new cls(v)),
    plus: py.staticmethod((a, b) => a + b),
    kind: 'b',
  });
  const b = B.make(4);
  assert.strictEqual(b.hi(), 'B(A4)');
  assert.strictEqual(b.twice, 8);
  b.twice = 10;
  assert.strictEqual(b.v, 5);
  assert.strictEqual(B.plus(1, 2) + b.plus(1, 2), 6);
  assert.strictEqual(b.kind + B.kind, 'bb');
  assert.ok(py.isinstance(b, A) && py.issubclass(B, A) && py.isinstance(b, [String, B]));
  class C extends py.object { constructor() { super(); this.x = 1; } }
  Object.defineProperty(C.prototype, 'y', py.property((self) => self.x + 1));
  assert.strictEqual(new C().y, 2);
  assert.ok(py.isinstance(new C(), py.object));
  throws(() => py.super(), 'RuntimeError');
});

test('print, kwargs() and help', () => {
  assert.strictEqual(capture(() => py.print('a', [1, 'b'], null)), "a [1, 'b'] None\n");
  assert.strictEqual(capture(() => py.print(1, 2, { sep: '-', end: '' })), '1-2');
  assert.strictEqual(capture(() => py.print('x', { a: 1 })), "x {'a': 1}\n");
  assert.strictEqual(capture(() => py.print()), '\n');
  assert.match(capture(() => py.help(py.len)), /len\(s\)/);
  assert.match(capture(() => py.help('zip')), /strict/);
  assert.strictEqual(py.sorted([1, 2], py.kwargs({ reverse: true }))[0], 2);
  throws(() => py.sorted([1], py.kwargs({ nope: 1 })), 'TypeError', /unexpected keyword argument 'nope'/);
});

test('eval, exec, compile', () => {
  assert.strictEqual(py.eval('len([1, 2]) + x', { x: 3 }), 5);
  assert.strictEqual(py.eval('x', { x: 1 }, { x: 2 }), 2);
  const ns = py.dict();
  py.exec('var a = 1; b = a + 1; for (const i of range(3)) b += i', ns);
  assert.strictEqual(ns.get('b'), 5);
  assert.strictEqual(globalThis.b, undefined);
  const code = py.compile('n * 2', 'calc', 'eval');
  assert.strictEqual(py.eval(code, { n: 21 }), 42);
  throws(() => py.compile('1 +', 'f', 'eval'), 'SyntaxError');
  throws(() => py.eval('missing'), 'NameError', /name 'missing' is not defined/);
  throws(() => py.locals(), 'RuntimeError');
});

test('aiter and anext', async () => {
  const it = py.aiter((async function* g() { yield 1; }()));
  assert.strictEqual(await py.anext(it), 1);
  assert.strictEqual(await py.anext(it, 'end'), 'end');
  await assert.rejects(py.anext(it), (e) => e instanceof py.StopAsyncIteration);
  throws(() => py.aiter([]), 'TypeError');
});

test('memoryview shares memory', () => {
  const b = py.bytearray([1, 2, 3]);
  py.memoryview(b)[0] = 9;
  assert.strictEqual(b[0], 9);
});

test('open()', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pyglobal-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const p = path.join(dir, 'a.txt');
  let f = py.open(p, 'w');
  assert.strictEqual(f.write('héllo\nwörld\n'), 12);
  f.writelines(['x\n', 'y']);
  throws(() => f.read(), 'OSError', /not readable/);
  f.close();
  throws(() => f.write('a'), 'ValueError', /closed file/);
  f = py.open(p);
  assert.strictEqual(f.read(2), 'hé');
  const pos = f.tell();
  assert.strictEqual(f.readline(), 'llo\n');
  f.seek(pos);
  assert.deepStrictEqual(py.list(f), ['llo\n', 'wörld\n', 'x\n', 'y']);
  assert.strictEqual(f.read(), '');
  f.close();
  f = py.open(p, 'a'); f.write('!'); f.close();
  f = py.open(p, { mode: 'rb' });
  assert.strictEqual(py.type(f.read(1)), py.bytes);
  assert.ok(f.readline().decode().startsWith('éllo'));
  f.seek(-1, 2);
  assert.strictEqual(f.read().decode(), '!');
  f.close();
  fs.writeFileSync(p, 'a\r\nb\rc\n');
  f = py.open(p); assert.deepStrictEqual(f.readlines(), ['a\n', 'b\n', 'c\n']); f.close();
  f = py.open(p, 'r', { newline: '' }); assert.deepStrictEqual(f.readlines(), ['a\r\n', 'b\r', 'c\n']); f.close();
  f = py.open(p, 'r+'); f.read(2); f.close();
  f = py.open(p, 'w+', { newline: '\n' }); f.write('abc'); f.seek(1); f.write('X'); f.seek(0);
  assert.strictEqual(f.read(), 'aXc'); f.close();
  const buf = py.open(p, 'w');
  py.print('to', 'file', { file: buf });
  buf.close();
  assert.strictEqual(fs.readFileSync(p, 'utf8').trim(), 'to file');
  throws(() => py.open(path.join(dir, 'none')), 'FileNotFoundError', /^\[Errno 2\] No such file or directory: /);
  throws(() => py.open(p, 'x'), 'FileExistsError');
  throws(() => py.open(p, 'q'), 'ValueError', /invalid mode/);
  throws(() => py.open(p, 'rw'), 'ValueError', /exactly one/);
});

test('input()', () => {
  const code = `const py=require(${JSON.stringify(path.join(__dirname, '..'))});` +
    "py.print(py.repr(py.input('? ')), py.repr(py.input()));try{py.input()}catch(e){py.print(e.name)}";
  const r = spawnSync(process.execPath, ['-e', code], { input: 'héy\r\nyou', encoding: 'utf8' });
  assert.strictEqual(r.stdout, "? 'héy' 'you'\nEOFError\n");
});

test('named ES module imports', () => {
  const url = require('url').pathToFileURL(path.join(__dirname, '..', 'index.js')).href;
  const code = `import def, { range, eval as ev, super as sup, ValueError } from ${JSON.stringify(url)};` +
    "console.log([def.len(range(3)), ev('1+1'), typeof sup, new ValueError('x').name].join(' '))";
  const r = spawnSync(process.execPath, ['--input-type=module', '-e', code], { encoding: 'utf8' });
  assert.strictEqual(r.stdout.trim(), '3 2 function ValueError', r.stderr);
});
