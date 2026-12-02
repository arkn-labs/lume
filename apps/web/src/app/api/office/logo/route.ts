import { apiError, apiPersonalWorkspace, ApiError, limitedFormData } from '@/lib/workspace-api';
import { readOfficeLogo, removeOfficeLogo, setOfficeLogo } from '@/lib/office-profile';
import { officeLogoMaxBytes } from '@/lib/office-profile-contract';

export const runtime = 'nodejs';
const noStore = { 'Cache-Control': 'private, no-store' };

/** Reads the authenticated office's logo image. Versioned URLs are safely cached privately. */
export async function GET(request: Request) {
  try {
    const { office } = await apiPersonalWorkspace(request);
    const logo = await readOfficeLogo(office.officeId);
    if (!logo) throw new ApiError(404, 'Logo do escritório não encontrada.');
    const hasVersion = new URL(request.url).searchParams.has('v');
    return new Response(new Uint8Array(logo.bytes), {
      headers: {
        'Content-Type': logo.type,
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
    const form = await limitedFormData(request, officeLogoMaxBytes + 16_000);
    const file = form.get('file');
    if (!(file instanceof File)) throw new ApiError(400, 'Escolha uma imagem de logo (PNG, JPEG ou WebP).');
    const officeProfile = await setOfficeLogo(office.officeId, Buffer.from(await file.arrayBuffer()), file.type);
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
    return Response.json({ officeProfile: await removeOfficeLogo(office.officeId) }, { headers: noStore });
  } catch (error) {
    return apiError(error);
  }
}
