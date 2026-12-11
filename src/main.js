'use strict';
const { Actor, log } = require('apify');

const BASE = 'https://zoneproof.creasework.com';
const UA = 'zoneproof-apify-actor/1.0';
const enc = encodeURIComponent;

// Bare host for the domain endpoints; full URL for headers/tech.
const hostOf = (d) => new URL(d.includes('://') ? d : `https://${d}`).hostname;
const urlOf = (d) => (d.includes('://') ? d : `https://${d}`);

const PATHS = {
  whois: (d, o) => `/v1/whois/${enc(hostOf(d))}` + (o.raw ? '?raw=true' : ''),
  availability: (d) => `/v1/availability/${enc(hostOf(d))}`,
  dns: (d, o) => `/v1/dns/${enc(hostOf(d))}` + (o.dnsTypes ? `?types=${enc(o.dnsTypes)}` : ''),
  ssl: (d) => `/v1/ssl/${enc(hostOf(d))}`,
  headers: (d) => `/v1/headers?url=${enc(urlOf(d))}`,
  tech: (d) => `/v1/tech?url=${enc(urlOf(d))}`,
  history: (d) => `/v1/${enc(hostOf(d))}/history`,
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// One API call; waits and retries on 429 / 503 UPSTREAM_BUSY (nothing is charged for those).
async function call(key, method, path, body) {
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(BASE + path, {
      method,
      headers: { Authorization: `Bearer ${key}`, 'User-Agent': UA, ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    const data = await res.json().catch(() => ({ error: { code: 'BAD_RESPONSE', message: `HTTP ${res.status}` } }));
    if ((res.status === 429 || res.status === 503) && attempt < 3) {
      const wait = Math.min(Number(res.headers.get('retry-after')) || 5, 30);
      log.info(`${data.error?.code || res.status}: waiting ${wait} s before retrying ${path}`);
      await sleep(wait * 1000);
      continue;
    }
    return { status: res.status, data, remaining: res.headers.get('x-credits-remaining') };
  }
}

async function freeKey() {
  const res = await fetch(`${BASE}/v1/keys/free`, { method: 'POST', headers: { 'User-Agent': UA } });
  const data = await res.json().catch(() => ({}));
  if (res.ok && data.key) return data.key;
  throw new Error(`No free key: ${data.error?.message || `HTTP ${res.status}`} ` +
    `Get your own free key at ${BASE}/free-key and paste it into the "Zoneproof API key" field.`);
}

Actor.main(async () => {
  const input = (await Actor.getInput()) || {};
  const op = input.operation || 'whois';
  if (!PATHS[op]) throw new Error(`Unknown operation "${op}". Use one of: ${Object.keys(PATHS).join(', ')}.`);
  const domains = [...new Set((input.domains || []).map((d) => String(d).trim().toLowerCase()).filter(Boolean))];
  if (!domains.length) throw new Error('Add at least one domain.');
  for (const d of domains) {
    try { hostOf(d); } catch { throw new Error(`Not a domain or URL: "${d}"`); }
  }

  const key = input.apiKey || process.env.ZONEPROOF_API_KEY || (await freeKey());
  let remaining = null;
  let stopped = null; // 402 body once credits run out

  const push = (domain, r) => Actor.pushData({
    operation: op, domain, ok: r.status === 200, http_status: r.status,
    result: r.status === 200 ? r.data : null,
    error: r.status === 200 ? null : (r.data.error || r.data),
    ...(r.data.topup_url ? { topup_url: r.data.topup_url } : {}),
  });

  let todo = domains;
  if (op === 'whois' && input.useBulk !== false && domains.length > 1) {
    todo = [];
    for (let i = 0; i < domains.length && !stopped; i += 20) {
      const chunk = domains.slice(i, i + 20);
      const r = await call(key, 'POST', '/v1/bulk', { domains: chunk.map(hostOf), ...(input.raw ? { raw: true } : {}) });
      if (r.status === 402 && r.data.error?.code === 'PACK_REQUIRED') {
        log.info('Bulk WHOIS needs a key with a pack: looking the domains up one by one (1 credit each).');
        todo = domains.slice(i);
        break;
      }
      if (r.status !== 200) { for (const d of chunk) await push(d, r); if (r.status === 402) stopped = r.data; continue; }
      remaining = r.remaining ?? remaining;
      for (const [j, row] of r.data.results.entries()) {
        await Actor.pushData({ operation: op, domain: chunk[j], ok: !!row.ok, http_status: row.ok ? 200 : null,
          result: row.ok ? row.result : null, error: row.ok ? null : row.error });
      }
    }
  }

  for (const d of todo) {
    if (stopped) break;
    const r = await call(key, 'GET', PATHS[op](d, input));
    remaining = r.remaining ?? remaining;
    await push(d, r);
    if (r.status === 402) stopped = r.data;
  }

  if (stopped) {
    const why = stopped.error?.message || 'out of credits.';
    const msg = `Stopped: ${why}${stopped.topup_url && !why.includes(stopped.topup_url) ? ` Add credits: ${stopped.topup_url}` : ''}`;
    log.warning(msg);
    await Actor.setStatusMessage(msg);
  } else {
    await Actor.setStatusMessage(`Done: ${domains.length} domain(s), ${op}.${remaining != null ? ` Credits left on the key: ${remaining}.` : ''}`);
  }
});
