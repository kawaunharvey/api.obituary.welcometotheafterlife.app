import { Injectable, Logger } from "@nestjs/common";
import { z } from "zod";
import { OpenAIService } from "./openai.service";

const LocationSchema = z.object({
  place: z.string(),
  context: z.enum([
    "born",
    "grew up",
    "lived",
    "worked",
    "studied",
    "retired",
    "died",
  ]),
  description: z.string().optional(),
});

const LocationsResponseSchema = z.object({
  locations: z.array(LocationSchema),
});

export type ParsedLocation = z.infer<typeof LocationSchema>;

@Injectable()
export class LocationParserService {
  private readonly logger = new Logger(LocationParserService.name);

  constructor(private openai: OpenAIService) {}

  /**
   * Parse natural language text about locations into structured LocationDto objects
   */
  async parseLocationsText(
    locationsText: string,
    deceasedName: string,
  ): Promise<ParsedLocation[]> {
    this.logger.log(`Parsing locations text for ${deceasedName}`);

    const systemPrompt = `You are an expert at extracting location information from obituary text. Parse the given text about places that shaped someone's life into structured location data.

You must return your response as a valid JSON object with this exact structure:
{
  "locations": [
    {
      "place": "City, State" or "City, Country" (formatted properly),
      "context": "born" | "grew up" | "lived" | "worked" | "studied" | "retired" | "died",
      "description": "optional additional details about their time there"
    }
  ]
}

Guidelines:
- Extract clear place names (cities, states, countries)
- Determine the relationship context (born, grew up, lived, worked, etc.)
- Include relevant details like duration or significance
- If multiple contexts apply to one place, create separate entries
- Standardize place names (e.g., "NYC" → "New York, NY")
- If timeframes are mentioned, include in description
- Always respond with valid JSON format`;

    const userPrompt = `Extract location information from this text about ${deceasedName}:

"${locationsText}"

Parse all mentioned places and their contexts into the structured format.`;

    try {
      const response = await this.openai.createChatCompletion(
        [
          { role: "system", content: systemPrompt },
          { role: "user", content: userPrompt },
        ],
        {
          response_format: { type: "json_object" },
          temperature: 0.1, // Lower temperature for more consistent parsing
        },
      );

      const content = response.choices[0]?.message?.content;
      if (!content) {
        throw new Error("No content in OpenAI response");
      }

      this.logger.debug(`OpenAI Response for location parsing: ${content}`);

      const parsed = JSON.parse(content);
      const validated = LocationsResponseSchema.safeParse(parsed);

      if (!validated.success) {
        this.logger.error(
          `Invalid location parsing response: ${validated.error}`,
        );
        throw new Error(`Invalid response format: ${validated.error}`);
      }

      const locations = validated.data.locations;

      // Fallback: if no locations parsed, create a generic one
      if (locations.length === 0) {
        this.logger.warn(
          `No locations extracted from text: "${locationsText}"`,
        );
        return [
          {
            place: "Location not specified",
            context: "lived",
            description:
              locationsText.substring(0, 100) +
              (locationsText.length > 100 ? "..." : ""),
          },
        ];
      }

      this.logger.log(`Successfully parsed ${locations.length} locations`);
      return locations;
    } catch (error) {
      this.logger.error(`Failed to parse locations text: ${error}`);

      // Fallback to manual parsing for simple cases
      const fallbackLocations = this.fallbackLocationParsing(locationsText);
      if (fallbackLocations.length > 0) {
        this.logger.log(
          `Using fallback parsing, found ${fallbackLocations.length} locations`,
        );
        return fallbackLocations;
      }

      // Ultimate fallback
      return [
        {
          place: "Location not specified",
          context: "lived",
          description: locationsText,
        },
      ];
    }
  }

  /**
   * Simple fallback parsing for basic location patterns
   */
  private fallbackLocationParsing(text: string): ParsedLocation[] {
    const locations: ParsedLocation[] = [];
    const lowerText = text.toLowerCase();

    // Simple patterns to extract locations
    const patterns = [
      /born in ([^,]+(?:,[^,]+)?)/gi,
      /grew up in ([^,]+(?:,[^,]+)?)/gi,
      /lived in ([^,]+(?:,[^,]+)?)/gi,
      /worked in ([^,]+(?:,[^,]+)?)/gi,
      /from ([^,]+(?:,[^,]+)?)/gi,
    ];

    for (const pattern of patterns) {
      const matches = [...text.matchAll(pattern)];
      for (const match of matches) {
        if (match[1]) {
          const place = match[1].trim();
          let context: ParsedLocation["context"] = "lived";

          if (match[0].toLowerCase().includes("born")) context = "born";
          else if (match[0].toLowerCase().includes("grew up"))
            context = "grew up";
          else if (match[0].toLowerCase().includes("worked"))
            context = "worked";
          else if (match[0].toLowerCase().includes("from")) context = "born";

          locations.push({
            place: this.cleanPlaceName(place),
            context,
          });
        }
      }
    }

    return this.deduplicateLocations(locations);
  }

  /**
   * Clean and standardize place names
   */
  private cleanPlaceName(place: string): string {
    return place
      .replace(/[^\w\s,.-]/g, "") // Remove special chars except common ones
      .replace(/\s+/g, " ") // Normalize whitespace
      .trim();
  }

  /**
   * Remove duplicate locations
   */
  private deduplicateLocations(locations: ParsedLocation[]): ParsedLocation[] {
    const seen = new Set<string>();
    return locations.filter((loc) => {
      const key = `${loc.place.toLowerCase()}-${loc.context}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }
}
