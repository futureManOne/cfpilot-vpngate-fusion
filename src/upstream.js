// Zero-dependency ES module for fetching and sanitizing upstream CFPilot
// subscriptions and clean TCP VPNGate OpenVPN nodes.

const RESERVED_NODE_NAMES = new Set([
  '⚡ CFPilot-高速前置',
  '🏠 纯净住宅-自动优选',
  '🚀 节点选择',
  'DIRECT',
  'REJECT',
]);

const CFPILOT_DROP_NAME_RE =
  /剩余流量|套餐到期|过期时间|官网地址|失联|距离下次重置|流量重置|网址|群组|频道|通知|公告|expire|traffic|notice/i;

const CFPILOT_IPV6_NAME_RE = /IPv6/i;
const CFPILOT_PREFERRED_SCAN_RE = /优选IPv4|本地优选|scan/i;
const MAX_CFPILOT_FALLBACK_WITH_SCAN = 8;
const MAX_CFPILOT_TOTAL_WITH_SCAN = 16;

const DISALLOWED_PROXY_TYPES = new Set([
  'direct',
  'reject',
  'reject-drop',
  'pass',
  'openvpn',
]);

const LOOPBACK_SERVERS = new Set([
  '127.0.0.1',
  'localhost',
  '0.0.0.0',
  '::1',
  '::',
]);

const DEFAULT_SELF_HOST = 'sub.example.com';

function stripControl(str) {
  return String(str == null ? '' : str).replace(/[\x00-\x1f\x7f]/g, ' ');
}

function scrubName(str, maxLen = 100) {
  return stripControl(str).replace(/\s+/g, ' ').trim().slice(0, maxLen);
}

function yamlQuote(str) {
  const s = stripControl(str)
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"');
  return `"${s}"`;
}

function normalizeHost(hostname) {
  return String(hostname || '')
    .trim()
    .toLowerCase()
    .replace(/^\[|\]$/g, '');
}

function isPrivateOrLoopbackHost(hostname) {
  const h = normalizeHost(hostname);
  if (!h) return true;
  if (
    h === 'localhost' ||
    h === '127.0.0.1' ||
    h === '0.0.0.0' ||
    h === '::1' ||
    h === '::' ||
    h === '0:0:0:0:0:0:0:1' ||
    h === '0:0:0:0:0:0:0:0' ||
    h.endsWith('.localhost') ||
    h.endsWith('.local')
  ) {
    return true;
  }

  // IPv4-mapped IPv6 in dotted form (e.g. ::ffff:127.0.0.1) or hex form (::ffff:7f00:1)
  if (h.startsWith('::ffff:')) {
    const rest = h.slice(7);
    if (rest.includes('.')) {
      return isPrivateOrLoopbackHost(rest);
    }
    const hexParts = rest.split(':');
    if (hexParts.length === 2) {
      const hi = parseInt(hexParts[0], 16);
      const lo = parseInt(hexParts[1], 16);
      if (!Number.isNaN(hi) && !Number.isNaN(lo)) {
        const ipv4 = `${(hi >> 8) & 255}.${hi & 255}.${(lo >> 8) & 255}.${lo & 255}`;
        return isPrivateOrLoopbackHost(ipv4);
      }
    }
  }

  // IPv6 ULA (fc00::/7) and link-local (fe80::/10)
  if (/^f[cd][0-9a-f]{2}:/.test(h) || /^fe[89ab][0-9a-f]:/.test(h)) {
    return true;
  }

  // IPv4 dotted quad checks
  const ipv4Match = h.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4Match) {
    const a = Number(ipv4Match[1]);
    const b = Number(ipv4Match[2]);
    if (a === 127 || a === 10 || a === 0) return true;
    if (a === 192 && b === 168) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 169 && b === 254) return true;
  }

  return false;
}

function isSelfHost(hostname, selfHostname) {
  const h = normalizeHost(hostname);
  if (!h) return true;
  if (h === DEFAULT_SELF_HOST) return true;
  if (selfHostname) {
    const cleanSelf = normalizeHost(String(selfHostname).split(':')[0]);
    if (cleanSelf && h === cleanSelf) return true;
  }
  return false;
}

function validateUpstreamUrl(rawUrl, selfHostname) {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) {
    throw new Error('CFPilot 订阅地址不能为空');
  }
  let url;
  try {
    url = new URL(rawUrl.trim());
  } catch {
    throw new Error('CFPilot 订阅地址格式无效');
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new Error('CFPilot 订阅地址仅支持 http 或 https 协议');
  }
  if (isPrivateOrLoopbackHost(url.hostname)) {
    throw new Error('CFPilot 订阅地址禁止指向本地或内网地址');
  }
  if (isSelfHost(url.hostname, selfHostname)) {
    throw new Error('CFPilot 订阅地址禁止指向当前订阅服务自身');
  }
  return url;
}

function parseYamlScalar(raw) {
  const s = String(raw == null ? '' : raw).trim();
  if (!s) return '';
  if (s.startsWith('"')) {
    let out = '';
    let i = 1;
    while (i < s.length) {
      const ch = s[i];
      if (ch === '\\' && i + 1 < s.length) {
        const next = s[i + 1];
        if (next === 'n') out += '\n';
        else if (next === 'r') out += '\r';
        else if (next === 't') out += '\t';
        else if (next === '"' || next === '\\' || next === '/') out += next;
        else out += next;
        i += 2;
        continue;
      }
      if (ch === '"') break;
      out += ch;
      i += 1;
    }
    return out;
  }
  if (s.startsWith("'")) {
    let out = '';
    let i = 1;
    while (i < s.length) {
      if (s[i] === "'" && s[i + 1] === "'") {
        out += "'";
        i += 2;
        continue;
      }
      if (s[i] === "'") break;
      out += s[i];
      i += 1;
    }
    return out;
  }
  // Unquoted scalar: strip YAML inline comment (whitespace + #...)
  const commentIdx = s.search(/\s+#/);
  return (commentIdx === -1 ? s : s.slice(0, commentIdx)).trim();
}

function stripInlineComment(line) {
  let inSingle = false;
  let inDouble = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === "'" && !inDouble) {
      if (inSingle && line[i + 1] === "'") {
        i += 1;
      } else {
        inSingle = !inSingle;
      }
    } else if (ch === '"' && !inSingle) {
      if (ch === '"' && !(i > 0 && line[i - 1] === '\\')) {
        inDouble = !inDouble;
      }
    } else if (ch === '#' && !inSingle && !inDouble) {
      if (i === 0 || /\s/.test(line[i - 1])) {
        return line.slice(0, i).trimEnd();
      }
    }
  }
  return line;
}

