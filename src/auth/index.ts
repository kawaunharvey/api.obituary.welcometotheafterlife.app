// Auth Module Exports
export { AuthModule } from "./auth.module";
export { AuthService } from "./auth.service";
export { AuthController } from "./auth.controller";

// Guards
export {
  SvcJwtGuard,
  ObituaryReadGuard,
  ObituaryWriteGuard,
  Scopes,
  ClientCredentialsUser,
} from "./auth.guard";

// Strategies
export { ServiceJwtStrategy } from "./service-jwt.strategy";

// Decorators
export {
  CurrentUser,
  ClientId,
  ClientScopes,
} from "./auth.decorators";

// DTOs
export * from "./dto";
