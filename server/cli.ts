import { execFile } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { autostartOn, setAutostart } from "./autostart.js";
import { listChats } from "./chats.js";
import { startMirroring } from "./mirror.js";
import { startConfigSync } from "./syncpush.js";
import { keptRoute, startRemote, stopRemote } from "./remote.js";
import { stopAll } from "./runapp.js";
import { createServer, requestHandler } from "./server.js";
import { accessToken, readRunning, writeRunning } from "./store.js";

// reverlo [folder]            start Reverlo on this computer and open it in your browser
// reverlo serve               run it on a server that stays on: no browser, remote access always on
// reverlo code                show a code to pair a phone or a laptop with the Reverlo running here
// reverlo handoff [--to name] open the terminal chat you're in inside Reverlo (and your phone), or send it on
// reverlo sync                copy your setup (skills, MCP, hooks, CLAUDE.md…) to your connected server now

const argv = process.argv.slice(2);
const sub = ["serve", "code", "handoff", "autostart", "sync"].includes(argv[0]) ? argv[0] : null;
const args = sub ? argv.slice(1) : argv;
const flag = (name: string) => args.includes(name);
const value = (name: string) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};

if (flag("--help") || flag("-h")) {
  console.log(`reverlo [folder] [--port 4777] [--no-open]
    Opens a workspace for Claude Code and Codex in your browser.

reverlo serve [--port 4777] [--route tailscale|tunnel|auto]
    For a server that stays on (a VPS, a spare PC): no browser, and phone and laptop access stay on,
    so your chats keep going when your laptop is off.

reverlo code
    Shows a code to pair a phone or a laptop with the Reverlo running on this machine.

reverlo autostart on|off
    Start Reverlo quietly when you log in (needs a global install: npm i -g https://reverlo.pages.dev/reverlo.tgz).

reverlo handoff [--agent claude|codex] [--to <computer>]
    Opens the newest Claude Code or Codex chat in this folder inside Reverlo, with its whole context.
    --to sends it on to a connected computer (your server), to continue there with the laptop off.

reverlo sync
    Copies your Claude Code, Codex, Gemini CLI and OpenCode setup to your connected server now: skills, agents,
    commands, CLAUDE.md / AGENTS.md / GEMINI.md, settings and hooks, MCP servers with their keys, and plugins.
    Reverlo also does this on its own after you change them, and once an hour.`);
  process.exit(0);
}

function open(url: string) {
  if (process.platform === "win32") execFile("cmd", ["/c", "start", "", url.replace(/&/g, "^&")]);
  else execFile(process.platform === "darwin" ? "open" : "xdg-open", [url]);
}

// ---------- talking to the Reverlo already running here ----------

async function local<T>(p: string, body?: unknown): Promise<T> {
  const r = readRunning();
  if (!r) throw new Error("Reverlo isn't running. Start it first: npx https://reverlo.pages.dev/reverlo.tgz");
  let res: Response;
  try {
    res = await fetch(`http://127.0.0.1:${r.port}${p}`, { method: body ? "POST" : "GET", headers: { "Content-Type": "application/json", "x-kuvend-token": accessToken() }, body: body ? JSON.stringify(body) : undefined });
  } catch {
    throw new Error("Reverlo isn't running. Start it first: npx https://reverlo.pages.dev/reverlo.tgz");
  }
  const j = (await res.json().catch(() => ({}))) as any;
  if (!res.ok) throw new Error(j?.error ?? `Reverlo said ${res.status}`);
  return j as T;
}

async function code() {
  const c = await local<{ url: string; short: string; expiresAt: string }>("/api/remote/code", {});
  console.log(`\n  Pair a phone or laptop with this Reverlo\n\n  Address   ${c.url}\n  Code      ${c.short}\n\n  On a phone: open the address (Tailscale on, same account) and type the code.\n  On a laptop: Reverlo > Your server > Connect, then the address and the code.\n  The code works once, for 10 minutes.\n`);
}

