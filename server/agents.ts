import type { ChildProcess } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { chatFile } from "./chats.js";
import { killTree, run, start } from "./proc.js";
import type { AgentId, Item, Mode, Usage } from "./store.js";

// One turn of a coding agent CLI you already have installed and signed in to. Reverlo never sees your
// login: it runs each CLI as you would in a terminal and reads its JSON event stream, so every skill,
// MCP server, hook and setting is the CLI's own.
//   Claude Code: claude -p --output-format stream-json --verbose --include-partial-messages [--resume id]
//   Codex:       codex exec --json [resume id] -   (the prompt comes on stdin)
//   Gemini CLI:  gemini --output-format stream-json --approval-mode plan|auto_edit|yolo [-m model] [--resume id]   (prompt on stdin)
//                or agy --input-format stream-json --output-format stream-json --mode plan|accept-edits|auto [--model model] [--conversation id]
//   OpenCode:    opencode run --format json --agent build|plan -m <model> [--session id]   (prompt on stdin)

export type AgentEvent =
  | { t: "delta"; text: string } // streaming text, appended to the open message
  | { t: "item"; item: Item } // a finished piece: text, tool call, error, denied permissions
  | { t: "tool_done"; id: string; ok: boolean; output?: string }
  | { t: "session"; id: string }
  | { t: "usage"; usage: Usage };

// OpenCode's free DeepSeek V4.1 Flash: what Lind uses, and what OpenCode runs unless another model is picked.
export const OPENCODE_MODEL = "opencode/deepseek-v4.1-flash-free";

export type TurnOptions = {
  agent: AgentId;
  cwd: string;
  prompt: string;
  mode: Mode;
  model?: string;
  resume?: string;
  allow?: string[]; // tools the user allowed after a denial, e.g. Bash(npm test)
  onEvent: (e: AgentEvent) => void;
};

export type TurnHandle = { done: Promise<{ ok: boolean; costUsd?: number; error?: string }>; stop: () => void };

export const clip = (v: unknown, n = 200) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, n);
export const clipBlock = (v: unknown, n = 4000) => {
  const s = typeof v === "string" ? v : Array.isArray(v) ? v.map((x) => (typeof x?.text === "string" ? x.text : "")).join("\n") : JSON.stringify(v ?? "");
  return s.length > n ? `${s.slice(0, n)}\n…` : s;
};

// What a tool call is about, in one line: the command, the file, the search.
export function toolDetail(input: Record<string, unknown> | undefined): string {
  const i = input ?? {};
  return clip(i.command ?? i.CommandLine ?? i.file_path ?? i.Path ?? i.path ?? i.pattern ?? i.url ?? i.query ?? i.description ?? i.prompt ?? "");
}

// The exact permission rule that would have let a denied call through, for "Allow and continue".
function allowRule(name: string, input: Record<string, unknown> | undefined): string {
  if (name === "Bash" && typeof input?.command === "string") return `Bash(${input.command.slice(0, 300)})`;
  return name;
}

const CLAUDE_MODE: Record<Mode, string> = { plan: "plan", edit: "acceptEdits", full: "bypassPermissions" };
const CODEX_MODE: Record<Mode, string[]> = {
  plan: ["-s", "read-only"],
  edit: ["-s", "workspace-write"],
  full: ["--dangerously-bypass-approvals-and-sandbox"],
};
const GEMINI_MODE: Record<Mode, string> = { plan: "plan", edit: "auto_edit", full: "yolo" };
const AGY_MODE: Record<Mode, string[]> = {
  plan: ["--mode", "plan"],
  edit: ["--mode", "accept-edits"],
  full: ["--mode", "auto", "--dangerously-skip-permissions"],
};
export type GeminiBackend = "gemini" | "agy";
let geminiBackend: GeminiBackend = "gemini";

function claudeArgs(o: TurnOptions) {
  const args = ["-p", "--output-format", "stream-json", "--verbose", "--include-partial-messages", "--permission-mode", CLAUDE_MODE[o.mode]];
  if (o.resume) args.push("--resume", o.resume);
  if (o.model) args.push("--model", o.model);
  if (o.allow?.length) args.push("--allowedTools", ...o.allow);
  return args;
}

