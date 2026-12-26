'use strict';
const errors = require('./lib/errors');
const core = require('./lib/core');
const { format } = require('./lib/format');
const { print, input, open, isNode } = require('./lib/io');
const { docs } = require('./lib/docs');

const {
  has, isNone, isObj, isPlain, isDict, dunder, isInt, isNum, norm, unbool, toFloat, index, smallIndex, floatRepr,
  PyTuple, PyDict, dictPairs, PySet, PyFrozenSet, PyBytes, PyByteArray, PyMemoryView, encode, decode,
  PyComplex, toComplex, PySlice, PyRange, PyIterator, toIter, each, types, typeNames, builtinFunctions, isClass,
  builtinName, className, typeName, truth, eq, compare, hash, id, powmod, divHalfEven, scaledRound, asciiEscape,
  repr, str: toStr, NotImplemented, Ellipsis, Kwargs, splitKw, bind,
} = core;
const {
  TypeError, ValueError, OverflowError, ZeroDivisionError, StopIteration, StopAsyncIteration, AttributeError,
  NameError, RuntimeError,
} = errors;

const kwargs = (obj) => new Kwargs(obj);
const arity = (name, args, min, max = min) => {
  if (args.length >= min && args.length <= max) return;
  const [bound, n] = args.length < min ? ['at least', min] : ['at most', max];
  const want = min === max ? `${n === 1 ? 'exactly one argument' : `${n} arguments`}` : `${bound} ${n} argument${n === 1 ? '' : 's'}`;
  throw new TypeError(min === max && n === 1 ? `${name}() takes ${want} (${args.length} given)`
    : `${name} expected ${want}, got ${args.length}`);
};

// ---- numbers ----------------------------------------------------------------
function abs(...args) {
  arity('abs', args, 1);
  const [x] = args;
  if (isNum(x)) return x < 0 ? -x : typeof x === 'bigint' ? norm(x) : Math.abs(Number(x));
  if (x instanceof PyComplex) return Math.hypot(x.real, x.imag);
  if (dunder(x, '__abs__')) return x.__abs__();
  throw new TypeError(`bad operand type for abs(): '${typeName(x)}'`);
}

const radix = (base, prefix) => (x) => {
  const n = BigInt(index(x));
  return n < 0n ? `-${prefix}${(-n).toString(base)}` : prefix + n.toString(base);
};
const bin = { bin: (x) => radix(2, '0b')(x) }.bin;
const oct = { oct: (x) => radix(8, '0o')(x) }.oct;
const hex = { hex: (x) => radix(16, '0x')(x) }.hex;

function bool(x = false) { return truth(x); }

function parseInt_(text, base) {
  const fail = () => new ValueError(`invalid literal for int() with base ${base}: ${repr(text)}`);
  let s = text.trim().toLowerCase();
  const neg = s[0] === '-';
  if (neg || s[0] === '+') s = s.slice(1);
  const pre = { '0b': 2, '0o': 8, '0x': 16 }[s.slice(0, 2)];
  let b = base;
  if (pre && (base === 0 || base === pre)) { b = pre; s = s.slice(2).replace(/^_/, ''); }
  else if (base === 0) {
    b = 10;
    if (/^0[0_]*[1-9]/.test(s)) throw fail();
  }
  if (!/^[0-9a-z]+(_[0-9a-z]+)*$/.test(s)) throw fail();
  s = s.replace(/_/g, '');
  for (const ch of s) if (parseInt(ch, 36) >= b) throw fail();
  let n;
  if (b === 10) n = BigInt(s);
  else if (pre === b || b === 2 || b === 8 || b === 16) n = BigInt({ 2: '0b', 8: '0o', 16: '0x' }[b] + s);
  else { n = 0n; for (const ch of s) n = n * BigInt(b) + BigInt(parseInt(ch, 36)); }
  return norm(neg ? -n : n);
}

function int(...args) {
  const [x, base] = bind('int', args, ['x', 'base']);
  if (base !== undefined) {
    const b = smallIndex(base);
    if (x === undefined) throw new TypeError('int() missing string argument');
    if (typeof x !== 'string' && !(x instanceof PyBytes)) throw new TypeError("int() can't convert non-string with explicit base");
    if (b !== 0 && (b < 2 || b > 36)) throw new ValueError('int() base must be >= 2 and <= 36, or 0');
    return parseInt_(typeof x === 'string' ? x : x.decode('latin-1'), b);
  }
  if (x === undefined) return 0;
  if (isInt(x)) return index(x);
  if (typeof x === 'number') {
    if (Number.isNaN(x)) throw new ValueError('cannot convert float NaN to integer');
    if (!Number.isFinite(x)) throw new OverflowError('cannot convert float infinity to integer');
    return norm(BigInt(Math.trunc(x)));
  }
  if (typeof x === 'string') return parseInt_(x, 10);
  if (x instanceof PyBytes) return parseInt_(x.decode('latin-1'), 10);
  for (const m of ['__int__', '__index__', '__trunc__']) if (dunder(x, m)) return index(x[m]());
  throw new TypeError(`int() argument must be a string, a bytes-like object or a real number, not '${typeName(x)}'`);
}

const FLOAT = /^[+-]?(\d+(_\d+)*\.?(\d+(_\d+)*)?|\.\d+(_\d+)*)(e[+-]?\d+(_\d+)*)?$/i;
function parseFloat_(s) {
  const t = s.trim();
  if (FLOAT.test(t)) return Number(t.replace(/_/g, ''));
  const m = /^([+-]?)(inf|infinity|nan)$/i.exec(t);
  if (!m) return undefined;
  return m[2].toLowerCase() === 'nan' ? NaN : m[1] === '-' ? -Infinity : Infinity;
}
function float(x = 0) {
  if (isNum(x)) return toFloat(x);
  if (typeof x === 'string' || x instanceof PyBytes) {
    const r = parseFloat_(typeof x === 'string' ? x : x.decode('latin-1'));
    if (r === undefined) throw new ValueError(`could not convert string to float: ${repr(x)}`);
    return r;
  }
  if (dunder(x, '__float__')) return x.__float__();
  if (dunder(x, '__index__')) return toFloat(index(x));
  throw new TypeError(`float() argument must be a string or a real number, not '${typeName(x)}'`);
}

