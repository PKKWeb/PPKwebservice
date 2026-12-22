import test from 'node:test';
import assert from 'node:assert/strict';
import {
  KNOWLEDGE_OBJECTS,
  KNOWLEDGE_RELATIONS,
} from './data/registry.ts';
import {
  isSafeDocsLibPath,
  buildLoginRedirectUrl,
  sanitizeExternalHref,
} from './utils/safeReturnUrl.ts';
import {
  canAccessKnowledgeObject,
  computeDocsGraph,
  searchDocsObjects,
} from '../../api/docslib.ts';

test('docslib registry has unique IDs and slugs', () => {
  const ids = new Set<string>();
  const slugs = new Set<string>();
  for (const obj of KNOWLEDGE_OBJECTS) {
    assert.ok(!ids.has(obj.id), `Duplicate ID: ${obj.id}`);
    assert.ok(!slugs.has(obj.slug), `Duplicate slug: ${obj.slug}`);
    ids.add(obj.id);
    slugs.add(obj.slug);
    assert.ok(obj.sourceRefs.length > 0, `Missing sourceRefs on ${obj.id}`);
  }
});

test('docslib relations and wiki-links have zero dangling targets', () => {
  const byId = new Set(KNOWLEDGE_OBJECTS.map((o) => o.id));
  const bySlug = new Set(KNOWLEDGE_OBJECTS.map((o) => o.slug));

  for (const rel of KNOWLEDGE_RELATIONS) {
    assert.ok(byId.has(rel.sourceId), `Dangling sourceId: ${rel.sourceId}`);
    assert.ok(byId.has(rel.targetId), `Dangling targetId: ${rel.targetId}`);
  }

  const wikiPattern = /\[\[([^\]|]+)(?:\|[^\]]+)?\]\]/g;
  for (const obj of KNOWLEDGE_OBJECTS) {
    let m: RegExpExecArray | null;
    while ((m = wikiPattern.exec(obj.body)) !== null) {
      const target = m[1].trim();
      assert.ok(
        bySlug.has(target) || byId.has(target),
        `Dangling wiki-link [[${target}]] in ${obj.id}`
      );
    }
  }
});

test('docslib registry contains no hardcoded secret value patterns', () => {
  const secretPatterns = [
    /AIza[0-9A-Za-z\-_]{25,}/,
    /sk-[0-9A-Za-z]{20,}/,
    /-----BEGIN (RSA |EC )?PRIVATE KEY-----/,
    /postgres(ql)?:\/\/[^/\s]+:[^@\s]+@/,
  ];
  for (const obj of KNOWLEDGE_OBJECTS) {
    for (const pat of secretPatterns) {
      assert.ok(!pat.test(obj.body), `Potential secret matched in ${obj.id}: ${pat}`);
    }
  }
});

test('isSafeDocsLibPath blocks open redirects and traversal bypasses', () => {
  assert.equal(isSafeDocsLibPath('/docslib'), true);
  assert.equal(isSafeDocsLibPath('/docslib/pos-screen'), true);
  assert.equal(isSafeDocsLibPath('/docslib/graph?focus=overview'), true);
  assert.equal(isSafeDocsLibPath('/docslib/search?q=pos'), true);

  assert.equal(isSafeDocsLibPath('//evil.com/docslib'), false);
  assert.equal(isSafeDocsLibPath('https://evil.com/docslib'), false);
  assert.equal(isSafeDocsLibPath('javascript:alert(1)'), false);
  assert.equal(isSafeDocsLibPath('/docslib/../api/auth'), false);
  assert.equal(isSafeDocsLibPath('/docslib\\evil'), false);
  assert.equal(isSafeDocsLibPath('/simsales'), false);
  assert.equal(isSafeDocsLibPath('/docslib\r\nSet-Cookie: evil=1'), false);

  assert.equal(
    buildLoginRedirectUrl('https://evil.com'),
    '/?next=%2Fdocslib'
  );
  assert.equal(sanitizeExternalHref('javascript:alert(1)'), null);
  assert.equal(sanitizeExternalHref('https://example.com/a'), 'https://example.com/a');
});

test('docslib ACL filters restricted docs from cashier in objects, graph, and search', () => {
  const restrictedDoc = KNOWLEDGE_OBJECTS.find((o) => o.id === 'auth-security');
  assert.ok(restrictedDoc);
  assert.equal(canAccessKnowledgeObject(restrictedDoc, 'owner'), true);
  assert.equal(canAccessKnowledgeObject(restrictedDoc, 'manager'), true);
  assert.equal(canAccessKnowledgeObject(restrictedDoc, 'accountant'), true);
  assert.equal(canAccessKnowledgeObject(restrictedDoc, 'cashier'), false);
  assert.equal(canAccessKnowledgeObject(restrictedDoc, 'warehouse_keeper'), false);

  const cashierGraph = computeDocsGraph({ classId: 'cashier' });
  assert.ok(!cashierGraph.nodes.some((n) => n.id === 'auth-security'));
  assert.ok(!cashierGraph.nodes.some((n) => n.id === 'database-schema'));
  assert.ok(!cashierGraph.edges.some((e) => e.target === 'auth-security' || e.source === 'auth-security'));

  const cashierSearch = searchDocsObjects('cashier', 'pinta_sid');
  assert.ok(!cashierSearch.some((h) => h.id === 'auth-security'));

  const ownerGraph = computeDocsGraph({ classId: 'owner' });
  assert.ok(ownerGraph.nodes.some((n) => n.id === 'auth-security'));
});
