# CFPilot × VPNGate 链式融合订阅转换器（`fusion-sub-worker`）

一个零依赖单文件 Cloudflare Worker（[`worker.js`](worker.js)），将 **CFPilot 高速优选入口** 与 **VPNGate 纯净 TCP 原生住宅 IP** 通过 Mihomo `dialer-proxy` 融合成一条可直接导入 **Clash Verge Rev / Mihomo Party / FlClash** 的订阅链接。

## 核心特性

- **双跳链式代理（仅 TCP）**：
  - 前置组 `⚡ CFPilot-高速前置`：解析 CFPilot Clash 订阅，剔除伪信息节点、自引用、IPv6 节点（适配 `ipv6: false`），并将本地真连接优选的 `优选IPv4_*` 置顶。
  - 后置组 `🏠 纯净住宅-自动优选`：拉取 `vpngate-sub-worker` 的 `/api/servers`，**硬性锁定 `proto: tcp`**（零 UDP 漏网），过滤低在线人数与非高风险邮件端口，再经 Cloudflare 边缘 `cloudflare:sockets` 真实 TCP 拨测淘汰不可达节点，自动注入 `dialer-proxy: "⚡ CFPilot-高速前置"`、`remote-dns-resolve: true`、`dns: ["8.8.8.8", "1.1.1.1"]`。
- **防 TUN 断网配置**：内置 `ipv6: false`、`dns.enhanced-mode: fake-ip`（含 `+.msftconnecttest.com` / `+.msftncsi.com` / `*.lan` / `*.local` 与国内 DoH `doh.pub` / `dns.alidns.com`）及 `sniffer`。
- **4 级防 502 降级**：某国严格纯净节点不足时平滑放宽阈值或以全球纯净 TCP 节点补充，避免订阅报 502。
- **中文配置网页（`GET /`）**：深色极简控制台，支持实时节点预览（含 CF 边缘拨测延迟与在线人数）、一键复制与一键导入。
- **AdsPower 多窗口独立端口（基于 Mihomo `listeners`）**：
  - 支持按地区自动优选端口（如 `42001` 日本、`42002` 美国）或按单节点分端口，直接填入 AdsPower `Socks5 / HTTP` 自定义代理；
  - 支持局域网共享（`lan=1`）与可选账密认证（`apuser` / `appass`）；
  - 本机无需开启系统代理或 TUN，多开浏览器环境互不串 IP，刷新订阅即可整批换新 IP。
- **零明文泄漏**：支持 Worker Secret（`CFPILOT_SUB_URL` 与 `ACCESS_TOKEN`），客户端 URL 无需暴露 CFPilot 订阅路径或 UUID。

---

## 快速部署（5 分钟）

### 1. 准备配置文件

```bash
cp wrangler.toml.example wrangler.toml
```

编辑 `wrangler.toml`：
- 将 `VPNGATE_BASE_URL` 改为你自己的 `vpngate-sub-worker` 地址（如 `https://vg.example.com` 或 `https://vpngate-sub-worker.<子域>.workers.dev`）；
- 如有托管在 Cloudflare 的域名，取消 `[[routes]]` 注释并改成 `sub.example.com`。

### 2. 打包（如修改过 `src/`）并部署

```bash
node scripts/build.mjs
npx --yes wrangler deploy
```

> 若在 Cloudflare Dashboard 新建 Worker 粘贴部署，直接复制 [`worker.js`](worker.js) 全文粘贴即可，同时在环境变量中设置 `VPNGATE_BASE_URL`。

### 3. 写入加密 Secret（推荐，不在 URL 暴露凭据）

```bash
# 写入你的 CFPilot Clash 订阅链接（运行时由 stdin 交互粘贴，不会进入源码或日志）
npx --yes wrangler secret put CFPILOT_SUB_URL

# 强烈建议：设置访问口令，防止公开域名被他人白嫖（之后请求需带 ?token=<口令>）
npx --yes wrangler secret put ACCESS_TOKEN
```

---

## 接口与参数说明

| 端点 | 用途 |
| --- | --- |
| `GET /` | 中文配置与节点预览网页 |
| `GET /sub`（别名 `/clash` `/mihomo` `/subscribe`） | 输出完整 Mihomo / Clash Meta YAML 订阅 |
| `GET /api/preview` | 返回脱敏后的实时节点预览 JSON（含 `edgeTcpMs`、`numSessions`） |
| `GET /health` | 健康检查（返回是否已配置 `CFPILOT_SUB_URL` 与 `vgBaseUrl`） |

