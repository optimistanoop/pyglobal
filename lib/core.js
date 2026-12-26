'use strict';
// Type model, iteration, equality, ordering, hashing and repr().
const E = require('./errors');
const { TypeError, ValueError, OverflowError, StopIteration, IndexError, AttributeError, KeyError } = E;

const INSPECT = Symbol.for('nodejs.util.inspect.custom');
const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const isNone = (x) => x === null || x === undefined;
const isObj = (x) => (typeof x === 'object' && x !== null) || typeof x === 'function';
const isPlain = (x) => {
  if (typeof x !== 'object' || x === null) return false;
  const p = Object.getPrototypeOf(x);
  return p === null || p === Object.prototype;
};
const isDict = (x) => x instanceof Map || isPlain(x);
const dunder = (x, name) => (isObj(x) && typeof x[name] === 'function' ? x[name] : undefined);

// ---- numbers ---------------------------------------------------------------
// int   = a safe-integer number, or a BigInt (used automatically past 2**53 - 1)
// float = every other number
const isInt = (x) => typeof x === 'bigint' || typeof x === 'boolean' || Number.isSafeInteger(x);
const isNum = (x) => typeof x === 'number' || typeof x === 'bigint' || typeof x === 'boolean';
const norm = (b) =>
  (b >= BigInt(Number.MIN_SAFE_INTEGER) && b <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(b) : b);
const unbool = (x) => (typeof x === 'boolean' ? Number(x) : x);

function toFloat(x) {
  const r = Number(x);
  if (typeof x === 'bigint' && !Number.isFinite(r)) throw new OverflowError('int too large to convert to float');
  return r;
}

/** operator.index(): an int (number or BigInt), or TypeError. */
function index(x) {
  if (isInt(x)) return typeof x === 'bigint' ? norm(x) : Number(x) + 0;
  const f = dunder(x, '__index__');
  if (f) return index(f.call(x));
  throw new TypeError(`'${typeName(x)}' object cannot be interpreted as an integer`);
}

/** Like index(), but must fit in a plain number. */
function smallIndex(x) {
  const i = index(x);
  if (typeof i === 'bigint') throw new OverflowError('Python int too large to convert to C ssize_t');
  return i;
}

function floatRepr(x) {
  if (Number.isNaN(x)) return 'nan';
  if (!Number.isFinite(x)) return x > 0 ? 'inf' : '-inf';
  if (x === 0) return Object.is(x, -0) ? '-0.0' : '0.0';
  const sign = x < 0 ? '-' : '';
  const [mant, e] = Math.abs(x).toExponential().split('e');
  const digits = mant.replace('.', '');
  const exp = Number(e);
  if (exp < -4 || exp >= 16) {
    const m = digits.length > 1 ? `${digits[0]}.${digits.slice(1)}` : digits;
    return `${sign}${m}e${exp < 0 ? '-' : '+'}${String(Math.abs(exp)).padStart(2, '0')}`;
  }
  if (exp < 0) return `${sign}0.${'0'.repeat(-exp - 1)}${digits}`;
  if (digits.length <= exp + 1) return `${sign}${digits.padEnd(exp + 1, '0')}.0`;
  return `${sign}${digits.slice(0, exp + 1)}.${digits.slice(exp + 1)}`;
}
const numRepr = (x) => (isInt(x) ? String(x === 0 ? 0 : x) : floatRepr(x));

// ---- container types -------------------------------------------------------
/** tuple: a frozen Array, so indexing, destructuring and spread all work. */
class PyTuple extends Array {
  static get [Symbol.species]() { return Array; }
  static make(items) {
    const t = new PyTuple();
    for (const v of items) t.push(v);
    return Object.freeze(t);
  }
}

// Python compares keys by value (1 == True, (1, 2) == (1, 2)), Map/Set do not.
// Each container keeps an index: canonical text of the key -> stored key(s).
const IDX = Symbol('index');
const initIndex = (o) => Object.defineProperty(o, IDX, { value: new Map(), configurable: true });

function keyOf(x) {
  switch (typeof x) {
    case 'string': return `s${x}`;
    case 'boolean': return `n${Number(x)}`;
    case 'bigint': return `n${x}`;
    case 'number': return `n${Number.isInteger(x) ? BigInt(x) : x}`;
    case 'undefined': return 'None';
    case 'symbol': return `y${id(x)}`;
  }
  if (x === null) return 'None';
  if (x instanceof PyTuple) return `t${JSON.stringify(Array.from(x, keyOf))}`;
  if (x instanceof PyFrozenSet) return `f${JSON.stringify([...x].map(keyOf).sort())}`;
  if (x instanceof PyBytes && !(x instanceof PyByteArray)) return `b${Array.from(x)}`;
  if (x instanceof PyComplex) return x.imag === 0 ? keyOf(x.real) : `c${x.real},${x.imag}`;
  if (x instanceof PyRange) return `r${hash(x)}`;
  if (unhashable(x)) throw new TypeError(`unhashable type: '${typeName(x)}'`);
  const h = dunder(x, '__hash__');
  return h ? `h${h.call(x)}` : `o${id(x)}`;
}
const unhashable = (x) =>
  (Array.isArray(x) && !(x instanceof PyTuple)) || isDict(x) || x instanceof PyByteArray ||
  (x instanceof Set && !(x instanceof PyFrozenSet)) || x instanceof PySlice;

