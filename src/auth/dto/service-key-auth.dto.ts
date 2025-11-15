import { ApiProperty } from "@nestjs/swagger";
import { IsString, IsNotEmpty } from "class-validator";

export class ServiceKeyAuthDto {
  @ApiProperty({
    description: "API key for service authentication",
    example: "sk_live_abc123...",
  })
  @IsString()
  @IsNotEmpty()
  apiKey: string;

  @ApiProperty({
    description: "Secret key for HMAC signing",
    example: "secret_abc123...",
  })
  @IsString()
  @IsNotEmpty()
  secretKey: string;
}

export class ServiceAuthResponse {
  @ApiProperty({
    description: "JWT access token",
    example: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
  })
  access_token: string;

  @ApiProperty({
    description: "Token type",
    example: "Bearer",
  })
  token_type: string;

  @ApiProperty({
    description: "Token expiration time in seconds",
    example: 86400,
  })
  expires_in: number;

  @ApiProperty({
    description: "Available scopes for this service",
    example: ["obituary:read", "obituary:write"],
    type: [String],
    required: false,
  })
  scope?: string[];
}
