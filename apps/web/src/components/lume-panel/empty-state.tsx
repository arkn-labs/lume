"use client";

import { useEffect, useState } from "react";
import { useAui } from "@assistant-ui/react";
import { CalendarDotIcon, CalendarDotsIcon, CaretRightIcon, FileMagnifyingGlassIcon, FileTextIcon, GavelIcon, ListChecksIcon, PencilLineIcon, QuotesIcon, WalletIcon, type AppIcon } from "@/components/ui/icons";
import { LumeLogo } from "@/components/lume-logo";
import type { CanvasSubject } from "@/components/shell/shell-context";
import { agendaCall } from "@/lib/agenda-client";
import { daySentence } from "@/lib/day-sentence";

type Suggestion = { icon: AppIcon; text: string };

const OFFICE: Suggestion[] = [
  { icon: CalendarDotsIcon, text: "O que tenho para hoje?" },
  { icon: GavelIcon, text: "Há publicações novas nos meus processos?" },
  { icon: WalletIcon, text: "Quanto tenho a receber este mês?" },
];

const BY_MODULE: Record<string, Suggestion[]> = {
  agenda: [
    { icon: CalendarDotsIcon, text: "O que tenho para hoje?" },
    { icon: ListChecksIcon, text: "Quais tarefas estão atrasadas?" },
    { icon: CalendarDotIcon, text: "Quais reuniões tenho esta semana?" },
  ],
  honorarios: [
    { icon: WalletIcon, text: "Quanto tenho a receber este mês?" },
    { icon: ListChecksIcon, text: "Quais parcelas estão atrasadas?" },
  ],
};

/** Only what the Lume can do from where the person is: it reads the case or document the canvas shows. */
function suggestionsFor(subject: CanvasSubject | null): Suggestion[] {
  if (subject?.kind === "case") return [
    { icon: FileMagnifyingGlassIcon, text: "Resuma este caso" },
    { icon: CalendarDotIcon, text: "Quais são os próximos prazos deste caso?" },
    { icon: PencilLineIcon, text: "Redija uma petição para este caso" },
  ];
  if (subject?.kind === "document") return [
    { icon: FileTextIcon, text: "Revise este documento" },
    { icon: QuotesIcon, text: "Confira as citações deste documento" },
    { icon: FileMagnifyingGlassIcon, text: "Resuma este documento" },
  ];
  if (subject?.kind === "module") return BY_MODULE[subject.slug.split(":")[0]] ?? OFFICE;
  return OFFICE;
}

function greeting(hour: number) {
  return hour < 5 ? "Boa noite" : hour < 12 ? "Bom dia" : hour < 18 ? "Boa tarde" : "Boa noite";
}


const DAY_KEY = "lume:day";

/** The last sentence this tab read, so a new conversation or a reload paints it at once. */
function storedDay(): string {
  try {
    const saved = JSON.parse(sessionStorage.getItem(DAY_KEY) ?? "null") as { date: string; text: string } | null;
    return saved?.date === new Date().toDateString() ? saved.text : "";
  } catch {
    return "";
  }
}

/**
 * One true sentence about the person's day, from their records: new court publications when Processos
 * is open to the office, the nearest deadline with its case, and the next meeting (`lib/day-sentence.ts`).
 */
