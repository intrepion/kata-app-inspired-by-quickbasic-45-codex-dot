import test from 'node:test';
import assert from 'node:assert/strict';
import { expression, compile, formatValue, Machine, LIMITS } from '../src/basic.js';
import { examples } from '../src/examples.js';
function run(source, opts = {}) { const m = new Machine(source, opts.hooks || {}, opts); let status; do { status = m.step(); } while (status === 'ready'); return m; }
test('arithmetic and exponent/unary precedence', () => { assert.equal(expression('2 + 3 * 4'), 14); assert.equal(expression('-2 ^ 2'), -4); assert.equal(expression('2 ^ 3 ^ 2'), 512); assert.equal(expression('7 \\ 2'), 3); assert.equal(expression('7 MOD 3'), 1); });
test('strings, escaped quotes, and special token literals', () => { assert.equal(expression('"Hello " + "world"'), 'Hello world'); assert.equal(expression('"a""b"'), 'a"b'); for (const literal of ['+', '-', '(', 'NOT', 'AND']) assert.equal(expression(`"${literal}"`), literal); });
test('functions and strings', () => { assert.equal(expression('MID$("abcdef", 2, 3)'), 'bcd'); assert.equal(expression('RIGHT$("abc", 0)'), ''); assert.equal(expression('SQR(ABS(-16))'), 4); assert.equal(expression('INT(-1.2)'), -2); assert.equal(expression('LEN(CHR$(65))'), 1); assert.equal(expression('ASC("A")'), 65); assert.equal(expression('LEFT$("abc", 2)'), 'ab'); assert.equal(expression('VAL("12.5")'), 12.5); });
test('Boolean operators use BASIC -1/0 and bitwise operations', () => { assert.equal(expression('2 < 3'), -1); assert.equal(expression('2 > 3'), 0); assert.equal(expression('NOT 1 = 1'), 0); assert.equal(expression('1 = 1 AND 2 < 3'), -1); });
test('case-insensitive numeric and string variables', () => { const m = run('a = 9\nname$ = "Ada"\nPRINT A; name$'); assert.equal(m.variables.A, 9); assert.match(m.output, /9 Ada/); });
test('undefined variables default to zero or empty string', () => { assert.equal(expression('unknown'), 0); assert.equal(expression('unknown$'), ''); });
test('PRINT joins, zones, trailing delimiters and empty newline', () => { const m = run('PRINT "A";"B";\nPRINT "C"\nPRINT "D", "E"\nPRINT'); assert.equal(m.output, 'ABC\nD             E\n\n'); });
test('PRINT ignores delimiters in function calls and strings', () => { assert.equal(run('PRINT MID$("A,B;C", 1, 5)').output, 'A,B;C\n'); });
test('FOR positive, negative, skipped and nested loops', () => { const m = run('sum = 0\nFOR i = 3 TO 1 STEP -1\nFOR j = 1 TO 2\nsum = sum + i\nNEXT j\nNEXT i\nFOR k = 3 TO 1\nsum = 999\nNEXT'); assert.equal(m.variables.SUM, 12); });
test('WHILE loops terminate', () => { assert.equal(run('x=0\nWHILE x<5\nx=x+1\nWEND').variables.X, 5); });
test('block IF true and false with nested blocks', () => { const m = run('IF 1 THEN\nx=1\nIF 0 THEN\nx=99\nELSE\nx=x+2\nEND IF\nELSE\nx=999\nEND IF'); assert.equal(m.variables.X, 3); assert.equal(run('IF 0 THEN\nx=7\nEND IF\nx=x+1').variables.X, 1); });
test('inline IF handles ELSE, quotes, and equality', () => { assert.equal(run('IF 0 THEN PRINT "yes" ELSE PRINT "no THEN ELSE"').output, 'no THEN ELSE\n'); assert.equal(run('IF 1 THEN x=5 ELSE x=7').variables.X, 5); });
test('numeric lines and labels work without sorting the source', () => { const m = run('10 GOTO 30\n20 x=99\n30 x=7\nGOTO done\nx=99\ndone:\nEND'); assert.equal(m.variables.X, 7); });
test('GOSUB and RETURN preserve control flow', () => { assert.equal(run('x=2\nGOSUB double\nEND\ndouble:\nx=x*2\nRETURN').variables.X, 4); });
test('INPUT pauses and resumes with valid numeric input', () => { const m = run('INPUT "Number? "; n\nPRINT n^2'); assert.equal(m.status, 'waiting'); assert.throws(() => m.provideInput('oops'), /valid number/); assert.equal(m.status, 'waiting'); m.provideInput('4'); m.step(); assert.match(m.output, /16/); });
test('string INPUT accepts literal user content', () => { const m = run('INPUT "Name? "; n$\nPRINT n$'); m.provideInput('<script>'); m.step(); assert.equal(m.variables.N$, '<script>'); });
test('STOP pauses, then step resumes', () => { const m = run('x=1\nSTOP\nx=2'); assert.equal(m.status, 'paused'); assert.equal(m.variables.X, 1); m.step(); assert.equal(m.variables.X, 2); });
test('CLS clears accumulated output', () => { assert.equal(run('PRINT "a"\nCLS\nPRINT "b"').output, 'b\n'); });
test('graphics deliver bounded original render commands', () => { const draws = []; run('SCREEN 12\nPSET (1, 2), 3\nLINE (0,0)-(10,20), 4, BF\nCIRCLE (5,5), 3, 14', { hooks: { draw: e => draws.push(e) } }); assert.equal(draws.length, 3); assert.equal(draws[1].shape, 'BF'); assert.equal(draws[2].radius, 3); });
test('graphics require correct mode and palette values', () => { assert.throws(() => run('PSET (1,2)'), /SCREEN 12/); assert.throws(() => run('SCREEN 13'), /Only SCREEN/); assert.throws(() => run('COLOR 16'), /Color must/); });
test('graphics parse nested expressions in coordinates, radius, and color', () => { const draws = []; run('SCREEN 12\nPSET (ABS(-1), SQR(4)), INT(3.5)\nCIRCLE (1, 2), ABS(-4), INT(11.2)\nLINE (0,0)-(COS(0)*10, SQR(100)), ABS(-14), B', { hooks: { draw: e => draws.push(e) } }); assert.deepEqual(draws[0].point, [1,2]); assert.equal(draws[0].color, 3); assert.equal(draws[1].radius, 4); assert.deepEqual(draws[2].to, [10,10]); });
test('comments and apostrophes in strings', () => { assert.equal(run('REM comment\nPRINT "It\'s fine" \' another comment').output, "It's fine\n"); });
test('source errors have a physical line number', () => { assert.throws(() => compile('\nDIM a(10)'), error => error.line === 2 && /Unsupported/.test(error.message)); assert.throws(() => run('x=1\ny=1/0'), error => error.line === 2 && /zero/.test(error.message)); });
test('mismatched blocks and labels rejected', () => { for (const source of ['NEXT', 'IF 1 THEN\nFOR i=1 TO 2\nEND IF', 'ELSE', 'GOTO missing', 'label:\nlabel:', 'FOR i=1 TO 3\nNEXT j']) assert.throws(() => compile(source)); });
test('unsafe and unsupported syntax rejected', () => { for (const source of ['SHELL "bad"', 'PRINT window.location', 'PRINT 1:PRINT 2', 'x%=1', 'DO', 'PRINT A(2)']) assert.throws(() => run(source)); });
test('type and expression errors are explicit', () => { for (const s of ['x="a"', 's$=2', 'PRINT 1+"x"', 'PRINT SQR(-1)', 'PRINT 1e999', 'PRINT "unclosed', 'PRINT ABS(1,2)', 'FOR i=1 TO 5 STEP 0\nNEXT']) assert.throws(() => run(s)); });
test('endless loops stop at execution budget', () => { assert.throws(() => run('again:\nGOTO again', { maxSteps: 20 }), /Execution limit/); });
test('recursive subroutines have a depth limit', () => { assert.throws(() => run('again:\nGOSUB again'), /nesting limit/); });
test('expressions and strings have limits', () => { assert.throws(() => expression('('.repeat(70) + '1' + ')'.repeat(70)), /nesting/); assert.throws(() => run('s$="abcdefgh"\nFOR i=1 TO 20\ns$=s$+s$\nNEXT'), /String limit/); });
test('output, source, and variable limits', () => { assert.throws(() => run('FOR i=1 TO 10000\nPRINT "123456789"\nNEXT'), /Output limit/); assert.throws(() => compile('x'.repeat(LIMITS.source + 1)), /200,000/); assert.throws(() => run(Array.from({length:257},(_,i)=>`v${i}=1`).join('\n')), /Variable limit/); });
test('all bundled examples compile; noninteractive examples finish', () => { for (const example of examples) { compile(example.source); const m = run(example.source); assert.ok(['done', 'waiting'].includes(m.status)); } });
test('orbit demo executes its intended circles', () => { const draws = []; const m = run(examples[0].source, { hooks: { draw: e => draws.push(e) } }); assert.equal(draws.filter(x => x.type === 'circle').length, 26); assert.match(m.output, /ORBIT STUDY/); });
test('BASIC numeric and string conversions preserve compatibility defaults', () => {
  assert.equal(expression('SIN(0) + +2 OR 4'), 6);
  assert.equal(expression('12 / 3 - 1'), 3);
  assert.equal(expression('STR$(2)'), ' 2');
  assert.equal(expression('STR$(-2)'), '-2');
  assert.equal(expression('VAL("not numeric")'), 0);
  assert.equal(expression('MID$("abcdef", 3)'), 'cdef');
  assert.equal(expression('RND() + RND', null, () => 0.25), 0.5);
});
test('string built-ins reject invalid ranges and mismatched values', () => {
  for (const [source, message] of [
    ['CHR$(-1)', /0 to 255/],
    ['CHR$(256)', /0 to 255/],
    ['ASC("")', /empty string/],
    ['RIGHT$("abc", -1)', /negative/],
    ['MID$("abc", 0)', /positive start/],
    ['MID$("abc", 1, -1)', /nonnegative length/],
    ['MID$("abc")', /2–3/],
    ['"a" = 1', /Cannot compare/],
    ['2 MOD 0', /zero/],
    ['2 +', /Incomplete/],
  ]) assert.throws(() => expression(source), message);
});
test('graphics use the current palette and notify rendering and clear hooks', () => {
  const screens = [], colors = [], drawings = [], printed = [];
  let clears = 0;
  const m = run('SCREEN 12\nCOLOR 4, 2\nLINE (1,2)-(3,4)\nCIRCLE (5,6), 3\nPRINT -2\nCLS\nSCREEN 0', {
    hooks: { screen: mode => screens.push(mode), color: (...values) => colors.push(values),
      draw: event => drawings.push(event), print: text => printed.push(text), clear: () => clears++ },
  });
  assert.deepEqual(screens, [12, 0]);
  assert.deepEqual(colors, [[4, 2]]);
  assert.deepEqual(drawings, [
    { type: 'line', from: [1, 2], to: [3, 4], color: 4, shape: '' },
    { type: 'circle', point: [5, 6], radius: 3, color: 4 },
  ]);
  assert.match(printed.join(''), /^-2/);
  assert.equal(clears, 1);
  assert.equal(m.output, '');
});
test('bad drawing arguments and inactive control flow report physical lines', () => {
  for (const [source, line, message] of [
    ['RETURN', 1, /without GOSUB/],
    ['GOTO skip\nFOR x=1 TO 2\nskip:\nNEXT', 4, /active FOR/],
    ['SCREEN 12\nCOLOR 1,2,3', 2, /optional background/],
    ['SCREEN 12\nPSET (3)', 2, /two coordinates/],
    ['SCREEN 12\nPSET (100001,0)', 2, /safe range/],
    ['SCREEN 12\nPSET (1,2), 1.5', 2, /integer/],
    ['SCREEN 12\nLINE (1,2)-(3,4), 1, Q', 2, /B or BF/],
    ['SCREEN 12\nCIRCLE (1,2), -1', 2, /Radius/],
    ['SCREEN 12\nCIRCLE (1,2), 100001', 2, /Radius/],
  ]) assert.throws(() => run(source), error => error.line === line && message.test(error.message));
});