function lookup(c, key) {
  const k = keyOf(key);
  const bucket = c[IDX].get(k);
  return { k, bucket, i: bucket ? bucket.findIndex((s) => s === key || eq(s, key) || (s !== s && key !== key)) : -1 };
}
function intern(c, key) {
  const { k, bucket, i } = lookup(c, key);
  if (i >= 0) return bucket[i];
  if (bucket) bucket.push(key); else c[IDX].set(k, [key]);
  return key;
}
function unintern(c, key) {
  const { k, bucket, i } = lookup(c, key);
  if (i < 0) return { found: false };
  const [stored] = bucket.splice(i, 1);
  if (!bucket.length) c[IDX].delete(k);
  return { found: true, stored };
}
function stored(c, key) {
  const { bucket, i } = lookup(c, key);
  return i < 0 ? { found: false } : { found: true, stored: bucket[i] };
}

/** dict: a Map whose keys compare the way Python's do. */
class PyDict extends Map {
  static get [Symbol.species]() { return Map; }
  constructor(pairs = []) {
    super();
    initIndex(this);
    for (const [k, v] of pairs) this.set(k, v);
  }
  set(k, v) { return super.set(intern(this, k), v); }
  has(k) { return stored(this, k).found; }
  get(k, dflt = null) {
    const s = stored(this, k);
    return s.found ? super.get(s.stored) : dflt;
  }
  delete(k) {
    const s = unintern(this, k);
    return s.found && super.delete(s.stored);
  }
  clear() { super.clear(); this[IDX].clear(); }
  items() { return new PyIterator('dict_items', pairIter(super.entries())); }
  pop(k, ...dflt) {
    if (this.has(k)) { const v = this.get(k); this.delete(k); return v; }
    if (dflt.length) return dflt[0];
    throw new KeyError(repr(k));
  }
  setdefault(k, v = null) { if (!this.has(k)) this.set(k, v); return this.get(k); }
  update(other, kw) {
    for (const [k, v] of dictPairs(other)) this.set(k, v);
    if (kw) for (const k of Object.keys(kw)) this.set(k, kw[k]);
  }
  copy() { return new PyDict(this.entries()); }
}
const pairIter = (it) => () => {
  const r = it.next();
  return r.done ? r : { value: PyTuple.make(r.value), done: false };
};

function* dictPairs(src) {
  if (src instanceof Map) { yield* src.entries(); return; }
  if (isPlain(src)) { yield* Object.entries(src); return; }
  let i = 0;
  for (const item of each(src)) {
    let pair;
    try { pair = [...each(item)]; } catch (e) {
      throw new TypeError(`cannot convert dictionary update sequence element #${i} to a sequence`);
    }
    if (pair.length !== 2) {
      throw new ValueError(`dictionary update sequence element #${i} has length ${pair.length}; 2 is required`);
    }
    yield pair;
    i++;
  }
}

class PySetBase extends Set {
  static get [Symbol.species]() { return Set; }
  constructor(items) {
    super();
    initIndex(this);
    if (!isNone(items)) for (const v of each(items)) super.add(intern(this, v));
  }
  has(v) { return stored(this, v).found; }
  copy() { return new this.constructor(this); }
  union(...others) {
    const all = [...this];
    for (const o of others) all.push(...each(o));
    return new this.constructor(all);
  }
  intersection(...others) {
    const sets = others.map((o) => new PySet(o));
    return new this.constructor([...this].filter((v) => sets.every((s) => s.has(v))));
  }
  difference(...others) {
    const sets = others.map((o) => new PySet(o));
    return new this.constructor([...this].filter((v) => !sets.some((s) => s.has(v))));
  }
  symmetric_difference(other) {
    const o = new PySet(other);
    return new this.constructor([...[...this].filter((v) => !o.has(v)), ...[...o].filter((v) => !this.has(v))]);
  }
  issubset(other) { const o = new PySet(other); return [...this].every((v) => o.has(v)); }
  issuperset(other) { return [...each(other)].every((v) => this.has(v)); }
  isdisjoint(other) { return ![...each(other)].some((v) => this.has(v)); }
}
class PySet extends PySetBase {
  add(v) { return super.add(intern(this, v)); }
  delete(v) { const s = unintern(this, v); return s.found && super.delete(s.stored); }
  clear() { super.clear(); this[IDX].clear(); }
  discard(v) { this.delete(v); }
  remove(v) { if (!this.delete(v)) throw new KeyError(repr(v)); }
  pop() {
    if (!this.size) throw new KeyError("'pop from an empty set'");
    const [v] = this;
    this.delete(v);
    return v;
  }
  update(...others) { for (const o of others) for (const v of [...each(o)]) this.add(v); }
}
class PyFrozenSet extends PySetBase {}
for (const m of ['add', 'delete', 'clear']) {
  Object.defineProperty(PyFrozenSet.prototype, m, {
    value() { throw new AttributeError(`'frozenset' object has no attribute '${m}'`); },
  });
}

