<div align="center">

<a href="https://reverlo.pages.dev/">
  <img src="docs/readme/hero-banner.png" alt="Reverlo — Let AI code. Stay in control. One local workspace for Claude Code, Codex, Gemini CLI, and OpenCode." width="100%" />
</a>

<br />

<p>
  <a href="https://reverlo.pages.dev/">Website</a>
  &nbsp;&nbsp;&middot;&nbsp;&nbsp;
  <a href="#quick-start">Quick start</a>
  &nbsp;&nbsp;&middot;&nbsp;&nbsp;
  <a href="#agents-and-models">Agents &amp; models</a>
  &nbsp;&nbsp;&middot;&nbsp;&nbsp;
  <a href="#how-a-take-works">How a take works</a>
  &nbsp;&nbsp;&middot;&nbsp;&nbsp;
  <a href="#solo-crew-and-council">Crew &amp; Council</a>
  &nbsp;&nbsp;&middot;&nbsp;&nbsp;
  <a href="#phone-and-always-on-server">Phone &amp; server</a>
  &nbsp;&nbsp;&middot;&nbsp;&nbsp;
  <a href="#security">Security</a>
  &nbsp;&nbsp;&middot;&nbsp;&nbsp;
  <a href="#develop">Develop</a>
</p>

</div>

---

**Reverlo** is a free, open-source local workspace for the coding agents already installed on your machine: **Claude Code**, **Codex**, **Gemini CLI / Antigravity (`agy`)**, and **OpenCode**. Chat with them in your real project folder, see every file each message changed, undo any turn byte for byte, run your app and send its errors straight back, have another agent check the work, and save without leaking a key.

It runs locally on your computer and opens in your browser. No account, no cloud proxy, and no telemetry: Reverlo drives the CLIs you have installed and signed in to, so it never sees your logins.

> *Reverlo* means "to see it again" in Spanish. Even its first five letters, **REVER**, read the same backwards.

<p align="center">
  <img src="site/shots/workspace.webp" alt="Reverlo workspace at evening on the rooftop terrace, with Solo, Crew, and Council controls above recent chats." width="100%" />
</p>

---

## Quick start

You need **Node.js 20 or newer** and at least one supported coding agent installed and signed in once on your computer.

```bash
# Run straight from anywhere (no install required)
npx https://reverlo.pages.dev/reverlo.tgz

# Or open directly into a project folder
npx https://reverlo.pages.dev/reverlo.tgz ./my-project
```

To install the `reverlo` command globally (and enable background startup on login):

```bash
npm install -g https://reverlo.pages.dev/reverlo.tgz
reverlo ./my-project
```

Keep the terminal open while you work (`Ctrl+C` stops Reverlo and any dev server it started), or turn on `reverlo autostart on` to run quietly in the background.

---

## Agents and models

<p align="center">
  <img src="docs/readme/agents-models.png" alt="Four supported coding agents in Reverlo: Claude Code, Codex, Gemini CLI or Antigravity agy, and OpenCode, with explicit model selection." width="100%" />
</p>

Reverlo never forces automatic model routing. You can pick the exact concrete model for every **Solo** task, every **Crew** worker, and every **Council** seat, or type any new model slug directly into the model search box.

| Agent | CLI binary | Install &amp; sign in once | Model selection |
| :--- | :--- | :--- | :--- |
| **Claude Code** | `claude` | `npm i -g @anthropic-ai/claude-code` then `claude` | Concrete Claude 5.5 models (`claude-opus-5-5`, `claude-sonnet-5-5`, `claude-haiku-5-5`, `claude-fable-5-2`) and aliases |
| **Codex** | `codex` | `npm i -g @openai/codex` then `codex login` | Live models available to your account from `~/.codex/models_cache.json`, plus built-in `/review` |
| **Gemini CLI** | `gemini` or `agy` | `npm i -g @google/gemini-cli` then `gemini` (or signed-in `agy`) | Live `agy models` first plus 44 concrete Gemini versions: **Gemini 4** (Neon, Hydrogen, Carbon, Argon), Orchestrator, **3.8 / 3.7 / 3.6 / 3.5 Flash**, **3.1 Pro**, **3**, and **2.5** |
| **OpenCode** | `opencode` | `npm i -g @opencode/cli` (free models need no sign-in) | Live `opencode models` with free models listed first (defaults to `opencode/deepseek-v4.1-flash-free`) |

