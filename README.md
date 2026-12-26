# pyglobal

Python's built-in functions for JavaScript, with the same names, parameters and results.

```
npm install pyglobal
```

```js
const { range, zip, enumerate, sorted, print, len } = require('pyglobal');
// or: import { range, zip } from 'pyglobal'

print(sorted([10, 9, 1]));                      // [1, 9, 10]
print(len('héllo 😀'));                          // 7

for (const [i, name] of enumerate(['a', 'b'], 1)) print(i, name);

print([...zip(range(3), 'abc')]);               // [(0, 'a'), (1, 'b'), (2, 'c')]
```

All 71 of Python's built-in functions are here. Results and error messages are tested against real
CPython 3.12.

## Keyword arguments

Pass them as an object at the end:

```js
sorted(words, { key: len, reverse: true });     // sorted(words, key=len, reverse=True)
max([], { default: 0 });                        // max([], default=0)
print('a', 'b', { sep: '-', end: '' });         // print('a', 'b', sep='-', end='')
```

An object counts as keyword arguments only if every key is a parameter of that function, so
`print('x', { a: 1 })` prints the object. To be explicit, wrap it: `print(x, kwargs({ sep: '' }))`.

## Types

| Python | JavaScript |
| --- | --- |
| `None` | `null` (`undefined` is treated the same) |
| `int` | number, or `BigInt` past 2**53 - 1: `pow(2, 100)` is exact |
| `float` | number |
| `list` | Array |
| `tuple` | frozen Array |
| `dict`, `set` | Map and Set that compare keys by value; plain objects also work as dicts |
| `bytes`, `bytearray` | Uint8Array |

Classes can define Python's special methods (`__len__`, `__iter__`, `__eq__`, `__lt__`, `__hash__`,
`__repr__` and so on). Exceptions such as `ValueError` and `StopIteration` are exported too.

## Where it differs from Python

- JavaScript cannot tell `2.0` from `2`, so whole floats show and type as ints: `str(float(2))` is `'2'`.
- `eval`, `exec` and `compile` take JavaScript source, not Python. Never pass them untrusted text.
- `locals()`, and `dir()`, `vars()` or `super()` without arguments, throw: JavaScript cannot see the
  caller's scope. Use `super(type, obj)` or the `super` keyword.
- `for...of` over a `dict()` gives `[key, value]` pairs, as for any Map. The functions here
  (`list(d)`, `sorted(d)`) use keys, as in Python.
- `hash()` of a string is stable between runs. Sets keep insertion order.
- `bytes` can be modified, since JavaScript cannot freeze a typed array.
- `vars()` returns a copy. `open()` defaults to UTF-8 on every platform.
- `Exception` is JavaScript's `Error`, and `BaseException` is the same class.
- `open()`, `__import__()` and reading from a terminal need Node.js; the rest runs in browsers.

## Functions

