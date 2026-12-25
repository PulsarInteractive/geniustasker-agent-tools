export const ticketFileTypes: readonly string[];
export const projectFileTypes: readonly string[];
export const knowledgeFileTypes: readonly string[];
export function knowledgeFileType(extension: string): string | undefined;
export function matchesAttachmentName(name: unknown, type: unknown): boolean;
