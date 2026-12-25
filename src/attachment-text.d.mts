interface TextClient {
  getText(query: Record<string, string>): Promise<Response>;
}
interface SelectedText {
  scope: string;
  assetId: string;
  fileName: string;
  contentType: 'text/plain';
  sizeBytes: number;
  sha256: string;
  text: string;
  truncated: boolean;
  untrusted: true;
}
export function readTicketText(
  client: TextClient,
  input: unknown,
): Promise<SelectedText & { taskId: string }>;
export function readProjectText(
  client: TextClient,
  input: unknown,
): Promise<SelectedText & { ownerId: string }>;
