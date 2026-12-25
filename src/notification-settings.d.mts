import type { ZodType } from 'zod/v4';

type Purpose =
  | 'deadlines'
  | 'conversations'
  | 'invitations'
  | 'projects'
  | 'feedback'
  | 'coach'
  | 'goals'
  | 'levels'
  | 'tasks'
  | 'mentions'
  | 'project_questions'
  | 'ticket_comments'
  | 'ticket_updates'
  | 'agent_activity';
type Threshold = 'None' | 'Minor' | 'Normal' | 'Important' | 'Critical';
type Filter =
  { setting: 'goals' | 'levels'; value: boolean } | { setting: 'taskThreshold'; value: Threshold };
type Coordinates = { epoch: string; expectedRevision: string };
type Writer<Body> = {
  accessToken(): Promise<string>;
  transport: {
    request(path: string, options: { method: 'POST'; token: string; json: Body }): Promise<unknown>;
  };
};
export type NotificationChange = { purpose: Purpose; enabled: boolean; expectedGeneration: string };
export type NotificationSettings = {
  choices: Array<{ purpose: Purpose; enabled: boolean | null; generation: string }>;
  progress: {
    accountEnabled: boolean;
    goals: boolean;
    levels: boolean;
    taskThreshold: Threshold;
    epoch?: string;
    revision?: string;
  };
};
export const notificationChangeSchema: ZodType<NotificationChange>;
export const notificationFilterSchema: ZodType<
  Coordinates & { setting: Filter['setting']; value: Filter['value'] }
>;
export function validateNotificationSettings(
  value: unknown,
  change?: Record<string, unknown>,
): NotificationSettings;
export function readNotificationSettings(client: {
  get(route: string): Promise<unknown>;
}): Promise<NotificationSettings>;
export function updateNotification(
  client: Writer<NotificationChange>,
  input: NotificationChange,
): Promise<NotificationSettings>;
export function updateProgressFilter(
  client: Writer<Coordinates & Filter>,
  input: Coordinates & Filter,
): Promise<Filter & { revision: string }>;
