import { globalShortcut, shell } from 'electron';
import type { Menubar } from 'electron-menubar';

import { EVENTS } from '../../shared/events';
import { logWarn } from '../../shared/logger';

import { registerSystemHandlers } from './system';

const onMock = vi.fn();
const applyKeepWindowOnBlurMock = vi.fn();
const setX11BackendMock = vi.fn();

vi.mock('../../shared/logger', () => ({
  logInfo: vi.fn(),
  logWarn: vi.fn(),
  logError: vi.fn(),
  toError: (err: unknown) =>
    err instanceof Error ? err : new Error(String(err)),
}));

vi.mock('../lifecycle/window', () => ({
  applyKeepWindowOnBlur: (...args: unknown[]) =>
    applyKeepWindowOnBlurMock(...args),
}));

vi.mock('../ozone', () => ({
  setX11Backend: (...args: unknown[]) => setX11BackendMock(...args),
}));

vi.mock('electron', () => ({
  ipcMain: {
    on: (...args: unknown[]) => onMock(...args),
  } satisfies Pick<Electron.IpcMain, 'on'>,
  globalShortcut: {
    register: vi.fn(),
    unregister: vi.fn(),
  } satisfies Pick<Electron.GlobalShortcut, 'register' | 'unregister'>,
  app: {
    setLoginItemSettings: vi.fn(),
  } satisfies Pick<Electron.App, 'setLoginItemSettings'>,
  shell: {
    openExternal: vi.fn(async () => undefined),
  } satisfies Pick<Electron.Shell, 'openExternal'>,
  powerMonitor: {
    on: vi.fn(),
  } satisfies Pick<Electron.PowerMonitor, 'on'>,
}));

describe('main/handlers/system.ts', () => {
  let menubar: Menubar;
  let setGlobalShortcutMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    setGlobalShortcutMock = vi.fn().mockReturnValue(true);

    menubar = {
      showWindow: vi.fn(async () => undefined),
      hideWindow: vi.fn(),
      setGlobalShortcut: setGlobalShortcutMock,
      window: {
        isVisible: vi.fn().mockReturnValue(false),
      },
    } as unknown as Menubar;
  });

  describe('registerSystemHandlers', () => {
    it('registers handlers without throwing', () => {
      expect(() => registerSystemHandlers(menubar)).not.toThrow();
    });

    it('registers expected system IPC event handlers', () => {
      registerSystemHandlers(menubar);

      const registeredEvents = onMock.mock.calls.map(
        (call: [string]) => call[0],
      );

      expect(registeredEvents).toContain(EVENTS.OPEN_EXTERNAL);
      expect(registeredEvents).toContain(EVENTS.UPDATE_KEYBOARD_SHORTCUT);
      expect(registeredEvents).toContain(EVENTS.UPDATE_AUTO_LAUNCH);
      expect(registeredEvents).toContain(EVENTS.UPDATE_KEEP_WINDOW_ON_BLUR);
      expect(registeredEvents).toContain(EVENTS.UPDATE_USE_X11_BACKEND);
    });

    describe('OPEN_EXTERNAL', () => {
      function openExternal(payload: unknown) {
        registerSystemHandlers(menubar);
        const call = onMock.mock.calls.find(
          ([eventName]) => eventName === EVENTS.OPEN_EXTERNAL,
        );
        if (!call) {
          throw new Error('OPEN_EXTERNAL handler not registered');
        }
        call[1]({}, payload);
      }

      beforeEach(() => {
        vi.mocked(shell.openExternal).mockClear();
        vi.mocked(logWarn).mockClear();
      });

      it.each([
        [
          'HTTPS://GitHub.com/setchy/atlassify',
          'https://github.com/setchy/atlassify',
        ],
        [
          'http://git.internal:3000/issues/42',
          'http://git.internal:3000/issues/42',
        ],
      ])('opens %s in the default browser', (url, expected) => {
        openExternal({ url, activate: true });

        expect(shell.openExternal).toHaveBeenCalledExactlyOnceWith(expected, {
          activate: true,
        });
      });

      it.each([
        'file:///etc/passwd',
        'javascript:alert(1)',
        'atlassify://open',
        '//example.com',
        '/relative/path',
        'https://',
        'https://user:password@example.com',
      ])('does not open unsupported or malformed URL %s', (url) => {
        openExternal({ url, activate: true });

        expect(shell.openExternal).not.toHaveBeenCalled();
      });

      it('ignores malformed IPC payloads', () => {
        openExternal(undefined);
        openExternal(null);
        openExternal({ url: 42, activate: true });
        openExternal({ url: 'https://example.com', activate: 'true' });

        expect(shell.openExternal).not.toHaveBeenCalled();
      });

      it('handles failures to open the default browser', async () => {
        vi.mocked(shell.openExternal).mockRejectedValueOnce(
          new Error('no browser'),
        );

        openExternal({ url: 'https://example.com', activate: true });
        await Promise.resolve();

        expect(logWarn).toHaveBeenCalledWith(
          'main:open-external',
          'Failed to open external link',
        );
      });
    });

    it('forwards keep-window-on-blur changes to menubar', () => {
      registerSystemHandlers(menubar);
      const call = onMock.mock.calls.find(
        ([eventName]) => eventName === EVENTS.UPDATE_KEEP_WINDOW_ON_BLUR,
      );

      call?.[1]({}, true);

      expect(applyKeepWindowOnBlurMock).toHaveBeenCalledWith(menubar, true);
    });

    it('persists X11 backend changes', () => {
      registerSystemHandlers(menubar);
      const call = onMock.mock.calls.find(
        ([eventName]) => eventName === EVENTS.UPDATE_USE_X11_BACKEND,
      );

      call?.[1]({}, true);

      expect(setX11BackendMock).toHaveBeenCalledWith(true);
    });

    it('shows the menubar window when the shortcut toggles it from hidden', () => {
      vi.mocked(globalShortcut.register).mockClear();

      registerSystemHandlers(menubar);
      const call = onMock.mock.calls.find(
        ([eventName]) => eventName === EVENTS.UPDATE_KEYBOARD_SHORTCUT,
      );
      expect(call).toBeDefined();

      call?.[1](
        {},
        {
          enabled: true,
          keyboardShortcut: 'CommandOrControl+A',
        },
      );

      const shortcutHandler = vi.mocked(globalShortcut.register).mock
        .calls[0]?.[1];
      expect(shortcutHandler).toBeDefined();
      shortcutHandler?.();

      expect(menubar.showWindow).toHaveBeenCalled();
    });
  });
});
