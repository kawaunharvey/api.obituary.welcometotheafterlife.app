import { Injectable, Logger } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import OpenAI from "openai";
import { encoding_for_model } from "tiktoken";

@Injectable()
export class OpenAIService {
  private readonly logger = new Logger(OpenAIService.name);
  private readonly client: OpenAI;
  private readonly model: string;
  private readonly encoding: any;

  constructor(private configService: ConfigService) {
    this.client = new OpenAI({
      apiKey: this.configService.get("OPENAI_API_KEY"),
      organization: this.configService.get("OPENAI_ORG_ID"),
    });
    this.model = this.configService.get("OPENAI_MODEL", "gpt-4o-mini");

    try {
      this.encoding = encoding_for_model("gpt-4o-mini" as any);
    } catch (error) {
      this.logger.warn("Failed to load tiktoken encoding, using fallback");
      this.encoding = null;
    }
  }

  async createChatCompletion(
    messages: OpenAI.Chat.ChatCompletionMessageParam[],
    options?: Partial<OpenAI.Chat.ChatCompletionCreateParams>,
  ): Promise<OpenAI.Chat.ChatCompletion> {
    try {
      const response = await this.client.chat.completions.create({
        model: this.model,
        messages,
        temperature: Number.parseFloat(
          this.configService.get("OPENAI_TEMPERATURE", "0.7"),
        ),
        max_tokens: Number.parseInt(
          this.configService.get("OPENAI_MAX_TOKENS", "2000"),
        ),
        stream: false,
        ...options,
      });

      return response as OpenAI.Chat.ChatCompletion;
    } catch (error) {
      this.logger.error("OpenAI API error:", error);
      throw error;
    }
  }

  countTokens(text: string): number {
    if (!this.encoding) {
      // Fallback: rough estimate of 4 characters per token
      return Math.ceil(text.length / 4);
    }
    return this.encoding.encode(text).length;
  }

  calculateCost(promptTokens: number, completionTokens: number): number {
    const inputCost = Number.parseFloat(
      this.configService.get("GPT4O_MINI_INPUT_COST_PER_1M", "0.15"),
    );
    const outputCost = Number.parseFloat(
      this.configService.get("GPT4O_MINI_OUTPUT_COST_PER_1M", "0.6"),
    );

    const promptCostMicros = (promptTokens / 1_000_000) * inputCost * 1_000_000;
    const completionCostMicros =
      (completionTokens / 1_000_000) * outputCost * 1_000_000;

    return Math.round(promptCostMicros + completionCostMicros);
  }

  async createStreamingCompletion(
    messages: OpenAI.Chat.ChatCompletionMessageParam[],
    onChunk: (chunk: string) => void,
  ) {
    const stream = await this.client.chat.completions.create({
      model: this.model,
      messages,
      temperature: 0.7,
      stream: true,
    });

    let fullContent = "";
    for await (const chunk of stream) {
      const content = chunk.choices[0]?.delta?.content || "";
      if (content) {
        fullContent += content;
        onChunk(content);
      }
    }

    return fullContent;
  }
}
