export function commandGuidance(kind: string):
  | {
      workflow: string;
      instruction: string;
      exampleData?: Record<string, unknown>;
      recovery: string;
    }
  | undefined;
