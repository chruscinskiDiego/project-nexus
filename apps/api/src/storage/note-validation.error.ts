export type NoteErrorCode =
  | 'INVALID_STORAGE_KEY'
  | 'IGNORED_NOTE'
  | 'UNSUPPORTED_NOTE'
  | 'INVALID_FRONTMATTER'
  | 'INVALID_NOTE_METADATA'
  | 'MISSING_NOTE_ENVIRONMENT';
export interface NoteIssue {
  path: (string | number)[];
  message: string;
}
export class NoteValidationError extends Error {
  constructor(
    readonly code: NoteErrorCode,
    readonly issues: NoteIssue[] = [],
  ) {
    super(code);
    this.name = 'NoteValidationError';
  }
}
