import { createClient, type RedisClientType } from "redis";

let redis: RedisClientType | null = null;

/**
 * Gets a singleton Redis client instance.
 * Creates and connects if not already connected.
 *
 * Usage:
 * ```typescript
 * const client = await getRedisClient();
 * await client.set('key', 'value');
 * ```
 */
export async function getRedisClient(): Promise<RedisClientType> {
  if (!redis) {
    const url = process.env.REDIS_URL;
    if (!url) {
      throw new Error("REDIS_URL environment variable is not set");
    }

    redis = createClient({ url });

    redis.on("error", (err) => {
      console.log("Redis Client Error:", err);
    });

    await redis.connect();
  }

  return redis;
}

/**
 * Disconnects the Redis client.
 * Call this when shutting down the application.
 */
export async function disconnectRedis(): Promise<void> {
  if (redis) {
    await redis.quit();
    redis = null;
  }
}
