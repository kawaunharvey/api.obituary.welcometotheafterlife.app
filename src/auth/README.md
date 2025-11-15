# OAuth2 Client Credentials Authentication

This service now supports OAuth2 client credentials flow for server-to-server authentication using JWT tokens with JWKS validation.

## Setup

### Environment Variables

Copy `.env.example` to `.env` and configure the following variables:

```bash
# Required for JWT validation
OAUTH2_JWKS_URI=https://your-oauth-provider.com/.well-known/jwks.json
OAUTH2_ISSUER=https://your-oauth-provider.com
OAUTH2_AUDIENCE=obituary-service

# Optional legacy support
JWT_SECRET=your-jwt-secret-for-legacy-tokens
```

### Dependencies

The following packages are required and should already be installed:
- `@nestjs/passport`
- `@nestjs/jwt`
- `passport`
- `passport-jwt`
- `jwks-rsa`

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

### 3. Accessing User Information

Access the authenticated client information in controllers:

```typescript
import { Controller, Get, Request, UseGuards } from '@nestjs/common';
import { SvcJwtGuard } from './auth/auth.guard';
import { ClientCredentialsUser } from './auth/oauth2-client-credentials.strategy';

@Controller('obituaries')
export class ObituaryController {
  @Get('my-access')
  @UseGuards(SvcJwtGuard)
  async getMyAccess(@Request() req: { user: ClientCredentialsUser }) {
    const client = req.user;
    console.log('Client ID:', client.clientId);
    console.log('Scopes:', client.scopes);
    console.log('Can read:', client.scopes.includes('obituary:read'));
    console.log('Can write:', client.scopes.includes('obituary:write'));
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

## JWT Token Format

The service expects JWT tokens with the following payload structure:

```json
{
  "sub": "client-subject-id",
  "aud": "obituary-service",
  "iss": "https://your-oauth-provider.com",
  "client_id": "your-client-id",
  "scope": "obituary:read obituary:write",
  "exp": 1234567890,
  "iat": 1234567890,
  "gty": "client_credentials"
}
```

## Available Scopes

- `obituary:read` - Read access to obituaries
- `obituary:write` - Write/create/update access to obituaries
- `*` - Admin/full access (grants all permissions)

## API Endpoints

The auth module provides these endpoints:

- `GET /auth/me` - Get current client information
- `GET /auth/scopes` - Get client scopes and permissions
- `GET /auth/health` - Health check
- `POST /auth/introspect` - Token introspection (admin only)

## Example Client Request

```bash
# Get access token from your OAuth2 provider
curl -X POST https://your-oauth-provider.com/oauth2/token \
  -H "Content-Type: application/x-www-form-urlencoded" \
  -d "grant_type=client_credentials&client_id=your-client-id&client_secret=your-secret&scope=obituary:read obituary:write"

# Use the token to access the service
curl -X GET https://obituary-service.com/obituaries \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN"
```

## Migration from Legacy Auth

The service maintains backward compatibility with legacy JWT tokens through the `svc-jwt` strategy. To fully migrate:

1. Update clients to use OAuth2 client credentials flow
2. Test with the new authentication system
3. Remove the legacy JWT strategy when all clients are migrated

## Troubleshooting

1. **401 Unauthorized**: Check that your token is valid and not expired
2. **403 Insufficient permissions**: Verify that your client has the required scopes
3. **JWKS errors**: Ensure `OAUTH2_JWKS_URI` is accessible and returns valid JWKS
4. **Audience mismatch**: Check that the token's `aud` claim matches `OAUTH2_AUDIENCE`
5. **Issuer mismatch**: Verify the token's `iss` claim matches `OAUTH2_ISSUER`
