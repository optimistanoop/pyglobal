'use strict';
// print(), input() and open(). Everything Node-specific is loaded on demand so
// the rest of the package also runs in a browser.
const E = require('./errors');
const { TypeError, ValueError } = E;
const { splitKw, bind, isNone, str, repr, typeName, each, encode, decode, smallIndex, PyBytes } = require('./core');

const isNode = typeof process !== 'undefined' && !!(process.versions && process.versions.node);
const fs = () => {
  if (!isNode) throw new E.OSError('files are only available in Node.js');
  return require('fs');
};

let pending = ''; // browser consoles can only write whole lines
function writeOut(text) {
  if (isNode) { process.stdout.write(text); return; }
  const lines = (pending + text).split('\n');
  pending = lines.pop();
  for (const l of lines) console.log(l);
}

function print(...args) {
  const [values, kw] = splitKw('print', args, ['sep', 'end', 'file', 'flush'], 0);
  for (const k of ['sep', 'end']) {
    if (!isNone(kw[k]) && typeof kw[k] !== 'string') {
      throw new TypeError(`${k} must be None or a string, not ${typeName(kw[k])}`);
    }
  }
  const text = values.map(str).join(isNone(kw.sep) ? ' ' : kw.sep) + (isNone(kw.end) ? '\n' : kw.end);
  if (isNone(kw.file)) writeOut(text);
  else kw.file.write(text);
  if (kw.flush && kw.file && typeof kw.file.flush === 'function') kw.file.flush();
  return null;
}

function input(prompt = '') {
  const text = str(prompt);
  if (!isNode) {
    if (typeof globalThis.prompt !== 'function') throw new E.RuntimeError('input() is not available here');
    const answer = globalThis.prompt(text);
    if (answer === null) throw new E.EOFError('EOF when reading a line');
    return answer;
  }
  if (text) process.stdout.write(text);
  const bytes = [];
  const one = new Uint8Array(1);
  for (;;) {
    let n = 0;
    try { n = fs().readSync(0, one, 0, 1, null); } catch (e) {
      if (e.code === 'EAGAIN') { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 10); continue; }
      if (e.code !== 'EOF') throw e;
    }
    if (n === 0) {
      if (!bytes.length) throw new E.EOFError('EOF when reading a line');
      break;
    }
    if (one[0] === 10) break;
    bytes.push(one[0]);
  }
  if (bytes[bytes.length - 1] === 13) bytes.pop();
  return decode(Uint8Array.from(bytes));
}

const OS_ERRORS = {
  ENOENT: ['FileNotFoundError', 2, 'No such file or directory'],
  EEXIST: ['FileExistsError', 17, 'File exists'],
  EISDIR: ['IsADirectoryError', 21, 'Is a directory'],
  EACCES: ['PermissionError', 13, 'Permission denied'],
  EPERM: ['PermissionError', 13, 'Permission denied'],
};
function osError(e, file) {
  const known = OS_ERRORS[e.code];
  if (!known) return e;
  const err = new E[known[0]](`[Errno ${known[1]}] ${known[2]}: ${repr(file)}`);
  err.errno = known[1];
  err.filename = file;
  return err;
}

