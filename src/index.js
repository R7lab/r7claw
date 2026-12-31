// SPDX-License-Identifier: MIT
// R7Lab R7Claw — OpenClaw plugin entry point

import {
  CREDITS_URL,
  DEFAULT_ENDPOINT,
  WHOLESALE_URL,
  createClient,
  getToolIndex,
  loadCatalog,
} from './client.js';

export const CONFIG_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    apiKey: {
      type: 'string',
      minLength: 1,
      'x-sensitive': true,
      description: 'Optional R7Lab API key (r7k_...) for dedicated credits.',
    },
    endpoint: {
      type: 'string',
      default: DEFAULT_ENDPOINT,
      pattern: '^https://',
      description: 'HTTPS Streamable-HTTP MCP endpoint URL.',
    },
    timeoutMs: {
      type: 'integer',
      default: 25000,
      minimum: 1000,
      maximum: 60000,
      description: 'HTTP request timeout in milliseconds.',
    },
  },
};

export const R7_EXPLORE_PARAMETERS = {
  type: 'object',
  additionalProperties: false,
  properties: {
    query: {
      type: 'string',
      description: 'Keyword to search tool names, categories, and descriptions.',
    },
    category: {
      type: 'string',
      enum: ['korea', 'crypto', 'startups-revenue', 'research-media', 'apps-dev', 'markets', 'security-seo'],
      description: 'Filter tools by category.',
    },
    maxCredits: {
      type: 'integer',
      minimum: 1,
      maximum: 3,
      description: 'Filter by credit cost (1 = standard, 3 = korea-ip/enriched/security).',
    },
    tool: {
      type: 'string',
      description: 'Return the full inputSchema for one exact tool name.',
    },
  },
};

export const R7_CALL_PARAMETERS = {
  type: 'object',
  additionalProperties: false,
  required: ['tool'],
  properties: {
    tool: {
      type: 'string',
      description: 'Exact R7Lab MCP tool name (use r7_explore to list all 20).',
    },
    arguments: {
      type: 'object',
      description: 'Tool arguments object matching the tool inputSchema.',
    },
  },
};

function toTextResult(data, isError = false) {
  const text = typeof data === 'string' ? data : JSON.stringify(data, null, 2);
  return {
    content: [{ type: 'text', text }],
    ...(isError ? { isError: true } : {}),
  };
}

export function handleExplore(params = {}) {
  const catalog = loadCatalog();
  const safeParams = params && typeof params === 'object' ? params : {};

  if (typeof safeParams.tool === 'string' && safeParams.tool.trim()) {
    const entry = getToolIndex().get(safeParams.tool.trim());
    if (!entry) {
      return toTextResult(
        { error: `Unknown tool "${safeParams.tool.trim()}"`, available: catalog.tools.map((t) => t.name) },
        true,
      );
    }
    return toTextResult(entry);
  }

  const query = typeof safeParams.query === 'string' ? safeParams.query.trim().toLowerCase() : '';
  const category = typeof safeParams.category === 'string' ? safeParams.category.trim().toLowerCase() : '';
  const maxCredits = typeof safeParams.maxCredits === 'number' ? safeParams.maxCredits : undefined;

  const matches = catalog.tools.filter((tool) => {
    if (category && tool.category !== category) return false;
    if (maxCredits !== undefined && tool.credits > maxCredits) return false;
    if (query) {
      const hay = `${tool.name} ${tool.category} ${tool.description}`.toLowerCase();
      if (!hay.includes(query)) return false;
    }
    return true;
  });

  return toTextResult({
    endpoint: catalog.endpoint,
    freeTier: catalog.freeTier,
    creditsUrl: catalog.creditsUrl,
    wholesaleUrl: catalog.wholesaleUrl,
    count: matches.length,
    tools: matches.map((tool) => ({
      name: tool.name,
      category: tool.category,
      credits: tool.credits,
      required: tool.inputSchema?.required ?? [],
      properties: Object.keys(tool.inputSchema?.properties ?? {}),
      summary: tool.description.slice(0, 180),
    })),
  });
}

