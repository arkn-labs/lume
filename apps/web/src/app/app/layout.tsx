import { SIGN_IN_PATH } from "@/lib/access-paths";
import { getSession } from "@/lib/session";
import { redirect } from "next/navigation";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  if (!await getSession()) redirect(SIGN_IN_PATH);
  return children;
}
