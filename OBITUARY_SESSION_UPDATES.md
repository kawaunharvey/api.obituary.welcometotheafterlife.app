# Obituary Session Updates - Enhanced Flow with Basic Information

## Overview
This update enhances the obituary questionnaire system to support starting sessions with key basic information pre-filled, allowing for a more streamlined and personalized experience.

## Key Changes Made

### 1. Schema Updates (`schema.prisma`)

**Added new fields to `ObituarySession` model:**
- `deceasedFullName: String?` - Full name of the deceased person
- `dateOfBirth: DateTime?` - Birth date
- `dateOfPassing: DateTime?` - Death date
- `keyLocations: Json?` - Array of important locations with context

**Added new QuestionType:**
- `locations` - Custom component for multiple locations with context

### 2. New DTOs (`questionnaire.dto.ts`)

**LocationDto:**
```typescript
class LocationDto {
  place: string;        // e.g., "Chicago, IL"
  context: string;      // e.g., "born", "grew up", "lived", "worked"
  description?: string; // Optional additional details
}
```

**StartSessionWithBasicsDto:**
```typescript
class StartSessionWithBasicsDto {
  deceasedFullName: string;
  dateOfBirth: string;
  dateOfPassing: string;
  keyLocationsText: string; // Natural language text about places that shaped their life
  userId?: string;
  memorialId?: string;
  partnerId?: string;
  maxQuestions?: number;
}
```

### 3. Enhanced Service Logic (`questionnaire.service.ts`)

**New Method: `startSessionWithBasics()`**
- Creates session with basic information pre-filled
- Intelligently selects starter question based on provided locations
- Returns session with first question ready

**Smart Starter Question Selection (`selectStarterQuestion()`)**
- If multiple locations: asks about relationships in those places
- If lived/worked somewhere interesting: asks about life there
- Default: general relationship question
- Fallback: any available seed question

**Enhanced AI Generation:**
- `generateAIQuestionsFromBasicInfo()` - Uses basic info + starter answer as context
- Triggers after first answer in basic info sessions (vs. 4th in traditional)
- Generates more targeted follow-up questions

### 4. AI-Powered Location Parsing (`ai/location-parser.service.ts`)

**New Service: `LocationParserService`**
- Accepts natural language text about locations
- Uses OpenAI to extract structured location data
- Fallback parsing for simple patterns when AI fails
- Returns array of `LocationDto` objects with place, context, and description

**Example parsing:**
```typescript
// Input: "John was born in Chicago, grew up in Denver, and lived in San Francisco for 30 years"
// Output:
[
  { place: "Chicago, IL", context: "born" },
  { place: "Denver, CO", context: "grew up" },
  { place: "San Francisco, CA", context: "lived", description: "30 years" }
]
```

### 5. Updated Question Generator (`ai/question-generator.service.ts`)

**New Method: `generateQuestionsFromBasicInfo()`**
- Uses enhanced context including:
  - Deceased person's name, birth/death dates, calculated age
  - Key locations and their contexts
  - Starter answer for additional insight
- Creates more personalized and relevant follow-up questions

### 6. New API Endpoint (`questionnaire.controller.ts`)

**POST `/questionnaire/start-with-basics`**
- Accepts `StartSessionWithBasicsDto`
- Returns session with first contextual question
- Replaces need for manual name/date/location entry

### 7. Updated Seed Questions (`seed/seed-questions.ts`)

**Added new location question:**
```typescript
{
  text: "What places shaped their life? Share where they were born, where they grew up, and any cities or communities they called home.",
  category: "biographical",
  type: "locations",
  source: "seed",
  priority: 98,
  isActive: true,
  tags: ["required", "basic", "locations"],
}
```

## Usage Flow

### Frontend Implementation

**1. Initial Screen - Basic Information Collection:**
```typescript
// Collect basic info on one screen
const basicInfo = {
  deceasedFullName: "John Doe",
  dateOfBirth: "1950-03-15",
  dateOfPassing: "2024-11-10",
  keyLocationsText: "John was born in Chicago, grew up in Denver, and lived in San Francisco for 30 years where he worked as an engineer"
};
```**2. Start Session:**
```typescript
const response = await fetch('/questionnaire/start-with-basics', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(basicInfo)
});

const session = await response.json();
// session.currentQuestion contains first contextual question
// session.preFilledInfo contains the basic information including parsed locations
// session.preFilledInfo.keyLocations contains structured location data
// session.preFilledInfo.originalLocationsText contains the original input
```

**3. Next Question Context:**
The system will ask contextual questions like:
- "Who were the most important people in John's life in San Francisco?"
- "Tell us about John's relationships during his 30 years in San Francisco."
- "What achievements was John most proud of during his time in Denver?"

### Traditional Flow Still Supported

The original flow with step-by-step questions remains available via `/questionnaire/start` for users who prefer the guided approach.

## Benefits

1. **Faster Setup**: Single text input for locations vs. structured form fields
2. **Better Context**: AI extracts and structures location information automatically
3. **Natural Input**: Users can describe locations in their own words
4. **Intelligent Parsing**: AI understands context like "30 years" or "childhood"
5. **Personalized Questions**: Starter questions are selected based on parsed location data
6. **Improved UX**: More natural flow from basic info to meaningful follow-ups
7. **Robust Fallback**: Multiple layers of parsing ensure no location data is lost
8. **Backwards Compatible**: Existing flow continues to work unchanged## Next Steps

1. **Frontend Integration**: Build the basic information collection screen with single text area for locations
2. **Location Input UX**: Design intuitive text input for location descriptions
3. **Testing**: Test both AI parsing and fallback mechanisms
4. **Analytics**: Track parsing accuracy and user satisfaction
5. **Optimization**: Refine AI prompts based on real-world usage patterns
