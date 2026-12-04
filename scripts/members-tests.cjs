const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');

function setup({ total = 125, canWrite = true } = {}) {
  const calls = [];
  const member = { id: 'member-75', fullName: 'Maria Silva', photoUrl: null, cpf: null,
    email: null, phone: null, type: 'MEMBER', types: [], baptized: false,
    memberMinistries: [], ministry: null, user: null };
  const db = { member: {
    count: async (args) => { calls.push(['count', args]); return total; },
    findMany: async (args) => { calls.push(['list', args]); return total ? [member] : []; },
    findUnique: async () => member,
  }, ministry: { findMany: async () => [] },
    volunteerProfile: { findMany: async () => [] }, event: { findMany: async () => [] },
    asset: { findMany: async () => [] } };
  const tag = (name) => ({ children, ...props }) => React.createElement(name, props, children);
  const deps = {
    'react/jsx-runtime': require('react/jsx-runtime'),
    'next/link': { default: tag('a') },
    'next-auth': { getServerSession: async () => ({ roles: ['SUPER_ADMIN'], permissions: canWrite ? ['members:write'] : [] }) },
    '@/server/auth': { authOptions: {} }, '@/server/db': { prisma: db },
    '@/server/rbac': { hasPermission: (permissions, key) => permissions.includes(key) },
    '@/components/ui/Card': { Card: tag('section') },
    '@/components/ui/Badge': { Badge: tag('span') },
    '@/components/ui/Input': { Input: tag('input') },
    '@/components/ui/Button': { Button: tag('button') },
    '@/components/ui/SafeAvatarImage': { SafeAvatarImage: () => null },
    '@/lib/safe-image-src': { safeImageSrc: () => null, safeImageSrcOrUndefined: () => undefined },
    './MembersFormClient': { MembersFormClient: () => null },
  };
  function load(path) {
    const exports = {};
    vm.runInNewContext(ts.transpileModule(fs.readFileSync(path, 'utf8'), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
    }).outputText, { exports, URLSearchParams, console, require: (id) => {
      if (id in deps) return deps[id];
      throw Error(`Unexpected dependency ${id}`);
    } });
    return async (params) => renderToStaticMarkup(await exports.default({ searchParams: Promise.resolve(params) }));
  }
  return { calls, members: load('src/app/(admin)/admin/members/page.tsx'), search: load('src/app/(admin)/admin/search/page.tsx') };
}

test('Member list pages past the first 50 and preserves filter while editing or closing', async () => {
  const { members, calls } = setup();
  const html = await members({ page: '2', q: 'Maria Silva', edit: 'member-75' });
  const list = calls.find(([name]) => name === 'list')[1];
  assert.equal(list.skip, 50);
  assert.equal(list.take, 50);
  assert.equal(JSON.stringify(calls[0][1].where), JSON.stringify(list.where));
  assert.match(html, /Página 2 de 3/);
  assert.match(html, /q=Maria\+Silva&amp;page=3/);
  assert.match(html, /q=Maria\+Silva&amp;page=2&amp;edit=member-75/);
  assert.match(html, /href="\/admin\/members\?q=Maria\+Silva&amp;page=2" aria-label="Fechar edição"/);
});

test('Invalid and stale page numbers remain within the available pages', async () => {
  for (const [requested, skip] of [['-1', 0], ['abc', 0], ['1.5', 0], ['999', 100]]) {
    const { members, calls } = setup();
    await members({ page: requested });
    assert.equal(calls.find(([name]) => name === 'list')[1].skip, skip);
  }
  const { members } = setup({ total: 0 });
  const html = await members({ q: 'Inexistente', page: '9' });
  assert.match(html, /Nenhum membro encontrado/);
  assert.doesNotMatch(html, /Paginação de membros/);
});

test('General search exposes authorized editing and links to all matching members', async () => {
  const html = await setup().search({ q: 'Maria Silva' });
  assert.match(html, /aria-label="Editar Maria Silva"/);
  assert.match(html, /q=Maria\+Silva&amp;edit=member-75/);
  assert.match(html, /Ver todos os membros encontrados/);
  assert.doesNotMatch(await setup({ canWrite: false }).search({ q: 'Maria Silva' }), /aria-label="Editar Maria Silva"/);
});
