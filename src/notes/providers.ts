import { execFile } from "node:child_process";
import type { NoteInput } from "./template";

export type NoteRequest = NoteInput & {
  key: string;
  files: string[];
  problem?: string;
};
export type NoteProvider = {
  name: "model" | "claude-cli";
  available(): Promise<boolean>;
  write(batch: NoteRequest[]): Promise<Map<string, string>>;
};

export const PROMPT = `You write release notes for a client who is not a developer.
For each change below, write what shipped in two or three short sentences of plain English:
what a person using the product can now do or will notice, and why it matters. If nothing
visible changed, say so plainly ("Behind the scenes, ..."). Never use code words: no file names,
paths, function or variable names, PR or issue numbers, backticks, or developer jargon
(no "PR", "repo", "commit", "merge", "refactor", "endpoint", "schema", "migration", "RLS", "e2e").
Answer with JSON only: an array of {"key": string, "note": string}, one per change, same keys.`;

export function batchText(batch: NoteRequest[]): string {
  return JSON.stringify(
    batch.map((b) => ({
      key: b.key,
      kind: b.kind,
      title: b.title,
      description: b.body.replace(/!\[[^\]]*\]\([^)]*\)/g, "").slice(0, 2500),
      linkedIssues: b.linkedIssues.map((i) => i.title),
      ...(b.problem ? { yourLastNoteWasRejectedBecause: b.problem } : {}),
      someFiles: b.files.slice(0, 12),
    })),
  );
}

export function parseNotes(text: string): Map<string, string> {
  const start = text.indexOf("[");
  const end = text.lastIndexOf("]");
  const out = new Map<string, string>();
  if (start < 0 || end < start) return out;
  try {
    const arr = JSON.parse(text.slice(start, end + 1)) as {
      key?: string;
      note?: string;
    }[];
    for (const r of arr) if (r.key && r.note) out.set(r.key, r.note.trim());
  } catch {
    // Unparseable answer: the caller falls back to the next provider.
  }
  return out;
}

/** A model through Bifrost (OpenAI-compatible), when BIFROST_URL and BIFROST_API_KEY are set. */
export const bifrost: NoteProvider = {
  name: "model",
  async available() {
    return Boolean(process.env.BIFROST_URL && process.env.BIFROST_API_KEY);
  },
  async write(batch) {
    const res = await fetch(
      `${process.env.BIFROST_URL?.replace(/\/$/, "")}/v1/chat/completions`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${process.env.BIFROST_API_KEY}`,
        },
        body: JSON.stringify({
          model: process.env.BIFROST_MODEL ?? "anthropic/claude-sonnet-5-5",
          messages: [
            { role: "system", content: PROMPT },
            { role: "user", content: batchText(batch) },
          ],
        }),
      },
    );
    if (!res.ok) throw new Error(`Bifrost ${res.status}`);
    const json = (await res.json()) as {
      choices?: { message?: { content?: string } }[];
    };
    return parseNotes(json.choices?.[0]?.message?.content ?? "");
  },
};

function run(
  cmd: string,
  args: string[],
  input: string,
  timeoutMs: number,
): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = execFile(
      cmd,
      args,
      { timeout: timeoutMs, maxBuffer: 8 * 1024 * 1024 },
      (err, stdout) => (err ? reject(err) : resolve(stdout)),
    );
    child.stdin?.end(input);
  });
}

/** The `claude -p` command on the build machine. */
export const claudeCli: NoteProvider = {
  name: "claude-cli",
  async available() {
    if (process.env.SHOWROOM_NO_CLAUDE_CLI) return false;
    try {
      await run("claude", ["--version"], "", 10_000);
      return true;
    } catch {
      return false;
    }
  },
  async write(batch) {
    const out = await run(
      "claude",
      ["-p", "--output-format", "text"],
      `${PROMPT}\n\nChanges:\n${batchText(batch)}`,
      240_000,
    );
    return parseNotes(out);
  },
};