test('structured BASIC compile diagnostics retain the physical line', () => {
  for (const [source, line, message] of [
    ['10 PRINT 1\n10 PRINT 2', 2, /Duplicate label 10/],
    ['loop:\nPRINT 1\nLOOP:', 3, /Duplicate label LOOP/],
    ['PRINT 1\nIF 1 THEN GOTO absent', 2, /Unknown label ABSENT/],
    ['PRINT 1\nIF 1 THEN INPUT n', 2, /outside inline IF/],
    ['FOR i = 1 TO 2\nNEXT j', 2, /NEXT must name I/],
    ['IF 1 THEN\nELSE\nELSE\nEND IF', 3, /ELSE without matching IF/],
    ['PRINT 1\nWHILE 1\nPRINT 2', 2, /Unclosed WHILE block/],
  ]) assert.throws(() => compile(source), error => error.line === line && message.test(error.message));
  assert.equal(run('IF 1 THEN GOTO target\nPRINT "skipped"\ntarget:\nPRINT "arrived"').output, 'arrived\n');
});

test('malformed expressions report their specific lexical and parser errors',()=>{
  for(const [source,reason] of [
    ['',/Expected an expression/], ['1'.repeat(LIMITS.line+1),/too long/],
    ['RIGHT$("abc",2)',null], ['(1',/Expected “\)”/], ['ABS(1',/after function arguments/],
    ['1 + )',/Expected a number, string or variable/], ['1 2',/Unexpected token/],
    ['RIGHT$("abc",-1)',/Length cannot be negative/],
  ]) {
    if(reason)assert.throws(()=>expression(source),reason,source.length<30?source:'oversized source');
    else assert.equal(expression(source),'bc');
  }
});

