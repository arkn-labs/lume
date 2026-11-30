import { BellIcon, BriefcaseIcon, CalculatorIcon, CalendarBlankIcon, ChatCircleIcon, ChatIcon, ChatsIcon, EnvelopeIcon, FileTextIcon, FolderIcon, GavelIcon, GlobeIcon, NotebookIcon, QuestionIcon, QuotesIcon, ScalesIcon, ShieldIcon, SlidersHorizontalIcon, SparkleIcon, UserIcon, UsersIcon, WalletIcon, type AppIcon } from "@/components/ui/icons";
import type { ToolModule } from "@/lib/chat-status";
import type { CanvasSubject } from "@/components/shell/shell-context";
import { placeOf } from "@/components/shell/places";

/** The icon each module shows on its plan step and approval card. */
export const MODULE_ICONS: Record<ToolModule, AppIcon> = {
  case_pages: FileTextIcon, case_tasks: CalendarBlankIcon,
  vault: FolderIcon, knowledge: FolderIcon, runs: FileTextIcon, artifacts: FileTextIcon, conversations: ChatsIcon, memory: NotebookIcon,
  citations: QuotesIcon, ui: SparkleIcon, session: UserIcon, platform: ShieldIcon, judicial: GavelIcon, agenda: CalendarBlankIcon, research: ScalesIcon,
  google: EnvelopeIcon, whatsapp: ChatCircleIcon, honorarios: WalletIcon, finance: WalletIcon, calc: CalculatorIcon, collaboration: UsersIcon, messages: ChatIcon,
  notifications: BellIcon, agent_settings: SlidersHorizontalIcon, help: QuestionIcon, web: GlobeIcon,
  portal: UserIcon,
};

type SubjectChip = { label: string; icon: AppIcon };

/** The composer's chip: what the canvas shows, so the person knows what "isto" means to the Lume. */
export function subjectChip(subject: CanvasSubject): SubjectChip {
  switch (subject.kind) {
    case "case": return { label: subject.title, icon: FolderIcon };
    case "document": return { label: subject.title, icon: FileTextIcon };
    case "module": return { label: subject.title, icon: placeOf(`/app/${subject.slug.replace(":", "/")}`).icon };
    default: return { label: "Escritório", icon: BriefcaseIcon };
  }
}
