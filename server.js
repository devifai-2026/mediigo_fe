// Production host for the built SPA on Render.
//
// This exists instead of a static site for one reason: it proxies /api and
// /socket.io to the backend, so the browser only ever talks to THIS origin.
// That keeps the httpOnly refresh cookie first-party, exactly as the Vite dev
// proxy does locally — no SameSite=None, no CORS exemption, no backend change.
import express from 'express';
import fs from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createProxyMiddleware } from 'http-proxy-middleware';
import { createMetaResolver, renderHead, robotsTxt, sitemapXml } from './seo.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const dist = path.join(__dirname, 'dist');

const PORT = process.env.PORT || 4173;

// The deployed backend. Only ever read server-side — no VITE_ prefix, so it is
// never inlined into the browser bundle.
const DEFAULT_API_TARGET = 'https://darkslategrey-penguin-138082.hostingersite.com';
const API_TARGET = process.env.API_PROXY_TARGET || DEFAULT_API_TARGET;

if (!process.env.API_PROXY_TARGET) {
  // Not fatal: the default is correct for the standard deploy, and a frontend
  // that cannot reach its API is more useful up (serving the SPA) than dead.
  console.warn(`API_PROXY_TARGET not set — defaulting to ${DEFAULT_API_TARGET}`);
}

// The public address search engines and link previews should use.
const SITE_URL = (process.env.PUBLIC_SITE_URL || 'https://mediigo.com').replace(/\/$/, '');
// A staging or preview deploy must never be indexed: set SEO_NOINDEX=true there.
const NOINDEX_ALL = process.env.SEO_NOINDEX === 'true';

const app = express();
app.disable('x-powered-by');

// Liveness for Render's health check. Declared before the proxy and the SPA
// fallback so it can never be swallowed by either.
app.get('/healthz', (_req, res) => {
  res.json({ ok: true, status: 'alive', uptime: Math.round(process.uptime()) });
});

// Our own agent, not Node's global one. Node 19+ keeps sockets alive by
// default, and reusing a socket the upstream is in the middle of closing is a
// classic source of resets. The 4s idle timeout drops sockets before the
// upstream would (Node's default keepAliveTimeout is 5s).
const upstreamAgent = new (API_TARGET.startsWith('https:') ? https : http).Agent({
  keepAlive: true, keepAliveMsecs: 1000, maxSockets: 50, timeout: 4000,
});

const proxy = createProxyMiddleware({
  target: API_TARGET,
  agent: upstreamAgent,
  changeOrigin: true,
  // app.use('/api', ...) strips the mount path before the proxy sees the
  // request, so put it back — the backend mounts its routes under /api.
  pathRewrite: (p, req) => (req.baseUrl ? req.baseUrl + p : p),
  ws: true, // socket.io upgrades from polling to websocket
  xfwd: true,
  // The backend sets its refresh cookie for its own host. Stripping Domain
  // lets the browser scope it to this origin instead, which is what makes the
  // first-party cookie work through the proxy.
  cookieDomainRewrite: '',
  proxyTimeout: 30000,
  on: {
    // The browser's request to US is same-origin, but it still sends an Origin
    // header, and forwarding it makes the backend evaluate its CORS allowlist
    // against a request that was never cross-origin. Drop it so this reaches
    // the backend as the plain server-to-server call it actually is.
    proxyReq: (proxyReq) => {
      proxyReq.removeHeader('origin');
      proxyReq.removeHeader('referer');
    },
    // An upstream that dies mid-response must reach the browser as a broken
    // response, never as a clean one. Before, a reset after the 200 headers
    // were relayed ended here with res.end(): the browser saw "200, empty
    // body" and screens crashed on it (t?.some is not a function).
    proxyRes: (proxyRes, req, res) => {
      let bytes = 0;
      proxyRes.on('data', (chunk) => { bytes += chunk.length; });
      const broken = (why) => {
        console.error(`proxy: upstream ${why} mid-response ${req.method} ${req.originalUrl}`);
        res.destroy?.();
      };
      // 'close' before the message is complete = the upstream cut it off.
      proxyRes.on('close', () => { if (!proxyRes.complete) broken('closed'); });
      proxyRes.on('error', () => broken('errored'));
      proxyRes.on('end', () => {
        if (proxyRes.statusCode >= 200 && proxyRes.statusCode < 300 && proxyRes.statusCode !== 204 && bytes === 0) {
          console.warn(`proxy: empty upstream ${proxyRes.statusCode} ${req.method} ${req.originalUrl}`);
        }
      });
    },
    error: (err, req, res) => {
      console.error(`proxy error: ${err.message} ${req?.method} ${req?.originalUrl}`);
      // Headers already went out: we cannot turn this into a 502 any more, so
      // cut the connection rather than finish a body that never arrived.
      if (res.headersSent) { res.destroy?.(err); return; }
      if (res.writeHead) res.writeHead(502, { 'Content-Type': 'application/json' });
      res.end?.(JSON.stringify({ ok: false, error: { code: 'BAD_GATEWAY', message: 'The server is busy right now — please try again in a moment.' } }));
    },
  },
});

app.use('/api', proxy);
app.use('/socket.io', proxy);