test('BASIC parses quoted delimiters and numeric inline jumps without losing text',()=>{
  assert.equal(run('PRINT "She said ""go;now""" \' comment').output,'She said "go;now"\n');
  assert.equal(run('IF LEN("a""b") = 3 THEN 30 ELSE 40\n20 END\n30 PRINT "yes"\n35 END\n40 PRINT "no"').output,'yes\n');
  assert.equal(run('IF 1 THEN PRINT "done"').output,'done\n');
});

test('compile rejects incomplete statements and oversized source lines',()=>{
  for(const [source,reason] of [
    ['IF 1',/IF needs THEN/], ['IF 1 THEN IF 1 THEN PRINT 1',/Nested inline IF/],
    ['FOR i=1',/FOR needs TO/], ['INPUT "?"; n; z',/one variable/], ['INPUT a(0)',/scalar variable/],
    ['LINE (0,0)(1,1)',/LINE needs/], ['LINE (0,0)-0,1',/parentheses/],
    ['LINE (0,0)-(1,1) 7',/comma before/], ['PSET (0,0) 7',/comma after/],
    ['CIRCLE (0,0)',/comma after/], ['PSET (1,2',/Unclosed coordinate/],
    ['\n'.repeat(LIMITS.lines),/5,000 lines/], [' '.repeat(LIMITS.line+1),/2,048 characters/],
  ])assert.throws(()=>compile(source),reason);
});

