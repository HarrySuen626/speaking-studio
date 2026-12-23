# Speaking Studio · 口语工作室

一个独立、语音优先的英语口语教练。通过 **GPT-Live 1.2** 保持自然语音对话，并将同一麦克风的实际音频交给腾讯云智聆口语评测（新版）进行分析。评测结果进入 GPT-Live 的会话上下文，而不是仅在页面上显示分数。支持英语自由说、每轮反馈、重要问题的语音指导和同词复读比较。

![Status](https://img.shields.io/badge/status-desktop%20prototype-blue)

## 当前能力 / Current status

- OpenAI GPT-Live 1.2 实时双工语音，通过 WebRTC 连接；点击开始一次即可持续讲话，点击 Stop 结束。
- 腾讯云智聆口语评测新版（默认选用自由说模式）：准确度、流利度、识别文字及逐词得分，音素/重音细节以服务实际返回为准。如果未提供音素或韵律，不编造结果。
- 每轮评测会显示所有返回词的分数，并经 GPT-Live data channel 注入会话。明显低分的词可触发腾讯单词纠错跟读。
- Azure Speech 可作为备选后端，尚未完成实测。
- 内置 100 次腾讯云评测请求的本地试用上限（持久记录请求尝试次数，非腾讯云实际计费单位或账户账单上限）。
- 浏览器响应式布局；主服务仅绑定本机，可选用独立的密码认证 HTTPS 网关让手机安全访问。

## Installation (Windows / other Node platforms)

Prerequisites: Node.js 22+ (tested on Node 24), npm, microphone, modern browser. For Live: an OpenAI project API key with `gpt-live-1.2` access. For assessment: a Tencent Cloud SOE-New subscription and AppID, SecretId, SecretKey. Use a least-privilege Tencent Cloud subuser where possible.

```bash
git clone https://github.com/HarrySuen626/speaking-studio.git
cd speaking-studio
npm ci --ignore-scripts
npm test
npm start
```

Open **http://127.0.0.1:18841/** in your computer browser, expand Service setup, and enter your own credentials. They remain only in the server process's memory until restart. Alternatively copy `.env.example` to `.env` and run:

```bash
node --env-file=.env server.mjs
```

No credential is included with this project. Never commit your actual `.env`.

### Tencent Cloud setup

1. Open the [口语评测（新版）控制台](https://console.cloud.tencent.com/soenew), confirm the service and package.
2. Find the account AppID on the account information page and create a scoped API credential using Tencent Cloud CAM. Do not share it through chat.
3. Enter credentials into the local Service setup form (or environment variables).
4. If direct network access to `soe.cloud.tencent.com` fails and you already have a permitted local HTTP CONNECT proxy, set `TENCENT_PROXY` before starting the app. Do not change system-wide proxy settings merely for this app.

See [Tencent SOE new API docs](https://cloud.tencent.com/document/product/1774/107497) and [current pricing](https://cloud.tencent.com/document/product/1774/107342). A resource pack may transition to pay-as-you-go when exhausted; review the provider's actual usage and billing independently of this prototype's local request cap.

### OpenAI setup

Use a key with Live API permissions, and an account/project with suitable usage limits. [GPT-Live 1.2 model docs](https://developers.openai.com/api/docs/models/gpt-live-1.2). Active voice sessions incur API charges separately from ChatGPT subscriptions; stop the conversation when finished. Do not leave an active session unattended.

## Architecture

```
Microphone (browser)
    ├── WebRTC ── GPT-Live ── natural spoken conversation
    └── short WAV utterances ── local Node server ── Tencent SOE
                                    │
             normalized assessment ┘
                browser data channel ── GPT-Live coaching
```

The browser displays provider measurements and GPT-Live acknowledgments. Acknowledgment means context was accepted, not that a correction was necessarily spoken or correct. Accuracy/fluency scores are estimates, not proof of linguistic correctness. Free speech (Tencent mode 3) is used to screen for weak words. It does not establish a specific sound error. If a clearly weak word is found, the coach models it and the browser listens for an isolated attempt after the coach event is acknowledged. Mode 4 sends only the target word as its reference. Expected and detected phones and stress flags are used only when the assessment returns them. The first targeted score is the baseline; one retry on the same target and mode is used for comparison. The prompt resumes the original topic afterwards.

The automatic drill is capped at three per browser session, with a cooldown and time limit. Use **Skip drill** at any time; use **Record manually** if the coach acknowledgment does not arrive. Each measured attempt spends one assessment request, and an already-submitted request is not refundable when skipped. No repeated requests are sent automatically for the same audio. The drill requires Tencent and does not use Azure.

### Security and privacy

The Node server binds only to loopback, rejects unrelated Host/Origin headers, and uses a same-site session cookie. It does not intentionally persist audio, transcript, or API keys. The assessment result is sent to GPT-Live as part of the coaching context. Microphone audio is transmitted to OpenAI and the configured assessment provider, subject to their service terms; only use audio you consent to transmit.

Do not expose this prototype directly to the public internet. For phone or remote access, implement authenticated HTTPS, per-user sessions, server-held credentials and rate limits before deployment. No reverse proxy or firewall rule is installed by this repository.

## Tests and limitations

Run `npm test`: JavaScript syntax checks and offline tests for Tencent request selection/normalization and the drill flow. No billed API calls. The browser live conversation workflow and a mode‑4 Tencent test with offline synthesized speech have been exercised. Scores remain estimates and this is not a calibrated pronunciation instrument.

## Roadmap

- More control over when assessment and correction are offered.
- Human-rated pronunciation and latency benchmarks.
- Authenticated phone access, clear per-session cost and provider usage.
- Optional local scoring engines.

## Version

0.2.0 — automatic targeted pronunciation coaching and redesigned responsive interface. This is an experimental prototype. API credentials and personal deployment settings are never included. No license is specified; consult the owner before redistribution.

## Optional public HTTPS access / 公网访问

Keep the provider-credential backend on loopback. The optional [password-protected gateway](public-gateway/DEPLOYMENT.md) documents deployment using Tailscale Funnel without exposing the local configuration API. Use unique authentication credentials; do not publish authentication state. Actual remote microphone/WebRTC operation depends on the client and network.