function complex(...args) {
  const [real, imag] = bind('complex', args, ['real', 'imag']);
  if (typeof real === 'string') {
    if (imag !== undefined) throw new TypeError("complex() can't take second arg if first is a string");
    let t = real.trim();
    if (/^\(.*\)$/s.test(t)) t = t.slice(1, -1).trim();
    const N = '(?:\\d[\\d_]*\\.?[\\d_]*(?:e[+-]?\\d+)?|\\.\\d[\\d_]*(?:e[+-]?\\d+)?|inf(?:inity)?|nan)';
    let m = new RegExp(`^([+-]?${N})$`, 'i').exec(t);
    if (m) return new PyComplex(parseFloat_(m[1]), 0);
    m = new RegExp(`^([+-]?${N}(?=[+-]))?([+-]?)(${N})?j$`, 'i').exec(t);
    if (!m) throw new ValueError('complex() arg is a malformed string');
    return new PyComplex(m[1] ? parseFloat_(m[1]) : 0, parseFloat_(m[2] + (m[3] || '1')));
  }
  if (typeof imag === 'string') throw new TypeError("complex() second arg can't be a string");
  const part = (v, first) => {
    if (v === undefined) return new PyComplex(0, 0);
    if (isNum(v) || v instanceof PyComplex) return toComplex(v);
    if (dunder(v, '__complex__')) return v.__complex__();
    if (dunder(v, '__float__') || dunder(v, '__index__')) return new PyComplex(float(v), 0);
    throw new TypeError(first ? `complex() first argument must be a string or a number, not '${typeName(v)}'`
      : `complex() second argument must be a number, not '${typeName(v)}'`);
  };
  const a = part(real, true);
  if (imag === undefined) return a;
  const b = part(imag, false);
  return new PyComplex(a.real - b.imag, a.imag + b.real);
}

function divmod(...args) {
  arity('divmod', args, 2);
  const [a, b] = args;
  if (!isNum(a) || !isNum(b)) {
    if (dunder(a, '__divmod__')) return a.__divmod__(b);
    if (dunder(b, '__rdivmod__')) return b.__rdivmod__(a);
    throw new TypeError(`unsupported operand type(s) for divmod(): '${typeName(a)}' and '${typeName(b)}'`);
  }
  if (isInt(a) && isInt(b)) {
    if (b == 0) throw new ZeroDivisionError('integer division or modulo by zero'); // eslint-disable-line eqeqeq
    const x = BigInt(a), y = BigInt(b);
    let q = x / y, r = x % y;
    if (r !== 0n && (r < 0n) !== (y < 0n)) { q -= 1n; r += y; }
    return PyTuple.make([norm(q), norm(r)]);
  }
  const x = toFloat(a), y = toFloat(b);
  if (y === 0) throw new ZeroDivisionError('float divmod()');
  let mod = x % y;
  let div = (x - mod) / y;
  if (mod) { if ((y < 0) !== (mod < 0)) { mod += y; div -= 1; } } else mod = y < 0 ? -0 : 0;
  let q = 0;
  if (div) { q = Math.floor(div); if (div - q > 0.5) q += 1; }
  return PyTuple.make([q, mod]);
}

function complexPow(a, b) {
  if (b.real === 0 && b.imag === 0) return new PyComplex(1, 0);
  if (a.real === 0 && a.imag === 0) {
    if (b.imag !== 0 || b.real < 0) throw new ZeroDivisionError('0.0 to a negative or complex power');
    return new PyComplex(0, 0);
  }
  if (b.imag === 0 && Number.isInteger(b.real) && Math.abs(b.real) <= 100) {
    let r = new PyComplex(1, 0);
    let p = a;
    for (let n = Math.abs(b.real); n; n >>= 1) { if (n & 1) r = r.mul(p); p = p.mul(p); }
    return b.real < 0 ? new PyComplex(1, 0).div(r) : r;
  }
  const vabs = Math.hypot(a.real, a.imag), at = Math.atan2(a.imag, a.real);
  let len = vabs ** b.real, phase = at * b.real;
  if (b.imag !== 0) { len /= Math.exp(at * b.imag); phase += b.imag * Math.log(vabs); }
  return new PyComplex(len * Math.cos(phase), len * Math.sin(phase));
}

