# Draft & Questionnaire Service

A NestJS-based microservice for managing obituary questionnaires and generating obituary drafts using AI. This service supports OAuth2 client credentials authentication for server-to-server communication.

## Features

- **Questionnaire Management**: Create and manage interactive questionnaires for obituary information gathering
- **Draft Generation**: AI-powered obituary draft generation using OpenAI
- **OAuth2 Authentication**: Secure server-to-server authentication using JWT tokens with JWKS validation
- **Scope-based Authorization**: Fine-grained permissions for different operations
- **Swagger Documentation**: Complete API documentation with examples

## Billing Service Integration

The service now ships with a dedicated `BillingClientModule` that authenticates
against the internal Billing Service and exposes a simple helper for creating
payments/Stripe checkout sessions from any Nest provider. Configure the
following environment variables so the client can mint service tokens and send
requests on behalf of your tenant:

- `BILLING_SERVICE_BASE_URL` – Root URL for the billing API (e.g. `https://billing.local`)
- `BILLING_SERVICE_API_KEY` – API key issued by the billing team for this service
- `BILLING_SERVICE_SECRET_KEY` – Secret used to HMAC the API key
- `BILLING_SERVICE_TENANT_ID` – Tenant identifier forwarded as `x-tenant-id`

Once configured, inject `BillingClientService` anywhere in the application and
call `createPayment` with the desired amount/currency/metadata. The client will
handle token caching, retries on expired credentials, and returns Stripe's
`clientSecret` plus the billing `paymentId` for downstream reconciliation.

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
- `POST /auth/service/token` - Exchange service keys for JWT access token
- `GET /auth/me` - Get current service information
- `GET /auth/scopes` - Get service scopes and permissions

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
- `POST /draft/:draftId/captions` - Generate short/medium/long caption variants for a draft
- `GET /draft/:draftId/captions` - Retrieve generated caption variants

## Authentication & Authorization

The service uses service key authentication for server-to-server communication.

### Service Key Authentication

Services authenticate using API keys and secret keys stored in the database. This method provides fine-grained control and automatic key rotation support.

**Authentication Flow:**
1. Service sends API key and secret key to `/auth/service/token`
2. System validates credentials using HMAC-SHA256 hashing
3. Returns a JWT access token valid for 24 hours
4. Token includes service scopes and environment information

**Example Request:**
```bash
curl -X POST http://localhost:3020/auth/service/token \
  -H "Content-Type: application/json" \
  -d '{
    "apiKey": "sk_live_abc123...",
    "secretKey": "secret_abc123..."
  }'
```

**Example Response:**
```json
{
  "access_token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
  "token_type": "Bearer",
  "expires_in": 86400,
  "scope": ["draft:read", "draft:write"]
}
```

### Available Scopes
- `draft:read` - Read access to drafts
- `draft:write` - Write/create/update access to drafts
- `questionnaire:read` - Read access to questionnaires and sessions
- `questionnaire:write` - Write/create/update access to questionnaires
- `*` - Admin/full access

## Setup

### Environment Variables

Copy `.env.example` to `.env` and configure:

```bash
# Service Authentication
JWT_SECRET=your-jwt-secret-for-signing-tokens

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
curl -X POST http://localhost:3020/auth/service/token \
  -H "Content-Type: application/json" \
  -d '{
    "apiKey": "sk_live_abc123...",
    "secretKey": "secret_abc123..."
  }'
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

### Authentication Security
- **Service Key Auth**: HMAC-SHA256 hashing for secure credential validation
- **Key Storage**: API keys hashed and stored in database with metadata
- **Token Security**: JWT tokens signed with secret, 24-hour expiration
- **Scope Enforcement**: Fine-grained permission checks on all protected endpoints

### API Security Features
- Request rate limiting and throttling
- Input validation and sanitization
- Structured logging with context
- Last-used tracking for service keys
- Environment-based key isolation (live/test)

### Best Practices
- Rotate service keys regularly
- Use environment-specific keys (separate keys for development, staging, production)
- Store secret keys securely (never commit to version control)
- Monitor token usage and authentication failures
- Implement proper error handling to avoid information leakage

## Monitoring

- Structured logging with Pino
- Health check endpoints
- Request/response logging
- Error tracking and reporting

## Dependencies

Key dependencies include:
- **NestJS**: Application framework
- **Passport**: Authentication middleware
- **Prisma**: Database ORM
- **OpenAI**: AI integration
- **Redis**: Caching
- **Swagger**: API documentation
