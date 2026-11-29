/** Support links published with a book's website: which addresses are allowed. */
import { SUPPORT_KINDS, type SupportKind, type SupportLink } from './model';

export const SUPPORT_NAMES: Record<SupportKind, string> = {
  patreon: 'Patreon',
  kofi: 'Ko-fi',
  gumroad: 'Gumroad',
  discord: 'Discord',
  newsletter: 'Newsletter',
};

export const MAX_SUPPORT_URL = 500;
export const MAX_SUPPORT_LABEL = 60;

/** An https address a reader can safely be sent to, or a plain-language reason why not. */
export function checkSupportUrl(value: string): { url: string } | { error: string } {
  const text = value.trim();
  let url: URL;
  try {
    url = new URL(/^[a-z][a-z0-9+.-]*:/i.test(text) ? text : `https://${text}`);
  } catch {
    return { error: 'That is not a web address.' };
  }
  if (url.protocol !== 'https:') return { error: 'Use an address that starts with https://' };
  if (!url.hostname.includes('.') || url.username || url.password) return { error: 'That is not a web address.' };
  if (url.href.length > MAX_SUPPORT_URL) return { error: 'That address is too long.' };
  return { url: url.href };
}

/** The links that can be published: known kinds, one each, in a fixed order, with usable addresses. */
export function usableSupport(links: SupportLink[] | undefined): SupportLink[] {
  return SUPPORT_KINDS.flatMap((kind) => {
    const link = links?.find((l) => l.kind === kind);
    if (!link) return [];
    const checked = checkSupportUrl(link.url);
    if (!('url' in checked)) return [];
    const label = link.label?.trim().slice(0, MAX_SUPPORT_LABEL);
    return [{ kind, url: checked.url, ...(label ? { label } : {}) }];
  });
}
