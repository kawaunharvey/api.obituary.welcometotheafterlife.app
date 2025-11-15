# Obituary Questionnaire API

AI-powered obituary builder with dynamic question generation.

## Setup

### 1. Environment Variables

Add to your `.env`:

```env
# OpenAI Configuration
OPENAI_API_KEY=sk-proj-...
OPENAI_ORG_ID=org-...  # Optional
OPENAI_MODEL=gpt-4o-mini
OPENAI_MAX_TOKENS=2000
OPENAI_TEMPERATURE=0.7

# AI Costs (for tracking)
GPT4O_MINI_INPUT_COST_PER_1M=0.150
GPT4O_MINI_OUTPUT_COST_PER_1M=0.600

# Obituary Database
OBITUARY_DATABASE_URI=mongodb://localhost:27017/obituary
```

### 2. Generate Prisma Client & Sync Database

```bash
# Generate the Prisma client
npx prisma generate --schema=./prisma/obituary/schema.prisma

# Push schema to database (MongoDB)
npx prisma db push --schema=./prisma/obituary/schema.prisma

# Seed the database with initial questions
npx ts-node prisma/obituary/seed.ts
```

### 3. Verify Setup

```bash
# Start the server
yarn start:dev

# Test the health endpoint
curl http://localhost:3000/health
```

## API Endpoints

### Start Questionnaire

**POST** `/obituary/questionnaire/start`

Start a new questionnaire session with 10 seed questions.

**Request:**
```json
{
  "userId": "optional-user-id",
  "memorialId": "optional-memorial-id",
  "partnerId": "optional-partner-id"
}
```

**Response:**
```json
{
  "sessionId": "507f1f77bcf86cd799439011",
  "totalQuestions": 10,
  "answeredCount": 0,
  "completionRate": 0,
  "currentQuestion": {
    "sessionQuestionId": "507f...",
    "questionId": "507f...",
    "text": "What was the full name of the person being remembered?",
    "type": "text_short",
    "category": "biographical",
    "sequence": 1
  }
}
```

### Get Current Question

**GET** `/obituary/questionnaire/:sessionId/current`

Get the next unanswered question.

**Response:**
```json
{
  "sessionQuestionId": "507f...",
  "questionId": "507f...",
  "text": "How would their closest friends describe them?",
  "type": "text_long",
  "category": "personality",
  "expectedLength": 150,
  "sequence": 5
}
```

### Answer Question

**POST** `/obituary/questionnaire/:sessionId/answer`

Submit an answer. AI will automatically generate follow-up questions for substantial answers (20+ words).

**Request:**
```json
{
  "sessionQuestionId": "507f...",
  "value": "She was a dedicated teacher...",
  "textValue": "She was a dedicated teacher for 30 years at Lincoln Elementary."
}
```

**Response:**
```json
{
  "answerId": "507f...",
  "answeredCount": 5,
  "totalQuestions": 10,
  "completionRate": 50,
  "nextQuestion": {
    "sessionQuestionId": "507f...",
    "text": "What subjects did she teach?",
    "type": "text_short",
    "category": "achievements"
  },
  "shouldGenerateFollowUp": true
}
```

### Skip Question

**POST** `/obituary/questionnaire/:sessionId/skip`

Skip a question.

**Request:**
```json
{
  "sessionQuestionId": "507f..."
}
```

**Response:**
```json
{
  "skipped": true,
  "nextQuestion": {
    "sessionQuestionId": "507f...",
    "text": "Next question text..."
  }
}
```

### Get Session Progress

**GET** `/obituary/questionnaire/:sessionId`

Get complete session status and all questions.

**Response:**
```json
{
  "sessionId": "507f...",
  "status": "in_progress",
  "totalQuestions": 12,
  "answeredCount": 8,
  "skippedCount": 1,
  "remainingCount": 3,
  "completionRate": 66.67,
  "startedAt": "2025-11-04T10:00:00Z",
  "lastActiveAt": "2025-11-04T10:15:00Z",
  "questions": [
    {
      "sessionQuestionId": "507f...",
      "text": "Question text...",
      "category": "biographical",
      "type": "text_short",
      "sequence": 1,
      "wasAnswered": true,
      "wasSkipped": false,
      "answer": {
        "id": "507f...",
        "textValue": "Answer text...",
        "wordCount": 45,
        "answeredAt": "2025-11-04T10:05:00Z"
      }
    }
  ]
}
```

### Get All Answers

**GET** `/obituary/questionnaire/:sessionId/answers`

