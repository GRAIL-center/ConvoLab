/**
 * The assembled partner prompt for every political scenario, study and
 * general, is frozen byte for byte (#329).
 *
 * #329 gave the interpersonal personas their own runtime policy. The live
 * pilot must not notice: every prompt reachable from /pilot or /study, and
 * every general political scenario, has to come out exactly as before. The
 * hashes below were generated on main @ 43d3cd0, before the change, by
 * running this file with PRINT_FROZEN_HASHES=1, and the change left them
 * alone.
 *
 * A deliberate edit to a political persona or to the shared policy will fail
 * here. That is the point: regenerate the hashes with PRINT_FROZEN_HASHES=1
 * only when the change to the live prompts is intended, and say so in the PR.
 */
import { createHash } from 'node:crypto';
import type { PrismaClient } from '@workspace/database';
import { describe, expect, it, vi } from 'vitest';
import { seedReferenceData } from '../../../database/seed/seedDatabase.js';
import { buildPartnerSystemPrompt } from '../lib/partnerRuntimePrompt.js';
import { buildStudyPrompt } from '../trpc/routers/study.js';

interface SeededScenario {
  audience: string;
  partnerSystemPrompt: string;
  contentHash: string;
}

async function seededScenarios(): Promise<Map<string, SeededScenario>> {
  const scenarioUpsert = vi.fn().mockResolvedValue({});
  const client = {
    quotaPreset: { upsert: vi.fn().mockResolvedValue({}) },
    scenario: { upsert: scenarioUpsert },
  } as unknown as PrismaClient;
  await seedReferenceData(client, { log: () => {} });
  const scenarios = new Map<string, SeededScenario>();
  for (const [args] of scenarioUpsert.mock.calls) {
    scenarios.set(args.where.slug, args.update);
  }
  return scenarios;
}

const scenarios = await seededScenarios();

const STUDY_SLUGS = [
  'progressive-left-male',
  'progressive-left-female',
  'populist-right-male',
  'populist-right-female',
] as const;

// Assigned topic vs own topic, participant-first vs partner-opens.
const STUDY_VARIANTS = [
  { topic: 'Immigration', ownTopic: undefined, partnerOpens: false },
  { topic: 'Guns', ownTopic: undefined, partnerOpens: true },
  { topic: 'Pick your own topic', ownTopic: 'Trump', partnerOpens: false },
] as const;

// An ordinary day, and Election Day 2026 (the fact context adds an election line).
const DATES = {
  ordinary: new Date('2026-09-25T15:00:00Z'),
  election: new Date('2026-11-03T21:39:00Z'),
} as const;

const sha256 = (text: string) => createHash('sha256').update(text).digest('hex');

/** Every assembled political partner prompt, keyed by how it was built. */
function assembledPrompts(): Map<string, string> {
  const out = new Map<string, string>();
  for (const [dateName, now] of Object.entries(DATES)) {
    // Scenario sessions: the seeded prompt, built with the scenario's slug,
    // exactly as ws/conversation.ts does for a non-interpersonal scenario.
    for (const [slug, s] of scenarios) {
      if (s.audience === 'interpersonal') continue;
      out.set(
        `scenario:${slug}@${dateName}`,
        buildPartnerSystemPrompt(s.partnerSystemPrompt, now, { scenarioSlug: slug })
      );
    }
    // Study sessions carry no scenario: buildStudyPrompt's snapshot, no slug.
    for (const slug of STUDY_SLUGS) {
      const persona = scenarios.get(slug)?.partnerSystemPrompt;
      if (!persona) throw new Error(`seed did not upsert ${slug}`);
      for (const v of STUDY_VARIANTS) {
        const key = `study:${slug}:${v.topic}:${v.ownTopic ?? '-'}:${v.partnerOpens}@${dateName}`;
        out.set(
          key,
          buildPartnerSystemPrompt(
            buildStudyPrompt(persona, v.topic, v.ownTopic, v.partnerOpens),
            now
          )
        );
      }
    }
  }
  return out;
}

