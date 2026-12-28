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
import { CustomScenarioForm, type ElaboratedScenario } from './CustomScenarioForm';
import { BetaBadge } from './interpersonal/BetaBadge';
import { presetAccess } from './presetAccess';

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
  if (isLoading) return <p className="text-[#A0A0A0] text-sm">Loading presets...</p>;
  return (
    <div className="space-y-2 mb-4">
      {Array.isArray(presets) &&
        (presets as Preset[]).map((preset) => (
          <button
            key={preset.name}
            type="button"
            aria-pressed={selected === preset.name}
            onClick={() => onSelect(preset.name)}
            className={`w-full text-left px-4 py-3 rounded-xl border transition-all ${
              selected === preset.name
                ? 'border-[rgba(130,167,161,0.6)] dark:border-[rgba(134,199,194,0.5)] bg-[rgba(130,167,161,0.1)] dark:bg-[rgba(134,199,194,0.1)]'
                : 'border-[rgba(130,167,161,0.2)] dark:border-[rgba(212,232,229,0.1)] hover:border-[rgba(130,167,161,0.4)] dark:hover:border-[rgba(212,232,229,0.2)] hover:bg-[rgba(130,167,161,0.05)] dark:hover:bg-[rgba(212,232,229,0.04)]'
            }`}
          >
            <div className="font-medium text-gray-900 dark:text-[#EBEBEB]">{preset.label}</div>
            <div className="text-sm text-gray-500 dark:text-[#A0A0A0]">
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
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm"
      onClick={handleBackdropClick}
      onKeyDown={handleKeyDown}
      role="dialog"
      aria-modal="true"
      aria-labelledby="modal-title"
      tabIndex={-1}
    >
      <div
        className="rounded-2xl shadow-2xl max-w-md w-full mx-4 p-6
                      bg-white dark:bg-[rgba(40,40,40,0.98)]
                      border border-[rgba(130,167,161,0.2)] dark:border-[rgba(212,232,229,0.12)]"
      >
        <h3
          id="modal-title"
          className="text-lg font-semibold text-gray-900 dark:text-[#EBEBEB] mb-1"
        >
          {scenario.name}
        </h3>
        {!roleKnown ? (
          <p className="mb-5 text-sm text-gray-500 dark:text-[#A0A0A0]">Loading…</p>
        ) : canPickPreset ? (
          <>
            <p className="text-sm text-gray-500 dark:text-[#A0A0A0] mb-4">
              Choose a token quota for this conversation:
            </p>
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
              <p className="text-sm text-gray-600 dark:text-[#B5B5B5] leading-relaxed">
                {scenario.description}
              </p>
            )}
            <p className="mt-3 text-sm">
              <span className="text-gray-400 dark:text-[#6B6B6B]">You'll talk with: </span>
              <span className="font-semibold text-gray-700 dark:text-[#B5B5B5]">
                {scenario.partnerPersona}
              </span>
            </p>
          </div>
        )}

        {error && <p className="text-red-500 dark:text-[#FCA5A5] text-sm mb-4">{error}</p>}

        <div className="flex gap-3 justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-sm text-gray-600 dark:text-[#A0A0A0]
                       hover:bg-[rgba(130,167,161,0.1)] dark:hover:bg-[rgba(212,232,229,0.06)]
                       rounded-lg transition-colors"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleStart}
            disabled={!roleKnown || (canPickPreset && !selectedPreset) || startSession.isPending}
            className="px-4 py-2 text-sm font-medium rounded-lg transition-all
                       bg-[rgba(130,167,161,0.25)] dark:bg-[rgba(212,232,229,0.15)]
                       text-[rgba(40,90,80,1)] dark:text-[#EBEBEB]
                       hover:bg-[rgba(130,167,161,0.35)] dark:hover:bg-[rgba(212,232,229,0.2)]
                       disabled:opacity-40 disabled:cursor-not-allowed"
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
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm"
      onClick={handleBackdropClick}
      onKeyDown={(e) => e.key === 'Escape' && onClose()}
      role="dialog"
      aria-modal="true"
      aria-labelledby="custom-modal-title"
      tabIndex={-1}
    >
      <div
        className="rounded-2xl shadow-2xl max-w-lg w-full mx-4 p-6
                      bg-white dark:bg-[rgba(40,40,40,0.98)]
                      border border-[rgba(130,167,161,0.2)] dark:border-[rgba(212,232,229,0.12)]"
      >
        {!confirmedScenario ? (
          <CustomScenarioForm
            onConfirm={handleConfirm}
            onCancel={onClose}
            confirmLabel="Next"
            confirmingLabel="Next"
          />
        ) : (
          <>
            <div
              className="mb-4 rounded-xl bg-[rgba(134,199,194,0.1)] dark:bg-[rgba(134,199,194,0.08)]
                            border border-[rgba(134,199,194,0.3)] dark:border-[rgba(134,199,194,0.2)] p-4"
            >
              <p className="text-xs text-[rgba(60,140,130,1)] dark:text-[rgba(134,199,194,0.8)] font-medium mb-1">
                Your conversation partner:
              </p>
              <p className="text-sm font-semibold text-gray-900 dark:text-[#EBEBEB]">
                {confirmedScenario.elaborated.name}
              </p>
              <p className="text-sm text-gray-600 dark:text-[#B5B5B5] mt-1">
                {confirmedScenario.elaborated.persona}
              </p>
              <button
                type="button"
                onClick={handleBack}
                className="mt-2 text-xs text-[rgba(60,140,130,1)] dark:text-[rgba(134,199,194,0.8)] hover:underline"
              >
                Edit description
              </button>
            </div>

            {canPickPreset && (
              <>
                <p className="text-sm text-gray-600 dark:text-[#A0A0A0] mb-2">
                  Choose a token quota:
                </p>
                <PresetPicker
                  presets={presets}
                  isLoading={presetsLoading}
                  selected={selectedPreset}
                  onSelect={setSelectedPreset}
                />
              </>
            )}

            {error && <p className="text-red-500 dark:text-[#FCA5A5] text-sm mb-4">{error}</p>}

            <div className="flex gap-3 justify-end">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-sm text-gray-600 dark:text-[#A0A0A0]
                           hover:bg-[rgba(130,167,161,0.1)] dark:hover:bg-[rgba(212,232,229,0.06)]
                           rounded-lg transition-colors"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleStart}
                disabled={
                  !roleKnown || (canPickPreset && !selectedPreset) || startSession.isPending
                }
                className="px-4 py-2 text-sm font-medium rounded-lg transition-all
                           bg-[rgba(130,167,161,0.25)] dark:bg-[rgba(212,232,229,0.15)]
                           text-[rgba(40,90,80,1)] dark:text-[#EBEBEB]
                           hover:bg-[rgba(130,167,161,0.35)] dark:hover:bg-[rgba(212,232,229,0.2)]
                           disabled:opacity-40 disabled:cursor-not-allowed"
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
      className="text-left rounded-2xl p-6 transition-all group
                 bg-white dark:bg-[rgba(40,40,40,0.9)]
                 border border-[rgba(130,167,161,0.2)] dark:border-[rgba(212,232,229,0.1)]
                 hover:border-[rgba(130,167,161,0.5)] dark:hover:border-[rgba(212,232,229,0.25)]
                 hover:shadow-md dark:hover:shadow-[0_4px_20px_rgba(0,0,0,0.4)]
                 shadow-sm"
    >
      <h3 className="text-base font-semibold text-gray-900 dark:text-[#EBEBEB]">{scenario.name}</h3>
      <p className="mt-2 text-sm text-gray-500 dark:text-[#A0A0A0] line-clamp-2 leading-relaxed">
        {scenario.description}
      </p>
      <div className="mt-4 flex items-baseline gap-2 text-sm">
        <span className="text-gray-400 dark:text-[#6B6B6B] whitespace-nowrap">
          You'll talk with:
        </span>
        <span className="font-semibold text-gray-700 dark:text-[#B5B5B5]">
          {scenario.partnerPersona}
        </span>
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
    return <p className="text-gray-500 dark:text-[#A0A0A0]">Loading scenarios...</p>;
  }

  if (isError) {
    return (
      <p className="text-red-500 dark:text-[#FCA5A5]">
        Error loading scenarios. Please try again later.
      </p>
    );
  }

  if (!scenarios || !Array.isArray(scenarios) || scenarios.length === 0) {
    return <p className="text-gray-500 dark:text-[#A0A0A0]">No scenarios available.</p>;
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
          className="text-left rounded-2xl p-6 transition-all
                     bg-[rgba(130,167,161,0.08)] dark:bg-[rgba(212,232,229,0.05)]
                     border border-[rgba(130,167,161,0.3)] dark:border-[rgba(212,232,229,0.15)]
                     hover:border-[rgba(130,167,161,0.5)] dark:hover:border-[rgba(212,232,229,0.3)]
                     hover:bg-[rgba(130,167,161,0.12)] dark:hover:bg-[rgba(212,232,229,0.08)]
                     shadow-sm"
        >
          <h2 className="text-base font-semibold text-gray-800 dark:text-[#EBEBEB]">
            Create Your Own
          </h2>
          <p className="mt-2 text-sm text-gray-500 dark:text-[#A0A0A0] leading-relaxed">
            Describe any conversation partner you want to practice with.
          </p>
          <div className="mt-4 flex items-baseline gap-2 text-sm">
            <span className="text-gray-400 dark:text-[#6B6B6B] whitespace-nowrap">
              You'll talk with:
            </span>
            <span className="font-semibold text-gray-700 dark:text-[#B5B5B5]">
              Anyone you need to talk to
            </span>
          </div>
        </button>
      </div>

      {/* Personal-conversation personas (#319), open to everyone in their own
          section below the other scenarios (Hanna, 21 Dec 2026). */}
      {personal.length > 0 && (
        <section aria-labelledby="home-personal-conversations" className="mt-10">
          <h3
            id="home-personal-conversations"
            className="text-lg font-semibold text-gray-900 dark:text-[#EBEBEB]"
          >
            Personal conversations <BetaBadge className="ml-1" />
          </h3>
          <p className="mt-1 mb-4 text-sm text-gray-500 dark:text-[#A0A0A0]">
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
