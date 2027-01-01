/**
 * Application-wide constants shared across main, preload, and renderer processes.
 */
export const APPLICATION = {
  ID: 'com.electron.atlassify',

  NAME: 'Atlassify',

  EVENT_PREFIX: 'atlassify:',

  FIRST_RUN_FOLDER: 'atlassify-first-run',

  WEBSITE: 'https://atlassify.io',

  REPO_SLUG: 'setchy/atlassify',

  DEFAULT_KEYBOARD_SHORTCUT: 'CommandOrControl+Shift+Alt+A',

  NOTIFICATION_SOUND: 'notification.wav',

  UPDATE_CHECK_INTERVAL_MS: 24 * 60 * 60 * 1000, // 24 hours

  UPDATE_NOT_AVAILABLE_DISPLAY_MS: 60 * 1000, // 60 seconds
} as const;
