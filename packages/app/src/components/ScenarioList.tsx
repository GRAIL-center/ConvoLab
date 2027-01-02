/**
 * ScenarioList - displays available conversation scenarios.
 *
 * Cards open a modal that starts a new conversation session. STAFF and ADMIN
 * pick a quota preset there; everyone else (GUEST, USER) gets the public
 * practice quota without seeing the picker, and the server enforces the same
 * rule in session.startNew (#324).
 */
import { useMutation, useQuery } from '@tanstack/react-query';
import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTRPC } from '../api/trpc';
import {
  accent,
  muted,
  panel,
  primaryButton,
  secondaryButton,
  serif,
  soft,
} from '../pages/practice/ui';
import { CustomScenarioForm, type ElaboratedScenario } from './CustomScenarioForm';
import { BetaBadge } from './interpersonal/BetaBadge';
import { presetAccess } from './presetAccess';
import { cardInteraction, errorBox, insetBox } from './shellUi';

/** Modal card: the landing panel, lifted off the dimmed page. */
const modalCard = `${panel} w-full p-6 shadow-2xl sm:p-7`;
/** Cancel / Start row: stacked full width on phones, right-aligned from sm. */
const modalActions = 'flex flex-col-reverse gap-3 sm:flex-row sm:justify-end';
const modalButton = 'w-full sm:w-auto';

interface Scenario {
  id: number | string;
  name: string;
  description: string | null;
  partnerPersona: string;
  audience?: string | null;
}

interface Preset {
  name: string;
  label: string;
  description?: string;
  quota: {
    tokens: number;
  };
}

function PresetPicker({
  presets,
  isLoading,
  selected,
  onSelect,
}: {
  presets: unknown;
  isLoading: boolean;
  selected: string | null;
  onSelect: (name: string) => void;
}) {
  if (isLoading) return <p className={`mb-4 text-sm ${muted}`}>Loading presets...</p>;
  return (
    <div className="space-y-2 mb-4">
      {Array.isArray(presets) &&
        (presets as Preset[]).map((preset) => (
          <button
            key={preset.name}
            type="button"
            aria-pressed={selected === preset.name}
            onClick={() => onSelect(preset.name)}
            className={`w-full rounded-xl border px-4 py-3 text-left transition focus:outline-none focus-visible:ring-2 focus-visible:ring-[#328278] dark:focus-visible:ring-[#eeeae1] ${
              selected === preset.name
                ? 'border-[#328278] bg-[#328278]/[0.08] dark:border-[#8fb5ae] dark:bg-[#8fb5ae]/[0.1]'
                : 'border-black/15 hover:border-black/30 hover:bg-black/[0.03] dark:border-white/15 dark:hover:border-white/30 dark:hover:bg-white/[0.04]'
            }`}
          >
            <div className="font-medium">{preset.label}</div>
            <div className={`text-sm ${muted}`}>
              {preset.quota.tokens.toLocaleString()} tokens
              {preset.description && ` — ${preset.description}`}
            </div>
          </button>
        ))}
    </div>
  );
}

interface PresetModalProps {
  scenario: Scenario;
  canPickPreset: boolean;
  /** False until auth.me says who this is (B45). */
  roleKnown: boolean;
  onClose: () => void;
}

function PresetModal({ scenario, canPickPreset, roleKnown, onClose }: PresetModalProps) {
  const trpc = useTRPC();
  const navigate = useNavigate();
  const [selectedPreset, setSelectedPreset] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Staff only: the server refuses getPresets to everyone else.
  const { data: presets, isLoading: presetsLoading } = useQuery({
    ...trpc.invitation.getPresets.queryOptions(),
    enabled: canPickPreset,
  });

  const startSession = useMutation(
    trpc.session.startNew.mutationOptions({
      onSuccess: (data) => {
        navigate(`/conversation/${data.sessionId}`);
      },
      onError: (err) => {
        setError(err.message);
      },
    })
  );

  const handleStart = () => {
    if (!roleKnown || (canPickPreset && !selectedPreset)) return;
    setError(null);
    startSession.mutate({
      scenarioId: scenario.id,
      presetName: canPickPreset ? (selectedPreset ?? undefined) : undefined,
    });
  };

  const handleBackdropClick = (e: React.MouseEvent) => {
    if (e.target === e.currentTarget) onClose();
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/60 px-4 py-6 backdrop-blur-sm"
      onClick={handleBackdropClick}
      onKeyDown={handleKeyDown}
      role="dialog"
      aria-modal="true"
      aria-labelledby="modal-title"
      tabIndex={-1}
    >
      <div className={`${modalCard} max-w-md`}>
        <h3
          id="modal-title"
          className={`${serif} mb-2 text-[1.4rem] font-medium leading-tight tracking-[-0.015em]`}
        >
          {scenario.name}
        </h3>
        {!roleKnown ? (
          <p className={`mb-5 text-sm ${muted}`}>Loading…</p>
        ) : canPickPreset ? (
          <>
            <p className={`mb-4 text-sm ${muted}`}>Choose a token quota for this conversation:</p>
            <PresetPicker
              presets={presets}
              isLoading={presetsLoading}
              selected={selectedPreset}
              onSelect={setSelectedPreset}
            />
          </>
        ) : (
          <div className="mb-5">
            {scenario.description && (
              <p className={`text-sm leading-relaxed ${soft}`}>{scenario.description}</p>
            )}
            <p className="mt-3 text-sm">
              <span className={muted}>You'll talk with: </span>
              <span className="font-semibold">{scenario.partnerPersona}</span>
            </p>
          </div>
        )}

        {error && <p className={`${errorBox} mb-4`}>{error}</p>}

        <div className={modalActions}>
          <button type="button" onClick={onClose} className={`${secondaryButton} ${modalButton}`}>
            Cancel
          </button>
          <button
            type="button"
            onClick={handleStart}
            disabled={!roleKnown || (canPickPreset && !selectedPreset) || startSession.isPending}
            className={`${primaryButton} ${modalButton}`}
          >
            {startSession.isPending ? 'Starting...' : 'Start conversation'}
          </button>
        </div>
      </div>
    </div>
  );
}

