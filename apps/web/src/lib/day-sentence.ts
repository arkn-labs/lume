/**
 * The one sentence about the person's day that opens an empty conversation, built only from their
 * records, in this order: new court publications (when Processos is open to the office), the nearest
 * deadline with its case, and the next meeting. "Chegou uma publicação nova do caso Silva e a tarefa
 * "Réplica" do caso Silva vence hoje."
 */
export type DayFacts = {
  /** Unread new publications; null when Processos is not available to the office. */
  publications: { count: number; caseName: string | null } | null;
  /** Open tasks due until today, the earliest first. */
  tasks: { count: number; first: { title: string; dueOn: string; caseName: string | null } | null };
  /** Pending meetings for the rest of today. */
  meetings: { count: number; nextTime: string | null };
  today: string;
};

const short = (value: string, max = 60) => value.length > max ? `${value.slice(0, max - 1).trimEnd()}…` : value;
const ofCase = (name: string | null) => name ? ` do caso ${short(name, 40)}` : "";

function publicationPart(publications: DayFacts["publications"]) {
  if (!publications?.count) return null;
  return publications.count === 1
    ? `chegou uma publicação nova${ofCase(publications.caseName)}`
    : `chegaram ${publications.count} publicações novas`;
}

function taskPart({ count, first }: DayFacts["tasks"], today: string) {
  if (!count) return null;
  if (count === 1 && first) {
    const task = `a tarefa “${short(first.title)}”${ofCase(first.caseName)}`;
    return first.dueOn < today ? `${task} está atrasada` : `${task} vence hoje`;
  }
  return `${count} tarefas vencem até hoje`;
}

function meetingPart({ count, nextTime }: DayFacts["meetings"]) {
  if (!count || !nextTime) return null;
  return count > 1 ? `há ${count} reuniões, a próxima às ${nextTime}` : `há uma reunião às ${nextTime}`;
}

function joined(parts: string[]) {
  return parts.length > 1 ? `${parts.slice(0, -1).join(", ")} e ${parts.at(-1)}` : parts[0];
}

export function daySentence(facts: DayFacts): string {
  const parts = [publicationPart(facts.publications), taskPart(facts.tasks, facts.today), meetingPart(facts.meetings)].filter((part): part is string => Boolean(part));
  const line = parts.length ? joined(parts) : "nada vence hoje na sua agenda";
  return `${line.charAt(0).toUpperCase()}${line.slice(1)}.`;
}