/** bytes: a Uint8Array with Python's repr, decode() and hex(). */
class PyBytes extends Uint8Array {
  decode(encoding = 'utf-8', errors = 'strict') { return decode(this, encoding, errors); }
  hex() { return Array.from(this, (b) => b.toString(16).padStart(2, '0')).join(''); }
}
class PyByteArray extends PyBytes {}
/** memoryview: shares memory with the object it was made from. */
class PyMemoryView extends Uint8Array {
  tobytes() { return PyBytes.from(this); }
  tolist() { return Array.from(this); }
  get nbytes() { return this.byteLength; }
}

function encodingName(enc) {
  const n = String(enc).toLowerCase().replace(/[-_ ]/g, '');
  if (n === 'utf8') return 'utf-8';
  if (n === 'ascii' || n === 'usascii') return 'ascii';
  if (n === 'latin1' || n === 'iso88591') return 'latin-1';
  if (n === 'utf16le') return 'utf-16-le';
  throw new E.LookupError(`unknown encoding: ${enc}`);
}
function encode(s, encoding = 'utf-8', errors = 'strict') {
  const enc = encodingName(encoding);
  const out = [];
  let i = -1;
  for (const ch of s) {
    i++;
    const c = ch.codePointAt(0);
    const limit = enc === 'ascii' ? 0x80 : enc === 'latin-1' ? 0x100 : 0x110000;
    if (c >= limit || (limit === 0x110000 && c >= 0xd800 && c <= 0xdfff)) {
      if (errors === 'ignore') continue;
      if (errors === 'replace') { out.push(63); if (enc === 'utf-16-le') out.push(0); continue; }
      const why = limit === 0x110000 ? 'surrogates not allowed' : `ordinal not in range(${limit})`;
      throw new E.UnicodeEncodeError(`'${enc}' codec can't encode character ${repr(ch).replace(/^'(.*)'$/, (_, t) => (t.startsWith('\\') ? `'${t}'` : `'${asciiEscape(t)}'`))} in position ${i}: ${why}`);
    }
    if (enc === 'utf-8') {
      if (c < 0x80) out.push(c);
      else if (c < 0x800) out.push(0xc0 | (c >> 6), 0x80 | (c & 63));
      else if (c < 0x10000) out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
      else out.push(0xf0 | (c >> 18), 0x80 | ((c >> 12) & 63), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
    } else if (enc === 'utf-16-le') {
      for (let j = 0; j < ch.length; j++) { const u = ch.charCodeAt(j); out.push(u & 255, u >> 8); }
    } else out.push(c);
  }
  return Uint8Array.from(out);
}
function decode(b, encoding = 'utf-8', errors = 'strict') {
  const enc = encodingName(encoding);
  if (enc === 'utf-8' || enc === 'utf-16-le') {
    try {
      const s = new TextDecoder(enc === 'utf-8' ? 'utf-8' : 'utf-16le', { fatal: errors === 'strict', ignoreBOM: true }).decode(b);
      return errors === 'ignore' ? s.replace(/\ufffd/g, '') : s;
    } catch (e) {
      throw new E.UnicodeDecodeError(`'${enc}' codec can't decode bytes: invalid data`);
    }
  }
  let s = '';
  b.forEach((c, i) => {
    if (enc === 'ascii' && c > 127) {
      if (errors === 'ignore') return;
      if (errors === 'replace') { s += '\ufffd'; return; }
      throw new E.UnicodeDecodeError(`'ascii' codec can't decode byte 0x${c.toString(16)} in position ${i}: ordinal not in range(128)`);
    }
    s += String.fromCharCode(c);
  });
  return s;
}

class PyComplex {
  constructor(real = 0, imag = 0) { this.real = real; this.imag = imag; Object.freeze(this); }
  conjugate() { return new PyComplex(this.real, -this.imag); }
  add(o) { o = toComplex(o); return new PyComplex(this.real + o.real, this.imag + o.imag); }
  sub(o) { o = toComplex(o); return new PyComplex(this.real - o.real, this.imag - o.imag); }
  mul(o) {
    o = toComplex(o);
    return new PyComplex(this.real * o.real - this.imag * o.imag, this.real * o.imag + this.imag * o.real);
  }
  div(o) {
    o = toComplex(o);
    if (o.real === 0 && o.imag === 0) throw new E.ZeroDivisionError('complex division by zero');
    // Smith's method, as CPython does it.
    if (Math.abs(o.real) >= Math.abs(o.imag)) {
      const r = o.imag / o.real, d = o.real + o.imag * r;
      return new PyComplex((this.real + this.imag * r) / d, (this.imag - this.real * r) / d);
    }
    const r = o.real / o.imag, d = o.real * r + o.imag;
    return new PyComplex((this.real * r + this.imag) / d, (this.imag * r - this.real) / d);
  }
}
const toComplex = (x) => (x instanceof PyComplex ? x : new PyComplex(toFloat(x), 0));

class PySlice {
  constructor(start, stop, step) { this.start = start; this.stop = stop; this.step = step; Object.freeze(this); }
  /** (start, stop, stride) for a sequence of the given length. */
  indices(length) {
    const n = smallIndex(length);
    if (n < 0) throw new ValueError('length should not be negative');
    const step = isNone(this.step) ? 1 : smallIndex(this.step);
    if (step === 0) throw new ValueError('slice step cannot be zero');
    const lo = step < 0 ? -1 : 0, hi = step < 0 ? n - 1 : n;
    const fix = (v, d) => {
      if (isNone(v)) return d;
      v = smallIndex(v);
      return v < 0 ? Math.max(v + n, lo) : Math.min(v, hi);
    };
    return PyTuple.make([fix(this.start, step < 0 ? hi : lo), fix(this.stop, step < 0 ? lo : hi), step]);
  }
  /** seq[start:stop:step], since JS has no slice syntax. */
  apply(seq) {
    const src = typeof seq === 'string' ? Array.from(seq) : seq;
    const [a, b, s] = this.indices(src.length);
    const out = [];
    for (let i = a; s > 0 ? i < b : i > b; i += s) out.push(src[i]);
    if (typeof seq === 'string') return out.join('');
    if (seq instanceof PyTuple) return PyTuple.make(out);
    return seq instanceof Uint8Array ? seq.constructor.from(out) : out;
  }
}

/** range: lazy like Python's, indexable, with the read-only Array methods. */
class PyRange {
  constructor(start, stop, step) {
    this.start = start; this.stop = stop; this.step = step;
    const span = step > 0 ? stop - start : start - stop;
    this.length = span > 0 ? Math.floor((span - 1) / Math.abs(step)) + 1 : 0;
    Object.freeze(this);
    return new Proxy(this, {
      get(t, p) {
        if (typeof p === 'string' && /^-?\d+$/.test(p)) return t.at(Number(p));
        return Reflect.get(t, p, t);
      },
    });
  }
  at(i) {
    if (i < 0) i += this.length;
    return i >= 0 && i < this.length ? this.start + i * this.step : undefined;
  }
  * [Symbol.iterator]() { for (let i = 0; i < this.length; i++) yield this.start + i * this.step; }
  includes(v) { return this.indexOf(v) >= 0; }
  indexOf(v) {
    if (!isNum(v)) return -1;
    const i = (Number(v) - this.start) / this.step;
    return Number.isInteger(i) && i >= 0 && i < this.length ? i : -1;
  }
  index(v) {
    const i = this.indexOf(v);
    if (i < 0) throw new ValueError(`${repr(v)} is not in range`);
    return i;
  }
  count(v) { return this.includes(v) ? 1 : 0; }
  toJSON() { return [...this]; }
}
for (const m of ['map', 'filter', 'forEach', 'reduce', 'reduceRight', 'slice', 'join', 'some', 'every', 'find',
  'findIndex', 'concat', 'flatMap', 'entries', 'keys', 'values', 'lastIndexOf']) {
  Object.defineProperty(PyRange.prototype, m, {
    value(...args) { return Array.from(this)[m](...args); }, writable: true, configurable: true,
  });
}

// ---- iteration -------------------------------------------------------------
/** A Python iterator. It has no return(), so a `break` leaves it resumable. */
class PyIterator {
  constructor(kind, step) {
    Object.defineProperty(this, 'kind', { value: kind });
    Object.defineProperty(this, 'step', { value: step, writable: true });
  }
  next() {
    if (!this.step) return { value: undefined, done: true };
    const r = this.step();
    if (!r.done) return r;
    this.step = null;
    return { value: undefined, done: true };
  }
  [Symbol.iterator]() { return this; }
}

const fromDunderNext = (it) => ({
  next() {
    try { return { value: it.__next__(), done: false }; } catch (e) {
      if (e instanceof StopIteration) return { value: undefined, done: true };
      throw e;
    }
  },
});

/** A raw JS iterator over anything Python would iterate (dicts give keys). */
function toIter(x) {
  if (typeof x === 'string') return x[Symbol.iterator]();
  if (isObj(x)) {
    if (x instanceof Map) return x.keys();
    if (dunder(x, '__iter__')) {
      const it = x.__iter__();
      return dunder(it, '__next__') ? fromDunderNext(it) : dunder(it, 'next') ? it : toIter(it);
    }
    if (typeof x[Symbol.iterator] === 'function') return x[Symbol.iterator]();
    if (dunder(x, '__getitem__')) {
      let i = 0;
      return {
        next() {
          try { return { value: x.__getitem__(i++), done: false }; } catch (e) {
            if (e instanceof IndexError || e instanceof StopIteration) return { value: undefined, done: true };
            throw e;
          }
        },
      };
    }
    if (isPlain(x)) return Object.keys(x)[Symbol.iterator]();
  }
  throw new TypeError(`'${typeName(x)}' object is not iterable`);
}
/** for...of support without closing the source early. */
function each(x) {
  const it = toIter(x);
  return { [Symbol.iterator]: () => ({ next: () => it.next() }) };
}

// ---- types -----------------------------------------------------------------
/** name -> the exported function that stands for that type. */
const types = Object.create(null);
const typeNames = new Map();
const builtinFunctions = new Set();

function isClass(f) {
  if (typeof f !== 'function') return false;
  if (typeNames.has(f)) return true;
  if (builtinFunctions.has(f)) return false;
  const src = Function.prototype.toString.call(f);
  if (/^class\b/.test(src)) return true;
  if (!f.prototype || /^(async\b|function\s*\*)/.test(src)) return false;
  return /\[native code\]/.test(src) || Object.getOwnPropertyNames(f.prototype).length > 1 ||
    Object.getPrototypeOf(f.prototype) !== Object.prototype;
}

/** Python's name for a value's type, or null for instances of other classes. */
function builtinName(x) {
  switch (typeof x) {
    case 'undefined': return 'NoneType';
    case 'boolean': return 'bool';
    case 'bigint': return 'int';
    case 'number': return isInt(x) ? 'int' : 'float';
    case 'string': return 'str';
    case 'symbol': return 'symbol';
    case 'function': return isClass(x) ? 'type' : builtinFunctions.has(x) ? 'builtin_function_or_method' : 'function';
  }
  if (x === null) return 'NoneType';
  if (x instanceof PyIterator) return x.kind;
  const C = x.constructor;
  for (const [K, n] of [[PyTuple, 'tuple'], [Array, 'list'], [PyFrozenSet, 'frozenset'], [PySet, 'set'], [Set, 'set'],
    [PyDict, 'dict'], [Map, 'dict'], [PyByteArray, 'bytearray'], [PyBytes, 'bytes'], [PyMemoryView, 'memoryview'],
    [PyComplex, 'complex'], [PySlice, 'slice'], [PyRange, 'range']]) if (C === K) return n;
  if (isPlain(x)) return 'dict';
  if (typeNames.has(C)) return typeNames.get(C);
  const tag = Object.prototype.toString.call(x);
  if (tag === '[object Generator]') return 'generator';
  if (tag === '[object AsyncGenerator]') return 'async_generator';
  return null;
}
const className = (C) => typeNames.get(C) || C.__name__ || C.name || 'object';
function typeName(x) {
  return builtinName(x) || (typeof x.constructor === 'function' ? className(x.constructor) : 'object');
}

// ---- truth, equality, order ------------------------------------------------
function truth(x) {
  if (isNone(x) || x === false || x === 0 || x === 0n || x === '') return false;
  if (!isObj(x)) return true; // includes nan, which is true in Python
  if (dunder(x, '__bool__')) return x.__bool__();
  if (x instanceof PyComplex) return x.real !== 0 || x.imag !== 0;
  if (dunder(x, '__len__')) return x.__len__() !== 0;
  if (Array.isArray(x) || x instanceof PyRange || x instanceof Uint8Array) return x.length > 0;
  if (x instanceof Map || x instanceof Set) return x.size > 0;
  if (isPlain(x)) return Object.keys(x).length > 0;
  return true;
}

const asDict = (x) => (x instanceof PyDict ? x : new PyDict(dictPairs(x)));

function eq(a, b) {
  if (a === b || (isNone(a) && isNone(b))) return true;
  if (isNum(a) && isNum(b)) return a == b; // eslint-disable-line eqeqeq
  if (dunder(a, '__eq__')) { const r = a.__eq__(b); if (r !== NotImplemented) return truth(r); }
  if (dunder(b, '__eq__')) { const r = b.__eq__(a); if (r !== NotImplemented) return truth(r); }
  if (a instanceof PyComplex || b instanceof PyComplex) {
    if (!(isNum(a) || a instanceof PyComplex) || !(isNum(b) || b instanceof PyComplex)) return false;
    a = toComplex(a); b = toComplex(b);
    return a.real === b.real && a.imag === b.imag;
  }
  if (!isObj(a) || !isObj(b)) return false;
  if (a instanceof Uint8Array && b instanceof Uint8Array) return a.length === b.length && a.every((v, i) => v === b[i]);
  if (Array.isArray(a) && Array.isArray(b)) {
    return (a instanceof PyTuple) === (b instanceof PyTuple) && a.length === b.length && a.every((v, i) => eq(v, b[i]));
  }
  if (a instanceof Set && b instanceof Set) return a.size === b.size && new PySet(a).issubset(b);
  if (isDict(a) && isDict(b)) {
    const x = asDict(a), y = asDict(b);
    return x.size === y.size && [...x.entries()].every(([k, v]) => y.has(k) && eq(v, y.get(k)));
  }
  if (a instanceof PyRange && b instanceof PyRange) {
    return a.length === b.length && (!a.length || (a.start === b.start && (a.length === 1 || a.step === b.step)));
  }
  if (a instanceof PySlice && b instanceof PySlice) {
    return eq(a.start, b.start) && eq(a.stop, b.stop) && eq(a.step, b.step);
  }
  return a instanceof Date && b instanceof Date && a.getTime() === b.getTime();
}

function strLess(a, b) { // by code point, not UTF-16 unit
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i++) {
    if (a[i] !== b[i]) {
      const back = i > 0 && /[\ud800-\udbff]/.test(a[i - 1]) ? 1 : 0;
      return a.codePointAt(i - back) < b.codePointAt(i - back);
    }
  }
  return a.length < b.length;
}

