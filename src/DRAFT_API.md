# Obituary Draft Generation API

Generate beautiful, AI-powered obituaries from questionnaire answers.

## Overview

The draft generation system takes answers from a completed (or partially completed) questionnaire and generates a polished obituary using GPT-4o mini. Users can:

- Generate drafts in 4 different tones
- Choose from 3 length options
- Regenerate with different parameters
- Add custom instructions for fine-tuning
- Track multiple versions

## API Endpoints

### Generate Draft

**POST** `/obituary/draft/generate`

Generate a new obituary draft from session answers.

**Request:**
```json
{
  "sessionId": "507f1f77bcf86cd799439011",
  "tone": "Traditional",
  "length": "Standard"
}
```

**Parameters:**
- `sessionId` (required) - The questionnaire session ID
- `tone` (required) - One of: `Traditional`, `Celebratory`, `FaithForward`, `Simple`
- `length` (required) - One of: `Short`, `Standard`, `Full`

**Response:**
```json
{
  "message": "Draft generated successfully",
  "draft": {
    "id": "507f...",
    "sessionId": "507f...",
    "version": 1,
    "tone": "Traditional",
    "length": "Standard",
    "content": "Full obituary text here...",
    "wordCount": 487,
    "isPaid": true,
    "createdAt": "2025-11-04T10:30:00Z",
    "entitlement": null
  }
}
```

### Regenerate Draft

**POST** `/obituary/draft/regenerate`

Create a new version with different tone, length, or custom instructions.

**Request:**
```json
{
  "draftId": "507f1f77bcf86cd799439011",
  "tone": "Celebratory",
  "length": "Full",
  "customInstructions": "Focus more on her teaching career and include more stories from students."
}
```

**Parameters:**
- `draftId` (required) - The draft to base the regeneration on
- `tone` (optional) - New tone to use
- `length` (optional) - New length to use
- `customInstructions` (optional) - Additional instructions for the AI

**Response:**
```json
{
  "message": "Draft regenerated successfully",
  "draft": {
    "id": "507f...",
    "sessionId": "507f...",
    "version": 2,
    "tone": "Celebratory",
    "length": "Full",
    "content": "Updated obituary text...",
    "wordCount": 872,
    "isPaid": true,
    "createdAt": "2025-11-04T10:35:00Z",
    "entitlement": null
  }
}
```

### Get Draft

**GET** `/obituary/draft/:draftId`

Get a specific draft by ID.

**Response:**
```json
{
  "id": "507f...",
  "sessionId": "507f...",
  "version": 1,
  "tone": "Traditional",
  "length": "Standard",
  "content": "Full obituary text...",
  "wordCount": 487,
  "isPaid": true,
  "createdAt": "2025-11-04T10:30:00Z",
  "entitlement": null
}
```

### Get Session Drafts

**GET** `/obituary/draft/session/:sessionId`

Get all drafts for a session (sorted by version, newest first).

**Response:**
```json
{
  "total": 3,
  "drafts": [
    {
      "id": "507f...",
      "version": 3,
      "tone": "Celebratory",
      "length": "Full",
      "wordCount": 872,
      "isPaid": true,
      "createdAt": "2025-11-04T10:40:00Z",
      "preview": "Sarah Marie Johnson, 68, of Portland, Oregon, passed away on October 28, 2025. Known for her infectious smile and boundless energy, Sarah lived..."
    },
    {
      "id": "507f...",
      "version": 2,
      "tone": "Traditional",
      "length": "Standard",
      "wordCount": 487,
      "isPaid": true,
      "createdAt": "2025-11-04T10:35:00Z",
      "preview": "Sarah Marie Johnson, age 68, of Portland, Oregon, died October 28, 2025..."
    }
  ]
}
```

### Get Latest Draft

**GET** `/obituary/draft/session/:sessionId/latest`

Get the most recent draft for a session.

**Response:**
```json
{
  "id": "507f...",
  "sessionId": "507f...",
  "version": 3,
  "tone": "Celebratory",
  "length": "Full",
  "content": "Full obituary text...",
  "wordCount": 872,
  "isPaid": true,
  "createdAt": "2025-11-04T10:40:00Z",
  "entitlement": null
}
```

### Estimate Cost

**POST** `/obituary/draft/estimate-cost`

Estimate the cost of generating a draft before creating it.

**Request:**
```json
{
  "sessionId": "507f1f77bcf86cd799439011",
  "length": "Standard"
}
```

**Response:**
```json
{
  "sessionId": "507f...",
  "length": "Standard",
  "estimatedCostMicros": 4523,
  "estimatedCostUSD": "0.0045"
}
```

## Tones

### Traditional
**Style:** Formal, respectful, classic obituary conventions
**Best for:** Traditional families, formal services
**Example:** "Sarah Marie Johnson, age 68, of Portland, Oregon, died October 28, 2025..."

### Celebratory
**Style:** Warm, uplifting, focuses on joyful memories
**Best for:** Celebration of life services
**Example:** "Sarah Johnson lived a life filled with laughter, love, and learning..."

### FaithForward
**Style:** Incorporates spiritual themes and faith-based language
**Best for:** Religious families, church services
**Example:** "Sarah Johnson entered into eternal rest on October 28, 2025, trusting in God's grace..."

