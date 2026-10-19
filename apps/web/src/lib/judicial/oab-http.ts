import 'server-only';
import { apiWorkspace, apiError } from '@/lib/workspace-api';
import { workspaceContext, type WorkspaceContext } from '@/lib/application/context';

export async function oabResponse(request:Request,action:(context:WorkspaceContext)=>Promise<unknown>) {
  try {
    // apiWorkspace uses getSession({disableRefresh:true}); polling does not prolong idle sessions.
    const workspace=await apiWorkspace(request,request.method!=='GET');
    const result=await action({...workspaceContext(workspace),signal:request.signal});
    return Response.json(result,{headers:{'Cache-Control':'private, no-store'}});
  } catch(error) {
    const response=apiError(error);
    response.headers.set('Cache-Control','private, no-store');
    return response;
  }
}

export function oabPageInput(request:Request) {
  const params=new URL(request.url).searchParams;
  const requested=Number(params.get('limit')??20);
  return {cursor:params.get('cursor')??undefined,limit:Number.isFinite(requested)?Math.max(1,Math.min(50,Math.floor(requested))):20};
}
