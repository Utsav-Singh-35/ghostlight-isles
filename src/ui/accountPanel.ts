import { ACCOUNTS, ECONOMY } from '../sim/balance';
import { el, setText } from './dom';

export interface AccountActions {
  /** Each resolves, or rejects with a message that is safe to show. */
  register(username: string, password: string): Promise<void>;
  login(username: string, password: string): Promise<void>;
  logout(): void;
  close(): void;
}

export interface AccountView {
  readonly name: string;
  /** Missing for guests. */
  readonly username?: string;
  readonly online: boolean;
  /** A guest playing the demo base, which stays with guests: signing up starts fresh (guest-demo). */
  readonly demo?: boolean;
}

export type AccountTab = 'signup' | 'login';

const USERNAME_HINT = `${ACCOUNTS.usernameMinLength} to ${ACCOUNTS.usernameMaxLength} letters, numbers or _, starting with a letter`;
const PASSWORD_HINT = `${ACCOUNTS.passwordMinLength} to ${ACCOUNTS.passwordMaxLength} characters`;
const USERNAME = new RegExp(`^[A-Za-z][A-Za-z0-9_]{${ACCOUNTS.usernameMinLength - 1},${ACCOUNTS.usernameMaxLength - 1}}$`);

/** Gives each input its own id, so labels and hints point at it. */
let fieldCount = 0;

interface Field {
  /** The field's wrapper: label, input and hint. */
  readonly label: HTMLElement;
  readonly input: HTMLInputElement;
  readonly hint: HTMLElement;
}

/**
 * The Account panel. A guest sees two tabs: Sign up (keeps this captain under a username) and
 * Log in (switches to a captain saved before). A signed-in captain sees who they are and Log out.
 * Every message says what will happen to the captain's progress.
 */
export class AccountPanel {
  private readonly root: HTMLElement;
  private readonly title: HTMLElement;
  private readonly body: HTMLElement;
  private busy = false;
  private tab: AccountTab = 'signup';
  private view: AccountView | null = null;

  constructor(
    parent: HTMLElement,
    private readonly actions: AccountActions,
  ) {
    this.root = el('aside', 'side-panel account-panel');
    this.root.hidden = true;
    this.root.setAttribute('aria-label', 'Account');
    this.title = el('h2', 'bp-title', 'Account');
    this.body = el('div', 'bp-body');
    const close = el('button', 'ghost-button bp-close', 'Close');
    close.type = 'button';
    close.addEventListener('click', () => actions.close());
    this.root.append(this.title, this.body, close);
    parent.append(this.root);
  }

  get visible(): boolean {
    return !this.root.hidden;
  }

  close(): void {
    this.root.hidden = true;
  }

  /** Opens the panel; a guest sees the given tab (Sign up when left out). */
  show(view: AccountView, tab: AccountTab = this.tab): void {
    this.view = view;
    this.tab = tab;
    this.render();
    this.root.hidden = false;
    this.root.querySelector<HTMLInputElement>('input')?.focus();
  }

  private render(): void {
    const view = this.view;
    if (!view) return;
    setText(this.title, view.username ? 'Your account' : this.tab === 'signup' ? 'Sign up' : 'Log in');
    this.body.replaceChildren(...(view.username ? this.signedIn(view) : this.guest(view)));
  }

  private switchTo(tab: AccountTab): void {
    this.tab = tab;
    this.render();
    this.root.querySelector<HTMLInputElement>('input')?.focus();
  }

  private signedIn(view: AccountView): Node[] {
    const status = el('div', 'ac-status ac-status-on');
    status.append(el('span', 'ac-status-dot'), el('span', undefined, `Signed in as ${view.username}`));
    const where = el('p', 'ac-note', view.online ? 'Your captain is saved online. Log in with this username and password on any device to carry on.' : 'Playing offline: this account is saved in this browser only.');
    const logout = el('button', 'bp-action ac-submit ac-logout', 'Log out');
    logout.type = 'button';
    logout.addEventListener('click', () => this.actions.logout());
    const after = el('p', 'ac-note ac-small', 'Logging out keeps your captain safe on the server and returns this browser to its guest captain.');
    return [status, where, logout, after];
  }

  private guest(view: AccountView): Node[] {
    const status = el('div', 'ac-status');
    status.append(el('span', 'ac-status-dot'), el('span', undefined, `Playing as ${view.name}, a guest`));
    const risk = el('p', 'ac-note ac-small', `A guest lives only in this browser.${view.online ? '' : ' Offline: accounts are saved in this browser only.'}`);
    const tabs = el('div', 'ac-tabs');
    tabs.setAttribute('role', 'tablist');
    for (const [id, label] of [['signup', 'Sign up'], ['login', 'Log in']] as const) {
      const b = el('button', `ac-tab${this.tab === id ? ' ac-tab-on' : ''}`, label);
      b.type = 'button';
      b.setAttribute('role', 'tab');
      b.setAttribute('aria-selected', String(this.tab === id));
      b.addEventListener('click', () => this.switchTo(id));
      tabs.append(b);
    }
    return [status, risk, tabs, this.tab === 'signup' ? this.signupForm(view) : this.loginForm()];
  }

