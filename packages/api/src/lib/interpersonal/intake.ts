import { z } from 'zod';

/**
 * Guided intake for interpersonal (non-political) practice scenarios, v1
 * (issue #319, memo 18 Dec 2026).
 *
 * Reached only from a custom-scenario invitation or the staff quick-start.
 * Public guests (practice.start) stay on seeded scenarios. Study sessions never
 * pass through here: they snapshot their own prompts in study.enter.
 *
 * The fields travel to the safety classifier and to the elaboration model as
 * labelled lines rather than one pasted string, so the model can tell the
 * situation from the worry from the hoped-for outcome.
 */

export const CONVERSATION_TYPES = {
  raise_issue: 'Bring up an issue',
  ask: 'Ask for something',
  boundary: 'Set a boundary or say no',
  repair: 'Apologize or repair',
  hard_news: 'Deliver hard news',
  criticism: 'Respond to criticism',
} as const;

export const RELATIONSHIPS = {
  friend: 'Friend',
  partner: 'Spouse or partner',
  teen_child: 'Teenage child',
  adult_child: 'Adult child',
  parent: 'Parent or in-law',
  sibling: 'Sibling',
  boss: 'Boss',
  coworker: 'Coworker',
  roommate: 'Roommate',
  other: 'Someone else',
} as const;

export const REACTIONS = {
  defensive: 'Gets defensive',
  withdrawn: 'Gets hurt and withdraws',
  dismissive: 'Brushes it off',
  counter_attack: 'Counter-attacks',
  deflects: 'Changes the subject',
  unsure: 'Not sure',
} as const;

export const INTENSITIES = {
  gentle: 'Gentle',
  realistic: 'Realistic',
} as const;

type KeyOf<T> = Extract<keyof T, string>;
const keys = <T extends Record<string, string>>(o: T) =>
  Object.keys(o) as [KeyOf<T>, ...KeyOf<T>[]];

export const INTAKE_LIMITS = {
  situation: { min: 20, max: 600 },
  worry: { max: 300 },
  goodOutcome: { max: 300 },
  otherWho: { max: 60 },
  partnerName: { max: 30 },
} as const;

export const intakeSchema = z.object({
  conversationType: z.enum(keys(CONVERSATION_TYPES)),
  relationship: z.enum(keys(RELATIONSHIPS)),
  /** Free text when relationship is "other" (e.g. "my landlord"). */
  otherWho: z.string().trim().max(INTAKE_LIMITS.otherWho.max).optional(),
  /** First name only, optional; the partner is called this. */
  partnerName: z.string().trim().max(INTAKE_LIMITS.partnerName.max).optional(),
  situation: z
    .string()
    .trim()
    .min(INTAKE_LIMITS.situation.min, 'Tell us a little more about the situation')
    .max(INTAKE_LIMITS.situation.max),
  reaction: z.enum(keys(REACTIONS)),
  worry: z.string().trim().max(INTAKE_LIMITS.worry.max).optional(),
  goodOutcome: z.string().trim().max(INTAKE_LIMITS.goodOutcome.max).optional(),
  intensity: z.enum(keys(INTENSITIES)),
  /** Which starter template prefilled the form, if any (for telemetry only). */
  templateId: z.string().max(40).optional(),
});

export type Intake = z.infer<typeof intakeSchema>;

/** Who the user is talking to, in words. */
export function whoLabel(intake: Pick<Intake, 'relationship' | 'otherWho'>): string {
  if (intake.relationship === 'other' && intake.otherWho?.trim()) return intake.otherWho.trim();
  return RELATIONSHIPS[intake.relationship];
}

/**
 * The intake as labelled lines. This is what the safety classifier and the
 * elaboration model read. User text is fenced in quotes and labelled as the
 * user's own words, so an instruction typed into a field reads as data.
 */
export function renderIntakeBrief(intake: Intake): string {
  const quoted = (s: string | undefined) => (s?.trim() ? `"${s.trim()}"` : '(left blank)');
  return [
    `Conversation type: ${CONVERSATION_TYPES[intake.conversationType]}`,
    `The other person: ${whoLabel(intake)}${intake.partnerName?.trim() ? ` named ${intake.partnerName.trim()}` : ''}`,
    `The situation, in the user's own words: ${quoted(intake.situation)}`,
    `How the other person usually reacts: ${REACTIONS[intake.reaction]}`,
    `What the user is worried about, in their words: ${quoted(intake.worry)}`,
    `What a good outcome looks like to the user, in their words: ${quoted(intake.goodOutcome)}`,
    `Intensity the user chose: ${INTENSITIES[intake.intensity]}`,
  ].join('\n');
}

/**
 * The short stored description (session.customDescription), shown as
 * "Based on: ..." and in the research views.
 */
export function intakeSummary(intake: Intake): string {
  return `${CONVERSATION_TYPES[intake.conversationType]} with ${whoLabel(intake).toLowerCase()}: ${intake.situation.trim()}`;
}
