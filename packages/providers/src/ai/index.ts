import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { embedMany, generateObject, streamText } from "ai";
import { z } from "zod";

export interface DocumentMetadata {
  summary: string;
  keyTopics: string[];
  suggestedQuestions: string[];
}

export interface GroundingChunk {
  index: number;
  content: string;
  pageNumber: number | null;
  sectionTitle: string | null;
}

export interface ChatHistoryItem {
  role: "user" | "assistant";
  content: string;
}

export interface AiProvider {
  embedTexts(texts: string[]): Promise<number[][]>;
  embedQuery(text: string): Promise<number[]>;
  generateDocumentMetadata(text: string, fileName: string): Promise<DocumentMetadata>;
  streamGroundedAnswer(args: {
    question: string;
    history: ChatHistoryItem[];
    chunks: GroundingChunk[];
  }): AsyncIterable<string>;
}

export interface AiProviderOptions {
  apiKey?: string;
  chatModel?: string;
  summaryModel?: string;
  embeddingModel?: string;
  dimensions?: number;
}

const EMBED_BATCH_SIZE = 100;
const MAX_RETRIES = 4;

const MetadataSchema = z.object({
  summary: z.string().describe("Concise 2-4 sentence summary of the document"),
  keyTopics: z.array(z.string()).min(3).max(6).describe("3-6 key topics covered"),
  suggestedQuestions: z.array(z.string()).length(3).describe("Exactly 3 questions a reader would ask"),
});

function isRetryable(err: unknown): boolean {
  const status = (err as { statusCode?: number })?.statusCode;
  return status === 429 || (typeof status === "number" && status >= 500);
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function createAiProvider(options: AiProviderOptions = {}): AiProvider {
  const apiKey = options.apiKey ?? process.env.GOOGLE_GENERATIVE_AI_API_KEY;
  if (!apiKey) throw new Error("GOOGLE_GENERATIVE_AI_API_KEY is required");
  const google = createGoogleGenerativeAI({ apiKey });
  const chatModelId = options.chatModel ?? process.env.GEMINI_CHAT_MODEL ?? "gemini-2.5-flash";
  const summaryModelId = options.summaryModel ?? process.env.GEMINI_SUMMARY_MODEL ?? "gemini-2.5-flash-lite";
  const embeddingModelId =
    options.embeddingModel ?? process.env.GEMINI_EMBEDDING_MODEL ?? "gemini-embedding-001";
  const dimensions = options.dimensions ?? 768;
  const embeddingModel = google.textEmbeddingModel(embeddingModelId);

  async function embedBatch(values: string[], taskType: "RETRIEVAL_DOCUMENT" | "RETRIEVAL_QUERY") {
    let lastErr: unknown;
    for (let attempt = 0; attempt < MAX_RETRIES; attempt++) {
      try {
        const { embeddings } = await embedMany({
          model: embeddingModel,
          values,
          maxRetries: 0,
          providerOptions: { google: { outputDimensionality: dimensions, taskType } },
        });
        return embeddings;
      } catch (err) {
        lastErr = err;
        if (!isRetryable(err) || attempt === MAX_RETRIES - 1) throw err;
        await sleep(1000 * 2 ** attempt + Math.random() * 250);
      }
    }
    throw lastErr;
  }

  return {
    async embedTexts(texts: string[]): Promise<number[][]> {
      const out: number[][] = [];
      for (let i = 0; i < texts.length; i += EMBED_BATCH_SIZE) {
        const batch = await embedBatch(texts.slice(i, i + EMBED_BATCH_SIZE), "RETRIEVAL_DOCUMENT");
        out.push(...batch);
      }
      return out;
    },

    async embedQuery(text: string): Promise<number[]> {
      const [embedding] = await embedBatch([text], "RETRIEVAL_QUERY");
      if (!embedding) throw new Error("Embedding request returned no vector");
      return embedding;
    },

    async generateDocumentMetadata(text: string, fileName: string): Promise<DocumentMetadata> {
      const { object } = await generateObject({
        model: google.chat(summaryModelId),
        schema: MetadataSchema,
        prompt: `Summarize this document ("${fileName}") so a first-time reader grasps it in seconds.\n\n${text.slice(0, 12000)}`,
      });
      return object;
    },

    streamGroundedAnswer({ question, history, chunks }): AsyncIterable<string> {
      const context = chunks
        .map((c) => `[${c.index}] (page ${c.pageNumber ?? "?"}) ${c.sectionTitle ?? ""}\n${c.content}`)
        .join("\n\n");
      const { textStream } = streamText({
        model: google.chat(chatModelId),
        temperature: 0.1,
        system: [
          "You answer questions using ONLY the numbered context passages below.",
          "Every factual claim must carry an inline citation like [1] or [2].",
          "If the passages do not contain the answer, say exactly: \"I couldn't find this in your documents.\" and stop.",
          "Never use outside knowledge, never guess, never invent page numbers, and never cite a passage number that was not provided.",
        ].join(" "),
        messages: [
          ...history.map((h) => ({ role: h.role as "user" | "assistant", content: h.content })),
          { role: "user" as const, content: `Question: ${question}\n\nContext passages:\n${context}` },
        ],
      });
      return textStream;
    },
  };
}