const FROZEN_PROMPT_HASHES: Record<string, string> = {
  'scenario:angry-uncle-thanksgiving@election':
    '1d6e396df78272e4203d19990e431b135554ba32f106a6f73bd2d87f05d40d6b',
  'scenario:angry-uncle-thanksgiving@ordinary':
    '6d56dbf7b0027c564c54593d2a7ead36ac2e7cc8a6e6f80fda30eca72e0f2bbe',
  'scenario:difficult-coworker@election':
    '00c3136b8d349e9437f6f4a4e7a9f6e417f6c298389dfc9b23f6c9ccd4f622e7',
  'scenario:difficult-coworker@ordinary':
    '2a378e69a12d4768ca24e1b9b8b1a2ce352b4e46ad30a691105ba1a9b0d549a0',
  'scenario:general-populist-female@election':
    '5cfc653603b304ff14c4d8d57152a91992b5fdbfe35aec49bbe3a45fdc22f8e6',
  'scenario:general-populist-female@ordinary':
    'a4dcc58553800ae42c358f83895ba67d9171a7f479575a458e40ae98abdd32e7',
  'scenario:general-populist-male@election':
    '0d736561f5c60eda3698a213b183421c0dbcbf8eed35d398d25cfa9bfa6ba737',
  'scenario:general-populist-male@ordinary':
    'c59897b8b73b767f728728d717b734ed98d2374032288a20a71067d8715bc957',
  'scenario:general-progressive-female@election':
    '8ec986f8ef9b8ec256b8d47a751a2b700612373264a3337aaf50a49cbc56ceff',
  'scenario:general-progressive-female@ordinary':
    'dacca9337af441a8d181ac067a35a3d13efc3252dd563c03bb35e3424bced354',
  'scenario:general-progressive-male@election':
    '57489104ab5645a91e31cbd62e19a49c85819431373045f272e00f1cad985064',
  'scenario:general-progressive-male@ordinary':
    '15b62bad9c5bae39740dbe2edf20c036e8f0ddc448eb6fc07b313ad8e69cebe4',
  'scenario:populist-right-female@election':
    '4fbee8f96cc87e786f4e191a575938e12f6c591a81a660f4b975e7963832c1b9',
  'scenario:populist-right-female@ordinary':
    'bb9d5b89487c16768351a77a37e72bf06a81ac3cf12cbfb26064b749cc412238',
  'scenario:populist-right-male@election':
    'fe384de401e9d8607420a611bc56c383b00d69555a212a61f165177fd09e66b4',
  'scenario:populist-right-male@ordinary':
    '09a479311d91e2b40050c7a17893ef98e656687ac1ff6f39e9c6fda43945c28c',
  'scenario:progressive-left-female@election':
    '48758ed9bfeb8d8bfd881a34966aaa38011d17757e713e85a15908fb086b94cf',
  'scenario:progressive-left-female@ordinary':
    '2ce32d1c5bb930df23f944dd7d85a359df937c52f6ee411d99d0e8621437eb54',
  'scenario:progressive-left-male@election':
    'd254a46bcadf1868d9b24ed618c67437a7cbab31e19450b6fd608c410b9628ea',
  'scenario:progressive-left-male@ordinary':
    '6f70ebddcb550411a51ad46de98eb02daf4e5101610cdad2ebcea132e7a79120',
  'study:populist-right-female:Guns:-:true@election':
    'e9642d52a233cbd794c7f51a3b87b302fc0e9e7d4cc16616e3bc6f8a185c9d80',
  'study:populist-right-female:Guns:-:true@ordinary':
    '927a43f6a1591a001db0b7d12294c0f075200d2bf92956ca8ee37ae504fc82b7',
  'study:populist-right-female:Immigration:-:false@election':
    '7214d523d0ed27fd62cbd7e0ea6d3d679e6ff4df5c076ef0abca69a5fc8d81d1',
  'study:populist-right-female:Immigration:-:false@ordinary':
    '6d9e229c04e8e756005ff0cb5edd508d705caba4792f2cd81f39d0d3b740ec03',
  'study:populist-right-female:Pick your own topic:Trump:false@election':
    'd4339cc214b83d50b03a31b873d106cca2f157a27ca7a7cb7cd7d7c7255b8b13',
  'study:populist-right-female:Pick your own topic:Trump:false@ordinary':
    '50dffef29707a7f8453a987bbe9e9354dbfb5c87740ad0bddc1d75efaa0e1f24',
  'study:populist-right-male:Guns:-:true@election':
    '3888ad6fed8687d77617b14a74102ad4aceaf2ae5bdf02e8e922628188084fd1',
  'study:populist-right-male:Guns:-:true@ordinary':
    'e967644618db3aab293a8a7a2aab7f581ee0b38c816533210320086c09e25cfb',
  'study:populist-right-male:Immigration:-:false@election':
    'e39fb5aaa2d3e87794825f78dd74b43992b22235b13bafeb35e077965cc1d256',
  'study:populist-right-male:Immigration:-:false@ordinary':
    '0e593776ea9aebad59b3d287438d1a8d16f6471dfaf1abd3f479e130378f291e',
  'study:populist-right-male:Pick your own topic:Trump:false@election':
    'e484de757b85ddc6c89c7d54af2abc910939b59596e97df877b997c6c4b1f518',
  'study:populist-right-male:Pick your own topic:Trump:false@ordinary':
    '8cb2dabda3500aea0b3cdb7aa23557f3b6e27fec402acdac817276bf22e8568a',
  'study:progressive-left-female:Guns:-:true@election':
    '3c0d44783f9a2154d92c07f0f5ed3c2492342190a238776266b73fb51f5d7614',
  'study:progressive-left-female:Guns:-:true@ordinary':
    'e0bd225eee52592d2139650bdb69bce09d3b15382f9454d0544ff9b0b0cdbd05',
  'study:progressive-left-female:Immigration:-:false@election':
    'eb8882ccadc8f96f033f23aa4d27c86b1903b1f897ae9f981132f557afb4c639',
  'study:progressive-left-female:Immigration:-:false@ordinary':
    '66c43785de06fbd5c783e27335626ef58cf45eeb313254a0947b3101f0093595',
  'study:progressive-left-female:Pick your own topic:Trump:false@election':
    'a504b8a221cb4cfc93a88c366bb973f486889239faafcea5e83d7adf5edf3567',
  'study:progressive-left-female:Pick your own topic:Trump:false@ordinary':
    '68f3f68ee2ca6dbfbc613f325cd11bb130ec006a1780da5c38e60f22d34e938f',
  'study:progressive-left-male:Guns:-:true@election':
    '1df9b23d9d2fdbb941b38ee1769da6a64e1954cd9d13d5b9422f2fe0b2e21bc7',
  'study:progressive-left-male:Guns:-:true@ordinary':
    '17ed297e10ee33dbef26d3ab8571d1bd46c14e1544fd88514e99082969cd426e',
  'study:progressive-left-male:Immigration:-:false@election':
    'fb4a1df1f347a4ae990ab419377a06341066cf3438e10df05e70c3e21dabaa1e',
  'study:progressive-left-male:Immigration:-:false@ordinary':
    '492732d6b04ffc6361789525b6183b11db96bbac7fb1828cd6fabae04ceea3e5',
  'study:progressive-left-male:Pick your own topic:Trump:false@election':
    '41753a210216dc9b48dee6724ffdd358a4344606128c3ce452cdfbbbd5586799',
  'study:progressive-left-male:Pick your own topic:Trump:false@ordinary':
    '113a731a9c87626f605967535afabb502ddaa4b3d3f34515532d9b5d71d4b7d9',
};

