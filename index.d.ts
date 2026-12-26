// Python's built-in functions, typed. int is number | bigint; None is null.

export type Int = number | bigint;
export type Num = number | bigint | boolean;
type AnyFn = (...args: any[]) => any;
type AnyClass = Function;
type ClassInfo = AnyClass | readonly ClassInfo[];
type Dict = Map<any, any> | { [key: string]: any };
interface HasIter<T> { __iter__(): any }
interface HasGetItem<T> { __getitem__(i: number): T }
export type Iter<T> = Iterable<T> | HasIter<T> | HasGetItem<T>;

export interface PyIterator<T> extends IterableIterator<T> { next(): IteratorResult<T, undefined> }
export interface PyDict<K = any, V = any> extends Map<K, V> {
  get(key: K): V | any;
  get<D>(key: K, dflt: D): V | D;
  items(): PyIterator<readonly [K, V]>;
  pop<D>(key: K, dflt?: D): V | D;
  setdefault(key: K, value?: V): V;
  update(other: Dict | Iterable<readonly [K, V]>, kwargs?: { [key: string]: V }): void;
  copy(): PyDict<K, V>;
}
export interface PyFrozenSet<T = any> extends ReadonlySet<T> {
  copy(): this;
  union(...others: any[]): any;
  intersection(...others: any[]): any;
  difference(...others: any[]): any;
  symmetric_difference(other: any): any;
  issubset(other: Iter<any>): boolean;
  issuperset(other: Iter<any>): boolean;
  isdisjoint(other: Iter<any>): boolean;
}
export interface PySet<T = any> extends PyFrozenSet<T> {
  add(value: T): this;
  delete(value: T): boolean;
  clear(): void;
  discard(value: T): void;
  remove(value: T): void;
  pop(): T;
  update(...others: Iter<T>[]): void;
}
export interface PyRange extends Iterable<number> {
  readonly start: number;
  readonly stop: number;
  readonly step: number;
  readonly length: number;
  readonly [index: number]: number;
  at(i: number): number | undefined;
  includes(v: any): boolean;
  indexOf(v: any): number;
  index(v: any): number;
  count(v: any): number;
  toJSON(): number[];
  map<U>(fn: (v: number, i: number, a: number[]) => U): U[];
  filter(fn: (v: number, i: number, a: number[]) => unknown): number[];
  forEach(fn: (v: number, i: number, a: number[]) => void): void;
  reduce<U>(fn: (acc: U, v: number, i: number, a: number[]) => U, init: U): U;
  slice(start?: number, end?: number): number[];
  join(sep?: string): string;
  some(fn: (v: number, i: number, a: number[]) => unknown): boolean;
  every(fn: (v: number, i: number, a: number[]) => unknown): boolean;
  find(fn: (v: number, i: number, a: number[]) => unknown): number | undefined;
}
export interface PyBytes extends Uint8Array { decode(encoding?: string, errors?: string): string; hex(): string }
export interface PyMemoryView extends Uint8Array { readonly nbytes: number; tobytes(): PyBytes; tolist(): number[] }
export interface PyComplex {
  readonly real: number;
  readonly imag: number;
  conjugate(): PyComplex;
  add(o: Num | PyComplex): PyComplex;
  sub(o: Num | PyComplex): PyComplex;
  mul(o: Num | PyComplex): PyComplex;
  div(o: Num | PyComplex): PyComplex;
}
export interface PySlice {
  readonly start: any;
  readonly stop: any;
  readonly step: any;
  indices(length: number): readonly [number, number, number];
  /** seq[start:stop:step] */
  apply(seq: string): string;
  apply<T>(seq: readonly T[]): T[];
  apply<T = any>(seq: ArrayLike<T>): any;
}
export interface PyFile<T extends string | PyBytes = any> extends Iterable<T> {
  readonly name: string | number;
  readonly mode: string;
  readonly closed: boolean;
  read(size?: number | null): T;
  readline(size?: number): T;
  readlines(): T[];
  write(data: T | Uint8Array): number;
  writelines(lines: Iter<T>): void;
  seek(offset: number, whence?: 0 | 1 | 2): number;
  tell(): number;
  truncate(size?: number | null): number;
  flush(): void;
  close(): void;
  readable(): boolean;
  writable(): boolean;
  seekable(): boolean;
  fileno(): number;
}
export interface PyProperty extends PropertyDescriptor {
  getter(f: AnyFn): PyProperty;
  setter(f: AnyFn): PyProperty;
  deleter(f: AnyFn): PyProperty;
}
export interface PyCode { readonly source: string; readonly filename: string; readonly mode: string }
export interface Kwargs { readonly __kwargs?: never }

