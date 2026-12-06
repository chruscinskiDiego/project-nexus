import { Injectable } from '@nestjs/common';
import { createHash } from 'node:crypto';

export interface DocumentChunkDraft {
  chunkIndex: number;
  headingPath: string | null;
  content: string;
  embeddingInput: string;
  chunkHash: string;
  tokenCount: number;
}
type Fence = { char: string; length: number } | undefined;
function fenceAfter(line: string, current: Fence): Fence {
  const marker = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line);
  if (!marker) return current;
  if (!current) return { char: marker[1][0], length: marker[1].length };
  if (marker[1][0] === current.char && marker[1].length >= current.length && !marker[2].trim())
    return undefined;

  return current;
}

function* lines(text: string) {
  for (const match of text.matchAll(/[^\n]*(?:\n|$)/g))
    if (match[0])
      yield {
        start: match.index,
        end: match.index + match[0].length,
        text: match[0].replace(/\r?\n$/, ''),
      };
}

function bounds(text: string, start: number, end: number) {
  while (start < end && /\s/.test(text[start])) start++;
  while (end > start && /\s/.test(text[end - 1])) end--;

  return { start, end };
}

@Injectable()
export class MarkdownChunkerService {
  constructor(private readonly maxTokens = 512) {}
  chunkMarkdown(title: string, body: string): DocumentChunkDraft[] {
    const sections: { content: string; path: string }[] = [];
    const stack: { level: number; label: string }[] = [];
    let start = 0;
    let path = '# ' + title;
    let fence: Fence;
    const flush = (end: number) => {
      const content = body.slice(start, end).trim();
      if (content) sections.push({ content, path });
    };

    for (const line of lines(body)) {
      const next = fenceAfter(line.text, fence);
      if (fence || next) {
        fence = next;
        continue;
      }

      const heading = /^ {0,3}(#{1,3})(?:[ \t]+(.*)|[ \t]*)$/.exec(
        line.text.replace(/^\uFEFF/, ''),
      );
      if (!heading) continue;
      flush(line.start);
      start = line.end;
      const label = (heading[2] ?? '').replace(/[ \t]+#+[ \t]*$/, '').trim();
      if (!label) continue;
      const level = heading[1].length;
      while (stack.length && stack[stack.length - 1].level >= level) stack.pop();
      stack.push({ level, label: heading[1] + ' ' + label });
      path = stack.map((item) => item.label).join(' > ');
    }

    flush(body.length);
    const chunks: DocumentChunkDraft[] = [];
    for (const section of sections)
      for (const content of this.subdivide(section.content))
        chunks.push({
          chunkIndex: chunks.length,
          headingPath: section.path,
          content,
          embeddingInput: `Título: ${title}\nSeção: ${section.path}\n\n${content}`,
          chunkHash: createHash('sha256')
            .update(`${title}\n${section.path}\n${content.trim()}`)
            .digest('hex'),
          tokenCount: Math.ceil(content.length / 4),
        });

    return chunks;
  }

  private subdivide(content: string): string[] {
    if (Math.ceil(content.length / 4) <= this.maxTokens) return [content];
    const units: { start: number; end: number }[] = [];
    let start = 0;
    let fence: Fence;
    for (const line of lines(content)) {
      const next = fenceAfter(line.text, fence);
      const protectedLine = !!fence || !!next;
      fence = next;
      if (!protectedLine && !line.text.trim()) {
        const unit = bounds(content, start, line.start);
        if (unit.end > unit.start) units.push(unit);
        start = line.end;
      }
    }

    const tail = bounds(content, start, content.length);
    if (tail.end > tail.start) units.push(tail);
    const result: string[] = [];
    let group: { start: number; end: number } | undefined;
    for (const unit of units) {
      if (group && Math.ceil((unit.end - group.start) / 4) > this.maxTokens) {
        result.push(content.slice(group.start, group.end));
        group = undefined;
      }

      if (group) group.end = unit.end;
      else group = { ...unit };
    }

    if (group) result.push(content.slice(group.start, group.end));

    return result;
  }
}