function pow(...args) {
  const [base, exp, mod] = bind('pow', args, ['base', 'exp', 'mod'], 2);
  const bad = () => new TypeError(isNone(mod)
    ? `unsupported operand type(s) for ** or pow(): '${typeName(base)}' and '${typeName(exp)}'`
    : `unsupported operand type(s) for ** or pow(): '${typeName(base)}', '${typeName(exp)}', '${typeName(mod)}'`);
  if (dunder(base, '__pow__')) return isNone(mod) ? base.__pow__(exp) : base.__pow__(exp, mod);
  if (isNone(mod) && dunder(exp, '__rpow__')) return exp.__rpow__(base);
  if (!isNone(mod)) {
    if (![base, exp, mod].every(isNum)) throw bad();
    if (![base, exp, mod].every(isInt)) throw new TypeError('pow() 3rd argument not allowed unless all arguments are integers');
    const m = BigInt(mod);
    if (m === 0n) throw new ValueError('pow() 3rd argument cannot be 0');
    const p = m < 0n ? -m : m;
    let b = ((BigInt(base) % p) + p) % p, e = BigInt(exp);
    if (e < 0n) {
      let [r0, r1, s0, s1] = [p, b, 0n, 1n];
      while (r1) { const q = r0 / r1; [r0, r1, s0, s1] = [r1, r0 - q * r1, s1, s0 - q * s1]; }
      if (r0 !== 1n) throw new ValueError('base is not invertible for the given modulus');
      b = ((s0 % p) + p) % p;
      e = -e;
    }
    const r = powmod(b, e, p);
    return norm(m < 0n && r ? r + m : r);
  }
  if (base instanceof PyComplex || exp instanceof PyComplex) {
    if (![base, exp].every((v) => isNum(v) || v instanceof PyComplex)) throw bad();
    return complexPow(toComplex(base), toComplex(exp));
  }
  if (!isNum(base) || !isNum(exp)) throw bad();
  if (isInt(base) && isInt(exp) && exp >= 0) {
    const quick = Number(base) ** Number(exp);
    return Number.isSafeInteger(quick) ? quick + 0 : norm(BigInt(base) ** BigInt(exp));
  }
  const x = toFloat(base), y = toFloat(exp);
  if (x === 0 && y < 0) throw new ZeroDivisionError('0.0 cannot be raised to a negative power');
  if (x === 1 || y === 0) return 1; // JS gives NaN for 1 ** nan
  if (x === -1 && !Number.isFinite(y) && !Number.isNaN(y)) return 1;
  if (x < 0 && Number.isFinite(x) && Number.isFinite(y) && !Number.isInteger(y)) return complexPow(toComplex(x), toComplex(y));
  const r = x ** y;
  if (!Number.isFinite(r) && Number.isFinite(x) && Number.isFinite(y)) throw new OverflowError("(34, 'Numerical result out of range')");
  return r;
}

function round(...args) {
  const [x, nd] = bind('round', args, ['number', 'ndigits'], 1);
  if (dunder(x, '__round__')) return isNone(nd) ? x.__round__() : x.__round__(nd);
  if (!isNum(x)) throw new TypeError(`type ${typeName(x)} doesn't define __round__ method`);
  const n = isNone(nd) ? 0 : smallIndex(nd);
  if (isInt(x)) {
    if (n >= 0) return index(x);
    const d = 10n ** BigInt(-n), v = BigInt(x);
    return norm((v < 0n ? -divHalfEven(-v, d) : divHalfEven(v, d)) * d);
  }
  if (isNone(nd)) {
    if (!Number.isFinite(x)) return int(x);
    const r = scaledRound(Math.abs(x), 0);
    return norm(x < 0 ? -r : r);
  }
  if (!Number.isFinite(x) || n > 323) return x;
  if (n < -308) return 0;
  const r = Number(`${scaledRound(Math.abs(x), n)}e${-n}`);
  if (!Number.isFinite(r)) throw new OverflowError('rounded value too large to represent');
  return x < 0 ? -r : r;
}

function add(a, b) {
  if (isNum(a) && isNum(b)) {
    if (isInt(a) && isInt(b)) {
      const r = typeof a === 'bigint' || typeof b === 'bigint' ? NaN : Number(a) + Number(b);
      return Number.isSafeInteger(r) ? r : norm(BigInt(a) + BigInt(b));
    }
    return toFloat(a) + toFloat(b);
  }
  if (dunder(a, '__add__')) return a.__add__(b);
  if (dunder(b, '__radd__')) return b.__radd__(a);
  if ([a, b].every((v) => isNum(v) || v instanceof PyComplex)) return toComplex(a).add(b);
  if (Array.isArray(a) && Array.isArray(b) && (a instanceof PyTuple) === (b instanceof PyTuple)) {
    return a instanceof PyTuple ? PyTuple.make([...a, ...b]) : [...a, ...b];
  }
  if (Array.isArray(a)) {
    const t = typeName(a);
    throw new TypeError(`can only concatenate ${t} (not "${typeName(b)}") to ${t}`);
  }
  throw new TypeError(`unsupported operand type(s) for +: '${typeName(a)}' and '${typeName(b)}'`);
}

function sum(...args) {
  const [iterable, start = 0] = bind('sum', args, ['iterable', 'start'], 1);
  if (typeof start === 'string') throw new TypeError("sum() can't sum strings [use ''.join(seq) instead]");
  if (start instanceof PyBytes) throw new TypeError(`sum() can't sum bytes [use b''.join(seq) instead]`);
  let total = start;
  let isFloat = false, c = 0; // compensated summation, as Python 3.12+ does
  for (const v of each(iterable)) {
    if (!isFloat && isNum(total) && typeof v === 'number' && !isInt(v)) { total = toFloat(total); isFloat = true; }
    else if (!isFloat && isNum(v) && typeof total === 'number' && !isInt(total)) isFloat = true;
    if (isFloat && isNum(v)) {
      const x = toFloat(v), t = total + x;
      c += Math.abs(total) >= Math.abs(x) ? (total - t) + x : (x - t) + total;
      total = t;
    } else {
      if (isFloat) { total += Number.isFinite(c) ? c : 0; c = 0; isFloat = false; }
      total = add(total, v);
    }
  }
  return isFloat && c && Number.isFinite(c) ? total + c : total;
}

// ---- text -------------------------------------------------------------------
function ascii(x) { return asciiEscape(repr(x)); }
function chr(x) {
  const i = index(x);
  if (i < 0 || i > 0x10ffff) throw new ValueError('chr() arg not in range(0x110000)');
  return String.fromCodePoint(i);
}
function ord(c) {
  if (typeof c === 'string') {
    const n = Array.from(c).length;
    if (n === 1) return c.codePointAt(0);
    throw new TypeError(`ord() expected a character, but string of length ${n} found`);
  }
  if (c instanceof PyBytes) {
    if (c.length === 1) return c[0];
    throw new TypeError(`ord() expected a character, but string of length ${c.length} found`);
  }
  throw new TypeError(`ord() expected string of length 1, but ${typeName(c)} found`);
}
function str(...args) {
  const [obj, encoding, errs] = bind('str', args, ['object', 'encoding', 'errors']);
  if (!args.length) return '';
  if (encoding === undefined && errs === undefined) return toStr(obj);
  if (typeof obj === 'string') throw new TypeError('decoding str is not supported');
  if (!(obj instanceof Uint8Array)) throw new TypeError(`decoding to str: need a bytes-like object, ${typeName(obj)} found`);
  return decode(obj, encoding, errs);
}

