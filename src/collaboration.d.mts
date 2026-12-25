import type { ZodObject } from 'zod/v4';

type Routes = {
  tasker_conversation_contacts: 'messages/contacts';
  tasker_messages: 'messages/thread';
  tasker_prepare_message: 'messages/prepare';
  tasker_send_message: 'messages/send';
  tasker_invitations: 'invitations/pending';
  tasker_prepare_invitation: 'invitations/prepare';
  tasker_send_invitation: 'invitations/send';
  tasker_respond_invitation: 'invitations/respond';
};
export type CollaborationName = keyof Routes;
type Write = 'tasker_send_message' | 'tasker_send_invitation' | 'tasker_respond_invitation';
type Kind = 'contact' | 'project';
type Command = { commandId: string; epoch: string; issuedAt: number };
type MessageTarget = Command & { peerId: string; generation: number };
type Project = { kind: 'project'; userId: string; projectId: string };
type Prepared = Command & Project & { revision: null };
type Pending = Command & { kind: Kind; targetId: string; invitationId: string; revision: string };
type Page = { after?: string; limit?: number };
type PageResult<T> = { items: T[]; next: string | null };
type Receipt = { kind: Kind; invitationId: string; targetId: string };
export type CollaborationInputs = {
  tasker_conversation_contacts: Page;
  tasker_messages: Page & { peerId: string };
  tasker_invitations: Page & { kind: Kind };
  tasker_prepare_message: { peerId: string; withFile?: boolean };
  tasker_send_message: MessageTarget & { text?: string; attachmentId?: string };
  tasker_prepare_invitation: Project;
  tasker_send_invitation: Prepared;
  tasker_respond_invitation: Pending & { accept: boolean };
};
export type CollaborationResults = {
  tasker_conversation_contacts: PageResult<{ peerId: string; name: string | null }>;
  tasker_messages: PageResult<{
    id: string;
    created: string;
    outgoing: boolean;
    text: string;
    hasAttachment: boolean;
  }>;
  tasker_invitations: PageResult<Pending & { title: string | null }>;
  tasker_prepare_message: MessageTarget & { attachmentId?: string };
  tasker_send_message: { peerId: string; messageId: string; state: 'sent' };
  tasker_prepare_invitation: Prepared;
  tasker_send_invitation: Receipt & { state: 'pending' };
  tasker_respond_invitation: Receipt & { state: 'accepted' | 'declined' };
};
export type CollaborationTool = {
  [K in CollaborationName]: {
    name: K;
    title: string;
    description: string;
    method: K extends Write ? 'POST' : 'GET';
    route: Routes[K];
    scopes: string[];
    write: K extends Write ? true : false;
    destructive: boolean;
  };
}[CollaborationName];
export const collaborationTools: ReadonlyArray<CollaborationTool>;
export const collaborationSchemas: Readonly<Record<CollaborationName, ZodObject>>;
type Fields = Record<string, string | number | boolean | null>;
export function validateCollaborationInput<K extends CollaborationName>(
  name: K,
  input: unknown,
): CollaborationInputs[K];
export function validateCollaborationResult<K extends CollaborationName>(
  name: K,
  input: unknown,
  result: unknown,
): CollaborationResults[K];
export function collaborationRequest<K extends CollaborationName>(
  client: {
    get(route: string, query: Fields): Promise<unknown>;
    accessToken(): Promise<string>;
    transport: {
      request(
        path: string,
        options: { method: 'POST'; token: string; json: Fields },
      ): Promise<unknown>;
    };
  },
  name: K,
  input: CollaborationInputs[K],
): Promise<CollaborationResults[K]>;