### Permission modes

| Mode | What the agent may do |
| :--- | :--- |
| **Plan** | Reads the project and writes a plan. Changes nothing on disk. |
| **Edit** | Default for new chats. Edits files and asks before running shell commands; blocked actions show an **Allow and continue** button. |
| **Full** | Edits files and runs commands without asking. |

---

## How a take works

<p align="center">
  <img src="docs/readme/take-flow.png" alt="Five-step lifecycle of a Reverlo take: before snapshot, local CLI turn, file meter and diff, undo or second opinion, and guarded save." width="100%" />
</p>

- **Every message is a take.** Each turn records what you asked, every tool step it ran, and every file it created, edited, or deleted as a line-count meter. Raw diffs and command output stay folded one click away.
- **Byte-exact Undo and Redo.** Reverlo snapshots your working tree before and after every take under private git refs (`refs/kuvend/`), using a temporary index so your branches, commits, and staging area are never touched. **Undo** puts every file back byte for byte and deletes files the take created; **Redo** brings the take back. Folders without git can turn undo on in one click.
- **Second opinion.** When both Claude Code and Codex are installed, one click sends a take and its diff to the other agent in read-only mode. It reports real bugs, regressions, and missing pieces in plain words without touching a file.
- **Safe copies.** Toggle **Work on a safe copy** when starting a chat and the agent works in a separate git worktree on its own branch (`kuvend/...`). Your main folder stays untouched until you click **Bring the copy back** (merge conflicts abort cleanly rather than leaving half-merged files).
- **Project notes &amp; `/` commands.** Shared notes save to `AGENTS.md` (with a one-line `@AGENTS.md` import in `CLAUDE.md` if missing). Typing `/` opens your installed skills, commands, and prompts for the active agent.

<p align="center">
  <img src="site/shots/take.webp" alt="A finished Claude Code take showing two changed files with line meters, Undo, Second opinion from Codex, and quick follow-up chips." width="100%" />
</p>

---

## Solo, Crew, and Council

<p align="center">
  <img src="docs/readme/modes-solo-crew-council.png" alt="Comparison of Solo, Crew, and Council modes in Reverlo." width="100%" />
</p>

### Solo

Work directly with one agent and the exact model you select for that task. Switch agents mid-conversation at any time: Reverlo briefs the incoming agent with what happened while it was away, or press **Hand over** to have it inspect the repository and carry on from where the previous agent stopped.

### Crew

Put 2 to 7 agents of any mix to work side by side in the same project:

- **Direct each agent at its own feature.** Give each worker its own feature prompt and its own agent/model (for example, `gemini-4-neon-high` on authentication, `codex` on billing webhooks, and `deepseek-v4.1-flash-free` on tests). Directed workers launch immediately in parallel, each aware of what the others are building so they stay out of each other's files.
- **Or let the lead split one request.** Leave worker feature inputs blank and the lead breaks your prompt into a dependency-ordered plan, serializing any tasks that touch the same file while running independent tasks in parallel.
- **Lead review &amp; single undo.** Once workers finish, the lead checks the combined result and writes one clear summary. A single **Undo** takes back the entire crew's work.

### Council

Call a **Council** (3 to 7 seats, up to 5 rounds) for an architectural or product question instead of an edit. Every seat runs read-only, answers independently in round 1, and then reads and challenges the other seats until they reach agreement—or the Chair writes the final verdict, including any remaining dissent. One click carries the verdict into your next implementation turn.

---

## Run, check, and save safely

