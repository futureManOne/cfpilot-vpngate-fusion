// Mihomo (Clash Meta) fusion subscription YAML builder with dialer-proxy chaining

const GROUP_SELECT = '🚀 节点选择';
const GROUP_VG_AUTO = '🏠 纯净住宅-自动优选';
const GROUP_CF_PRE = '⚡ CFPilot-高速前置';

const RESERVED_NAMES = new Set([
  GROUP_SELECT,
  GROUP_VG_AUTO,
  GROUP_CF_PRE,
  'DIRECT',
  'REJECT',
]);

export const COUNTRY_CN = {
  JP: '日本',
  US: '美国',
  KR: '韩国',
  TW: '台湾',
  HK: '香港',
  MO: '澳门',
  SG: '新加坡',
  GB: '英国',
  UK: '英国',
  DE: '德国',
  FR: '法国',
  CA: '加拿大',
  AU: '澳大利亚',
  NZ: '新西兰',
  NL: '荷兰',
  RU: '俄罗斯',
  IN: '印度',
  BR: '巴西',
  VN: '越南',
  TH: '泰国',
  ID: '印度尼西亚',
  MY: '马来西亚',
  PH: '菲律宾',
  TR: '土耳其',
  IT: '意大利',
  ES: '西班牙',
  PT: '葡萄牙',
  SE: '瑞典',
  NO: '挪威',
  FI: '芬兰',
  DK: '丹麦',
  CH: '瑞士',
  AT: '奥地利',
  BE: '比利时',
  IE: '爱尔兰',
  PL: '波兰',
  UA: '乌克兰',
  CZ: '捷克',
  RO: '罗马尼亚',
  HU: '匈牙利',
  GR: '希腊',
  BG: '保加利亚',
  RS: '塞尔维亚',
  HR: '克罗地亚',
  SK: '斯洛伐克',
  SI: '斯洛文尼亚',
  LT: '立陶宛',
  LV: '拉脱维亚',
  EE: '爱沙尼亚',
  LU: '卢森堡',
  IS: '冰岛',
  IL: '以色列',
  AE: '阿联酋',
  SA: '沙特阿拉伯',
  QA: '卡塔尔',
  KW: '科威特',
  ZA: '南非',
  EG: '埃及',
  NG: '尼日利亚',
  KE: '肯尼亚',
  MX: '墨西哥',
  AR: '阿根廷',
  CL: '智利',
  CO: '哥伦比亚',
  PE: '秘鲁',
  VE: '委内瑞拉',
  BD: '孟加拉国',
  PK: '巴基斯坦',
  LK: '斯里兰卡',
  NP: '尼泊尔',
  KH: '柬埔寨',
  MM: '缅甸',
  LA: '老挝',
  MN: '蒙古',
  KZ: '哈萨克斯坦',
  UZ: '乌兹别克斯坦',
  GE: '格鲁吉亚',
  AM: '亚美尼亚',
  AZ: '阿塞拜疆',
  BY: '白俄罗斯',
  MD: '摩尔多瓦',
  CN: '中国',
};

export function flagEmoji(cc) {
  const code = String(cc || '').trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(code)) return '🌐';
  return String.fromCodePoint(
    0x1f1e6 + (code.charCodeAt(0) - 65),
    0x1f1e6 + (code.charCodeAt(1) - 65)
  );
}

/**
 * Strip ASCII control characters (including CR/LF/tabs), collapse whitespace, and cap length.
 */