function makeBytes(name, C, args) {
  const [source, encoding, errs] = bind(name, args, ['source', 'encoding', 'errors']);
  if (typeof source === 'string') {
    if (encoding === undefined) throw new TypeError('string argument without an encoding');
    return C.from(encode(source, encoding, errs));
  }
  if (encoding !== undefined || errs !== undefined) {
    throw new TypeError(`${encoding !== undefined ? 'encoding' : 'errors'} without a string argument`);
  }
  if (source === undefined) return new C(0);
  if (dunder(source, '__bytes__') && name === 'bytes') return source.__bytes__();
  if (isInt(source)) {
    const n = smallIndex(source);
    if (n < 0) throw new ValueError('negative count');
    return new C(n);
  }
  let items;
  try { items = toIter(source); } catch (e) { throw new TypeError(`cannot convert '${typeName(source)}' object to ${name}`); }
  const out = [];
  for (let r = items.next(); !r.done; r = items.next()) {
    const b = index(r.value);
    if (b < 0 || b > 255) throw new ValueError(`${name === 'bytes' ? 'bytes' : 'byte'} must be in range(0, 256)`);
    out.push(b);
  }
  return C.from(out);
}
function bytes(...args) { return makeBytes('bytes', PyBytes, args); }
function bytearray(...args) { return makeBytes('bytearray', PyByteArray, args); }
function memoryview(obj) {
  if (!ArrayBuffer.isView(obj)) throw new TypeError(`memoryview: a bytes-like object is required, not '${typeName(obj)}'`);
  return new PyMemoryView(obj.buffer, obj.byteOffset, obj.byteLength);
}

// ---- containers -------------------------------------------------------------
function list(iterable = []) { return [...each(iterable)]; }
function tuple(iterable = []) { return iterable instanceof PyTuple ? iterable : PyTuple.make(each(iterable)); }
function set(iterable) { return new PySet(iterable === null ? each(null) : iterable); }
function frozenset(iterable) {
  return iterable instanceof PyFrozenSet ? iterable : new PyFrozenSet(iterable === null ? each(null) : iterable);
}
function dict(...args) {
  let kw = {};
  if (args[args.length - 1] instanceof Kwargs) kw = args.pop();
  else if (args.length === 2 && isPlain(args[1])) kw = args.pop();
  arity('dict', args, 0, 1);
  const d = new PyDict(args.length ? dictPairs(args[0]) : []);
  for (const k of Object.keys(kw)) d.set(k, kw[k]);
  return d;
}
function range(...args) {
  arity('range', args, 1, 3);
  const [a, b, s = 1] = args.map(smallIndex);
  if (s === 0) throw new ValueError('range() arg 3 must not be zero');
  return args.length === 1 ? new PyRange(0, a, 1) : new PyRange(a, b, s);
}
function slice(...args) {
  arity('slice', args, 1, 3);
  const [a, b = null, s = null] = args;
  return args.length === 1 ? new PySlice(null, a, null) : new PySlice(a, b, s);
}
function len(...args) {
  arity('len', args, 1);
  const [x] = args;
  if (typeof x === 'string') { let n = 0; for (const _ of x) n++; return n; } // eslint-disable-line no-unused-vars
  if (dunder(x, '__len__')) {
    const n = smallIndex(x.__len__());
    if (n < 0) throw new ValueError('__len__() should return >= 0');
    return n;
  }
  if (Array.isArray(x) || x instanceof PyRange || ArrayBuffer.isView(x)) return x.length === undefined ? x.byteLength : x.length;
  if (x instanceof Map || x instanceof Set) return x.size;
  if (isPlain(x)) return Object.keys(x).length;
  if (isObj(x) && typeof x !== 'function' && Number.isSafeInteger(x.length)) return x.length; // NodeList, arguments...
  throw new TypeError(`object of type '${typeName(x)}' has no len()`);
}

// ---- iteration --------------------------------------------------------------
function all(iterable) { for (const v of each(iterable)) if (!truth(v)) return false; return true; }
function any(iterable) { for (const v of each(iterable)) if (truth(v)) return true; return false; }

function iter(...args) {
  arity('iter', args, 1, 2);
  const [obj, sentinel] = args;
  if (args.length === 2) {
    if (!callable(obj)) throw new TypeError('iter(v, w): v must be callable');
    return new PyIterator('callable_iterator', () => {
      const value = call(obj);
      return eq(value, sentinel) ? { value: undefined, done: true } : { value, done: false };
    });
  }
  const it = toIter(obj);
  if (it === obj) return obj;
  const names = { bytes: 'bytes', bytearray: 'bytearray', dict: 'dict_key', str: 'str_' };
  const t = typeName(obj);
  return new PyIterator(`${names[t] || `${t}_`}iterator`, () => it.next());
}
function next(...args) {
  arity('next', args, 1, 2);
  const [it] = args;
  let r;
  if (isObj(it) && typeof it.__next__ === 'function') {
    try { return it.__next__(); } catch (e) {
      if (!(e instanceof StopIteration) || args.length < 2) throw e;
      return args[1];
    }
  }
  if (!isObj(it) || typeof it.next !== 'function') throw new TypeError(`'${typeName(it)}' object is not an iterator`);
  r = it.next();
  if (!r.done) return r.value;
  if (args.length === 2) return args[1];
  throw new StopIteration();
}
function aiter(obj) {
  if (isObj(obj) && typeof obj.__aiter__ === 'function') return obj.__aiter__();
  if (isObj(obj) && typeof obj[Symbol.asyncIterator] === 'function') return obj[Symbol.asyncIterator]();
  throw new TypeError(`'${typeName(obj)}' object is not an async iterable`);
}
function anext(...args) {
  arity('anext', args, 1, 2);
  const [it] = args;
  const own = isObj(it) && typeof it.__anext__ === 'function';
  if (!own && (!isObj(it) || typeof it.next !== 'function')) {
    throw new TypeError(`'${typeName(it)}' object is not an async iterator`);
  }
  return (async () => {
    if (own) {
      try { return await it.__anext__(); } catch (e) {
        if (!(e instanceof StopAsyncIteration) || args.length < 2) throw e;
        return args[1];
      }
    }
    const r = await it.next();
    if (!r.done) return r.value;
    if (args.length === 2) return args[1];
    throw new StopAsyncIteration();
  })();
}

