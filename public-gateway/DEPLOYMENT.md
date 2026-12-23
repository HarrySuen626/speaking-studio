# Optional password-protected public HTTPS gateway

Never expose the Speaking Studio backend directly, because it holds paid-service credentials. Keep it bound to 127.0.0.1. Only the gateway may be exposed. This example uses Tailscale Funnel, which requires Tailscale, MagicDNS, HTTPS certificates and permission to use Funnel. Read https://tailscale.com/docs/reference/tailscale-cli/funnel before configuring it. Valid public HTTPS ports are 443, 8443 and 10000. Choose a free port distinct from any existing Serve or Funnel configuration.

## Install locally

Requires Node.js 20+. Copy only gateway.mjs into a private directory outside the repository; use restrictive OS permissions for the directory because it will contain authentication state.

PowerShell:
```powershell
$env:STUDIO_PUBLIC_HOST = 'your-computer.your-tailnet.ts.net'
$env:STUDIO_PUBLIC_PORT = '10000'
$env:STUDIO_GATEWAY_PORT = '18842'
$env:STUDIO_BACKEND_PORT = '18841'
# Generate a new high-entropy unique password in a trusted password manager.
# Put it temporarily into STUDIO_PASSWORD without saving it to history.
$secure = Read-Host 'Gateway password' -AsSecureString
$env:STUDIO_PASSWORD = [System.Net.NetworkCredential]::new('', $secure).Password
node gateway.mjs init
Remove-Item Env:STUDIO_PASSWORD
node gateway.mjs
```
The init command writes auth.json containing a unique salted scrypt hash and random HMAC signing key, never the plaintext password. Do not publish auth.json, logs, .env or API credentials. Protect the directory with the OS access control, not just .gitignore. Set these four non-secret public/gateway/backend values each time the gateway starts. Keep both processes running.

Check that the local gateway listens only on 127.0.0.1 and that requests with the intended public Host are served correctly. Confirm anonymous paid endpoints return 401, an authenticated status request works, /api/config returns 404, bad Origin returns 403, and tampered cookies return 401. Do not invoke a paid session merely to test gateway authentication.

Then publish:
```powershell
tailscale funnel status
tailscale funnel --bg --https=10000 http://127.0.0.1:18842
tailscale funnel status
```
Always substitute your chosen ports and check that any pre-existing entries remain unchanged. Browser opens https://your-computer.your-tailnet.ts.net:10000/. Sign in and allow microphone permission. The publicly served setup form is hidden and its endpoint is blocked. The login form requires a short-lived, single-use signed token and matching Strict, HttpOnly, Secure cookie; missing/null Origin is allowed only for valid same-site login forms. Paid requests are rate-limited and still require the signed secure owner cookie plus exact Origin. This is a single-owner gateway; never share your password or offer anonymous use.

To disable only this entry:
```powershell
tailscale funnel --https=10000 off
```
Do not run a global reset if other apps use Serve/Funnel.

Tailscale background mappings resume after its service or system restarts, but both the gateway and the original server process also need to run. Set up OS-specific startup if wanted. The original app retains provider credentials in memory only; restarting it requires provider configuration unless you separately implement a local secure credential store. Never add password or API keys to scripts, repositories, or task arguments. HTTPS-only browser microphone access and GPT-Live WebRTC will still require a real user audio test. Public network accessibility depends on the connecting network's ability to reach the Funnel port.
