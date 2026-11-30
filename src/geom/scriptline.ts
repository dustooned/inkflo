/**
 * One script line as the three things the Script cards show: what kind of balloon, who says it and
 * the words. The stored form stays the written line ("MAYA (whisper): Shh."), so books, "Type as
 * text" and lettering read it exactly as before. Pure.
 */
import { formatDialogueLine, parseLine, SPEAKER_NAME } from './lettering';

export const LINE_KINDS = [
  { id: 'speech', label: 'Speech' },
  { id: 'whisper', label: 'Whisper' },
  { id: 'shout', label: 'Shout' },
  { id: 'thought', label: 'Thought' },
  { id: 'box', label: 'Caption' },
  { id: 'sfx', label: 'Sound effect' },
] as const;
export type LineKind = (typeof LINE_KINDS)[number]['id'];

export interface LineParts {
  kind: LineKind;
  speaker: string;
  words: string;
}

export const hasSpeaker = (kind: LineKind): boolean => kind !== 'box' && kind !== 'sfx';

export function lineParts(raw: string): LineParts {
  const p = parseLine(raw);
  const kind = LINE_KINDS.find((k) => k.id === p.style)?.id ?? 'speech';
  return { kind, speaker: p.speaker ?? '', words: p.text };
}

/** Why a name cannot be written into a script line, or null when it can. */
export function speakerProblem(name: string): string | null {
  const text = name.trim();
  if (!text) return null;
  if (!SPEAKER_NAME.test(text)) return 'Start the name with a letter, and keep it to 31 letters, numbers, spaces, periods, apostrophes or hyphens.';
  if (/^(caption|narration|cap|sfx|fx)$/i.test(text)) return `“${text}” is a line type, not a name. Choose it from the type list.`;
  return null;
}

/** The written line for the parts. A manner the cards do not list, like (radio), is kept. */
export function lineFromParts({ kind, speaker, words }: LineParts, previous = ''): string {
  const who = hasSpeaker(kind) ? speaker.trim() : '';
  const said = words.trim();
  const manner = /^[^:(]*\(([^)]{1,18})\)\s*:/.exec(previous)?.[1];
  if (kind === 'speech' && who && manner && !/whisper|shout|thought|think/i.test(manner)) return `${who} (${manner}): ${said}`.trimEnd();
  return formatDialogueLine(who || null, kind, said).trimEnd();
}
