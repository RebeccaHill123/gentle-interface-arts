import { createFileRoute } from "@tanstack/react-router";
import { createClient } from "@supabase/supabase-js";
import {
  DENIAL_MESSAGES,
  bearerToken,
  denialResponse,
  resolveEntitlementForUser,
  type EntitlementClient,
} from "@/lib/entitlement";
import { parseTopicLesson } from "@/lib/topic-lesson";
import { GatewayError, RateLimitError, streamResponse } from "@lovable.dev/ai-gateway";

type Exam = "SQE1" | "UBE" | "MPRE" | "ACCA";

function examFromPlan(input: Record<string, unknown> | null): Exam {
  const t = typeof input?.["examType"] === "string" ? input["examType"] : "";
  const p = typeof input?.["examPath"] === "string" ? input["examPath"] : "";
  if (t === "ACCA" || p === "ACCA_PAPERS") return "ACCA";
  if (t === "MPRE" || p === "MPRE_FULL") return "MPRE";
  if (t === "UBE" || p.startsWith("UBE")) return "UBE";
  return "SQE1";
}

const EXAM_CONTEXT: Record<Exam, string> = {
  SQE1: "the SRA's SQE1 (FLK1/FLK2) single-best-answer exam, law of England and Wales",
  UBE: "the U.S. Uniform Bar Exam (MBE multiple choice), U.S. law",
  MPRE: "the MPRE professional responsibility exam (ABA Model Rules)",
  ACCA: "ACCA exams, applying IFRS / UK tax as relevant to the paper",
};

const clip = (v: unknown, max: number) =>
  typeof v === "string" ? v.trim().slice(0, max) : "";

export const Route = createFileRoute("/api/lesson")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const json = (status: number, body: unknown) =>
          new Response(JSON.stringify(body), {
            status,
            headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
          });
        const unavailable = () =>
          json(502, { error: "This lesson couldn't be prepared right now. Please try again." });
        try {
          const url = process.env["SUPABASE_URL"];
          const key = process.env["SUPABASE_PUBLISHABLE_KEY"];
          const token = bearerToken(request.headers.get("authorization"));
          if (!token) {
            return denialResponse({ ok: false, status: 401, code: "unauthenticated", message: DENIAL_MESSAGES.unauthenticated });
          }
          if (!url || !key) {
            console.error("lesson: env missing");
            return unavailable();
          }
          const supabase = createClient(url, key, {
            global: { headers: { Authorization: `Bearer ${token}` } },
            auth: { persistSession: false, autoRefreshToken: false },
          });
          const { data: claims, error: claimsError } = await supabase.auth.getClaims(token);
          const userId = (claims?.claims?.sub as string | undefined) ?? null;
          if (claimsError || !userId) {
            return denialResponse({ ok: false, status: 401, code: "unauthenticated", message: DENIAL_MESSAGES.unauthenticated });
          }
          const entitlement = await resolveEntitlementForUser(supabase as unknown as EntitlementClient, userId);
          if (!entitlement.ok) return denialResponse(entitlement);

          const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
          const module = clip(body?.["module"], 120);
          const subtopic = clip(body?.["subtopic"], 160);
          const title = clip(body?.["title"], 200);
          if (!module && !subtopic && !title) return json(400, { error: "Missing topic" });

          const { data: planRow } = await supabase
            .from("user_plans").select("plan").eq("user_id", userId).maybeSingle();
          const planJson = (planRow?.plan ?? null) as Record<string, unknown> | null;
          const exam = examFromPlan((planJson?.["input"] ?? null) as Record<string, unknown> | null);

          const system = `You write short interactive revision lessons for ${EXAM_CONTEXT[exam]}.
Return ONLY a JSON object with this shape:
{"topic": string, "rule": string (the main rule in 2-4 plain-English sentences), "authority": string (the key statute, case or rule; omit if unsure), "elements": string[] (3-4 elements/conditions to apply the rule), "traps": string[] (2-3 classic examiner distractors students fall for), "tips": string[] (2-3 exam technique tips: stem keywords to spot, how to eliminate options fast), "check": {"question": string (a short exam-style scenario), "options": string[] (exactly ${exam === "UBE" || exam === "MPRE" ? 4 : 5} options), "answerIndex": number (0-based), "explanation": string (why the answer is right and the trap in the best distractor)}}
Rules: be accurate; never invent authorities or case names — use an empty string for "authority" if unsure. No emojis, no filler. Each list item under 30 words.`;
          const user = `Task: ${title}\nSubject: ${module}${subtopic ? `\nSub-topic: ${subtopic}` : ""}\nTeach the single most examinable rule for this task.`;

          const n = exam === "UBE" || exam === "MPRE" ? 4 : 5;
          const strs = { type: "array", items: { type: "string" } };
          const schema = {
            type: "object",
            additionalProperties: false,
            required: ["topic", "rule", "authority", "elements", "traps", "tips", "check"],
            properties: {
              topic: { type: "string" },
              rule: { type: "string" },
              authority: { type: "string" },
              elements: strs,
              traps: strs,
              tips: strs,
              check: {
                type: "object",
                additionalProperties: false,
                required: ["question", "options", "answerIndex", "explanation"],
                properties: {
                  question: { type: "string" },
                  options: { type: "array", items: { type: "string" }, minItems: n, maxItems: n },
                  answerIndex: { type: "integer" },
                  explanation: { type: "string" },
                },
              },
            },
          };
          let content = "";
          try {
            const stream = await streamResponse({
              model: "openai/gpt-6.1-sol",
              input: [
                { role: "system", content: system },
                { role: "user", content: user },
              ],
              text: { format: { type: "json_schema", name: "topic_lesson", schema, strict: true } },
            });
            for await (const ev of stream) {
              if (ev.type === "response.output_text.delta") content += ev.delta;
            }
          } catch (e) {
            if (e instanceof GatewayError) {
              console.error("lesson AI error", e.code, e.httpStatus, e.ids);
              if (e instanceof RateLimitError) return json(429, { error: "Lots of requests right now. Try again in a moment." });
              return unavailable();
            }
            throw e;
          }
          const cleaned = content.trim();
          let parsed: unknown = null;
          try { parsed = JSON.parse(cleaned); } catch { parsed = null; }
          const lesson = parseTopicLesson(parsed);
          if (!lesson) {
            console.error("lesson: unusable model output");
            return unavailable();
          }
          return json(200, { lesson });
        } catch (e) {
          console.error("lesson error", e);
          return unavailable();
        }
      },
    },
  },
});
