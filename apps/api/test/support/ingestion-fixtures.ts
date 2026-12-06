import { z } from 'zod-genkit';

export const ingestionNote = `---
title: Ingestion acceptance
environment: profissional
project: nexus
type: architecture
---
# A
Alpha paragraph.

# B
Beta paragraph.

# C
Gamma paragraph.
`;
export const vector768 = (offset = 0): number[] =>
  Array.from({ length: 768 }, (_, index) => (index === offset ? 1 : 0));

export class FakeGenkit {
  calls: { content: string | string[]; options?: Record<string, unknown> }[] = [];
  inputs: unknown[] = [];
  flows = 0;
  fail = false;
  closed = false;
  async embedMany(input: { content: string[]; options?: Record<string, unknown> }) {
    this.calls.push(input);
    if (this.fail) throw new Error('secret upstream response');

    return input.content.map((_, i) => ({ embedding: vector768(i % 768) }));
  }

  async embed(input: { content: string; options?: Record<string, unknown> }) {
    this.calls.push(input);
    if (this.fail) throw new Error('secret upstream response');

    return [{ embedding: vector768() }];
  }

  defineFlow<I extends z.ZodTypeAny, O extends z.ZodTypeAny>(
    config: { inputSchema: I; outputSchema: O },
    handler: (input: z.output<I>) => Promise<z.output<O>>,
  ) {
    this.flows++;

    return async (input: z.input<I>) => {
      const parsed = config.inputSchema.parse(input);
      this.inputs.push(parsed);

      return config.outputSchema.parse(await handler(parsed));
    };
  }

  async stopServers() {
    this.closed = true;
  }
}
