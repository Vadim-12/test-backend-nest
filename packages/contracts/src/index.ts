import { z } from 'zod';

export const EventTypeSchema = z.string().min(1);

export const AppEventSchema = z.object({
  id: z.string().min(1),
  type: EventTypeSchema,
  occurredAt: z.string().min(1),
  payload: z.record(z.string(), z.unknown()).default({}),
});

export type AppEvent = z.infer<typeof AppEventSchema>;

export function parseAppEvent(input: unknown): AppEvent {
  return AppEventSchema.parse(input);
}

