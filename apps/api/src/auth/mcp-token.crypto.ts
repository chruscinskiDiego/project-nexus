import { createHash, randomBytes } from 'node:crypto';
export const mcpTokenPattern = /^nxs_live_[0-9a-f]{64}$/;
export const hashMcpToken = (token: string): string =>
  createHash('sha256').update(token).digest('hex');
export function generateMcpToken() {
  const plainTextToken = `nxs_live_${randomBytes(32).toString('hex')}`;

  return {
    plainTextToken,
    tokenPrefix: plainTextToken.slice(0, 15),
    tokenHash: hashMcpToken(plainTextToken),
  };
}
