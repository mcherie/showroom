import { createHash } from "node:crypto";
import { mapLimit } from "@/collector/github";
import type { Adapter } from "@/collector/types";
import { getStorage } from "@/storage";
import { imageInfo, rejectImage } from "./image";
import { type EvidenceItem, saveEvidence } from "./save";

export type BodyImage = {
  src: string;
  alt: string;
  phase?: "before" | "after";
};

const MAX_PER_CHANGE = 12;

/** Images in a PR description, in order, with before/after read from alt text or the table column. */
export function imagesInBody(html: string): BodyImage[] {
  const out: BodyImage[] = [];
  const seen = new Set<string>();
  // Table columns headed Before / After
  const tables = [...html.matchAll(/<table[\s\S]*?<\/table>/gi)].map(
    (m) => m[0],
  );
  const columnPhase = new Map<string, "before" | "after">();
  for (const t of tables) {
    const heads = [...t.matchAll(/<th[^>]*>([\s\S]*?)<\/th>/gi)].map(
      (m) =>
        m[1]
          ?.replace(/<[^>]+>/g, "")
          .trim()
          .toLowerCase() ?? "",
    );
    for (const row of t.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)) {
      const cells = [
        ...(row[1] ?? "").matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi),
      ].map((m) => m[1] ?? "");
      cells.forEach((cell, i) => {
        const h = heads[i] ?? "";
        const phase = /before/.test(h)
          ? "before"
          : /after/.test(h)
            ? "after"
            : undefined;
        if (!phase) return;
        for (const img of cell.matchAll(/<img[^>]*src="([^"]+)"/gi))
          columnPhase.set(img[1] ?? "", phase);
      });
    }
  }
  for (const m of html.matchAll(/<img\b[^>]*>/gi)) {
    const tag = m[0];
    const src = decode(tag.match(/\bsrc="([^"]+)"/i)?.[1] ?? "");
    if (
      !src ||
      seen.has(src) ||
      /badge|shields\.io|avatars\.githubusercontent|\.svg(\?|$)/i.test(src)
    )
      continue;
    seen.add(src);
    const alt = decode(tag.match(/\balt="([^"]*)"/i)?.[1] ?? "").trim();
    const phase =
      columnPhase.get(src) ??
      (/\bbefore\b/i.test(alt)
        ? "before"
        : /\bafter\b/i.test(alt)
          ? "after"
          : undefined);
    out.push({ src, alt, phase });
  }
  return out;
}

function decode(s: string) {
  return s
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">");
}

/** Reuse the screenshots a PR already carries: download, check, store. */
export const prScreenshots: Adapter = {
  name: "pr-screenshots",
  label: "Screenshots in PR descriptions",
  phase: "enrich",
  async run(ctx) {
    const storage = await getStorage();
    let changesWith = 0;
    let stored = 0;
    const rejected: { change: string; src: string; why: string }[] = [];
    await mapLimit([...ctx.saved.values()], 4, async (row) => {
      const imgs = imagesInBody(row.meta.bodyHtml ?? "").slice(
        0,
        MAX_PER_CHANGE,
      );
      const items: EvidenceItem[] = [];
      for (const [i, img] of imgs.entries()) {
        const id = createHash("sha256")
          .update(img.src.replace(/\?.*$/, ""))
          .digest("hex")
          .slice(0, 16);
        const base = `projects/${ctx.project.slug}/${row.sourceKey.replace(":", "-")}/pr-${id}`;
        let storageKey: string | undefined;
        let info: ReturnType<typeof imageInfo>;
        for (const ext of ["png", "jpeg", "gif", "webp"]) {
          if (await storage.exists(`${base}.${ext}`)) {
            storageKey = `${base}.${ext}`;
            const got = await storage.get(storageKey);
            info = got ? imageInfo(got.bytes) : undefined;
            break;
          }
        }
        if (!storageKey) {
          const got = await ctx.gh.download(img.src);
          if (!got) {
            rejected.push({
              change: row.sourceKey,
              src: img.src,
              why: "could not download",
            });
            continue;
          }
          const why = rejectImage(got.bytes);
          if (why) {
            rejected.push({ change: row.sourceKey, src: img.src, why });
            continue;
          }
          info = imageInfo(got.bytes);
          storageKey = `${base}.${info?.type}`;
          await storage.put(storageKey, got.bytes, `image/${info?.type}`);
          stored++;
        }
        items.push({
          key: `pr-img:${id}`,
          type: "screenshot",
          label: img.alt || `Screenshot ${i + 1} from the PR`,
          storageKey,
          url: img.src,
          origin: "pr-body",
          phase: img.phase ?? null,
          width: info?.width,
          height: info?.height,
          position: i,
        });
      }
      if (items.length) changesWith++;
      await saveEvidence(ctx.db, row.id, "pr-img:", items);
    });
    return {
      adapter: "pr-screenshots",
      status: rejected.length ? "partial" : "ok",
      found: changesWith,
      summary: `${changesWith} changes carry screenshots in their PR description (${stored} new images stored in ${storage.name})`,
      gaps: rejected.length
        ? [
            {
              what: `${rejected.length} images not stored`,
              why: [...new Set(rejected.map((r) => r.why))].join("; "),
              fix: "Kept the rest; the change shows what was stored",
            },
          ]
        : [],
      details: { rejected },
    };
  },
};
