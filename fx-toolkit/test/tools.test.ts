import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { TOOLS, TOOL_GROUPS, toolsInGroup } from '../src/config/tools.ts';

test('every tool in the catalogue has a page that exists', () => {
  const pages = new Set(
    readdirSync(new URL('../src/pages/tools', import.meta.url))
      .filter((f) => f.endsWith('.astro'))
      .map((f) => f.replace(/\.astro$/, '')),
  );
  for (const tool of TOOLS) {
    const slug = tool.href.replace('/tools/', '');
    assert.ok(pages.has(slug), `${tool.href} has no page file`);
  }
});

test('every tool page is listed in the catalogue', () => {
  const listed = new Set(TOOLS.map((t) => t.href.replace('/tools/', '')));
  const pages = readdirSync(new URL('../src/pages/tools', import.meta.url))
    .filter((f) => f.endsWith('.astro') && f !== 'index.astro')
    .map((f) => f.replace(/\.astro$/, ''));
  for (const page of pages) {
    assert.ok(listed.has(page), `/tools/${page} exists but is not in the catalogue`);
  }
});

test('tool hrefs and names are unique', () => {
  assert.equal(new Set(TOOLS.map((t) => t.href)).size, TOOLS.length);
  assert.equal(new Set(TOOLS.map((t) => t.name)).size, TOOLS.length);
});

test('every tool belongs to a declared group and every group has tools', () => {
  for (const tool of TOOLS) {
    assert.ok((TOOL_GROUPS as readonly string[]).includes(tool.group), `${tool.name} has an unknown group`);
  }
  for (const group of TOOL_GROUPS) {
    assert.ok(toolsInGroup(group).length > 0, `${group} is empty`);
  }
  // The grouping partitions the catalogue exactly.
  assert.equal(
    TOOL_GROUPS.reduce((sum, g) => sum + toolsInGroup(g).length, 0),
    TOOLS.length,
  );
});

test('every tool has usable copy', () => {
  for (const tool of TOOLS) {
    assert.ok(tool.name.length > 3, `${tool.href} name too short`);
    assert.ok(tool.short.length > 2, `${tool.href} short label too short`);
    assert.ok(tool.blurb.length > 40, `${tool.href} blurb too short`);
    assert.match(tool.href, /^\/tools\/[a-z0-9-]+$/, `${tool.href} is not a clean slug`);
  }
});