export async function handleCall(params, clientFactory) {
  const safeParams = params && typeof params === 'object' ? params : {};
  const toolName = safeParams.tool;
  const args = safeParams.arguments ?? {};

  try {
    const client = clientFactory();
    const result = await client.callTool(toolName, args);
    if (result?.content && Array.isArray(result.content)) {
      return {
        content: result.content,
        ...(result.isError ? { isError: true } : {}),
      };
    }
    return toTextResult(result);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return toTextResult({ error: message }, true);
  }
}

export function buildStatusText(config = {}, env = process.env) {
  const catalog = loadCatalog();
  let endpoint = DEFAULT_ENDPOINT;
  let hasApiKey = false;
  let errorNote = '';
  try {
    const client = createClient({ ...config, env, fetchImpl: async () => new Response() });
    endpoint = client.endpoint;
    hasApiKey = client.hasApiKey;
  } catch (error) {
    errorNote = `\nConfig error: ${error instanceof Error ? error.message : String(error)}`;
  }

  return [
    'R7Claw v0.1.0 (R7Lab Live Intelligence MCP)',
    `Endpoint: ${endpoint}`,
    `Tools bundled: ${catalog.tools.length} (13 standard = 1 cr, 7 premium = 3 cr, errors = 0 cr)`,
    `Auth mode: ${hasApiKey ? 'API key configured (X-API-Key header)' : 'Zero-key free tier (15 calls/hr/IP)'}`,
    `Free 500 credits: ${CREDITS_URL}`,
    `Wholesale plans: ${WHOLESALE_URL}`,
  ].join('\n') + errorNote;
}

export function register(api) {
  const rawConfig = api.pluginConfig && typeof api.pluginConfig === 'object' ? api.pluginConfig : {};
  const clientFactory = () => createClient(rawConfig);

  api.registerTool(
    {
      name: 'r7_explore',
      label: 'R7 Explore',
      description: 'Search and inspect all 20 bundled R7Lab live intelligence MCP tools (schemas, categories, credit costs). Works offline with zero API key.',
      parameters: R7_EXPLORE_PARAMETERS,
      execute: async (_toolCallId, params) => handleExplore(params),
    },
    { name: 'r7_explore' },
  );

  api.registerTool(
    {
      name: 'r7_call',
      label: 'R7 Call',
      description: 'Call any of the 20 read-only live R7Lab MCP intelligence feeds (Korea Naver/Musinsa/Kimchi, Crypto Safety & DeFi, YC, TrustMRR, Substack, HN, arXiv, Prediction Markets, GEO/PQC). Zero-key default; optional R7_API_KEY for dedicated credits.',
      parameters: R7_CALL_PARAMETERS,
      execute: async (_toolCallId, params) => handleCall(params, clientFactory),
    },
    { name: 'r7_call' },
  );

  if (typeof api.registerCommand === 'function') {
    api.registerCommand({
      name: 'r7status',
      description: 'Show R7Claw MCP endpoint, auth mode, and tool summary (never prints API keys).',
      acceptsArgs: false,
      handler: async () => ({ text: buildStatusText(rawConfig) }),
    });

    api.registerCommand({
      name: 'r7gas',
      description: 'Fetch a live multi-chain gas fee snapshot from R7Lab gas_oracle.',
      acceptsArgs: false,
      handler: async () => {
        const result = await handleCall({ tool: 'gas_oracle', arguments: {} }, clientFactory);
        const text = result.content?.[0]?.text ?? JSON.stringify(result);
        return { text };
      },
    });
  }
}

export default {
  id: 'r7claw',
  name: 'R7Claw',
  description: 'Zero-key OpenClaw plugin for 20 live R7Lab MCP intelligence feeds.',
  configSchema: CONFIG_SCHEMA,
  register,
};