test('graphics expressions accept quoted coordinates and enforce drawing limits',()=>{
  const events=[];
  const m=run('SCREEN 12\nCOLOR 7\nPSET (VAL("1"""), LEN("abc"))\nLINE (0,0)-(2,2)\nCIRCLE (2,2), 1',{hooks:{draw:e=>events.push(e)}});
  assert.equal(m.status,'done');
  assert.deepEqual(events.map(e=>e.color),[7,7,7]);
  assert.deepEqual(events[0].point,[1,3]);
  assert.equal(events[1].shape,'');
  for(const [source,reason] of [
    ['COLOR 1,2,3',/optional background/], ['LINE (0,0)-(1,1), 7,B,0',/optional B or BF/],
    ['CIRCLE (1,2),3,4,5',/optional color/],
    ['FOR i=1 TO 10001\nPSET (0,0)\nNEXT',/Drawing limit/],
  ]) assert.throws(()=>run('SCREEN 12\n'+source),reason);
});

test('end, failed execution and pending input keep settled machine states',()=>{
  const done=new Machine('END');
  assert.equal(done.step(),'done');assert.equal(done.step(),'done');
  assert.throws(()=>done.provideInput('5'),/not waiting/);
  const failed=new Machine('PRINT 1/0');
  assert.throws(()=>failed.step(),/Division by zero/);
  assert.equal(failed.step(),'error');
  const waiting=new Machine('INPUT n\nEND');
  assert.equal(waiting.step(),'waiting');assert.equal(waiting.step(),'waiting');
  const empty=new Machine('');
  assert.equal(empty.step(),'done');
  assert.equal(empty.steps,0);
});

test('inline no-op preserves output, and invalid instructions get a diagnostic',()=>{
  assert.equal(run('IF 0 THEN PRINT "skip"\nPRINT "keep"').output,'keep\n');
  assert.throws(()=>run('IF THEN PRINT "skip"'),/Expected an expression/);
  const machine=new Machine('END');
  assert.throws(()=>machine.execute({op:'UNKNOWN'}),/Unsupported instruction UNKNOWN/);
  assert.equal(formatValue('label'),'label');
});
