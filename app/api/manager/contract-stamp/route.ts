import { handleContractStampRequest } from '../_contract-stamp.ts';

export const runtime = 'nodejs';

export async function GET(request: Request) {
  return handleContractStampRequest(request);
}
