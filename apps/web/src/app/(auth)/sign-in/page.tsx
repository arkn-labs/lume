import { redirect } from "next/navigation";
import { accessPath } from "@/lib/access-paths";

/** The access lives on the landing; this address stays for links already sent and saved. */
export default async function SignInPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  redirect(accessPath("entrar", await searchParams));
}
