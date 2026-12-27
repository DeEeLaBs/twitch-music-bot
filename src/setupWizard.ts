import type { BotConfig } from './types.ts';

export type SetupWizardStep = 'welcome' | 'twitch' | 'music' | 'done';

export const SETUP_WIZARD_STEPS: SetupWizardStep[] = ['welcome', 'twitch', 'music', 'done'];

/**
 * Shows the first-run onboarding modal only outside OBS routes when setup has
 * not yet been completed or skipped and no account is linked yet.
 */
export function shouldShowFirstRunSetup(config: BotConfig | undefined, isObsRoute: boolean): boolean {
  if (isObsRoute || !config || config.setupCompleted === true) return false;
  const hasLinkedAccount = Boolean(
    config.twitchTokenConfigured ||
    config.twitchConnected ||
    config.spotifyConnected ||
    config.ytmTokenConfigured ||
    config.twitchChannel?.trim()
  );
  return !hasLinkedAccount;
}

export function getSetupAccountSummary(config: BotConfig) {
  const twitchReady = Boolean(config.twitchTokenConfigured || config.twitchConnected);
  const spotifyReady = Boolean(config.spotifyConnected);
  const ytmReady = Boolean(config.ytmTokenConfigured || config.companionConnected);
  return {
    twitchReady,
    spotifyReady,
    ytmReady,
    anyMusicReady: spotifyReady || ytmReady
  };
}

export function nextSetupStep(current: SetupWizardStep): SetupWizardStep {
  const idx = SETUP_WIZARD_STEPS.indexOf(current);
  if (idx === -1 || idx >= SETUP_WIZARD_STEPS.length - 1) return SETUP_WIZARD_STEPS[SETUP_WIZARD_STEPS.length - 1];
  return SETUP_WIZARD_STEPS[idx + 1];
}

export function prevSetupStep(current: SetupWizardStep): SetupWizardStep {
  const idx = SETUP_WIZARD_STEPS.indexOf(current);
  if (idx <= 0) return SETUP_WIZARD_STEPS[0];
  return SETUP_WIZARD_STEPS[idx - 1];
}
