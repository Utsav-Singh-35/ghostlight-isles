import { el, setText } from './dom';

export interface Choice {
  readonly label: string;
  /** What choosing it does, in plain words, shown under the label. */
  readonly detail?: string;
  readonly primary?: boolean;
  readonly run: () => void;
}

/**
 * A card that asks the captain to choose: a Blood Moon bargain, a trick-or-treat caller, a
 * drifter's find. Buttons say exactly what they do. Text goes through textContent only.
 */
export class ChoiceCard {
  private readonly root: HTMLElement;
  private readonly title: HTMLElement;
  private readonly body: HTMLElement;
  private readonly actions: HTMLElement;
  private signature = '';

  constructor(parent: HTMLElement, className = '') {
    this.root = el('div', `choice-card ${className}`.trim());
    this.root.setAttribute('role', 'dialog');
    this.root.hidden = true;
    this.title = el('div', 'cc-title');
    this.body = el('div', 'cc-body');
    this.actions = el('div', 'cc-actions');
    this.root.append(this.title, this.body, this.actions);
    parent.append(this.root);
  }

  get visible(): boolean {
    return !this.root.hidden;
  }

  /** Shows the card; rebuilds only when its words change, so it can be called every frame. */
  show(title: string, lines: readonly string[], choices: readonly Choice[]): void {
    this.root.hidden = false;
    const signature = `${title}|${lines.join('\n')}|${choices.map((c) => `${c.label}:${c.detail ?? ''}`).join('|')}`;
    if (signature === this.signature) {
      // Same words: keep the buttons, but point them at the newest handlers.
      this.handlers = choices.map((c) => c.run);
      return;
    }
    this.signature = signature;
    this.handlers = choices.map((c) => c.run);
    setText(this.title, title);
    this.body.replaceChildren(...lines.map((line) => el('p', 'cc-line', line)));
    this.actions.replaceChildren(
      ...choices.map((c, i) => {
        const button = el('button', c.primary ? 'cc-choice cc-primary' : 'cc-choice');
        button.type = 'button';
        button.append(el('span', 'cc-label', c.label));
        if (c.detail) button.append(el('span', 'cc-detail', c.detail));
        button.addEventListener('click', () => this.handlers[i]?.());
        return button;
      }),
    );
  }

  private handlers: Array<() => void> = [];

  hide(): void {
    this.root.hidden = true;
    this.signature = '';
  }
}
