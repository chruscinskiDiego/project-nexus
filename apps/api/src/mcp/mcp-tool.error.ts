import { mcpToolErrorPayloadSchema, type McpToolErrorPayload } from '@nexus/shared';
type Detail = McpToolErrorPayload['error'];
export class McpToolError extends Error {
  readonly payload: McpToolErrorPayload;
  constructor(
    code: Detail['code'],
    stage: Detail['stage'],
    message: string,
    details: Partial<
      Pick<Detail, 'saved' | 'indexed' | 'retryable' | 'r2Key' | 'relativePath'>
    > = {},
  ) {
    super(message);
    this.payload = mcpToolErrorPayloadSchema.parse({
      error: { code, stage, message, retryable: false, ...details },
    });
  }
}
export function invalidInput(): McpToolError {
  return new McpToolError('INVALID_INPUT', 'validation', 'Invalid tool arguments');
}
