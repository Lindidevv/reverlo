# <img src="site/favicon.svg" width="42" alt=""> Reverlo

[Logo](site/reverlo-logo.png) · [Reverlo website](https://reverlo.pages.dev/) · [Installation guide](https://reverlo.pages.dev/#start)

A workspace for the coding agents you already have. Chat with **Claude Code** and **Codex** in your real project folder, see exactly which files each message changed, take any change back, run your app and hand its errors to the agent, have the other agent check the work, and save without leaking a key.

It runs on your computer and opens in your browser. No account, no cloud: Reverlo drives the `claude` and `codex` you've installed and signed in to, so it never sees your logins.

> *Reverlo* means “to see it again” in Spanish. Even the first five letters, REVER, read the same backwards.

## Start

You need Node.js 20 or newer, and at least one agent installed and signed in once:

```bash
npm install -g @anthropic-ai/claude-code   # then run: claude
npm install -g @openai/codex               # then run: codex login
```

Then, from anywhere:

```bash
npx https://reverlo.pages.dev/reverlo.tgz                 # opens Reverlo in your browser
npx https://reverlo.pages.dev/reverlo.tgz ./my-project    # opens straight into a project
```

Keep the terminal window open while you work. `Ctrl+C` stops Reverlo and any app it started.

## What you get

**Every message is a take.** Each message you send is recorded as a take: what you asked, what the agent did step by step, and the files it changed on disk as a list with lines added and removed. Click a file to see the change.

**Drop a take.** Didn't like it? *Drop this take* puts every file back exactly as it was before that message, byte for byte, and removes files it created. *Bring it back* undoes the undo. Reverlo snapshots your files before and after each take using git, under its own `refs/kuvend/` refs, so your branches, staging and history are never touched. A folder without git can turn this on with one click.

**A second listen.** After Claude makes a change, ask Codex to review it (or the other way round). The reviewer reads the change and your project but cannot edit anything, and reports real problems in plain words.

**Run it.** Reverlo finds how your project starts (`npm run dev`, `python app.py`, …), installs packages if needed, shows the output and the address it serves on. When an error appears, *Send this error to the agent* passes the relevant lines along as the next message.

**Crew.** Pick *Crew* in the message box and one agent leads: it splits your request into tasks, the others do them side by side in the project, and the lead checks the result before it answers. Every seat can be any model of any agent you have (Claude leading, Codex on code, DeepSeek on tests), and one undo takes the whole turn back.

**Council.** Pick *Council* for a question instead of a change. The seats answer on their own, then read and answer each other, round by round, until the chair finds they agree; if they never do, the chair decides and says so. They read your project and change nothing. Crews and councils run several agents at once, so they use each one's plan faster.

**GitHub repos.** The project picker lists your repos next to your folders. *Sign in to GitHub* gives you a code to type on GitHub's page, also for a Reverlo on your server; the GitHub CLI (`gh`) keeps the login.

**Save safely.** *Check before saving* looks at what would be committed: API keys (OpenAI, Anthropic, GitHub, AWS, Google, Stripe, Slack), private keys, `.env` files, passwords in URLs, and large deletions. A key blocks the save until you've looked. The check reads a private snapshot, so it doesn't stage anything.

**Safe copies.** Start a session on a safe copy and the agent works in a separate git worktree on its own branch. Your folder stays untouched until you *bring the copy back*, and a conflict is aborted rather than left half-merged.

**Ask the council (optional).** Link Reverlo to an [Agentic OS](https://github.com/Lind-hack/agent-dashboard) dashboard and any take can go to its Roast room. Several AIs debate whether the change is right and what should happen next, and a judge rules. The verdict shows on the take, and one tap sends it to the agent as the next message. To link, make a code in the dashboard under Settings, Reverlo, then paste the address and code on Reverlo's start screen. Reverlo sends only that take's request, the agent's reply and its diff.

**Your terminal chats, in one list.** Every Claude Code and Codex chat on your computer (from the terminal, the desktop apps or the IDE) shows up in Reverlo's sidebar. Open one and Reverlo continues *that exact chat*: the next message resumes it (`claude --resume`, `codex exec resume`), so the agent has its whole context, with the same skills, MCP servers and hooks. In a terminal chat, `npx https://reverlo.pages.dev/reverlo.tgz handoff` opens it in Reverlo straight away.

**Continue on your phone.** Start on your computer, keep going from your phone, mid-session. The agents keep running on your computer, so the phone gets the very same session: its history, and every skill, MCP server, hook, `CLAUDE.md`/`AGENTS.md` and sign-in the agents use there. Choose *Continue on phone* and scan the code with your phone's camera.
- With [Tailscale](https://tailscale.com) on both devices, the connection is private between your own devices, nothing public.
- Without it, Reverlo opens a free [Cloudflare quick tunnel](https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/do-more-with-tunnels/trycloudflare/) (install `cloudflared` once): an HTTPS link only your paired phone can use.
- The code works once, for ten minutes. Each paired phone gets its own key, which you can remove from the computer at any time. Over the phone route only a paired device's key is accepted, and only the computer can turn phone access on or off or remove a device.
- Phone access stays on across restarts until you turn it off, so the phone just works whenever Reverlo runs. While it's on, Reverlo keeps the computer from sleeping. Keep it plugged in; closing a laptop lid may still put it to sleep.
- On the phone, *Add to Home Screen* makes Reverlo open like an app. On an iPhone the home-screen app has its own storage, so it asks once for the short code shown under the QR (like `K7QD-M3XA`).
- Phone and computer can use one chat at the same time: one turn runs at a time, the other device sees it live and is asked to wait.

**Keep going with your laptop off.** Run Reverlo on a machine that stays on (a VPS, a spare PC) with `npx https://reverlo.pages.dev/reverlo.tgz serve` and connect it under *Server*. From then on:
- **Sync external chats without opening them first.** Choose a sync mode under **Server** on your laptop. While running, Reverlo checks recent Claude Code and Codex logs every 20 seconds. It considers the newest 80 chats active within 24 hours and skips missing folders, home folders and drive roots. Choose history alone or include Git snapshots. A non-Git folder sends history only. Logs and files can contain sensitive data. Turning sync off leaves existing copies on the server.
- **Continue on iPhone.** Open the always-on server address in Safari with Tailscale connected. In Share, choose **Add to Home Screen**, enable **Open as Web App**, and tap **Add**. Pair the new icon if prompted. Check the copy time in a synced chat before shutting down the laptop. Stop writing in the original agent and choose **Continue here** to let the server take over. Running commands stay on the original machine.
- **The server keeps a copy of every chat.** After each turn on the laptop, Reverlo sends the server what changed: the turns, the new lines of the agent's chat file, and only the changed files (uncommitted work too; `.gitignore`d files like `.env` stay home).
- **One app on your phone: the server's.** It shows the server's chats and, while the laptop is on, the laptop's live chats too (passed through the server, live).
- **Laptop off?** Its chats show as copies; *Continue here* takes one over and the agent picks up with the whole conversation. When the laptop is back, it sees the chat moved; *Bring it back* returns it to your project as a safe copy on its own branch.
- Or move a chat by hand: its menu, *Continue on your server*.

See [Run Reverlo on a server](#run-reverlo-on-a-server).

**Start with your computer.** `npm i -g https://reverlo.pages.dev/reverlo.tgz`, then `reverlo autostart on` (or the switch in *Setup*): Reverlo starts quietly in the background when you log in, with phone access and server copies on.

**Modes, in plain words.**
- **Plan** looks and plans, and changes nothing.
- **Edit** changes files, and asks before running commands. When it was stopped from running something, you see what it wanted and can *Allow and continue*.
- **Full** changes files and runs anything.

**Project notes.** One place to tell both agents what they should always know. Notes are saved as `AGENTS.md`, and Claude Code reads them through a one-line `CLAUDE.md`.

**Quick asks** after a take: explain what you changed, find bugs in it, add tests, make it work on phones.

## Security

- Listens on `127.0.0.1` only, unless you turn on phone access (then also on your private Tailscale address, or through a Cloudflare tunnel, for paired devices only).
- Handing a chat to a server sends that chat and the project's files over your Tailscale network, to a Reverlo you paired with a one-time code. Ignored files (`.env`, `node_modules`) never go.
- Every request needs this install's random key. The key is in the link Reverlo prints, and the page keeps it in your browser.
- Requests from other websites, and from other host names pointing at your machine (DNS rebinding), are refused.
- Agent replies are rendered as sanitized markdown. A page an agent quotes can't run script in Reverlo's tab.
- Prompts go to the agents on stdin, never through a shell.

## Run Reverlo on a server

For chats that keep going while your laptop is off. On the server (Linux, as a normal user, never root):

1. Install Node 20+, git, [Tailscale](https://tailscale.com) (signed in to the same account as your laptop and phone), and the agents you use: `npm i -g @anthropic-ai/claude-code @openai/codex @opencode/cli`. Sign in once: `claude setup-token` (a long-lived token: a normal sign-in ends after a few weeks; put it in the service as `CLAUDE_CODE_OAUTH_TOKEN`), `codex login --device-auth`. OpenCode's free models (DeepSeek V4.1 Flash is the default) need no sign-in.
2. Start it: `npx https://reverlo.pages.dev/reverlo.tgz serve`. It listens on `127.0.0.1` and on the server's private Tailscale address, and keeps remote access on.
3. To keep it running, use the systemd unit in [`deploy/reverlo.service`](deploy/reverlo.service) (edit the user name, then `sudo cp deploy/reverlo.service /etc/systemd/system/ && sudo systemctl enable --now reverlo`).
4. On the server, `npx https://reverlo.pages.dev/reverlo.tgz code` prints its address and a one-time code. On your laptop: *Server*, *Connect*, address and code. Then *Pair your phone with it*.

**Your setup follows you.** Once connected, your laptop's Reverlo copies your skills, agents, commands, `CLAUDE.md`/`AGENTS.md`, settings and hooks, MCP servers (with their keys), plugins and OpenCode's config to the server: after you change them, every hour, or now with `reverlo sync`. Only changed files travel. Sign-ins, chat history and environments built for your laptop (`node_modules`, Python venvs, browsers) stay; hooks and MCP servers that only run on Windows are left out. *Your server* lists both.

**A public address (optional).** To reach the server without Tailscale on your phone, put it behind an HTTPS tunnel you control (for example a Cloudflare tunnel with Cloudflare Access in front) and start it with `KUVEND_PUBLIC_HOST=reverlo.example.com`. That name only accepts paired phones; pairing codes then point at it.

Handed-over projects land in `~/.kuvend/projects/` on the server, each on its own `kuvend/from-…` branch. If the server's agent can't resume the chat file (a different CLI version), it is briefed with the conversation instead.

## Develop

```bash
npm install
npm run dev      # rebuilds the web app and restarts the server on change
npm test         # server tests: undo, the save check, the agent event parsers, the access rules
npm run build    # web app to dist/web, server to dist/server
```

Reverlo keeps its own data in `~/.kuvend` (sessions, settings, safe copies). Set `KUVEND_HOME` to use another folder.

## License

MIT