interface CustomScenarioModalProps {
  canPickPreset: boolean;
  /** False until auth.me says who this is (B45). */
  roleKnown: boolean;
  onClose: () => void;
}

function CustomScenarioModal({ canPickPreset, roleKnown, onClose }: CustomScenarioModalProps) {
  const trpc = useTRPC();
  const navigate = useNavigate();
  const [selectedPreset, setSelectedPreset] = useState<string | null>(null);
  const [confirmedScenario, setConfirmedScenario] = useState<{
    description: string;
    elaborated: ElaboratedScenario;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Staff only: the server refuses getPresets to everyone else.
  const { data: presets, isLoading: presetsLoading } = useQuery({
    ...trpc.invitation.getPresets.queryOptions(),
    enabled: canPickPreset,
  });

  const startSession = useMutation(
    trpc.session.startNew.mutationOptions({
      onSuccess: (data) => {
        navigate(`/conversation/${data.sessionId}`);
      },
      onError: (err) => {
        setError(err.message);
      },
    })
  );

  const handleConfirm = (description: string, elaborated: ElaboratedScenario) => {
    setConfirmedScenario({ description, elaborated });
  };

  const handleStart = () => {
    if (!roleKnown || (canPickPreset && !selectedPreset) || !confirmedScenario) return;
    setError(null);
    startSession.mutate({
      presetName: canPickPreset ? (selectedPreset ?? undefined) : undefined,
      customDescription: confirmedScenario.description,
      elaborated: {
        name: confirmedScenario.elaborated.name,
        persona: confirmedScenario.elaborated.persona,
        partnerPrompt: confirmedScenario.elaborated.partnerPrompt,
        coachPrompt: confirmedScenario.elaborated.coachPrompt,
      },
      // Lets the server keep the previewed prompts instead of rewriting them (B28).
      signature: confirmedScenario.elaborated.signature,
    });
  };

  const handleBack = () => {
    setConfirmedScenario(null);
    setSelectedPreset(null);
  };

  const handleBackdropClick = (e: React.MouseEvent) => {
    if (e.target === e.currentTarget) onClose();
  };

  const handleKeyDown = useCallback(
    (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    },
    [onClose]
  );

  useEffect(() => {
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [handleKeyDown]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/60 px-4 py-6 backdrop-blur-sm"
      onClick={handleBackdropClick}
      onKeyDown={(e) => e.key === 'Escape' && onClose()}
      role="dialog"
      aria-modal="true"
      aria-labelledby="custom-modal-title"
      tabIndex={-1}
    >
      <div className={`${modalCard} max-w-lg`}>
        {!confirmedScenario ? (
          <CustomScenarioForm
            onConfirm={handleConfirm}
            onCancel={onClose}
            confirmLabel="Next"
            confirmingLabel="Next"
          />
        ) : (
          <>
            <div className={`${insetBox} mb-4 p-4`}>
              <p className={`mb-1 text-xs font-medium ${accent}`}>Your conversation partner:</p>
              <p className="text-sm font-semibold">{confirmedScenario.elaborated.name}</p>
              <p className={`mt-1 text-sm ${soft}`}>{confirmedScenario.elaborated.persona}</p>
              <button
                type="button"
                onClick={handleBack}
                className={`mt-2 min-h-10 text-sm font-medium ${accent} underline-offset-4 hover:underline`}
              >
                Edit description
              </button>
            </div>

            {canPickPreset && (
              <>
                <p className={`mb-2 text-sm ${muted}`}>Choose a token quota:</p>
                <PresetPicker
                  presets={presets}
                  isLoading={presetsLoading}
                  selected={selectedPreset}
                  onSelect={setSelectedPreset}
                />
              </>
            )}

            {error && <p className={`${errorBox} mb-4`}>{error}</p>}

            <div className={modalActions}>
              <button
                type="button"
                onClick={onClose}
                className={`${secondaryButton} ${modalButton}`}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleStart}
                disabled={
                  !roleKnown || (canPickPreset && !selectedPreset) || startSession.isPending
                }
                className={`${primaryButton} ${modalButton}`}
              >
                {startSession.isPending ? 'Starting...' : 'Start conversation'}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

function ScenarioCard({ scenario, onSelect }: { scenario: Scenario; onSelect: () => void }) {
  return (
    <button
      type="button"
      onClick={onSelect}
      className={`${panel} ${cardInteraction} flex h-full flex-col p-6 text-left`}
    >
      <h3 className={`${serif} text-[1.2rem] font-medium leading-snug tracking-[-0.015em]`}>
        {scenario.name}
      </h3>
      <p className={`mt-2 line-clamp-2 text-sm leading-relaxed ${muted}`}>{scenario.description}</p>
      <div className="mt-auto flex items-baseline gap-2 pt-4 text-sm">
        <span className={`whitespace-nowrap ${muted}`}>You'll talk with:</span>
        <span className={`font-semibold ${accent}`}>{scenario.partnerPersona}</span>
      </div>
    </button>
  );
}

export function ScenarioList() {
  const trpc = useTRPC();
  const [selectedScenario, setSelectedScenario] = useState<Scenario | null>(null);
  const [showCustomModal, setShowCustomModal] = useState(false);

  const { data: scenarios, isLoading, isError } = useQuery(trpc.scenario.list.queryOptions());
  // Same query Home already ran, so this comes from the cache.
  const { data: authData, isPending: authPending } = useQuery(trpc.auth.me.queryOptions());
  // Until auth.me answers, staff would briefly get the non-staff modal and
  // could start without a quota preset, so Start waits for the role (B45).
  const access = presetAccess(authData?.user?.role, authPending);
  const canPickPreset = access === 'staff';
  const roleKnown = access !== 'unknown';

  if (isLoading) {
    return <p className={muted}>Loading scenarios...</p>;
  }

  if (isError) {
    return <p className={errorBox}>Error loading scenarios. Please try again later.</p>;
  }

  if (!scenarios || !Array.isArray(scenarios) || scenarios.length === 0) {
    return <p className={`${panel} p-6 text-center ${muted}`}>No scenarios available.</p>;
  }

  const all = scenarios as Scenario[];
  const general = all.filter((s) => s.audience !== 'interpersonal');
  const personal = all.filter((s) => s.audience === 'interpersonal');

  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {general.map((scenario) => (
          <ScenarioCard
            key={scenario.id}
            scenario={scenario}
            onSelect={() => setSelectedScenario(scenario)}
          />
        ))}

        {/* Create Your Own card. Open to everyone again (Hanna, 22 Dec 2026). */}
        <button
          type="button"
          onClick={() => setShowCustomModal(true)}
          className={`${cardInteraction} flex h-full flex-col rounded-2xl border border-dashed border-[#328278]/40 bg-[#328278]/[0.05] p-6 text-left dark:border-white/20 dark:bg-white/[0.03]`}
        >
          <h2 className={`${serif} text-[1.2rem] font-medium leading-snug tracking-[-0.015em]`}>
            Create your own
          </h2>
          <p className={`mt-2 text-sm leading-relaxed ${muted}`}>
            Describe any conversation partner you want to practice with.
          </p>
          <div className="mt-auto flex items-baseline gap-2 pt-4 text-sm">
            <span className={`whitespace-nowrap ${muted}`}>You'll talk with:</span>
            <span className={`font-semibold ${accent}`}>Anyone you need to talk to</span>
          </div>
        </button>
      </div>

      {/* Personal-conversation personas (#319), open to everyone in their own
          section below the other scenarios (Hanna, 21 Dec 2026). */}
      {personal.length > 0 && (
        <section aria-labelledby="home-personal-conversations" className="mt-10">
          <h3
            id="home-personal-conversations"
            className={`${serif} text-[1.35rem] font-medium tracking-[-0.015em]`}
          >
            Personal conversations <BetaBadge className="ml-1" />
          </h3>
          <p className={`mt-1 mb-5 text-sm ${muted}`}>
            A friend, a partner, a parent, a boss. Practice a hard conversation from your own life.
            This is new, and we're still improving it.
          </p>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {personal.map((scenario) => (
              <ScenarioCard
                key={scenario.id}
                scenario={scenario}
                onSelect={() => setSelectedScenario(scenario)}
              />
            ))}
          </div>
        </section>
      )}

      {selectedScenario && (
        <PresetModal
          scenario={selectedScenario}
          canPickPreset={canPickPreset}
          roleKnown={roleKnown}
          onClose={() => setSelectedScenario(null)}
        />
      )}

      {showCustomModal && (
        <CustomScenarioModal
          canPickPreset={canPickPreset}
          roleKnown={roleKnown}
          onClose={() => setShowCustomModal(false)}
        />
      )}
    </>
  );
}
