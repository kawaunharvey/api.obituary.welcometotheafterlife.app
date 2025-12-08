import { NotFoundException } from "@nestjs/common";
import { CaptionGeneratorService } from "./caption-generator.service";
import { PrismaService } from "@/prisma/prisma.service";
import { OpenAIService } from "./openai.service";
import { Tone } from "@prisma/client";

describe("CaptionGeneratorService", () => {
  let service: CaptionGeneratorService;
  let prisma: jest.Mocked<PrismaService>;
  let openai: jest.Mocked<OpenAIService>;

  beforeEach(() => {
    prisma = {
      obituaryDraft: {
        findUnique: jest.fn(),
      },
      obituaryCaption: {
        upsert: jest.fn(),
        findUnique: jest.fn(),
      },
      promptLog: {
        create: jest.fn(),
      },
    } as unknown as jest.Mocked<PrismaService>;

    openai = {
      createChatCompletion: jest.fn(),
      calculateCost: jest.fn().mockReturnValue(42),
    } as unknown as jest.Mocked<OpenAIService>;

    service = new CaptionGeneratorService(prisma, openai);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  it("creates and stores three caption variants", async () => {
    (prisma.obituaryDraft.findUnique as jest.Mock).mockResolvedValue({
      id: "draft-1",
      sessionId: "session-1",
      tone: "Traditional" as Tone,
      length: "Standard",
      content: "John Doe lived a life filled with kindness and curiosity.",
      session: { deceasedFullName: "John Doe" },
    } as any);

    (openai.createChatCompletion as jest.Mock).mockResolvedValue({
      choices: [
        {
          message: {
            content: JSON.stringify({
              captions: [
                {
                  slug: "short",
                  text: "John's life radiated kindness and warmth.",
                },
                {
                  slug: "medium",
                  text: "John's gentle spirit touched everyone. He shared kindness and curiosity in every chapter of his journey.",
                },
                {
                  slug: "long",
                  text: "John's generous heart uplifted his family and friends. He spent his years sharing curiosity, warmth, and laughter. His legacy is one of grace and steadfast love.",
                },
              ],
            }),
          },
        },
      ],
      usage: { prompt_tokens: 10, completion_tokens: 20 },
    } as any);

    (prisma.obituaryCaption.upsert as jest.Mock).mockResolvedValue({
      id: "caption-1",
      draftId: "draft-1",
      captionText: "[]",
      createdAt: new Date("2024-01-01T00:00:00.000Z"),
    } as any);

    const result = await service.generateCaptions("draft-1");

    expect(openai.createChatCompletion).toHaveBeenCalledTimes(1);
    expect(prisma.obituaryCaption.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { draftId: "draft-1" },
        create: expect.objectContaining({ draftId: "draft-1" }),
        update: expect.any(Object),
      }),
    );
    expect(prisma.promptLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          sessionId: "session-1",
          draftId: "draft-1",
        }),
      }),
    );
    expect(result.draftId).toBe("draft-1");
  });

  it("throws when no captions are stored", async () => {
    (prisma.obituaryCaption.findUnique as jest.Mock).mockResolvedValue(
      null as any,
    );

    await expect(service.getCaptions("missing")).rejects.toThrow(
      NotFoundException,
    );
  });
});