// Parse YAML flow style object `{ key: val, ... }` used in single-line Clash proxies
function parseFlowMap(text) {
  let pos = 0;
  const len = text.length;

  function skipWs() {
    while (pos < len && /\s/.test(text[pos])) pos += 1;
  }

  function parseQuoted(quote) {
    pos += 1; // skip opening quote
    let out = '';
    while (pos < len) {
      const ch = text[pos];
      if (quote === '"' && ch === '\\' && pos + 1 < len) {
        const next = text[pos + 1];
        if (next === 'n') out += '\n';
        else if (next === 'r') out += '\r';
        else if (next === 't') out += '\t';
        else out += next;
        pos += 2;
        continue;
      }
      if (quote === "'" && ch === "'" && text[pos + 1] === "'") {
        out += "'";
        pos += 2;
        continue;
      }
      if (ch === quote) {
        pos += 1;
        return out;
      }
      out += ch;
      pos += 1;
    }
    return out;
  }

  function parseBare(stopChars) {
    const start = pos;
    while (pos < len && !stopChars.includes(text[pos])) {
      pos += 1;
    }
    const raw = text.slice(start, pos).trim();
    if (raw === 'true') return true;
    if (raw === 'false') return false;
    if (raw === 'null' || raw === '~') return null;
    if (/^-?\d+$/.test(raw)) {
      const num = Number(raw);
      if (Number.isSafeInteger(num)) return num;
    }
    return raw;
  }

  function parseValue(stopChars) {
    skipWs();
    if (pos >= len) return '';
    const ch = text[pos];
    if (ch === '{') return parseObject();
    if (ch === '[') return parseArray();
    if (ch === '"' || ch === "'") return parseQuoted(ch);
    return parseBare(stopChars);
  }

  function parseArray() {
    pos += 1; // skip '['
    const arr = [];
    while (pos < len) {
      skipWs();
      if (text[pos] === ']') {
        pos += 1;
        return arr;
      }
      if (text[pos] === ',') {
        pos += 1;
        continue;
      }
      arr.push(parseValue(',]'));
      skipWs();
      if (text[pos] === ',') pos += 1;
    }
    return arr;
  }

  function parseObject() {
    pos += 1; // skip '{'
    const obj = {};
    while (pos < len) {
      skipWs();
      if (text[pos] === '}') {
        pos += 1;
        return obj;
      }
      if (text[pos] === ',') {
        pos += 1;
        continue;
      }
      let key;
      if (text[pos] === '"' || text[pos] === "'") {
        key = parseQuoted(text[pos]);
      } else {
        const start = pos;
        while (pos < len && text[pos] !== ':' && text[pos] !== '}' && text[pos] !== ',') {
          pos += 1;
        }
        key = text.slice(start, pos).trim();
      }
      skipWs();
      if (text[pos] === ':') {
        pos += 1;
      }
      const val = parseValue(',}');
      if (key) obj[key] = val;
      skipWs();
      if (text[pos] === ',') pos += 1;
    }
    return obj;
  }

  skipWs();
  if (text[pos] !== '{') return null;
  return parseObject();
}

