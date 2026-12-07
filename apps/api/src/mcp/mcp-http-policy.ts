import { ForbiddenException } from '@nestjs/common';
export function assertMcpHttpPolicy(
  request: { rawHeaders: string[] },
  callbackUrl: string,
  webAppUrl?: string,
): void {
  const values = (name: string) =>
    request.rawHeaders.filter(
      (_, i) => i % 2 === 1 && request.rawHeaders[i - 1].toLowerCase() === name,
    );
  const hosts = values('host');
  const origins = values('origin');
  const api = new URL(callbackUrl);
  const allowedOrigins = [api.origin, ...(webAppUrl ? [new URL(webAppUrl).origin] : [])];
  if (
    hosts.length !== 1 ||
    hosts[0] !== api.host ||
    origins.length > 1 ||
    (origins.length === 1 && !allowedOrigins.includes(origins[0]))
  )
    throw new ForbiddenException('MCP HTTP authority rejected');
}
