/**
 * The published privacy policy (#245), shown at /privacy.
 *
 * Source of truth: the Google Doc "ConvoLab privacy policy v2 (pre-pilot)"
 * (1gt0_07AG744FRucxEdyMp3fLBY5gkVeTTE-uHHs-a2E). Copy its text here word for
 * word, and change both together. v1 (Harvard-cleared, 1czRUcdmEwSPzpVgVDASk1XoI69zTScSrC0ERQUC1LoI)
 * describes the app after the pilot: coach on Anthropic (#284) and voice mode
 * (#255). Publish that version only once both are live.
 *
 * The doc's appendix (the App Store and Play privacy form answers) is for the
 * store consoles and is not published here.
 */
import { placeholderCopy } from '../practice/placeholderCopy';

/** Set to the day this version goes live, e.g. '14 December 2026'. */
export const PRIVACY_POLICY_LAST_UPDATED = '15 December 2026';

export const CONTACT_EMAIL = placeholderCopy.contactEmail;

/** A run of text, a link, or the contact email as a mailto link. */
export type Segment = string | { text: string; href: string } | { email: true };

export type Block =
  | { kind: 'p'; content: Segment[] }
  | { kind: 'list'; items: Segment[][] }
  | { kind: 'table'; head: [string, string, string]; rows: [string, string, string][] };

export type PolicySection = { id: string; title: string; blocks: Block[] };

const ANTHROPIC_RETENTION =
  'https://privacy.claude.com/en/articles/7996866-how-long-do-you-store-my-organization-s-data';
const ANTHROPIC_COMMERCIAL_TERMS = 'https://www.anthropic.com/legal/commercial-terms';
const GOOGLE_CLOUD_SERVICE_TERMS = 'https://cloud.google.com/terms/service-terms';
const GOOGLE_PRIVACY = 'https://policies.google.com/privacy';
const APPLE_PRIVACY = 'https://www.apple.com/legal/privacy/';

const email: Segment = { email: true };

