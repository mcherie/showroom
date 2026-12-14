import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";

/** Where Showroom keeps image files. One interface: local disk now, Garage (S3) when configured. */
export interface Storage {
  readonly name: string;
  put(key: string, bytes: Buffer, contentType: string): Promise<void>;
  get(key: string): Promise<{ bytes: Buffer; contentType: string } | undefined>;
  exists(key: string): Promise<boolean>;
}

const TYPES: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
};

export function safeKey(key: string): string {
  if (!/^[\w./-]+$/.test(key) || key.includes("..") || key.startsWith("/"))
    throw new Error(`bad storage key: ${key}`);
  return key;
}

export class LocalDiskStorage implements Storage {
  readonly name = "local disk";
  constructor(
    private readonly root = resolve(process.env.STORAGE_DIR ?? ".data/files"),
  ) {}
  private path(key: string) {
    return join(this.root, safeKey(key));
  }
  async put(key: string, bytes: Buffer) {
    const p = this.path(key);
    await mkdir(dirname(p), { recursive: true });
    await writeFile(p, bytes);
  }
  async get(key: string) {
    try {
      const bytes = await readFile(this.path(key));
      return {
        bytes,
        contentType:
          TYPES[key.split(".").pop() ?? ""] ?? "application/octet-stream",
      };
    } catch {
      return undefined;
    }
  }
  async exists(key: string) {
    try {
      await stat(this.path(key));
      return true;
    } catch {
      return false;
    }
  }
}

let cached: Storage | undefined;

export async function getStorage(): Promise<Storage> {
  if (cached) return cached;
  const { s3Settings, S3Storage } = await import("./s3");
  const settings =
    process.env.SHOWROOM_STORAGE === "disk" ? undefined : s3Settings();
  if (settings) {
    cached = new S3Storage(settings);
  } else {
    cached = new LocalDiskStorage();
  }
  return cached;
}

/** For tests. */
export function setStorage(s: Storage | undefined) {
  cached = s;
}

export class MemoryStorage implements Storage {
  readonly name = "memory";
  files = new Map<string, { bytes: Buffer; contentType: string }>();
  async put(key: string, bytes: Buffer, contentType: string) {
    this.files.set(safeKey(key), { bytes, contentType });
  }
  async get(key: string) {
    return this.files.get(key);
  }
  async exists(key: string) {
    return this.files.has(key);
  }
}
