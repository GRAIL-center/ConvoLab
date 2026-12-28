import { TRPCError } from '@trpc/server';
import { SafetyCheckUnavailableError, screenAndElaborate } from './customScenarioSafety.js';
import { type ElaboratedPrompts, verifyElaboration } from './elaborationSignature.js';

/**
 * The prompts to store for a Create Your Own session (B28, B47, #329). Used by
 * session.startNew and invitation.claim. The client's prompts are used only
 * when they carry scenario.elaborate's signature over exactly these prompts
 * and this description. Otherwise (an old client that drops the signature, or
 * a forged request) the server screens the description and writes the partner
 * itself, ignoring the client's prompts. A refusal or safety hit becomes
 * BAD_REQUEST with the refusal text; an unavailable check fails closed.
 */
export async function trustedCustomPrompts(
  description: string,
  elaborated: ElaboratedPrompts | undefined,
  signature: string | undefined,
  deps: Parameters<typeof screenAndElaborate>[1]
): Promise<ElaboratedPrompts> {
  if (elaborated && verifyElaboration(signature, description, elaborated)) {
    return {
      name: elaborated.name,
      persona: elaborated.persona,
      partnerPrompt: elaborated.partnerPrompt,
      coachPrompt: elaborated.coachPrompt,
    };
  }
  let result: Awaited<ReturnType<typeof screenAndElaborate>>;
  try {
    result = await screenAndElaborate(description, deps);
  } catch (error) {
    if (error instanceof SafetyCheckUnavailableError) {
      throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: error.message });
    }
    throw new TRPCError({
      code: 'INTERNAL_SERVER_ERROR',
      message: 'We could not set up this conversation just now. Please try again.',
    });
  }
  if (!result.success) {
    throw new TRPCError({ code: 'BAD_REQUEST', message: result.refusalReason });
  }
  return {
    name: result.name,
    persona: result.persona,
    partnerPrompt: result.partnerPrompt,
    coachPrompt: result.coachPrompt,
  };
}
