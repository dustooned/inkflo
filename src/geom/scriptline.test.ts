import { describe, expect, it } from 'vitest';
import { parseScriptCode } from './scriptcode';
import { parseLine } from './lettering';
import { lineFromParts, lineParts, LINE_KINDS, speakerProblem } from './scriptline';

describe('script lines as card fields', () => {
  it('splits a written line into type, speaker and words', () => {
    expect(lineParts('MAYA: Too late.')).toEqual({ kind: 'speech', speaker: 'MAYA', words: 'Too late.' });
    expect(lineParts('Mina (whisper): Please')).toEqual({ kind: 'whisper', speaker: 'Mina', words: 'Please' });
    expect(lineParts('CAPTION: Midnight.')).toEqual({ kind: 'box', speaker: '', words: 'Midnight.' });
    expect(lineParts('SFX: KRAK')).toEqual({ kind: 'sfx', speaker: '', words: 'KRAK' });
    expect(lineParts('')).toEqual({ kind: 'speech', speaker: '', words: '' });
  });

  it('writes every type back so it reads the same', () => {
    for (const { id } of LINE_KINDS) {
      for (const speaker of ['MAYA', '']) {
        for (const words of ['Hello there.', '']) {
          const expected = { kind: id, speaker: id === 'box' || id === 'sfx' ? '' : speaker, words };
          // a plain line with no name and no words is just an empty line
          expect(lineParts(lineFromParts({ kind: id, speaker, words }))).toEqual(expected.kind === 'speech' && !words && speaker ? { kind: 'speech', speaker, words: '' } : expected);
        }
      }
    }
  });

  it('keeps a manner the list does not have, until the type changes', () => {
    expect(lineFromParts({ kind: 'speech', speaker: 'MAYA', words: 'Copy.' }, 'MAYA (radio): Over.')).toBe('MAYA (radio): Copy.');
    expect(lineFromParts({ kind: 'shout', speaker: 'MAYA', words: 'Copy!' }, 'MAYA (radio): Over.')).toBe('MAYA (shout): Copy!');
  });

  it('reads names with accents and typographic apostrophes', () => {
    for (const name of ['José', 'Zoë', 'O’Brien', 'Señora Peña']) {
      expect(speakerProblem(name)).toBeNull();
      expect(parseLine(`${name}: Hola.`)).toMatchObject({ speaker: name, text: 'Hola.' });
      expect(parseScriptCode(`PANEL 1: Door.\n${name}: Hola.`).errors).toEqual([]);
    }
  });

  it('explains a name that would not survive', () => {
    expect(speakerProblem('2B')).toMatch(/Start the name with a letter/);
    expect(speakerProblem('Mina: the great')).toMatch(/Start the name/);
    expect(speakerProblem('sfx')).toMatch(/line type/);
    expect(speakerProblem('')).toBeNull();
  });
});