/** a < b (op '<') or a > b (op '>') with Python's rules and errors. */
function compare(op, a, b) {
  const [x, y] = op === '<' ? [a, b] : [b, a]; // result is x < y
  if (isNum(a) && isNum(b)) return x < y;
  if (typeof a === 'string' && typeof b === 'string') return strLess(x, y);
  const [m, r] = op === '<' ? ['__lt__', '__gt__'] : ['__gt__', '__lt__'];
  if (dunder(a, m)) { const v = a[m](b); if (v !== NotImplemented) return truth(v); }
  if (dunder(b, r)) { const v = b[r](a); if (v !== NotImplemented) return truth(v); }
  const seq = Array.isArray(a) && Array.isArray(b) && (a instanceof PyTuple) === (b instanceof PyTuple);
  if (seq || (a instanceof PyBytes && b instanceof PyBytes)) {
    for (let i = 0; i < Math.min(a.length, b.length); i++) if (!eq(a[i], b[i])) return compare(op, a[i], b[i]);
    return x.length < y.length;
  }
  if (a instanceof Set && b instanceof Set) return x.size < y.size && new PySet(x).issubset(y);
  if (a instanceof Date && b instanceof Date) return x < y;
  throw new TypeError(`'${op}' not supported between instances of '${typeName(a)}' and '${typeName(b)}'`);
}