function codexArgs(o: TurnOptions) {
  // `codex exec resume` doesn't take -s, only the setting behind it.
  const [flag, sandbox] = CODEX_MODE[o.mode];
  const mode = o.resume && flag === "-s" ? ["-c", `sandbox_mode=${sandbox}`] : CODEX_MODE[o.mode];
  const flags = ["--json", "--skip-git-repo-check", ...mode, ...(o.model ? ["-m", o.model] : [])];
  return o.resume ? ["exec", "resume", ...flags, o.resume, "-"] : ["exec", ...flags, "-"];
}

function geminiArgs(o: TurnOptions) {
  const args = ["--output-format", "stream-json", "--approval-mode", GEMINI_MODE[o.mode]];
  if (o.model) args.push("-m", o.model);
  if (o.resume) args.push("--resume", o.resume);
  return args;
}

function agyArgs(o: TurnOptions) {
  const args = ["--input-format", "stream-json", "--output-format", "stream-json", ...AGY_MODE[o.mode]];
  if (o.model) args.push("--model", o.model);
  if (o.resume) args.push("--conversation", o.resume);
  return args;
}

// OpenCode's own agents: "plan" reads and plans, "build" edits. Its permission rules come from its config.
function opencodeArgs(o: TurnOptions) {
  const args = ["run", "--format", "json", "--agent", o.mode === "plan" ? "plan" : "build", "-m", o.model || OPENCODE_MODEL];
  if (o.resume) args.push("--session", o.resume);
  return args;
}

const ARGS_FOR: Record<AgentId, (o: TurnOptions) => string[]> = { claude: claudeArgs, codex: codexArgs, gemini: geminiArgs, opencode: opencodeArgs };

// The command for one turn. Every prompt goes on stdin, so long prompts never hit a command-line limit.
export function agentArgs(o: TurnOptions, backend: GeminiBackend = "gemini"): { cmd: string; args: string[]; stdin: string } {
  // Codex's /review is its own reviewer (`codex exec review`): the uncommitted changes, or what the flags say.
  const review = o.agent === "codex" ? o.prompt.trim().match(/^\/review(?:\s+([\s\S]*))?$/) : null;
  if (review) {
    const rest = (review[1] ?? "").trim();
    const target = rest.startsWith("--") ? rest.split(/\s+/) : ["--uncommitted", ...(rest ? [rest] : [])];
    return { cmd: "codex", args: ["exec", "--json", "--skip-git-repo-check", ...CODEX_MODE[o.mode], ...(o.model ? ["-m", o.model] : []), "review", ...target], stdin: "" };
  }
  if (o.agent === "gemini" && backend === "agy") {
    return { cmd: "agy", args: agyArgs(o), stdin: `${JSON.stringify({ event: "user", message: { content: o.prompt } })}\n` };
  }
  return { cmd: o.agent, args: ARGS_FOR[o.agent](o), stdin: o.prompt };
}

const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : 0);

// Codex's session file has a token count after every model call: the last one is how full the context is.
export function codexUsage(rollout: string): Usage | null {
  let last: any = null;
  for (const line of rollout.split("\n")) {
    if (!line.includes('"token_count"')) continue;
    try {
      const info = JSON.parse(line)?.payload?.info;
      if (info?.last_token_usage) last = info;
    } catch {
      /* a partial line */
    }
  }
  if (!last) return null;
  const u = last.last_token_usage;
  const cacheRead = num(u.cached_input_tokens);
  return { context: num(u.input_tokens), window: typeof last.model_context_window === "number" ? last.model_context_window : null, cacheRead, cacheWrite: num(u.cache_write_input_tokens), fresh: Math.max(0, num(u.input_tokens) - cacheRead), output: num(u.output_tokens), ttlSec: null };
}

