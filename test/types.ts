import * as py from '..';
import { range, zip, sorted, eval as pyEval } from '..';
const a: number[] = sorted([3, 1], { reverse: true });
for (const [i, s] of py.enumerate(['a'], 1)) { const n: number = i; const t: string = s; void n; void t; }
for (const [x, y] of zip([1], ['a'])) { const n: number = x; const t: string = y; void n; void t; }
const m: number = py.max([1, 2], { default: 0 });
const m2: string = py.max('a', 'bb', { key: py.len });
const l: string[] = py.list(py.map((x: number) => py.str(x), range(3)));
class A extends py.object { x = 1; }
py.print('a', { sep: '' }); py.open('f', 'r', { encoding: 'utf-8' });
const d = py.dict({ a: 1 }).get('a');
void [a, m, m2, l, A, d, pyEval('1')]; throw new py.ValueError('x');