// ---- hash and id -----------------------------------------------------------
const M61 = (1n << 61n) - 1n;
const u64 = (x) => BigInt.asUintN(64, x);
function powmod(b, e, m) {
  let r = 1n % m;
  b = ((b % m) + m) % m;
  for (; e > 0n; e >>= 1n) { if (e & 1n) r = (r * b) % m; b = (b * b) % m; }
  return r;
}
function textHash(s) { // cyrb53: stable, unlike Python's per-process str hash
  let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 2654435761); h2 = Math.imul(h2 ^ c, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return 4294967296 * (2097151 & h2) + (h1 >>> 0);
}
function numHash(x) {
  if (typeof x === 'number' && !Number.isFinite(x)) return Number.isNaN(x) ? 0 : x > 0 ? 314159 : -314159;
  let r;
  const neg = x < 0;
  if (typeof x === 'number' && !Number.isInteger(x)) {
    const { m, e } = decompose(Math.abs(x));
    r = (m * powmod(powmod(2n, BigInt(-e), M61), M61 - 2n, M61)) % M61;
  } else { r = BigInt(x); r = (neg ? -r : r) % M61; }
  if (neg) r = -r;
  return norm(r === -1n ? -2n : r);
}
function hash(x) {
  if (isNum(x)) return numHash(unbool(x));
  if (typeof x === 'string') return x === '' ? 0 : textHash(x);
  if (isNone(x)) return 0xfca86420;
  if (typeof x === 'symbol') return id(x);
  if (x instanceof PyTuple) {
    const P1 = 11400714785074694791n, P2 = 14029467366897019727n, P5 = 2870177450012600261n;
    let acc = P5;
    for (const v of x) {
      acc = u64(acc + u64(BigInt(hash(v))) * P2);
      acc = u64((acc << 31n) | (acc >> 33n));
      acc = u64(acc * P1);
    }
    acc = u64(acc + (BigInt(x.length) ^ (P5 ^ 3527539n)));
    return acc === u64(-1n) ? 1546275796 : norm(BigInt.asIntN(64, acc));
  }
  if (x instanceof PyRange) {
    const n = x.length;
    return hash(PyTuple.make([n, n ? x.start : null, n > 1 ? x.step : null]));
  }
  if (x instanceof PyComplex) {
    const h = BigInt.asIntN(64, BigInt(numHash(x.real)) + 1000003n * BigInt(numHash(x.imag)));
    return norm(h === -1n ? -2n : h);
  }
  const f = dunder(x, '__hash__');
  if (f) return index(f.call(x));
  if (x instanceof PyFrozenSet || (x instanceof PyBytes && !(x instanceof PyByteArray))) return textHash(keyOf(x));
  if (unhashable(x)) throw new TypeError(`unhashable type: '${typeName(x)}'`);
  return id(x);
}

