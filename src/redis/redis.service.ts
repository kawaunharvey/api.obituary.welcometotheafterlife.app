import { Injectable, Logger } from "@nestjs/common";
import { Redis } from "@upstash/redis";
import * as crypto from "crypto";

export interface CacheOptions {
  ttl?: number; // Time to live in seconds
  tags?: string[]; // Cache tags for invalidation
}

@Injectable()
export class RedisService {
  private readonly logger = new Logger(RedisService.name);
  private readonly redis: Redis;

  constructor() {
    this.redis = new Redis({
      url: process.env.UPSTASH_REDIS_REST_URL!,
      token: process.env.UPSTASH_REDIS_REST_TOKEN!,
    });
  }

  async get<T = unknown>(key: string): Promise<T | null> {
    try {
      return await this.redis.get<T>(key);
    } catch (error) {
      this.logger.error(`Error getting key ${key}:`, error);
      return null;
    }
  }

  async set<T = unknown>(
    key: string,
    value: T,
    options?: CacheOptions,
  ): Promise<"OK" | null> {
    try {
      let result: Promise<"OK" | null>;

      if (options?.ttl) {
        result = this.redis.set(key, value, { ex: options.ttl }) as Promise<
          "OK" | null
        >;
      } else {
        result = this.redis.set(key, value) as Promise<"OK" | null>;
      }

      // Store cache tags for invalidation
      if (options?.tags) {
        await this.addCacheTags(key, options.tags);
      }

      return result;
    } catch (error) {
      this.logger.error(`Error setting key ${key}:`, error);
      return null;
    }
  }

  async del(key: string): Promise<number> {
    try {
      return await this.redis.del(key);
    } catch (error) {
      this.logger.error(`Error deleting key ${key}:`, error);
      return 0;
    }
  }

  async delPattern(pattern: string): Promise<number> {
    try {
      const keys = await this.keys(pattern);
      if (keys.length === 0) return 0;

      return await this.redis.del(...keys);
    } catch (error) {
      this.logger.error(`Error deleting pattern ${pattern}:`, error);
      return 0;
    }
  }

  async keys(pattern: string): Promise<string[]> {
    try {
      return await this.redis.keys(pattern);
    } catch (error) {
      this.logger.error(`Error getting keys for pattern ${pattern}:`, error);
      return [];
    }
  }

  async ttl(key: string): Promise<number | null> {
    return this.redis.ttl(key);
  }

  async incr(key: string): Promise<number> {
    return this.redis.incr(key);
  }

  // Cache tag management
  private async addCacheTags(key: string, tags: string[]): Promise<void> {
    try {
      for (const tag of tags) {
        const tagKey = `tag:${tag}`;
        await this.redis.sadd(tagKey, key);
        await this.redis.expire(tagKey, 86400); // Tags expire in 24 hours
      }
    } catch (error) {
      this.logger.error(`Error adding cache tags for ${key}:`, error);
    }
  }

  async invalidateByTag(tag: string): Promise<number> {
    try {
      const tagKey = `tag:${tag}`;
      const keys = await this.redis.smembers(tagKey);

      if (keys.length === 0) return 0;

      // Delete all keys and the tag itself
      const deleteCount = await this.redis.del(...keys, tagKey);

      this.logger.log(
        `Invalidated ${keys.length} cache entries for tag: ${tag}`,
      );
      return deleteCount;
    } catch (error) {
      this.logger.error(`Error invalidating tag ${tag}:`, error);
      return 0;
    }
  }

  // Utility methods for common cache patterns
  async getOrSet<T>(
    key: string,
    getter: () => Promise<T>,
    options?: CacheOptions,
  ): Promise<T> {
    const cached = await this.get<T>(key);

    if (cached !== null) {
      return cached;
    }

    const value = await getter();
    await this.set(key, value, options);
    return value;
  }

  // Hash utilities for creating cache keys
  static hashKey(...parts: (string | number | object)[]): string {
    const combined = parts
      .map((part) =>
        typeof part === "object" ? JSON.stringify(part) : String(part),
      )
      .join(":");

    return crypto.createHash("md5").update(combined).digest("hex");
  }
}
