import { apiError, apiPersonalWorkspace, ApiError, limitedFormData } from '@/lib/workspace-api';
import { readOfficeLetterhead, removeOfficeLetterhead, setOfficeLetterhead } from '@/lib/office-profile';
import { officeLetterheadMaxBytes } from '@/lib/office-profile-contract';

export const runtime = 'nodejs';
const noStore = { 'Cache-Control': 'private, no-store' };

/** Reads the authenticated office's stationery page. Versioned URLs are safely cached privately. */
export async function GET(request: Request) {
  try {
    const { office } = await apiPersonalWorkspace(request);
    const page = await readOfficeLetterhead(office.officeId);
    if (!page) throw new ApiError(404, 'Papel timbrado não encontrado.');
    const hasVersion = new URL(request.url).searchParams.has('v');
    return new Response(new Uint8Array(page.bytes), {
      headers: {
        'Content-Type': page.type,
        'Cache-Control': hasVersion ? 'private, max-age=86400' : 'private, no-store',
        'X-Content-Type-Options': 'nosniff',
        'Content-Security-Policy': "default-src 'none'; sandbox",
      },
    });
  } catch (error) {
    return apiError(error);
  }
}

export async function PUT(request: Request) {
  try {
    const { office } = await apiPersonalWorkspace(request, true);
    const form = await limitedFormData(request, officeLetterheadMaxBytes + 16_000);
    const file = form.get('file');
    if (!(file instanceof File)) throw new ApiError(400, 'Escolha a imagem do papel timbrado (PNG ou JPEG).');
    const officeProfile = await setOfficeLetterhead(office.officeId, Buffer.from(await file.arrayBuffer()), file.type);
    return Response.json({ officeProfile }, { headers: noStore });
  } catch (error) {
    return apiError(error);
  }
}

export async function POST(request: Request) {
  return PUT(request);
}

export async function DELETE(request: Request) {
  try {
    const { office } = await apiPersonalWorkspace(request, true);
    return Response.json({ officeProfile: await removeOfficeLetterhead(office.officeId) }, { headers: noStore });
  } catch (error) {
    return apiError(error);
  }
}
