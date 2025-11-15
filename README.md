# Draft & Questionnaire Service

A NestJS-based microservice for managing obituary questionnaires and generating obituary drafts using AI. This service supports OAuth2 client credentials authentication for server-to-server communication.

## Features

- **Questionnaire Management**: Create and manage interactive questionnaires for obituary information gathering
- **Draft Generation**: AI-powered obituary draft generation using OpenAI
- **OAuth2 Authentication**: Secure server-to-server authentication using JWT tokens with JWKS validation
- **Scope-based Authorization**: Fine-grained permissions for different operations
- **Swagger Documentation**: Complete API documentation with examples

## Architecture

This service is designed as a microservice in a larger system and includes:

- **Auth Module**: OAuth2 client credentials authentication with JWKS
- **AI Module**: OpenAI integration and AI services
- **Draft Module**: Draft generation and management
- **Questionnaire Module**: Interactive questionnaire sessions
- **Redis Module**: Caching and session management
- **Prisma**: Database ORM

## API Endpoints

### Authentication
- `GET /auth/me` - Get current client information
- `GET /auth/scopes` - Get client scopes and permissions
- `GET /auth/health` - Health check
- `POST /auth/introspect` - Token introspection (admin only)

### Questionnaire
- `POST /questionnaire/start` - Start a new questionnaire session
- `GET /questionnaire/:sessionId` - Get session progress
- `GET /questionnaire/:sessionId/current` - Get current question
- `POST /questionnaire/:sessionId/answer` - Answer a question
- `POST /questionnaire/:sessionId/skip` - Skip a question
- `POST /questionnaire/:sessionId/followup` - Generate follow-up questions

### Draft
- `POST /draft/generate` - Generate draft from session answers
- `POST /draft/regenerate` - Regenerate draft with different parameters
- `GET /draft/:draftId` - Get specific draft
- `GET /draft/session/:sessionId` - Get all session drafts
- `GET /draft/session/:sessionId/latest` - Get latest session draft
- `POST /draft/estimate-cost` - Estimate generation cost

## Authentication & Authorization

The service uses OAuth2 client credentials flow with the following scopes:

### Available Scopes
- `draft:read` - Read access to drafts
- `draft:write` - Write/create/update access to drafts
- `questionnaire:read` - Read access to questionnaires and sessions
- `questionnaire:write` - Write/create/update access to questionnaires
- `*` - Admin/full access

### Legacy Scopes (Backward Compatibility)
- `obituary:read` - Legacy read access
- `obituary:write` - Legacy write access

## Setup

### Environment Variables

Copy `.env.example` to `.env` and configure:

```bash
# OAuth2 Configuration
OAUTH2_JWKS_URI=https://your-oauth-provider.com/.well-known/jwks.json
OAUTH2_ISSUER=https://your-oauth-provider.com
OAUTH2_AUDIENCE=obituary-service

# Database
DATABASE_URL="your-database-connection-string"

# OpenAI
OPENAI_API_KEY=your-openai-api-key

# Redis (optional)
REDIS_URL=your-redis-url
```

### Installation

```bash
# Install dependencies
npm install

# Generate Prisma client
npm run prisma:generate

# Push database schema
npm run prisma:push

# Start development server
npm run start:dev
```

## Usage Examples

### Getting an Access Token

```bash
curl -X POST https://your-oauth-provider.com/oauth2/token \
  -H "Content-Type: application/x-www-form-urlencoded" \
  -d "grant_type=client_credentials&client_id=your-client&client_secret=your-secret&scope=draft:read draft:write questionnaire:read questionnaire:write"
```

### Starting a Questionnaire

```bash
curl -X POST http://localhost:3020/questionnaire/start \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "userId": "user-123",
    "memorialId": "memorial-456",
    "maxQuestions": 15
  }'
```

### Generating a Draft

```bash
curl -X POST http://localhost:3020/draft/generate \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "sessionId": "session-789",
    "tone": "RESPECTFUL",
    "length": "MEDIUM"
  }'
```

## Development

### Project Structure

```
src/
├── auth/           # OAuth2 authentication
├── ai/             # AI services (OpenAI integration)
├── draft/          # Draft generation endpoints
├── questionnaire/  # Questionnaire management
├── prisma/         # Database ORM
├── redis/          # Redis caching
├── app.module.ts   # Main application module
└── main.ts         # Application entry point
```

### Available Scripts

```bash
npm run build         # Build the application
npm run start         # Start production server
npm run start:dev     # Start development server
npm run start:debug   # Start debug server
npm run test          # Run tests
npm run prisma:studio # Open Prisma Studio
npm run prisma:generate # Generate Prisma client
npm run prisma:push   # Push schema to database
```

## API Documentation

When the service is running, visit:
- Swagger UI: `http://localhost:3020/api`
- OpenAPI JSON: `http://localhost:3020/api-json`

## Security

- All endpoints require valid OAuth2 Bearer tokens
- Tokens are validated against JWKS endpoint
- Fine-grained scope-based authorization
- Request rate limiting and throttling
- Input validation and sanitization

## Monitoring

- Structured logging with Pino
- Health check endpoints
- Request/response logging
- Error tracking and reporting

## Dependencies

Key dependencies include:
- **NestJS**: Application framework
- **Passport**: Authentication middleware
- **jwks-rsa**: JWKS validation
- **Prisma**: Database ORM
- **OpenAI**: AI integration
- **Redis**: Caching
- **Swagger**: API documentation