const call = (f, ...args) => (typeof f === 'function' ? f(...args) : f.__call__(...args));
const needCallable = (f) => { if (!callable(f)) throw new TypeError(`'${typeName(f)}' object is not callable`); };

function enumerate(...args) {
  const [iterable, start = 0] = bind('enumerate', args, ['iterable', 'start'], 1);
  const it = toIter(iterable);
  let i = index(start);
  return new PyIterator('enumerate', () => {
    const r = it.next();
    if (r.done) return r;
    const value = PyTuple.make([i, r.value]);
    i = add(i, 1);
    return { value, done: false };
  });
}
function filter(...args) {
  arity('filter', args, 2);
  const [fn, iterable] = args;
  const it = toIter(iterable);
  return new PyIterator('filter', () => {
    for (;;) {
      const r = it.next();
      if (r.done) return r;
      if (isNone(fn)) { if (truth(r.value)) return { value: r.value, done: false }; continue; }
      needCallable(fn);
      if (truth(call(fn, r.value))) return { value: r.value, done: false };
    }
  });
}
function map(fn, ...iterables) {
  if (!iterables.length) throw new TypeError('map() must have at least two arguments.');
  const its = iterables.map(toIter);
  return new PyIterator('map', () => {
    const vals = [];
    for (const it of its) { const r = it.next(); if (r.done) return r; vals.push(r.value); }
    needCallable(fn);
    return { value: call(fn, ...vals), done: false };
  });
}
function zip(...args) {
  const [iterables, { strict = false }] = splitKw('zip', args, ['strict']);
  const its = iterables.map((x, i) => {
    try { return toIter(x); } catch (e) {
      if (isObj(x)) throw e;
      throw new TypeError(`'${typeName(x)}' object is not iterable`);
    }
  });
  const plural = (n) => (n === 1 ? ' 1' : `s 1-${n}`);
  return new PyIterator('zip', () => {
    if (!its.length) return { value: undefined, done: true };
    const vals = [];
    for (let i = 0; i < its.length; i++) {
      const r = its[i].next();
      if (!r.done) { vals.push(r.value); continue; }
      if (truth(strict)) {
        if (i > 0) throw new ValueError(`zip() argument ${i + 1} is shorter than argument${plural(i)}`);
        for (let j = 1; j < its.length; j++) {
          if (!its[j].next().done) throw new ValueError(`zip() argument ${j + 1} is longer than argument${plural(j)}`);
        }
      }
      return { value: undefined, done: true };
    }
    return { value: PyTuple.make(vals), done: false };
  });
}
function reversed(...args) {
  arity('reversed', args, 1);
  const [x] = args;
  if (dunder(x, '__reversed__')) return x.__reversed__();
  let at, n;
  if (typeof x === 'string' || isDict(x)) { const items = list(x); n = items.length; at = (i) => items[i]; }
  else if (Array.isArray(x) || x instanceof PyRange || x instanceof Uint8Array) { n = x.length; at = (i) => x[i]; }
  else if (dunder(x, '__getitem__') && dunder(x, '__len__')) { n = len(x); at = (i) => x.__getitem__(i); }
  else throw new TypeError(`'${typeName(x)}' object is not reversible`);
  return new PyIterator('reversed', () => (n > 0 ? { value: at(--n), done: false } : { value: undefined, done: true }));
}

function extreme(name, op, args) {
  if (!args.length) throw new TypeError(`${name} expected at least 1 argument, got 0`);
  const [pos, kw] = splitKw(name, args, ['key', 'default']);
  if (!pos.length) throw new TypeError(`${name} expected at least 1 argument, got 0`);
  if (pos.length > 1 && has(kw, 'default')) {
    throw new TypeError(`Cannot specify a default for ${name}() with multiple positional arguments`);
  }
  const key = isNone(kw.key) ? null : kw.key;
  let found = false, best, bestKey;
  for (const v of each(pos.length === 1 ? pos[0] : pos)) {
    const k = key ? call(key, v) : v;
    if (!found || compare(op, k, bestKey)) { best = v; bestKey = k; found = true; }
  }
  if (found) return best;
  if (has(kw, 'default')) return kw.default;
  throw new ValueError(`${name}() iterable argument is empty`);
}
function max(...args) { return extreme('max', '>', args); }
function min(...args) { return extreme('min', '<', args); }

function sorted(...args) {
  const [pos, kw] = splitKw('sorted', args, ['key', 'reverse']);
  if (pos.length !== 1) throw new TypeError(`sorted expected 1 argument, got ${pos.length}`);
  const items = list(pos[0]).map((v) => ({ v, k: isNone(kw.key) ? v : call(kw.key, v) }));
  const rev = truth(kw.reverse);
  items.sort(rev ? (a, b) => (compare('<', b.k, a.k) ? -1 : compare('<', a.k, b.k) ? 1 : 0)
    : (a, b) => (compare('<', a.k, b.k) ? -1 : compare('<', b.k, a.k) ? 1 : 0));
  return items.map((o) => o.v);
}

// ---- objects, attributes and types --------------------------------------------
function callable(x) { return typeof x === 'function' || !!dunder(x, '__call__'); }