async function syncCmd() {
  console.log("\n  Copying your setup to your server…");
  const { pushed } = await local<{ pushed: Record<string, { ok: boolean; sent?: number; error?: string; report?: { files: number; counts: Record<string, number>; skipped: { what: string; why: string }[]; envDirs: string[] } }> }>("/api/sync/push", {});
  for (const [name, r] of Object.entries(pushed)) {
    if (!r.ok) {
      console.log(`\n  ${name}: didn't work. ${r.error}`);
      continue;
    }
    const c = r.report!.counts;
    console.log(`\n  ${name}: up to date (${r.sent} of ${r.report!.files} files sent).\n  ${c.claudeSkills} Claude skills, ${c.codexSkills} Codex skills, ${(c.geminiSkills ?? 0) + c.sharedSkills + c.opencodeSkills} other skills, ${c.plugins} plugins, ${c.mcp} MCP servers, ${c.hooks} hooks.`);
    if (r.report!.skipped.length) console.log(`  Left out (Windows-only or too big): ${r.report!.skipped.length}. ${r.report!.skipped.slice(0, 4).map((x) => x.what).join("; ")}${r.report!.skipped.length > 4 ? "…" : ""}`);
    if (r.report!.envDirs.length) console.log(`  Rebuild these on the server (their packages stay on this computer): ${r.report!.envDirs.join(", ")}`);
  }
  console.log("");
}

async function handoffCmd() {
  const cwd = path.resolve(process.cwd()).toLowerCase();
  const want = value("--agent");
  const chat = (await listChats(200)).find((c) => path.resolve(c.cwd).toLowerCase() === cwd && (!want || c.agent === want));
  if (!chat) throw new Error(`No ${want ?? "Claude Code or Codex"} chat found for this folder (${process.cwd()}).`);
  const { id } = await local<{ id: string }>("/api/chats/import", { agent: chat.agent, id: chat.id });
  const port = readRunning()!.port;
  const to = value("--to");
  if (to) {
    const { peers } = await local<{ peers: { id: string; name: string }[] }>("/api/peers");
    const p = peers.find((x) => x.name.toLowerCase() === to.toLowerCase() || x.id === to) ?? (peers.length === 1 && to === "server" ? peers[0] : undefined);
    if (!p) throw new Error(`No connected computer called "${to}". Connected: ${peers.map((x) => x.name).join(", ") || "none yet (Reverlo > Your server)"}.`);
    const s = await local<{ sentTo: { url: string; name: string } }>(`/api/sessions/${id}/send-to`, { peer: p.id });
    console.log(`\n  Sent "${chat.title}" to ${s.sentTo.name}. It continues there, with your laptop off too.\n\n  ${s.sentTo.url}\n\n  Stop using this chat in the terminal: it now lives on ${s.sentTo.name}. Bring it back from Reverlo.\n`);
    return;
  }
  const url = `http://127.0.0.1:${port}/#/s/${id}`;
  console.log(`\n  "${chat.title}" is open in Reverlo, with its whole history.\n\n  ${url}\n\n  On your phone, open Reverlo: it's in the list. Close this terminal chat so only one place writes to it.\n`);
  if (!flag("--no-open")) open(`http://127.0.0.1:${port}/?s=${id}#token=${accessToken()}`);
}

