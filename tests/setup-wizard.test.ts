import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { BotConfig } from '../src/types.ts';
import { ConfigService } from '../src/server/configService.ts';
import { validateConfig } from '../src/server/validation.ts';
import {
  SETUP_WIZARD_STEPS,
  getSetupAccountSummary,
  nextSetupStep,
  prevSetupStep,
  shouldShowFirstRunSetup
} from '../src/setupWizard.ts';

function makeConfig(overrides: Partial<BotConfig> = {}): BotConfig {
  return {
    twitchChannel: '',
    twitchBotUsername: '',
    twitchBotOauthToken: '',
    twitchClientId: '',
    ytmdaCompanionUrl: 'http://localhost:9863',
    ytmdaAuthToken: '',
    overlayPort: 3000,
    maxSongDurationSeconds: 420,
    maxActivePerViewer: 2,
    voteSkipThreshold: 3,
    autoPlayRadio: true,
    nowPlayingCooldownSeconds: 15,
    companionConnected: false,
    twitchConnected: false,
    simulationMode: false,
    setupCompleted: false,
    ...overrides
  };
}

describe('First-Run Setup Wizard helpers', () => {
  it('shows wizard on fresh unconfigured start outside OBS routes', () => {
    assert.equal(shouldShowFirstRunSetup(makeConfig(), false), true);
  });

  it('never shows wizard on OBS routes or when config is missing', () => {
    assert.equal(shouldShowFirstRunSetup(makeConfig(), true), false);
    assert.equal(shouldShowFirstRunSetup(undefined, false), false);
  });

  it('hides wizard when setupCompleted is true or an account is already linked', () => {
    assert.equal(shouldShowFirstRunSetup(makeConfig({ setupCompleted: true }), false), false);
    assert.equal(shouldShowFirstRunSetup(makeConfig({ twitchTokenConfigured: true }), false), false);
    assert.equal(shouldShowFirstRunSetup(makeConfig({ spotifyConnected: true }), false), false);
    assert.equal(shouldShowFirstRunSetup(makeConfig({ ytmTokenConfigured: true }), false), false);
    assert.equal(shouldShowFirstRunSetup(makeConfig({ twitchChannel: 'mychannel' }), false), false);
  });

  it('navigates wizard steps in order and clamps at boundaries', () => {
    assert.deepEqual(SETUP_WIZARD_STEPS, ['welcome', 'twitch', 'music', 'done']);
    assert.equal(nextSetupStep('welcome'), 'twitch');
    assert.equal(nextSetupStep('twitch'), 'music');
    assert.equal(nextSetupStep('music'), 'done');
    assert.equal(nextSetupStep('done'), 'done');
    assert.equal(prevSetupStep('welcome'), 'welcome');
    assert.equal(prevSetupStep('done'), 'music');
  });

  it('summarizes linked accounts accurately', () => {
    assert.deepEqual(getSetupAccountSummary(makeConfig()), {
      twitchReady: false,
      spotifyReady: false,
      ytmReady: false,
      anyMusicReady: false
    });
    assert.deepEqual(
      getSetupAccountSummary(makeConfig({ twitchTokenConfigured: true, spotifyConnected: true })),
      {
        twitchReady: true,
        spotifyReady: true,
        ytmReady: false,
        anyMusicReady: true
      }
    );
  });

  it('persists setupCompleted in ConfigService across reloads', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tmb-setup-'));
    const configPath = path.join(tmpDir, 'bot-config.json');
    try {
      const service1 = new ConfigService(configPath);
      assert.equal(service1.get().setupCompleted, false);

      service1.update({ setupCompleted: true });
      const service2 = new ConfigService(configPath);
      assert.equal(service2.get().setupCompleted, true);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('accepts setupCompleted in validateConfig for POST /api/config', () => {
    assert.deepEqual(validateConfig({ setupCompleted: true }), { setupCompleted: true });
    assert.deepEqual(validateConfig({ setupCompleted: false }), { setupCompleted: false });
    assert.throws(() => validateConfig({ setupCompleted: 'yes' }));
  });
});