export const privacyPolicy: PolicySection[] = [
  {
    id: 'who-we-are',
    title: 'Who we are',
    blocks: [
      {
        kind: 'p',
        content: [
          'ConvoLab (convolab.us and the ConvoLab apps) lets you practice difficult conversations with an AI partner while an AI coach gives you feedback the partner never sees. It is run by a research team led by Hanna Sistek, Civil Discourse Fellow at the Edmond & Lily Safra Center for Ethics, Harvard University, and co-PI Daniel Schiff and team members at Purdue University. Questions: ',
          email,
          '.',
        ],
      },
    ],
  },
  {
    id: 'what-we-collect',
    title: 'What we collect',
    blocks: [
      {
        kind: 'table',
        head: ['What', 'When', 'Why'],
        rows: [
          [
            "Your conversations: what you write to the partner, the partner's and coach's replies, and any questions you ask the coach privately",
            'Every conversation',
            'To run the conversation and the coach',
          ],
          [
            'Scores on how each of your turns used the four moves (Listen, Acknowledge, Pivot, Perspective)',
            'Every conversation',
            'To show your progress',
          ],
          [
            'Search queries the partner runs and the web pages it cites',
            'When the partner looks up current events',
            'To answer about recent news',
          ],
          [
            'Name, email address and profile picture from Google',
            'Only if you sign in with Google',
            'To keep your past conversations under your account',
          ],
          [
            'Rating and comment you send through the feedback button',
            'Only if you send feedback',
            'To improve the app',
          ],
          [
            'Usage counts (number of messages, tokens used per conversation)',
            'Every conversation',
            'To keep the service within its budget',
          ],
        ],
      },
      {
        kind: 'p',
        content: [
          'We do not collect your location, contacts or photos, or use your microphone, and we do not use advertising or analytics trackers. If you access and use ConvoLab as a guest, we do not know who you are: your conversations are tied to a random ID stored in a cookie on your device.',
        ],
      },
      {
        kind: 'p',
        content: [
          "Questions you ask the coach are hidden from the partner, but we store them with the rest of the conversation. If you take part in a research study through ConvoLab, that study's consent form describes what it collects.",
        ],
      },
    ],
  },
  {
    id: 'how-we-use-it',
    title: 'How we use it',
    blocks: [
      {
        kind: 'p',
        content: [
          'We use your data to run ConvoLab, to keep it working and safe, and to improve the service. We study conversations for research only when you have separately agreed to take part in a study. We do not sell your data and we do not use it for advertising.',
        ],
      },
    ],
  },
  {
    id: 'how-long-we-keep-it',
    title: 'How long we keep it',
    blocks: [
      {
        kind: 'p',
        content: [
          'We keep your conversations until you delete your account or ask us to delete them. If you took part in a research study, conversations that have already been included in its analysis, in a form that no longer identifies you, cannot be removed from that analysis. We do not store your IP address: the server logs that would record it, together with your browser type, are switched off. The logs we do keep show the time and the page requested, and Google Cloud keeps them for 30 days.',
        ],
      },
    ],
  },
  {
    id: 'ai-providers',
    title: 'AI providers',
    blocks: [
      {
        kind: 'p',
        content: [
          "To write the partner's and coach's replies, the text of your conversation is sent to two AI providers, who process it on our behalf:",
        ],
      },
      {
        kind: 'list',
        items: [
          [
            'Anthropic acts as the partner (except in the "difficult coworker" practice scenario), acts as the coach in some practice scenarios, and conducts any searches the partner runs. Anthropic keeps the conversation only for a limited period set by its retention policy. See Anthropic\'s policies on ',
            { text: 'data retention', href: ANTHROPIC_RETENTION },
            '.',
          ],
          [
            'Google Cloud, Vertex AI ("Google") acts as the coach in most practice scenarios and provides the scores. In addition, Google acts as the partner in the "difficult coworker" practice scenario; that partner uses Google Search. Google may log prompts to detect abuse. When that partner searches, Google also stores the search prompts and results, and this storage cannot be turned off.',
          ],
        ],
      },
      {
        kind: 'p',
        content: [
          "Neither provider uses your conversations to train its models without our permission, which we have not provided. This commitment is part of each provider's contract terms with us: ",
          { text: "Anthropic's Commercial Terms of Service", href: ANTHROPIC_COMMERCIAL_TERMS },
          ' and ',
          { text: "Google Cloud's Service Specific Terms", href: GOOGLE_CLOUD_SERVICE_TERMS },
          '.',
        ],
      },
    ],
  },
  {
    id: 'other-services',
    title: 'Other services',
    blocks: [
      {
        kind: 'list',
        items: [
          ['Google Cloud hosts the app and its database in the United States.'],
          [
            "Google reCAPTCHA checks that a guest is a person, not a bot, before a conversation starts on the website. It runs Google's own code in your browser, under ",
            { text: "Google's privacy policy", href: GOOGLE_PRIVACY },
            '.',
          ],
          [
            'Firebase App Check does this in the ConvoLab apps instead: Google Play Integrity on Android and Apple App Attest on iPhone confirm that a request comes from our genuine app. It runs under ',
            { text: "Google's", href: GOOGLE_PRIVACY },
            ' and ',
            { text: "Apple's", href: APPLE_PRIVACY },
            ' own privacy policies.',
          ],
          [
            "Google Fonts supplies the website's typefaces, so your browser contacts Google to load them.",
          ],
        ],
      },
    ],
  },
  {
    id: 'cookies',
    title: 'Cookies and storage on your device',
    blocks: [
      {
        kind: 'p',
        content: [
          'We use one cookie, named "session," to keep you signed in or to remember your guest conversations. For guests it lasts up to a year, because it is the only way back to your guest conversations. Once you sign in it lasts 90 days, since you can sign in again at any time. Your browser also stores your light or dark theme choice and whether you have seen the guided tour. The apps store the same sign-in information in the phone\'s secure storage.',
        ],
      },
    ],
  },
  {
    // Play's Data safety form asks for a deletion web page; it links here
    // (convolab.us/privacy#your-choices), so keep this id.
    id: 'your-choices',
    title: 'Your choices',
    blocks: [
      {
        kind: 'list',
        items: [
          ['You can use ConvoLab as a guest without giving us your name or email.'],
          [
            'You can delete your account and all its conversations from the account menu in the app. Guests can delete their conversations the same way. You can also ask us by emailing ',
            email,
            '; if you were a guest, tell us the date and the partner you talked to.',
          ],
          ['You can ask what we hold about you, or for a copy, at the same address.'],
        ],
      },
    ],
  },
  {
    id: 'age',
    title: 'Age',
    blocks: [
      {
        kind: 'p',
        content: [
          'ConvoLab is for adults 18 and over. We do not knowingly collect data from anyone younger; if we learn we have, we delete it.',
        ],
      },
    ],
  },
  {
    id: 'security',
    title: 'Security',
    blocks: [
      {
        kind: 'p',
        content: [
          'Data is encrypted in transit and at rest in Google Cloud. Access to the database is limited to the ConvoLab team members who run the app.',
        ],
      },
    ],
  },
  {
    id: 'changes',
    title: 'Changes',
    blocks: [
      {
        kind: 'p',
        content: [
          'We will post any change here with a new date at the top, and point it out in the app when the change is significant.',
        ],
      },
    ],
  },
];

/** Every piece of visible text, for tests. */
export function policyPlainText(): string {
  const seg = (s: Segment) => (typeof s === 'string' ? s : 'email' in s ? CONTACT_EMAIL : s.text);
  const parts: string[] = [PRIVACY_POLICY_LAST_UPDATED];
  for (const section of privacyPolicy) {
    parts.push(section.title);
    for (const block of section.blocks) {
      if (block.kind === 'p') parts.push(block.content.map(seg).join(''));
      else if (block.kind === 'list')
        for (const item of block.items) parts.push(item.map(seg).join(''));
      else parts.push(...block.head, ...block.rows.flat());
    }
  }
  return parts.join('\n');
}
