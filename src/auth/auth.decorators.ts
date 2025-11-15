import { createParamDecorator, ExecutionContext } from "@nestjs/common";
import { ClientCredentialsUser } from "./auth.guard";

export const CurrentUser = createParamDecorator(
  (data: unknown, ctx: ExecutionContext): ClientCredentialsUser => {
    const request = ctx.switchToHttp().getRequest();
    return request.user;
  },
);

export const ClientId = createParamDecorator(
  (data: unknown, ctx: ExecutionContext): string => {
    const request = ctx.switchToHttp().getRequest();
    return request.user?.clientId;
  },
);

export const ClientScopes = createParamDecorator(
  (data: unknown, ctx: ExecutionContext): string[] => {
    const request = ctx.switchToHttp().getRequest();
    return request.user?.scopes || [];
  },
);
