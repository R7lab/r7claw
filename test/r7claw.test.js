// SPDX-License-Identifier: MIT
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import plugin, { buildStatusText, handleCall, handleExplore, register } from '../src/index.js';
import {
  DEFAULT_ENDPOINT,
  createClient,
  loadCatalog,
  parseMcpResponseBody,
  resolveApiKey,
  resolveEndpoint,
} from '../src/client.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

test('openclaw.plugin.json and package.json satisfy OpenClaw plugin manifest spec', () => {
  const manifest = JSON.parse(readFileSync(join(ROOT, 'openclaw.plugin.json'), 'utf8'));
  const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));

  assert.equal(manifest.id, 'r7claw');
  assert.equal(manifest.version, pkg.version);
  assert.equal(manifest.configSchema.type, 'object');
  assert.equal(manifest.configSchema.additionalProperties, false);
  assert.equal(manifest.configSchema.properties.apiKey['x-sensitive'], true);
  assert.deepEqual(manifest.contracts.tools, ['r7_explore', 'r7_call']);
  assert.deepEqual(manifest.skills, ['skills/r7claw']);
  assert.equal(pkg.type, 'module');
  assert.deepEqual(pkg.openclaw.extensions, ['./src/index.js']);
  assert.equal(pkg.dependencies, undefined);
});

test('bundled catalog has all 20 live tools with schemas and credit tiers', () => {
  const catalog = loadCatalog();
  assert.equal(catalog.endpoint, DEFAULT_ENDPOINT);
  assert.equal(catalog.tools.length, 20);
  const names = new Set(catalog.tools.map((t) => t.name));
  assert.equal(names.size, 20);
  assert.ok(names.has('naver_korea_intel'));
  assert.ok(names.has('gas_oracle'));
  assert.ok(names.has('substack_intel'));
  assert.ok(names.has('hacker_news_intel'));
  for (const tool of catalog.tools) {
    assert.ok(tool.description.length > 20, `${tool.name} missing description`);
    assert.equal(tool.inputSchema.type, 'object', `${tool.name} schema must be object`);
    assert.ok(tool.credits === 1 || tool.credits === 3, `${tool.name} invalid credit tier`);
  }
});

test('resolveEndpoint requires https and resolveApiKey honors config then env', () => {
  assert.equal(resolveEndpoint({}, {}), DEFAULT_ENDPOINT);
  assert.throws(() => resolveEndpoint({ endpoint: 'http://r7ai.xyz/mcp' }, {}), /https:\/\//);
  assert.equal(resolveApiKey({ apiKey: 'r7k_cfg' }, { R7_API_KEY: 'r7k_env' }), 'r7k_cfg');
  assert.equal(resolveApiKey({}, { R7_API_KEY: 'r7k_env' }), 'r7k_env');
  assert.equal(resolveApiKey({}, {}), undefined);
});

test('parseMcpResponseBody handles JSON and SSE frames', () => {
  const json = parseMcpResponseBody('{"jsonrpc":"2.0","id":1,"result":{"ok":true}}', 'application/json');
  assert.deepEqual(json.result, { ok: true });

  const sse = 'event: message\ndata: {"jsonrpc":"2.0","id":1,"result":{"sse":true}}\n\n';
  const parsed = parseMcpResponseBody(sse, 'text/event-stream');
  assert.deepEqual(parsed.result, { sse: true });
});

test('client forwards X-API-Key when configured and omits it in zero-key mode', async () => {
  const seenHeaders = [];
  const mockFetch = async (_url, init) => {
    seenHeaders.push(init.headers);
    return new Response(
      JSON.stringify({ jsonrpc: '2.0', id: 1, result: { content: [{ type: 'text', text: '{"ok":true}' }] } }),
      { status: 200, headers: { 'content-type': 'application/json' } },
    );
  };

  const freeClient = createClient({ env: {}, fetchImpl: mockFetch });
  assert.equal(freeClient.hasApiKey, false);
  await freeClient.callTool('gas_oracle', { chains: ['base'] });
  assert.equal(seenHeaders[0]['X-API-Key'], undefined);

  const keyClient = createClient({ apiKey: 'r7k_test_key', env: {}, fetchImpl: mockFetch });
  assert.equal(keyClient.hasApiKey, true);
  await keyClient.callTool('naver_korea_intel', { mode: 'blog', query: 'AI' });
  assert.equal(seenHeaders[1]['X-API-Key'], 'r7k_test_key');
});

test('client rejects unknown tools before network and formats 429 with credits URL', async () => {
  let called = false;
  const client = createClient({
    env: {},
    fetchImpl: async () => {
      called = true;
      return new Response('rate limit exceeded', { status: 429, headers: { 'content-type': 'text/plain' } });
    },
  });

  await assert.rejects(() => client.callTool('not_a_real_tool', {}), /Unknown R7Lab tool/);
  assert.equal(called, false);

  await assert.rejects(() => client.callTool('gas_oracle', {}), /https:\/\/r7ai\.xyz\/mcp\/credits/);
  assert.equal(called, true);
});

test('r7_explore filters by category, query, maxCredits, and returns exact schema', () => {
  const korea = JSON.parse(handleExplore({ category: 'korea' }).content[0].text);
  assert.equal(korea.count, 3);

  const detail = JSON.parse(handleExplore({ tool: 'gas_oracle' }).content[0].text);
  assert.equal(detail.name, 'gas_oracle');
  assert.ok(detail.inputSchema.properties.chains);

  const std = JSON.parse(handleExplore({ maxCredits: 1 }).content[0].text);
  assert.equal(std.count, 13);

  const missing = handleExplore({ tool: 'missing_tool' });
  assert.equal(missing.isError, true);
});

test('register wires tools and commands and status never leaks secret key', async () => {
  const tools = [];
  const commands = [];
  const api = {
    pluginConfig: { apiKey: 'r7k_super_secret_do_not_leak' },
    registerTool: (def) => tools.push(def),
    registerCommand: (def) => commands.push(def),
  };

  register(api);
  assert.deepEqual(tools.map((t) => t.name), ['r7_explore', 'r7_call']);
  assert.deepEqual(commands.map((c) => c.name), ['r7status', 'r7gas']);

  const statusText = buildStatusText(api.pluginConfig, {});
  assert.ok(statusText.includes('API key configured'));
  assert.ok(!statusText.includes('r7k_super_secret_do_not_leak'));
  assert.equal(plugin.id, 'r7claw');

  const callErr = await handleCall({ tool: 'bad_tool' }, () => createClient({ env: {}, fetchImpl: async () => new Response() }));
  assert.equal(callErr.isError, true);
});

test('live smoke test against https://r7ai.xyz/mcp (gas_oracle)', { skip: process.env.R7_LIVE_TEST !== '1' }, async () => {
  const client = createClient({ env: {} });
  const result = await client.callTool('gas_oracle', { chains: ['ethereum', 'base'] });
  const text = result?.content?.[0]?.text ?? '';
  assert.ok(text.includes('gas-oracle/v1'), `Unexpected response: ${text.slice(0, 200)}`);
  assert.ok(text.includes('base'), `Expected base chain data: ${text.slice(0, 200)}`);
});
