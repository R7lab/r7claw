# R7Claw

Zero-key [OpenClaw](https://github.com/openclaw/openclaw) plugin for all **20 live read-only R7Lab MCP intelligence feeds** over Streamable HTTP (`https://r7ai.xyz/mcp`).

Works out of the box with **zero API key** and **zero npm runtime dependencies** (Node.js >= 22).

## Install

```bash
openclaw plugins install git:https://github.com/R7lab/r7claw
# or from a local clone:
openclaw plugins install ./r7claw
```

Verify:

```bash
openclaw plugins inspect r7claw --runtime --json
```

## Optional API Key (500 Free Credits)

R7Claw works immediately on the free tier (**15 calls/hr per IP**, zero signup).

When you need higher throughput or dedicated quota, mint a non-expiring `r7k_` key with **500 free trial credits (0 credits charged on failed calls)** at:

- **Credits & Free Trial:** https://r7ai.xyz/mcp/credits
- **Wholesale Monthly Plans (from $29/mo, 15% off in USDC):** https://r7ai.xyz/mcp/wholesale

Configure it either via environment variable or OpenClaw plugin config:

```bash
export R7_API_KEY="r7k_your_key_here"
# or:
openclaw config set plugins.entries.r7claw.config.apiKey "r7k_your_key_here"
```

When configured, R7Claw forwards the key in the `X-API-Key` header. It is never printed by `/r7status` or logged.

## Registered Tools & Commands

| Surface | Name | Purpose |
| --- | --- | --- |
| Tool | `r7_explore` | Locally search all 20 bundled tool definitions, categories, credit costs, and full `inputSchema`. |
| Tool | `r7_call` | Execute any of the 20 allowlisted read-only feeds on `https://r7ai.xyz/mcp`. |
| Command | `/r7status` | Show endpoint, auth mode (boolean only), and credit links. |
| Command | `/r7gas` | Fetch a live multi-chain gas snapshot (`gas_oracle`). |

## All 20 Live Feeds

| Category | Tools | Credits / Call |
| --- | --- | --- |
| **Korea** | `naver_korea_intel`, `musinsa_kfashion_intel`, `korea_crypto_kimchi_intel` | 3 |
| **Crypto & DeFi** | `token_verdict`, `wallet_audit` | 3 |
| **Crypto & DeFi** | `defi_yields_scan`, `dex_trending_scan`, `gas_oracle`, `stablecoin_peg_health`, `crypto_sentiment_macro`, `ens_identity_lookup` | 1 |
| **Startups & Revenue** | `trustmrr_revenue_intel` | 3 |
| **Startups & Revenue** | `ycombinator_startup_intel` | 1 |
| **Research & Media** | `substack_intel` | 3 |
| **Research & Media** | `podcast_rss_intel`, `arxiv_papers_intel` | 1 |
| **Apps & Dev** | `hacker_news_intel`, `app_extension_store_intel` | 1 |
| **Markets & Security/SEO** | `prediction_markets_scan`, `geo_aeo_pqc_audit` | 1 |

Failed, invalid-argument, timeout, or upstream-error calls are **automatically refunded (0 credits)**.

## Disclosure & Security

- Outbound network requests go solely to the configured HTTPS MCP endpoint (default: `https://r7ai.xyz/mcp`).
- All 20 tools are read-only with zero state mutation.
- Zero runtime npm dependencies, zero shell execution, zero local file reads outside `catalog.json`.

## Development

```bash
npm test
# Live read-only smoke test:
R7_LIVE_TEST=1 npm test
```

## License

MIT — © 2026 R7Lab
