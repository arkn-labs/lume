import { redirect } from "next/navigation";
import { APP_HOME_PATH } from "@/lib/access-paths";
import { requireWorkspace } from "@/lib/session";

export default async function AppPage() {
  await requireWorkspace();
  redirect(APP_HOME_PATH);
}