  private signupForm(view: AccountView): HTMLFormElement {
    const form = el('form', 'ac-form');
    form.noValidate = true;
    form.setAttribute('aria-label', 'Sign up');
    const keeps = view.demo
      ? el('p', 'ac-note ac-small bp-demo', `The demo base is for guest accounts only. Your new captain starts fresh: Last Light at level 1 with one Cannon Tower, ${ECONOMY.start.gold} gold and a brig. The username becomes your captain's name.`)
      : el('p', 'ac-note ac-small', `${view.name}'s gold, islands, ships and crew come with you; the username becomes your captain's name.`);
    const username = this.field('Username', 'text', 'username', USERNAME_HINT);
    const password = this.field('Password', 'password', 'new-password', PASSWORD_HINT);
    const confirm = this.field('Confirm password', 'password', 'new-password', 'Type the same password again');
    username.input.maxLength = ACCOUNTS.usernameMaxLength;
    for (const f of [password, confirm]) f.input.maxLength = ACCOUNTS.passwordMaxLength;
    // Say as you type whether the username will be accepted.
    username.input.addEventListener('input', () => {
      const v = username.input.value.trim();
      username.hint.classList.toggle('ac-hint-ok', USERNAME.test(v));
      username.hint.classList.toggle('ac-hint-bad', v !== '' && !USERNAME.test(v));
      setText(username.hint, v === '' ? USERNAME_HINT : USERNAME.test(v) ? 'Looks good. The server checks nobody else has it.' : USERNAME_HINT);
    });
    const show = this.showToggle([password, confirm]);
    const { error, button } = this.submitRow(view.demo ? 'Create account and start fresh' : 'Create account and keep my captain');
    form.append(keeps, username.label, password.label, confirm.label, show, error, button, this.switchLine('Already have an account?', 'Log in', 'login'));
    this.onSubmit(form, button, error, () => {
      const name = username.input.value.trim();
      const secret = password.input.value;
      if (!USERNAME.test(name)) return `Usernames use ${USERNAME_HINT}.`;
      if (secret.length < ACCOUNTS.passwordMinLength || secret.length > ACCOUNTS.passwordMaxLength) return `Passwords need ${PASSWORD_HINT}.`;
      if (confirm.input.value !== secret) return "The two passwords don't match.";
      return () => this.actions.register(name, secret);
    });
    return form;
  }

  private loginForm(): HTMLFormElement {
    const form = el('form', 'ac-form');
    form.noValidate = true;
    form.setAttribute('aria-label', 'Log in');
    const username = this.field('Username', 'text', 'username', 'Letters in any case');
    const password = this.field('Password', 'password', 'current-password', '');
    username.input.maxLength = ACCOUNTS.usernameMaxLength;
    password.input.maxLength = ACCOUNTS.passwordMaxLength;
    const show = this.showToggle([password]);
    const { error, button } = this.submitRow('Log in');
    const swap = el('p', 'ac-note ac-small', 'Logging in switches this browser to that captain. Your guest stays here: log out later to come back to it.');
    form.append(username.label, password.label, show, error, button, swap, this.switchLine('New here?', 'Sign up', 'signup'));
    this.onSubmit(form, button, error, () => {
      const name = username.input.value.trim();
      const secret = password.input.value;
      if (!USERNAME.test(name)) return `Usernames use ${USERNAME_HINT}.`;
      if (secret.length < ACCOUNTS.passwordMinLength || secret.length > ACCOUNTS.passwordMaxLength) return `Passwords need ${PASSWORD_HINT}.`;
      return () => this.actions.login(name, secret);
    });
    return form;
  }

  /** Runs the form's quick checks, then its action; a string from `check` is the problem to show. */
  private onSubmit(form: HTMLFormElement, button: HTMLButtonElement, error: HTMLElement, check: () => string | (() => Promise<void>)): void {
    const label = button.textContent ?? '';
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      if (this.busy) return;
      // Quick checks before asking the server, which checks again and has the last word.
      const result = check();
      if (typeof result === 'string') {
        error.textContent = result;
        return;
      }
      this.busy = true;
      button.disabled = true;
      button.textContent = 'One moment…';
      error.textContent = '';
      result()
        .catch((e: unknown) => {
          error.textContent = e instanceof Error ? e.message : 'Something went wrong. Try again.';
        })
        .finally(() => {
          this.busy = false;
          button.disabled = false;
          button.textContent = label;
        });
    });
  }

  private submitRow(label: string): { error: HTMLElement; button: HTMLButtonElement } {
    const error = el('p', 'ac-error');
    error.setAttribute('role', 'alert');
    const button = el('button', 'bp-action ac-submit', label);
    button.type = 'submit';
    return { error, button };
  }

  private switchLine(question: string, label: string, tab: AccountTab): HTMLElement {
    const line = el('p', 'ac-switch', `${question} `);
    const link = el('button', 'ac-link', label);
    link.type = 'button';
    link.addEventListener('click', () => this.switchTo(tab));
    line.append(link);
    return line;
  }

  private showToggle(fields: readonly Field[]): HTMLLabelElement {
    const label = el('label', 'ac-show');
    const box = el('input');
    box.type = 'checkbox';
    box.addEventListener('change', () => {
      for (const f of fields) f.input.type = box.checked ? 'text' : 'password';
    });
    label.append(box, document.createTextNode(' Show password'));
    return label;
  }

  /** A labelled input with its hint below; the hint describes the input but isn't part of its name. */
  private field(text: string, type: string, autocomplete: string, hint: string): Field {
    const id = `ac-${++fieldCount}`;
    const wrap = el('div', 'ac-field');
    const label = el('label', 'ac-label', text);
    label.htmlFor = id;
    const input = el('input', 'ac-input');
    input.id = id;
    input.type = type;
    input.autocomplete = autocomplete as AutoFill;
    input.spellcheck = false;
    input.autocapitalize = 'off';
    const hintEl = el('span', 'ac-hint', hint);
    hintEl.id = `${id}-hint`;
    input.setAttribute('aria-describedby', hintEl.id);
    wrap.append(label, input, hintEl);
    return { label: wrap, input, hint: hintEl };
  }
}
