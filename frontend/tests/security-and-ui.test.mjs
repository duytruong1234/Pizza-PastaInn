import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import ts from 'typescript';

function loadTsModule(relativePath, mockRequires = {}) {
  const filePath = path.resolve(process.cwd(), relativePath);
  const src = fs.readFileSync(filePath, 'utf8');
  const transpiled = ts.transpileModule(src, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
    },
  }).outputText;

  const moduleObj = { exports: {} };
  const sandbox = {
    module: moduleObj,
    exports: moduleObj.exports,
    require: (id) => {
      if (id in mockRequires) return mockRequires[id];
      throw new Error(`Unexpected require in test: ${id}`);
    },
  };
  vm.runInNewContext(transpiled, sandbox, { filename: filePath });
  return moduleObj.exports;
}

test('Frontend policy HTML sanitizer strips script, iframe, slash event handlers, srcdoc, dangerous style, and entity-obfuscated URIs', () => {
  const { sanitizePolicyHtml } = loadTsModule('lib/sanitizeHtml.ts');

  const input =
    '<p>Điều khoản</p>' +
    '<script>evil()</script>' +
    '<scr<script></script>ipt>alert(0)</scr</script>ipt>' +
    '<img src=x onerror=alert(1)>' +
    '<img/onerror="alert(2)">' +
    '<iframe srcdoc="<script>alert(3)</script>"></iframe>' +
    '<div style="background:url(javascript:alert(4))">Safe text</div>' +
    '<a href="javascript:void(0)">Link1</a>' +
    '<a href="&#106;avascript:alert(5)">Link2</a>' +
    '<a href="java&#x09;script&#58;alert(6)">Link3</a>' +
    '<a href="data:image/svg+xml,<svg onload=alert(7)>">Link4</a>';

  const out = sanitizePolicyHtml(input);
  assert.ok(out.includes('<p>Điều khoản</p>'));
  assert.ok(!/<script/i.test(out));
  assert.ok(!/<iframe/i.test(out));
  assert.ok(!/onerror\s*=/i.test(out));
  assert.ok(!/srcdoc\s*=/i.test(out));
  assert.ok(!/javascript:/i.test(out));
  assert.ok(!/&#106;avascript:/i.test(out));
  assert.ok(!/data:image\/svg/i.test(out));
  assert.ok(!/url\s*\(/i.test(out));
});

test('Frontend receipt printer escapes HTML payloads to block Stored XSS', () => {
  const { escapeHtml } = loadTsModule('lib/printReceipt.ts', {
    './utils': { formatPrice: (n) => `${n}đ` },
  });

  const payload = `<script>alert("xss")</script>'&<b>`;
  const escaped = escapeHtml(payload);
  assert.equal(escaped, '&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;&#39;&amp;&lt;b&gt;');

  const src = fs.readFileSync(path.resolve(process.cwd(), 'lib/printReceipt.ts'), 'utf8');
  assert.ok(src.includes('escapeHtml(order.customer_name'));
  assert.ok(src.includes('escapeHtml(order.customer_address'));
  assert.ok(src.includes('escapeHtml(order.order_note'));
  assert.ok(src.includes('escapeHtml(item.name)'));
});

test('Frontend reorder helper divides line-total order_price by quantity and uses comboItems.name', () => {
  const src = fs.readFileSync(path.resolve(process.cwd(), 'lib/reorder.ts'), 'utf8');
  assert.ok(
    src.includes('Math.round(lineTotal / qty)'),
    'reorder.ts must divide line total order_price by quantity to get unit price'
  );
  assert.ok(
    !src.includes('dish_name: c.is_half_half'),
    'reorder.ts must use `name:` (not `dish_name:`) for CartSidebar/Checkout comboItems display'
  );
  assert.ok(src.includes('name: c.is_half_half'));
});

test('Order detail & receipt screens do not double-multiply line-total order_price by quantity', () => {
  const lookupSrc = fs.readFileSync(path.resolve(process.cwd(), 'app/lookup/page.tsx'), 'utf8');
  assert.equal(/item\.order_price\s*\*\s*item\.quantity/.test(lookupSrc), false);
  assert.equal(/it\.order_price\s*\*\s*it\.quantity/.test(lookupSrc), false);

  const profileSrc = fs.readFileSync(path.resolve(process.cwd(), 'app/profile/page.tsx'), 'utf8');
  assert.equal(/totalPrice:\s*unitPrice\s*\*\s*qty/.test(profileSrc), false);

  const adminOrdersPath = path.resolve(process.cwd(), '../admin/src/app/(with-layout)/orders/page.tsx');
  const adminOrdersSrc = fs.readFileSync(adminOrdersPath, 'utf8');
  assert.equal(/\(unitPrice\s*\*\s*qty\)/.test(adminOrdersSrc), false);
  assert.ok(adminOrdersSrc.includes('escapeHtml(name)'), 'Admin invoice printer must escape HTML');
  assert.ok(adminOrdersSrc.includes('escapeHtml(o.customer_name'));
});

test('Combo cart items do not masquerade combo_id as dish_id', () => {
  const comboModalSrc = fs.readFileSync(path.resolve(process.cwd(), 'components/ComboModal.tsx'), 'utf8');
  assert.equal(/dish_id:\s*comboId/.test(comboModalSrc), false);

  const cartSidebarSrc = fs.readFileSync(path.resolve(process.cwd(), 'components/CartSidebar.tsx'), 'utf8');
  assert.ok(cartSidebarSrc.includes("if (item.type === 'combo') return [];"));
});

test('Frontend error boundary and 404 pages exist', () => {
  assert.equal(fs.existsSync(path.resolve(process.cwd(), 'app/error.tsx')), true);
  assert.equal(fs.existsSync(path.resolve(process.cwd(), 'app/not-found.tsx')), true);
});