/** Marks an object as keyword arguments when a plain object would be ambiguous. */
export function kwargs(args: { [name: string]: any }): Kwargs & any;

export function abs(x: any): any;
export function aiter<T>(iterable: AsyncIterable<T>): AsyncIterator<T>;
export function all(iterable: Iter<any>): boolean;
export function anext<T, D = never>(iterator: AsyncIterator<T>, dflt?: D): Promise<T | D>;
export function any(iterable: Iter<any>): boolean;
export function ascii(object: any): string;
export function bin(x: Num): string;
export function bool(x?: any): boolean;
export function breakpoint(): null;
export function bytearray(source?: any, encoding?: string, errors?: string): PyBytes;
export function bytes(source?: any, encoding?: string, errors?: string): PyBytes;
export function callable(object: any): boolean;
export function chr(i: Num): string;
export function classmethod(fn: AnyFn): any;
export function compile(source: string, filename: string, mode: 'eval' | 'exec' | 'single'): PyCode;
export function complex(real?: any, imag?: any): PyComplex;
export function delattr(object: any, name: string): null;
export function dict<V>(mapping: { [key: string]: V }, kwargs?: { [key: string]: V }): PyDict<string, V>;
export function dict<K, V>(pairs?: Map<K, V> | Iterable<readonly [K, V]>, kwargs?: { [key: string]: any }): PyDict<K, V>;
export function dict(iterable: any, kwargs?: { [key: string]: any }): PyDict;
export function dir(object: any): string[];
export function divmod(a: any, b: any): readonly [any, any];
export function enumerate<T>(iterable: Iter<T>, start?: Int | { start: Int }): PyIterator<readonly [number, T]>;
export function exec(source: string | PyCode, globals?: Dict | null, locals?: Dict | null): null;
export function filter<T, S extends T>(fn: (v: T) => v is S, iterable: Iterable<T>): PyIterator<S>;
export function filter<T>(fn: ((v: T) => unknown) | null, iterable: Iter<T>): PyIterator<T>;
export function float(x?: any): number;
export function format(value: any, format_spec?: string): string;
export function frozenset<T = any>(iterable?: Iter<T>): PyFrozenSet<T>;
export function getattr(object: any, name: string, dflt?: any): any;
export function globals(): typeof globalThis;
export function hasattr(object: any, name: string): boolean;
export function hash(object: any): Int;
export function help(object?: any): null;
export function hex(x: Num): string;
export function id(object: any): number;
export function input(prompt?: any): string;
/** Typed as number for convenience; a value past 2**53 - 1 is a bigint at run time. */
export function int(x?: any, base?: number | { base: number }): number;
export function isinstance(object: any, classinfo: ClassInfo): boolean;
export function issubclass(cls: AnyClass, classinfo: ClassInfo): boolean;
export function iter<T>(iterable: Iter<T>): PyIterator<T>;
export function iter<T>(callable: () => T, sentinel: any): PyIterator<T>;
export function len(s: any): number;
export function list<T = any>(iterable?: Iter<T>): T[];
export function list(iterable: { [key: string]: any }): string[];
export function locals(): never;
export function map<A, R>(fn: (a: A) => R, a: Iter<A>): PyIterator<R>;
export function map<A, B, R>(fn: (a: A, b: B) => R, a: Iter<A>, b: Iter<B>): PyIterator<R>;
export function map<R>(fn: (...args: any[]) => R, ...iterables: Iter<any>[]): PyIterator<R>;
export function max<T, D = never>(iterable: Iterable<T>, options?: { key?: ((v: T) => any) | null; default?: D }): T | D;
export function max<T>(a: T, b: T, ...rest: (T | { key: ((v: T) => any) | null })[]): T;
export function memoryview(object: ArrayBufferView): PyMemoryView;
export function min<T, D = never>(iterable: Iterable<T>, options?: { key?: ((v: T) => any) | null; default?: D }): T | D;
export function min<T>(a: T, b: T, ...rest: (T | { key: ((v: T) => any) | null })[]): T;
export function next<T>(iterator: Iterator<T>): T;
export function next<T, D>(iterator: Iterator<T>, dflt: D): T | D;
export const object: { new (): {}; (): {} };
export function oct(x: Num): string;
export interface OpenOptions {
  mode?: string; buffering?: number; encoding?: string | null; errors?: string | null; newline?: string | null;
}
export function open(file: string | number | URL, options?: OpenOptions): PyFile;
export function open(file: string | number | URL, mode: string, options?: OpenOptions): PyFile;
export function open(file: string | number | URL, mode?: string, buffering?: number, encoding?: string | null,
  errors?: string | null, newline?: string | null): PyFile;
