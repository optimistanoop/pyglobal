'use strict';
// Python exceptions. `Exception`, `TypeError` and `SyntaxError` are the native
// JS classes, so ordinary `instanceof` checks keep working.

const errors = { BaseException: Error, Exception: Error, TypeError, SyntaxError };

function define(name, Base = Error) {
  // A function rather than a class, so that `throw ValueError('x')` works without `new`.
  const C = { [name]: function (...args) { return Reflect.construct(Base, args, new.target || C); } }[name];
  Object.setPrototypeOf(C, Base);
  C.prototype = Object.create(Base.prototype, { constructor: { value: C, writable: true, configurable: true } });
  Object.defineProperty(C.prototype, 'name', { value: name, configurable: true, writable: true });
  errors[name] = C;
  return C;
}

define('ArithmeticError');
define('OverflowError', errors.ArithmeticError);
define('ZeroDivisionError', errors.ArithmeticError);
define('AttributeError');
define('EOFError');
define('LookupError');
define('IndexError', errors.LookupError);
define('KeyError', errors.LookupError);
define('NameError');
define('OSError');
define('FileExistsError', errors.OSError);
define('FileNotFoundError', errors.OSError);
define('IsADirectoryError', errors.OSError);
define('PermissionError', errors.OSError);
define('RuntimeError');
define('NotImplementedError', errors.RuntimeError);
define('StopIteration');
define('StopAsyncIteration');
define('ValueError');
define('UnicodeDecodeError', errors.ValueError);
define('UnicodeEncodeError', errors.ValueError);

module.exports = errors;