<table>
  <tr>
    <td width="50%" valign="top">
      <p align="center">
        <img src="site/shots/run.webp" alt="Reverlo Run panel showing a dev server crash and the Send this error to the agent button." width="100%" />
      </p>
      <strong>Run your app and hand back errors.</strong> Reverlo auto-detects Node.js (<code>npm</code>, <code>pnpm</code>, <code>yarn</code>, <code>bun</code>) and Python (<code>manage.py</code>, <code>app.py</code>, <code>main.py</code>) dev commands—or runs any custom command you enter—streams its output, and surfaces its local URL. When a crash appears, <strong>Send this error to the agent</strong> forwards the failing command and traceback as the next message.
    </td>
    <td width="50%" valign="top">
      <p align="center">
        <img src="site/shots/save.webp" alt="Reverlo Save panel flagging an OpenAI API key detected in config.js before committing." width="100%" />
      </p>
      <strong>Check before saving.</strong> Before committing, Reverlo scans a private snapshot of pending changes, pauses on stop-level warnings for secrets or <code>.env</code> files until you fix or explicitly confirm them, and flags file deletions and removals over 300 lines.
    </td>
  </tr>
</table>

<details>
<summary>Secret and safety checks enforced before every save (<code>server/safety.ts</code>)</summary>

- **Stop warnings (`stop`, require fix or explicit confirmation):** OpenAI keys (`sk-...`), Anthropic keys (`sk-ant-...`), GitHub tokens (`ghp_`, `gho_`, `ghu_`, `ghs_`, `github_pat_`), AWS access keys (`AKIA...`), Google API keys (`AIza...`), Stripe live keys (`sk_live_`, `rk_live_`), Slack tokens (`xox...`), PEM/OpenSSH private keys, Supabase `service_role` JWTs, passwords embedded in URLs, and non-template `.env` files.
- **Review warnings (`check`):** Deleted files and diffs removing more than 300 lines.

</details>

---

## Phone and always-on server

<p align="center">
  <img src="docs/readme/architecture-devices.png" alt="Architecture diagram connecting your computer, your paired phone, and an optional always-on server." width="100%" />
</p>

<table>
  <tr>
    <td width="64%" valign="top">
      <h3>Continue on your phone</h3>
      <p>Start a session on your desk and keep going from your phone without moving files or logins. The agents keep running on your computer with all of your skills, MCP servers, hooks, and credentials.</p>
      <ul>
        <li><strong>Private by default:</strong> uses <a href="https://tailscale.com">Tailscale</a> between your own devices, or opens a free Cloudflare quick tunnel (<code>cloudflared</code>) when Tailscale is not installed.</li>
        <li><strong>One revocable key per phone:</strong> scan the QR code or type the 8-character pairing code (valid once, for 10 minutes). Remove any device at any time from your computer.</li>
        <li><strong>Terminal chats included:</strong> Reverlo lists your existing Claude Code and Codex terminal chats; opening one resumes that exact session, or run <code>reverlo handoff</code> from any terminal folder.</li>
      </ul>
      <h3>Keep going with your laptop off</h3>
      <p>Run <code>reverlo serve</code> on a VPS or spare machine and connect it under <strong>Server</strong>. After every turn, your laptop mirrors only what changed (never <code>.env</code> or key files) and keeps your skills, MCP configs, hooks, and <code>CLAUDE.md</code> / <code>AGENTS.md</code> / <code>GEMINI.md</code> in sync via <code>reverlo sync</code>. When your laptop is off, take over any mirrored chat on the server and bring the result back later as a safe copy branch.</p>
    </td>
    <td width="36%" valign="top">
      <p align="center">
        <img src="site/shots/phone.webp" alt="Reverlo running on a phone at night showing a Claude Code take with changed files, Undo, and Second opinion." width="100%" />
      </p>
    </td>
  </tr>
</table>

---

## CLI reference

| Command | Purpose |
| :--- | :--- |
| `reverlo [folder] [--port 4777] [--no-open]` | Start Reverlo locally and open it in your browser |
| `reverlo serve [--port 4777] [--route tailscale\|tunnel\|auto]` | Run headlessly on an always-on server with remote access kept on |
| `reverlo code` | Print a one-time 10-minute pairing address and short code for a phone or laptop |
| `reverlo handoff [--agent claude\|codex] [--to <computer>]` | Import the newest terminal chat in the current folder into Reverlo (or send it to a connected server) |
| `reverlo sync` | Push changed skills, commands, hooks, plugins, and MCP servers to connected servers now |
| `reverlo autostart on\|off` | Start Reverlo quietly in the background on login (requires a global install) |

