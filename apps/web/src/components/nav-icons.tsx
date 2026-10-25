import { Briefcase, Calculator, CalendarDays, ClipboardCheck, CreditCard, FileText, FolderLock, House, Mail, MailOpen, Megaphone, MessageCircle, MessagesSquare, Plug, Search, Wallet } from "lucide-react";
import type { ComponentType } from "react";
import { LumeLogo } from "./lume-logo";
import type { NavSlug } from "@/lib/navigation";

export const navIcons: Record<NavSlug, ComponentType<{ className?: string }>> = {
  "command-center": House,
  agents: LumeLogo,
  vault: FolderLock,
  research: Search,
  publications: MailOpen,
  "petition-models": FileText,
  "dataset-review": ClipboardCheck,
  calendar: CalendarDays,
  office: Briefcase,
  honorarios: Wallet,
  calc: Calculator,
  email: Mail,
  messages: MessagesSquare,
  whatsapp: MessageCircle,
  ads: Megaphone,
  integrations: Plug,
  billing: CreditCard,
};
