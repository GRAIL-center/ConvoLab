/**
 * Options and starter templates for the interpersonal intake (#319).
 *
 * The keys mirror packages/api/src/lib/interpersonal/intake.ts, which validates
 * them; a key the server does not know is rejected there. Labels are the
 * user-facing words.
 */

export const CONVERSATION_TYPES = [
  ['raise_issue', 'Bring up an issue'],
  ['ask', 'Ask for something'],
  ['boundary', 'Set a boundary or say no'],
  ['repair', 'Apologize or repair'],
  ['hard_news', 'Deliver hard news'],
  ['criticism', 'Respond to criticism'],
] as const;

export const RELATIONSHIPS = [
  ['friend', 'A friend'],
  ['partner', 'My spouse or partner'],
  ['teen_child', 'My teenage child'],
  ['adult_child', 'My adult child'],
  ['parent', 'A parent or in-law'],
  ['sibling', 'A sibling'],
  ['boss', 'My boss'],
  ['coworker', 'A coworker'],
  ['roommate', 'A roommate'],
  ['other', 'Someone else'],
] as const;

export const REACTIONS = [
  ['defensive', 'Gets defensive'],
  ['withdrawn', 'Gets hurt and withdraws'],
  ['dismissive', 'Brushes it off'],
  ['counter_attack', 'Counter-attacks'],
  ['deflects', 'Changes the subject'],
  ['unsure', 'Not sure'],
] as const;

export const INTENSITIES = [
  ['gentle', 'Gentle', 'They come round fairly quickly'],
  ['realistic', 'Realistic', 'A couple of pushbacks first'],
] as const;

export type ConversationType = (typeof CONVERSATION_TYPES)[number][0];
export type Relationship = (typeof RELATIONSHIPS)[number][0];
export type Reaction = (typeof REACTIONS)[number][0];
export type Intensity = (typeof INTENSITIES)[number][0];

export interface IntakeValues {
  conversationType: ConversationType | '';
  relationship: Relationship | '';
  otherWho: string;
  partnerName: string;
  situation: string;
  reaction: Reaction | '';
  worry: string;
  goodOutcome: string;
  intensity: Intensity;
  templateId?: string;
}

export const LIMITS = { situationMin: 20, situationMax: 600, shortMax: 300 } as const;

export const EMPTY_INTAKE: IntakeValues = {
  conversationType: '',
  relationship: '',
  otherWho: '',
  partnerName: '',
  situation: '',
  reaction: '',
  worry: '',
  goodOutcome: '',
  intensity: 'realistic',
};

export interface StarterTemplate {
  id: string;
  label: string;
  values: Omit<IntakeValues, 'templateId'>;
}

/** The six v1 starters (Hanna, 18 Dec 2026). Picking one prefills; everything stays editable. */
export const STARTER_TEMPLATES: StarterTemplate[] = [
  {
    id: 'friend_cancels',
    label: 'A friend who keeps cancelling',
    values: {
      ...EMPTY_INTAKE,
      conversationType: 'raise_issue',
      relationship: 'friend',
      partnerName: 'Maya',
      situation:
        'Maya has cancelled our plans three times in the last month, the last time an hour before. I miss her, but I am starting to feel like I matter less to her.',
      reaction: 'defensive',
      worry: 'That she says I am overreacting and it gets awkward.',
      goodOutcome: 'She understands it hurt, and we agree how to handle plans.',
    },
  },
  {
    id: 'household_load',
    label: 'Household load with a partner',
    values: {
      ...EMPTY_INTAKE,
      conversationType: 'raise_issue',
      relationship: 'partner',
      partnerName: 'Alex',
      situation:
        'I do most of the cooking, laundry and planning at home, and I am worn out. When I bring it up, Alex points to the things they do and it turns into keeping score.',
      reaction: 'defensive',
      worry: 'That it turns into an argument about who does more.',
      goodOutcome: 'We split a few specific jobs in a way that feels fair to both of us.',
    },
  },
  {
    id: 'teen_phone',
    label: 'A teenager and their phone',
    values: {
      ...EMPTY_INTAKE,
      conversationType: 'boundary',
      relationship: 'teen_child',
      partnerName: 'Jordan',
      situation:
        'Jordan, who is 15, is on their phone late into the night and is exhausted at school. Last time I took the phone away there was a big fight.',
      reaction: 'counter_attack',
      worry: 'That they shut down or slam the door.',
      goodOutcome: 'We agree on a phone time at night that they had a say in.',
    },
  },
  {
    id: 'boss_workload',
    label: 'Workload with a boss',
    values: {
      ...EMPTY_INTAKE,
      conversationType: 'ask',
      relationship: 'boss',
      partnerName: 'Dana',
      situation:
        'I have been covering two roles since a colleague left, and a new project just landed on me. I need Dana to take something off my plate.',
      reaction: 'dismissive',
      worry: 'That I look like I cannot handle my job.',
      goodOutcome: 'We agree what to drop or delay, and when.',
    },
  },
  {
    id: 'parent_comments',
    label: "A parent's unsolicited comments",
    values: {
      ...EMPTY_INTAKE,
      conversationType: 'boundary',
      relationship: 'parent',
      partnerName: '',
      situation:
        'Every time my mother visits she comments on how I raise my kids, in front of them. I love her and want her to keep visiting, but it has to stop.',
      reaction: 'withdrawn',
      worry: 'That she feels attacked and stops coming.',
      goodOutcome: 'She keeps visiting, and keeps her advice for when I ask.',
    },
  },
  {
    id: 'roommate_chores',
    label: 'A roommate and chores',
    values: {
      ...EMPTY_INTAKE,
      conversationType: 'raise_issue',
      relationship: 'roommate',
      partnerName: 'Sam',
      situation:
        'Sam leaves dishes in the sink for days and never takes the trash out. I have mentioned it in passing but nothing changes.',
      reaction: 'deflects',
      worry: 'That it gets tense living together.',
      goodOutcome: 'We set up a simple chore split we both stick to.',
    },
  },
];

/** Whether the form can be sent. Mirrors the server's checks. */
export function intakeIsComplete(v: IntakeValues): boolean {
  const situation = v.situation.trim().length;
  return (
    !!v.conversationType &&
    !!v.relationship &&
    !!v.reaction &&
    situation >= LIMITS.situationMin &&
    situation <= LIMITS.situationMax &&
    (v.relationship !== 'other' || v.otherWho.trim().length > 0)
  );
}

/** The payload for interpersonal.prepare, with blanks dropped. */
export function toIntakePayload(v: IntakeValues) {
  if (!v.conversationType || !v.relationship || !v.reaction) {
    throw new Error('Intake is incomplete');
  }
  const opt = (s: string) => (s.trim() ? s.trim() : undefined);
  return {
    conversationType: v.conversationType,
    relationship: v.relationship,
    otherWho: v.relationship === 'other' ? opt(v.otherWho) : undefined,
    partnerName: opt(v.partnerName),
    situation: v.situation.trim(),
    reaction: v.reaction,
    worry: opt(v.worry),
    goodOutcome: opt(v.goodOutcome),
    intensity: v.intensity,
    templateId: v.templateId,
  };
}