const ids = new WeakMap();
let nextId = 0x10000000;
function id(x) {
  if (!isObj(x)) return textHash(`${typeof x}:${String(x)}`);
  if (!ids.has(x)) ids.set(x, (nextId += 16));
  return ids.get(x);
}

// ---- exact decimal rounding -------------------------------------------------
/** x = m * 2**e exactly, for finite x >= 0. */
function decompose(x) {
  const v = new DataView(new ArrayBuffer(8));
  v.setFloat64(0, x);
  const bits = v.getBigUint64(0);
  const exp = Number((bits >> 52n) & 0x7ffn);
  const frac = bits & ((1n << 52n) - 1n);
  return exp ? { m: frac | (1n << 52n), e: exp - 1075 } : { m: frac, e: -1074 };
}
function divHalfEven(n, d) {
  const q = n / d, r2 = (n % d) * 2n;
  return r2 > d || (r2 === d && q & 1n) ? q + 1n : q;
}
/** round(x * 10**nd), ties to even, computed on the exact binary value. */
function scaledRound(x, nd) {
  const { m, e } = decompose(x);
  let n = m, d = 1n;
  if (e > 0) n <<= BigInt(e); else d <<= BigInt(-e);
  if (nd > 0) n *= 10n ** BigInt(nd); else d *= 10n ** BigInt(-nd);
  return divHalfEven(n, d);
}