const attrName = (fn, name) => {
  if (typeof name !== 'string') throw new TypeError(`attribute name must be string, not '${typeName(name)}'`);
  return name;
};
const noAttr = (obj, name) => new AttributeError(isClass(obj) ? `type object '${className(obj)}' has no attribute '${name}'`
  : `'${typeName(obj)}' object has no attribute '${name}'`);
const canRead = (obj, name) => !isNone(obj) && name in Object(obj);

function getattr(...args) {
  arity('getattr', args, 2, 3);
  const [obj, name] = args;
  attrName('getattr', name);
  if (canRead(obj, name)) {
    try {
      const v = obj[name];
      // An inherited method comes back bound, so it can be called on its own.
      return typeof v === 'function' && !isClass(v) && !has(Object(obj), name) ? v.bind(obj) : v;
    } catch (e) { if (!(e instanceof AttributeError)) throw e; }
  }
  if (args.length === 3) return args[2];
  throw noAttr(obj, name);
}
function hasattr(obj, name) {
  attrName('hasattr', name);
  if (!canRead(obj, name)) return false;
  try { void obj[name]; return true; } catch (e) { if (e instanceof AttributeError) return false; throw e; }
}
function setattr(...args) {
  arity('setattr', args, 3);
  const [obj, name, value] = args;
  attrName('setattr', name);
  if (!isObj(obj)) throw noAttr(obj, name);
  let ok;
  // Plain assignment to __proto__ would swap the prototype instead of storing a value.
  if (name === '__proto__') ok = Reflect.defineProperty(obj, name, { value, writable: true, enumerable: true, configurable: true });
  else ok = Reflect.set(obj, name, value);
  if (!ok) throw new AttributeError(`'${typeName(obj)}' object attribute '${name}' is read-only`);
  return null;
}
function delattr(...args) {
  arity('delattr', args, 2);
  const [obj, name] = args;
  attrName('delattr', name);
  if (!isObj(obj) || !has(obj, name)) throw noAttr(obj, name);
  if (!Reflect.deleteProperty(obj, name)) throw new AttributeError(`'${typeName(obj)}' object attribute '${name}' is read-only`);
  return null;
}
function dir(...args) {
  if (!args.length) throw new RuntimeError('dir() without arguments needs access to the caller\'s scope, which JavaScript does not provide');
  const [obj] = args;
  if (dunder(obj, '__dir__')) return sorted(obj.__dir__());
  const names = new Set();
  for (let o = isNone(obj) ? null : Object(obj); o && o !== Object.prototype && o !== Function.prototype; o = Object.getPrototypeOf(o)) {
    for (const n of Object.getOwnPropertyNames(o)) if (!/^\d+$/.test(n)) names.add(n);
  }
  return sorted([...names]);
}
function vars(...args) {
  if (!args.length) return locals();
  const [obj] = args;
  if (!isObj(obj) || (builtinName(obj) && !isPlain(obj) && typeof obj !== 'function')) {
    throw new TypeError('vars() argument must have __dict__ attribute');
  }
  return new PyDict(Object.entries(obj));
}
function globals() { return globalThis; }
function locals() {
  throw new RuntimeError("locals() needs access to the caller's scope, which JavaScript does not provide");
}

/** Python object base class: `class A extends py.object {}`. */
function object() { if (!new.target) return new object(); } // eslint-disable-line no-constructor-return, new-cap

const NATIVE = new Map([[Number, (x) => typeof x === 'number'], [String, (x) => typeof x === 'string'],
  [Boolean, (x) => typeof x === 'boolean'], [Object, () => true],
  ...(typeof BigInt === 'function' ? [[BigInt, (x) => typeof x === 'bigint']] : [])]);

function eachClass(cls, test, message) {
  if (Array.isArray(cls)) return cls.some((c) => eachClass(c, test, message));
  if (typeof cls !== 'function') throw new TypeError(message);
  return test(cls);
}
function isinstance(...args) {
  arity('isinstance', args, 2);
  const [obj, cls] = args;
  return eachClass(cls, (C) => {
    if (C === object) return true;
    if (C === types.type) return isClass(obj);
    if (typeNames.has(C)) {
      const n = builtinName(obj), want = typeNames.get(C);
      return n === want || (want === 'int' && n === 'bool') || (want === 'dict' && obj instanceof Map) ||
        (want === 'list' && Array.isArray(obj) && !(obj instanceof PyTuple)) ||
        (isObj(obj) && typeof C.prototype === 'object' && C.prototype !== null && obj instanceof C);
    }
    if (NATIVE.has(C)) return NATIVE.get(C)(obj);
    return obj instanceof C;
  }, 'isinstance() arg 2 must be a type, a tuple of types, or a union');
}
function issubclass(...args) {
  arity('issubclass', args, 2);
  const [cls, info] = args;
  if (!isClass(cls)) throw new TypeError('issubclass() arg 1 must be a class');
  return eachClass(info, (C) => C === object || C === cls || (cls === bool && C === int) ||
    (!!C.prototype && Object.prototype.isPrototypeOf.call(C.prototype, cls.prototype || {})),
  'issubclass() arg 2 must be a class, a tuple of classes, or a union');
}

const placeholders = new Map();
/** The type called `name`, for types that have no built-in constructor. */
function namedType(name) {
  if (types[name]) return types[name];
  if (!placeholders.has(name)) {
    const T = { [name]() { throw new TypeError(`cannot create '${name}' instances`); } }[name];
    placeholders.set(name, T);
    typeNames.set(T, name);
  }
  return placeholders.get(name);
}

