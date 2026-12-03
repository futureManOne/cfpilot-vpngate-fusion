/**
 * Zero-dependency dark minimalist Chinese UI renderer for fusion-sub-worker.
 */

const COUNTRY_PRESETS = [
  { code: '', flag: '🌐', label: '全部国家' },
  { code: 'JP', flag: '🇯🇵', label: '日本' },
  { code: 'US', flag: '🇺🇸', label: '美国' },
  { code: 'KR', flag: '🇰🇷', label: '韩国' },
  { code: 'SG', flag: '🇸🇬', label: '新加坡' },
  { code: 'TW', flag: '🇹🇼', label: '台湾' },
  { code: 'GB', flag: '🇬🇧', label: '英国' },
  { code: 'DE', flag: '🇩🇪', label: '德国' },
];

/**
 * Escapes HTML special characters to prevent XSS.
 * @param {unknown} value
 * @returns {string}
 */
export function escapeHtml(value) {
  if (value === null || value === undefined) return '';
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
    .replace(/`/g, '&#96;');
}

/**
 * Serializes data safely for inline <script> embedding.
 * @param {unknown} value
 * @returns {string}
 */
function safeJsonForScript(value) {
  return JSON.stringify(value)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

function renderEyeIcon() {
  return `<svg class="icon-eye" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/></svg>`;
}

function renderPrivacyBanner({ hasDefaultCfpilot, hasAccessToken, vgBaseUrl }) {
  const cfBadgeClass = hasDefaultCfpilot ? 'badge-emerald' : 'badge-amber';
  const cfBadgeText = hasDefaultCfpilot ? '服务端 Secret 已启用' : '需手动输入订阅';
  const cfDesc = hasDefaultCfpilot
    ? '已启用服务端加密 CFPilot 订阅，输入框留空即可直接使用（仅在 Worker 内存请求上游，绝不明文下发）。'
    : '未检测到服务端 CFPilot 默认订阅，请在下方输入您的 CFPilot Clash/Mihomo 订阅链接。';

  const tokenBadgeClass = hasAccessToken ? 'badge-cyan' : 'badge-muted';
  const tokenBadgeText = hasAccessToken ? 'ACCESS_TOKEN 鉴权已开启' : '未启用访问令牌';
  const tokenDesc = hasAccessToken
    ? '生成订阅与预览接口受服务端访问令牌保护，请在下方填写访问令牌。'
    : '当前服务未配置 ACCESS_TOKEN，任何人可通过链接参数生成订阅。';

  const safeVgUrl = escapeHtml(vgBaseUrl || '未配置');

  return `
  <section class="banner" aria-label="隐私与安全状态">
    <div class="banner-head">
      <div class="banner-title">
        <span class="pulse-dot" aria-hidden="true"></span>
        <span>零明文泄露 · 链式代理控制台</span>
      </div>
      <div class="banner-badges">
        <span class="badge ${cfBadgeClass}">${cfBadgeText}</span>
        <span class="badge ${tokenBadgeClass}">${tokenBadgeText}</span>
      </div>
    </div>
    <div class="banner-grid">
      <div class="banner-item">
        <div class="banner-k">CFPilot 前置订阅 (CFPILOT_SUB_URL)</div>
        <div class="banner-v">${escapeHtml(cfDesc)}</div>
      </div>
      <div class="banner-item">
        <div class="banner-k">接口鉴权 (ACCESS_TOKEN)</div>
        <div class="banner-v">${escapeHtml(tokenDesc)}</div>
      </div>
      <div class="banner-item">
        <div class="banner-k">纯净住宅出口源 (VPNGate TCP)</div>
        <div class="banner-v mono">${safeVgUrl}</div>
      </div>
    </div>
  </section>`;
}

function renderCountryOptions() {
  return COUNTRY_PRESETS.map(
    (item) =>
      `<button type="button" class="pill${item.code === '' ? ' active' : ''}" data-cc="${escapeHtml(item.code)}">${item.flag} ${escapeHtml(item.label)}${item.code ? ` <span class="pill-code">${escapeHtml(item.code)}</span>` : ''}</button>`
  ).join('');
}

function renderStyles() {
  return `<style>
  :root {
    --bg: #07090d;
    --bg-elev: #0d1117;
    --card: #111722;
    --card-2: #0f141e;
    --border: rgba(148, 163, 184, 0.14);
    --border-strong: rgba(148, 163, 184, 0.28);
    --text: #e6edf3;
    --text-dim: #94a3b8;
    --text-muted: #64748b;
    --emerald: #10b981;
    --emerald-bg: rgba(16, 185, 129, 0.12);
    --cyan: #38bdf8;
    --cyan-bg: rgba(56, 189, 248, 0.12);
    --amber: #f59e0b;
    --amber-bg: rgba(245, 158, 11, 0.14);
    --red: #f43f5e;
    --red-bg: rgba(244, 63, 94, 0.14);
    --accent: #34d399;
    --radius: 12px;
    --mono: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", monospace;
    --sans: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif;
  }
  *, *::before, *::after { box-sizing: border-box; }
  html, body {
    margin: 0;
    padding: 0;
    background: radial-gradient(1200px 600px at 15% -10%, rgba(16, 185, 129, 0.08), transparent 60%),
                radial-gradient(900px 500px at 90% 0%, rgba(56, 189, 248, 0.06), transparent 55%),
                var(--bg);
    color: var(--text);
    font-family: var(--sans);
    font-size: 14px;
    line-height: 1.55;
    -webkit-font-smoothing: antialiased;
  }
  .wrap {
    max-width: 1080px;
    margin: 0 auto;
    padding: 28px 18px 56px;
  }
  .header {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: flex-end;
    gap: 14px;
    margin-bottom: 20px;
  }
  .brand {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .brand-tag {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    width: fit-content;
    font-family: var(--mono);
    font-size: 11px;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    color: var(--accent);
    background: var(--emerald-bg);
    border: 1px solid rgba(16, 185, 129, 0.25);
    padding: 3px 9px;
    border-radius: 999px;
  }
  h1 {
    margin: 0;
    font-size: clamp(20px, 3vw, 26px);
    font-weight: 650;
    letter-spacing: -0.02em;
    color: #f8fafc;
  }
  .subtitle {
    margin: 0;
    color: var(--text-dim);
    font-size: 13px;
  }
  .arch-chip {
    font-family: var(--mono);
    font-size: 12px;
    color: var(--text-dim);
    background: var(--card);
    border: 1px solid var(--border);
    padding: 7px 12px;
    border-radius: 9px;
    white-space: nowrap;
  }
  .banner {
    background: linear-gradient(180deg, rgba(17, 23, 34, 0.96), rgba(13, 17, 23, 0.96));
    border: 1px solid var(--border);
    border-radius: var(--radius);
    padding: 16px 18px;
    margin-bottom: 18px;
  }
  .banner-head {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    margin-bottom: 12px;
  }
  .banner-title {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    font-weight: 600;
    color: #f1f5f9;
  }
  .pulse-dot {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: var(--emerald);
    box-shadow: 0 0 0 4px rgba(16, 185, 129, 0.16);
  }
  .banner-badges {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }
  .banner-grid {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 12px;
  }
  .banner-item {
    background: rgba(7, 9, 13, 0.55);
    border: 1px solid rgba(148, 163, 184, 0.1);
    border-radius: 9px;
    padding: 10px 12px;
  }
  .banner-k {
    font-size: 11px;
    color: var(--text-muted);
    font-family: var(--mono);
    margin-bottom: 4px;
  }
  .banner-v {
    font-size: 12.5px;
    color: var(--text-dim);
    word-break: break-word;
  }
  .badge {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    font-size: 11.5px;
    font-weight: 550;
    padding: 3px 9px;
    border-radius: 999px;
    border: 1px solid transparent;
    white-space: nowrap;
  }
  .badge-emerald { color: #6ee7b7; background: var(--emerald-bg); border-color: rgba(16, 185, 129, 0.28); }
  .badge-cyan { color: #7dd3fc; background: var(--cyan-bg); border-color: rgba(56, 189, 248, 0.28); }
  .badge-amber { color: #fcd34d; background: var(--amber-bg); border-color: rgba(245, 158, 11, 0.28); }
  .badge-red { color: #fda4af; background: var(--red-bg); border-color: rgba(244, 63, 94, 0.28); }
  .badge-muted { color: var(--text-dim); background: rgba(148, 163, 184, 0.1); border-color: rgba(148, 163, 184, 0.2); }

  .card {
    background: var(--card);
    border: 1px solid var(--border);
    border-radius: var(--radius);
    padding: 20px;
    margin-bottom: 18px;
  }
  .card-title {
    margin: 0 0 14px;
    font-size: 15px;
    font-weight: 600;
    color: #f8fafc;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
  }
  .card-sub {
    font-size: 12px;
    font-weight: 400;
    color: var(--text-muted);
  }
  .field-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 14px;
  }
  .field-full { grid-column: 1 / -1; }
  .field {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .field label {
    font-size: 12.5px;
    font-weight: 500;
    color: var(--text-dim);
    display: flex;
    align-items: center;
    justify-content: space-between;
  }
  .hint {
    font-size: 11.5px;
    color: var(--text-muted);
    font-weight: 400;
  }
  .input-wrap {
    position: relative;
    display: flex;
    align-items: center;
  }
  input[type="text"],
  input[type="password"],
  input[type="number"],
  select {
    width: 100%;
    height: 38px;
    background: var(--bg-elev);
    color: var(--text);
    border: 1px solid var(--border);
    border-radius: 8px;
    padding: 0 12px;
    font-family: inherit;
    font-size: 13px;
    outline: none;
    transition: border-color 0.15s ease, box-shadow 0.15s ease;
  }
  .has-eye input { padding-right: 40px; }
  input:focus, select:focus {
    border-color: rgba(52, 211, 153, 0.55);
    box-shadow: 0 0 0 3px rgba(16, 185, 129, 0.12);
  }
  input::placeholder { color: #475569; }
  .eye-btn {
    position: absolute;
    right: 6px;
    width: 28px;
    height: 28px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    background: transparent;
    border: 0;
    color: var(--text-muted);
    border-radius: 6px;
    cursor: pointer;
  }
  .eye-btn:hover { color: var(--text); background: rgba(148, 163, 184, 0.12); }

  .cc-row {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
  }
  .pill {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    height: 32px;
    padding: 0 11px;
    background: var(--bg-elev);
    color: var(--text-dim);
    border: 1px solid var(--border);
    border-radius: 8px;
    font-size: 12.5px;
    cursor: pointer;
    transition: all 0.15s ease;
  }
  .pill:hover { border-color: var(--border-strong); color: var(--text); }
  .pill.active {
    background: var(--emerald-bg);
    color: #6ee7b7;
    border-color: rgba(16, 185, 129, 0.45);
  }
  .pill-code {
    font-family: var(--mono);
    font-size: 10.5px;
    opacity: 0.75;
  }
  .cc-custom {
    width: 112px !important;
    height: 32px !important;
    font-family: var(--mono) !important;
    text-transform: uppercase;
    text-align: center;
    letter-spacing: 0.08em;
  }

  .options-grid {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 12px;
    margin-top: 14px;
  }
  .switch-card {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    background: var(--bg-elev);
    border: 1px solid var(--border);
    border-radius: 8px;
    padding: 0 12px;
    height: 38px;
    cursor: pointer;
  }
  .switch-label {
    font-size: 12.5px;
    color: var(--text);
  }
  .switch {
    position: relative;
    width: 36px;
    height: 20px;
    flex-shrink: 0;
  }
  .switch input { opacity: 0; width: 0; height: 0; position: absolute; }
  .slider {
    position: absolute;
    inset: 0;
    background: #273244;
    border-radius: 999px;
    transition: 0.18s ease;
  }
  .slider::before {
    content: "";
    position: absolute;
    width: 14px;
    height: 14px;
    left: 3px;
    top: 3px;
    border-radius: 50%;
    background: #cbd5e1;
    transition: 0.18s ease;
  }
  .switch input:checked + .slider { background: var(--emerald); }
  .switch input:checked + .slider::before {
    transform: translateX(16px);
    background: #06281e;
  }

  .sub-box {
    background: #080b10;
    border: 1px solid var(--border);
    border-radius: 10px;
    padding: 12px 14px;
    font-family: var(--mono);
    font-size: 12.5px;
    color: #a7f3d0;
    word-break: break-all;
    line-height: 1.5;
    min-height: 44px;
    display: flex;
    align-items: center;
  }
  .warn-note {
    margin-top: 8px;
    font-size: 12px;
    color: #fbbf24;
    display: none;
  }
  .warn-note.show { display: block; }
  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: 10px;
    margin-top: 12px;
  }
  .btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 7px;
    height: 38px;
    padding: 0 15px;
    border-radius: 8px;
    font-family: inherit;
    font-size: 13px;
    font-weight: 550;
    text-decoration: none;
    cursor: pointer;
    border: 1px solid var(--border);
    background: var(--bg-elev);
    color: var(--text);
    transition: all 0.15s ease;
  }
  .btn:hover:not(:disabled) { border-color: var(--border-strong); background: #161e2c; }
  .btn:disabled { opacity: 0.55; cursor: not-allowed; }
  .btn-primary {
    background: var(--emerald);
    color: #052e21;
    border-color: transparent;
  }
  .btn-primary:hover:not(:disabled) { background: #34d399; }
  .btn-accent {
    background: rgba(56, 189, 248, 0.14);
    color: #7dd3fc;
    border-color: rgba(56, 189, 248, 0.32);
  }
  .btn-accent:hover:not(:disabled) { background: rgba(56, 189, 248, 0.22); }
  .btn-sm {
    height: 30px;
    padding: 0 11px;
    font-size: 12px;
    border-radius: 7px;
  }

  .ap-box {
    margin-top: 16px;
    padding-top: 16px;
    border-top: 1px solid var(--border);
  }
  .ap-options {
    margin-top: 12px;
  }
  .ap-options.is-hidden,
  .ap-lan-row.is-hidden,
  .is-hidden {
    display: none;
  }
  .ap-grid {
    display: grid;
    grid-template-columns: 1.5fr 1fr 1fr;
    gap: 12px;
    align-items: end;
  }
  .ap-lan-row {
    margin-top: 12px;
    padding: 12px;
    border-radius: 10px;
    background: rgba(7, 9, 13, 0.55);
    border: 1px solid rgba(148, 163, 184, 0.14);
  }
  .ap-lan-grid {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 12px;
  }
  .ap-auth-note {
    margin-top: 8px;
    font-size: 11.5px;
    color: var(--text-muted);
  }
  .ap-auth-note.warn {
    color: #fbbf24;
  }
  .guide-box {
    margin: 0 0 14px;
    padding: 11px 14px;
    border-radius: 9px;
    background: rgba(16, 185, 129, 0.06);
    border: 1px solid rgba(16, 185, 129, 0.2);
    font-size: 12px;
    color: #d1fae5;
    line-height: 1.65;
  }
  .guide-title {
    font-weight: 600;
    color: #6ee7b7;
    margin-bottom: 4px;
  }
  .guide-list {
    margin: 0;
    padding-left: 18px;
  }
  .ap-table {
    min-width: 680px;
  }
  .ap-endpoint {
    display: inline-flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 6px;
  }

  .preview-bar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    margin-bottom: 14px;
  }
  .preview-btns {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }
  .meta-row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 10px;
    margin-bottom: 12px;
    padding: 10px 12px;
    border-radius: 9px;
    background: rgba(7, 9, 13, 0.65);
    border: 1px solid rgba(148, 163, 184, 0.12);
    font-size: 12.5px;
    color: var(--text-dim);
  }
  .tip-line {
    margin: 0 0 12px;
    padding: 8px 12px;
    border-radius: 8px;
    background: rgba(56, 189, 248, 0.08);
    border: 1px solid rgba(56, 189, 248, 0.2);
    color: #bae6fd;
    font-size: 12px;
    line-height: 1.45;
  }
  .table-wrap {
    width: 100%;
    overflow-x: auto;
    border: 1px solid var(--border);
    border-radius: 10px;
    background: var(--bg-elev);
  }
  table {
    width: 100%;
    border-collapse: collapse;
    min-width: 840px;
    font-size: 12.5px;
  }
  th {
    text-align: left;
    padding: 10px 12px;
    font-weight: 550;
    color: var(--text-muted);
    border-bottom: 1px solid var(--border);
    background: rgba(15, 20, 30, 0.85);
    white-space: nowrap;
  }
  td {
    padding: 10px 12px;
    border-bottom: 1px solid rgba(148, 163, 184, 0.08);
    color: var(--text);
    vertical-align: middle;
  }
  tr:last-child td { border-bottom: 0; }
  tr:hover td { background: rgba(148, 163, 184, 0.04); }
  .mono { font-family: var(--mono); }
  .empty-state {
    padding: 30px 16px;
    text-align: center;
    color: var(--text-muted);
    font-size: 13px;
  }
  .error-box {
    padding: 12px 14px;
    border-radius: 9px;
    background: var(--red-bg);
    border: 1px solid rgba(244, 63, 94, 0.3);
    color: #fecdd3;
    font-size: 12.5px;
    margin-bottom: 12px;
  }
  .toast {
    position: fixed;
    left: 50%;
    bottom: 24px;
    transform: translateX(-50%) translateY(16px);
    background: #161f2e;
    color: #f8fafc;
    border: 1px solid rgba(52, 211, 153, 0.4);
    padding: 9px 16px;
    border-radius: 999px;
    font-size: 12.5px;
    box-shadow: 0 12px 30px rgba(0, 0, 0, 0.45);
    opacity: 0;
    pointer-events: none;
    transition: opacity 0.2s ease, transform 0.2s ease;
    z-index: 99;
  }
  .toast.show {
    opacity: 1;
    transform: translateX(-50%) translateY(0);
  }
  @media (max-width: 820px) {
    .banner-grid { grid-template-columns: 1fr; }
    .options-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    .ap-grid, .ap-lan-grid { grid-template-columns: 1fr; }
  }
  @media (max-width: 560px) {
    .field-grid, .options-grid { grid-template-columns: 1fr; }
    .wrap { padding: 18px 12px 44px; }
    .card { padding: 15px; }
  }
</style>`;
}

function renderClientScript({ hasDefaultCfpilot, hasAccessToken, origin }) {
  const cfgJson = safeJsonForScript({
    hasDefaultCfpilot: Boolean(hasDefaultCfpilot),
    hasAccessToken: Boolean(hasAccessToken),
    origin: String(origin || ''),
  });

  return `<script>
(() => {
  const CFG = ${cfgJson};
  const $ = (id) => document.getElementById(id);

  const cfInput = $('cf-input');
  const tokenInput = $('token-input');
  const ccCustom = $('cc-custom');
  const ccPills = Array.from(document.querySelectorAll('.pill[data-cc]'));
  const cleanToggle = $('clean-toggle');
  const maxRiskInput = $('maxrisk-input');
  const countInput = $('count-input');
  const sortSelect = $('sort-select');
  const minSpeedInput = $('min-input');
  const apToggle = $('adspower-toggle');
  const apOptionsEl = $('adspower-options');
  const apModeSelect = $('apmode-select');
  const apPortInput = $('apport-input');
  const apLanToggle = $('aplan-toggle');
  const apLanRow = $('adspower-lan-row');
  const apHostInput = $('aphost-input');
  const apUserInput = $('apuser-input');
  const apPassInput = $('appass-input');
  const apAuthHint = $('apauth-hint');
  const adspowerBadge = $('adspower-badge');
  const copyApAdsPowerBtn = $('copy-ap-adspower');
  const copyApSocks5Btn = $('copy-ap-socks5');
  const adspowerResult = $('adspower-result');
  const subUrlBox = $('sub-url-box');
  const urlWarn = $('url-warn');
  const copyBtn = $('copy-btn');
  const clashBtn = $('clash-btn');
  const previewBtn = $('preview-btn');
  const refreshBtn = $('refresh-btn');
  const previewResult = $('preview-result');
  const toastEl = $('toast');

  let currentCc = '';
  let toastTimer = null;
  let lastAdsPowerData = null;

  function esc(str) {
    if (str === null || str === undefined) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;')
      .replace(/\`/g, '&#96;');
  }

  function showToast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove('show'), 2200);
  }

  function bindEyeToggle(btnId, inputEl) {
    const btn = $(btnId);
    if (!btn || !inputEl) return;
    btn.addEventListener('click', () => {
      const hidden = inputEl.type === 'password';
      inputEl.type = hidden ? 'text' : 'password';
      btn.setAttribute('aria-pressed', String(hidden));
      btn.style.color = hidden ? '#34d399' : '';
    });
  }

  bindEyeToggle('cf-eye', cfInput);
  bindEyeToggle('token-eye', tokenInput);
  bindEyeToggle('appass-eye', apPassInput);

  function cleanAuthField(raw, maxLen) {
    return String(raw || '')
      .trim()
      .replace(/[\\x00-\\x1f\\x7f\\s:@]/g, '')
      .slice(0, maxLen);
  }

  function getAdsPowerAuth() {
    const enabled = Boolean(apToggle && apToggle.checked && apLanToggle && apLanToggle.checked);
    const user = apUserInput ? cleanAuthField(apUserInput.value, 40) : '';
    const pass = apPassInput ? cleanAuthField(apPassInput.value, 64) : '';
    return {
      user,
      pass,
      partial: enabled && ((user && !pass) || (!user && pass)),
      active: Boolean(enabled && user && pass),
    };
  }

  function getClientDisplayHost() {
    if (!apLanToggle || !apLanToggle.checked) return '127.0.0.1';
    const raw = apHostInput ? apHostInput.value.trim() : '';
    if (!raw) return '127.0.0.1';
    if (/^[A-Za-z0-9._-]+$/.test(raw) || /^\\[[0-9A-Fa-f:]+\\]$/.test(raw)) {
      return raw;
    }
    if (raw.indexOf(':') !== -1 && /^[0-9A-Fa-f:]+$/.test(raw)) {
      return '[' + raw + ']';
    }
    return '127.0.0.1';
  }

  function getClampedApPort() {
    const rawPort = apPortInput ? apPortInput.value.trim() : '';
    const parsedPort = parseInt(rawPort || '42000', 10);
    return Number.isFinite(parsedPort) ? Math.min(64900, Math.max(1024, parsedPort)) : 42000;
  }

  function syncAdsPowerControls() {
    const apEnabled = Boolean(apToggle && apToggle.checked);
    const lanEnabled = Boolean(apEnabled && apLanToggle && apLanToggle.checked);

    if (apOptionsEl) apOptionsEl.classList.toggle('is-hidden', !apEnabled);
    if (apLanRow) apLanRow.classList.toggle('is-hidden', !lanEnabled);

    if (apModeSelect) apModeSelect.disabled = !apEnabled;
    if (apPortInput) apPortInput.disabled = !apEnabled;
    if (apLanToggle) apLanToggle.disabled = !apEnabled;
    if (apHostInput) apHostInput.disabled = !lanEnabled;
    if (apUserInput) apUserInput.disabled = !lanEnabled;
    if (apPassInput) apPassInput.disabled = !lanEnabled;
    const apPassEye = $('appass-eye');
    if (apPassEye) apPassEye.disabled = !lanEnabled;

    if (apAuthHint) {
      const auth = getAdsPowerAuth();
      if (auth.partial) {
        apAuthHint.textContent = '注意：仅填写用户名或密码其中一项时不会启用认证，需同时填写两项才会在订阅中生效。';
        apAuthHint.classList.add('warn');
      } else {
        apAuthHint.textContent = '提示：局域网 IP 仅用于下方代理清单展示与批量复制，绝不会发送至后端；用户名与密码需同时填写（自动去除空格、: 与 @）。';
        apAuthHint.classList.remove('warn');
      }
    }
  }

  function setActiveCountry(code) {
    const norm = String(code || '').trim().toUpperCase().replace(/[^A-Z]/g, '').slice(0, 2);
    currentCc = norm;
    let matched = false;
    ccPills.forEach((pill) => {
      const pCode = pill.getAttribute('data-cc') || '';
      const isMatch = pCode === norm;
      pill.classList.toggle('active', isMatch);
      if (isMatch) matched = true;
    });
    if (ccCustom && ccCustom.value !== (matched ? '' : norm)) {
      if (!matched) ccCustom.value = norm;
      else if (norm === '') ccCustom.value = '';
    }
    updateLinks();
  }

  ccPills.forEach((pill) => {
    pill.addEventListener('click', () => {
      const code = pill.getAttribute('data-cc') || '';
      if (ccCustom) ccCustom.value = '';
      setActiveCountry(code);
    });
  });

  if (ccCustom) {
    ccCustom.addEventListener('input', () => {
      const val = ccCustom.value.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 2);
      ccCustom.value = val;
      if (val.length === 0) {
        setActiveCountry('');
      } else {
        currentCc = val;
        ccPills.forEach((pill) => {
          pill.classList.toggle('active', (pill.getAttribute('data-cc') || '') === val);
        });
        updateLinks();
      }
    });
  }

  function buildParams(extra = {}) {
    const p = new URLSearchParams();
    const cf = cfInput ? cfInput.value.trim() : '';
    if (cf) p.set('cf', cf);

    if (currentCc && currentCc.length === 2) {
      p.set('cc', currentCc);
    }

    const nVal = Math.min(25, Math.max(1, parseInt(countInput.value || '10', 10) || 10));
    p.set('n', String(nVal));
    p.set('clean', cleanToggle.checked ? '1' : '0');

    const maxRiskRaw = maxRiskInput.value.trim();
    if (maxRiskRaw !== '') {
      const r = Math.min(100, Math.max(0, parseInt(maxRiskRaw, 10)));
      if (!Number.isNaN(r)) p.set('maxrisk', String(r));
    }

    const minSpeedRaw = minSpeedInput.value.trim();
    const minSpeed = minSpeedRaw === '' ? 1 : Math.max(0, parseFloat(minSpeedRaw));
    if (!Number.isNaN(minSpeed)) p.set('min', String(minSpeed));

    p.set('sort', sortSelect.value || 'clean');

    if (tokenInput) {
      const tk = tokenInput.value.trim();
      if (tk) p.set('token', tk);
    }

    if (apToggle && apToggle.checked) {
      p.set('adspower', '1');
      const apMode = apModeSelect && apModeSelect.value === 'node' ? 'node' : 'region';
      p.set('apmode', apMode);
      p.set('port', String(getClampedApPort()));

      if (apLanToggle && apLanToggle.checked) {
        p.set('lan', '1');
        const auth = getAdsPowerAuth();
        if (auth.active) {
          p.set('apuser', auth.user);
          p.set('appass', auth.pass);
        }
      }
    }

    if (extra.refresh) p.set('refresh', '1');
    return p;
  }

  function getBaseOrigin() {
    if (typeof window !== 'undefined' && window.location && window.location.origin && window.location.origin !== 'null') {
      return window.location.origin;
    }
    return CFG.origin || '';
  }

  function buildSubUrl() {
    const qs = buildParams().toString();
    const base = getBaseOrigin().replace(/\\/+$/, '');
    return base + '/sub' + (qs ? '?' + qs : '');
  }

  function validateRequirements() {
    const missingCf = !CFG.hasDefaultCfpilot && (!cfInput || !cfInput.value.trim());
    const missingToken = CFG.hasAccessToken && (!tokenInput || !tokenInput.value.trim());
    const msgs = [];
    if (missingCf) msgs.push('未启用服务端默认订阅，请填写 CFPilot 订阅链接');
    if (missingToken) msgs.push('已开启访问令牌保护，请填写访问令牌 (token)');
    if (msgs.length > 0) {
      urlWarn.textContent = '提示：' + msgs.join('；');
      urlWarn.classList.add('show');
    } else {
      urlWarn.textContent = '';
      urlWarn.classList.remove('show');
    }
    return { ok: msgs.length === 0, msg: msgs.join('；') };
  }

  function updateLinks() {
    syncAdsPowerControls();
    const subUrl = buildSubUrl();
    subUrlBox.textContent = subUrl;
    clashBtn.href = 'clash://install-config?url=' + encodeURIComponent(subUrl);
    validateRequirements();
    renderAdsPowerSection();
  }

  [
    cfInput,
    tokenInput,
    cleanToggle,
    maxRiskInput,
    countInput,
    sortSelect,
    minSpeedInput,
    apToggle,
    apModeSelect,
    apPortInput,
    apLanToggle,
    apHostInput,
    apUserInput,
    apPassInput,
  ].forEach((el) => {
    if (!el) return;
    el.addEventListener('input', updateLinks);
    el.addEventListener('change', updateLinks);
  });

  async function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
      return;
    }
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    document.body.removeChild(ta);
  }

  copyBtn.addEventListener('click', async () => {
    const check = validateRequirements();
    const subUrl = buildSubUrl();
    try {
      await copyText(subUrl);
      showToast(check.ok ? '已复制融合订阅链接' : '已复制链接（注意补全必填项）');
    } catch {
      showToast('复制失败，请手动选中链接复制');
    }
  });

  clashBtn.addEventListener('click', (e) => {
    const check = validateRequirements();
    if (!check.ok) {
      e.preventDefault();
      showToast(check.msg);
      return;
    }
    showToast('正在唤起 Clash Verge / Mihomo 导入配置...');
  });

  function renderTierBadge(tier) {
    const map = {
      'strict-healthy': ['badge-emerald', '严格健康纯净'],
      'strict': ['badge-emerald', '严格纯净命中'],
      'relaxed-cc': ['badge-cyan', '同区放宽匹配'],
      'global-clean-supplement': ['badge-amber', '全球纯净补充'],
      'global-any-tcp': ['badge-red', '全局 TCP 兜底'],
      'upstream-error': ['badge-red', '上游异常兜底'],
      'empty': ['badge-red', '无可用 TCP 兜底'],
    };
    const [cls, label] = map[tier] || ['badge-muted', tier || '未知层级'];
    return '<span class="badge ' + cls + '">' + esc(label) + '</span>';
  }

  function renderCleanBadge(clean) {
    if (clean === null || clean === undefined || Number.isNaN(Number(clean))) {
      return '<span class="badge badge-muted">未知</span>';
    }
    const score = Number(clean);
    let cls = 'badge-red';
    if (score >= 80) cls = 'badge-emerald';
    else if (score >= 50) cls = 'badge-amber';
    return '<span class="badge ' + cls + '">' + esc(score) + ' 分</span>';
  }

  function renderEdgeProbeBadge(edgeTcpOk, edgeTcpMs) {
    const hasMs = edgeTcpMs !== null && edgeTcpMs !== undefined && Number.isFinite(Number(edgeTcpMs));
    const msStr = hasMs ? esc(Math.round(Number(edgeTcpMs))) + 'ms' : '';
    if (edgeTcpOk === true) {
      return '<span class="badge badge-emerald mono">✓ ' + (msStr || '可达') + '</span>';
    }
    if (edgeTcpOk === false) {
      return '<span class="badge badge-amber mono">回退' + (msStr ? ' ' + msStr : '·未通') + '</span>';
    }
    return '<span class="badge badge-muted">未拨测</span>';
  }

  function formatSessions(numSessions) {
    if (numSessions === null || numSessions === undefined || !Number.isFinite(Number(numSessions))) {
      return '<span class="hint">-</span>';
    }
    const count = Math.max(0, Math.round(Number(numSessions)));
    const cls = count <= 50 ? 'badge-emerald' : count <= 80 ? 'badge-amber' : 'badge-red';
    return '<span class="badge ' + cls + ' mono">' + esc(count) + ' 人</span>';
  }

  function renderPreviewData(data) {
    const meta = data.vgMeta || {};
    const nodes = Array.isArray(data.nodes) ? data.nodes : [];
    const cfCount = Number.isFinite(Number(data.cfpilotCount)) ? Number(data.cfpilotCount) : 0;

    let html = '<div class="meta-row">';
    html += '<span>CFPilot 前置节点：<strong class="mono">' + esc(cfCount) + '</strong> 条</span>';
    html += '<span>VPNGate TCP 命中：<strong class="mono">' + esc(meta.selectedCount ?? nodes.length) + '</strong> / ' + esc(meta.tcpRaw ?? '-') + ' TCP (原始 ' + esc(meta.totalRaw ?? '-') + ')</span>';
    if (meta.probedCount !== undefined || meta.reachableCount !== undefined) {
      html += '<span>边缘拨测可达：<strong class="mono">' + esc(meta.reachableCount ?? 0) + '</strong> / ' + esc(meta.probedCount ?? 0) + '</span>';
    }
    html += renderTierBadge(meta.degradeTier);
    if (meta.degradeNote) {
      html += '<span>' + esc(meta.degradeNote) + '</span>';
    }
    html += '</div>';

    if (nodes.length === 0) {
      html += '<div class="empty-state">暂无可用的 VPNGate TCP 节点；生成订阅时将自动回退为 CFPilot 高速前置直连。</div>';
      previewResult.innerHTML = html;
      return;
    }

    const rows = nodes.map((node) => {
      const flag = esc(node.flag || '🌐');
      const region = esc(node.countryCN || node.countryShort || '未知');
      const ccCode = node.countryShort ? ' <span class="hint mono">(' + esc(node.countryShort) + ')</span>' : '';
      const proto = esc(String(node.proto || 'tcp').toUpperCase());
      const ping = node.ping !== null && node.ping !== undefined ? esc(node.ping) + ' ms' : '-';
      const speed = node.speedMbps !== null && node.speedMbps !== undefined ? esc(Number(node.speedMbps).toFixed(1)) + ' Mbps' : '-';
      const isp = esc(node.isp || '-');
      const name = esc(node.name || '');

      return '<tr>' +
        '<td><div>' + flag + ' <strong>' + region + '</strong>' + ccCode + '</div>' +
        (name ? '<div class="hint mono">' + name + '</div>' : '') + '</td>' +
        '<td>' + renderCleanBadge(node.clean) + '</td>' +
        '<td><span class="badge badge-cyan mono">' + proto + '</span></td>' +
        '<td>' + renderEdgeProbeBadge(node.edgeTcpOk, node.edgeTcpMs) + '</td>' +
        '<td>' + formatSessions(node.numSessions) + '</td>' +
        '<td class="mono">' + ping + '</td>' +
        '<td class="mono">' + speed + '</td>' +
        '<td>' + isp + '</td>' +
        '</tr>';
    }).join('');

    html += '<div class="table-wrap"><table><thead><tr>' +
      '<th>地区 / 节点</th><th>纯净度</th><th>传输协议</th><th>CF 边缘拨测</th><th>在线人数</th><th>延迟</th><th>速率</th><th>运营商 (ISP)</th>' +
      '</tr></thead><tbody>' + rows + '</tbody></table></div>';

    previewResult.innerHTML = html;
  }

  function formatAdsPowerLine(entry) {
    const host = getClientDisplayHost();
    const port = Number(entry && entry.port);
    const auth = getAdsPowerAuth();
    if (auth.active) {
      return host + ':' + port + ':' + auth.user + ':' + auth.pass;
    }
    return host + ':' + port;
  }

  function formatSocks5Line(entry) {
    const host = getClientDisplayHost();
    const port = Number(entry && entry.port);
    const auth = getAdsPowerAuth();
    if (auth.active) {
      return 'socks5://' + encodeURIComponent(auth.user) + ':' + encodeURIComponent(auth.pass) + '@' + host + ':' + port;
    }
    return 'socks5://' + host + ':' + port;
  }

  function setApCopyDisabled(disabled) {
    if (copyApAdsPowerBtn) copyApAdsPowerBtn.disabled = disabled;
    if (copyApSocks5Btn) copyApSocks5Btn.disabled = disabled;
  }

  function renderAdsPowerSection() {
    if (!adspowerResult || !adspowerBadge) return;
    const toggleOn = !apToggle || apToggle.checked;

    if (!toggleOn) {
      adspowerBadge.className = 'badge badge-muted';
      adspowerBadge.textContent = '已关闭';
      setApCopyDisabled(true);
      adspowerResult.innerHTML = '<div class="empty-state">已关闭 AdsPower 多端口监听；如需生成端口配置，请开启上方「AdsPower 多窗口独立端口」开关并拉取实时节点预览。</div>';
      return;
    }

    if (!lastAdsPowerData) {
      adspowerBadge.className = 'badge badge-muted';
      adspowerBadge.textContent = '未拉取';
      setApCopyDisabled(true);
      adspowerResult.innerHTML = '<div class="empty-state">点击下方「拉取实时节点预览」后，将自动生成 AdsPower 独立端口配置清单。</div>';
      return;
    }

    if (!lastAdsPowerData.enabled) {
      adspowerBadge.className = 'badge badge-muted';
      adspowerBadge.textContent = '已关闭';
      setApCopyDisabled(true);
      adspowerResult.innerHTML = '<div class="empty-state">上次预览未启用 AdsPower 多端口监听；请重新点击「拉取实时节点预览」获取端口清单。</div>';
      return;
    }

    const entries = Array.isArray(lastAdsPowerData.entries) ? lastAdsPowerData.entries : [];
    if (entries.length === 0) {
      adspowerBadge.className = 'badge badge-amber';
      adspowerBadge.textContent = '共 0 个独立端口';
      setApCopyDisabled(true);
      adspowerResult.innerHTML = '<div class="empty-state">当前筛选条件下暂无可分配端口的节点，请放宽国家或速度条件后重试。</div>';
      return;
    }

    adspowerBadge.className = 'badge badge-emerald';
    adspowerBadge.textContent = '共 ' + entries.length + ' 个独立端口';
    setApCopyDisabled(false);

    const host = getClientDisplayHost();
    const auth = getAdsPowerAuth();
    const needsAuth = Boolean(lastAdsPowerData.hasAuth || auth.active);
    const modeText = lastAdsPowerData.mode === 'node' ? '按单节点独立 IP' : '按地区动态优选';
    const listenText = lastAdsPowerData.listen || (lastAdsPowerData.lan ? '0.0.0.0' : '127.0.0.1');

    let html = '<div class="meta-row">';
    html += '<span>分端口模式：<strong class="mono">' + esc(modeText) + '</strong></span>';
    html += '<span>Mihomo 监听：<strong class="mono">' + esc(listenText) + '</strong></span>';
    html += '<span>复制主机：<strong class="mono">' + esc(host) + '</strong></span>';
    html += needsAuth
      ? '<span class="badge badge-amber">已启用账密认证</span>'
      : '<span class="badge badge-emerald">免密直连</span>';
    html += '</div>';

    const rows = entries.map((entry, idx) => {
      const flag = esc(entry.flag || '🌐');
      const label = esc(entry.label || '独立端口');
      const proxyTarget = esc(entry.proxy || '');
      const port = Number.isFinite(Number(entry.port)) ? Number(entry.port) : 0;
      const endpoint = esc(host + ':' + port);
      const nodeCount = Number.isFinite(Number(entry.nodeCount)) ? Number(entry.nodeCount) : 0;
      const countCls = nodeCount > 0 ? 'badge-emerald' : 'badge-muted';
      const authHint = needsAuth ? ' <span class="badge badge-amber">(需账密)</span>' : '';

      return '<tr>' +
        '<td><div>' + flag + ' <strong>' + label + '</strong></div>' +
        (proxyTarget ? '<div class="hint mono">目标：' + proxyTarget + '</div>' : '') + '</td>' +
        '<td><span class="badge badge-cyan mono">Socks5 / HTTP (mixed)</span></td>' +
        '<td><div class="ap-endpoint"><code class="mono">' + endpoint + '</code>' + authHint + '</div></td>' +
        '<td><span class="badge ' + countCls + ' mono">' + esc(nodeCount) + ' 个</span></td>' +
        '<td><button type="button" class="btn btn-sm ap-row-copy" data-ap-idx="' + idx + '">复制</button></td>' +
        '</tr>';
    }).join('');

    html += '<div class="table-wrap"><table class="ap-table"><thead><tr>' +
      '<th>端口用途 / 地区</th><th>代理协议</th><th>代理端点</th><th>可用节点数</th><th>操作</th>' +
      '</tr></thead><tbody>' + rows + '</tbody></table></div>';

    adspowerResult.innerHTML = html;
  }

  if (copyApAdsPowerBtn) {
    copyApAdsPowerBtn.addEventListener('click', async () => {
      const entries = lastAdsPowerData && lastAdsPowerData.enabled && Array.isArray(lastAdsPowerData.entries)
        ? lastAdsPowerData.entries
        : [];
      if (entries.length === 0) {
        showToast('暂无可复制的 AdsPower 端口配置');
        return;
      }
      const lines = entries.map(formatAdsPowerLine).join('\\n');
      try {
        await copyText(lines);
        showToast('已批量复制 ' + entries.length + ' 条 AdsPower 格式代理');
      } catch {
        showToast('复制失败，请检查浏览器剪贴板权限');
      }
    });
  }

  if (copyApSocks5Btn) {
    copyApSocks5Btn.addEventListener('click', async () => {
      const entries = lastAdsPowerData && lastAdsPowerData.enabled && Array.isArray(lastAdsPowerData.entries)
        ? lastAdsPowerData.entries
        : [];
      if (entries.length === 0) {
        showToast('暂无可复制的 socks5:// 代理');
        return;
      }
      const lines = entries.map(formatSocks5Line).join('\\n');
      try {
        await copyText(lines);
        showToast('已批量复制 ' + entries.length + ' 条 socks5:// 格式代理');
      } catch {
        showToast('复制失败，请检查浏览器剪贴板权限');
      }
    });
  }

  if (adspowerResult) {
    adspowerResult.addEventListener('click', async (e) => {
      const btn = e.target && e.target.closest ? e.target.closest('.ap-row-copy') : null;
      if (!btn) return;
      const idx = parseInt(btn.getAttribute('data-ap-idx') || '-1', 10);
      const entries = lastAdsPowerData && lastAdsPowerData.enabled && Array.isArray(lastAdsPowerData.entries)
        ? lastAdsPowerData.entries
        : [];
      const entry = entries[idx];
      if (!entry) return;
      const text = formatAdsPowerLine(entry);
      const host = getClientDisplayHost();
      const auth = getAdsPowerAuth();
      try {
        await copyText(text);
        showToast('已复制 ' + host + ':' + entry.port + (auth.active ? '（含账密）' : ''));
      } catch {
        showToast('复制失败，请检查浏览器剪贴板权限');
      }
    });
  }

  async function runPreview(forceRefresh) {
    const check = validateRequirements();
    if (!check.ok) {
      previewResult.innerHTML = '<div class="error-box">' + esc(check.msg) + '</div>';
      showToast(check.msg);
      return;
    }

    previewBtn.disabled = true;
    refreshBtn.disabled = true;
    const origText = previewBtn.textContent;
    previewBtn.textContent = '正在拉取并评估节点...';

    try {
      const qs = buildParams({ refresh: forceRefresh }).toString();
      const base = getBaseOrigin().replace(/\\/+$/, '');
      const res = await fetch(base + '/api/preview?' + qs, {
        headers: { 'Accept': 'application/json' },
      });
      const text = await res.text();
      let payload;
      try {
        payload = JSON.parse(text);
      } catch {
        throw new Error('接口返回了非 JSON 数据 (HTTP ' + res.status + ')');
      }
      if (!res.ok) {
        throw new Error(payload && payload.error ? payload.error : ('请求失败 (HTTP ' + res.status + ')'));
      }
      lastAdsPowerData = payload && payload.adspower ? payload.adspower : { enabled: false, entries: [] };
      renderAdsPowerSection();
      renderPreviewData(payload);
      showToast(forceRefresh ? '已强制刷新上游节点预览' : '节点预览已更新');
    } catch (err) {
      const msg = err && err.message ? err.message : '预览请求失败';
      previewResult.innerHTML = '<div class="error-box">预览失败：' + esc(msg) + '</div>';
    } finally {
      previewBtn.disabled = false;
      refreshBtn.disabled = false;
      previewBtn.textContent = origText;
    }
  }

  previewBtn.addEventListener('click', () => runPreview(false));
  refreshBtn.addEventListener('click', () => runPreview(true));

  updateLinks();
})();
</script>`;
}

/**
 * Renders the complete standalone dark minimalist Chinese HTML5 dashboard.
 * @param {object} params
 * @param {boolean} [params.hasDefaultCfpilot=false]
 * @param {boolean} [params.hasAccessToken=false]
 * @param {string} [params.vgBaseUrl='']
 * @param {string} [params.origin='']
 * @returns {string}
 */
export function renderHomePage({
  hasDefaultCfpilot = false,
  hasAccessToken = false,
  vgBaseUrl = '',
  origin = '',
} = {}) {
  const cfPlaceholder = hasDefaultCfpilot
    ? '已启用服务端加密 CFPilot 订阅，输入框留空即可直接使用（或输入临时链接覆盖）'
    : 'https://... 请输入 CFPilot Clash/Mihomo 订阅链接';

  const tokenFieldHtml = hasAccessToken
    ? `
      <div class="field field-full">
        <label for="token-input">
          <span>访问令牌 (token)</span>
          <span class="hint">必填 · 与服务端 ACCESS_TOKEN 匹配</span>
        </label>
        <div class="input-wrap has-eye">
          <input id="token-input" type="password" autocomplete="off" spellcheck="false" placeholder="请输入访问令牌" />
          <button type="button" id="token-eye" class="eye-btn" aria-label="显示或隐藏访问令牌" aria-pressed="false">${renderEyeIcon()}</button>
        </div>
      </div>`
    : '';

  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <meta name="color-scheme" content="dark" />
  <title>CFPilot × VPNGate · 链式纯净住宅订阅面板</title>
  ${renderStyles()}
</head>
<body>
  <main class="wrap">
    <header class="header">
      <div class="brand">
        <span class="brand-tag">Mihomo / Clash Verge · 链式融合订阅</span>
        <h1>CFPilot × VPNGate 纯净住宅链式网关</h1>
        <p class="subtitle">CFPilot 高速前置加速 + VPNGate TCP 纯净住宅 IP 落地，全链路隔离与防断流配置。</p>
      </div>
      <div class="arch-chip">⚡ CFPilot 前置 ➔ 🏠 TCP 纯净住宅</div>
    </header>

    ${renderPrivacyBanner({ hasDefaultCfpilot, hasAccessToken, vgBaseUrl })}

    <section class="card" aria-label="订阅参数配置">
      <h2 class="card-title">
        <span>订阅参数配置</span>
        <span class="card-sub">所有配置实时拼接至下方订阅链接</span>
      </h2>

      <div class="field-grid">
        <div class="field field-full">
          <label for="cf-input">
            <span>CFPilot 订阅链接</span>
            <span class="hint">${hasDefaultCfpilot ? '可选 · 留空使用服务端 Secret' : '必填 · 支持 Clash/Mihomo 订阅'}</span>
          </label>
          <div class="input-wrap has-eye">
            <input id="cf-input" type="password" autocomplete="off" spellcheck="false" placeholder="${escapeHtml(cfPlaceholder)}" />
            <button type="button" id="cf-eye" class="eye-btn" aria-label="显示或隐藏订阅链接" aria-pressed="false">${renderEyeIcon()}</button>
          </div>
        </div>

        ${tokenFieldHtml}

        <div class="field field-full">
          <label for="cc-custom">
            <span>落地国家 / 地区筛选</span>
            <span class="hint">点选常用地区或输入 2 位 ISO 国家码</span>
          </label>
          <div class="cc-row">
            ${renderCountryOptions()}
            <input id="cc-custom" class="cc-custom" type="text" maxlength="2" autocomplete="off" placeholder="自定义码" aria-label="自定义 2 位国家码" />
          </div>
        </div>
      </div>

      <div class="options-grid">
        <label class="switch-card" for="clean-toggle">
          <span class="switch-label">纯净住宅模式</span>
          <span class="switch">
            <input id="clean-toggle" type="checkbox" checked />
            <span class="slider"></span>
          </span>
        </label>

        <div class="field">
          <label for="maxrisk-input"><span>最大风险分 (0-100)</span></label>
          <input id="maxrisk-input" type="number" min="0" max="100" step="1" placeholder="可选 · 默认不限" />
        </div>

        <div class="field">
          <label for="count-input"><span>节点数量 (1-25)</span></label>
          <input id="count-input" type="number" min="1" max="25" step="1" value="10" />
        </div>

        <div class="field">
          <label for="min-input"><span>最低速度 (Mbps)</span></label>
          <input id="min-input" type="number" min="0" step="0.5" value="1" />
        </div>

        <div class="field field-full">
          <label for="sort-select"><span>节点排序方式</span></label>
          <select id="sort-select">
            <option value="clean" selected>纯净度优先 (clean)</option>
            <option value="score">综合评分 (score)</option>
            <option value="speed">传输速度 (speed)</option>
            <option value="ping">延迟最低 (ping)</option>
          </select>
        </div>
      </div>

      <div class="ap-box">
        <label class="switch-card" for="adspower-toggle">
          <span class="switch-label">AdsPower 多窗口独立端口（Mihomo listeners）</span>
          <span class="switch">
            <input id="adspower-toggle" type="checkbox" checked />
            <span class="slider"></span>
          </span>
        </label>

        <div id="adspower-options" class="ap-options">
          <div class="tip-line">💡 多国端口提示：将上方「落地国家」选为「全部国家」并把「节点数量」调到 15–25，可一次拿到多个国家独立端口。</div>

          <div class="ap-grid">
            <div class="field">
              <label for="apmode-select"><span>分端口模式</span></label>
              <select id="apmode-select">
                <option value="region" selected>按地区分端口（推荐 · 动态家宽自动优选）</option>
                <option value="node">按单节点分端口（一窗口一独立 IP）</option>
              </select>
            </div>

            <div class="field">
              <label for="apport-input"><span>起始监听端口 (1024-64900)</span></label>
              <input id="apport-input" type="number" min="1024" max="64900" step="1" value="42000" />
            </div>

            <label class="switch-card" for="aplan-toggle">
              <span class="switch-label">局域网共享 (lan)</span>
              <span class="switch">
                <input id="aplan-toggle" type="checkbox" />
                <span class="slider"></span>
              </span>
            </label>
          </div>

          <div id="adspower-lan-row" class="ap-lan-row is-hidden">
            <div class="ap-lan-grid">
              <div class="field">
                <label for="aphost-input"><span>局域网主机 IP（仅客户端展示/复制）</span></label>
                <input id="aphost-input" type="text" autocomplete="off" spellcheck="false" placeholder="如 192.168.1.100（留空用 127.0.0.1）" />
              </div>

              <div class="field">
                <label for="apuser-input"><span>认证用户名 (apuser · 可选)</span></label>
                <input id="apuser-input" type="text" maxlength="40" autocomplete="off" spellcheck="false" placeholder="可选 · 需与密码同时填写" />
              </div>

              <div class="field">
                <label for="appass-input"><span>认证密码 (appass · 可选)</span></label>
                <div class="input-wrap has-eye">
                  <input id="appass-input" type="password" maxlength="64" autocomplete="off" spellcheck="false" placeholder="可选 · 与用户名同时填写" />
                  <button type="button" id="appass-eye" class="eye-btn" aria-label="显示或隐藏代理密码" aria-pressed="false">${renderEyeIcon()}</button>
                </div>
              </div>
            </div>
            <div id="apauth-hint" class="ap-auth-note">提示：局域网 IP 仅用于下方代理清单展示与批量复制，绝不会发送至后端；用户名与密码需同时填写（自动去除空格、: 与 @）。</div>
          </div>
        </div>
      </div>
    </section>

    <section class="card" aria-label="订阅生成与客户端导入">
      <h2 class="card-title">
        <span>生成订阅链接</span>
        <span class="card-sub">支持 Clash Verge Rev / Mihomo Party / FlClash</span>
      </h2>
      <div id="sub-url-box" class="sub-box" aria-live="polite"></div>
      <div id="url-warn" class="warn-note" role="alert"></div>
      <div class="actions">
        <button type="button" id="copy-btn" class="btn btn-primary">一键复制链接</button>
        <a id="clash-btn" class="btn btn-accent" href="#">一键导入 Clash Verge / Mihomo</a>
      </div>
    </section>

    <section id="adspower-card" class="card" aria-label="AdsPower 代理配置清单">
      <div class="preview-bar">
        <h2 class="card-title" style="margin:0;">
          <span>AdsPower 代理配置清单</span>
          <span id="adspower-badge" class="badge badge-muted">未拉取</span>
        </h2>
        <div class="preview-btns">
          <button type="button" id="copy-ap-adspower" class="btn btn-primary" disabled>批量复制（AdsPower 格式）</button>
          <button type="button" id="copy-ap-socks5" class="btn btn-accent" disabled>批量复制（socks5:// 格式）</button>
        </div>
      </div>
      <div class="guide-box">
        <div class="guide-title">AdsPower 三步接入指南</div>
        <ol class="guide-list">
          <li>Clash Verge Rev 只需在后台开着（无需开系统代理或 TUN）；</li>
          <li>AdsPower「代理类型」选 <span class="mono">Socks5</span>（或 <span class="mono">HTTP</span>），填入下方主机与端口（同机账密留空）；</li>
          <li>下方 WebRTC 建议选「替换」或「禁用」，切换 IP 时在 Clash Verge 点「更新订阅」即可。</li>
        </ol>
      </div>
      <div id="adspower-result">
        <div class="empty-state">点击下方「拉取实时节点预览」后，将自动生成 AdsPower 独立端口配置清单。</div>
      </div>
    </section>

    <section class="card" aria-label="实时节点预览">
      <div class="preview-bar">
        <h2 class="card-title" style="margin:0;">
          <span>实时节点预览</span>
        </h2>
        <div class="preview-btns">
          <button type="button" id="preview-btn" class="btn btn-primary">拉取实时节点预览</button>
          <button type="button" id="refresh-btn" class="btn">强制刷新上游缓存</button>
        </div>
      </div>
      <div class="tip-line">💡 测速提示：经由 <span class="mono">dialer-proxy</span> 的两跳 OpenVPN 握手耗时约 2–4 秒，批量测速易并发超时，建议使用「🏠 纯净住宅-自动优选」或单节点测速。</div>
      <div id="preview-result">
        <div class="empty-state">点击上方「拉取实时节点预览」，将实时检测 CFPilot 前置条目与当前可用 TCP 纯净住宅落地节点。</div>
      </div>
    </section>
  </main>

  <div id="toast" class="toast" role="status" aria-live="polite"></div>
  ${renderClientScript({ hasDefaultCfpilot, hasAccessToken, origin })}
</body>
</html>`;
}