// ---- repr -------------------------------------------------------------------
const hexEscape = (c) =>
  (c < 0x100 ? `\\x${c.toString(16).padStart(2, '0')}`
    : c < 0x10000 ? `\\u${c.toString(16).padStart(4, '0')}` : `\\U${c.toString(16).padStart(8, '0')}`);
const asciiEscape = (s) => {
  let out = '';
  for (const ch of s) { const c = ch.codePointAt(0); out += c < 128 ? ch : hexEscape(c); }
  return out;
};
const ESC = { '\n': '\\n', '\r': '\\r', '\t': '\\t', '\\': '\\\\' };
function strRepr(s) {
  const q = s.includes("'") && !s.includes('"') ? '"' : "'";
  let out = '';
  for (const ch of s) {
    if (ESC[ch]) out += ESC[ch];
    else if (ch === q) out += `\\${ch}`;
    else if (ch !== ' ' && /[\p{C}\p{Z}]/u.test(ch)) out += hexEscape(ch.codePointAt(0));
    else out += ch;
  }
  return q + out + q;
}
function bytesRepr(b) {
  const s = String.fromCharCode(...b.subarray(0, 0)) + Array.from(b, (c) => String.fromCharCode(c)).join('');
  const q = s.includes("'") && !s.includes('"') ? '"' : "'";
  let out = '';
  for (const ch of s) {
    const c = ch.charCodeAt(0);
    out += ESC[ch] || (ch === q ? `\\${ch}` : c < 32 || c > 126 ? hexEscape(c) : ch);
  }
  return `b${q}${out}${q}`;
}
const complexPart = (x) => floatRepr(x).replace(/\.0$/, '');
function complexRepr(z) {
  const im = complexPart(z.imag);
  if (z.real === 0 && !Object.is(z.real, -0)) return `${im}j`;
  return `(${complexPart(z.real)}${/^-/.test(im) ? '' : '+'}${im}j)`;
}
const addr = (x) => `0x${id(x).toString(16).padStart(16, '0')}`;