function type(...args) {
  if (args.length === 1) {
    const n = builtinName(args[0]);
    return n ? namedType(n) : args[0].constructor || object;
  }
  if (args.length !== 3) throw new TypeError('type() takes 1 or 3 arguments');
  const [name, bases, ns] = args;
  if (typeof name !== 'string') throw new TypeError(`type.__new__() argument 1 must be str, not ${typeName(name)}`);
  if (!Array.isArray(bases)) throw new TypeError(`type.__new__() argument 2 must be tuple, not ${typeName(bases)}`);
  if (!isDict(ns)) throw new TypeError(`type.__new__() argument 3 must be dict, not ${typeName(ns)}`);
  const Base = bases[0] || object;
  const C = {
    [name]: class extends Base {
      constructor(...a) { super(...a); if (new.target === C && dunder(this, '__init__')) this.__init__(...a); }
    },
  }[name];
  for (const B of bases.slice(1).reverse()) { // mix in the extra bases
    const own = Object.getOwnPropertyDescriptors(B.prototype);
    delete own.constructor;
    for (const k of Object.keys(own)) if (!(k in C.prototype)) Object.defineProperty(C.prototype, k, own[k]);
  }
  for (const [k, v] of dictPairs(ns)) {
    const def = (target, value) => Object.defineProperty(target, k, { value, writable: true, configurable: true });
    if (v instanceof PyProperty) Object.defineProperty(C.prototype, k, v);
    else if (v instanceof PyClassMethod || v instanceof PyStaticMethod) {
      Object.defineProperty(C, k, { get() { return v.__get__(null, this); }, configurable: true });
      Object.defineProperty(C.prototype, k, { get() { return v.__get__(this, this.constructor); }, configurable: true });
    } else if (typeof v === 'function' && !isClass(v)) def(C.prototype, function method(...a) { return v(this, ...a); });
    else { def(C.prototype, v); def(C, v); }
  }
  return C;
}

function pySuper(...args) {
  if (args.length !== 2) {
    throw new RuntimeError('super(): no arguments; use super(type, obj), or the JavaScript super keyword inside a class');
  }
  const [cls, obj] = args;
  const isStatic = typeof obj === 'function';
  if (typeof cls !== 'function') throw new TypeError(`super() argument 1 must be a type, not ${typeName(cls)}`);
  if (!(isStatic ? obj === cls || issubclass(obj, cls) : obj instanceof cls)) {
    throw new TypeError('super(type, obj): obj must be an instance or subtype of type');
  }
  const parent = Object.getPrototypeOf(isStatic ? cls : cls.prototype);
  return new Proxy(Object.create(null), {
    has: (_, p) => p in parent,
    get(_, p) {
      if (!(p in parent)) {
        if (typeof p === 'symbol') return undefined;
        throw new AttributeError(`'super' object has no attribute '${p}'`);
      }
      const v = Reflect.get(parent, p, obj);
      return typeof v === 'function' ? v.bind(obj) : v;
    },
  });
}
Object.defineProperty(pySuper, 'name', { value: 'super' });

/** Also a valid JS property descriptor: Object.defineProperty(proto, 'x', property(fget)). */
class PyProperty {
  constructor(fget = null, fset = null, fdel = null, doc = null) {
    Object.assign(this, { fget, fset, fdel, __doc__: doc, enumerable: false, configurable: true });
    this.get = function get() {
      if (isNone(fget)) throw new AttributeError('property has no getter');
      return fget.call(this, this);
    };
    this.set = function set(v) { // eslint-disable-line no-shadow
      if (isNone(fset)) throw new AttributeError('property has no setter');
      fset.call(this, this, v);
    };
  }
  getter(f) { return new PyProperty(f, this.fset, this.fdel, this.__doc__); }
  setter(f) { return new PyProperty(this.fget, f, this.fdel, this.__doc__); }
  deleter(f) { return new PyProperty(this.fget, this.fset, f, this.__doc__); }
  __get__(obj) { return isNone(obj) ? this : this.get.call(obj); }
  __set__(obj, v) { this.set.call(obj, v); }
  __delete__(obj) {
    if (isNone(this.fdel)) throw new AttributeError('property has no deleter');
    this.fdel.call(obj, obj);
  }
}
class PyClassMethod {
  constructor(f) { this.__func__ = f; }
  __get__(obj, cls) { const C = cls || obj.constructor; return (...a) => this.__func__.call(C, C, ...a); }
}
class PyStaticMethod {
  constructor(f) { this.__func__ = f; }
  __get__() { return this.__func__; }
  __call__(...a) { return this.__func__(...a); }
}
function property(...args) { return new PyProperty(...bind('property', args, ['fget', 'fset', 'fdel', 'doc'])); }
function classmethod(f) { arity('classmethod', [...arguments], 1); return new PyClassMethod(f); }
function staticmethod(f) { arity('staticmethod', [...arguments], 1); return new PyStaticMethod(f); }

// ---- running code ---------------------------------------------------------------
// eval/exec/compile take JavaScript source. As in Python, never pass them untrusted text.
class PyCode {
  constructor(source, filename, mode) { Object.assign(this, { source, filename, mode }); Object.freeze(this); }
  __repr__() { return `<code object <module>, file ${JSON.stringify(this.filename)}>`; }
}
const wrap = {
  eval: (src) => `with(__scope__){return (${src}\n)}`,
  exec: (src) => `with(__scope__){${src}\n}`,
};
const build = (src, mode, filename) =>
  new Function('__scope__', `${wrap[mode](src)}\n//# sourceURL=${String(filename).replace(/\s/g, '_')}`); // eslint-disable-line no-new-func

