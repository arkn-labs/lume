import { officePage } from '@/components/lume/canvas-leaf';
import type { Metadata } from "next";
import { AgentSettings } from "@/components/agent-settings";
import { requireWorkspace } from "@/lib/session";
import { database } from "@/lib/database";
import { documentTemplates, templateCandidates } from "@/lib/agent-profile";
import { INSTRUCTION_BUDGET, listInstructions } from "@/lib/agent-instructions";
import { ALWAYS_BUDGET, knowledgeCandidates, listKnowledge } from "@/lib/agent-knowledge";
import { getOfficeProfile } from "@/lib/office-profile";
import { listStyleExtractionJobs } from "@/lib/style-extraction";

export const metadata: Metadata = { title: "Personalizar Justisia" };

async function AgentSettingsPage() {
  const { office, user } = await requireWorkspace();
  const owner = { officeId: office.officeId, userId: user.id };
  const [templates, candidates, rules, knowledge, documents, officeProfile, styleJobs, gmailRow] = await Promise.all([
    documentTemplates(owner),
    templateCandidates(owner),
    listInstructions(owner),
    listKnowledge(owner),
    knowledgeCandidates(owner),
    getOfficeProfile(office.officeId),
    listStyleExtractionJobs(owner),
    database.prepare(
      "SELECT 1 AS connected FROM google_connection WHERE office_id = ? AND user_id = ? AND status = 'active' LIMIT 1",
    ).get<{ connected: number }>(office.officeId, user.id).catch(() => undefined),
  ]);
  return (
    <AgentSettings
      initialTemplates={templates}
      initialCandidates={candidates}
      initialRules={{ ...rules, budget: INSTRUCTION_BUDGET }}
      initialKnowledge={{ ...knowledge, budget: ALWAYS_BUDGET }}
      knowledgeCandidates={documents}
      initialOfficeProfile={officeProfile}
      initialStyleJobs={styleJobs}
      gmailConnected={Boolean(gmailRow)}
    />
  );
}

export default officePage('/app/profile/justisia', AgentSettingsPage);
