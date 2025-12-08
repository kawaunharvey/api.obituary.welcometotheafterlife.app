import { Injectable, Logger } from "@nestjs/common";
import { RedisService } from "./redis.service";

export interface SessionCacheEntry {
  id: string;
  userId?: string;
  memorialId?: string;
  partnerId?: string;
  status: string;
  progress: number;
  maxQuestions: number;
  questionnaire?: unknown; // JSON field for session configuration and additional context
  createdAt: string;
  updatedAt: string;
  sessionQuestions: Array<{
    id: string;
    questionId: string;
    sequence: number;
    status: string;
    question: {
      id: string;
      text: string;
      type: string;
      category: string;
    };
    answer?: {
      id: string;
      value: unknown;
      textValue?: string;
    };
  }>;
}

export interface CurrentQuestionCache {
  id: string;
  text: string;
  type: string;
  category: string;
  sequence: number;
  required: boolean;
}

export interface SessionProgressCache {
  sessionId: string;
  totalQuestions: number;
  answeredQuestions: number;
  currentSequence: number;
  completionPercentage: number;
  status: string;
}

@Injectable()
export class SessionCacheService {
  private readonly logger = new Logger(SessionCacheService.name);

  // Cache TTL in seconds
  private readonly SESSION_TTL = 3600; // 1 hour
  private readonly CURRENT_QUESTION_TTL = 1800; // 30 minutes
  private readonly SESSION_LIST_TTL = 600; // 10 minutes

  constructor(private redis: RedisService) {}

  // Session data caching
  async getSession(sessionId: string): Promise<SessionCacheEntry | null> {
    const key = this.getSessionKey(sessionId);
    return await this.redis.get<SessionCacheEntry>(key);
  }

  async setSession(
    sessionId: string,
    session: SessionCacheEntry,
  ): Promise<void> {
    const key = this.getSessionKey(sessionId);
    const tags = this.getSessionTags(session);

    await this.redis.set(key, session, {
      ttl: this.SESSION_TTL,
      tags,
    });

    this.logger.debug(`Cached session ${sessionId}`);
  }

  // Current question caching
  async getCurrentQuestion(
    sessionId: string,
  ): Promise<CurrentQuestionCache | null> {
    const key = this.getCurrentQuestionKey(sessionId);
    return await this.redis.get<CurrentQuestionCache>(key);
  }

  async setCurrentQuestion(
    sessionId: string,
    question: CurrentQuestionCache,
  ): Promise<void> {
    const key = this.getCurrentQuestionKey(sessionId);

    await this.redis.set(key, question, {
      ttl: this.CURRENT_QUESTION_TTL,
      tags: [`session:${sessionId}`],
    });
  }

  // Session progress caching
  async getSessionProgress(
    sessionId: string,
  ): Promise<SessionProgressCache | null> {
    const key = this.getSessionProgressKey(sessionId);
    return await this.redis.get<SessionProgressCache>(key);
  }

  async setSessionProgress(
    sessionId: string,
    progress: SessionProgressCache,
  ): Promise<void> {
    const key = this.getSessionProgressKey(sessionId);

    await this.redis.set(key, progress, {
      ttl: this.CURRENT_QUESTION_TTL,
      tags: [`session:${sessionId}`],
    });
  }

  // User sessions list caching
  async getUserSessions(userId: string): Promise<SessionCacheEntry[] | null> {
    const key = this.getUserSessionsKey(userId);
    return await this.redis.get<SessionCacheEntry[]>(key);
  }

  async setUserSessions(
    userId: string,
    sessions: SessionCacheEntry[],
  ): Promise<void> {
    const key = this.getUserSessionsKey(userId);

    await this.redis.set(key, sessions, {
      ttl: this.SESSION_LIST_TTL,
      tags: [`user:${userId}`, "user-sessions"],
    });
  }

  // Cache invalidation methods
  async invalidateSession(sessionId: string): Promise<void> {
    const keys = [
      this.getSessionKey(sessionId),
      this.getCurrentQuestionKey(sessionId),
      this.getSessionProgressKey(sessionId),
    ];

    await Promise.all(keys.map((key) => this.redis.del(key)));
    await this.redis.invalidateByTag(`session:${sessionId}`);

    this.logger.debug(`Invalidated cache for session ${sessionId}`);
  }

  async invalidateUserSessions(userId: string): Promise<void> {
    await this.redis.invalidateByTag(`user:${userId}`);
    this.logger.debug(`Invalidated cache for user ${userId}`);
  }

  async invalidateAllUserSessions(): Promise<void> {
    await this.redis.invalidateByTag("user-sessions");
    this.logger.debug("Invalidated all user sessions cache");
  }

  // When a new question is generated or answered
  async invalidateSessionState(sessionId: string): Promise<void> {
    const keys = [
      this.getCurrentQuestionKey(sessionId),
      this.getSessionProgressKey(sessionId),
      this.getSessionKey(sessionId), // Also invalidate full session to refresh question list
    ];

    await Promise.all(keys.map((key) => this.redis.del(key)));
    this.logger.debug(`Invalidated session state for ${sessionId}`);
  }

  // When session questions are modified
  async invalidateSessionQuestions(sessionId: string): Promise<void> {
    // Invalidate the full session cache since questions have changed
    await this.invalidateSession(sessionId);
    this.logger.debug(`Invalidated session questions for ${sessionId}`);
  }

  // Cache key generators
  private getSessionKey(sessionId: string): string {
    return `session:${sessionId}:complete`;
  }

  private getCurrentQuestionKey(sessionId: string): string {
    return `session:${sessionId}:current-question`;
  }

  private getSessionProgressKey(sessionId: string): string {
    return `session:${sessionId}:progress`;
  }

  private getUserSessionsKey(userId: string): string {
    return `user:${userId}:sessions`;
  }

  // Generate cache tags for a session
  private getSessionTags(session: SessionCacheEntry): string[] {
    const tags = [`session:${session.id}`];

    if (session.userId) {
      tags.push(`user:${session.userId}`);
    }

    if (session.memorialId) {
      tags.push(`memorial:${session.memorialId}`);
    }

    if (session.partnerId) {
      tags.push(`partner:${session.partnerId}`);
    }

    return tags;
  }

  // Utility method to check if cache is enabled
  isEnabled(): boolean {
    return !!process.env.UPSTASH_REDIS_REST_URL;
  }
}