function makeScope(globalsArg, localsArg) {
  const layers = [localsArg, globalsArg].filter((d) => !isNone(d));
  for (const d of layers) if (!isDict(d)) throw new TypeError(`globals must be a dict, not ${typeName(d)}`);
  const holds = (d, k) => (d instanceof Map ? d.has(k) : has(d, k));
  const target = layers[0];
  return new Proxy(Object.create(null), {
    has: (_, k) => k !== '__scope__' && typeof k === 'string',
    get(_, k) {
      if (typeof k === 'symbol') return undefined;
      for (const d of layers) if (holds(d, k)) return d instanceof Map ? d.get(k) : d[k];
      if (has(py, k)) return py[k];
      if (k in globalThis) return globalThis[k];
      throw new NameError(`name '${k}' is not defined`);
    },
    set(_, k, v) {
      if (!target) globalThis[k] = v;
      else if (target instanceof Map) target.set(k, v);
      else Object.defineProperty(target, k, { value: v, writable: true, enumerable: true, configurable: true });
      return true;
    },
  });
}
function runCode(name, mode, args) {
  const [source, g, l] = bind(name, args, ['source', 'globals', 'locals'], 1);
  if (source instanceof PyCode) return build(source.source, source.mode === 'eval' ? 'eval' : 'exec', source.filename)(makeScope(g, l));
  if (typeof source !== 'string') throw new TypeError(`${name}() arg 1 must be a string, bytes or code object`);
  return build(mode === 'eval' ? source.trim() : source, mode, '<string>')(makeScope(g, l));
}
const pyEval = { eval: (...args) => runCode('eval', 'eval', args) }.eval;
function exec(...args) { runCode('exec', 'exec', args); return null; }
function compile(...args) {
  const [source, filename, mode] = bind('compile', args, ['source', 'filename', 'mode'], 3);
  if (typeof source !== 'string') throw new TypeError('compile() arg 1 must be a string, bytes or AST object');
  if (!['eval', 'exec', 'single'].includes(mode)) throw new ValueError("compile() mode must be 'exec', 'eval' or 'single'");
  build(source, mode === 'eval' ? 'eval' : 'exec', filename); // reports syntax errors now
  return new PyCode(source, filename, mode);
}
function breakpoint() { debugger; return null; } // eslint-disable-line no-debugger
function __import__(name) {
  if (!isNode) throw new RuntimeError('__import__() is only available in Node.js');
  const path = require('path');
  return require('module').createRequire(path.join(process.cwd(), 'index.js'))(name);
}

function help(...args) {
  const [obj] = args;
  if (!args.length) { print('Call help(thing), for example help(sorted). Available:\n', Object.keys(docs).join(', ')); return null; }
  const name = typeof obj === 'string' ? obj : typeof obj === 'function' ? typeNames.get(obj) || obj.name : typeName(obj);
  const known = has(docs, name) && (typeof obj !== 'function' || obj === py[name]);
  if (known) {
    const kind = types[name] ? 'class' : 'built-in function';
    print(`Help on ${kind} ${name}:\n\n${docs[name][0]}\n    ${docs[name][1]}`);
  } else if (typeof obj === 'string') print(`No documentation found for ${repr(obj)}.`);
  else {
    const doc = isObj(obj) && obj.__doc__;
    print(`Help on ${typeof obj === 'function' ? (isClass(obj) ? 'class' : 'function') : `${typeName(obj)} object`} ${name}:\n`);
    print(doc || dir(obj).join('\n'));
  }
  return null;
}

const None = null;
const True = true;
const False = false;

const {
  BaseException, Exception, SyntaxError, ArithmeticError, EOFError, LookupError, IndexError, KeyError, OSError,
  FileExistsError, FileNotFoundError, IsADirectoryError, PermissionError, NotImplementedError, UnicodeDecodeError,
  UnicodeEncodeError,
} = errors;

const py = {
  abs, aiter, all, anext, any, ascii, bin, bool, breakpoint, bytearray, bytes, callable, chr, classmethod, compile,
  complex, delattr, dict, dir, divmod, enumerate, eval: pyEval, exec, filter, float, format, frozenset, getattr,
  globals, hasattr, hash, help, hex, id, input, int, isinstance, issubclass, iter, len, list, locals, map, max,
  memoryview, min, next, object, oct, open, ord, pow, print, property, range, repr, reversed, round, set, setattr,
  slice, sorted, staticmethod, str, sum, super: pySuper, tuple, type, vars, zip, __import__,
};
const constants = { None, True, False, NotImplemented, Ellipsis };

for (const name of ['bool', 'bytearray', 'bytes', 'classmethod', 'complex', 'dict', 'enumerate', 'filter', 'float',
  'frozenset', 'int', 'list', 'map', 'memoryview', 'object', 'property', 'range', 'reversed', 'set', 'slice',
  'staticmethod', 'str', 'super', 'tuple', 'type', 'zip']) {
  types[name] = py[name];
  typeNames.set(py[name], name);
}
for (const [C, name] of [[PyProperty, 'property'], [PyClassMethod, 'classmethod'], [PyStaticMethod, 'staticmethod'],
  [PyCode, 'code']]) typeNames.set(C, name);
for (const f of Object.values(py)) if (!typeNames.has(f)) builtinFunctions.add(f);
Object.assign(py, constants, errors, { kwargs });

// Spelled out so that `import { range } from 'pyglobal'` works from ES modules.
module.exports = {
  abs, aiter, all, anext, any, ascii, bin, bool, breakpoint, bytearray, bytes, callable, chr, classmethod, compile,
  complex, delattr, dict, dir, divmod, enumerate, eval: pyEval, exec, filter, float, format, frozenset, getattr,
  globals, hasattr, hash, help, hex, id, input, int, isinstance, issubclass, iter, len, list, locals, map, max,
  memoryview, min, next, object, oct, open, ord, pow, print, property, range, repr, reversed, round, set, setattr,
  slice, sorted, staticmethod, str, sum, super: pySuper, tuple, type, vars, zip, __import__,
  None, True, False, NotImplemented, Ellipsis, kwargs,
  BaseException, Exception, TypeError, SyntaxError, ArithmeticError, OverflowError, ZeroDivisionError, AttributeError,
  EOFError, LookupError, IndexError, KeyError, NameError, OSError, FileExistsError, FileNotFoundError,
  IsADirectoryError, PermissionError, RuntimeError, NotImplementedError, StopIteration, StopAsyncIteration, ValueError,
  UnicodeDecodeError, UnicodeEncodeError,
};
