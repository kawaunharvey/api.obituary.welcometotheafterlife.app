import { Module } from "@nestjs/common";
import { JwtModule } from "@nestjs/jwt";
import { PassportModule } from "@nestjs/passport";
import { AuthController } from "./auth.controller";
import { AuthService } from "./auth.service";
import { ServiceJwtStrategy } from "./service-jwt.strategy";
import {
  SvcJwtGuard,
  ObituaryReadGuard,
  ObituaryWriteGuard,
} from "./auth.guard";
import { ConfigModule, ConfigService } from "../config";
import { PrismaModule } from "../prisma";

@Module({
  imports: [
    ConfigModule,
    PrismaModule,
    PassportModule.register({ defaultStrategy: "service-jwt" }),
    JwtModule.registerAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => ({
        secret: configService.get("JWT_SECRET"),
        signOptions: { expiresIn: "24h" },
      }),
    }),
  ],
  controllers: [AuthController],
  providers: [
    AuthService,
    ServiceJwtStrategy,
    SvcJwtGuard,
    ObituaryReadGuard,
    ObituaryWriteGuard,
  ],
  exports: [AuthService, SvcJwtGuard, ObituaryReadGuard, ObituaryWriteGuard],
})
export class AuthModule {}
