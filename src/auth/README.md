# Service Key Authentication

This service uses service key authentication for server-to-server API access using JWT tokens.

## Setup

### Environment Variables

Configure the following variable in your `.env` file:

```bash
# Required for JWT token signing and validation
JWT_SECRET=your-jwt-secret-key
```

### Dependencies

The following packages are required and should already be installed:
- `@nestjs/passport`
- `@nestjs/jwt`
- `passport`
- `passport-jwt`

## Usage

### 1. Protecting Endpoints

Use the `@UseGuards(SvcJwtGuard)` decorator to protect endpoints:

```typescript
import { Controller, Get, UseGuards } from '@nestjs/common';
import { SvcJwtGuard } from './auth/auth.guard';

@Controller('obituaries')
export class ObituaryController {
  @Get()
  @UseGuards(SvcJwtGuard)
  async findAll() {
    // Protected endpoint
  }
}
```

### 2. Scope-based Authorization

Use the `@Scopes()` decorator to require specific permissions:

```typescript
import { Controller, Get, Post, UseGuards } from '@nestjs/common';
import { SvcJwtGuard, Scopes } from './auth/auth.guard';

@Controller('obituaries')
@UseGuards(SvcJwtGuard)
export class ObituaryController {
  @Get()
  @Scopes('obituary:read')
  async findAll() {
    // Requires read permission
  }

  @Post()
  @Scopes('obituary:write')
  async create() {
    // Requires write permission
  }
}
```

### 3. Accessing Client Information

Access the authenticated client information in controllers:

```typescript
import { Controller, Get, Request, UseGuards } from '@nestjs/common';
import { SvcJwtGuard, CurrentUser } from './auth/auth.guard';
import { ClientCredentialsUser } from './auth/auth.guard';

@Controller('obituaries')
export class ObituaryController {
  @Get('my-access')
  @UseGuards(SvcJwtGuard)
  async getMyAccess(@CurrentUser() user: ClientCredentialsUser) {
    console.log('Client ID:', user.clientId);
    console.log('Scopes:', user.scopes);
    console.log('Can read:', user.scopes.includes('obituary:read'));
    console.log('Can write:', user.scopes.includes('obituary:write'));
  }
}
```

### 4. Using Specific Permission Guards

For stricter control, use specific permission guards:

```typescript
import { Controller, Get, Post, UseGuards } from '@nestjs/common';
import { ObituaryReadGuard, ObituaryWriteGuard } from './auth/auth.guard';

@Controller('obituaries')
export class ObituaryController {
  @Get()
  @UseGuards(ObituaryReadGuard)
  async findAll() {
    // Automatically checks for obituary:read permission
  }

  @Post()
  @UseGuards(ObituaryWriteGuard)
  async create() {
    // Automatically checks for obituary:write permission
  }
}
```

## Authentication Flow

1. **Obtain Access Token**: Call `POST /auth/service/token` with your API key and secret key
2. **Receive JWT Token**: Service validates credentials and returns a JWT access token
3. **Use Token**: Include the token in the `Authorization: Bearer <token>` header for API requests

### Token Payload Structure

The service issues JWT tokens with the following payload:

```json
{
  "sub": "product-id",
  "type": "service",
  "scopes": ["draft:read", "draft:write"],
  "environment": "production",
  "prefix": "sk_prod_",
## Available Scopes

- `draft:read` - Read access to drafts
- `draft:write` - Write/create/update access to drafts
- `questionnaire:read` - Read access to questionnaires
- `questionnaire:write` - Write/create/update access to questionnaires
- `*` - Admin/full access (grants all permissions)

## API Endpoints

The auth module provides these endpoints:

- `POST /auth/service/token` - Exchange API key + secret key for JWT token
- `GET /auth/me` - Get current client information
- `GET /auth/scopes` - Get client scopes and permissions
## Example Client Request

```bash
# Step 1: Get access token using your service keys
curl -X POST https://obituary-service.com/auth/service/token \
  -H "Content-Type: application/json" \
  -d '{
    "apiKey": "your-api-key",
    "secretKey": "your-secret-key"
  }'

# Response:
# {
#   "access_token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
#   "token_type": "Bearer",
#   "expires_in": 86400,
#   "scope": ["draft:read", "draft:write"]
# }

# Step 2: Use the token to access protected endpoints
curl -X GET https://obituary-service.com/questionnaire/session-id \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN"
```

## Troubleshooting

1. **401 Unauthorized**: Check that your token is valid and not expired (24 hour expiration)
2. **403 Insufficient permissions**: Verify that your service has the required scopes in the database
3. **Invalid credentials**: Ensure your API key and secret key match what's stored in the database (HMAC hash validation)

1. **401 Unauthorized**: Check that your token is valid and not expired
2. **403 Insufficient permissions**: Verify that your client has the required scopes
3. **JWKS errors**: Ensure `OAUTH2_JWKS_URI` is accessible and returns valid JWKS
4. **Audience mismatch**: Check that the token's `aud` claim matches `OAUTH2_AUDIENCE`
5. **Issuer mismatch**: Verify the token's `iss` claim matches `OAUTH2_ISSUER`
