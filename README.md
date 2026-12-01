# CFPilot × VPNGate 链式融合订阅转换器（`fusion-sub-worker`）

一个零依赖单文件 Cloudflare Worker（[`worker.js`](worker.js)），将 **CFPilot 高速优选入口** 与 **VPNGate 纯净 TCP 原生住宅 IP** 通过 Mihomo `dialer-proxy` 融合成一条可直接导入 **Clash Verge Rev / Mihomo Party / FlClash** 的订阅链接。

## 核心特性

- **双跳链式代理（仅 TCP）**：
  - 前置组 `⚡ CFPilot-高速前置`：解析 CFPilot Clash 订阅，剔除伪信息节点、自引用、IPv6 节点（适配 `ipv6: false`），并将本地真连接优选的 `优选IPv4_*` 置顶。
  - 后置组 `🏠 纯净住宅-自动优选`：拉取 `vpngate-sub-worker` 的 `/api/servers`，**硬性锁定 `proto: tcp`**（零 UDP 漏网），过滤低在线人数与非高风险邮件端口，再经 Cloudflare 边缘 `cloudflare:sockets` 真实 TCP 拨测淘汰不可达节点，自动注入 `dialer-proxy: "⚡ CFPilot-高速前置"`、`remote-dns-resolve: true`、`dns: ["8.8.8.8", "1.1.1.1"]`。
- **防 TUN 断网配置**：内置 `ipv6: false`、`dns.enhanced-mode: fake-ip`（含 `+.msftconnecttest.com` / `+.msftncsi.com` / `*.lan` / `*.local` 与国内 DoH `doh.pub` / `dns.alidns.com`）及 `sniffer`。
- **4 级防 502 降级**：某国严格纯净节点不足时平滑放宽阈值或以全球纯净 TCP 节点补充，避免订阅报 502。
- **中文配置网页（`GET /`）**：深色极简控制台，支持实时节点预览（含 CF 边缘拨测延迟与在线人数）、一键复制与一键导入。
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
| `cf` | 读取 Secret | 临时覆盖服务端 `CFPILOT_SUB_URL`（仅当未设或临时测试时使用） |
| `token` | 读取 Secret | 当服务端配置了 `ACCESS_TOKEN` 时必填（也可放请求头 `X-Access-Token`） |

---

## 使用提醒

- **必须使用 Mihomo（Clash.Meta）内核客户端**（Clash Verge Rev / Mihomo Party / FlClash 等）；旧版 Clash 原核不支持 `openvpn` 与 `dialer-proxy`。
- 经由 `dialer-proxy` 的两跳 OpenVPN 握手耗时约 **2–4 秒**；订阅内置 `timeout: 8000` 与 `lazy: true`，日常建议直接使用 `🏠 纯净住宅-自动优选` 或在客户端对单个节点测速。

---

## 致谢（Acknowledgements）

- [xmwengxing/CFPilot](https://github.com/xmwengxing/CFPilot) — 高速前置入口与真连接优选框架
- [ZJH233-tech/vpngate-clean-mihomo](https://github.com/ZJH233-tech/vpngate-clean-mihomo) — VPNGate 纯净度评分与实时列表接口
- [MetaCubeX/mihomo](https://github.com/MetaCubeX/mihomo) — Clash.Meta 内核及 `dialer-proxy` / `openvpn` 支持

## License & 免责声明

- 本项目基于 [MIT License](LICENSE) 开源。
- **免责声明**：本项目仅为纯订阅格式转换与连通性评估脚本，不内置任何代理节点或凭据，仅供网络技术学习与研究，请遵守当地法律法规。
