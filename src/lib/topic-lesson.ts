// Interactive "Rule & exam tips" lesson for a planned task: shape + validation.
// Pure so the guard on AI output is unit-testable.

export interface TopicLesson {
  topic: string;
  rule: string;
  authority?: string;
  elements: string[];
  traps: string[];
  tips: string[];
  check: {
    question: string;
    options: string[];
    answerIndex: number;
    explanation: string;
  };
}

const str = (v: unknown, max = 900): string | null =>
  typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null;

const list = (v: unknown, maxItems = 5): string[] =>
  Array.isArray(v)
    ? v.map((x) => str(x, 400)).filter((x): x is string => x !== null).slice(0, maxItems)
    : [];

/** Returns a safe lesson, or null when the model output is unusable. */
export function parseTopicLesson(raw: unknown): TopicLesson | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const topic = str(r["topic"], 160);
  const rule = str(r["rule"]);
  const c = (r["check"] ?? null) as Record<string, unknown> | null;
  const question = str(c?.["question"]);
  const options = list(c?.["options"], 5);
  const answerIndex = c?.["answerIndex"];
  const explanation = str(c?.["explanation"]);
  const elements = list(r["elements"]);
  const traps = list(r["traps"]);
  const tips = list(r["tips"]);
  if (!topic || !rule || !question || !explanation) return null;
  if (options.length < 3) return null;
  if (typeof answerIndex !== "number" || !Number.isInteger(answerIndex)) return null;
  if (answerIndex < 0 || answerIndex >= options.length) return null;
  if (elements.length === 0 || traps.length === 0 || tips.length === 0) return null;
  const authority = str(r["authority"], 240);
  return {
    topic,
    rule,
    ...(authority ? { authority } : {}),
    elements,
    traps,
    tips,
    check: { question, options, answerIndex, explanation },
  };
}
