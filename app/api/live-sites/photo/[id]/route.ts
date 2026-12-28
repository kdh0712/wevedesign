// GET /api/live-sites/photo/<id>?w=640|1600 : one photo of the homepage's 공사 안내문. Progress photos live in a private
// bucket; only the ones staff ticked for a site that is on are served here, and never the stored file itself: the picture is
// drawn again without its metadata, because a phone photo can carry the GPS position of the customer's home.
import sharp from 'sharp';
import { signProgressPhotoUrls } from '../../../manager/_progress-photo-storage';
import { findLiveSitePhoto } from '../../_data';

export const runtime = 'nodejs';

const WIDTHS = [640, 1600];
const PHOTO_ID = /^[A-Za-z0-9_-]{1,80}$/;

const notFound = () => new Response('Not found', { status: 404, headers: { 'Cache-Control': 'no-store' } });

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const width = Number(new URL(request.url).searchParams.get('w'));
  // Two sizes only, so nobody can make the server draw endless versions.
  if (!PHOTO_ID.test(id) || !WIDTHS.includes(width)) return notFound();

  try {
    const photo = await findLiveSitePhoto(id);
    if (!photo) return notFound();
    const [signed] = await signProgressPhotoUrls([photo]);
    const stored = await fetch(signed.url, { cache: 'no-store' });
    if (!stored.ok) return notFound();
    // rotate() turns the picture the way its metadata says before that metadata is dropped.
    const picture = await sharp(Buffer.from(await stored.arrayBuffer()))
      .rotate()
      .resize({ width, height: width === 1600 ? 1600 : undefined, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 80 })
      .toBuffer();
    return new Response(new Uint8Array(picture), {
      // An hour: a photo taken off the homepage is gone from the list at once, and from this address within the hour.
      headers: { 'Content-Type': 'image/webp', 'Cache-Control': 'public, max-age=3600, s-maxage=3600', 'X-Robots-Tag': 'noindex' },
    });
  } catch (error) {
    console.error('Live site photo failed:', error instanceof Error ? error.message : error);
    return new Response('Unavailable', { status: 502, headers: { 'Cache-Control': 'no-store' } });
  }
}