Get all answers for draft generation.

**Response:**
```json
[
  {
    "questionId": "507f...",
    "questionText": "What was their proudest achievement?",
    "category": "achievements",
    "type": "text_long",
    "answer": "She was recognized as Teacher of the Year...",
    "wordCount": 78,
    "sentiment": 0.85,
    "keyPhrases": ["Teacher of the Year", "dedicated", "inspiring"],
    "answeredAt": "2025-11-04T10:10:00Z"
  }
]
```

### Manually Generate Follow-ups

**POST** `/obituary/questionnaire/:sessionId/generate-followup`

Manually trigger AI follow-up generation for a specific answer.

**Request:**
```json
{
  "answerId": "507f...",
  "maxQuestions": 3
}
```

**Response:**
```json
{
  "message": "Generated 3 follow-up questions",
  "questionIds": ["507f...", "507f...", "507f..."]
}
```

## Question Categories

- **biographical** - Basic life facts (name, dates, location)
- **personality** - Character traits, values
- **achievements** - Career, education, accomplishments
- **relationships** - Family, friends, community
- **hobbies** - Interests, passions, activities
- **faith** - Religious/spiritual beliefs
- **legacy** - What they want to be remembered for
- **stories** - Specific anecdotes, memories
- **final_wishes** - Service details, donations

## Question Types

- **text_short** - Brief text (< 50 words)
- **text_long** - Extended text (50-200+ words)
- **yes_no** - Boolean question
- **multiple_choice** - Select from options
- **date** - Date input
- **relationship** - Person relationship info
- **scale** - 1-10 rating

## AI Features

### Automatic Follow-up Generation

When a user provides a substantial answer (20+ words), the AI automatically:
1. Analyzes the answer content
2. Generates 2 contextual follow-up questions
3. Adds them to the session queue

Example:
```
User Answer: "She was a dedicated teacher for 30 years at Lincoln Elementary."

AI Generates:
- "What subjects did she teach, and what age groups did she work with?"
- "Do you have any favorite stories from her students or teaching career?"
```

### Question Generation Prompt

The AI uses empathetic, respectful language and focuses on:
- Specific details and memories
- Emotional depth
- Story-telling opportunities
- Avoiding clichés

## Database Schema

Key models:
- **ObituarySession** - Questionnaire session tracking
- **Question** - Question bank (seed + AI-generated)
- **SessionQuestion** - Questions assigned to specific sessions
- **Answer** - User responses with AI analysis
- **FollowUpRule** - Rules for triggering follow-ups
- **PromptLog** - AI usage tracking and cost monitoring

## Error Handling

All endpoints return standard HTTP status codes:
- `200 OK` - Success
- `201 Created` - Resource created
- `404 Not Found` - Session/question not found
- `400 Bad Request` - Invalid input
- `401 Unauthorized` - Missing/invalid JWT
- `500 Internal Server Error` - Server error

## Testing

```bash
# Start a session
curl -X POST http://localhost:3000/obituary/questionnaire/start \
  -H "Authorization: Bearer YOUR_JWT" \
  -H "Content-Type: application/json" \
  -d '{}'

# Answer a question
curl -X POST http://localhost:3000/obituary/questionnaire/SESSION_ID/answer \
  -H "Authorization: Bearer YOUR_JWT" \
  -H "Content-Type: application/json" \
  -d '{
    "sessionQuestionId": "QUESTION_ID",
    "value": "Answer text",
    "textValue": "Answer text"
  }'
```

## Draft Generation

After completing the questionnaire, generate obituary drafts:

### Generate Draft

**POST** `/obituary/draft/generate`

```json
{
  "sessionId": "SESSION_ID",
  "tone": "Traditional",
  "length": "Standard"
}
```

**Tones:** `Traditional`, `Celebratory`, `FaithForward`, `Simple`
**Lengths:** `Short` (200-250 words, FREE), `Standard` (400-600 words, $29.99), `Full` (800-1000 words, $49.99)

### Regenerate Draft

**POST** `/obituary/draft/regenerate`

```json
{
  "draftId": "DRAFT_ID",
  "tone": "Celebratory",
  "customInstructions": "Focus more on her teaching career"
}
```

See [DRAFT_API.md](./DRAFT_API.md) for complete draft generation documentation.

## Next Steps

After generating drafts:
1. ✅ **Generate Drafts** - Multiple tones and lengths
2. ✅ **Regenerate** - With custom instructions
3. Allow direct editing of draft content
4. Export to PDF/DOCX
5. Publish to memorial page