function useDaySentence() {
  const [day, setDay] = useState(storedDay);
  useEffect(() => {
    let cancelled = false;
    const now = new Date();
    const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
    const night = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
    Promise.all([
      agendaCall("k5_agenda_list_activities", { kind: "task", openOnly: true, dueTo: today, limit: 5 }),
      agendaCall("k5_agenda_list_activities", { kind: "meeting", status: "pending", from: now.toISOString(), to: night.toISOString(), limit: 1 }),
      // Processos is an extra module: without it the call is refused, and the sentence leaves it out.
      agendaCall("k5_judicial_list_alerts", { unreadOnly: true, limit: 20 }).catch(() => null),
    ]).then(async ([tasks, meetings, alerts]) => {
      const first = [...tasks.activities].filter(task => task.dueOn).sort((a, b) => a.dueOn!.localeCompare(b.dueOn!))[0];
      const cases = first?.caseId ? await agendaCall("k5_vault_list_cases", {}).catch(() => null) : null;
      if (cancelled) return;
      const fresh = alerts?.alerts.filter(alert => alert.eventKind === "new_publication" && !alert.read) ?? null;
      const next = meetings.activities[0]?.startsAt;
      const text = daySentence({
        today,
        publications: fresh && { count: fresh.length, caseName: fresh[0]?.caseName ?? null },
        tasks: { count: tasks.total, first: first ? { title: first.title, dueOn: first.dueOn!, caseName: cases?.cases.find(item => item.id === first.caseId)?.name ?? null } : null },
        meetings: { count: meetings.total, nextTime: next ? new Date(next).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }) : null },
      });
      setDay(text);
      try { sessionStorage.setItem(DAY_KEY, JSON.stringify({ date: now.toDateString(), text })); } catch { /* Only a faster first paint is lost. */ }
    }).catch(() => undefined);
    return () => { cancelled = true; };
  }, []);
  return day;
}

/** The empty conversation, aligned with the Horizon command aesthetic: centered emblem, greeting, real day sentence, and bento suggestions. */
export function EmptyState({ userName, subject }: { userName: string; subject: CanvasSubject | null }) {
  const aui = useAui();
  const sentence = useDaySentence();
  const firstName = userName.trim().split(/\s+/)[0];
  const suggestions = suggestionsFor(subject);
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-6 py-6 text-center">
      <div className="flex flex-col items-center gap-2.5">
        <span aria-hidden="true" className="grid size-11 place-items-center rounded-[14px] border border-border bg-card/85 text-foreground shadow-(--shadow-float) backdrop-blur-md">
          <LumeLogo className="h-5 text-foreground" />
        </span>
        <p suppressHydrationWarning className="text-[12.5px] font-medium text-muted-foreground">
          {greeting(new Date().getHours())}{firstName ? `, ${firstName}` : ""}
        </p>
        <h2 className="font-serif text-[24px] leading-[1.2] font-normal tracking-[-0.02em] text-balance text-foreground sm:text-[26px]">
          Em que a Justisia pode ajudar?
        </h2>
        <p className="min-h-[1.6em] max-w-[48ch] text-[14px] leading-[1.6] text-pretty text-muted-foreground">
          {sentence}
        </p>
      </div>
      <div className="@container w-full max-w-[620px]">
        <ul aria-label="Sugestões" className="grid grid-cols-1 gap-2 @[480px]:grid-cols-2">
          {suggestions.map(({ icon: Icon, text }, index) => (
            <li key={text} className={suggestions.length % 2 === 1 && index === suggestions.length - 1 ? "@[480px]:col-span-2" : undefined}>
              <button
                type="button"
                onClick={() => {
                  const composer = aui.composer();
                  const draft = composer.getState().text;
                  composer.setText(draft.trim() ? `${draft}\n${text}` : text);
                  document.querySelector<HTMLTextAreaElement>('textarea[aria-label="Peça algo à Justisia"]')?.focus();
                }}
                className="group flex min-h-11 w-full items-center gap-3 rounded-[14px] border border-border bg-card/80 px-3.5 py-2.5 text-left text-[13.5px] leading-snug text-foreground/90 outline-none backdrop-blur-sm transition-all duration-150 ease-(--ease) hover:border-border-strong hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring max-md:min-h-12 max-md:text-[14.5px]"
              >
                <span className="grid size-7 shrink-0 place-items-center rounded-[9px] border border-border/70 bg-muted/60 text-muted-foreground transition-colors duration-150 ease-(--ease) group-hover:border-border-strong group-hover:text-foreground" aria-hidden="true">
                  <Icon className="size-3.5" aria-hidden="true" />
                </span>
                <span className="min-w-0 flex-1">{text}</span>
                <CaretRightIcon className="size-3.5 shrink-0 text-subtle-foreground transition-transform duration-150 ease-(--ease) group-hover:translate-x-0.5 group-hover:text-foreground" aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
