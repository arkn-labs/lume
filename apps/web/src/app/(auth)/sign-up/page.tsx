import { redirect } from "next/navigation";
import { accessPath } from "@/lib/access-paths";

/** The access lives on the landing; this address stays for invitations already sent by e-mail. */
export default async function SignUpPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  redirect(accessPath("criar", await searchParams));
}