if (sub === "autostart") {
  const want = args[0];
  if (want !== "on" && want !== "off") {
    console.log(`\n  Start with your computer: ${autostartOn() ? "on" : "off"}. Use reverlo autostart on, or off.\n`);
  } else {
    try {
      const file = setAutostart(want === "on");
      console.log(want === "on" ? `\n  Reverlo will start in the background when you log in.\n  (${file})\n` : "\n  Reverlo won't start on its own anymore.\n");
    } catch (e) {
      console.error(`\n  ${e instanceof Error ? e.message : e}\n`);
      process.exit(1);
    }
  }
} else if (sub === "code" || sub === "handoff" || sub === "sync") {
  (sub === "code" ? code() : sub === "sync" ? syncCmd() : handoffCmd()).catch((e) => {
    console.error(`\n  ${e instanceof Error ? e.message : e}\n`);
    process.exit(1);
  });
} else {
  // A port you asked for is used or reported; the default moves up a few ports when it's taken.
  const chosen = value("--port") ?? process.env.KUVEND_PORT;
  const port = Number(chosen ?? 4777);
  const folderArg = sub ? undefined : args.find((a, i) => !a.startsWith("--") && args[i - 1] !== "--port");
  const project = folderArg ? path.resolve(folderArg) : undefined;
  if (project && !fs.existsSync(project)) {
    console.error(`No such folder: ${project}`);
    process.exit(1);
  }
  const serve = sub === "serve";

  // One Reverlo per computer. A second `npx https://reverlo.pages.dev/reverlo.tgz` used to move to the next free port, and a phone's
  // home-screen app keeps its key per address (host and port), so it lost its sign-in. Open the running one.
  // running.json can be stale (the last copy that started may be gone), so also try the usual port, and only
  // count a Reverlo that accepts this install's key.
  const alreadyRunning = async (): Promise<number | null> => {
    const ports = [...new Set([readRunning()?.port, port].filter((p): p is number => typeof p === "number"))];
    for (const p of ports) {
      const res = await fetch(`http://127.0.0.1:${p}/api/state`, { headers: { "x-kuvend-token": accessToken() }, signal: AbortSignal.timeout(3000) }).catch(() => null);
      if (res?.ok) return p;
    }
    return null;
  };

  const listen = (at: number, triesLeft: number) => {
    const server = createServer(at);
    server.once("error", (e: NodeJS.ErrnoException) => {
      if (e.code === "EADDRINUSE" && !chosen && triesLeft > 0) return listen(at + 1, triesLeft - 1);
      console.error(e.code === "EADDRINUSE" ? `Port ${at} is busy. Close the program using it, or start Reverlo with --port ${at + 1}.` : e.message);
      process.exit(1);
    });
    server.listen(at, "127.0.0.1", async () => {
      writeRunning(at);
      const url = `http://127.0.0.1:${at}/${project ? `?project=${encodeURIComponent(project)}` : ""}#token=${accessToken()}`;
      const moved = at !== port ? `  (Port ${port} was busy, so Reverlo is on ${at}. A paired phone needs port ${port}: free it and restart.)\n\n` : "";
      // Phone access you left on comes back on; a server always has it on.
      const route = serve ? ((value("--route") as "auto" | "tailscale" | "tunnel" | undefined) ?? keptRoute() ?? "auto") : keptRoute();
      let remoteLine = "";
      if (route) {
        try {
          const st = await startRemote(at, requestHandler(), route, { awake: !serve });
          remoteLine = `  Remote access is on: ${st.url}\n${serve ? "  Pair a phone or your laptop: reverlo code\n" : ""}\n`;
        } catch (e) {
          remoteLine = `  Remote access couldn't start: ${e instanceof Error ? e.message : e}\n\n`;
        }
      }
      // A laptop keeps copies of its chats on its connected server, so the server can take over.
      if (!serve) {
        startMirroring(at, requestHandler());
        startConfigSync();
      }
      if (serve) console.log(`\n  Reverlo is serving.\n\n${moved}${remoteLine}  Keep it running (a systemd service does that for you; see the README).\n`);
      else console.log(`\n  Reverlo is running.\n\n${moved}  ${url}\n\n${remoteLine}  Keep this window open. Ctrl+C stops it.\n`);
      if (!serve && !flag("--no-open")) open(url);
    });
  };
  (async () => {
    const running = serve || chosen ? null : await alreadyRunning();
    if (running === null) return listen(port, 10);
    const url = `http://127.0.0.1:${running}/${project ? `?project=${encodeURIComponent(project)}` : ""}#token=${accessToken()}`;
    console.log(`\n  Reverlo is already running on this computer.\n\n  ${url}\n`);
    if (!flag("--no-open")) open(url);
    process.exit(0);
  })();

  const quit = () => {
    stopAll();
    stopRemote(false); // closes the route and lets the computer sleep; it comes back on next start
    process.exit(0);
  };
  process.on("SIGINT", quit);
  process.on("SIGTERM", quit);
}
