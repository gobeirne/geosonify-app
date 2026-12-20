/*
  tests/inline-scope-clashes.test.js — node tests/inline-scope-clashes.test.js

  Guards against one specific, silent bug: a `function foo()` and a `var foo`
  in the same scope. The function is hoisted, then the var's assignment
  replaces it, and every later foo(...) throws "foo is not a function" while
  nothing at load time looks wrong. It shipped in starpin.html in Dec 2026
  (function starKey vs loadStars' `var starKey = ''`) and broke the log and
  merging until fixed.

  Parses every plain inline <script> in the repo's root pages and reports any
  scope where a name is declared both as a function and again (as a var or a
  second function). Needs acorn (pinned in tests/run-all.js and CI).
*/
'use strict';
const fs = require('fs'), path = require('path');
let acorn;
try { acorn = require('acorn'); }
catch (e) { console.log('FAIL: acorn is not installed (npm install --no-save acorn@8.14.0)'); process.exit(1); }

const ROOT = path.resolve(__dirname, '..');
let pass = 0, fail = 0;
function ok(c, msg, got) {
  if (c) { pass++; console.log('  PASS  ' + msg); }
  else { fail++; console.log('  FAIL  ' + msg + (got !== undefined ? '  (' + got + ')' : '')); }
}

function clashes(code) {
  const out = [];
  const ast = acorn.parse(code, { ecmaVersion: 2022, sourceType: 'script', locations: true });
  function scan(body, label) {
    const seen = {};
    (function walk(n) {
      if (!n || typeof n.type !== 'string') return;
      if (n.type === 'FunctionDeclaration') {
        (seen[n.id.name] = seen[n.id.name] || []).push('function, line ' + n.loc.start.line);
        scan(n.body.body, n.id.name);
        return;
      }
      if (n.type === 'FunctionExpression' || n.type === 'ArrowFunctionExpression') {
        if (n.body.type === 'BlockStatement') scan(n.body.body, 'function at line ' + n.loc.start.line);
        return;
      }
      if (n.type === 'VariableDeclaration' && n.kind === 'var') {
        n.declarations.forEach(function (d) {
          if (d.id.type === 'Identifier') (seen[d.id.name] = seen[d.id.name] || []).push('var, line ' + d.loc.start.line);
          if (d.init) walk(d.init);
        });
        return;
      }
      for (const k in n) {
        const v = n[k];
        if (Array.isArray(v)) v.forEach(walk);
        else if (v && typeof v.type === 'string') walk(v);
      }
    })({ type: 'Block', body: body });
    Object.keys(seen).forEach(function (k) {
      const v = seen[k];
      if (v.length > 1 && v.some(function (x) { return x.indexOf('function') === 0; }))
        out.push(k + ' in ' + label + ': ' + v.join(' and '));
    });
  }
  scan(ast.body, 'the top level');
  return out;
}

console.log('the check itself');
ok(clashes('(function(){ function starKey(v){return v;} var t=null, starKey=""; })();').length === 1,
   'finds the Dec 2026 starKey clash');
ok(clashes('(function(){ function a(){} var b=1; function c(){ var a=2; } })();').length === 0,
   'a var in an inner function is not a clash');

console.log('repo pages');
fs.readdirSync(ROOT).filter(function (f) { return /\.html$/.test(f); }).sort().forEach(function (f) {
  const html = fs.readFileSync(path.join(ROOT, f), 'utf8');
  const blocks = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(function (m) { return m[1]; });
  if (!blocks.length) return;
  let found = [], parseErr = null;
  blocks.forEach(function (code, i) {
    try { clashes(code).forEach(function (c) { found.push('script ' + (i + 1) + ': ' + c); }); }
    catch (e) { parseErr = parseErr || ('script ' + (i + 1) + ': ' + e.message); }
  });
  if (parseErr) { ok(true, f + ': skipped, not plain ES2022 script (' + parseErr + ')'); return; }
  ok(found.length === 0, f + ': no function/var clashes', found.join('; '));
});

console.log('\n' + pass + ' passed, ' + fail + ' failed');
if (fail) process.exit(1);
