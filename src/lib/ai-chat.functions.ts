import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { chatInputSchema, SYSTEM_PROMPT } from "./ai-chat";

export type ChatReply = { reply: string } | { error: string };

export const askAssistant = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => chatInputSchema.parse(d))
  .handler(async ({ data, context }): Promise<ChatReply> => {
    const { streamResponse, GatewayError, PaymentRequiredError, RateLimitError } = await import("@lovable.dev/ai-gateway");
    const question = data.messages[data.messages.length - 1]?.content ?? "";
    let reply = "";
    try {
      const stream = await streamResponse({
        model: "openai/gpt-6-astra",
        instructions: SYSTEM_PROMPT,
        input: data.messages.map((m) => ({ role: m.role, content: m.content })),
        reasoning: { effort: "low" },
      });
      for await (const event of stream) {
        if (event.type === "response.output_text.delta") reply += event.delta;
      }
    } catch (error) {
      console.error("[ai-chat]", error);
      if (error instanceof PaymentRequiredError) return { error: "انتهى رصيد الذكاء الاصطناعي في مساحة العمل." };
      if (error instanceof RateLimitError) return { error: "طلبات كثيرة في وقت قصير. انتظر قليلًا ثم أعد المحاولة." };
      if (error instanceof GatewayError) return { error: "تعذّر الحصول على جواب الآن. أعد المحاولة بعد لحظات." };
      return { error: "حدث خطأ غير متوقع." };
    }
    reply = reply.trim();
    if (!reply) return { error: "لم يصل جواب من النموذج. أعد المحاولة." };

    const { error: saveError } = await context.supabase.from("workflow_runs").insert({
      user_id: context.userId,
      status: "completed",
      input: { prompt: question, execution_mode: "lovable_ai" },
      output: { final: reply, model: "openai/gpt-6-astra" },
      started_at: new Date().toISOString(),
      completed_at: new Date().toISOString(),
    });
    if (saveError) console.error("[ai-chat] save failed", saveError.message);
    return { reply };
  });