// CLI errors often arrive as a JSON blob; say what went wrong and what to do about it.
export function explain(raw: string): string {
  let msg = raw;
  try {
    const j = JSON.parse(raw);
    msg = j?.error?.message ?? j?.message ?? raw;
  } catch {
    /* plain text already */
  }
  const model = msg.match(/['`"]([\w.-]+)['`"] model is not supported/i)?.[1];
  if (model) return `Your Codex settings pick the model "${model}", which your ChatGPT sign-in can't use. Choose another model for Codex in Reverlo (the model box next to the agent), or change "model" in ~/.codex/config.toml.`;
  if (/not logged in|unauthorized|401|login|invalid api key/i.test(msg)) return `The agent isn't signed in on the computer Reverlo runs on. Open a terminal there and run its login once (claude, then /login; codex login --device-auth; or gemini), then try again.`;
  if (/rate limit|usage limit|quota|429|out of credits/i.test(msg)) return `You've hit this agent's usage limit for now (${clip(msg, 160)}). Wait for it to reset, or switch to another agent.`;
  return clip(msg, 600);
}

// ---------- parsers: one JSON line in, events out ----------

type Parser = { line: (e: any) => void; result: () => { ok: boolean; costUsd?: number; error?: string } | null };

// Every slash command Claude Code said it accepts on its last start (built-ins like /goal included).
export let claudeSlash: string[] = [];

export function claudeParser(emit: (e: AgentEvent) => void): Parser {
  let final: { ok: boolean; costUsd?: number; error?: string } | null = null;
  let compacted: number | null = null;
  return {
    result: () => final,
    line: (e) => {
      if (e?.session_id && e.type === "system" && e.subtype === "init") emit({ t: "session", id: e.session_id });
      if (e?.type === "system" && e.subtype === "init" && Array.isArray(e.slash_commands)) claudeSlash = e.slash_commands.filter((c: unknown): c is string => typeof c === "string");
      if (e?.type === "system" && e.subtype === "compact_boundary" && typeof e.compact_metadata?.post_tokens === "number") compacted = e.compact_metadata.post_tokens;
      if (e?.type === "stream_event" && e.event?.type === "content_block_delta" && e.event.delta?.type === "text_delta") emit({ t: "delta", text: e.event.delta.text ?? "" });
      if (e?.type === "assistant") {
        for (const c of e.message?.content ?? []) {
          if (c?.type === "text" && c.text?.trim()) emit({ t: "item", item: { kind: "text", text: c.text } });
          if (c?.type === "tool_use") emit({ t: "item", item: { kind: "tool", id: String(c.id ?? ""), name: String(c.name ?? "tool"), detail: toolDetail(c.input) } });
        }
      }
      if (e?.type === "user") {
        for (const c of e.message?.content ?? []) {
          if (c?.type === "tool_result") emit({ t: "tool_done", id: String(c.tool_use_id ?? ""), ok: !c.is_error, output: clipBlock(c.content) });
        }
      }
      if (e?.type === "result") {
        const denied = Array.isArray(e.permission_denials) ? e.permission_denials : [];
        if (denied.length) {
          const tools = denied.slice(0, 8).map((d: any) => ({ name: String(d?.tool_name ?? "tool"), detail: toolDetail(d?.tool_input), allow: allowRule(String(d?.tool_name ?? ""), d?.tool_input) }));
          emit({ t: "item", item: { kind: "denied", tools } });
        }
        const ok = !e.is_error && e.subtype === "success";
        final = { ok, costUsd: typeof e.total_cost_usd === "number" ? e.total_cost_usd : undefined, error: ok ? undefined : clip(e.result ?? e.subtype, 400) };
        const usage = claudeUsage(e);
        // A /compact turn makes no model call of its own: the context is what the compaction left.
        if (usage && compacted !== null && usage.context === 0) usage.context = compacted;
        if (usage) emit({ t: "usage", usage });
      }
    },
  };
}

// The result's last model call is the prompt as it stands now; modelUsage says the model's context window.
function claudeUsage(e: any): Usage | null {
  const u = Array.isArray(e?.usage?.iterations) && e.usage.iterations.length ? e.usage.iterations.at(-1) : e?.usage;
  if (!u) return null;
  const windows = Object.values(e.modelUsage ?? {}).map((m: any) => m?.contextWindow).filter((w): w is number => typeof w === "number");
  const cc = u.cache_creation ?? e.usage?.cache_creation ?? {};
  const ttlSec = num(cc.ephemeral_1h_input_tokens) > 0 ? 3600 : num(cc.ephemeral_5m_input_tokens) > 0 ? 300 : null;
  const fresh = num(u.input_tokens);
  const cacheRead = num(u.cache_read_input_tokens);
  const cacheWrite = num(u.cache_creation_input_tokens);
  return { context: fresh + cacheRead + cacheWrite, window: windows.length ? Math.max(...windows) : null, cacheRead, cacheWrite, fresh, output: num(u.output_tokens), ttlSec };
}

export function opencodeParser(emit: (e: AgentEvent) => void): Parser {
  let final: { ok: boolean; error?: string } | null = null;
  let session = "";
  return {
    result: () => final,
    line: (e) => {
      if (typeof e?.sessionID === "string" && e.sessionID && !session) emit({ t: "session", id: (session = e.sessionID) });
      const p = e?.part ?? {};
      if (e?.type === "text" && typeof p.text === "string" && p.text.trim()) emit({ t: "item", item: { kind: "text", text: p.text } });
      if (e?.type === "tool_use") {
        const id = String(p.callID ?? p.id ?? "");
        emit({ t: "item", item: { kind: "tool", id, name: String(p.tool ?? "tool"), detail: toolDetail(p.state?.input) } });
        const status = p.state?.status;
        if (status === "completed" || status === "error") emit({ t: "tool_done", id, ok: status === "completed", output: clipBlock(status === "error" ? p.state?.error ?? "" : p.state?.output ?? "") });
      }
      if (e?.type === "step_finish" && p.tokens) {
        const t = p.tokens;
        const cacheRead = num(t.cache?.read);
        const cacheWrite = num(t.cache?.write);
        emit({ t: "usage", usage: { context: num(t.input) + cacheRead + cacheWrite, window: null, cacheRead, cacheWrite, fresh: num(t.input), output: num(t.output), ttlSec: null } });
      }
      if (e?.type === "error") final = { ok: false, error: explain(String(e.error?.data?.message ?? e.error?.message ?? e.message ?? "OpenCode failed")) };
    },
  };
}

export function codexParser(emit: (e: AgentEvent) => void): Parser {
  let final: { ok: boolean; error?: string } | null = null;
  return {
    result: () => final,
    line: (e) => {
      if (e?.type === "thread.started" && e.thread_id) emit({ t: "session", id: e.thread_id });
      const it = e?.item ?? {};
      if (e?.type === "item.started" && it.type === "command_execution") emit({ t: "item", item: { kind: "tool", id: String(it.id ?? ""), name: "Shell", detail: clip(it.command) } });
      if (e?.type === "item.completed") {
        if (it.type === "agent_message" && it.text?.trim()) emit({ t: "item", item: { kind: "text", text: it.text } });
        else if (it.type === "command_execution") emit({ t: "tool_done", id: String(it.id ?? ""), ok: !it.exit_code, output: clipBlock(it.aggregated_output ?? "") });
        else if (it.type === "file_change") for (const c of it.changes ?? []) emit({ t: "item", item: { kind: "tool", id: `${it.id}:${c?.path}`, name: c?.kind === "add" ? "Create" : c?.kind === "delete" ? "Delete" : "Edit", detail: clip(c?.path), ok: true } });
        else if (it.type === "web_search") emit({ t: "item", item: { kind: "tool", id: String(it.id ?? ""), name: "Search", detail: clip(it.query), ok: true } });
        else if (it.type === "mcp_tool_call") emit({ t: "item", item: { kind: "tool", id: String(it.id ?? ""), name: `${it.server ?? "mcp"}.${it.tool ?? "tool"}`, detail: "", ok: it.status !== "failed" } });
        // Codex reports warnings (model metadata, skill budgets) as error items; only a failed turn is an error.
      }
      if (e?.type === "turn.completed") {
        final = { ok: true };
        // Summed over every model call in the turn, so not the context size: runTurn reads that from the session file.
        const u = e.usage;
        if (u) emit({ t: "usage", usage: { context: null, window: null, cacheRead: num(u.cached_input_tokens), cacheWrite: num(u.cache_write_input_tokens), fresh: Math.max(0, num(u.input_tokens) - num(u.cached_input_tokens)), output: num(u.output_tokens), ttlSec: null } });
      }
      if (e?.type === "turn.failed" || e?.type === "error") final = { ok: false, error: explain(String(e.error?.message ?? e.message ?? "Codex failed")) };
    },
  };
}

export function geminiParser(emit: (e: AgentEvent) => void): Parser {
  let final: { ok: boolean; costUsd?: number; error?: string } | null = null;
  let session = "";
  let pending = "";
  let emittedText = false;
  const seenTools = new Set<string>();
  const flush = () => {
    if (!pending.trim()) {
      pending = "";
      return;
    }
    emittedText = true;
    emit({ t: "item", item: { kind: "text", text: pending } });
    pending = "";
  };
  return {
    result: () => final,
    line: (e) => {
      // Antigravity CLI (`agy --output-format stream-json`) emits `{ event, ... }`.
      if (typeof e?.event === "string") {
        if (e.event === "init" && typeof e.conversation_id === "string" && e.conversation_id && !session) emit({ t: "session", id: (session = e.conversation_id) });
        if (e.event === "step_update" && e.step_update) {
          const su = e.step_update;
          if (su.step_type === "agent_response") {
            if (typeof su.text_delta === "string" && su.text_delta) {
              pending += su.text_delta;
              emit({ t: "delta", text: su.text_delta });
            }
            if (su.state === "DONE") flush();
          } else if (su.step_type === "tool") {
            flush();
            const id = String(su.step_index ?? "");
            const info = su.tool_info ?? {};
            if (!seenTools.has(id)) {
              seenTools.add(id);
              emit({ t: "item", item: { kind: "tool", id, name: String(info.name ?? su.tool_name ?? "tool"), detail: toolDetail(info.parameters) } });
            }
            if (su.state === "DONE") {
              const ok = !info.error;
              emit({ t: "tool_done", id, ok, output: clipBlock(ok ? (info.output ?? "") : (info.error?.message ?? info.output ?? "")) });
            }
          }
        }
        if (e.event === "result" && e.result) {
          flush();
          const r = e.result;
          const ok = r.status === "SUCCESS";
          if (ok && !emittedText && typeof r.response === "string" && r.response.trim()) emit({ t: "item", item: { kind: "text", text: r.response } });
          final = { ok, error: ok ? undefined : explain(String(r.error || r.status || "Gemini failed")) };
          const u = r.usage;
          if (u) {
            const fresh = num(u.input_tokens);
            const cacheRead = num(u.cache_read_tokens);
            const context = fresh + cacheRead;
            emit({ t: "usage", usage: { context: context || null, window: null, cacheRead, cacheWrite: 0, fresh, output: num(u.output_tokens), ttlSec: null } });
          }
        }
        return;
      }
      // Gemini CLI (`gemini --output-format stream-json`) emits `{ type, ... }`.
      if (e?.type === "init" && typeof e.session_id === "string" && e.session_id && !session) emit({ t: "session", id: (session = e.session_id) });
      if (e?.type === "message" && e.role === "assistant" && typeof e.content === "string") {
        if (e.delta) {
          pending += e.content;
          emit({ t: "delta", text: e.content });
        } else {
          pending = "";
          if (e.content.trim()) {
            emittedText = true;
            emit({ t: "item", item: { kind: "text", text: e.content } });
          }
        }
      }
      if (e?.type === "tool_use") {
        flush();
        emit({ t: "item", item: { kind: "tool", id: String(e.tool_id ?? e.id ?? ""), name: String(e.tool_name ?? e.name ?? "tool"), detail: toolDetail(e.parameters ?? e.input) } });
      }
      if (e?.type === "tool_result") {
        const ok = e.status !== "error" && !e.is_error;
        emit({ t: "tool_done", id: String(e.tool_id ?? e.id ?? ""), ok, output: clipBlock(ok ? (e.output ?? "") : (e.error?.message ?? e.output ?? "")) });
      }
      if (e?.type === "error" && e.severity !== "warning") final = { ok: false, error: explain(String(e.error?.message ?? e.message ?? "Gemini failed")) };
      if (e?.type === "result") {
        flush();
        const ok = e.status !== "error" && !e.is_error;
        final = {
          ok,
          costUsd: typeof e.stats?.total_cost_usd === "number" ? e.stats.total_cost_usd : undefined,
          error: ok ? undefined : explain(String(e.error?.message ?? e.message ?? "Gemini failed")),
        };
        const st = e.stats;
        if (st) {
          const input = num(st.input_tokens);
          const cacheRead = num(st.cached ?? st.cached_tokens ?? st.cache_read_input_tokens);
          emit({ t: "usage", usage: { context: input || null, window: null, cacheRead, cacheWrite: 0, fresh: Math.max(0, input - cacheRead), output: num(st.output_tokens), ttlSec: null } });
        }
      }
    },
  };
}

const PARSER_FOR: Record<AgentId, (emit: (e: AgentEvent) => void) => Parser> = { claude: claudeParser, codex: codexParser, gemini: geminiParser, opencode: opencodeParser };

// ---------- running a turn ----------

export function runTurn(o: TurnOptions): TurnHandle {
  // Tests set KUVEND_FAKE_AGENT to a script that plays the agent, so they never call a real model.
  const fake = process.env.KUVEND_FAKE_AGENT;
  let thread = o.resume ?? "";
  const onEvent = (e: AgentEvent) => {
    if (e.t === "session") thread = e.id;
    o.onEvent(e);
  };
  const parser = PARSER_FOR[o.agent](onEvent);
  let child: ChildProcess | undefined;
  let stopped = false;
  const done = new Promise<{ ok: boolean; costUsd?: number; error?: string }>((resolve) => {
    const launch = async () => {
      if (!fake && o.agent === "gemini") await detectAgents().catch(() => {});
      if (stopped) return resolve({ ok: false, error: "Stopped" });
      const real = agentArgs(o, fake ? "gemini" : geminiBackend);
      const cmd = fake ? process.execPath : real.cmd;
      const args = fake ? [fake, o.agent, ...real.args] : real.args;
      try {
        child = start(cmd, args, { cwd: o.cwd, env: { ...process.env, PWD: o.cwd, KUVEND: "1" }, stdio: ["pipe", "pipe", "pipe"] }); // OpenCode works in $PWD, not in cwd
      } catch (e) {
        resolve({ ok: false, error: `Couldn't start ${cmd}: ${e instanceof Error ? e.message : e}` });
        return;
      }
      let buf = "";
      let err = "";
      child.stdout?.on("data", (d: Buffer) => {
        buf += d.toString("utf8");
        let nl: number;
        while ((nl = buf.indexOf("\n")) >= 0) {
          const line = buf.slice(0, nl).trim();
          buf = buf.slice(nl + 1);
          if (!line.startsWith("{")) continue;
          try {
            parser.line(JSON.parse(line));
          } catch {
            /* a line that isn't JSON contributes nothing */
          }
        }
      });
      child.stderr?.on("data", (d: Buffer) => (err = (err + d.toString("utf8")).slice(-4000)));
      child.on("error", (e) => resolve({ ok: false, error: /ENOENT/.test(String(e)) ? `${cmd} isn't installed, or isn't on your PATH.` : String(e) }));
      child.on("close", (code) => {
        if (stopped) return resolve({ ok: false, error: "Stopped" });
        if (o.agent === "codex" && thread && !fake) {
          try {
            const file = chatFile("codex", thread);
            const usage = file ? codexUsage(fs.readFileSync(file, "utf8")) : null;
            if (usage) o.onEvent({ t: "usage", usage });
          } catch {
            /* the context meter just stays on the turn's totals */
          }
        }
        const r = parser.result();
        if (r) return resolve(r);
        resolve({ ok: code === 0, error: code === 0 ? undefined : explain(clip(err || `${cmd} exited with code ${code}`, 600)) });
      });
      child.stdin?.end(real.stdin);
    };
    void launch();
  });
  return {
    done,
    stop: () => {
      stopped = true;
      if (child) killTree(child);
    },
  };
}

// `agy models` prints `<slug>\t<Label>` lines; keep only concrete Gemini slugs in order.
export function agyModels(out: string): string[] {
  const seen = new Set<string>();
  const list: string[] = [];
  for (const line of out.split(/\r?\n/)) {
    const slug = line.trim().split(/\s+/)[0] ?? "";
    if (!/^gemini-[\w.-]+$/i.test(slug) || seen.has(slug)) continue;
    seen.add(slug);
    list.push(slug);
  }
  return list;
}

let agyList: { at: number; value: Promise<string[]> } | null = null;
function listAgy(): Promise<string[]> {
  if (!agyList || Date.now() - agyList.at > 10 * 60_000) {
    const value = run("agy", ["models"], { cwd: os.tmpdir(), timeoutMs: 20_000 }).then((r) => (r.ok ? agyModels(r.out) : []));
    const entry = { at: Date.now(), value };
    agyList = entry;
    void value.then((v) => {
      if (!v.length && agyList === entry) agyList = null;
    });
  }
  return agyList.value;
}

// `opencode models` prints one provider/model per line. The free ones (…-free, …:free) come first.
export function opencodeModels(out: string): string[] {
  const all = [...new Set(out.split(/\r?\n/).map((l) => l.trim()).filter((l) => /^[\w.-]+\/[\w.~:/-]+$/.test(l)))];
  const free = (m: string) => /[-:]free$/i.test(m);
  return [...all.filter(free), ...all.filter((m) => !free(m))];
}

// OpenCode's own list, asked for at most every ten minutes (it takes a few seconds), from a neutral
// folder so no project's config gets in the way.
let opencodeList: { at: number; value: Promise<string[]> } | null = null;
function listOpencode(): Promise<string[]> {
  if (!opencodeList || Date.now() - opencodeList.at > 10 * 60_000) {
    const value = run("opencode", ["models"], { cwd: os.tmpdir(), timeoutMs: 60_000 }).then((r) => (r.ok ? opencodeModels(r.out) : []));
    const entry = { at: Date.now(), value };
    opencodeList = entry;
    void value.then((v) => {
      if (!v.length && opencodeList === entry) opencodeList = null; // try again next time
    });
  }
  return opencodeList.value;
}

// Models to suggest in the model box. Codex keeps the list its account can use in models_cache.json;
// Claude Code takes short aliases; Gemini puts live `agy models` first and keeps every Gemini version
// selectable; OpenCode lists its own, free ones first.
export async function modelSuggestions(): Promise<Record<AgentId, string[]>> {
  const base = staticSuggestions();
  await Promise.race([detectAgents(), new Promise((r) => setTimeout(r, 8000).unref())]);
  const [oc, gm] = await Promise.all([
    Promise.race([listOpencode(), new Promise<string[]>((r) => setTimeout(() => r([]), 6000).unref())]),
    geminiBackend === "agy" ? Promise.race([listAgy(), new Promise<string[]>((r) => setTimeout(() => r([]), 6000).unref())]) : Promise.resolve([]),
  ]);
  const gemini = [...new Set([...gm, ...base.gemini])];
  return { ...base, ...(oc.length ? { opencode: oc } : {}), gemini };
}

export const GEMINI_MODELS = [
  "gemini-4-neon-xhigh",
  "gemini-4-neon-high",
  "gemini-4-neon-medium",
  "gemini-4-neon-low",
  "gemini-4-neon",
  "gemini-4-hydrogen-xhigh",
  "gemini-4-hydrogen-high",
  "gemini-4-hydrogen-medium",
  "gemini-4-hydrogen-low",
  "gemini-4-hydrogen",
  "gemini-4-carbon-high",
  "gemini-4-carbon-medium",
  "gemini-4-carbon-low",
  "gemini-4-carbon",
  "gemini-4-argon-high",
  "gemini-4-argon-medium",
  "gemini-4-argon-low",
  "gemini-4-argon",
  "gemini-pro-orchestrator-neon",
  "gemini-pro-orchestrator",
  "gemini-pro-orchestrator-argon",
  "gemini-3.8-flash-high",
  "gemini-3.8-flash-medium",
  "gemini-3.8-flash-low",
  "gemini-3.8-flash",
  "gemini-3.7-flash-high",
  "gemini-3.7-flash-medium",
  "gemini-3.7-flash-low",
  "gemini-3.7-flash",
  "gemini-3.6-flash-high",
  "gemini-3.6-flash-medium",
  "gemini-3.6-flash-low",
  "gemini-3.6-flash",
  "gemini-3.5-flash",
  "gemini-3.5-flash-lite",
  "gemini-3.1-pro-high",
  "gemini-3.1-pro-medium",
  "gemini-3.1-pro-preview",
  "gemini-3.1-flash-lite-preview",
  "gemini-3-pro-preview",
  "gemini-3-flash-preview",
  "gemini-2.5-pro",
  "gemini-2.5-flash",
  "gemini-2.5-flash-lite",
];

function staticSuggestions(): Record<AgentId, string[]> {
  let codex: string[] = [];
  try {
    const file = path.join(process.env.CODEX_HOME ?? path.join(os.homedir(), ".codex"), "models_cache.json");
    const raw = JSON.parse(fs.readFileSync(file, "utf8"));
    const list = Array.isArray(raw) ? raw : Array.isArray(raw?.models) ? raw.models : [];
    codex = list.filter((m: any) => typeof m?.slug === "string" && m.visibility !== "hide").map((m: any) => m.slug);
  } catch {
    /* no cache yet: Codex fills it on first run */
  }
  return {
    claude: ["claude-fable-5-2", "claude-opus-5-5", "claude-sonnet-5-5", "claude-haiku-5-5", "opus", "sonnet", "haiku"],
    codex,
    gemini: [...GEMINI_MODELS],
    opencode: [
      OPENCODE_MODEL,
      "opencode/deepseek-v4.1-flash",
      "opencode/deepseek-v4-pro",
      "openrouter/google/gemini-4-neon",
      "openrouter/google/gemini-4-hydrogen",
      "openrouter/google/gemini-4-carbon",
      "openrouter/google/gemini-4-argon",
      "openrouter/google/gemini-3.8-flash",
      "openrouter/google/gemini-3.7-flash",
      "openrouter/google/gemini-3.6-flash",
      "openrouter/google/gemini-3.5-flash",
      "openrouter/google/gemini-3.1-pro-preview",
      "openrouter/google/gemini-3-flash-preview",
    ],
  };
}

function geminiSignedIn(): boolean | undefined {
  if (process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY) return true;
  const dir = path.join(os.homedir(), ".gemini");
  if (
    fs.existsSync(path.join(dir, "oauth_creds.json")) ||
    fs.existsSync(path.join(dir, "google_accounts.json")) ||
    fs.existsSync(path.join(dir, "antigravity-cli", "settings.json")) ||
    fs.existsSync(path.join(dir, "antigravity-cli", "jetski_state.pbtxt"))
  ) return true;
  return undefined;
}

// Which agents are installed, their versions, and whether they're signed in here, for the launch screen.
// Checked once a minute at most: starting the CLIs takes a few seconds.
// signedIn: false = installed but not signed in on this computer; undefined = couldn't tell.
export type AgentInfo = { installed: boolean; version?: string; signedIn?: boolean };
let detected: { at: number; value: Promise<Record<AgentId, AgentInfo>> } | null = null;
export function detectAgents(): Promise<Record<AgentId, AgentInfo>> {
  if (!detected || Date.now() - detected.at > 60_000) detected = { at: Date.now(), value: detectNow() };
  return detected.value;
}

async function detectNow(): Promise<Record<AgentId, AgentInfo>> {
  const [c, x, g, a, o, ca, xa] = await Promise.all([
    run("claude", ["--version"], { timeoutMs: 20_000 }),
    run("codex", ["--version"], { timeoutMs: 20_000 }),
    run("gemini", ["--version"], { timeoutMs: 20_000 }),
    run("agy", ["--version"], { timeoutMs: 20_000 }),
    run("opencode", ["--version"], { timeoutMs: 20_000 }),
    run("claude", ["auth", "status"], { timeoutMs: 20_000 }),
    run("codex", ["login", "status"], { timeoutMs: 20_000 }),
  ]);
  geminiBackend = g.ok ? "gemini" : a.ok ? "agy" : "gemini";
  const v = (r: { ok: boolean; out: string }, signedIn?: boolean, prefix = ""): AgentInfo => ({
    installed: r.ok,
    version: r.ok ? `${prefix}${r.out.trim().split("\n")[0]}` : undefined,
    signedIn: r.ok ? signedIn : undefined,
  });
  let claudeIn: boolean | undefined;
  try {
    claudeIn = JSON.parse(ca.out)?.loggedIn === true;
  } catch {
    claudeIn = undefined;
  }
  const gemInfo = g.ok ? v(g, geminiSignedIn()) : v(a, geminiSignedIn(), "agy ");
  // OpenCode's free models need no sign-in.
  // `codex login status` answers on stderr.
  return { claude: v(c, claudeIn), codex: v(x, xa.ok ? /logged in/i.test(xa.out + xa.err) : undefined), gemini: gemInfo, opencode: v(o, true) };
}
