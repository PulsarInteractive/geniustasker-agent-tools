export interface MemoryMcpImage {
  type: 'image';
  mimeType: 'image/webp';
  data: string;
  metadata: Record<string, unknown>;
}
export function readTicketImage(
  client: { getPreview(query: Record<string, string>): Promise<Uint8Array> },
  input: unknown,
): Promise<MemoryMcpImage>;
export function readProjectImage(
  client: { getPreview(query: Record<string, string>): Promise<Uint8Array> },
  input: unknown,
): Promise<MemoryMcpImage>;
export function readMemoryImage(
  client: {
    get(route: string, query: Record<string, string | number>): Promise<unknown>;
    getHistoricalPreview?(
      query: Record<string, string>,
    ): Promise<{ bytes: Uint8Array; selection: string | null }>;
    getCurrentPreview?(
      query: Record<string, string>,
    ): Promise<{ bytes: Uint8Array; selection: string | null }>;
    getPreview(query: Record<string, string>): Promise<Uint8Array>;
  },
  input: unknown,
): Promise<MemoryMcpImage>;
