// Interactive "Rule & exam tips" lesson opened from a Today task card:
// 1) the main rule, 2) examiner traps and tips, 3) a one-question check.
import { useEffect, useState } from "react";
import { BookOpenCheck, CheckCircle2, Lightbulb, Loader2, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { supabase } from "@/integrations/supabase/client";
import type { TopicLesson } from "@/lib/topic-lesson";
import type { ScheduledTask } from "@/lib/plan/types";

const STEPS = ["The rule", "Exam tips", "Quick check"] as const;

export function TopicLessonSheet({
  task,
  open,
  onOpenChange,
  onPractice,
}: {
  task: ScheduledTask;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onPractice: () => void;
}) {
  const [lesson, setLesson] = useState<TopicLesson | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [step, setStep] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const { data } = await supabase.auth.getSession();
      const token = data.session?.access_token;
      if (!token) throw new Error("Please sign in again.");
      const res = await fetch("/api/lesson", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ module: task.module, subtopic: task.subtopic ?? "", title: task.title }),
      });
      const body = (await res.json().catch(() => ({}))) as { lesson?: TopicLesson; error?: string };
      if (!res.ok || !body.lesson) throw new Error(body.error ?? "This lesson couldn't be prepared.");
      setLesson(body.lesson);
    } catch (e) {
      setError(e instanceof Error ? e.message : "This lesson couldn't be prepared.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (open && !lesson && !loading && !error) void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="w-full overflow-y-auto sm:max-w-lg">
        <SheetHeader>
          <SheetTitle className="text-left">{lesson?.topic ?? task.subtopic ?? task.module}</SheetTitle>
          <SheetDescription className="text-left">Rule & exam tips · about 4 min</SheetDescription>
        </SheetHeader>

        <div className="mt-4 grid grid-cols-3 gap-1.5" aria-label="Lesson progress">
          {STEPS.map((s, i) => (
            <button
              key={s}
              type="button"
              disabled={!lesson}
              onClick={() => setStep(i)}
              className={`rounded-full px-2 py-1.5 text-[11px] font-medium transition-colors ${
                i === step ? "bg-pink/15 text-pink" : "bg-foreground/[0.05] text-muted-foreground"
              }`}
            >
              {i + 1}. {s}
            </button>
          ))}
        </div>

        <div className="mt-5 px-1 pb-6">
          {loading && (
            <p className="flex items-center gap-2 text-[13px] text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" /> Preparing your lesson…
            </p>
          )}
          {error && !loading && (
            <div className="space-y-3">
              <p className="text-[13px] text-muted-foreground">{error}</p>
              <Button variant="outline" className="rounded-full" onClick={() => void load()}>Try again</Button>
            </div>
          )}

          {lesson && step === 0 && (
            <div className="space-y-4">
              <p className="text-[14px] leading-relaxed text-foreground">{lesson.rule}</p>
              {lesson.authority && (
                <p className="rounded-xl bg-foreground/[0.04] px-3 py-2 text-[12px] text-muted-foreground">
                  <span className="font-medium text-foreground">Authority: </span>{lesson.authority}
                </p>
              )}
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">To apply it, check</div>
                <ul className="mt-2 space-y-1.5">
                  {lesson.elements.map((e, i) => (
                    <li key={i} className="flex gap-2 text-[13px] text-foreground/90">
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-blue" />{e}
                    </li>
                  ))}
                </ul>
              </div>
              <Button className="w-full rounded-full" onClick={() => setStep(1)}>Next: exam tips</Button>
            </div>
          )}

          {lesson && step === 1 && (
            <div className="space-y-4">
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-wider text-pink">Examiner traps</div>
                <ul className="mt-2 space-y-1.5">
                  {lesson.traps.map((t, i) => (
                    <li key={i} className="flex gap-2 text-[13px] text-foreground/90">
                      <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-pink" />{t}
                    </li>
                  ))}
                </ul>
              </div>
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Exam tips</div>
                <ul className="mt-2 space-y-1.5">
                  {lesson.tips.map((t, i) => (
                    <li key={i} className="flex gap-2 text-[13px] text-foreground/90">
                      <Lightbulb className="mt-0.5 h-4 w-4 shrink-0 text-violet" />{t}
                    </li>
                  ))}
                </ul>
              </div>
              <Button className="w-full rounded-full" onClick={() => setStep(2)}>Next: quick check</Button>
            </div>
          )}

          {lesson && step === 2 && (
            <div className="space-y-3">
              <p className="text-[13.5px] leading-relaxed text-foreground">{lesson.check.question}</p>
              {lesson.check.options.map((o, i) => {
                const answered = picked !== null;
                const correct = i === lesson.check.answerIndex;
                const style = !answered
                  ? "border-border/60 hover:border-pink/40"
                  : correct
                    ? "border-blue/60 bg-blue/10"
                    : i === picked
                      ? "border-pink/60 bg-pink/10"
                      : "border-border/40 opacity-60";
                return (
                  <button
                    key={i}
                    type="button"
                    disabled={answered}
                    onClick={() => setPicked(i)}
                    className={`w-full rounded-xl border px-3 py-2.5 text-left text-[13px] transition-colors ${style}`}
                  >
                    <span className="mr-2 font-semibold">{String.fromCharCode(65 + i)}.</span>{o}
                  </button>
                );
              })}
              {picked !== null && (
                <div className="rounded-xl bg-foreground/[0.04] p-3 text-[12.5px] text-foreground/90">
                  <p className="font-medium">
                    {picked === lesson.check.answerIndex ? "Correct." : `Not quite — the answer is ${String.fromCharCode(65 + lesson.check.answerIndex)}.`}
                  </p>
                  <p className="mt-1 text-muted-foreground">{lesson.check.explanation}</p>
                </div>
              )}
              {picked !== null && (
                <Button
                  className="w-full rounded-full bg-gradient-pink-blue text-primary-foreground"
                  onClick={() => { onOpenChange(false); onPractice(); }}
                >
                  <BookOpenCheck className="mr-2 h-4 w-4" /> Got it — start the session
                </Button>
              )}
            </div>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
