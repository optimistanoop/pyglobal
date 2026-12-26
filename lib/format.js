'use strict';
// format(): Python's format-spec mini-language.
const { ValueError, TypeError, OverflowError } = require('./errors');
const { isInt, isNum, toFloat, floatRepr, scaledRound, typeName, str, repr, dunder, PyComplex } = require('./core');

const SPEC = /^(?:(.)?([<>=^]))?([-+ ])?(z)?(#)?(0)?(\d+)?([,_])?(?:\.(\d+))?(.)?$/su;

function fixed(x, p) {
  const s = scaledRound(x, p).toString().padStart(p + 1, '0');
  return p ? `${s.slice(0, -p)}.${s.slice(-p)}` : s;
}
/** p + 1 significant digits and the decimal exponent. */
function sci(x, p) {
  if (x === 0) return { digits: '0'.repeat(p + 1), exp: 0 };
  let exp = Number(x.toExponential().split('e')[1]);
  let q = scaledRound(x, p - exp).toString();
  if (q.length < p + 1) q = scaledRound(x, p - --exp).toString();
  if (q.length > p + 1) { exp++; q = q.slice(0, p + 1); }
  return { digits: q, exp };
}
const expText = (exp) => `e${exp < 0 ? '-' : '+'}${String(Math.abs(exp)).padStart(2, '0')}`;
const joinDigits = (d, alt) => (d.length > 1 ? `${d[0]}.${d.slice(1)}` : d + (alt ? '.' : ''));
const strip = (s) => (s.includes('.') ? s.replace(/\.?0+$/, '') : s);

/** Body of a finite, non-negative float. */
function floatBody(x, type, prec, alt) {
  switch (type) {
    case 'f': case '%': {
      const s = fixed(x, prec === undefined ? 6 : prec);
      return s + (alt && !s.includes('.') ? '.' : '') + (type === '%' ? '%' : '');
    }
    case 'e': {
      const { digits, exp } = sci(x, prec === undefined ? 6 : prec);
      return joinDigits(digits, alt) + expText(exp);
    }
    default: { // 'g', 'n', or no type
      if (!type && prec === undefined) return floatRepr(x);
      const p = prec === undefined ? 6 : prec || 1;
      const { digits, exp } = sci(x, p - 1);
      if (exp < -4 || exp >= (type ? p : p - 1)) {
        const m = joinDigits(digits, alt);
        return (alt ? m : strip(m)) + expText(exp);
      }
      let s = fixed(x, Math.max(p - 1 - exp, 0));
      if (alt) return s.includes('.') ? s : `${s}.`;
      s = strip(s);
      return !type && !s.includes('.') ? `${s}.0` : s;
    }
  }
}

function group(digits, sep, size) {
  let out = '';
  for (let i = digits.length; i > 0; i -= size) out = digits.slice(Math.max(0, i - size), i) + (out && sep + out);
  return out;
}

function format(value, spec = '') {
  if (dunder(value, '__format__')) return value.__format__(spec);
  if (typeof spec !== 'string') throw new TypeError(`format() argument 2 must be str, not ${typeName(spec)}`);
  if (spec === '') return str(value);
  const tn = typeName(value);
  if (!isNum(value) && typeof value !== 'string' && !(value instanceof PyComplex)) {
    throw new TypeError(`unsupported format string passed to ${tn}.__format__`);
  }
  const m = SPEC.exec(spec);
  if (!m) throw new ValueError(`Invalid format specifier '${spec}' for object of type '${tn}'`);
  let [, fill, align, sign, z, alt, zero, width, sep, prec, type] = m;
  width = width === undefined ? 0 : Number(width);
  prec = prec === undefined ? undefined : Number(prec);
  if (zero) { if (!fill) fill = '0'; if (!align) align = typeof value === 'string' ? '<' : '='; }
  if (!fill) fill = ' ';
  const unknown = () => new ValueError(`Unknown format code '${type}' for object of type '${tn === 'bool' ? 'int' : tn}'`);

  const pad = (s, dflt) => {
    const n = width - Array.from(s).length;
    if (n <= 0) return s;
    const a = align || dflt;
    if (a === '<') return s + fill.repeat(n);
    if (a === '^') return fill.repeat(n >> 1) + s + fill.repeat(n - (n >> 1));
    return fill.repeat(n) + s;
  };

  if (typeof value === 'string') {
    if (type && type !== 's') throw unknown();
    if (sign) throw new ValueError(`${sign === ' ' ? 'Space' : 'Sign'} not allowed in string format specifier`);
    if (alt) throw new ValueError('Alternate form (#) not allowed in string format specifier');
    if (align === '=') throw new ValueError("'=' alignment not allowed in string format specifier");
    if (sep) throw new ValueError(`Cannot specify '${sep}' with 's'.`);
    return pad(prec === undefined ? value : Array.from(value).slice(0, prec).join(''), '<');
  }

  if (value instanceof PyComplex) {
    if (type && !'eEfFgGn'.includes(type)) throw unknown();
    if (align === '=' ) throw new ValueError("'=' alignment flag is not allowed in complex format specifier");
    const sub = `${alt || ''}${sep || ''}${prec === undefined ? '' : `.${prec}`}${type || ''}`;
    const part = (x, s) => {
      if (type || prec !== undefined) return format(new FloatBox(x), s + sub);
      return (x < 0 || Object.is(x, -0) ? '' : s === '+' ? '+' : s === ' ' ? ' ' : '') + floatRepr(x).replace(/\.0$/, '');
    };
    const bare = !type && value.real === 0 && !Object.is(value.real, -0);
    const text = bare ? `${part(value.imag, sign || '')}j` : `${part(value.real, sign || '')}${part(value.imag, '+')}j`;
    return pad(type || bare ? text : `(${text})`, '>');
  }

  let neg, body, prefix = '', size = 3, suffix = '';
  if (isInt(value) && (!type || 'bcdnoxX'.includes(type))) {
    if (prec !== undefined) throw new ValueError('Precision not allowed in integer format specifier');
    if (z) throw new ValueError('Negative zero coercion (z) not allowed in format specifier with integer presentation type');
    const n = BigInt(value);
    if (type === 'c') {
      if (sign) throw new ValueError("Sign not allowed with integer format specifier 'c'");
      if (n < 0n || n > 0x10ffffn) throw new OverflowError('%c arg not in range(0x110000)');
      return pad(String.fromCodePoint(Number(n)), '>');
    }
    if (type === 'n' && sep) throw new ValueError(`Cannot specify '${sep}' with 'n'.`);
    const radix = { b: 2, o: 8, x: 16, X: 16 }[type] || 10;
    if (radix !== 10) {
      if (sep === ',') throw new ValueError(`Cannot specify ',' with '${type}'.`);
      size = 4;
    }
    neg = n < 0n;
    body = (neg ? -n : n).toString(radix);
    if (type === 'X') body = body.toUpperCase();
    if (alt && radix !== 10) prefix = `0${type}`;
  } else {
    if (type && !'eEfFgGn%'.includes(type)) throw unknown();
    if (type === 'n' && sep) throw new ValueError(`Cannot specify '${sep}' with 'n'.`);
    let x = toFloat(value);
    if (type === '%') x *= 100;
    neg = x < 0 || Object.is(x, -0);
    x = Math.abs(x);
    const lower = type && type.toLowerCase();
    body = Number.isFinite(x) ? floatBody(x, lower, prec, alt) : floatRepr(x) + (type === '%' ? '%' : '');
    if (z && neg && !/[1-9]/.test(body.split('e')[0]) && Number.isFinite(x)) neg = false;
    if (type && 'EFG'.includes(type)) body = body.toUpperCase();
    const cut = body.search(/[^0-9]/);
    if (cut >= 0) { suffix = body.slice(cut); body = body.slice(0, cut); }
  }
  const head = (neg ? '-' : sign === '+' || sign === ' ' ? sign : '') + prefix;
  if (fill === '0' && align === '=' && body) {
    let digits = body;
    const show = () => (sep ? group(digits, sep, size) : digits);
    const room = width - head.length - suffix.length;
    if (!sep) digits = digits.padStart(room, '0');
    else while (show().length < room) digits = `0${digits}`;
    return head + show() + suffix;
  }
  const text = (sep ? group(body, sep, size) : body) + suffix;
  if (align === '=') return head + fill.repeat(Math.max(0, width - head.length - Array.from(text).length)) + text;
  return pad(head + text, '>');
}

/** Formats a whole number as the float it is (used for complex parts). */
class FloatBox {
  constructor(x) { this.x = x; }
  __format__(spec) {
    return /[a-zA-Z%]$/.test(spec) || !Number.isInteger(this.x) ? format(this.x, spec) : format(this.x, `${spec}g`);
  }
}

module.exports = { format, repr };
