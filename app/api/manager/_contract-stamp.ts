import { requireManager } from './_session.ts';

// The company stamp printed by 대표 (인) on the 계약서 (서류 출력 → 계약서). A stamp image anyone could fetch could be put
// on forged papers, and this repository is public, so the image is kept out of it: it comes from the Vercel environment
// variable below (the PNG as base64) and is handed out only to a manager who can open estimates. Without it the contract
// prints "(인)" alone.
export const CONTRACT_STAMP_ENV = 'CONTRACT_STAMP_PNG_BASE64';

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

const json = (error: string, status: number) => Response.json({ error }, { status, headers: { 'Cache-Control': 'no-store' } });

// The stamp PNG from the environment, or null when it is not set or is not a PNG.
export function readContractStamp(env: Record<string, string | undefined> = process.env): Uint8Array | null {
  const text = (env[CONTRACT_STAMP_ENV] || '').replace(/\s+/g, '');
  if (!text) return null;
  const bytes = new Uint8Array(Buffer.from(text, 'base64'));
  return PNG_SIGNATURE.every((byte, index) => bytes[index] === byte) ? bytes : null;
}

// GET /api/manager/contract-stamp
export function handleContractStampRequest(request: Request, readStamp: () => Uint8Array | null = () => readContractStamp()): Response {
  const access = requireManager(request, { anyOf: ['estimates'] });
  if (access.error) return access.error;

  const bytes = readStamp();
  if (!bytes) return json('도장 그림이 설정되어 있지 않습니다.', 404);

  return new Response(new Uint8Array(bytes), {
    headers: { 'Content-Type': 'image/png', 'Cache-Control': 'private, no-store' },
  });
}