---

## Security

- **Localhost only by default.** Listens on `127.0.0.1` unless you explicitly enable phone access (then only on your private Tailscale address or a paired Cloudflare tunnel).
- **Strict request authentication.** Every API call requires the install's random 48-hex token (or a paired phone's own key over remote routes), plus `Host` validation (DNS-rebinding protection) and `Origin` checks.
- **No credential handling.** Reverlo never asks for API keys or OAuth logins; it spawns the CLIs you already authenticated. Mirroring project files to your server excludes `.env`, `*.pem`, `*.key`, `.npmrc`, `.netrc`, and SSH private keys; syncing setup (`reverlo sync`) excludes CLI OAuth credential files (`oauth_creds.json`, `google_accounts.json`, etc.) while copying your skills, hooks, and MCP server configs (with their configured keys) directly to your own paired server.
- **Safe process and rendering boundaries.** Prompts are delivered over `stdin` rather than interpolated through a shell, model IDs are validated against a strict pattern before invocation, and agent markdown is sanitized with DOMPurify.

---

## Setup guides &amp; development

<details>
<summary>Run Reverlo on an always-on Linux server (<code>deploy/reverlo.service</code>)</summary>

1. As a normal user (never `root`), install Node.js 20+, git, [Tailscale](https://tailscale.com), and the agent CLIs you use (`claude`, `codex`, `gemini` / `agy`, `opencode`), then sign in once (`claude setup-token` for a long-lived server token, `codex login --device-auth`, `gemini`).
2. Start Reverlo with `npx https://reverlo.pages.dev/reverlo.tgz serve`, or install the systemd unit in [`deploy/reverlo.service`](deploy/reverlo.service):
   ```bash
   sudo cp deploy/reverlo.service /etc/systemd/system/reverlo.service
   sudo systemctl daemon-reload && sudo systemctl enable --now reverlo
   ```
3. Run `npx https://reverlo.pages.dev/reverlo.tgz code` on the server, then enter the address and code in your laptop's **Server** panel.
4. *(Optional)* To reach your server over your own HTTPS tunnel without Tailscale on your phone, start it with `KUVEND_PUBLIC_HOST=reverlo.example.com`. That host accepts paired phone keys only.

</details>

<details>
<summary>Link an optional Agentic OS Roast room</summary>

Link Reverlo to an [Agentic OS](https://github.com/Lind-hack/agent-dashboard) dashboard under **Setup** using its URL and `kvd_...` link code. Any take can then be sent to its Roast room (only that take's request, reply, and diff are sent), and the resulting verdict can be applied as your next prompt in one tap.

</details>

<details id="develop" open>
<summary>Develop locally &amp; repository structure</summary>

```bash
npm install
npm run dev        # rebuilds the web app and restarts the local server on change
npm run typecheck  # strict TypeScript check for both server and web
npm test           # runs the full Node.js test suite (agents, team, sync, mirror, safety, git)
npm run build      # production build to dist/web and dist/server
```

Reverlo stores its local state (sessions, settings, peers, safe copies) in `~/.kuvend` by default—internal paths and git refs (`refs/kuvend/`, `kuvend/...`, `KUVEND_HOME`, `kvd_...`) retain Reverlo's original working name (`kuvend`) for backward compatibility. Set `KUVEND_HOME` to override the data directory.

```text
.
├── bin/          CLI entrypoints (reverlo.mjs, dev.mjs)
├── server/       Local Node.js API, agent runners & stream parsers, Crew/Council orchestrator,
│                 git checkpoints, secret scanner, phone tunnel, server mirror & setup sync
├── web/          Vite + React + Tailwind v4 workspace UI and daylight rooftop terrace backdrop
├── deploy/       Example systemd service unit for always-on servers
├── site/         Static download site (https://reverlo.pages.dev) and product screenshots
└── docs/readme/  High-DPI visual banners and architectural diagrams for this README
```

</details>

---

## License

[MIT](LICENSE)