export function scrub(value, maxLen = 80) {
  return String(value == null ? '' : value)
    .replace(/[\x00-\x1f\x7f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

/**
 * Double-quote a scalar safely for single-line YAML.
 */
export function yamlQuote(str) {
  const clean = String(str == null ? '' : str).replace(/[\x00-\x1f\x7f]/g, ' ');
  return '"' + clean.replace(/\\/g, '\\\\').replace(/"/g, '\\"') + '"';
}

function scrubHost(value) {
  return String(value == null ? '' : value)
    .replace(/[^A-Za-z0-9._:\-]/g, '')
    .slice(0, 253);
}

function scrubPort(value) {
  const match = String(value == null ? '' : value).match(/\d+/);
  if (!match) return null;
  const n = Number(match[0]);
  if (!Number.isInteger(n) || n < 1 || n > 65535) return null;
  return n;
}

function scrubNum(value, fallback) {
  const match = String(value == null ? '' : value).match(/\d+/);
  return match ? Number(match[0]) : fallback;
}

/**
 * Sanitize multiline PEM/key blocks:
 * - Normalize CRLF/CR -> LF
 * - Strip control characters
 * - Drop blank lines inside PEM so YAML literal block scalar never breaks
 */
function sanitizePemLines(value) {
  if (!value) return [];
  const normalized = String(value)
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g, '');
  return normalized
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
}

function formatIndentedBlock(lines, indent = 6) {
  const pad = ' '.repeat(indent);
  return lines.map((line) => pad + line).join('\n');
}

function extractCleanScore(node) {
  const raw = node?.quality?.clean ?? node?.clean ?? node?._q?.clean ?? null;
  if (raw === null || raw === undefined || raw === '') return null;
  const num = Number(raw);
  return Number.isFinite(num) ? Math.max(0, Math.min(100, Math.round(num))) : null;
}

/**
 * Format VPNGate node name: "<flag> <中文地区>-纯净住宅 [纯净<clean>]"
 * Deduplicates collisions with " #2", " #3", ... using usedNames Set.
 */
export function formatVgNodeName(node, usedNames) {
  const cc = scrub(node?.countryShort || node?.cc || '', 8).toUpperCase();
  const flag = flagEmoji(cc);
  const countryCN =
    COUNTRY_CN[cc] ||
    scrub(node?.countryLong, 24) ||
    (cc || '未知');
  const cleanScore = extractCleanScore(node);
  const cleanTag = cleanScore !== null ? `[纯净${cleanScore}]` : '[纯净未知]';
  const base = scrub(`${flag} ${countryCN}-纯净住宅 ${cleanTag}`, 110) || '🌐 未知-纯净住宅 [纯净未知]';

  if (!(usedNames instanceof Set)) {
    return base;
  }

  let candidate = base;
  let seq = 2;
  while (usedNames.has(candidate) || RESERVED_NAMES.has(candidate)) {
    candidate = `${base} #${seq++}`;
  }
  usedNames.add(candidate);
  return candidate;
}

function renderOpenVpnProxy(node, name) {
  const p = node?.parsed;
  if (!p || p.proto !== 'tcp') return null;
  if (p.dev === 'tap' || p.authUserPass) return null;

  const server = scrubHost(p.remoteHost || node?.ip);
  const port = scrubPort(p.remotePort);
  if (!server || !port) return null;

  const caLines = sanitizePemLines(p.ca);
  if (caLines.length === 0 || !caLines.join('\n').includes('BEGIN CERTIFICATE')) {
    return null;
  }

  const lines = [];
  lines.push(`  - name: ${yamlQuote(name)}`);
  lines.push(`    type: openvpn`);
  lines.push(`    server: ${yamlQuote(server)}`);
  lines.push(`    port: ${port}`);
  lines.push(`    proto: tcp`);
  lines.push(`    udp: true`);
  lines.push(`    dialer-proxy: ${yamlQuote(GROUP_CF_PRE)}`);
  lines.push(`    remote-dns-resolve: true`);
  lines.push(`    dns: ["8.8.8.8", "1.1.1.1"]`);

  if (p.cipher) {
    const cipher = scrub(p.cipher, 40);
    if (cipher) lines.push(`    cipher: ${yamlQuote(cipher)}`);
  }
  if (p.auth) {
    const auth = scrub(p.auth, 24);
    if (auth) lines.push(`    auth: ${yamlQuote(auth)}`);
  }

  lines.push(`    ca: |`);
  lines.push(formatIndentedBlock(caLines, 6));

  const certLines = sanitizePemLines(p.cert);
  if (certLines.length > 0) {
    lines.push(`    cert: |`);
    lines.push(formatIndentedBlock(certLines, 6));
  }

  const keyLines = sanitizePemLines(p.key);
  if (keyLines.length > 0) {
    lines.push(`    key: |`);
    lines.push(formatIndentedBlock(keyLines, 6));
  }

  const tlsCryptLines = sanitizePemLines(p.tlsCrypt || p.tlsAuth);
  if (tlsCryptLines.length > 0) {
    lines.push(`    tls-crypt: |`);
    lines.push(formatIndentedBlock(tlsCryptLines, 6));
  }

  if (p.compLzo) {
    const comp = /^(yes|no|adaptive)$/i.test(String(p.compLzo).trim())
      ? scrub(p.compLzo, 12).toLowerCase()
      : 'yes';
    lines.push(`    comp-lzo: ${yamlQuote(comp)}`);
  }
  if (p.mtu) {
    const mtu = scrubNum(p.mtu, 1500);
    if (mtu >= 576 && mtu <= 9000) lines.push(`    mtu: ${mtu}`);
  }
  if (p.ping) {
    const ping = scrubNum(p.ping, 10);
    if (ping > 0 && ping <= 3600) lines.push(`    ping: ${ping}`);
  }
  if (p.pingRestart) {
    const pr = scrubNum(p.pingRestart, 60);
    if (pr > 0 && pr <= 86400) lines.push(`    ping-restart: ${pr}`);
  }

  return lines.join('\n');
}

function stripDialerProxyFromBlock(yamlBlock) {
  return String(yamlBlock || '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n')
    .filter((line) => !/^\s*dialer-proxy\s*:/i.test(line))
    .map((line) => line.replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g, ''))
    .join('\n')
    .trimEnd();
}

function sanitizeCredential(value, maxLen) {
  return String(value == null ? '' : value)
    .replace(/[\x00-\x1f\x7f\s:@]/g, '')
    .slice(0, maxLen);
}

function clampPort(raw, min, max, fallback) {
  if (raw === null || raw === undefined || raw === '') return fallback;
  const n = Number.parseInt(String(raw), 10);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

/**
 * Build deterministic AdsPower multi-port mixed (SOCKS5+HTTP) listener & region group plan.
 */
export function buildAdsPowerPlan({ cfpilotProxies = [], vgNodes = [], opts = {} } = {}) {
  const enabled = Boolean(opts?.adspower);
  const mode = String(opts?.apmode || '').trim().toLowerCase() === 'node' ? 'node' : 'region';
  const basePort = clampPort(opts?.port, 1024, 64900, 42000);
  const lan = Boolean(opts?.lan);
  const listen = lan ? '0.0.0.0' : '127.0.0.1';
  const cleanUser = sanitizeCredential(opts?.apuser, 40);
  const cleanPass = sanitizeCredential(opts?.appass, 64);
  const hasAuth = Boolean(cleanUser && cleanPass);
  const apuser = hasAuth ? cleanUser : '';
  const appass = hasAuth ? cleanPass : '';

  if (!enabled) {
    return {
      enabled: false,
      mode,
      basePort,
      listen,
      lan,
      hasAuth,
      apuser: '',
      appass: '',
      regionGroups: [],
      listeners: [],
      entries: [],
    };
  }

  const usedNames = new Set(RESERVED_NAMES);
  for (const proxy of Array.isArray(cfpilotProxies) ? cfpilotProxies : []) {
    if (!proxy || !proxy.name) continue;
    if (String(proxy.type || '').toLowerCase() === 'openvpn') continue;
    if (proxy.yamlBlock !== undefined) {
      const cleanedBlock = stripDialerProxyFromBlock(proxy.yamlBlock);
      if (!cleanedBlock) continue;
    }
    const cleanName = scrub(proxy.name, 120);
    if (!cleanName || RESERVED_NAMES.has(cleanName) || usedNames.has(cleanName)) continue;
    usedNames.add(cleanName);
  }

  const validItems = [];
  for (const node of Array.isArray(vgNodes) ? vgNodes : []) {
    if (!node || node.parsed?.proto !== 'tcp') continue;
    const rawCc = scrub(node.countryShort || node.cc || '', 8).toUpperCase();
    const cc = /^[A-Z]{2}$/.test(rawCc) ? rawCc : 'UN';
    const flag = flagEmoji(cc);
    const countryCN = COUNTRY_CN[cc] || scrub(node.countryLong, 24) || cc || '未知';
    const nodeName = formatVgNodeName(node, usedNames);
    validItems.push({ node, cc, flag, countryCN, nodeName });
  }

  const entries = [
    {
      name: 'adspower-auto',
      port: basePort,
      type: 'mixed',
      cc: 'ALL',
      flag: '🌐',
      label: '全球纯净住宅（自动优选）',
      proxy: GROUP_VG_AUTO,
      nodeCount: validItems.length,
    },
  ];

  const regionGroups = [];
  const usedListenerNames = new Set(['adspower-auto']);

  if (mode === 'region') {
    const byCc = new Map();
    for (const item of validItems) {
      let bucket = byCc.get(item.cc);
      if (!bucket) {
        if (byCc.size >= 30) continue;
        bucket = {
          cc: item.cc,
          flag: item.flag,
          countryCN: item.countryCN,
          proxies: [],
        };
        byCc.set(item.cc, bucket);
      }
      bucket.proxies.push(item.nodeName);
    }

    let offset = 1;
    for (const bucket of byCc.values()) {
      const port = basePort + offset;
      if (port > 65535) break;
      offset += 1;

      const baseGName =
        scrub(`${bucket.flag} ${bucket.countryCN}-动态住宅`, 100) || `🌐 ${bucket.cc}-动态住宅`;
      let gName = baseGName;
      let seq = 2;
      while (usedNames.has(gName) || RESERVED_NAMES.has(gName)) {
        gName = `${baseGName} #${seq++}`;
      }
      usedNames.add(gName);

      regionGroups.push({
        cc: bucket.cc,
        flag: bucket.flag,
        countryCN: bucket.countryCN,
        name: gName,
        proxies: bucket.proxies,
      });

      const baseLName = `adspower-${bucket.cc.toLowerCase()}`;
      let lName = baseLName;
      let lSeq = 2;
      while (usedListenerNames.has(lName)) {
        lName = `${baseLName}-${lSeq++}`;
      }
      usedListenerNames.add(lName);

      entries.push({
        name: lName,
        port,
        type: 'mixed',
        cc: bucket.cc,
        flag: bucket.flag,
        label: `${bucket.countryCN}动态住宅（自动优选）`,
        proxy: gName,
        nodeCount: bucket.proxies.length,
      });
    }
  } else {
    validItems.forEach((item, idx) => {
      const port = basePort + 1 + idx;
      if (port > 65535) return;

      const baseLName = `adspower-n${idx + 1}`;
      let lName = baseLName;
      let lSeq = 2;
      while (usedListenerNames.has(lName)) {
        lName = `${baseLName}-${lSeq++}`;
      }
      usedListenerNames.add(lName);

      entries.push({
        name: lName,
        port,
        type: 'mixed',
        cc: item.cc,
        flag: item.flag,
        label: item.nodeName,
        proxy: item.nodeName,
        nodeCount: 1,
      });
    });
  }

  const listeners = entries.map((entry) => {
    const listener = {
      name: entry.name,
      type: 'mixed',
      port: entry.port,
      listen,
      udp: true,
      proxy: entry.proxy,
    };
    if (hasAuth) {
      listener.users = [{ username: apuser, password: appass }];
    }
    return listener;
  });

  return {
    enabled: true,
    mode,
    basePort,
    listen,
    lan,
    hasAuth,
    apuser,
    appass,
    regionGroups,
    listeners,
    entries,
  };
}

function renderListenersSection(plan) {
  if (!plan || !plan.enabled || !Array.isArray(plan.listeners) || plan.listeners.length === 0) {
    return [];
  }
  const lines = ['listeners:'];
  for (const l of plan.listeners) {
    lines.push(`  - name: ${yamlQuote(scrub(l.name, 64))}`);
    lines.push(`    type: mixed`);
    lines.push(`    port: ${l.port}`);
    lines.push(`    listen: ${yamlQuote(l.listen)}`);
    lines.push(`    udp: true`);
    lines.push(`    proxy: ${yamlQuote(scrub(l.proxy, 120))}`);
    if (plan.hasAuth && Array.isArray(l.users) && l.users.length > 0) {
      lines.push(`    users:`);
      for (const u of l.users) {
        lines.push(`      - username: ${yamlQuote(u.username)}`);
        lines.push(`        password: ${yamlQuote(u.password)}`);
      }
    }
  }
  lines.push('');
  return lines;
}

function renderRegionGroupsSection(regionGroups) {
  if (!Array.isArray(regionGroups) || regionGroups.length === 0) {
    return [];
  }
  const lines = [];
  for (const g of regionGroups) {
    const members = Array.isArray(g.proxies) && g.proxies.length > 0 ? g.proxies : [GROUP_CF_PRE];
    lines.push(`  - name: ${yamlQuote(scrub(g.name, 120))}`);
    lines.push(`    type: url-test`);
    lines.push(`    url: http://www.gstatic.com/generate_204`);
    lines.push(`    interval: 300`);
    lines.push(`    tolerance: 150`);
    lines.push(`    timeout: 8000`);
    lines.push(`    lazy: true`);
    lines.push(`    proxies:`);
    for (const m of members) {
      lines.push(`      - ${yamlQuote(m)}`);
    }
  }
  return lines;
}

/**
 * Build complete Mihomo (Clash Meta) fusion subscription YAML.
 */
export function buildFusionMihomoYaml({ cfpilotProxies = [], vgNodes = [], vgMeta = {}, opts = {} }) {
  const usedNames = new Set(RESERVED_NAMES);
  const cfpilotBlocks = [];
  const cfpilotNames = [];

  for (const proxy of Array.isArray(cfpilotProxies) ? cfpilotProxies : []) {
    if (!proxy || !proxy.yamlBlock || !proxy.name) continue;
    if (String(proxy.type || '').toLowerCase() === 'openvpn') continue;
    const cleanName = scrub(proxy.name, 120);
    if (!cleanName || RESERVED_NAMES.has(cleanName) || usedNames.has(cleanName)) continue;
    const cleanedBlock = stripDialerProxyFromBlock(proxy.yamlBlock);
    if (!cleanedBlock) continue;
    usedNames.add(cleanName);
    cfpilotNames.push(cleanName);
    cfpilotBlocks.push(cleanedBlock);
  }

  const vgBlocks = [];
  const vgNames = [];
  const validVgNodes = [];

  for (const node of Array.isArray(vgNodes) ? vgNodes : []) {
    // Hard runtime guard: TCP OpenVPN only, never UDP
    if (!node || node.parsed?.proto !== 'tcp') continue;
    const name = formatVgNodeName(node, usedNames);
    const block = renderOpenVpnProxy(node, name);
    if (!block) {
      usedNames.delete(name);
      continue;
    }
    validVgNodes.push(node);
    vgNames.push(name);
    vgBlocks.push(block);
  }

  const plan = buildAdsPowerPlan({ cfpilotProxies, vgNodes: validVgNodes, opts });
  const regionGroupNames = plan.enabled ? plan.regionGroups.map((g) => g.name) : [];

  const cfGroupMembers = cfpilotNames.length > 0 ? cfpilotNames : ['DIRECT'];
  const vgAutoMembers = vgNames.length > 0 ? vgNames : [GROUP_CF_PRE];
  const selectMembers = [GROUP_VG_AUTO, GROUP_CF_PRE, ...regionGroupNames, ...vgNames, 'DIRECT'];

  const allProxyBlocks = [...cfpilotBlocks, ...vgBlocks];
  const tier = scrub(vgMeta?.degradeTier || 'none', 32);
  const ccFilter = scrub(opts?.cc || 'ALL', 12) || 'ALL';
  const allowLan = plan.enabled && plan.lan ? 'true' : 'false';
  const listenersLines = renderListenersSection(plan);
  const regionGroupLines = plan.enabled ? renderRegionGroupsSection(plan.regionGroups) : [];

  const out = [
    `# CFPilot + VPNGate Fusion Mihomo Configuration`,
    `# cfpilot=${cfpilotNames.length} vpngate_tcp=${vgNames.length} cc=${ccFilter} tier=${tier}`,
    `mixed-port: 7890`,
    `allow-lan: ${allowLan}`,
    `bind-address: "*"`,
    `mode: rule`,
    `log-level: info`,
    `ipv6: false`,
    `unified-delay: true`,
    `tcp-concurrent: true`,
    `find-process-mode: off`,
    ``,
    `dns:`,
    `  enable: true`,
    `  ipv6: false`,
    `  listen: 0.0.0.0:1053`,
    `  enhanced-mode: fake-ip`,
    `  fake-ip-range: 198.18.0.1/16`,
    `  fake-ip-filter:`,
    `    - "*.lan"`,
    `    - "*.local"`,
    `    - "+.msftconnecttest.com"`,
    `    - "+.msftncsi.com"`,
    `    - "dns.msftncsi.com"`,
    `    - "msftconnecttest.com"`,
    `    - "msftncsi.com"`,
    `    - "localhost.ptlogin2.qq.com"`,
    `    - "localhost.sec.qq.com"`,
    `    - "+.srv.nintendo.net"`,
    `    - "+.stun.playstation.net"`,
    `    - "xbox.*.microsoft.com"`,
    `    - "+.xboxlive.com"`,
    `    - "+.battlenet.com.cn"`,
    `    - "+.pool.ntp.org"`,
    `    - "time.*.com"`,
    `    - "time.*.gov"`,
    `    - "time.*.edu.cn"`,
    `    - "time.*.apple.com"`,
    `    - "ntp.*.com"`,
    `    - "*.ntp.org.cn"`,
    `    - "proxy.golang.org"`,
    `  default-nameserver:`,
    `    - 223.5.5.5`,
    `    - 119.29.29.29`,
    `  nameserver:`,
    `    - https://doh.pub/dns-query`,
    `    - https://dns.alidns.com/dns-query`,
    `  proxy-server-nameserver:`,
    `    - https://doh.pub/dns-query`,
    `    - https://dns.alidns.com/dns-query`,
    `  fallback:`,
    `    - 1.1.1.1`,
    `    - 8.8.8.8`,
    `  fallback-filter:`,
    `    geoip: true`,
    `    geoip-code: CN`,
    `    ipcidr:`,
    `      - 240.0.0.0/4`,
    ``,
    `sniffer:`,
    `  enable: true`,
    `  force-dns-mapping: true`,
    `  parse-pure-ip: true`,
    `  override-destination: false`,
    `  sniff:`,
    `    HTTP:`,
    `      ports: [80, 8080-8880]`,
    `      override-destination: true`,
    `    TLS:`,
    `      ports: [443, 8443]`,
    `    QUIC:`,
    `      ports: [443, 8443]`,
    ``,
    ...listenersLines,
    `proxies:`,
    ...(allProxyBlocks.length > 0 ? allProxyBlocks : [`  []`]),
    ``,
    `proxy-groups:`,
    `  - name: ${yamlQuote(GROUP_SELECT)}`,
    `    type: select`,
    `    proxies:`,
    ...selectMembers.map((m) => `      - ${yamlQuote(m)}`),
    `  - name: ${yamlQuote(GROUP_VG_AUTO)}`,
    `    type: url-test`,
    `    url: http://www.gstatic.com/generate_204`,
    `    interval: 300`,
    `    tolerance: 150`,
    `    timeout: 8000`,
    `    lazy: true`,
    `    proxies:`,
    ...vgAutoMembers.map((m) => `      - ${yamlQuote(m)}`),
    `  - name: ${yamlQuote(GROUP_CF_PRE)}`,
    `    type: url-test`,
    `    url: http://www.gstatic.com/generate_204`,
    `    interval: 300`,
    `    tolerance: 80`,
    `    timeout: 5000`,
    `    lazy: true`,
    `    proxies:`,
    ...cfGroupMembers.map((m) => `      - ${yamlQuote(m)}`),
    ...regionGroupLines,
    ``,
    `rules:`,
    `  - DOMAIN-SUFFIX,local,DIRECT`,
    `  - DOMAIN-SUFFIX,lan,DIRECT`,
    `  - IP-CIDR,127.0.0.0/8,DIRECT,no-resolve`,
    `  - IP-CIDR,10.0.0.0/8,DIRECT,no-resolve`,
    `  - IP-CIDR,172.16.0.0/12,DIRECT,no-resolve`,
    `  - IP-CIDR,192.168.0.0/16,DIRECT,no-resolve`,
    `  - IP-CIDR,100.64.0.0/10,DIRECT,no-resolve`,
    `  - IP-CIDR,169.254.0.0/16,DIRECT,no-resolve`,
    `  - GEOIP,LAN,DIRECT,no-resolve`,
    `  - GEOIP,CN,DIRECT`,
    `  - MATCH,${GROUP_SELECT}`,
    ``,
  ];

  return out.join('\n');
}
