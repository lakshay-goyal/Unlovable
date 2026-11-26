'use client';

const HERO_PROMPT_SELECTOR = '#landing-prompt';

const findHeroPrompt = (): HTMLTextAreaElement | null =>
  document.querySelector<HTMLTextAreaElement>(HERO_PROMPT_SELECTOR) ??
  document.querySelector<HTMLTextAreaElement>('textarea');

/**
 * Writes into the (React-controlled) hero textarea by going through the native value setter and
 * dispatching an `input` event, so the form's own onChange handler picks the new text up.
 */
const fillHeroPrompt = (textarea: HTMLTextAreaElement, prompt: string): void => {
  // Reflect.set with the element as receiver runs the prototype's native `value` setter.
  Reflect.set(HTMLTextAreaElement.prototype, 'value', prompt, textarea);
  textarea.dispatchEvent(new Event('input', { bubbles: true }));
};

/**
 * Scrolls back to the hero and focuses its prompt box. When a prompt is given it is placed in the
 * box first, so showcase cards can "remix" their prompt without duplicating the form.
 */
export const focusHeroPrompt = (prompt?: string): void => {
  window.scrollTo({ top: 0, behavior: 'smooth' });

  const textarea = findHeroPrompt();

  if (!textarea) {
    return;
  }

  if (prompt) {
    fillHeroPrompt(textarea, prompt);
  }

  window.setTimeout(() => {
    textarea.focus({ preventScroll: true });
    const end = textarea.value.length;
    textarea.setSelectionRange(end, end);
  }, 450);
};