| Function | Description |
| --- | --- |
| `abs(x)` | Absolute value of a number. |
| `aiter(async_iterable)` | Async iterator for an async iterable. |
| `all(iterable)` | True if every element is true (or there are none). |
| `anext(async_iterator[, default])` | Promise for the next item of an async iterator. |
| `any(iterable)` | True if at least one element is true. |
| `ascii(object)` | Like repr(), with non-ASCII characters escaped. |
| `bin(x)` | Binary string of an integer, such as '0b101'. |
| `bool(x=False)` | Truth value by Python's rules: [], {}, '' and 0 are false. |
| `breakpoint()` | Stop in the debugger, if one is attached. |
| `bytearray(source[, encoding[, errors]])` | Mutable bytes (a Uint8Array). |
| `bytes(source[, encoding[, errors]])` | Bytes (a Uint8Array). |
| `callable(object)` | True if the object can be called. |
| `chr(i)` | Character for a Unicode code point. |
| `classmethod(function)` | Class method, for use with type(name, bases, dict). |
| `compile(source, filename, mode)` | Code object from JavaScript source, for eval() or exec(). |
| `complex(real=0, imag=0)` | Complex number; also parses strings such as '1+2j'. |
| `delattr(object, name)` | Delete a named attribute. |
| `dict([mapping_or_pairs][, {key: value}])` | Dictionary (a Map that compares keys by value). |
| `dir(object)` | Sorted attribute names. |
| `divmod(a, b)` | Tuple (a // b, a % b), rounding toward negative infinity. |
| `enumerate(iterable, start=0)` | Iterator of (index, item) tuples. |
| `eval(source, globals=None, locals=None)` | Value of a JavaScript expression. Never pass untrusted text. |
| `exec(source, globals=None, locals=None)` | Run JavaScript statements. Never pass untrusted text. |
| `filter(function_or_None, iterable)` | Iterator of the items that pass a test. |
| `float(x=0)` | Floating-point number; parses 'inf', 'nan' and '1_000.5'. |
| `format(value, format_spec='')` | Format with Python's mini-language, such as ',.2f' or '>10'. |
| `frozenset([iterable])` | Immutable, hashable set. |
| `getattr(object, name[, default])` | Named attribute; methods come back bound. |
| `globals()` | The JavaScript global object. |
| `hasattr(object, name)` | True if the object has the attribute. |
| `hash(object)` | Hash of an immutable value; TypeError for lists, dicts and sets. |
| `help([object])` | Print help on a built-in or any object. |
| `hex(x)` | Hexadecimal string of an integer, such as '0xff'. |
| `id(object)` | Identity number of an object. |
| `input(prompt='')` | Read a line, waiting for it (window.prompt in a browser). |
| `int(x=0, base=10)` | Integer; becomes a BigInt past 2**53 - 1. |
| `isinstance(object, class_or_tuple)` | Works with these types, JavaScript classes, and lists of them. |
| `issubclass(cls, class_or_tuple)` | True if cls derives from the class. |
| `iter(object) or iter(callable, sentinel)` | Iterator over an object, or over calls until a sentinel. |
| `len(s)` | Number of items; strings count characters, not UTF-16 units. |
| `list([iterable])` | New Array from any iterable. |
| `locals()` | Always throws: JavaScript cannot read the caller's scope. |
| `map(function, *iterables)` | Iterator of function results; stops at the shortest iterable. |
| `max(iterable, *, default, key) or max(a, b, *args, key)` | Largest item. |
| `memoryview(object)` | View that shares memory with a bytes-like object. |
| `min(iterable, *, default, key) or min(a, b, *args, key)` | Smallest item. |
| `next(iterator[, default])` | Next item, or the default / StopIteration at the end. |
| `object()` | Base class; can be extended. |
| `oct(x)` | Octal string of an integer, such as '0o17'. |
| `open(file, mode='r', buffering, encoding, errors, newline)` | Synchronous file object (Node.js only). |
| `ord(c)` | Unicode code point of one character. |
| `pow(base, exp, mod=None)` | Power, exact for integers; with mod, modular power or inverse. |
| `print(*objects, sep=' ', end='\n', file=None, flush=False)` | Print values as Python's str() shows them. |
| `property(fget, fset, fdel, doc)` | Property; also usable with Object.defineProperty. |
| `range(stop) or range(start, stop[, step])` | Lazy sequence of integers. |
| `repr(object)` | Python-style text for a value, such as "{'a': [1, None]}". |
| `reversed(sequence)` | Iterator from the last item to the first. |
| `round(number, ndigits=None)` | Round half to even, on the exact value. |
| `set([iterable])` | Set (a Set that compares by value). |
| `setattr(object, name, value)` | Set a named attribute. |
| `slice(stop) or slice(start, stop[, step])` | Slice; use .apply(seq) for seq[start:stop:step]. |
| `sorted(iterable, *, key=None, reverse=False)` | New sorted, stable list; numbers sort as numbers. |
| `staticmethod(function)` | Static method, for use with type(name, bases, dict). |
| `str(object='', encoding, errors)` | Python-style string of a value, or decoded bytes. |
| `sum(iterable, start=0)` | Total; floats use compensated summation, as in Python 3.12+. |
| `super(type, object)` | Parent-class access (two-argument form only). |
| `tuple([iterable])` | Immutable sequence (a frozen Array). |
| `type(object) or type(name, bases, dict)` | Type of a value, or a new class. |
| `vars(object)` | Copy of an object's attributes as a dict. |
| `zip(*iterables, strict=False)` | Iterator of tuples, one item from each iterable. |
| `__import__(name)` | Load a module with require() (Node.js only). |

## Upgrading from 1.x

- `range()` returns a lazy range, not an Array. Loops, indexes, `.length`, `.map()` and similar still
  work; use `list(range(5))` where a real Array is needed.
- `max(5)` throws a `TypeError`, as in Python. `max(5, 7)` and `max([5, 7])` work.

## Development

`npm test` needs only Node.js. To record new cases from `test/cases.txt`, run
`python test/generate.py` with Python 3.12.