const active = [];
function guarded(x, placeholder, body) {
  if (active.includes(x)) return placeholder;
  active.push(x);
  try { return body(); } finally { active.pop(); }
}
function repr(x) {
  if (isNone(x)) return 'None';
  if (typeof x === 'boolean') return x ? 'True' : 'False';
  if (isNum(x)) return numRepr(x);
  if (typeof x === 'string') return strRepr(x);
  if (typeof x === 'symbol') return x.toString();
  if (x === NotImplemented) return 'NotImplemented';
  if (x === Ellipsis) return 'Ellipsis';
  if (typeof x === 'function') {
    if (isClass(x)) return `<class '${typeNames.has(x) ? '' : '__main__.'}${className(x)}'>`;
    return builtinFunctions.has(x) ? `<built-in function ${x.name}>` : `<function ${x.name || '<lambda>'} at ${addr(x)}>`;
  }
  if (dunder(x, '__repr__')) return x.__repr__();
  if (x instanceof PyTuple) {
    return guarded(x, '(...)', () => (x.length === 1 ? `(${repr(x[0])},)` : `(${Array.from(x, repr).join(', ')})`));
  }
  if (Array.isArray(x)) return guarded(x, '[...]', () => `[${Array.from(x, repr).join(', ')}]`);
  if (isDict(x)) {
    const pairs = x instanceof Map ? [...x.entries()] : Object.entries(x);
    return guarded(x, '{...}', () => `{${pairs.map(([k, v]) => `${repr(k)}: ${repr(v)}`).join(', ')}}`);
  }
  if (x instanceof Set) {
    const frozen = x instanceof PyFrozenSet;
    if (!x.size) return frozen ? 'frozenset()' : 'set()';
    const body = guarded(x, '{...}', () => `{${[...x].map(repr).join(', ')}}`);
    return frozen ? `frozenset(${body})` : body;
  }
  if (x instanceof PyByteArray) return `bytearray(${bytesRepr(x)})`;
  if (x instanceof PyBytes) return bytesRepr(x);
  if (x instanceof PyComplex) return complexRepr(x);
  if (x instanceof PyRange) return `range(${x.start}, ${x.stop}${x.step === 1 ? '' : `, ${x.step}`})`;
  if (x instanceof PySlice) return `slice(${repr(x.start)}, ${repr(x.stop)}, ${repr(x.step)})`;
  if (x instanceof Error) return `${x.name}(${x.message ? repr(x.message) : ''})`;
  if (x instanceof PyIterator) return `<${x.kind} object at ${addr(x)}>`;
  if (builtinName(x) === null && typeof x.toString === 'function' && x.toString !== Object.prototype.toString) return x.toString();
  return `<${builtinName(x) ? '' : '__main__.'}${typeName(x)} object at ${addr(x)}>`;
}
function str(x) {
  if (typeof x === 'string') return x;
  if (dunder(x, '__str__')) return x.__str__();
  if (x instanceof Error && !dunder(x, '__repr__')) return x.message;
  return repr(x);
}

for (const C of [PyTuple, PyDict, PySetBase, PyBytes, PyMemoryView, PyComplex, PySlice, PyRange, PyIterator]) {
  const def = (k, value) => Object.defineProperty(C.prototype, k, { value, writable: true, configurable: true });
  def(INSPECT, function inspect() { return repr(this); });
  if (C !== PyTuple) def('toString', function toString() { return repr(this); });
}

const singleton = (name) => Object.freeze(Object.create({ constructor: { [name]: class {} }[name], toString: () => name }));
const NotImplemented = singleton('NotImplementedType');
const Ellipsis = singleton('ellipsis');

// ---- keyword arguments ------------------------------------------------------
class Kwargs { constructor(o) { Object.assign(this, o); } }

/**
 * Split trailing keyword arguments off `args`. A plain object counts when every
 * key is one of `names`; wrap it in kwargs() to be explicit.
 */
function splitKw(fname, args, names, min = 1) {
  const last = args[args.length - 1];
  if (last instanceof Kwargs) {
    for (const k of Object.keys(last)) {
      if (!names.includes(k)) throw new TypeError(`${fname}() got an unexpected keyword argument '${k}'`);
    }
    return [args.slice(0, -1), last];
  }
  if (args.length > min && isPlain(last)) {
    const keys = Object.keys(last);
    if (keys.length && keys.every((k) => names.includes(k))) return [args.slice(0, -1), last];
  }
  return [args, {}];
}
/** Positional + keyword arguments -> array in `names` order. */
function bind(fname, args, names, required = 0) {
  const [pos, kw] = splitKw(fname, args, names, Math.min(required, 1));
  if (pos.length > names.length) {
    throw new TypeError(`${fname}() takes at most ${names.length} argument${names.length === 1 ? '' : 's'} (${pos.length} given)`);
  }
  const out = names.map((n, i) => {
    if (i < pos.length) {
      if (has(kw, n)) throw new TypeError(`argument for ${fname}() given by name ('${n}') and position (${i + 1})`);
      return pos[i];
    }
    return kw[n];
  });
  for (let i = 0; i < required; i++) {
    if (i >= pos.length && !has(kw, names[i])) {
      throw new TypeError(`${fname}() missing required argument '${names[i]}' (pos ${i + 1})`);
    }
  }
  return out;
}

module.exports = {
  has, isNone, isObj, isPlain, isDict, dunder, isInt, isNum, norm, unbool, toFloat, index, smallIndex, floatRepr,
  PyTuple, PyDict, dictPairs, PySet, PyFrozenSet, PyBytes, PyByteArray, PyMemoryView, encode, decode,
  PyComplex, toComplex, PySlice, PyRange, PyIterator, toIter, each, types, typeNames, builtinFunctions, isClass,
  builtinName, className, typeName, truth, eq, compare, hash, id, powmod, divHalfEven, scaledRound, asciiEscape,
  repr, str, NotImplemented, Ellipsis, Kwargs, splitKw, bind,
};
