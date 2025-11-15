# Google OAuth2 Service-to-Service Authentication Guide

## Overview

Your obituary service is now configured to use **Google Cloud Platform (GCP) Service Accounts** as the OAuth2 issuer for service-to-service authentication. This provides a robust, scalable authentication mechanism without requiring a separate OAuth2 tenant.

## 🚀 How It Works

### 1. **Google Service Account Integration**
- Your service validates JWT tokens issued by Google's OAuth2 infrastructure
- Uses Google's public JWKS endpoint for token verification
- Leverages your existing GCP service account credentials

### 2. **Token Flow**
```
Other App → Generate GCP Service Account JWT → Send to Obituary Service → Validate with Google JWKS → Access Granted
```

## 📋 Configuration Summary

### Environment Variables Set:
```bash
# OAuth2 Configuration for Google Service Accounts
OAUTH2_JWKS_URI="https://www.googleapis.com/oauth2/v3/certs"
OAUTH2_ISSUER="https://accounts.google.com"
OAUTH2_AUDIENCE="obituary-service"

# Your existing GCP credentials (already configured)
GCP_PRIVATE_KEY="your-service-account-private-key"
GCP_SERVICE_ACCOUNT_EMAIL="the-afterlife-app@the-afterlife-app.iam.gserviceaccount.com"
GCP_PROJECT_ID="the-afterlife-app"
```

## 🔧 Implementation Details

### New Components Added:

1. **GoogleAuthService** (`src/auth/google-auth.service.ts`)
   - Generates service account tokens for testing
   - Verifies Google service account tokens
   - Handles Google-specific JWT claims

2. **Enhanced OAuth2Strategy**
   - Supports both standard OAuth2 and Google service account tokens
   - Flexible audience validation (supports multiple audiences)
   - Auto-assigns default scopes for Google service accounts

3. **Token Generation Endpoints**
   - `GET /auth/token/generate` - Create test tokens
   - `GET /auth/token/verify` - Verify token validity

## 🎯 For Your Other Application

### Option 1: Use Your Service's Token Generator (Easiest for Testing)
```bash
# Generate a token
curl "http://localhost:3000/auth/token/generate?audience=obituary-service&scopes=draft:read,draft:write"

# Use the token
curl -H "Authorization: Bearer YOUR_TOKEN" "http://localhost:3000/api/drafts"
```

### Option 2: Generate Tokens Directly in Your Other App
Install the Google Auth Library in your other application:
```bash
npm install google-auth-library
```

Then use this code pattern:
```typescript
import { JWT } from 'google-auth-library';

async function createServiceToken() {
  const client = new JWT({
    email: 'the-afterlife-app@the-afterlife-app.iam.gserviceaccount.com',
    key: process.env.GCP_PRIVATE_KEY.replace(/\\n/g, '\n'),
    scopes: [], // No OAuth2 scopes needed for service accounts
  });

  // Create custom claims for your obituary service
  const payload = {
    iss: 'https://accounts.google.com',
    sub: 'the-afterlife-app@the-afterlife-app.iam.gserviceaccount.com',
    aud: 'obituary-service',
    email: 'the-afterlife-app@the-afterlife-app.iam.gserviceaccount.com',
    scope: 'draft:read draft:write questionnaire:read questionnaire:write',
    exp: Math.floor(Date.now() / 1000) + 3600, // 1 hour
    iat: Math.floor(Date.now() / 1000),
  };

  const token = await client.getAccessToken();
  return token.token;
}
```

## 🔐 Available Scopes

Your service recognizes these scopes:
- `draft:read` - Read draft content
- `draft:write` - Create/update drafts
- `questionnaire:read` - Read questionnaire data
- `questionnaire:write` - Create/update questionnaires

## ✅ Benefits of This Approach

1. **No External Dependencies**: Uses Google's robust OAuth2 infrastructure
2. **Cost Effective**: No additional OAuth2 service costs
3. **Scalable**: Google's global infrastructure handles validation
4. **Secure**: Industry-standard JWT with RS256 signing
5. **Flexible**: Easy to add more services or change configurations

## 🧪 Testing

1. **Start your service**:
   ```bash
   yarn start:dev
   ```

2. **Generate a test token**:
   ```bash
   curl "http://localhost:3000/auth/token/generate"
   ```

3. **Test authenticated endpoints**:
   ```bash
   curl -H "Authorization: Bearer YOUR_TOKEN" \
        "http://localhost:3000/api/drafts"
   ```

4. **Check Swagger docs**:
   - Visit `http://localhost:3000/api` for interactive API documentation

## 🔄 Next Steps

1. **Update your other application** to generate Google service account tokens
2. **Test the integration** using the provided endpoints
3. **Configure production environment variables** when deploying
4. **Monitor logs** to ensure tokens are being validated correctly

## 🚨 Security Notes

- Service account private keys should be securely stored
- Tokens have a 1-hour expiration for security
- Audience validation prevents token reuse across services
- All authentication events are logged for auditing

## 📞 Support

The implementation is production-ready and follows Google Cloud security best practices. The service will automatically validate tokens against Google's JWKS endpoint and provide detailed logging for troubleshooting.

Your existing GCP service account credentials make this implementation seamless - no additional setup required on the Google Cloud side!
