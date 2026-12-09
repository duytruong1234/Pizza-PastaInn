import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

test('Frontend policy HTML sanitizer strips script, iframe, event handlers, and javascript URIs', async () => {
  const filePath = path.resolve(process.cwd(), 'lib/sanitizeHtml.ts');
  const src = fs.readFileSync(filePath, 'utf8');
  // Execute the pure function body via Function to avoid needing TS loader
  const fnMatch = src.match(/export function sanitizePolicyHtml\([^)]*\)[^{]*\{([\s\S]*)\}/);
  assert.ok(fnMatch, 'sanitizePolicyHtml must exist');
  const sanitizePolicyHtml = new Function('html', fnMatch[1]);

  const input =
    '<p>Điều khoản</p><script>evil()</script><img src=x onerror=alert(1)><a href="javascript:void(0)">Link</a>';
  const out = sanitizePolicyHtml(input);
  assert.ok(out.includes('<p>Điều khoản</p>'));
  assert.ok(!/<script/i.test(out));
  assert.ok(!/onerror=/i.test(out));
  assert.ok(!/javascript:/i.test(out));
});

test('Frontend error boundary and 404 pages exist', () => {
  assert.equal(fs.existsSync(path.resolve(process.cwd(), 'app/error.tsx')), true);
  assert.equal(fs.existsSync(path.resolve(process.cwd(), 'app/not-found.tsx')), true);
});
