import { describe, expect, it } from "vitest";
import { parseTopicLesson } from "@/lib/topic-lesson";

const good = {
  topic: "Postal rule",
  rule: "Acceptance by post is complete on posting.",
  elements: ["Post was a reasonable method"],
  traps: ["Applying it to emails"],
  tips: ["Check the method of communication"],
  check: { question: "Q?", options: ["A", "B", "C", "D"], answerIndex: 2, explanation: "Because." },
};

describe("parseTopicLesson", () => {
  it("accepts a complete lesson", () => {
    expect(parseTopicLesson(good)?.check.answerIndex).toBe(2);
  });
  it("rejects an answer index outside the options", () => {
    expect(parseTopicLesson({ ...good, check: { ...good.check, answerIndex: 4 } })).toBeNull();
  });
  it("rejects a lesson with no exam traps", () => {
    expect(parseTopicLesson({ ...good, traps: [] })).toBeNull();
  });
});
