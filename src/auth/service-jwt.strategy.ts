import { Injectable, UnauthorizedException } from "@nestjs/common";
import { PassportStrategy } from "@nestjs/passport";
import { Strategy as JwtStrategy, ExtractJwt } from "passport-jwt";
import { AuthService } from "./auth.service";
import { ConfigService } from "../config";
import { ClientCredentialsUser } from "./auth.guard";

interface ServiceTokenPayload {
  sub: string;
  type: string;
  scopes: string[];
  environment: string;
  prefix: string;
  iat?: number;
  exp?: number;
  aud?: string;
  iss?: string;
}

@Injectable()
export class ServiceJwtStrategy extends PassportStrategy(
  JwtStrategy,
  "service-jwt",
) {
  constructor(
    private authService: AuthService,
    private configService: ConfigService,
  ) {
    const jwtSecret = configService.get("JWT_SECRET");

    if (!jwtSecret) {
      throw new Error("JWT_SECRET not configured");
    }

    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: jwtSecret,
      algorithms: ["HS256"],
    });
  }

  async validate(payload: ServiceTokenPayload): Promise<ClientCredentialsUser> {
    // Validate service token payload
    const serviceUser = await this.authService.validateServiceToken(payload);

    if (!serviceUser) {
      throw new UnauthorizedException("Invalid service token");
    }

    return serviceUser;
  }
}
