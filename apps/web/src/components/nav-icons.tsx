import { BookOpenTextIcon, BriefcaseIcon, CalculatorIcon, CalendarDotsIcon, ChatCircleIcon, ChatsIcon, ClipboardTextIcon, CreditCardIcon, EnvelopeIcon, EnvelopeOpenIcon, FileTextIcon, FolderLockIcon, FoldersIcon, HouseIcon, MagnifyingGlassIcon, MegaphoneIcon, PlugIcon, WalletIcon } from "@/components/ui/icons";
import type { ComponentType } from "react";
import { LumeLogo } from "./lume-logo";
import type { NavSlug } from "@/lib/navigation";

export const navIcons: Record<NavSlug, ComponentType<{ className?: string }>> = {
  "command-center": HouseIcon,
  agents: LumeLogo,
  drive: FoldersIcon,
  vault: FolderLockIcon,
  research: MagnifyingGlassIcon,
  publications: EnvelopeOpenIcon,
  "petition-models": FileTextIcon,
  "dataset-review": ClipboardTextIcon,
  calendar: CalendarDotsIcon,
  office: BriefcaseIcon,
  playbooks: BookOpenTextIcon,
  honorarios: WalletIcon,
  calc: CalculatorIcon,
  email: EnvelopeIcon,
  messages: ChatsIcon,
  whatsapp: ChatCircleIcon,
  ads: MegaphoneIcon,
  integrations: PlugIcon,
  billing: CreditCardIcon,
};
