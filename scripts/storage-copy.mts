/**
 * Copy every stored evidence image from local disk (.data/files or STORAGE_DIR) into Garage.
 * Skips images already there. Run with Garage's settings in the environment, e.g.
 *   set -a; source <(kilter env); set +a; pnpm tsx scripts/storage-copy.mts
 */
import { isNotNull } from "drizzle-orm";
import { getDb } from "../src/db";
import { evidence } from "../src/db/schema";
import { LocalDiskStorage } from "../src/storage";
import { S3Storage, s3Settings } from "../src/storage/s3";

const settings = s3Settings();
if (!settings)
  throw new Error("Garage settings missing: source `kilter env` first");
const disk = new LocalDiskStorage();
const garage = new S3Storage(settings);
const rows = await getDb()
  .selectDistinct({ key: evidence.storageKey })
  .from(evidence)
  .where(isNotNull(evidence.storageKey));
let copied = 0;
let present = 0;
const missing: string[] = [];
for (const { key } of rows) {
  if (!key) continue;
  if (await garage.exists(key)) {
    present++;
    continue;
  }
  const file = await disk.get(key);
  if (!file) {
    missing.push(key);
    continue;
  }
  await garage.put(key, file.bytes, file.contentType);
  copied++;
}
console.log(
  `${rows.length} stored images: ${copied} copied to Garage, ${present} already there, ${missing.length} not on local disk`,
);
for (const k of missing) console.log(`  missing locally: ${k}`);
process.exit(0);
