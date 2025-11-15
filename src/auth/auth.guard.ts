import {
  Injectable,
  ExecutionContext,
  UnauthorizedException,
  SetMetadata,
} from "@nestjs/common";
import { AuthGuard } from "@nestjs/passport";
import { Reflector } from "@nestjs/core";

export interface ClientCredentialsUser {
  clientId: string;
  scopes: string[];
  type: "service";
  sub?: string;
  aud?: string;
  iss?: string;
}

export const SCOPES_KEY = "scopes";
export const Scopes = (...scopes: string[]) => SetMetadata(SCOPES_KEY, scopes);

@Injectable()
export class SvcJwtGuard extends AuthGuard("service-jwt") {
  constructor(private reflector: Reflector) {
    super();
  }

  canActivate(context: ExecutionContext) {
    return super.canActivate(context);
  }

  handleRequest<TUser = ClientCredentialsUser>(
    err: Error | null,
    user: ClientCredentialsUser | false,
    info: unknown,
    context: ExecutionContext,
  ): TUser {
    if (err || !user) {
      throw err || new UnauthorizedException();
    }

    // Check if specific scopes are required for this endpoint
    const requiredScopes = this.reflector.getAllAndOverride<string[]>(
      SCOPES_KEY,
      [context.getHandler(), context.getClass()],
    );

    if (requiredScopes && requiredScopes.length > 0) {
      const hasRequiredScope = requiredScopes.some(
        (scope) => user.scopes.includes(scope) || user.scopes.includes("*"),
      );

      if (!hasRequiredScope) {
        throw new UnauthorizedException(
          `Insufficient permissions. Required scopes: ${requiredScopes.join(", ")}`,
        );
      }
    }

    return user as TUser;
  }
}

// Backward compatibility guards for existing code
@Injectable()
export class ObituaryReadGuard extends SvcJwtGuard {
  handleRequest<TUser = ClientCredentialsUser>(
    err: Error | null,
    user: ClientCredentialsUser | false,
    info: unknown,
    context: ExecutionContext,
  ): TUser {
    const validatedUser = super.handleRequest(err, user, info, context);

    // Check for obituary read permissions
    const hasReadPermission =
      validatedUser.scopes.includes("obituary:read") ||
      validatedUser.scopes.includes("obituary:write") ||
      validatedUser.scopes.includes("*");

    if (!hasReadPermission) {
      throw new UnauthorizedException(
        "Insufficient permissions for obituary read access",
      );
    }

    return validatedUser as TUser;
  }
}

@Injectable()
export class ObituaryWriteGuard extends SvcJwtGuard {
  handleRequest<TUser = ClientCredentialsUser>(
    err: Error | null,
    user: ClientCredentialsUser | false,
    info: unknown,
    context: ExecutionContext,
  ): TUser {
    const validatedUser = super.handleRequest(err, user, info, context);

    // Check for obituary write permissions
    const hasWritePermission =
      validatedUser.scopes.includes("obituary:write") ||
      validatedUser.scopes.includes("*");

    if (!hasWritePermission) {
      throw new UnauthorizedException(
        "Insufficient permissions for obituary write access",
      );
    }

    return validatedUser as TUser;
  }
}
