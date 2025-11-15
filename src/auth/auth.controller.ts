import {
  Controller,
  Post,
  Body,
  Get,
  UseGuards,
  HttpCode,
  HttpStatus,
} from "@nestjs/common";
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
} from "@nestjs/swagger";
import { AuthService } from "./auth.service";
import { SvcJwtGuard } from "./auth.guard";
import { CurrentUser, ClientId, ClientScopes } from "./auth.decorators";
import {
  ServiceKeyAuthDto,
  ServiceAuthResponse,
} from "./dto/service-key-auth.dto";
import { ClientCredentialsUser } from "./auth.guard";

@ApiTags("Authentication")
@Controller("auth")
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Post("service/token")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: "Exchange service keys for JWT token" })
  @ApiResponse({
    status: 200,
    description: "Successfully authenticated and received access token",
    type: ServiceAuthResponse,
  })
  @ApiResponse({
    status: 401,
    description: "Invalid service credentials",
  })
  async serviceToken(
    @Body() serviceKeyAuth: ServiceKeyAuthDto,
  ): Promise<ServiceAuthResponse> {
    return this.authService.authenticateServiceKeys(serviceKeyAuth);
  }

  @Get("me")
  @UseGuards(SvcJwtGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: "Get current service information" })
  @ApiResponse({
    status: 200,
    description: "Current service information",
  })
  getMe(@CurrentUser() user: ClientCredentialsUser) {
    return {
      clientId: user.clientId,
      scopes: user.scopes,
      type: user.type,
    };
  }

  @Get("scopes")
  @UseGuards(SvcJwtGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: "Get service scopes and permissions" })
  @ApiResponse({
    status: 200,
    description: "Service scopes and permissions",
  })
  getScopes(@ClientId() clientId: string, @ClientScopes() scopes: string[]) {
    return {
      clientId,
      scopes,
      permissions: {
        canRead:
          scopes.includes("obituary:read") ||
          scopes.includes("obituary:write") ||
          scopes.includes("*"),
        canWrite: scopes.includes("obituary:write") || scopes.includes("*"),
      },
    };
  }
}
