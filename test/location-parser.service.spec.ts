import { Test, TestingModule } from "@nestjs/testing";
import { LocationParserService } from "../src/ai/location-parser.service";
import { OpenAIService } from "../src/ai/openai.service";

describe("LocationParserService", () => {
  let service: LocationParserService;
  let openaiService: OpenAIService;

  const mockOpenAIResponse = {
    choices: [
      {
        message: {
          content: JSON.stringify({
            locations: [
              { place: "Chicago, IL", context: "born" },
              {
                place: "Denver, CO",
                context: "grew up",
                description: "childhood years",
              },
              {
                place: "San Francisco, CA",
                context: "lived",
                description: "30 years",
              },
            ],
          }),
        },
      },
    ],
  };

  beforeEach(async () => {
    const mockOpenAI = {
      createChatCompletion: jest.fn().mockResolvedValue(mockOpenAIResponse),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        LocationParserService,
        {
          provide: OpenAIService,
          useValue: mockOpenAI,
        },
      ],
    }).compile();

    service = module.get<LocationParserService>(LocationParserService);
    openaiService = module.get<OpenAIService>(OpenAIService);
  });

  it("should be defined", () => {
    expect(service).toBeDefined();
  });

  it("should parse location text correctly", async () => {
    const locationsText =
      "John was born in Chicago, grew up in Denver, and lived in San Francisco for 30 years";
    const result = await service.parseLocationsText(locationsText, "John Doe");

    expect(result).toHaveLength(3);
    expect(result[0]).toEqual({ place: "Chicago, IL", context: "born" });
    expect(result[1]).toEqual({
      place: "Denver, CO",
      context: "grew up",
      description: "childhood years",
    });
    expect(result[2]).toEqual({
      place: "San Francisco, CA",
      context: "lived",
      description: "30 years",
    });
  });

  it("should handle simple fallback parsing", async () => {
    // Mock OpenAI to throw an error to trigger fallback
    jest
      .spyOn(openaiService, "createChatCompletion")
      .mockRejectedValue(new Error("API Error"));

    const locationsText = "born in Chicago, worked in New York";
    const result = await service.parseLocationsText(locationsText, "Jane Doe");

    expect(result.length).toBeGreaterThan(0);
    // Should use fallback parsing
  });

  it("should provide ultimate fallback for unparseable text", async () => {
    // Mock OpenAI to throw an error and no fallback matches
    jest
      .spyOn(openaiService, "createChatCompletion")
      .mockRejectedValue(new Error("API Error"));

    const locationsText = "some random text without clear locations";
    const result = await service.parseLocationsText(locationsText, "Bob Smith");

    expect(result).toHaveLength(1);
    expect(result[0].place).toBe("Location not specified");
    expect(result[0].context).toBe("lived");
    expect(result[0].description).toBe(locationsText);
  });
});