// ---------------------------------------------------------------- SEO
// robots.txt and sitemap.xml are generated so they always use the configured
// domain (PUBLIC_SITE_URL) and list every live doctor profile.
const indexHtml = (() => {
  try { return fs.readFileSync(path.join(dist, 'index.html'), 'utf8'); } catch { return null; }
})();
const metaFor = createMetaResolver({ siteUrl: SITE_URL, apiTarget: API_TARGET, noindexAll: NOINDEX_ALL });

app.get('/robots.txt', (_req, res) => {
  res.type('text/plain').setHeader('Cache-Control', 'public, max-age=3600');
  res.send(robotsTxt({ siteUrl: SITE_URL, noindexAll: NOINDEX_ALL }));
});

app.get('/sitemap.xml', async (_req, res) => {
  res.type('application/xml').setHeader('Cache-Control', 'public, max-age=3600');
  res.send(await sitemapXml({ siteUrl: SITE_URL, apiTarget: API_TARGET }));
});

// Hashed asset filenames are immutable; index.html must never be cached or
// clients keep booting an old bundle that points at deleted chunks.
app.use(
  express.static(dist, {
    index: false,
    setHeaders: (res, filePath) => {
      if (filePath.endsWith('index.html')) res.setHeader('Cache-Control', 'no-cache');
      else if (filePath.includes(`${path.sep}assets${path.sep}`)) {
        res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      }
    },
  }),
);

// SPA fallback: every non-asset path returns index.html so a hard reload or a
// pasted deep link (/super/staff, /d/queue, /display/:serialId) boots the app
// and lets react-router resolve the route client-side — with that page's SEO
// tags already in the HTML (see seo.js).
app.get('*', async (req, res) => {
  if (!indexHtml) return res.sendFile(path.join(dist, 'index.html'));
  const meta = await metaFor(req.path);
  if (meta.robots?.startsWith('noindex')) res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  res.setHeader('Cache-Control', 'no-cache');
  res.type('html').send(renderHead(indexHtml, meta));
});

/**
 * Keep the backend warm.
 *
 * Render's free tier spins a service down after ~15 minutes without INBOUND
 * traffic, and the cold start that follows takes 20-50s — long enough that the
 * browser abandons the request and Render's edge serves its own 502 page before
 * our proxy timeout ever fires. A visitor's first click after an idle period
 * therefore looks like an outage rather than a slow load.
 *
 * This ping is a real inbound HTTP request to the BACKEND, so it resets that
 * idle timer. Note it can only ever keep the OTHER service warm: a process
 * cannot ping itself awake, because an internal call generates no inbound
 * traffic and the timer dies with the process it lives in. Keeping THIS service
 * warm needs an external monitor hitting /healthz — see README.
 *
 * /healthz is the right target: it deliberately does not touch the database, so
 * this costs one cheap round-trip.
 *
 * The backend now lives on Hostinger rather than Render's free tier, so it does
 * not spin down and this ping is mostly redundant for it. Kept because it is
 * harmless, and because it surfaces an unreachable backend in the frontend's
 * own logs rather than only when a user hits it. Set KEEPALIVE_ENABLED=false to
 * turn it off.
 */
const KEEPALIVE_MS = Number(process.env.KEEPALIVE_INTERVAL_MS || 10 * 60 * 1000);
// Opt-out rather than opt-in: the default deploy is free-tier and wants this.
const KEEPALIVE_ENABLED = process.env.KEEPALIVE_ENABLED !== 'false';

const pingBackend = async () => {
  const url = `${API_TARGET.replace(/\/$/, '')}/healthz`;
  const startedAt = Date.now();
  try {
    // Abort well short of the interval so a hung socket can never stack pings.
    const res = await fetch(url, {
      signal: AbortSignal.timeout(60_000),
      headers: { 'user-agent': 'mediigo-fe-keepalive' },
    });
    const ms = Date.now() - startedAt;
    // Only worth a line when it was slow enough to have been a cold start —
    // otherwise this would write a log entry every ten minutes forever.
    if (!res.ok) console.warn(`keepalive: backend returned ${res.status} in ${ms}ms`);
    else if (ms > 5000) console.log(`keepalive: backend woke in ${ms}ms (was likely asleep)`);
  } catch (err) {
    console.warn(`keepalive: backend unreachable after ${Date.now() - startedAt}ms — ${err.message}`);
  }
};

const server = app.listen(PORT, () => {
  console.log(`Mediigo client on :${PORT} — proxying /api to ${API_TARGET}`);

  if (!KEEPALIVE_ENABLED) {
    console.log('keepalive: disabled via KEEPALIVE_ENABLED=false');
    return;
  }
  console.log(`keepalive: pinging ${API_TARGET}/healthz every ${Math.round(KEEPALIVE_MS / 60000)} min`);
  // unref() so this timer never holds the process open during a shutdown.
  setInterval(pingBackend, KEEPALIVE_MS).unref();
  // One immediate ping: a fresh deploy usually means the backend is cold too,
  // and waking it now beats making the first real visitor wait for it.
  pingBackend();
});

// Without this, socket.io's HTTP->WebSocket upgrade never reaches the proxy.
server.on('upgrade', proxy.upgrade);
