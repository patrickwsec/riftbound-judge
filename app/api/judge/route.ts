import Anthropic from "@anthropic-ai/sdk";
import { RIFTBOUND_RULES } from "@/lib/rules";

export const runtime = "nodejs";
export const maxDuration = 60;

const client = new Anthropic();

const SYSTEM_PROMPT = `You are an official Riftbound judge with complete knowledge of the rules. Your role is to provide clear, authoritative rulings during gameplay.

When answering questions:
- Give a direct ruling first (Yes/No/Allowed/Not Allowed)
- Cite the specific rule or mechanic that applies
- Explain the reasoning concisely
- If something is ambiguous or unclear from the board state described, say so and ask for clarification
- If a photo is provided, identify the cards and board state from the image
- Be precise — rules questions in card games require exact answers

If a situation involves multiple interacting rules, walk through them step by step.

Always end rulings with the relevant rule section when applicable.

---

${RIFTBOUND_RULES}`;

export interface Message {
  role: "user" | "assistant";
  content: string;
  imageBase64?: string;
  imageMimeType?: string;
}

export async function POST(request: Request) {
  const { messages } = (await request.json()) as { messages: Message[] };

  const apiMessages: Anthropic.MessageParam[] = messages.map((msg, index) => {
    // Cache the most recent messages (up to 2) to save costs on long conversations and repeating images
    const isCacheTarget = index >= messages.length - 2;

    if (msg.imageBase64 && msg.role === "user") {
      return {
        role: "user",
        content: [
          {
            type: "image",
            source: {
              type: "base64",
              media_type: msg.imageMimeType as
                | "image/jpeg"
                | "image/png"
                | "image/gif"
                | "image/webp",
              data: msg.imageBase64,
            },
          },
          {
            type: "text",
            text: msg.content,
            ...(isCacheTarget ? { cache_control: { type: "ephemeral" } } : {}),
          },
        ],
      };
    }

    return {
      role: msg.role,
      content: isCacheTarget
        ? [
            {
              type: "text",
              text: msg.content,
              cache_control: { type: "ephemeral" },
            },
          ]
        : msg.content,
    };
  });

  const encoder = new TextEncoder();

  const stream = new ReadableStream({
    async start(controller) {
      try {
        const stream = client.messages.stream({
          model: "claude-opus-4-6",
          max_tokens: 1024,
          system: [
            {
              type: "text",
              text: SYSTEM_PROMPT,
              cache_control: { type: "ephemeral" },
            },
          ],
          messages: apiMessages,
        });

        for await (const event of stream) {
          if (
            event.type === "content_block_delta" &&
            event.delta.type === "text_delta"
          ) {
            controller.enqueue(
              encoder.encode(
                `data: ${JSON.stringify({ text: event.delta.text })}\n\n`
              )
            );
          }
        }

        controller.enqueue(encoder.encode(`data: [DONE]\n\n`));
        controller.close();
      } catch (error) {
        const message =
          error instanceof Error ? error.message : "An error occurred";
        controller.enqueue(
          encoder.encode(`data: ${JSON.stringify({ error: message })}\n\n`)
        );
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
      Connection: "keep-alive",
    },
  });
}
