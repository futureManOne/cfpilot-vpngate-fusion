import { fetchAndParseCfpilot, fetchCleanTcpVpngate } from './upstream.js';
import {
  buildFusionMihomoYaml,
  buildAdsPowerPlan,
  formatVgNodeName,
  COUNTRY_CN,
  flagEmoji,
  scrub,
} from './chain.js';
import { renderHomePage } from './ui.js';

const DEFAULT_VG_BASE_URL = 'https://vg.example.com';

function clampInt(raw, min, max, fallback) {
  if (raw === null || raw === undefined || raw === '') return fallback;
  const n = Number.parseInt(String(raw), 10);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function clampFloat(raw, min, max, fallback) {
  if (raw === null || raw === undefined || raw === '') return fallback;
  const n = Number(raw);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

/**
 * Constant-time string equality check on UTF-8 byte representations.
 */
function timingSafeEqualStr(a, b) {
  const enc = new TextEncoder();
  const aBytes = enc.encode(String(a || ''));
  const bBytes = enc.encode(String(b || ''));
  const maxLen = Math.max(aBytes.length, bBytes.length);
  let diff = aBytes.length ^ bBytes.length;
  for (let i = 0; i < maxLen; i++) {
    diff |= (aBytes[i] ?? 0) ^ (bBytes[i] ?? 0);
  }
  return diff === 0;
}

function extractRequestToken(request, url) {
  const qToken = url.searchParams.get('token');
  if (qToken) return qToken;
  const xToken = request.headers.get('x-access-token');
  if (xToken) return xToken;
  const auth = request.headers.get('authorization') || '';
  const m = auth.match(/^Bearer\s+(.+)$/i);
  return m ? m[1].trim() : '';
}

function isAuthorized(request, url, env) {
  const expected = env?.ACCESS_TOKEN ? String(env.ACCESS_TOKEN) : '';
  if (!expected) return true;
  const provided = extractRequestToken(request, url);
  if (!provided) return false;
  return timingSafeEqualStr(provided, expected);
}

/**
 * Redact URLs, UUIDs, and known secret strings from any error message.
 */
function sanitizeErrorMessage(err, secrets = []) {
  let msg = err && err.message ? String(err.message) : 'Upstream request failed';
  for (const secret of secrets) {
    if (secret && typeof secret === 'string' && secret.length >= 4) {
      msg = msg.split(secret).join('[redacted]');
    }
  }
  msg = msg
    .replace(/https?:\/\/[^\s'"]+/gi, '[redacted-url]')
    .replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, '[redacted-uuid]')
    .replace(/[\x00-\x1f\x7f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 200);
  return msg || 'Upstream request failed';
}

function sanitizeCredential(value, maxLen) {
  return String(value == null ? '' : value)
    .replace(/[\x00-\x1f\x7f\s:@]/g, '')
    .slice(0, maxLen);
}

function parseQueryOptions(url) {
  const q = url.searchParams;
  const rawCc = (q.get('cc') || '').trim().toUpperCase();
  const cc = /^[A-Z]{2}$/.test(rawCc) ? rawCc : '';
  const n = clampInt(q.get('n'), 1, 30, 10);
  const cleanRaw = (q.get('clean') || '').trim().toLowerCase();
  const clean = !(cleanRaw === '0' || cleanRaw === 'false');
  const maxRisk = clampInt(q.get('maxrisk'), 0, 100, -1);
  const minSpeed = clampFloat(q.get('min'), 0, 100000, 1);
  const sortRaw = (q.get('sort') || 'clean').trim().toLowerCase();
  const sort = ['clean', 'score', 'speed', 'ping'].includes(sortRaw) ? sortRaw : 'clean';
  const refresh = q.get('refresh') === '1' || q.get('refresh') === 'true';

  const adspowerRaw = (q.get('adspower') || '').trim().toLowerCase();
  const adspower = adspowerRaw === '1' || adspowerRaw === 'true';
  const apmodeRaw = (q.get('apmode') || '').trim().toLowerCase();
  const apmode = apmodeRaw === 'node' ? 'node' : 'region';
  const port = clampInt(q.get('port'), 1024, 64900, 42000);
  const lanRaw = (q.get('lan') || '').trim().toLowerCase();
  const lan = lanRaw === '1' || lanRaw === 'true';
  const apuser = sanitizeCredential(q.get('apuser'), 40);
  const appass = sanitizeCredential(q.get('appass'), 64);

  return {
    cc,
    n,
    clean,
    maxRisk,
    minSpeed,
    sort,
    refresh,
    adspower,
    apmode,
    port,
    lan,
    apuser,
    appass,
  };
}

function jsonResponse(payload, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      'access-control-allow-origin': '*',
      'x-content-type-options': 'nosniff',
    },
  });
}

function buildPreviewNodes(cfpilotProxies, vgNodes) {
  const usedNames = new Set([
    '🚀 节点选择',
    '🏠 纯净住宅-自动优选',
    '⚡ CFPilot-高速前置',
    'DIRECT',
    'REJECT',
  ]);
  for (const p of Array.isArray(cfpilotProxies) ? cfpilotProxies : []) {
    if (!p || !p.name) continue;
    if (String(p.type || '').toLowerCase() === 'openvpn') continue;
    const cleanName = scrub(p.name, 120);
    if (cleanName) usedNames.add(cleanName);
  }

  const out = [];
  for (const node of Array.isArray(vgNodes) ? vgNodes : []) {
    if (!node || node.parsed?.proto !== 'tcp') continue;
    const cc = scrub(node.countryShort || node.cc || '', 8).toUpperCase();
    const q = node.quality || node._q || null;
    const rawClean = q?.clean ?? node.clean ?? null;
    const clean =
      rawClean !== null && rawClean !== undefined && Number.isFinite(Number(rawClean))
        ? Math.round(Number(rawClean))
        : null;
    const rawRisk = q?.risk ?? node.risk ?? null;
    const risk =
      rawRisk !== null && rawRisk !== undefined && Number.isFinite(Number(rawRisk))
        ? Math.round(Number(rawRisk))
        : null;
    const grade = scrub(q?.grade ?? node.grade ?? (clean === null ? 'unknown' : clean >= 80 ? 'clean' : clean >= 50 ? 'mid' : 'risk'), 20);
    const pingNum = Number(node.ping);
    const speedNum = Number(node.speed);
    const sessionsNum = Number(node.numSessions);
    const edgeMsNum =
      node.edgeTcpMs !== null && node.edgeTcpMs !== undefined ? Number(node.edgeTcpMs) : NaN;
    const uptimeHoursNum =
      node.uptimeHours !== null && node.uptimeHours !== undefined
        ? Number(node.uptimeHours)
        : Number.isFinite(Number(node.uptime))
          ? Number(node.uptime) / 3600000
          : NaN;

    out.push({
      name: formatVgNodeName(node, usedNames),
      countryShort: cc || 'UN',
      countryCN: COUNTRY_CN[cc] || scrub(node.countryLong, 24) || cc || '未知',
      flag: flagEmoji(cc),
      clean,
      risk,
      grade,
      proto: 'tcp',
      ping: Number.isFinite(pingNum) ? Math.round(pingNum) : null,
      speedMbps: Number.isFinite(speedNum) ? Number((speedNum / 1e6).toFixed(2)) : null,
      isp: scrub(q?.isp ?? node.isp ?? node.operator ?? '', 80) || '-',
      numSessions: Number.isFinite(sessionsNum) ? Math.round(sessionsNum) : null,
      edgeTcpMs: Number.isFinite(edgeMsNum) ? Math.round(edgeMsNum) : null,
      edgeTcpOk: typeof node.edgeTcpOk === 'boolean' ? node.edgeTcpOk : null,
      uptimeHours: Number.isFinite(uptimeHoursNum) ? Number(uptimeHoursNum.toFixed(1)) : null,
    });
  }
  return out;
}

async function fetchFusionData({ rawCf, vgBaseUrl, selfHostname, opts, secrets }) {
  const cfPromise = rawCf
    ? fetchAndParseCfpilot(rawCf, selfHostname)
    : Promise.resolve({ proxies: [], warnings: [] });

  const vgPromise = fetchCleanTcpVpngate(vgBaseUrl, opts);

  const [cfSettled, vgSettled] = await Promise.allSettled([cfPromise, vgPromise]);

  if (cfSettled.status === 'rejected') {
    const errMsg = sanitizeErrorMessage(cfSettled.reason, secrets);
    const isClientErr =
      /不能为空|格式无效|仅支持|禁止指向|invalid|loopback|private|self|protocol|url|host|missing/i.test(
        errMsg
      );
    const err = new Error(errMsg);
    err.status = isClientErr ? 400 : 502;
    throw err;
  }

  const cfpilotProxies = Array.isArray(cfSettled.value?.proxies) ? cfSettled.value.proxies : [];

  let vgNodes = [];
  let vgMeta = {
    totalRaw: 0,
    tcpRaw: 0,
    selectedCount: 0,
    probedCount: 0,
    reachableCount: 0,
    degradeTier: 'none',
    degradeNote: '',
  };

  if (vgSettled.status === 'fulfilled' && vgSettled.value) {
    vgNodes = Array.isArray(vgSettled.value.nodes) ? vgSettled.value.nodes : [];
    vgMeta = {
      ...vgMeta,
      ...(vgSettled.value.meta || {}),
    };
  } else {
    vgMeta = {
      totalRaw: 0,
      tcpRaw: 0,
      selectedCount: 0,
      probedCount: 0,
      reachableCount: 0,
      degradeTier: 'upstream-error',
      degradeNote: 'VPNGate upstream unavailable; fallback to CFPilot direct',
    };
  }

  return { cfpilotProxies, vgNodes, vgMeta };
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const path = url.pathname;

    if (request.method === 'OPTIONS') {
      return new Response(null, {
        status: 204,
        headers: {
          'access-control-allow-origin': '*',
          'access-control-allow-methods': 'GET, HEAD, OPTIONS',
          'access-control-allow-headers': 'Content-Type, Authorization, X-Access-Token',
          'access-control-max-age': '86400',
        },
      });
    }

    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return jsonResponse({ error: 'Method Not Allowed' }, 405);
    }

    const vgBaseUrl = String(env?.VPNGATE_BASE_URL || DEFAULT_VG_BASE_URL).replace(/\/+$/, '');
    const hasDefaultCfpilot = Boolean(env?.CFPILOT_SUB_URL && String(env.CFPILOT_SUB_URL).trim());
    const hasAccessToken = Boolean(env?.ACCESS_TOKEN && String(env.ACCESS_TOKEN).trim());

    if (path === '/' || path === '/index.html') {
      const html = renderHomePage({
        hasDefaultCfpilot,
        hasAccessToken,
        vgBaseUrl,
        origin: url.origin,
      });
      return new Response(request.method === 'HEAD' ? null : html, {
        status: 200,
        headers: {
          'content-type': 'text/html; charset=utf-8',
          'cache-control': 'no-store',
          'x-content-type-options': 'nosniff',
        },
      });
    }

    if (path === '/health') {
      return jsonResponse({
        ok: true,
        service: 'fusion-sub-worker',
        hasDefaultCfpilot,
        vgBaseUrl,
      });
    }

    const isSubRoute =
      path === '/sub' ||
      path === '/clash' ||
      path === '/mihomo' ||
      path === '/subscribe';
    const isPreviewRoute = path === '/api/preview';

    if (!isSubRoute && !isPreviewRoute) {
      return jsonResponse({ error: 'Not Found' }, 404);
    }

    if (!isAuthorized(request, url, env)) {
      if (isPreviewRoute) {
        return jsonResponse({ error: 'Unauthorized: invalid or missing access token' }, 401);
      }
      return new Response('Unauthorized: invalid or missing access token', {
        status: 401,
        headers: {
          'content-type': 'text/plain; charset=utf-8',
          'cache-control': 'no-store',
        },
      });
    }

    const opts = parseQueryOptions(url);
    const queryCf = (url.searchParams.get('cf') || '').trim();
    const envCf = env?.CFPILOT_SUB_URL ? String(env.CFPILOT_SUB_URL).trim() : '';
    const rawCf = queryCf || envCf;
    const rawApUser = url.searchParams.get('apuser') || '';
    const rawApPass = url.searchParams.get('appass') || '';
    const secrets = [
      envCf,
      env?.ACCESS_TOKEN,
      queryCf,
      extractRequestToken(request, url),
      rawApUser,
      rawApPass,
      opts.apuser,
      opts.appass,
    ];

    if (isSubRoute && !rawCf) {
      return new Response(
        'Missing CFPilot subscription URL: pass ?cf=... or configure CFPILOT_SUB_URL secret.',
        {
          status: 400,
          headers: {
            'content-type': 'text/plain; charset=utf-8',
            'cache-control': 'no-store',
          },
        }
      );
    }

    try {
      const { cfpilotProxies, vgNodes, vgMeta } = await fetchFusionData({
        rawCf,
        vgBaseUrl,
        selfHostname: url.hostname,
        opts,
        secrets,
      });

      if (isPreviewRoute) {
        const nodes = buildPreviewNodes(cfpilotProxies, vgNodes);
        const plan = buildAdsPowerPlan({ cfpilotProxies, vgNodes, opts });
        return jsonResponse({
          ok: true,
          cfpilotCount: cfpilotProxies.length,
          vgMeta,
          nodes,
          adspower: {
            enabled: plan.enabled,
            mode: plan.mode,
            basePort: plan.basePort,
            listen: plan.listen,
            lan: plan.lan,
            hasAuth: plan.hasAuth,
            entries: plan.entries,
          },
        });
      }

      if (cfpilotProxies.length === 0) {
        return new Response('CFPilot upstream returned 0 valid proxy nodes.', {
          status: 502,
          headers: {
            'content-type': 'text/plain; charset=utf-8',
            'cache-control': 'no-store',
          },
        });
      }

      const yaml = buildFusionMihomoYaml({
        cfpilotProxies,
        vgNodes,
        vgMeta,
        opts,
      });

      return new Response(request.method === 'HEAD' ? null : yaml, {
        status: 200,
        headers: {
          'content-type': 'text/yaml; charset=utf-8',
          'profile-update-interval': '12',
          'cache-control': 'no-store',
          'content-disposition': "attachment; filename*=utf-8''cfpilot-vpngate-fusion.yaml",
          'access-control-allow-origin': '*',
          'x-content-type-options': 'nosniff',
        },
      });
    } catch (err) {
      const msg = sanitizeErrorMessage(err, secrets);
      const status = err && Number.isInteger(err.status) ? err.status : 502;
      if (isPreviewRoute) {
        return jsonResponse({ error: msg }, status);
      }
      return new Response(`Error: ${msg}`, {
        status,
        headers: {
          'content-type': 'text/plain; charset=utf-8',
          'cache-control': 'no-store',
        },
      });
    }
  },
};
