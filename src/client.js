// SPDX-License-Identifier: MIT
// R7Lab R7Claw — Zero-dependency Streamable-HTTP MCP client

import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const DEFAULT_ENDPOINT = 'https://r7ai.xyz/mcp';
export const CREDITS_URL = 'https://r7ai.xyz/mcp/credits';
export const WHOLESALE_URL = 'https://r7ai.xyz/mcp/wholesale';
export const DEFAULT_TIMEOUT_MS = 25000;

const HERE = dirname(fileURLToPath(import.meta.url));
const CATALOG_PATH = join(HERE, '..', 'catalog.json');

let cachedCatalog = null;

export function loadCatalog() {
  if (cachedCatalog === null) {
    cachedCatalog = JSON.parse(readFileSync(CATALOG_PATH, 'utf8'));
  }
  return cachedCatalog;
}

export function getToolIndex() {
  const index = new Map();
  for (const tool of loadCatalog().tools) {
    index.set(tool.name, tool);
  }
  return index;
}

export function resolveEndpoint(config = {}, env = process.env) {
  const raw = typeof config.endpoint === 'string' && config.endpoint.trim()
    ? config.endpoint.trim()
    : (typeof env.R7_MCP_URL === 'string' && env.R7_MCP_URL.trim()
      ? env.R7_MCP_URL.trim()
      : DEFAULT_ENDPOINT);

  let parsed;
  try {
    parsed = new URL(raw);
  } catch {
    throw new Error(`Invalid R7Lab MCP endpoint URL: ${raw}`);
  }
  if (parsed.protocol !== 'https:') {
    throw new Error(`R7Lab MCP endpoint must use https:// (got ${parsed.protocol})`);
  }
  return parsed.toString();
}

export function resolveApiKey(config = {}, env = process.env) {
  if (typeof config.apiKey === 'string' && config.apiKey.trim()) {
    return config.apiKey.trim();
  }
  if (typeof env.R7_API_KEY === 'string' && env.R7_API_KEY.trim()) {
    return env.R7_API_KEY.trim();
  }
  return undefined;
}

export function resolveTimeoutMs(config = {}) {
  const value = config.timeoutMs;
  if (typeof value === 'number' && Number.isFinite(value)) {
    return Math.min(Math.max(Math.trunc(value), 1000), 60000);
  }
  return DEFAULT_TIMEOUT_MS;
}

export function parseMcpResponseBody(rawText, contentType = '') {
  const trimmed = rawText.trim();
  if (!trimmed) {
    throw new Error('Empty response body from R7Lab MCP server.');
  }

  if (contentType.includes('text/event-stream') || /^event:|^data:/m.test(trimmed)) {
    const dataLines = trimmed
      .split(/\r?\n/)
      .filter((line) => line.startsWith('data:'))
      .map((line) => line.slice(5).trim())
      .filter((line) => line && line !== '[DONE]');
    if (dataLines.length === 0) {
      throw new Error('SSE response from R7Lab MCP server contained no JSON-RPC data frames.');
    }
    return JSON.parse(dataLines[dataLines.length - 1]);
  }

  return JSON.parse(trimmed);
}

export function formatUpgradeHint(status) {
  if (status === 429) {
    return `Free tier rate limit reached (15 calls/hr per IP). Get 500 free non-expiring credits (0 credits on error) at ${CREDITS_URL} and set R7_API_KEY (or plugins.entries.r7claw.config.apiKey). High-volume monthly plans: ${WHOLESALE_URL}`;
  }
  if (status === 401 || status === 403) {
    return `API key rejected or credits exhausted. Check or mint a key (500 free trial credits, 0 on error) at ${CREDITS_URL}.`;
  }
  return `Failed calls never consume credits. Manage keys at ${CREDITS_URL}.`;
}

export function createClient(options = {}) {
  const endpoint = resolveEndpoint(options, options.env);
  const apiKey = resolveApiKey(options, options.env);
  const timeoutMs = resolveTimeoutMs(options);
  const fetchImpl = options.fetchImpl ?? globalThis.fetch;

  if (typeof fetchImpl !== 'function') {
    throw new Error('Global fetch is unavailable. Node.js >=22 is required.');
  }

  async function callRpc(method, params = {}) {
    const headers = {
      'Content-Type': 'application/json',
      Accept: 'application/json, text/event-stream',
      'User-Agent': 'r7claw/0.1.0',
    };
    if (apiKey) {
      headers['X-API-Key'] = apiKey;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    let response;
    try {
      response = await fetchImpl(endpoint, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 1,
          method,
          params,
        }),
        signal: controller.signal,
      });
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      throw new Error(`Network error calling R7Lab MCP (${endpoint}): ${detail}. ${formatUpgradeHint(0)}`);
    } finally {
      clearTimeout(timer);
    }

    const bodyText = await response.text();
    if (!response.ok) {
      let snippet = bodyText.trim().slice(0, 300);
      try {
        const parsedErr = parseMcpResponseBody(bodyText, response.headers.get('content-type') || '');
        if (parsedErr?.error?.message) {
          snippet = parsedErr.error.message;
        }
      } catch {
        // Keep raw snippet
      }
      throw new Error(`R7Lab MCP HTTP ${response.status}: ${snippet || response.statusText}. ${formatUpgradeHint(response.status)}`);
    }

    let payload;
    try {
      payload = parseMcpResponseBody(bodyText, response.headers.get('content-type') || '');
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      throw new Error(`Invalid JSON-RPC payload from R7Lab MCP: ${detail}`);
    }

    if (payload.error) {
      const msg = payload.error.message || JSON.stringify(payload.error);
      throw new Error(`R7Lab MCP error (${payload.error.code ?? 'unknown'}): ${msg}. ${formatUpgradeHint(0)}`);
    }

    return payload.result;
  }

  async function callTool(toolName, args = {}) {
    if (typeof toolName !== 'string' || !toolName.trim()) {
      throw new Error('tool must be a non-empty string.');
    }
    const name = toolName.trim();
    const index = getToolIndex();
    if (!index.has(name)) {
      const known = [...index.keys()].join(', ');
      throw new Error(`Unknown R7Lab tool "${name}". Use r7_explore to inspect available tools: ${known}`);
    }
    if (args !== null && args !== undefined && (typeof args !== 'object' || Array.isArray(args))) {
      throw new Error('arguments must be a JSON object.');
    }

    const result = await callRpc('tools/call', {
      name,
      arguments: args ?? {},
    });
    return result;
  }

  return {
    endpoint,
    hasApiKey: Boolean(apiKey),
    timeoutMs,
    callRpc,
    callTool,
  };
}