function formatScalarForYaml(val) {
  if (val === null || val === undefined) return '""';
  if (typeof val === 'boolean' || typeof val === 'number') return String(val);
  const s = stripControl(String(val)).trim();
  if (s === '') return '""';
  if (
    /^(true|false|null|~|-?\d+(\.\d+)?)$/i.test(s) ||
    /[:#\[\]{}&*!|>'"%@`,?]/.test(s) ||
    /^\s|\s$/.test(s)
  ) {
    return yamlQuote(s);
  }
  return s;
}

function emitYamlObjectLines(obj, indent) {
  const pad = ' '.repeat(indent);
  const lines = [];
  for (const [k, v] of Object.entries(obj)) {
    const safeKey = stripControl(k).trim();
    if (!safeKey || safeKey === 'dialer-proxy') continue;
    if (Array.isArray(v)) {
      if (v.length === 0) {
        lines.push(`${pad}${safeKey}: []`);
      } else {
        lines.push(`${pad}${safeKey}:`);
        for (const item of v) {
          if (item && typeof item === 'object' && !Array.isArray(item)) {
            const entries = Object.entries(item);
            if (entries.length === 0) {
              lines.push(`${pad}  - {}`);
            } else {
              const [fk, fv] = entries[0];
              lines.push(`${pad}  - ${stripControl(fk).trim()}: ${formatScalarForYaml(fv)}`);
              for (const [rk, rv] of entries.slice(1)) {
                lines.push(`${pad}    ${stripControl(rk).trim()}: ${formatScalarForYaml(rv)}`);
              }
            }
          } else {
            lines.push(`${pad}  - ${formatScalarForYaml(item)}`);
          }
        }
      }
    } else if (v && typeof v === 'object') {
      lines.push(`${pad}${safeKey}:`);
      lines.push(...emitYamlObjectLines(v, indent + 2));
    } else {
      lines.push(`${pad}${safeKey}: ${formatScalarForYaml(v)}`);
    }
  }
  return lines;
}

function extractProxyItemFromFlow(rawFlowText) {
  const cleaned = stripInlineComment(rawFlowText).trim();
  const obj = parseFlowMap(cleaned);
  if (!obj || typeof obj !== 'object') return null;

  const rawName = obj.name != null ? String(obj.name) : '';
  const type = obj.type != null ? String(obj.type).trim().toLowerCase() : '';
  const server = obj.server != null ? String(obj.server).trim() : '';
  const port = obj.port != null ? Number(obj.port) : NaN;

  const rest = {};
  let hadDialerProxy = false;
  for (const [k, v] of Object.entries(obj)) {
    if (k === 'name') continue;
    if (k === 'dialer-proxy') {
      hadDialerProxy = true;
      continue;
    }
    rest[k] = v;
  }

  return {
    rawName,
    type,
    server,
    port,
    hadDialerProxy,
    buildBlock(finalName) {
      const lines = [`  - name: ${yamlQuote(finalName)}`];
      lines.push(...emitYamlObjectLines(rest, 4));
      return lines.join('\n');
    },
  };
}

function extractProxyItemFromBlock(itemLines) {
  if (!itemLines || itemLines.length === 0) return null;

  // Check if first line is actually a single-line flow map: `  - {name: ...}`
  const firstRaw = itemLines[0];
  const dashIdx = firstRaw.indexOf('-');
  const afterDash = dashIdx >= 0 ? firstRaw.slice(dashIdx + 1).trim() : '';
  if (afterDash.startsWith('{') && itemLines.length === 1) {
    return extractProxyItemFromFlow(afterDash);
  }
  if (afterDash.startsWith('{')) {
    const joined = [afterDash, ...itemLines.slice(1).map((l) => l.trim())].join(' ');
    if (stripInlineComment(joined).trim().endsWith('}')) {
      return extractProxyItemFromFlow(joined);
    }
  }

  // Normalize block lines to relative key indent 0
  const normalized = [];
  let baseKeyIndent = null;

  if (afterDash) {
    normalized.push({ indent: 0, text: afterDash });
  }

  for (let i = 1; i < itemLines.length; i += 1) {
    const line = itemLines[i];
    if (!line.trim() || /^\s*#/.test(line)) continue;
    const indent = line.match(/^ */)[0].length;
    if (baseKeyIndent === null || indent < baseKeyIndent) {
      baseKeyIndent = indent;
    }
  }
  if (baseKeyIndent === null) {
    baseKeyIndent = dashIdx + 2;
  }

  for (let i = 1; i < itemLines.length; i += 1) {
    const line = itemLines[i];
    if (!line.trim() || /^\s*#/.test(line)) continue;
    const indent = line.match(/^ */)[0].length;
    normalized.push({
      indent: Math.max(0, indent - baseKeyIndent),
      text: line.slice(indent),
    });
  }

  // Group into top-level keys (indent === 0) with their nested child lines
  const fields = [];
  let currentField = null;
  for (const entry of normalized) {
    if (entry.indent === 0) {
      const m = entry.text.match(/^([A-Za-z0-9_.-]+)\s*:(.*)$/);
      if (m) {
        currentField = {
          key: m[1],
          rawVal: m[2],
          children: [],
        };
        fields.push(currentField);
        continue;
      }
    }
    if (currentField) {
      currentField.children.push(entry);
    }
  }

  let rawName = '';
  let type = '';
  let server = '';
  let port = NaN;
  let hadDialerProxy = false;
  const keptFields = [];

  for (const f of fields) {
    const keyLower = f.key.toLowerCase();
    if (keyLower === 'name') {
      rawName = parseYamlScalar(f.rawVal);
      continue;
    }
    if (keyLower === 'dialer-proxy') {
      hadDialerProxy = true;
      continue;
    }
    if (keyLower === 'type') {
      type = parseYamlScalar(f.rawVal).toLowerCase();
    } else if (keyLower === 'server') {
      server = parseYamlScalar(f.rawVal).trim();
    } else if (keyLower === 'port') {
      const portStr = parseYamlScalar(f.rawVal);
      if (/^\d+$/.test(portStr)) {
        port = Number(portStr);
      }
    }
    keptFields.push(f);
  }

  return {
    rawName,
    type,
    server,
    port,
    hadDialerProxy,
    buildBlock(finalName) {
      const lines = [`  - name: ${yamlQuote(finalName)}`];
      for (const f of keptFields) {
        const valClean = f.rawVal.trimEnd();
        lines.push(`    ${f.key}:${valClean}`);
        for (const child of f.children) {
          lines.push(`${' '.repeat(4 + child.indent)}${child.text}`);
        }
      }
      return lines.join('\n');
    },
  };
}

function parseProxiesSection(yamlText) {
  const cleanText = String(yamlText || '').replace(/^\uFEFF/, '');
  const lines = cleanText.split(/\r\n|\r|\n/);

  let inProxies = false;
  let sawProxiesKey = false;
  let itemIndent = null;
  const rawItems = [];
  let currentItem = null;

  for (const rawLine of lines) {
    const line = rawLine.replace(/\t/g, '  ');
    const trimmed = line.trim();

    if (!inProxies) {
      if (/^proxies:\s*\[\s*\]\s*(?:#.*)?$/.test(trimmed)) {
        return { sawProxiesKey: true, items: [] };
      }
      if (/^proxies:\s*(?:#.*)?$/.test(line)) {
        inProxies = true;
        sawProxiesKey = true;
      }
      continue;
    }

    if (!trimmed || trimmed.startsWith('#')) continue;

    const indent = line.match(/^ */)[0].length;

    // Exit proxies section upon hitting another top-level YAML key or document separator
    if (indent === 0 && (/^(?:---|\.\.\.)\s*$/.test(trimmed) || /^[A-Za-z0-9_][A-Za-z0-9_.-]*\s*:/.test(trimmed))) {
      break;
    }

    const isListItemStart = trimmed.startsWith('- ') || trimmed === '-';
    if (itemIndent === null && isListItemStart) {
      itemIndent = indent;
    }

    if (itemIndent !== null && indent === itemIndent && isListItemStart) {
      if (currentItem) rawItems.push(currentItem);
      currentItem = [line];
    } else if (currentItem && (itemIndent === null || indent > itemIndent)) {
      currentItem.push(line);
    }
  }

  if (currentItem) rawItems.push(currentItem);

  const items = [];
  for (const itemLines of rawItems) {
    const parsed = extractProxyItemFromBlock(itemLines);
    if (parsed) items.push(parsed);
  }
  return { sawProxiesKey, items };
}

function makeUniqueSafeName(rawName, type, usedNames, fallbackIndex) {
  let base = scrubName(rawName, 96);
  if (!base) {
    base = `CFPilot-${type || 'node'}-${fallbackIndex}`;
  }
  if (
    RESERVED_NODE_NAMES.has(base) ||
    base.toUpperCase() === 'DIRECT' ||
    base.toUpperCase() === 'REJECT'
  ) {
    base = `${base}-CF`;
  }

  let candidate = base;
  let suffix = 2;
  while (
    usedNames.has(candidate) ||
    RESERVED_NODE_NAMES.has(candidate) ||
    candidate.toUpperCase() === 'DIRECT' ||
    candidate.toUpperCase() === 'REJECT'
  ) {
    candidate = `${base} #${suffix}`;
    suffix += 1;
  }
  usedNames.add(candidate);
  return candidate;
}

/**
 * Fetch and parse a CFPilot Clash/Mihomo YAML subscription.
 * @param {string} subUrl
 * @param {string} [selfHostname]
 * @returns {Promise<{ proxies: Array<{ name: string, yamlBlock: string, type: string }>, warnings: string[] }>}
 */
export async function fetchAndParseCfpilot(subUrl, selfHostname = '') {
  const url = validateUpstreamUrl(subUrl, selfHostname);
  if (!url.searchParams.has('target') || !url.searchParams.get('target')) {
    url.searchParams.set('target', 'clash');
  }

  let resp;
  try {
    resp = await fetch(url.toString(), {
      method: 'GET',
      headers: {
        'User-Agent': 'ClashMeta/1.19.0',
        Accept: 'text/yaml, text/plain, application/yaml, */*',
      },
      redirect: 'follow',
      signal: AbortSignal.timeout(15000),
    });
  } catch (err) {
    const isTimeout = err && (err.name === 'TimeoutError' || err.name === 'AbortError');
    throw new Error(isTimeout ? 'CFPilot 订阅请求超时' : 'CFPilot 订阅请求失败');
  }

  // Guard against HTTP redirects targeting loopback/private/self hosts
  if (resp.url) {
    let finalUrl;
    try {
      finalUrl = new URL(resp.url);
    } catch {
      throw new Error('CFPilot 重定向目标地址无效');
    }
    if (
      (finalUrl.protocol !== 'http:' && finalUrl.protocol !== 'https:') ||
      isPrivateOrLoopbackHost(finalUrl.hostname) ||
      isSelfHost(finalUrl.hostname, selfHostname)
    ) {
      throw new Error('CFPilot 订阅重定向至受限地址');
    }
  }

  if (!resp.ok) {
    throw new Error(`CFPilot 订阅返回异常状态 HTTP ${resp.status}`);
  }

  const bodyText = await resp.text();
  if (!bodyText || !bodyText.trim()) {
    throw new Error('CFPilot 订阅返回内容为空');
  }

  const { sawProxiesKey, items } = parseProxiesSection(bodyText);
  if (!sawProxiesKey) {
    throw new Error('CFPilot 订阅未返回有效的 Clash proxies 配置');
  }

  const warnings = [];
  const rawValidProxies = [];
  const usedNames = new Set();
  let droppedInfoCount = 0;
  let droppedIpv6Count = 0;
  let droppedInvalidCount = 0;
  let strippedDialerCount = 0;

  for (let i = 0; i < items.length; i += 1) {
    const item = items[i];
    const cleanRawName = scrubName(item.rawName, 120);

    if (cleanRawName && CFPILOT_DROP_NAME_RE.test(cleanRawName)) {
      droppedInfoCount += 1;
      continue;
    }

    const type = String(item.type || '').trim().toLowerCase();
    if (!type || !/^[a-z0-9_-]+$/.test(type) || DISALLOWED_PROXY_TYPES.has(type)) {
      droppedInvalidCount += 1;
      continue;
    }

    const server = stripControl(item.server || '').trim();
    const serverLower = normalizeHost(server);
    if (
      !server ||
      /\s/.test(server) ||
      LOOPBACK_SERVERS.has(serverLower) ||
      isPrivateOrLoopbackHost(serverLower)
    ) {
      droppedInvalidCount += 1;
      continue;
    }

    // Filter out IPv6-only proxies because output enforces ipv6: false
    if (server.includes(':') || (cleanRawName && CFPILOT_IPV6_NAME_RE.test(cleanRawName))) {
      droppedIpv6Count += 1;
      continue;
    }

    if (!Number.isInteger(item.port) || item.port < 1 || item.port > 65535) {
      droppedInvalidCount += 1;
      continue;
    }

    if (item.hadDialerProxy) {
      strippedDialerCount += 1;
    }

    const name = makeUniqueSafeName(cleanRawName, type, usedNames, i + 1);
    const yamlBlock = item.buildBlock(name);
    rawValidProxies.push({ name, yamlBlock, type });
  }

  // Prioritize user-scanned local optimal IPv4 nodes at the front and cap unverified fallbacks
  const scannedProxies = [];
  const fallbackProxies = [];
  for (const p of rawValidProxies) {
    if (CFPILOT_PREFERRED_SCAN_RE.test(p.name)) {
      scannedProxies.push(p);
    } else {
      fallbackProxies.push(p);
    }
  }

  let proxies;
  let trimmedFallbackCount = 0;
  if (scannedProxies.length >= 3) {
    const fallbackBudget = Math.min(
      MAX_CFPILOT_FALLBACK_WITH_SCAN,
      Math.max(0, MAX_CFPILOT_TOTAL_WITH_SCAN - scannedProxies.length)
    );
    const keptFallbacks = fallbackProxies.slice(0, fallbackBudget);
    trimmedFallbackCount = Math.max(0, fallbackProxies.length - keptFallbacks.length);
    proxies = [...scannedProxies, ...keptFallbacks];
  } else {
    proxies = [...scannedProxies, ...fallbackProxies];
  }

  if (droppedInfoCount > 0) {
    warnings.push(`已过滤 ${droppedInfoCount} 个 CFPilot 提示/公告伪节点`);
  }
  if (droppedIpv6Count > 0) {
    warnings.push(`已过滤 ${droppedIpv6Count} 个 IPv6 前置节点（已禁用 IPv6）`);
  }
  if (droppedInvalidCount > 0) {
    warnings.push(`已跳过 ${droppedInvalidCount} 个无效或不支持的 CFPilot 节点`);
  }
  if (strippedDialerCount > 0) {
    warnings.push(`已清除 ${strippedDialerCount} 个前置节点原有的 dialer-proxy 字段`);
  }
  if (trimmedFallbackCount > 0) {
    warnings.push(
      `已置顶 ${scannedProxies.length} 个本地优选IPv4前置节点，并精简 ${trimmedFallbackCount} 个常规回退节点`
    );
  }
  if (proxies.length === 0) {
    warnings.push('CFPilot 订阅解析完成，但没有可用的前置代理节点');
  }

  return { proxies, warnings };
}

// ------------------------------------------------------------
// VPNGate Clean TCP Fetcher & 4-Tier Anti-502 Fallback Ladder
// ------------------------------------------------------------

function decodeBase64Utf8(b64) {
  const clean = String(b64 || '').replace(/\s+/g, '');
  if (!clean) throw new Error('empty base64');
  const bin = atob(clean);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) {
    bytes[i] = bin.charCodeAt(i);
  }
  return new TextDecoder('utf-8').decode(bytes);
}

function parseOvpnConfig(raw) {
  const lines = String(raw || '').split(/\r\n|\r|\n/);
  const r = {
    remoteHost: null,
    remotePort: null,
    proto: null,
    cipher: null,
    auth: null,
    ca: null,
    cert: null,
    key: null,
    tlsCrypt: null,
    tlsAuth: null,
    compLzo: null,
    dev: null,
    mtu: null,
    ping: null,
    pingRestart: null,
    authUserPass: false,
    keyDirection: null,
  };

  let block = null;
  let blockLines = [];
  const tagMap = {
    '<ca>': 'ca',
    '</ca>': 'ca',
    '<cert>': 'cert',
    '</cert>': 'cert',
    '<key>': 'key',
    '</key>': 'key',
    '<tls-crypt>': 'tlsCrypt',
    '</tls-crypt>': 'tlsCrypt',
    '<tls-auth>': 'tlsAuth',
    '</tls-auth>': 'tlsAuth',
  };

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    const tagKey = trimmed.toLowerCase();
    if (Object.prototype.hasOwnProperty.call(tagMap, tagKey)) {
      const isClose = tagKey.startsWith('</');
      const field = tagMap[tagKey];
      if (!isClose) {
        block = field;
        blockLines = [];
      } else {
        r[field] = blockLines.join('\n').trim();
        block = null;
      }
      continue;
    }

    if (block) {
      blockLines.push(rawLine.replace(/\r$/, ''));
      continue;
    }

    if (!trimmed || trimmed.startsWith('#') || trimmed.startsWith(';')) continue;

    const spaceIdx = trimmed.search(/\s/);
    const dir = (spaceIdx === -1 ? trimmed : trimmed.slice(0, spaceIdx)).toLowerCase();
    const args = spaceIdx === -1 ? '' : trimmed.slice(spaceIdx + 1).trim();

    switch (dir) {
      case 'remote': {
        const parts = args.split(/\s+/);
        if (parts[0] && !r.remoteHost) r.remoteHost = parts[0];
        if (parts[1] && !r.remotePort) r.remotePort = parts[1];
        if (parts[2] && !r.proto) {
          const p3 = parts[2].toLowerCase();
          if (p3.startsWith('tcp')) r.proto = 'tcp';
          else if (p3.startsWith('udp')) r.proto = 'udp';
        }
        break;
      }
      case 'proto': {
        const pArg = args.split(/\s+/)[0].toLowerCase();
        if (pArg.startsWith('tcp')) r.proto = 'tcp';
        else if (pArg.startsWith('udp')) r.proto = 'udp';
        break;
      }
      case 'port':
        if (!r.remotePort && args) r.remotePort = args.split(/\s+/)[0];
        break;
      case 'cipher':
        r.cipher = args.trim();
        break;
      case 'data-ciphers':
        if (!r.cipher && args) r.cipher = args.split(':')[0].trim();
        break;
      case 'auth':
        r.auth = args.trim();
        break;
      case 'comp-lzo':
        r.compLzo = args.trim() || 'yes';
        break;
      case 'dev':
      case 'dev-type': {
        const dArg = args.toLowerCase();
        if (dArg.startsWith('tun')) r.dev = 'tun';
        else if (dArg.startsWith('tap')) r.dev = 'tap';
        break;
      }
      case 'key-direction':
        r.keyDirection = args.trim();
        break;
      case 'auth-user-pass':
        r.authUserPass = true;
        break;
      case 'tun-mtu':
      case 'link-mtu':
        if (!r.mtu && args) r.mtu = args.split(/\s+/)[0];
        break;
      case 'ping':
        r.ping = args.split(/\s+/)[0];
        break;
      case 'ping-restart':
        r.pingRestart = args.split(/\s+/)[0];
        break;
      case 'keepalive': {
        const parts = args.split(/\s+/);
        if (parts[0]) r.ping = parts[0];
        if (parts[1]) r.pingRestart = parts[1];
        break;
      }
      default:
        break;
    }
  }

  return r;
}

const PROBE_CACHE_TTL_MS = 120 * 1000;
const PROBE_BATCH_SIZE = 4;
const MAX_PROBE_CANDIDATES = 16;
const PROBE_TIMEOUT_MS = 1200;
const PROBE_TOTAL_BUDGET_MS = 4500;
const MAIL_PORTS = new Set(['25', '465', '587', '995']);

const probeCache = new Map();

/**
 * Probe TCP reachability of a VPNGate endpoint using Cloudflare Workers Sockets API.
 * Returns null when `cloudflare:sockets` is unavailable (e.g. local Node.js runtime).
 * @param {string} host
 * @param {number|string} port
 * @param {number} [timeoutMs]
 * @returns {Promise<{ ok: boolean, ms: number } | null>}
 */
export async function probeTcpReachable(host, port, timeoutMs = PROBE_TIMEOUT_MS) {
  let connectFn;
  try {
    const mod = await import('cloudflare:sockets');
    connectFn = mod && typeof mod.connect === 'function' ? mod.connect : null;
  } catch {
    return null;
  }
  if (!connectFn) return null;

  const hostname = String(host || '').trim();
  const portNum = Number.parseInt(String(port || ''), 10);
  if (!hostname || !Number.isInteger(portNum) || portNum < 1 || portNum > 65535) {
    return { ok: false, ms: 0 };
  }

  const t0 = Date.now();
  let socket;
  let timerId = null;
  try {
    socket = connectFn({ hostname, port: portNum });
    const openedPromise = Promise.resolve(socket.opened).then(
      () => ({ ok: true }),
      () => ({ ok: false })
    );
    const timeoutPromise = new Promise((resolve) => {
      timerId = setTimeout(() => resolve({ ok: false }), timeoutMs);
    });
    const outcome = await Promise.race([openedPromise, timeoutPromise]);
    const ms = Math.max(1, Date.now() - t0);
    return { ok: Boolean(outcome.ok), ms };
  } catch {
    return { ok: false, ms: Math.max(1, Date.now() - t0) };
  } finally {
    if (timerId !== null) clearTimeout(timerId);
    if (socket && typeof socket.close === 'function') {
      try {
        Promise.resolve(socket.close()).catch(() => {});
      } catch {
        // Ignore socket close errors
      }
    }
  }
}

function clampInt(val, lo, hi, fallback) {
  const num = parseInt(val, 10);
  if (Number.isNaN(num)) return fallback;
  return Math.max(lo, Math.min(hi, num));
}

function nodeKeyIp(s) {
  return String(s.ip || s.parsed?.remoteHost || '').trim();
}

function nodeKeyEndpoint(s) {
  const host = String(s.parsed?.remoteHost || s.ip || '').trim();
  const port = String(s.parsed?.remotePort || '1194').trim();
  return `${host}:${port}`;
}

function isMailPortNode(s) {
  const port = String(s.parsed?.remotePort || '').trim();
  return MAIL_PORTS.has(port) ? 1 : 0;
}

function sortNodes(list, sortMode, nullCleanFallback = -1) {
  const cleanV = (x) =>
    x.quality && typeof x.quality.clean === 'number'
      ? x.quality.clean
      : nullCleanFallback;
  const scoreV = (x) => Number(x.score) || 0;
  const pingV = (x) => (x.ping && x.ping > 0 ? Number(x.ping) : 99999);
  const speedV = (x) => Number(x.speed) || 0;
  const sessionsV = (x) =>
    Number.isFinite(Number(x.numSessions)) ? Number(x.numSessions) : 999;

  return [...list].sort((a, b) => {
    if (sortMode === 'speed') {
      return (
        speedV(b) - speedV(a) ||
        isMailPortNode(a) - isMailPortNode(b) ||
        cleanV(b) - cleanV(a) ||
        sessionsV(a) - sessionsV(b) ||
        pingV(a) - pingV(b) ||
        scoreV(b) - scoreV(a)
      );
    }
    if (sortMode === 'ping') {
      return (
        pingV(a) - pingV(b) ||
        isMailPortNode(a) - isMailPortNode(b) ||
        cleanV(b) - cleanV(a) ||
        sessionsV(a) - sessionsV(b) ||
        speedV(b) - speedV(a) ||
        scoreV(b) - scoreV(a)
      );
    }
    if (sortMode === 'score') {
      return (
        scoreV(b) - scoreV(a) ||
        isMailPortNode(a) - isMailPortNode(b) ||
        cleanV(b) - cleanV(a) ||
        sessionsV(a) - sessionsV(b) ||
        pingV(a) - pingV(b) ||
        speedV(b) - speedV(a)
      );
    }
    // Default 'clean': clean desc -> non-mail ports -> lower numSessions -> faster speed -> lower ping
    return (
      cleanV(b) - cleanV(a) ||
      isMailPortNode(a) - isMailPortNode(b) ||
      sessionsV(a) - sessionsV(b) ||
      speedV(b) - speedV(a) ||
      pingV(a) - pingV(b) ||
      scoreV(b) - scoreV(a)
    );
  });
}

function appendUniqueTieredNodes(
  target,
  candidates,
  limit,
  seenIps,
  seenEndpoints,
  tierRank,
  tierName
) {
  let added = 0;
  for (const node of candidates) {
    if (target.length >= limit) break;
    const ipKey = nodeKeyIp(node);
    const epKey = nodeKeyEndpoint(node);
    if ((ipKey && seenIps.has(ipKey)) || seenEndpoints.has(epKey)) continue;
    if (ipKey) seenIps.add(ipKey);
    seenEndpoints.add(epKey);
    target.push({
      ...node,
      _tierRank: tierRank,
      _tierName: tierName,
    });
    added += 1;
  }
  return added;
}

function sortProbedReachable(list, sortMode) {
  const cleanV = (x) =>
    x.quality && typeof x.quality.clean === 'number' ? x.quality.clean : 50;
  const speedV = (x) => Number(x.speed) || 0;
  const pingV = (x) => (x.ping && x.ping > 0 ? Number(x.ping) : 99999);
  const scoreV = (x) => Number(x.score) || 0;
  const sessionsV = (x) =>
    Number.isFinite(Number(x.numSessions)) ? Number(x.numSessions) : 999;
  const probeMsV = (x) =>
    typeof x.edgeTcpMs === 'number' && Number.isFinite(x.edgeTcpMs) ? x.edgeTcpMs : 9999;
  // Combine edge probe latency and active session load to avoid congested servers
  const probeHealthScore = (x) => probeMsV(x) + sessionsV(x) * 2;

  return [...list].sort((a, b) => {
    const tierDiff = (a._tierRank || 9) - (b._tierRank || 9);
    if (tierDiff !== 0) return tierDiff;

    if (sortMode === 'speed') {
      return (
        speedV(b) - speedV(a) ||
        isMailPortNode(a) - isMailPortNode(b) ||
        probeHealthScore(a) - probeHealthScore(b) ||
        cleanV(b) - cleanV(a)
      );
    }
    if (sortMode === 'ping') {
      return (
        probeMsV(a) - probeMsV(b) ||
        pingV(a) - pingV(b) ||
        sessionsV(a) - sessionsV(b) ||
        cleanV(b) - cleanV(a)
      );
    }
    if (sortMode === 'score') {
      return (
        scoreV(b) - scoreV(a) ||
        probeHealthScore(a) - probeHealthScore(b) ||
        cleanV(b) - cleanV(a)
      );
    }
    // Default 'clean': clean desc -> non-mail ports -> low edgeTcpMs + low numSessions -> high speed
    return (
      cleanV(b) - cleanV(a) ||
      isMailPortNode(a) - isMailPortNode(b) ||
      probeHealthScore(a) - probeHealthScore(b) ||
      speedV(b) - speedV(a) ||
      pingV(a) - pingV(b)
    );
  });
}

function finalizeReturnedNode(node) {
  const out = { ...node };
  delete out._tierRank;
  delete out._tierName;
  const numSessions = Number.isFinite(Number(out.numSessions)) ? Number(out.numSessions) : 0;
  const uptimeMs = Number.isFinite(Number(out.uptime)) ? Number(out.uptime) : 0;
  const uptimeHours = Math.round((uptimeMs / 3600000) * 10) / 10;
  return {
    ...out,
    numSessions,
    uptimeHours,
    edgeTcpMs: typeof out.edgeTcpMs === 'number' ? out.edgeTcpMs : null,
    edgeTcpOk: typeof out.edgeTcpOk === 'boolean' ? out.edgeTcpOk : null,
  };
}

/**
 * Fetch VPNGate servers, rank by anti-congestion health, probe TCP reachability
 * from the Cloudflare Edge, and select clean TCP-only OpenVPN nodes with a
 * smooth anti-502 fallback ladder.
 * @param {string} vgBaseUrl
 * @param {{ cc?: string, n?: number, clean?: boolean, maxRisk?: number, minSpeed?: number, sort?: string, refresh?: boolean, tcpProbe?: (host: string, port: number, timeoutMs?: number) => Promise<{ ok: boolean, ms: number } | null> }} [opts]
 * @returns {Promise<{ nodes: Array<object>, meta: { totalRaw: number, tcpRaw: number, selectedCount: number, probedCount: number, reachableCount: number, degradeTier: string, degradeNote: string } }>}
 */
export async function fetchCleanTcpVpngate(vgBaseUrl, opts = {}) {
  if (typeof vgBaseUrl !== 'string' || !vgBaseUrl.trim()) {
    throw new Error('VPNGate 上游地址不能为空');
  }
  let base;
  try {
    base = new URL(vgBaseUrl.trim());
  } catch {
    throw new Error('VPNGate 上游地址格式无效');
  }
  if (base.protocol !== 'http:' && base.protocol !== 'https:') {
    throw new Error('VPNGate 上游地址仅支持 http 或 https 协议');
  }

  const cc = String(opts?.cc || '').trim().toUpperCase();
  const n = clampInt(opts?.n, 1, 50, 10);
  const clean = opts?.clean !== undefined ? Boolean(opts.clean) : true;
  const parsedMaxRisk =
    opts?.maxRisk !== undefined && opts?.maxRisk !== null && opts?.maxRisk !== ''
      ? Number(opts.maxRisk)
      : -1;
  const maxRisk = Number.isFinite(parsedMaxRisk) ? parsedMaxRisk : -1;
  const parsedMinSpeed =
    opts?.minSpeed !== undefined && opts?.minSpeed !== null && opts?.minSpeed !== ''
      ? Number(opts.minSpeed)
      : 1;
  const minSpeed = Number.isFinite(parsedMinSpeed) && parsedMinSpeed >= 0 ? parsedMinSpeed : 1;
  const sortRaw = String(opts?.sort || 'clean').trim().toLowerCase();
  const sort = ['clean', 'speed', 'ping', 'score'].includes(sortRaw) ? sortRaw : 'clean';
  const refresh = Boolean(opts?.refresh);
  const customProbe = typeof opts?.tcpProbe === 'function' ? opts.tcpProbe : null;
  const probeFn = customProbe || probeTcpReachable;

  const apiUrl = `${vgBaseUrl.replace(/\/+$/, '')}/api/servers${refresh ? '?refresh=1' : ''}`;

  let resp;
  try {
    resp = await fetch(apiUrl, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(20000),
    });
  } catch (err) {
    const isTimeout = err && (err.name === 'TimeoutError' || err.name === 'AbortError');
    throw new Error(isTimeout ? 'VPNGate 上游请求超时' : 'VPNGate 上游请求失败');
  }

  if (!resp.ok) {
    throw new Error(`VPNGate 上游返回 HTTP ${resp.status}`);
  }

  let data;
  try {
    data = await resp.json();
  } catch {
    throw new Error('VPNGate 上游返回了无效的 JSON 数据');
  }

  const rawServers = Array.isArray(data)
    ? data
    : Array.isArray(data?.servers)
      ? data.servers
      : null;
  if (!rawServers || data?.error) {
    throw new Error('VPNGate 上游返回异常列表');
  }

  const totalRaw = rawServers.length;

  // Enforce HARD INVARIANT across all tiers:
  // ONLY TCP (`parsed.proto === 'tcp'`), valid PEM CA, non-tap, no auth-user-pass
  const validTcpPool = [];
  for (const srv of rawServers) {
    if (!srv || !srv.configDataBase64) continue;
    let parsed;
    try {
      parsed = parseOvpnConfig(decodeBase64Utf8(srv.configDataBase64));
    } catch {
      continue;
    }
    if (parsed.proto !== 'tcp') continue;
    if (!parsed.ca || !parsed.ca.includes('BEGIN CERTIFICATE')) continue;
    if (parsed.dev === 'tap') continue;
    if (parsed.authUserPass) continue;

    const host = String(parsed.remoteHost || srv.ip || '').trim();
    if (!host) continue;

    validTcpPool.push({
      ...srv,
      parsed,
    });
  }

  const tcpRaw = validTcpPool.length;
  if (tcpRaw === 0) {
    return {
      nodes: [],
      meta: {
        totalRaw,
        tcpRaw: 0,
        selectedCount: 0,
        probedCount: 0,
        reachableCount: 0,
        degradeTier: 'empty',
        degradeNote: 'VPNGate 当前无可用 TCP 协议节点',
      },
    };
  }

  const matchesCleanStrict = (s) => {
    const q = s.quality;
    if (clean) {
      if (!q || q.proxy || q.hosting || typeof q.clean !== 'number' || q.clean < 50) {
        return false;
      }
    }
    if (maxRisk >= 0) {
      if (!q || typeof q.risk !== 'number' || q.risk > maxRisk) return false;
    }
    return true;
  };

  const matchesGlobalClean = (s) => {
    const q = s.quality;
    return Boolean(q && !q.proxy && !q.hosting && typeof q.clean === 'number' && q.clean >= 50);
  };

  const matchesCc = (s) => !cc || String(s.countryShort || '').trim().toUpperCase() === cc;
  const sessionsOf = (s) => (Number.isFinite(Number(s.numSessions)) ? Number(s.numSessions) : 0);
  const uptimeOf = (s) => Number(s.uptime) || 0;
  const speedOf = (s) => Number(s.speed) || 0;
  const pingOf = (s) => Number(s.ping) || 0;

  const candidateLimit = Math.max(n, MAX_PROBE_CANDIDATES);
  const candidatePool = [];
  const seenIps = new Set();
  const seenEndpoints = new Set();

  // Tier 1: strict-healthy (anti-congestion)
  const tier1Pool = validTcpPool.filter(
    (s) =>
      matchesCc(s) &&
      matchesCleanStrict(s) &&
      sessionsOf(s) <= 50 &&
      uptimeOf(s) >= 1800000 &&
      speedOf(s) >= Math.max(minSpeed, 10) * 1e6 &&
      pingOf(s) > 0 &&
      pingOf(s) <= 150
  );
  appendUniqueTieredNodes(
    candidatePool,
    sortNodes(tier1Pool, sort),
    candidateLimit,
    seenIps,
    seenEndpoints,
    1,
    'strict-healthy'
  );

  // Tier 2a: relax sessions<=80, speed>=minSpeed, any uptime/ping within cc (or global if cc unset)
  if (candidatePool.length < candidateLimit) {
    const tier2aPool = validTcpPool.filter(
      (s) =>
        matchesCc(s) &&
        matchesCleanStrict(s) &&
        sessionsOf(s) <= 80 &&
        (minSpeed <= 0 || speedOf(s) >= minSpeed * 1e6)
    );
    appendUniqueTieredNodes(
      candidatePool,
      sortNodes(tier2aPool, sort),
      candidateLimit,
      seenIps,
      seenEndpoints,
      2,
      cc ? 'relaxed-cc' : 'relaxed-health'
    );
  }

  // Tier 2b: relax all congestion thresholds + allow clean>=30 or null quality within cc
  if (cc && candidatePool.length < candidateLimit) {
    const tier2bPool = validTcpPool.filter((s) => {
      if (!matchesCc(s)) return false;
      const q = s.quality;
      if (q !== null && q !== undefined && typeof q.clean === 'number' && q.clean < 30) {
        return false;
      }
      return true;
    });
    appendUniqueTieredNodes(
      candidatePool,
      sortNodes(tier2bPool, sort, 40),
      candidateLimit,
      seenIps,
      seenEndpoints,
      2,
      'relaxed-cc'
    );
  }

  // Tier 3: global-clean-supplement
  if (candidatePool.length < candidateLimit) {
    const tier3Pool = validTcpPool.filter(matchesGlobalClean);
    appendUniqueTieredNodes(
      candidatePool,
      sortNodes(tier3Pool, 'clean'),
      candidateLimit,
      seenIps,
      seenEndpoints,
      3,
      'global-clean-supplement'
    );
  }

  // Tier 4: global-any-tcp
  if (candidatePool.length < candidateLimit) {
    appendUniqueTieredNodes(
      candidatePool,
      sortNodes(validTcpPool, 'clean', 50),
      candidateLimit,
      seenIps,
      seenEndpoints,
      4,
      'global-any-tcp'
    );
  }

  // Batched Edge TCP Reachability Probe (batchSize=4, max 16 candidates, 4.5s total budget)
  const toProbe = candidatePool.slice(0, MAX_PROBE_CANDIDATES);
  let probeAvailable = true;
  let probedCount = 0;
  let reachableSoFar = 0;
  const probeStart = Date.now();

  if (probeCache.size > 500) {
    const now = Date.now();
    for (const [k, v] of probeCache.entries()) {
      if (now - v.t > PROBE_CACHE_TTL_MS) probeCache.delete(k);
    }
    if (probeCache.size > 500) probeCache.clear();
  }

  for (let i = 0; i < toProbe.length && probeAvailable; i += PROBE_BATCH_SIZE) {
    if (reachableSoFar >= n || Date.now() - probeStart >= PROBE_TOTAL_BUDGET_MS) {
      break;
    }

    const batch = toProbe.slice(i, i + PROBE_BATCH_SIZE);
    await Promise.all(
      batch.map(async (node) => {
        const host = String(node.parsed?.remoteHost || node.ip || '').trim();
        const portNum = Number.parseInt(String(node.parsed?.remotePort || '1194'), 10) || 1194;
        const cacheKey = `${host}:${portNum}`;

        if (!customProbe && !refresh) {
          const cached = probeCache.get(cacheKey);
          if (cached && Date.now() - cached.t <= PROBE_CACHE_TTL_MS) {
            node.edgeTcpOk = cached.ok;
            node.edgeTcpMs = cached.ms;
            probedCount += 1;
            if (cached.ok) reachableSoFar += 1;
            return;
          }
        }

        const res = await probeFn(host, portNum, PROBE_TIMEOUT_MS);
        if (res === null || res === undefined) {
          probeAvailable = false;
          node.edgeTcpOk = null;
          node.edgeTcpMs = null;
          return;
        }

        const ok = Boolean(res.ok);
        const ms = Number.isFinite(res.ms) ? res.ms : null;
        node.edgeTcpOk = ok;
        node.edgeTcpMs = ms;
        probedCount += 1;
        if (ok) reachableSoFar += 1;

        if (!customProbe) {
          probeCache.set(cacheKey, { t: Date.now(), ok, ms });
        }
      })
    );

    if (reachableSoFar >= n || Date.now() - probeStart >= PROBE_TOTAL_BUDGET_MS) {
      break;
    }
  }

  const reachableNodes = toProbe.filter((node) => node.edgeTcpOk === true);
  const reachableCount = reachableNodes.length;

  let chosen;
  let fellBackOnProbe = false;
  if (probedCount > 0) {
    if (reachableCount > 0) {
      chosen = sortProbedReachable(reachableNodes, sort).slice(0, n);
    } else {
      // Anti-502 guarantee: 0 reachable -> keep ranked candidate pool
      chosen = candidatePool.slice(0, n);
      fellBackOnProbe = true;
    }
  } else {
    chosen = candidatePool.slice(0, n);
  }

  const maxTierRank = chosen.reduce((acc, item) => Math.max(acc, item._tierRank || 1), 1);
  let degradeTier = 'strict-healthy';
  let degradeNote = '';

  if (maxTierRank === 1) {
    degradeTier = 'strict-healthy';
  } else if (maxTierRank === 2) {
    degradeTier = cc ? 'relaxed-cc' : 'relaxed-health';
    degradeNote = cc
      ? `${cc} 高健康度 TCP 节点不足 ${n} 个，已平滑放宽在线人数/速度/纯净度阈值`
      : `严格低负载 TCP 节点不足 ${n} 个，已平滑放宽负载与速度阈值`;
  } else if (maxTierRank === 3) {
    degradeTier = 'global-clean-supplement';
    degradeNote = cc
      ? `${cc} 可用 TCP 节点不足，已保留同地区节点并补充全球高纯净 TCP 节点`
      : '同档高健康度节点不足，已补充全球高纯净 TCP 节点';
  } else {
    degradeTier = 'global-any-tcp';
    degradeNote = '高纯净 TCP 节点暂缺，已兜底启用全局可用 TCP 节点';
  }

  if (fellBackOnProbe) {
    degradeTier = maxTierRank <= 1 ? 'tcp-probe-fallback' : degradeTier;
    const probeMsg = '边缘 TCP 拨测暂未命中可达节点，已兜底保留候选 TCP 节点（防 502）';
    degradeNote = degradeNote ? `${degradeNote}；${probeMsg}` : probeMsg;
  }

  const finalNodes = chosen.map(finalizeReturnedNode);

  return {
    nodes: finalNodes,
    meta: {
      totalRaw,
      tcpRaw,
      selectedCount: finalNodes.length,
      probedCount,
      reachableCount,
      degradeTier,
      degradeNote,
    },
  };
}
