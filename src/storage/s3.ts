import type { Storage } from "./index";

/** Garage through its S3 interface. Filled in at step 10. */
export class S3Storage implements Storage {
  readonly name = "garage";
  async put(): Promise<void> {
    throw new Error("S3 storage not configured yet");
  }
  async get() {
    return undefined;
  }
  async exists() {
    return false;
  }
}
