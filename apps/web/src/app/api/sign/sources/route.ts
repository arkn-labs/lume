import { officeSignRoute, signJson } from '@/lib/sign/http';
import { searchSignSources } from '@/lib/sign/source-search';

/** The documents "Pedir assinatura" can start from: `?clientId&kind&q&scope&caseId&offset&limit`. */
export function GET(request: Request) {
  return officeSignRoute(request, false, async context => {
    const query = new URL(request.url).searchParams;
    return signJson(await searchSignSources(context, Object.fromEntries(query)));
  });
}
