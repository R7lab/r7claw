---
name: r7claw
description: Query 20 live read-only R7Lab MCP intelligence feeds (Korea Naver/Musinsa/Kimchi, Crypto Safety & DeFi, YC, TrustMRR, Substack, Hacker News, arXiv, Prediction Markets, GEO/PQC) with zero API key required.
license: MIT
metadata:
  openclaw:
    emoji: "📡"
    tags: ["mcp", "korea", "naver", "musinsa", "crypto", "defi", "substack", "hacker-news", "arxiv", "ycombinator", "prediction-markets", "zero-key"]
    primaryEnv: "R7_API_KEY"
    envVars:
      - name: "R7_API_KEY"
        required: false
        description: "Optional R7Lab API key (r7k_...) for dedicated credits (500 free non-expiring credits at https://r7ai.xyz/mcp/credits, 0 credits on error)."
---

# R7Claw — 20 Live R7Lab Intelligence Feeds

R7Claw connects OpenClaw directly to the hosted Streamable-HTTP MCP server at `https://r7ai.xyz/mcp`.

- **Zero-key default:** Works immediately out of the box (15 free calls/hr per IP).
- **Optional API key:** Set `R7_API_KEY` or `plugins.entries.r7claw.config.apiKey` to send `X-API-Key` for dedicated non-expiring credits. Mint 500 free trial credits (0 credits charged on error) at <https://r7ai.xyz/mcp/credits>.
- **Wholesale plans:** High-volume monthly keys with invoicing at <https://r7ai.xyz/mcp/wholesale>.

## Workflow

1. Call `r7_explore` first (locally bundled, zero network call) to discover the exact tool name and `inputSchema`.
2. Call `r7_call` with `{ "tool": "<name>", "arguments": { ... } }` to execute the live read-only feed.

## Tools (20 Live Feeds)

- **Korea (3 credits each):** `naver_korea_intel`, `musinsa_kfashion_intel`, `korea_crypto_kimchi_intel`
- **Crypto & DeFi:** `token_verdict` (3 cr), `wallet_audit` (3 cr), `defi_yields_scan` (1 cr), `dex_trending_scan` (1 cr), `gas_oracle` (1 cr), `stablecoin_peg_health` (1 cr), `crypto_sentiment_macro` (1 cr), `ens_identity_lookup` (1 cr)
- **Startups & Revenue:** `trustmrr_revenue_intel` (3 cr), `ycombinator_startup_intel` (1 cr)
- **Research & Media:** `substack_intel` (3 cr), `podcast_rss_intel` (1 cr), `arxiv_papers_intel` (1 cr)
- **Apps & Dev:** `hacker_news_intel` (1 cr), `app_extension_store_intel` (1 cr)
- **Markets & Security/SEO:** `prediction_markets_scan` (1 cr), `geo_aeo_pqc_audit` (1 cr)

All 20 tools are read-only with zero state mutation. Failed calls never consume credits.
