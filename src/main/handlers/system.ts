import { app, globalShortcut, powerMonitor, shell } from 'electron';
import type { Menubar } from 'electron-menubar';

import {
  EVENTS,
  type IAutoLaunch,
  type IKeyboardShortcut,
} from '../../shared/events';
import { logError, logInfo, logWarn, toError } from '../../shared/logger';

import { onMainEvent, sendRendererEvent } from '../events';
import { applyKeepWindowOnBlur } from '../lifecycle/window';
import { setX11Backend } from '../ozone';
import { isDevMode, sanitizeExternalUrl } from '../utils';

/**
 * Register IPC handlers for OS-level system operations.
 *
 * @param mb - The menubar instance used for show/hide on keyboard shortcut activation.
 */
export function registerSystemHandlers(mb: Menubar): void {
  /**
   * Handle system wake from sleep/hibernate
   */
  powerMonitor.on('resume', () => {
    sendRendererEvent(mb, EVENTS.SYSTEM_WAKE);
    logInfo('power-monitor', 'resume event triggered, will refetch data');
  });

  /**
   * Handle screen unlock (user returned to device)
   */
  powerMonitor.on('unlock-screen', () => {
    sendRendererEvent(mb, EVENTS.SYSTEM_WAKE);
    logInfo(
      'power-monitor',
      'unlock-screen event triggered, will refetch data',
    );
  });

  /**
   * Open the given URL in the user's default browser, with an option to activate the app.
   */
  onMainEvent(EVENTS.OPEN_EXTERNAL, (_, payload) => {
    const { url, activate } = payload ?? {};
    if (typeof url !== 'string' || typeof activate !== 'boolean') {
      return;
    }

    // Validate at the IPC boundary; the renderer's link filter is not a security boundary.
    const safeUrl = sanitizeExternalUrl(url);
    if (!safeUrl) {
      return;
    }

    void shell.openExternal(safeUrl, { activate }).catch(() => {
      logWarn('main:open-external', 'Failed to open external link');
    });
  });

  /**
   * Register or unregister a global keyboard shortcut that toggles the menubar window visibility.
   */
  onMainEvent(
    EVENTS.UPDATE_KEYBOARD_SHORTCUT,
    (_, { enabled, keyboardShortcut }: IKeyboardShortcut) => {
      if (!enabled) {
        globalShortcut.unregister(keyboardShortcut);
        return;
      }

      globalShortcut.register(keyboardShortcut, () => {
        if (mb.window.isVisible()) {
          mb.hideWindow();
        } else {
          mb.showWindow().catch((err) => {
            logError(
              'system',
              'Failed to show window from keyboard shortcut',
              toError(err),
            );
          });
        }
      });
    },
  );

  /**
   * Update the application's auto-launch setting based on the provided configuration.
   *
   * Skipped in development: the unsigned dev Electron binary cannot register as a
   * macOS login item, so calling this would only emit a Chromium error log.
   */
  onMainEvent(EVENTS.UPDATE_AUTO_LAUNCH, (_, settings: IAutoLaunch) => {
    if (isDevMode()) {
      return;
    }
    app.setLoginItemSettings(settings);
  });

  /**
   * Toggle whether the window stays open when it loses focus.
   */
  onMainEvent(EVENTS.UPDATE_KEEP_WINDOW_ON_BLUR, (_, value: boolean) => {
    applyKeepWindowOnBlur(mb, value);
  });

  /**
   * Persist the Linux X11 backend preference. Only read during startup, so the
   * change applies on the next launch.
   */
  onMainEvent(EVENTS.UPDATE_USE_X11_BACKEND, (_, value: boolean) => {
    setX11Backend(value);
  });
}