const FROZEN_CONTENT_HASHES: Record<string, string> = {
  'angry-uncle-thanksgiving': 'e88550f5eb16ffaa1ba11dbf5c06f3f8fb75cc62ea59538b51bcf9f2e7e85381',
  'difficult-coworker': 'c8868e2e0e581cc56304ab19a53269ec996f792b06827a68fe010ff1b6de3901',
  'general-populist-female': '004268e05c4265468b945d0b69a48ed0d378702f7aad2d20ec79ca7094add0f3',
  'general-populist-male': 'a590551aa1772b2ccf1606061247a23eccce84c82203df3dbc8a2d281faab314',
  'general-progressive-female': '45266925606abacd40f19ea0177333f80ea793ed809a34d916b07bb1687aa60f',
  'general-progressive-male': '2e6e4ac84d35509f2dd5a3d63b02a433f41ca1a67b6ff98e87ac81ab7ff8add5',
  'populist-right-female': 'a2c52c753ace71627e47ad613f96bacb04684c4d2cf7832d0c3bfb81e0cf2bb7',
  'populist-right-male': '97a6aad31bbf08f714ce40e21d29f775a91bd08772ea057daf6a5c18e3fc9f4b',
  'progressive-left-female': '789e011f135758715006903124df73426d93d48e747e6f61fe81dc0188046c46',
  'progressive-left-male': '3415bbcebe67a87dfbe232f62d5bd029bc62a5f4e446aacad994fa66e738da2e',
};

describe('political partner prompts are byte-identical to before #329', () => {
  const prompts = assembledPrompts();

  if (process.env.PRINT_FROZEN_HASHES) {
    const promptHashes = Object.fromEntries([...prompts].map(([k, v]) => [k, sha256(v)]));
    const contentHashes = Object.fromEntries(
      [...scenarios]
        .filter(([, s]) => s.audience !== 'interpersonal')
        .map(([slug, s]) => [slug, s.contentHash])
    );
    console.log(JSON.stringify({ promptHashes, contentHashes }, null, 2));
  }

  it('covers every non-interpersonal seeded scenario and every study variant', () => {
    const political = [...scenarios.values()].filter((s) => s.audience !== 'interpersonal');
    expect(political.length).toBeGreaterThanOrEqual(10);
    expect(prompts.size).toBe(
      Object.keys(DATES).length * (political.length + STUDY_SLUGS.length * STUDY_VARIANTS.length)
    );
    expect(Object.keys(FROZEN_PROMPT_HASHES).sort()).toEqual([...prompts.keys()].sort());
  });

  it.each([...prompts.keys()])('%s', (key) => {
    expect(sha256(prompts.get(key) as string)).toBe(FROZEN_PROMPT_HASHES[key]);
  });

  it('no political scenario changes its seed content hash, so reconcile leaves them alone', () => {
    const current = Object.fromEntries(
      [...scenarios]
        .filter(([, s]) => s.audience !== 'interpersonal')
        .map(([slug, s]) => [slug, s.contentHash])
    );
    expect(current).toEqual(FROZEN_CONTENT_HASHES);
  });
});