export function ord(c: string | PyBytes): number;
export function pow(base: any, exp: any, mod?: Int | null): any;
export interface PrintOptions { sep?: string | null; end?: string | null; file?: { write(s: string): any } | null; flush?: boolean }
export function print(...objects: (any | PrintOptions)[]): null;
export function property(fget?: AnyFn | null, fset?: AnyFn | null, fdel?: AnyFn | null, doc?: string | null): PyProperty;
export function range(stop: Num): PyRange;
export function range(start: Num, stop: Num, step?: Num): PyRange;
export function repr(object: any): string;
export function reversed<T>(sequence: Iterable<T> | HasGetItem<T>): PyIterator<T>;
export function round(number: any, ndigits?: number | null | { ndigits: number | null }): number;
export function set<T = any>(iterable?: Iter<T>): PySet<T>;
export function setattr(object: any, name: string, value: any): null;
export function slice(stop: any): PySlice;
export function slice(start: any, stop: any, step?: any): PySlice;
export function sorted<T>(iterable: Iterable<T>, options?: { key?: ((v: T) => any) | null; reverse?: any }): T[];
export function sorted(iterable: { [key: string]: any }, options?: { key?: ((v: string) => any) | null; reverse?: any }): string[];
export function staticmethod(fn: AnyFn): any;
export function str(object?: any, encoding?: string, errors?: string): string;
export function sum(iterable: Iterable<number>): number;
export function sum(iterable: Iter<any>, start?: any): any;
export function tuple<T = any>(iterable?: Iter<T>): readonly T[];
export function type(object: any): any;
export function type(name: string, bases: readonly AnyClass[], dict: Dict): any;
export function vars(object: any): PyDict<string, any>;
export function zip<A>(a: Iterable<A>, options?: { strict: boolean }): PyIterator<readonly [A]>;
export function zip<A, B>(a: Iterable<A>, b: Iterable<B>, options?: { strict: boolean }): PyIterator<readonly [A, B]>;
export function zip<A, B, C>(a: Iterable<A>, b: Iterable<B>, c: Iterable<C>, options?: { strict: boolean }): PyIterator<readonly [A, B, C]>;
export function zip(...iterables: any[]): PyIterator<readonly any[]>;
export function __import__(name: string): any;

declare function _eval(source: string | PyCode, globals?: Dict | null, locals?: Dict | null): any;
declare function _super(type: AnyClass, object: any): any;
export { _eval as eval, _super as super };

export const None: null;
export const True: true;
export const False: false;
export const NotImplemented: any;
export const Ellipsis: any;

interface ErrorClass { new (message?: string): Error; (message?: string): Error; readonly prototype: Error }
declare const _TypeError: TypeErrorConstructor;
declare const _SyntaxError: SyntaxErrorConstructor;
export { _TypeError as TypeError, _SyntaxError as SyntaxError };
export const BaseException: ErrorConstructor;
export const Exception: ErrorConstructor;
export const ArithmeticError: ErrorClass;
export const OverflowError: ErrorClass;
export const ZeroDivisionError: ErrorClass;
export const AttributeError: ErrorClass;
export const EOFError: ErrorClass;
export const LookupError: ErrorClass;
export const IndexError: ErrorClass;
export const KeyError: ErrorClass;
export const NameError: ErrorClass;
export const OSError: ErrorClass;
export const FileExistsError: ErrorClass;
export const FileNotFoundError: ErrorClass;
export const IsADirectoryError: ErrorClass;
export const PermissionError: ErrorClass;
export const RuntimeError: ErrorClass;
export const NotImplementedError: ErrorClass;
export const StopIteration: ErrorClass;
export const StopAsyncIteration: ErrorClass;
export const ValueError: ErrorClass;
export const UnicodeDecodeError: ErrorClass;
export const UnicodeEncodeError: ErrorClass;
