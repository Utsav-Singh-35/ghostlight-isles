import { el, setText } from './dom';

export interface Intro {
  /** Hides the title screen with a fade. Safe to call more than once. */
  hide(): void;
  readonly visible: boolean;
  /** Shows who is signed in, or the Sign up and Log in buttons for a guest (null), and whether the guest plays the demo base. */
  setAccount(username: string | null, demo?: boolean): void;
}

export interface IntroAccount {
  signup(): void;
  login(): void;
}

export interface IntroShortcut {
  readonly label: string;
  readonly run: () => void;
}

/** The title screen shown while the camera circles the ship, with quick ways in for judges. */
export function createIntro(parent: HTMLElement, onStart: () => void, shortcuts: readonly IntroShortcut[] = [], account?: IntroAccount): Intro {
  const root = el('div', 'intro');
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-labelledby', 'intro-title');

  const title = el('h1', 'intro-title', 'Ghostlight Isles');
  title.id = 'intro-title';
  const tagline = el('p', 'intro-tagline', 'The dead sail at night. Keep your lanterns lit.');
  const story = el(
    'p',
    'intro-story',
    'On Samhain the wall between the living and the dead grew thin, and here it never closed. You have one small ship, two crew and one lit island, Last Light. Every other island is haunted.',
  );

  const keys = el('ul', 'intro-keys');
  for (const [key, action] of [
    ['W / S', 'Raise or lower the sails'],
    ['A / D', 'Steer'],
    ['Drag', 'Look around'],
    ['Scroll', 'Zoom'],
    ['M', 'Sound on or off'],
  ]) {
    const item = el('li');
    item.append(el('kbd', undefined, key), el('span', undefined, action));
    keys.append(item);
  }

  const button = el('button', 'intro-start', 'Set sail');
  button.type = 'button';
  const hint = el('p', 'intro-hint', 'or press W');

  // Accounts: play as a guest at once, or sign up or log in to keep a captain on every device.
  const accountRow = el('div', 'intro-account');
  const who = el('p', 'intro-account-text', 'Loading your captain…');
  const buttons = el('div', 'intro-account-buttons');
  const signup = el('button', 'ghost-button intro-signup', 'Sign up');
  signup.type = 'button';
  const login = el('button', 'ghost-button', 'Log in');
  login.type = 'button';
  buttons.append(signup, login);
  buttons.hidden = true;
  accountRow.append(who, buttons);

  root.append(title, tagline, story, keys, button, hint);
  if (account) root.append(accountRow);
  let visible = true;
  const hide = () => {
    if (!visible) return;
    visible = false;
    root.classList.add('intro-hidden');
    window.setTimeout(() => root.remove(), 900);
  };

  if (shortcuts.length) {
    const quick = el('div', 'intro-quick');
    quick.append(el('span', 'intro-quick-label', 'Short on time? Jump straight in:'));
    for (const shortcut of shortcuts) {
      const link = el('button', 'ghost-button', shortcut.label);
      link.type = 'button';
      link.addEventListener('click', () => {
        hide();
        shortcut.run();
      });
      quick.append(link);
    }
    root.append(quick);
  }
  parent.append(root);
  button.addEventListener('click', () => {
    hide();
    onStart();
  });
  signup.addEventListener('click', () => {
    hide();
    account?.signup();
  });
  login.addEventListener('click', () => {
    hide();
    account?.login();
  });
  button.focus({ preventScroll: true });

  return {
    hide,
    get visible() {
      return visible;
    },
    setAccount(username, demo = false) {
      setText(
        who,
        username
          ? `Signed in as ${username}. Set sail to carry on.`
          : demo
            ? 'Playing as a guest with the demo base: Last Light is built up and your fleet is ready, so you can see everything at once. The demo is for guest accounts only. Sign up to start your own captain from the beginning, or log in to one you saved before.'
            : 'Playing as a guest, saved in this browser. Sign up to keep your captain on any device, or log in to one you saved before.',
      );
      buttons.hidden = username !== null;
    },
  };
}
