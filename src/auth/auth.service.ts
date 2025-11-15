import { Injectable, Logger, UnauthorizedException } from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import * as crypto from "crypto";
import { PrismaService } from "../prisma/prisma.service";
import { ConfigService } from "../config";
import { ClientCredentialsUser } from "./auth.guard";
import {
  ServiceKeyAuthDto,
  ServiceAuthResponse,
} from "./dto/service-key-auth.dto";

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private configService: ConfigService,
    private prismaService: PrismaService,
    private jwtService: JwtService,
  ) {}

  /**
   * Authenticates a service using API key and secret key
   */
  async authenticateServiceKeys(
    serviceKeyAuth: ServiceKeyAuthDto,
  ): Promise<ServiceAuthResponse> {
    const { apiKey, secretKey } = serviceKeyAuth;

    try {
      // Generate HMAC hash using secretKey as pepper and apiKey as value
      const hash = this.generateHmacHash(apiKey, secretKey);

      // Find service by matching hash
      const serviceApiKey = await this.prismaService.serviceApiKey.findUnique({
        where: { hash },
      });

      if (!serviceApiKey) {
        this.logger.warn("Service authentication failed: invalid credentials");
        throw new UnauthorizedException("Invalid service credentials");
      }

      // Update last used information
      await this.prismaService.serviceApiKey.update({
        where: { id: serviceApiKey.id },
        data: {
          lastUsedAt: new Date(),
          // Note: lastUsedIp could be added here if we pass request context
        },
      });

      // Generate JWT token for service
      const payload = {
        sub: serviceApiKey.productId,
        type: "service",
        scopes: serviceApiKey.scopes,
        environment: serviceApiKey.environment,
        prefix: serviceApiKey.prefix,
      };

      const accessToken = this.jwtService.sign(payload, {
        expiresIn: "24h", // Configurable token expiration
      });

      this.logger.log(
        `Service authenticated successfully: ${serviceApiKey.prefix}`,
        {
          productId: serviceApiKey.productId,
          environment: serviceApiKey.environment,
          scopes: serviceApiKey.scopes,
        },
      );

      return {
        access_token: accessToken,
        token_type: "Bearer",
        expires_in: 86400, // 24 hours in seconds
        scope: serviceApiKey.scopes,
      };
    } catch (error) {
      if (error instanceof UnauthorizedException) {
        throw error;
      }

      this.logger.error("Service authentication error", {
        error: error.message,
      });
      throw new UnauthorizedException("Service authentication failed");
    }
  }

  /**
   * Generates HMAC hash using secret key as pepper and API key as value
   */
  private generateHmacHash(apiKey: string, secretKey: string): string {
    return crypto.createHmac("sha256", secretKey).update(apiKey).digest("hex");
  }

  /**
   * Validates JWT token issued for service authentication
   */
  async validateServiceToken(payload: {
    type?: string;
    sub?: string;
    environment?: string;
    aud?: string;
    iss?: string;
    scopes?: string[];
  }): Promise<ClientCredentialsUser | null> {
    try {
      if (payload.type !== "service") {
        return null;
      }

      // Verify the service still exists and is valid
      const serviceApiKey = await this.prismaService.serviceApiKey.findFirst({
        where: {
          productId: payload.sub,
          environment: payload.environment,
        },
      });

      if (!serviceApiKey) {
        this.logger.warn("Service token validation failed: service not found", {
          productId: payload.sub,
        });
        return null;
      }

      return {
        clientId: serviceApiKey.productId,
        scopes: serviceApiKey.scopes,
        type: "service",
        sub: serviceApiKey.productId,
        aud: payload.aud,
        iss: payload.iss,
      };
    } catch (error) {
      this.logger.error("Service token validation error", {
        error: error.message,
        payload,
      });
      return null;
    }
  }

  /**
   * Checks if a client has a specific permission/scope
   */
  hasPermission(user: ClientCredentialsUser, permission: string): boolean {
    return user.scopes.includes(permission) || user.scopes.includes("*");
  }

  /**
   * Checks if a client has read access
   */
  canRead(user: ClientCredentialsUser): boolean {
    return (
      this.hasPermission(user, "obituary:read") ||
      this.hasPermission(user, "obituary:write") ||
      this.hasPermission(user, "*")
    );
  }

  /**
   * Checks if a client has write access
   */
  canWrite(user: ClientCredentialsUser): boolean {
    return (
      this.hasPermission(user, "obituary:write") ||
      this.hasPermission(user, "*")
    );
  }

  /**
   * Gets client information for logging/auditing
   */
  getClientInfo(user: ClientCredentialsUser): string {
    return `Client: ${user.clientId} [${user.scopes.join(", ")}]`;
  }
}