### Simple
**Style:** Clear, straightforward, essential facts
**Best for:** Practical families, brief notices
**Example:** "Sarah Johnson, 68, passed away October 28, 2025. She was a teacher and mother..."

## Lengths

### Short (200-250 words)
- FREE for memorial app users
- Basic facts and essential information
- 2-3 paragraphs
- $9.99 standalone

### Standard (400-600 words)
- PAID ($29.99)
- Comprehensive life story
- 4-6 paragraphs
- Most popular choice

### Full (800-1000 words)
- PAID ($49.99)
- Detailed, complete narrative
- 6-10 paragraphs
- Legacy-quality tribute

## Draft Structure

All drafts follow this structure (adapted by length):

1. **Opening** - Name, age, location, date of passing
2. **Early Life** - Birth, family background, upbringing
3. **Life Journey** - Career, education, achievements
4. **Character** - Values, personality traits
5. **Relationships** - Family, friends, community
6. **Passions** - Hobbies, interests, causes
7. **Legacy** - Impact and remembrance
8. **Survivors** - Family members
9. **Service** - Memorial information
10. **Donations** - Preferred charities

## Custom Instructions

Use `customInstructions` when regenerating to fine-tune the draft:

**Examples:**
```
"Focus more on her teaching career and include the story about the science fair."

"Make it more personal and less formal."

"Emphasize her faith and church involvement."

"Include more details about her military service."

"Tone down the religious references."

"Add more about her relationship with her grandchildren."
```

## Version Control

Every draft generation creates a new version:
- Version 1 - Initial generation
- Version 2 - First regeneration
- Version 3+ - Subsequent regenerations

All versions are preserved so users can compare and choose their favorite.

## Cost Tracking

Every draft generation logs:
- Prompt tokens used
- Completion tokens used
- Estimated cost in micros (1/1,000,000 of a dollar)
- Model used (gpt-4o-mini)

View costs in `PromptLog`:
```typescript
const logs = await prisma.promptLog.findMany({
  where: { sessionId: "..." },
  orderBy: { createdAt: 'desc' }
});

const totalCost = logs.reduce((sum, log) =>
  sum + log.costMicros, 0
);
```

## Workflow Example

```bash
TOKEN="your_jwt_token"
BASE_URL="http://localhost:3000"

# 1. Complete questionnaire
curl -X POST "$BASE_URL/obituary/questionnaire/start" \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{}'

# ... answer questions ...

# 2. Estimate cost
curl -X POST "$BASE_URL/obituary/draft/estimate-cost" \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "sessionId": "SESSION_ID",
    "length": "Standard"
  }'

# 3. Generate draft
curl -X POST "$BASE_URL/obituary/draft/generate" \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "sessionId": "SESSION_ID",
    "tone": "Traditional",
    "length": "Standard"
  }'

# 4. Get draft
DRAFT_ID="from_step_3"
curl "$BASE_URL/obituary/draft/$DRAFT_ID" \
  -H "Authorization: Bearer $TOKEN"

# 5. Regenerate with different tone
curl -X POST "$BASE_URL/obituary/draft/regenerate" \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "draftId": "'$DRAFT_ID'",
    "tone": "Celebratory",
    "customInstructions": "Make it warmer and more personal"
  }'

# 6. Get all versions
curl "$BASE_URL/obituary/draft/session/SESSION_ID" \
  -H "Authorization: Bearer $TOKEN"

# 7. Get latest version
curl "$BASE_URL/obituary/draft/session/SESSION_ID/latest" \
  -H "Authorization: Bearer $TOKEN"
```

## Error Handling

### Session Not Found
```json
{
  "statusCode": 404,
  "message": "Session not found"
}
```

### No Answers
```json
{
  "statusCode": 400,
  "message": "No answers found for this session"
}
```

### Draft Not Found
```json
{
  "statusCode": 404,
  "message": "Draft not found"
}
```

### Invalid Parameters
```json
{
  "statusCode": 400,
  "message": ["tone must be one of: Traditional, Celebratory, FaithForward, Simple"]
}
```

## Best Practices

1. **Check Completion** - Ensure at least 5-10 questions answered before generating
2. **Estimate First** - Use `/estimate-cost` to show users the cost
3. **Save Versions** - Keep all versions for user comparison
4. **Custom Instructions** - Encourage users to provide specific feedback
5. **Preview Before Payment** - Show `Short` version for free, require payment for longer

## Integration with Payment

```typescript
// Check if payment required
if (draft.isPaid && !draft.entitlement) {
  // Redirect to payment
  return {
    requiresPayment: true,
    draftId: draft.id,
    amount: LENGTH_PRICES[draft.length]
  };
}

// After payment success
await prisma.obituaryDraft.update({
  where: { id: draftId },
  data: { entitlementId: entitlement.id }
});
```

## Next Steps

After draft generation:
1. **Edit Service** - Allow direct editing of draft content
2. **Export Service** - Generate PDF/DOCX downloads
3. **Publishing** - Push to memorial page
4. **Sharing** - Generate shareable links
5. **Printing** - Format for newspaper submission
