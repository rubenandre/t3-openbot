# T3 OpenBot

Local custom frontend fork of [T3 Code](https://github.com/pingdotgg/t3code) that integrates the [OpenBot](https://github.com/openbot-hub/openbot) web/browser extension directly into T3 Code Desktop — placing your OpenBot agents **above the thread list** in the left sidebar and opening their full live chat inside T3 Code's main pane.

## Start here (for AI agents & contributors)

1. Read [docs/t3-openbot/ARCHITECTURE.md](docs/t3-openbot/ARCHITECTURE.md) for verified constraints (CORS proxy, CSP, WebRTC/TeamRelay, SolidJS embed bundle, Shadow DOM, and T3 Code custom frontend loading).
2. Follow [docs/t3-openbot/PLAN.md](docs/t3-openbot/PLAN.md) **one phase at a time** (Phase 0 -> Phase 5). Do not skip a phase's verification gate.
3. Follow T3 Code's repo guardrails in [AGENTS.md](AGENTS.md) — in particular:
   - **Never** touch `~/.t3/userdata` or start a T3 backend against it.
   - **Never** set `VITE_HTTP_URL` or `VITE_WS_URL`.
   - **Never** push to `upstream` (`pingdotgg/t3code`). This repo is **local-only** unless explicitly asked to push to a personal remote.
   - Keep custom code isolated in `openbot-embed/`, `scripts/`, `apps/web/src/openbot/`, and `apps/web/src/routes/_chat.openbot.tsx` so future T3 Code rebases stay nearly conflict-free.

## Version anchors

- **T3 Code base tag:** `v0.1.18-nightly.20261221.6587` (matches installed `/Applications/T3 Code (Nightly).app`)
- **OpenBot source tag:** `v0.94.0` (matches installed `/Applications/OpenBot.app`)
- **Local T3 Code project:** `T3 OpenBot` (`~/Projects/t3-openbot`)

## Daily use (T3 Code Desktop)

1. **OpenBot API proxy** (required): `node scripts/install-openbot-proxy-agent.mjs` once. It starts the proxy on `127.0.0.1:28425` now, at every login, and again if it stops. `--uninstall` removes it.
2. **Build OpenBot embed** (after OpenBot/T3 updates): `node scripts/build-openbot-embed.mjs`.
3. **Build custom frontend:** `cd apps/web && vp build` (copies `openbot-embed.mjs` + CSS into `dist/assets/vendor/` automatically).
4. **Load in Desktop:** **View → Use Custom Frontend…** → `apps/web/dist`, or the Vite URL from `vp run dev:web`.
5. **Sidebar:** OpenBot agents appear above the T3 thread list; **Connect OpenBot** opens `/openbot` for email sign-in and chat.
