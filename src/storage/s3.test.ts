// @vitest-environment node
import { GetObjectCommand, HeadObjectCommand, PutObjectCommand, type S3Client } from "@aws-sdk/client-s3";
import { describe, expect, it } from "vitest";
import { S3Storage, s3Settings } from "./s3";

const settings = { endpoint: "http://garage:3900", bucket: "b", accessKeyId: "k", secretAccessKey: "s", region: "garage" };

/** A stand-in for Garage's S3 API holding objects in memory. */
function fakeGarage() {
  const objects = new Map<string, { body: Buffer; type?: string }>();
  const missing = Object.assign(new Error("missing"), { name: "NoSuchKey", $metadata: { httpStatusCode: 404 } });
  const send = async (cmd: unknown) => {
    if (cmd instanceof PutObjectCommand) {
      objects.set(`${cmd.input.Bucket}/${cmd.input.Key}`, { body: cmd.input.Body as Buffer, type: cmd.input.ContentType });
      return {};
    }
    if (cmd instanceof GetObjectCommand || cmd instanceof HeadObjectCommand) {
      const o = objects.get(`${cmd.input.Bucket}/${cmd.input.Key}`);
      if (!o) throw missing;
      return { ContentType: o.type, Body: { transformToByteArray: async () => new Uint8Array(o.body) } };
    }
    throw new Error("unexpected command");
  };
  return { send } as unknown as S3Client;
}

describe("Garage storage", () => {
  it("reads Kilter's GARAGE_* variables, or the S3 aliases", () => {
    expect(s3Settings({})).toBeUndefined();
    expect(
      s3Settings({ GARAGE_ENDPOINT: "http://g:3900", GARAGE_BUCKET: "kilter", GARAGE_ACCESS_KEY: "a", GARAGE_SECRET_KEY: "b" }),
    ).toMatchObject({ endpoint: "http://g:3900", bucket: "kilter", region: "garage" });
    expect(
      s3Settings({ S3_ENDPOINT: "http://s3", AWS_S3_BUCKET: "x", AWS_ACCESS_KEY_ID: "a", AWS_SECRET_ACCESS_KEY: "b", AWS_REGION: "r" }),
    ).toMatchObject({ bucket: "x", region: "r" });
  });

  it("stores an image and gives back the same bytes and type", async () => {
    const s = new S3Storage(settings, fakeGarage());
    await s.put("projects/p/shot.png", Buffer.from("png-bytes"), "image/png");
    expect(await s.exists("projects/p/shot.png")).toBe(true);
    expect(await s.get("projects/p/shot.png")).toEqual({ bytes: Buffer.from("png-bytes"), contentType: "image/png" });
  });

  it("treats a missing object as absent, and refuses unsafe keys", async () => {
    const s = new S3Storage(settings, fakeGarage());
    expect(await s.get("nope.png")).toBeUndefined();
    expect(await s.exists("nope.png")).toBe(false);
    await expect(s.put("../etc/passwd", Buffer.from(""), "text/plain")).rejects.toThrow(/bad storage key/);
  });
});
