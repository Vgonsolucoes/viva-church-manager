const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');
const exportsForGraph = {};
vm.runInNewContext(ts.transpileModule(fs.readFileSync('src/lib/discipleship-graph.ts', 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText, { exports: exportsForGraph });
const { groupDiscipleshipGraph } = exportsForGraph;
const bond = (id, disciplerId, discipleId, coDisciplerId = null) => ({ id, disciplerId, discipleId, coDisciplerId });
const connections = (graph) => Array.from(graph.relationships, (row) => `${row.disciplerId}>${row.discipleId}`).sort();

test('A couple appears once under their shared leaders and retains both spouses branches', () => {
  const rows = [bond('a', 'top', 'alexandre'), bond('b', 'top', 'jaqueline'),
    bond('c', 'alexandre', 'child-a', 'jaqueline'), bond('d', 'jaqueline', 'child-b')];
  const before = JSON.stringify(rows);
  const graph = groupDiscipleshipGraph(rows);
  assert.equal(graph.nodeFor('jaqueline'), 'alexandre');
  assert.deepEqual(connections(graph), ['alexandre>child-a', 'alexandre>child-b', 'top>alexandre']);
  assert.deepEqual(Array.from(graph.peopleByNode.get('alexandre')), ['alexandre', 'jaqueline']);
  assert.equal(JSON.stringify(rows), before);
});

test('Reversed couple order does not produce duplicate nodes or self connections', () => {
  const graph = groupDiscipleshipGraph([bond('a', 'top', 'a'), bond('b', 'top', 'b'),
    bond('c', 'a', 'child', 'b'), bond('d', 'b', 'other', 'a'), bond('e', 'a', 'b')]);
  assert.equal(graph.nodeFor('a'), graph.nodeFor('b'));
  assert.deepEqual(connections(graph), ['a>child', 'a>other', 'top>a']);
});

test('Filtering out lower levels still keeps the couple grouped in the visible level', () => {
  const parents = [bond('a', 'top', 'a'), bond('b', 'top', 'b')];
  const graph = groupDiscipleshipGraph(parents, [...parents, bond('c', 'a', 'child', 'b')]);
  assert.deepEqual(connections(graph), ['top>a']);
  assert.equal(graph.nodeFor('b'), 'a');
});

test('Unpaired people remain individual nodes', () => {
  const graph = groupDiscipleshipGraph([bond('a', 'top', 'solo'), bond('b', 'solo', 'child')]);
  assert.deepEqual(connections(graph), ['solo>child', 'top>solo']);
  assert.equal(graph.nodeFor('solo'), 'solo');
  assert.equal(graph.peopleByNode.size, 0);
});
