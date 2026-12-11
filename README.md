# Zoneproof Domain Lookup: WHOIS, Availability, DNS, SSL, Headers, Tech

Look up a list of domains and get **one clean JSON row per domain**: WHOIS/RDAP (registrar, creation and expiry dates, name servers, status), availability, DNS records, SSL certificate expiry, HTTP headers, detected technologies, or the WHOIS changes Zoneproof has recorded.

No AI and no guessing: answers come straight from the registries (RDAP, port-43 WHOIS), DNS and the target site, through the [Zoneproof API](https://zoneproof.creasework.com).

## Lookups

| `operation` | What you get per domain | Credits |
| --- | --- | --- |
| `whois` | Registrar, created / updated / expiry dates, name servers, status codes, DNSSEC; optional raw registry answer | 1 (bulk: 1 per 20 domains) |
| `availability` | Registered or free | 1 |
| `dns` | A, AAAA, MX, NS, TXT, CNAME, SOA, CAA (all 8 or the types you pick) | 1 |
| `ssl` | Certificate issuer, validity dates, days to expiry | 1 |
| `headers` | HTTP response headers of `https://<domain>` (or the URL you give) | 1 |
| `tech` | Technologies detected on the site | 1 |
| `history` | WHOIS changes Zoneproof has recorded for the domain (needs a key with a pack) | 10 |

## Input example

```json
{
  "operation": "whois",
  "domains": ["example.com", "wikipedia.org", "openai.com"],
  "apiKey": "zp_...",
  "useBulk": true
}
```

## Output example (one dataset row)

```json
{
  "operation": "whois",
  "domain": "example.com",
  "ok": true,
  "http_status": 200,
  "result": {
    "domain": {
      "domain": "example.com",
      "status": ["clientDeleteProhibited", "clientTransferProhibited", "clientUpdateProhibited"],
      "name_servers": ["elliott.ns.cloudflare.com", "hera.ns.cloudflare.com"],
      "created_date": "1995-08-14T04:00:00.000Z",
      "expiration_date": "2027-08-13T04:00:00.000Z"
    },
    "registrar": { "name": "RESERVED-Internet Assigned Numbers Authority", "iana_id": "376" },
    "registered": true,
    "source": "rdap"
  },
  "error": null
}
```

A failed lookup gives `ok: false` and an `error` object (code and message) instead of `result`.

## Pricing

The Actor itself is free; lookups are paid with **your own Zoneproof API key** (Apify bills only its usual platform compute).

- **Free key:** 500 credits a month. Get one at <https://zoneproof.creasework.com/free-key> and paste it into the "Zoneproof API key" field.
- **Packs:** one-time, credits never expire, from EUR 9 for 25,000 credits. Bulk WHOIS (20 domains per request) and history need a key with a pack.
- If you leave the key empty, the Actor asks Zoneproof for a free key. Zoneproof gives one free key per network per day, so on Apify's shared servers this is often refused: the run then tells you where to get your own.
- When the key runs out of credits, the run stops and its status message carries the link that adds credits to the same key.

## Good to know

- Duplicate domains are looked up once; `https://` URLs are accepted (the host is used, except for `headers` and `tech`).
- Uncached registry lookups are paced per registry; on a busy registry the Actor waits and retries (nothing is charged for those waits).
- Registries publish different fields: some TLDs give no dates or registrar through RDAP/WHOIS.

## More

- Docs and full REST API (monitoring with e-mail and webhook alerts, history, MCP server for AI agents): <https://zoneproof.creasework.com/docs>
- Support: hello@creasework.com