/** The object open() returns. Synchronous, like Python's. */
class PyFile {
  constructor(name, mode, opts) {
    const kinds = [...mode].filter((c) => 'rwxa'.includes(c));
    if (/[^rwxabt+]/.test(mode) || new Set(mode).size !== mode.length) throw new ValueError(`invalid mode: '${mode}'`);
    if (kinds.length !== 1) throw new ValueError('must have exactly one of create/read/write/append mode');
    this.binary = mode.includes('b');
    if (this.binary && mode.includes('t')) throw new ValueError("can't have text and binary mode at once");
    if (this.binary) {
      for (const k of ['encoding', 'errors', 'newline']) {
        if (!isNone(opts[k])) throw new ValueError(`binary mode doesn't take ${k === 'encoding' || k === 'errors' ? 'an' : 'a'} ${k} argument`);
      }
    }
    if (!isNone(opts.newline) && !['', '\n', '\r', '\r\n'].includes(opts.newline)) {
      throw new ValueError(`illegal newline value: ${repr(opts.newline)}`);
    }
    this.name = name;
    this.mode = mode;
    this.encoding = isNone(opts.encoding) ? 'utf-8' : opts.encoding;
    this.errors = isNone(opts.errors) ? 'strict' : opts.errors;
    this.newline = isNone(opts.newline) ? null : opts.newline;
    this.closed = false;
    this._read = kinds[0] === 'r' || mode.includes('+');
    this._write = kinds[0] !== 'r' || mode.includes('+');
    this._append = kinds[0] === 'a';
    this._pos = 0;
    this._text = null; // decoded text from _pos on, consumed up to _at
    this._at = 0;
    if (!this.binary) encode('', this.encoding); // reject unknown encodings before touching the file
    const flags = kinds[0] + (mode.includes('+') ? '+' : '');
    try {
      this._fd = typeof name === 'number' ? name : fs().openSync(name, flags === 'x' ? 'wx' : flags === 'x+' ? 'wx+' : flags);
      if (fs().fstatSync(this._fd).isDirectory()) {
        fs().closeSync(this._fd);
        throw Object.assign(new Error(), { code: 'EISDIR' });
      }
    } catch (e) { throw osError(e, name); }
    if (this._append) this._pos = this._size();
  }

  readable() { return this._read; }
  writable() { return this._write; }
  seekable() { return true; }
  fileno() { return this._fd; }
  _size() { return fs().fstatSync(this._fd).size; }
  _check(kind) {
    if (this.closed) throw new ValueError('I/O operation on closed file.');
    if (kind && !this[`_${kind}`]) throw new E.OSError(`not ${kind === 'read' ? 'readable' : 'writable'}`);
  }
  _bytes(n) {
    const buf = new Uint8Array(Math.max(0, Math.min(n, this._size() - this._pos)));
    let got = 0;
    while (got < buf.length) {
      const r = fs().readSync(this._fd, buf, got, buf.length - got, this._pos + got);
      if (!r) break;
      got += r;
    }
    return buf.subarray(0, got);
  }
  /** Turn text consumed so far into a byte position and drop the buffer. */
  _sync() {
    if (this._text === null) return;
    this._pos += encode(this._text.slice(0, this._at), this.encoding, 'replace').length;
    this._text = null;
    this._at = 0;
  }
  _load() {
    if (this._text === null) { this._text = decode(this._bytes(Infinity), this.encoding, this.errors); this._at = 0; }
  }

  read(size = -1) {
    this._check('read');
    const n = isNone(size) ? -1 : smallIndex(size);
    if (this.binary) {
      const b = this._bytes(n < 0 ? Infinity : n);
      this._pos += b.length;
      return PyBytes.from(b);
    }
    this._load();
    const t = this._text;
    let out = '';
    for (let count = 0; this._at < t.length && (n < 0 || count < n); count++) {
      if (n < 0) {
        out = t.slice(this._at);
        this._at = t.length;
        return this.newline === null ? out.replace(/\r\n?/g, '\n') : out;
      }
      let ch = String.fromCodePoint(t.codePointAt(this._at));
      this._at += ch.length;
      if (this.newline === null && ch === '\r') { if (t[this._at] === '\n') this._at++; ch = '\n'; }
      out += ch;
    }
    return out;
  }

