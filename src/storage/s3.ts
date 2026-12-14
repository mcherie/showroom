import {
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { type Storage, safeKey } from "./index";

type Env = Record<string, string | undefined>;

/** The bucket and client settings Kilter's Garage provides (GARAGE_* or the S3/AWS aliases). */
export function s3Settings(env: Env = process.env) {
  const endpoint = env.GARAGE_ENDPOINT ?? env.S3_ENDPOINT;
  const bucket = env.GARAGE_BUCKET ?? env.AWS_S3_BUCKET ?? env.S3_BUCKET;
  const accessKeyId = env.GARAGE_ACCESS_KEY ?? env.AWS_ACCESS_KEY_ID;
  const secretAccessKey = env.GARAGE_SECRET_KEY ?? env.AWS_SECRET_ACCESS_KEY;
  if (!endpoint || !bucket || !accessKeyId || !secretAccessKey)
    return undefined;
  return {
    endpoint,
    bucket,
    accessKeyId,
    secretAccessKey,
    region: env.GARAGE_REGION ?? env.AWS_REGION ?? "garage",
  };
}

/** Garage through its S3 interface (path-style; Garage serves no virtual-host buckets). */
export class S3Storage implements Storage {
  readonly name = "Garage";
  private readonly client: S3Client;
  private readonly bucket: string;

  constructor(settings = s3Settings(), client?: S3Client) {
    if (!settings)
      throw new Error(
        "Garage is not configured (GARAGE_ENDPOINT, GARAGE_BUCKET and keys)",
      );
    this.bucket = settings.bucket;
    this.client =
      client ??
      new S3Client({
        endpoint: settings.endpoint,
        region: settings.region,
        forcePathStyle: true,
        credentials: {
          accessKeyId: settings.accessKeyId,
          secretAccessKey: settings.secretAccessKey,
        },
      });
  }

  async put(key: string, bytes: Buffer, contentType: string) {
    await this.client.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: safeKey(key),
        Body: bytes,
        ContentType: contentType,
      }),
    );
  }

  async get(key: string) {
    try {
      const res = await this.client.send(
        new GetObjectCommand({ Bucket: this.bucket, Key: safeKey(key) }),
      );
      if (!res.Body) return undefined;
      return {
        bytes: Buffer.from(await res.Body.transformToByteArray()),
        contentType: res.ContentType ?? "application/octet-stream",
      };
    } catch (e) {
      if (notFound(e)) return undefined;
      throw e;
    }
  }

  async exists(key: string) {
    try {
      await this.client.send(
        new HeadObjectCommand({ Bucket: this.bucket, Key: safeKey(key) }),
      );
      return true;
    } catch (e) {
      if (notFound(e)) return false;
      throw e;
    }
  }
}

function notFound(e: unknown) {
  const err = e as { name?: string; $metadata?: { httpStatusCode?: number } };
  return (
    err?.name === "NoSuchKey" ||
    err?.name === "NotFound" ||
    err?.$metadata?.httpStatusCode === 404
  );
}