常用查询参数（`/sub` 与 `/api/preview` 通用）：

| 参数 | 默认 | 说明 |
| --- | --- | --- |
| `cc` | 空（全球） | 两位 ISO 国家码，如 `JP`、`US`、`KR`、`SG` |
| `n` | `10` | 返回家宽节点数量（`1–30`） |
| `clean` | `1` | `1` 开启纯净住宅模式（非代理/非机房且 `clean >= 50`）；`0` 关闭 |
| `maxrisk` | 不限 | 风险分上限（`0–100`） |
| `min` | `1` | 最低速度门槛（Mbps） |
| `sort` | `clean` | 排序方式：`clean` / `score` / `speed` / `ping` |
| `refresh` | `0` | `1` 强制绕过边缘拨测缓存重新拉取 |
| `adspower` | `0`（网页端默认开启 `1`） | `1` 开启 Mihomo 多端口 `listeners` 供 AdsPower 等指纹浏览器直连 |
| `apmode` | `region` | 分端口模式：`region`（按地区动态家宽组）或 `node`（按单节点） |
| `port` | `42000` | 起始监听端口（`1024–64900`），`port` 固定映射全局纯净住宅自动优选 |
| `lan` | `0` | `1` 允许局域网访问（监听 `0.0.0.0` 并开启 `allow-lan`），默认仅本机 `127.0.0.1` |
| `apuser` | 空 | 可选 SOCKS5/HTTP 认证用户名（需与 `appass` 同时填写生效） |
| `appass` | 空 | 可选 SOCKS5/HTTP 认证密码 |
| `cf` | 读取 Secret | 临时覆盖服务端 `CFPILOT_SUB_URL`（仅当未设或临时测试时使用） |
| `token` | 读取 Secret | 当服务端配置了 `ACCESS_TOKEN` 时必填（也可放请求头 `X-Access-Token`） |

---

## 使用提醒

- **必须使用 Mihomo（Clash.Meta）内核客户端**（Clash Verge Rev / Mihomo Party / FlClash 等）；旧版 Clash 原核不支持 `openvpn` 与 `dialer-proxy`。
- 经由 `dialer-proxy` 的两跳 OpenVPN 握手耗时约 **2–4 秒**；订阅内置 `timeout: 8000` 与 `lazy: true`，日常建议直接使用 `🏠 纯净住宅-自动优选` 或在客户端对单个节点测速。

### AdsPower 多窗口搭配使用

1. **客户端保持后台运行**：在 Clash Verge Rev 中导入并选中开启 `adspower=1` 的订阅即可，本机无需开启「系统代理」或「TUN 模式」。
2. **填入独立端口**：在 AdsPower 环境「代理设置」中选择 `Socks5`（或 `HTTP`），主机填写 `127.0.0.1`（局域网共享时填运行客户端的局域网 IP），端口填写配置页清单对应的独立端口（如 `42000` 全局优选、`42001+` 地区或单节点端口）；同机无认证留空账密，开启认证则填写 `apuser` / `appass`。
3. **防泄漏与换 IP**：建议将浏览器环境的 **WebRTC** 设为「替换」或「禁用」；需要整批更换新住宅 IP 时，直接在 Clash Verge Rev 点击「更新订阅」即可。

---

## 致谢（Acknowledgements）

- [xmwengxing/CFPilot](https://github.com/xmwengxing/CFPilot) — 高速前置入口与真连接优选框架
- [ZJH233-tech/vpngate-clean-mihomo](https://github.com/ZJH233-tech/vpngate-clean-mihomo) — VPNGate 纯净度评分与实时列表接口
- [MetaCubeX/mihomo](https://github.com/MetaCubeX/mihomo) — Clash.Meta 内核及 `dialer-proxy` / `openvpn` 支持

## License & 免责声明

- 本项目基于 [MIT License](LICENSE) 开源。
- **免责声明**：本项目仅为纯订阅格式转换与连通性评估脚本，不内置任何代理节点或凭据，仅供网络技术学习与研究，请遵守当地法律法规。