  readline(size = -1) {
    this._check('read');
    const limit = isNone(size) || size < 0 ? Infinity : size;
    if (this.binary) {
      const parts = [];
      let total = 0;
      while (total < limit) {
        const chunk = this._bytes(Math.min(8192, limit - total));
        if (!chunk.length) break;
        const nl = chunk.indexOf(10);
        const part = nl < 0 ? chunk : chunk.subarray(0, nl + 1);
        this._pos += part.length;
        total += part.length;
        parts.push(...part);
        if (nl >= 0) break;
      }
      return PyBytes.from(parts);
    }
    this._load();
    const t = this._text;
    const start = this._at;
    let end;
    if (this.newline === null || this.newline === '') {
      const re = /\r\n|\r|\n/g;
      re.lastIndex = start;
      end = re.exec(t) ? re.lastIndex : t.length;
    } else {
      const i = t.indexOf(this.newline, start);
      end = i < 0 ? t.length : i + this.newline.length;
    }
    if (end - start > limit) end = start + limit;
    this._at = end;
    const line = t.slice(start, end);
    return this.newline === null ? line.replace(/\r\n?$/, '\n') : line;
  }

  readlines() { return [...this]; }

  write(data) {
    this._check('write');
    let bytes;
    if (this.binary) {
      if (!(data instanceof Uint8Array)) throw new TypeError(`a bytes-like object is required, not '${typeName(data)}'`);
      bytes = data;
    } else {
      if (typeof data !== 'string') throw new TypeError(`write() argument must be str, not ${typeName(data)}`);
      const eol = this.newline === null ? (process.platform === 'win32' ? '\r\n' : '\n') : this.newline || '\n';
      bytes = encode(eol === '\n' ? data : data.replace(/\n/g, eol), this.encoding, this.errors);
    }
    this._sync();
    if (this._append) this._pos = this._size();
    for (let done = 0; done < bytes.length;) {
      const n = fs().writeSync(this._fd, bytes, done, bytes.length - done, this._append ? null : this._pos);
      done += n;
      this._pos += n;
    }
    return this.binary ? bytes.length : Array.from(data).length;
  }
  writelines(lines) { for (const l of each(lines)) this.write(l); }

  seek(offset, whence = 0) {
    this._check();
    this._sync();
    const to = smallIndex(offset) + (whence === 1 ? this._pos : whence === 2 ? this._size() : 0);
    if (to < 0) throw new ValueError(`negative seek value ${to}`);
    this._pos = to;
    return to;
  }
  tell() { this._check(); this._sync(); return this._pos; }
  truncate(size) {
    this._check('write');
    const n = isNone(size) ? this.tell() : smallIndex(size);
    this._sync();
    fs().ftruncateSync(this._fd, n);
    return n;
  }
  flush() { this._check(); }
  close() { if (!this.closed) { this.closed = true; this._text = null; fs().closeSync(this._fd); } }

  next() {
    const value = this.readline();
    return value.length ? { value, done: false } : { value: undefined, done: true };
  }
  [Symbol.iterator]() { this._check(); return { next: () => this.next(), [Symbol.iterator]() { return this; } }; }
  __enter__() { this._check(); return this; }
  __exit__() { this.close(); }
  __repr__() { return `<open file ${repr(this.name)} mode=${repr(this.mode)}>`; }
}
if (Symbol.dispose) PyFile.prototype[Symbol.dispose] = PyFile.prototype.close;

function open(...args) {
  const [file, mode, buffering, encoding, errors, newline] =
    bind('open', args, ['file', 'mode', 'buffering', 'encoding', 'errors', 'newline'], 1);
  if (typeof file !== 'string' && !Number.isInteger(file) && !(file instanceof URL)) {
    throw new TypeError(`expected str, bytes or os.PathLike object, not ${typeName(file)}`);
  }
  if (mode !== undefined && typeof mode !== 'string') throw new TypeError(`open() argument 'mode' must be str, not ${typeName(mode)}`);
  if (buffering === 0 && !(mode || '').includes('b')) throw new ValueError("can't have unbuffered text I/O");
  return new PyFile(file, mode === undefined ? 'r' : mode, { encoding, errors, newline });
}

module.exports = { print, input, open, PyFile, isNode };
