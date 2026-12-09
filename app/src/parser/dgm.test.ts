import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseDgm } from './dgm.js';

const DGM_DIR = resolve(__dirname, '../../../dgm');
const fixtures = readdirSync(DGM_DIR).filter((f) => f.endsWith('.dgm'));

describe('parseDgm - corpus smoke tests', () => {
  for (const name of fixtures) {
    it(`parses ${name} without error and yields non-empty results`, () => {
      const text = readFileSync(join(DGM_DIR, name), 'utf8');
      const dgm = parseDgm(text);

      expect(dgm.inputBlock.length).toBeGreaterThan(0);
      expect(dgm.variables.length).toBeGreaterThan(0);
      expect(dgm.useVar.length).toBeGreaterThan(0);
      expect(dgm.modelStatements.length).toBeGreaterThan(0);
      expect(dgm.estimates.length).toBeGreaterThan(0);
      // The groupings header lists latents exactly when the model defines
      // factors; a path analysis (syn_path) has none.
      const hasBy = dgm.modelStatements.some((s) => s.op === 'BY');
      expect(dgm.latents.length > 0).toBe(hasBy);
      expect(dgm.observed.length > 0).toBe(hasBy);

      // Every BY statement should have at least one indicator term.
      for (const s of dgm.modelStatements) {
        if (s.op === 'BY') {
          expect(s.lhs.length).toBeGreaterThan(0);
          expect(s.rhs.length).toBeGreaterThan(0);
        }
      }

      // Estimate codes seen in this file should be a subset of the
      // expected vocabulary: the last digit is the parameter type (1 loading
      // or regression, 2 covariance, 4 residual variance, 5 latent variance),
      // the tens digit the estimate type (0 unstandardized, 1 STDYX, 2 STDY,
      // 3 STD); 9x is the constraint label of a type-x parameter. 2x codes
      // appear in Mplus output run with OUTPUT: STANDARDIZED.
      const allowed = new Set([
        1, 2, 4, 5, 11, 12, 14, 15, 21, 22, 24, 25, 31, 32, 34, 35, 91, 92, 94, 95,
      ]);
      for (const e of dgm.estimates) {
        expect(allowed.has(e.code)).toBe(true);
      }

      // Mplus's level line: one integer per variable, -1 exactly for the
      // indicators named in the groupings (docs/diagram-conventions.md D6).
      const levels = dgm.header.levels;
      expect(levels).not.toBeNull();
      expect(levels!.length).toBe(dgm.header.allVariables.length);
      const indicators = new Set(dgm.header.groupings.flatMap((g) => g.observed));
      dgm.header.allVariables.forEach((v, k) => {
        expect(levels![k] === -1, v).toBe(indicators.has(v));
      });
    });
  }
});

describe('parseDgm - Mplus level line (column per variable, -1 for indicators)', () => {
  it('reads the level of each variable of syn_sem.dgm', () => {
    const { header } = parseDgm(readFileSync(join(DGM_DIR, 'syn_sem.dgm'), 'utf8'));
    const level = (v: string) => header.levels![header.allVariables.indexOf(v)];
    expect([level('a1'), level('z1'), level('fa'), level('fb'), level('fc'), level('x1')]).toEqual(
      [-1, 0, 1, 2, 3, 4],
    );
  });

  it('gives null, without throwing, when the header lacks the level line', () => {
    const text = readFileSync(join(DGM_DIR, 'syn_path.dgm'), 'utf8').replace(
      /^1 2 2 0 0 0$/m,
      'not a level line',
    );
    expect(parseDgm(text).header.levels).toBeNull();
  });
});

// syn_sem.dgm: synthetic fixture (invented model and names, data simulated
// with Mplus MONTECARLO, fitted with Mplus 8.11). See dgm/README.md.
describe('parseDgm - syn_sem.dgm specific', () => {
  const text = readFileSync(join(DGM_DIR, 'syn_sem.dgm'), 'utf8');
  const dgm = parseDgm(text);

  it('extracts the three latents from the groupings header', () => {
    expect(dgm.latents).toEqual(['fa', 'fb', 'fc']);
  });

  it('captures BY statement modifiers (free, constraint)', () => {
    const faBy = dgm.modelStatements.find((s) => s.op === 'BY' && s.lhs.toLowerCase() === 'fa');
    expect(faBy).toBeDefined();
    const a1 = faBy!.rhs.find((t) => t.name.toLowerCase() === 'a1');
    expect(a1?.free).toBe(true);
    const a2 = faBy!.rhs.find((t) => t.name.toLowerCase() === 'a2');
    expect(a2?.constraint).toBe('la');
    const fbBy = dgm.modelStatements.find((s) => s.op === 'BY' && s.lhs.toLowerCase() === 'fb');
    expect(fbBy!.rhs.filter((t) => t.constraint != null).map((t) => [t.name.toLowerCase(), t.constraint]))
      .toEqual([['b2', 'lb'], ['b3', 'lb']]);
  });

  it('parses ON statements with multiple LHS tokens (x1 x2 ON fc)', () => {
    const onStmts = dgm.modelStatements.filter(
      (s) => s.op === 'ON' && s.rhs.some((r) => r.name.toLowerCase() === 'fc'),
    );
    const lhsNames = onStmts.map((s) => s.lhs.toLowerCase());
    expect(lhsNames).toEqual(expect.arrayContaining(['x1', 'x2']));
  });

  it('parses estimate rows of all observed shapes', () => {
    const code1 = dgm.estimates.filter((e) => e.code === 1);
    const code91 = dgm.estimates.filter((e) => e.code === 91);
    const code4 = dgm.estimates.filter((e) => e.code === 4);

    expect(code1.length).toBeGreaterThan(0);
    expect(code91.length).toBeGreaterThan(0);
    expect(code4.length).toBeGreaterThan(0);

    // code 4 rows are residual variance (no `to`).
    expect(code4.every((e) => e.to === null)).toBe(true);
    // code 91 rows have a constraint label and no value/SE.
    expect(code91.every((e) => e.constraintLabel !== null)).toBe(true);
    expect(code91.every((e) => e.value === null && e.se === null)).toBe(true);
    expect([...new Set(code91.map((e) => e.constraintLabel))].sort()).toEqual(['la', 'lb']);

    // Spot-check one numeric value.
    const faA1 = code1.find((e) => e.from === 'fa' && e.to === 'a1');
    expect(faA1?.value).toBeCloseTo(0.805, 3);
    expect(faA1?.se).toBeCloseTo(0.044, 3);
  });

});

describe('parseDgm - constraint-label rows of every type (syn_label.dgm)', () => {
  const dgm = parseDgm(readFileSync(join(DGM_DIR, 'syn_label.dgm'), 'utf8'));
  const rows = (code: number) =>
    dgm.estimates
      .filter((e) => e.code === code)
      .map((e) => [e.from, e.to, e.constraintLabel, e.value, e.se]);

  it('reads 92 (covariance) and 94 (residual variance) label rows, which it dropped', () => {
    expect(rows(91)).toContainEqual(['fa', 'a2', 'la', null, null]);
    expect(rows(92)).toContainEqual(['c4', 'b4', 'cv', null, null]);
    expect(rows(92)).toContainEqual(['x1', 'x2', 'cv', null, null]);
    expect(rows(94)).toContainEqual(['a1', null, 'rv', null, null]);
    expect(rows(94)).toContainEqual(['a2', null, 'rv', null, null]);
  });

  it('reads a 95 (latent variance) label row, as in User\'s Guide ex5.20, which it dropped', () => {
    const d = parseDgm(synthDgm('MODEL:\nf BY y1 y2 y3;\nf (lv);', ['95 1 f lv']));
    expect(d.estimates).toEqual([
      expect.objectContaining({ code: 95, from: 'f', to: null, constraintLabel: 'lv', value: null }),
    ]);
  });

  it('reads a value written without its leading zero (`-.0003941533214`), which dropped the row', () => {
    const d = parseDgm(synthDgm('MODEL:\nf BY y1 y2 y3;', ['1 1 f y2 -.0003941533214 0.003']));
    expect(d.estimates).toEqual([expect.objectContaining({ code: 1, from: 'f', to: 'y2', value: -0.0003941533214 })]);
  });
});

describe('parseDgm - label lists', () => {
  // Mplus gives one label per parameter on the line, in order (its label
  // rows for User's Guide ex5.20 and the Verkuyten et al. inputs).
  it('hands a label list out over a range (`y2-y3(lam2-lam3)`), which kept `lam2-lam3` on both', () => {
    expect(byTerms('f BY y1\n y2-y3(lam2-lam3);').map((t) => t.constraint)).toEqual([null, 'lam2', 'lam3']);
  });

  it('hands a label list out over the parameters on its line, and only those', () => {
    expect(byTerms('f BY y1* (B1)\n y2 y3 (B2-B3);').map((t) => t.constraint)).toEqual(['B1', 'B2', 'B3']);
    expect(byTerms('f BY y1* y2 y3 (a1-a3);').map((t) => t.constraint)).toEqual(['a1', 'a2', 'a3']);
    // A parameter before another label on the line keeps that label.
    expect(byTerms('f BY y1 (a) y2 y3 (b2-b3);').map((t) => t.constraint)).toEqual(['a', 'b2', 'b3']);
  });
  it('keeps a modifier written apart from its name on a line with a label list (`y2 @ 1`, `y2 * 0.8`), which lost the value', () => {
    const rhs = byTerms('f BY y1 y2 @ 1 y3 * 0.8 (a1-a3);');
    expect(rhs.map((t) => [t.name, t.fixed, t.start, t.constraint])).toEqual([
      ['y1', null, null, 'a1'],
      ['y2', 1, null, 'a2'],
      ['y3', null, 0.8, 'a3'],
    ]);
  });

  it('hands a label list out over a left-hand range (`y1-y3 ON x (b1-b3)`), which kept `b1-b3` on all three', () => {
    const on = statementsOf('y1-y3 ON x (b1-b3);').filter((s) => s.op === 'ON');
    expect(on.map((s) => [s.lhs, s.rhs[0].name, s.rhs[0].constraint])).toEqual([
      ['y1', 'x', 'b1'],
      ['y2', 'x', 'b2'],
      ['y3', 'x', 'b3'],
    ]);
  });
  // A list whose length does not match the parameters is kept as written on
  // each of them (`assignLabelLists`); what Mplus does with one is not known.
});

// dc_tol_sem.dgm: a published model (CC0, see dgm/README.md) run with
// OUTPUT: CINTERVAL.
describe('parseDgm - published model with confidence limits (dc_tol_sem.dgm)', () => {
  it('reads all 105 estimate rows, each with limits (it read 0 before the CINTERVAL fix)', () => {
    const dgm = parseDgm(readFileSync(join(DGM_DIR, 'dc_tol_sem.dgm'), 'utf8'));
    expect(dgm.estimates).toHaveLength(105);
    expect(dgm.estimates.filter((r) => r.ci === null)).toEqual([]);
  });
});

describe('parseDgm - INPUT_END search', () => {
  it('rejects a file with a long run of blank lines and no INPUT_END in linear time (`^\\s*` with the m flag was quadratic)', () => {
    const text = `TITLE: t\n${'\n'.repeat(60000)}MODEL: f BY y1;`;
    const t0 = performance.now();
    expect(() => parseDgm(text)).toThrow('Missing INPUT_END');
    // About 0 ms with `[ \t]*`; seconds with `^\s*`.
    expect(performance.now() - t0).toBeLessThan(1000);
  });

  it('still finds an indented INPUT_END after blank lines', () => {
    const dgm = parseDgm(synthDgm('VARIABLE: NAMES = y1 y2 y3;\nMODEL:\nf BY y1 y2 y3;\n\n\n').replace('INPUT_END', '  INPUT_END'));
    expect(dgm.modelStatements.map((s) => s.raw)).toEqual(['f BY y1 y2 y3']);
    expect(dgm.header.allVariables).toEqual(['y1', 'y2', 'y3', 'f']);
  });
});

/** Minimal synthetic .dgm: one latent `f` measured by y1..y3. */
function synthDgm(input: string, rows: string[] = []): string {
  return [
    'TITLE: synthetic',
    input,
    'INPUT_END',
    '2',
    'y1 y2 y3 f',
    '1',
    'f',
    'y1 y2 y3',
    ...rows,
    '',
  ].join('\n');
}

/** Parse `input` (commands after VARIABLE) with y1..y3 as NAMES and USEVARIABLES. */
function parseY(input: string) {
  return parseDgm(synthDgm(`VARIABLE: NAMES = y1 y2 y3;\nUSEVARIABLES = y1 y2 y3;\n${input}`));
}

/** Model statements of a MODEL block holding `model`. */
function statementsOf(model: string) {
  return parseY(`MODEL:\n${model}`).modelStatements;
}

/** Terms on the right of the first BY statement in `model`. */
function byTerms(model: string) {
  return statementsOf(model).find((s) => s.op === 'BY')!.rhs;
}

describe('parseDgm - start values in term lists', () => {
  it('reads `y2*0.8` as a free term named y2 with start value 0.8', () => {
    const rhs = byTerms('f BY y1 y2*0.8 y3;');
    expect(rhs.map((t) => t.name)).toEqual(['y1', 'y2', 'y3']);
    const y2 = rhs[1];
    expect(y2.free).toBe(true);
    expect(y2.start).toBeCloseTo(0.8, 10);
    expect(y2.fixed).toBeNull();
  });

  it('accepts leading-dot and negative start values', () => {
    const rhs = byTerms('f BY y1 y2*.5 y3*-1.25;');
    expect(rhs.map((t) => t.name)).toEqual(['y1', 'y2', 'y3']);
    expect(rhs[1].start).toBeCloseTo(0.5, 10);
    expect(rhs[2].start).toBeCloseTo(-1.25, 10);
  });

  it('keeps a bare `y2*` free with no start value', () => {
    const y2 = byTerms('f BY y1 y2* y3;')[1];
    expect(y2.name).toBe('y2');
    expect(y2.free).toBe(true);
    expect(y2.start).toBeNull();
  });

  it('keeps `y2@1` as a fixed term', () => {
    const y2 = byTerms('f BY y1 y2@1 y3;')[1];
    expect(y2.name).toBe('y2');
    expect(y2.free).toBe(false);
    expect(y2.fixed).toBe(1);
  });

  it('keeps the constraint label on `y2*0.8 (lab)` and `y2*0.8(lab)`', () => {
    for (const model of ['f BY y1 y2*0.8 (lab) y3;', 'f BY y1 y2*0.8(lab) y3;']) {
      const rhs = byTerms(model);
      expect(rhs.map((t) => t.name)).toEqual(['y1', 'y2', 'y3']);
      expect(rhs[1].constraint).toBe('lab');
      expect(rhs[1].start).toBeCloseTo(0.8, 10);
    }
  });
});

describe('parseDgm - ARE / IS option syntax', () => {
  it('parses `NAMES ARE` and `USEVARIABLES ARE` like `=`', () => {
    const dgm = parseDgm(
      synthDgm('VARIABLE: NAMES ARE y1 y2 y3;\nUSEVARIABLES ARE y1 y2;\nMODEL:\nf BY y1 y2;'),
    );
    expect(dgm.variables).toEqual(['y1', 'y2', 'y3']);
    expect(dgm.useVar).toEqual(['y1', 'y2']);
  });

  it('parses `NAMES IS` and `USEVARIABLES IS` (any case)', () => {
    const dgm = parseDgm(
      synthDgm('variable: names is y1 y2 y3;\nusevariables is y1 y3;\nmodel:\nf by y1 y3;'),
    );
    expect(dgm.variables).toEqual(['y1', 'y2', 'y3']);
    expect(dgm.useVar).toEqual(['y1', 'y3']);
  });

  it('still parses `=` with and without surrounding spaces', () => {
    const dgm = parseDgm(
      synthDgm('VARIABLE: NAMES=y1 y2 y3;\nUSEVAR = y1 y2;\nMODEL:\nf BY y1 y2;'),
    );
    expect(dgm.variables).toEqual(['y1', 'y2', 'y3']);
    expect(dgm.useVar).toEqual(['y1', 'y2']);
  });

  it('parses an option with no `=`, `ARE` or `IS`', () => {
    const dgm = parseDgm(synthDgm('VARIABLE: NAMES y1 y2 y3;\nUSEVARIABLES y1 y2;\nMODEL:\nf BY y1 y2;'));
    expect(dgm.variables).toEqual(['y1', 'y2', 'y3']);
    expect(dgm.useVar).toEqual(['y1', 'y2']);
  });

  it('reads options only from the VARIABLE command, at the start of a statement', () => {
    const dgm = parseDgm(
      synthDgm(
        [
          'TITLE: usevariables in the title;',
          'Variable: age and such',
          'DATA: FILE IS d.dat;',
          'VARIABLE: NAMES = y1 usev;',
          'CATEGORICAL ARE usev y1;',
          'MODEL:',
          'usevar BY y1 usev;',
        ].join('\n'),
      ),
    );
    expect(dgm.variables).toEqual(['y1', 'usev']);
    expect(dgm.useVar).toEqual([]);
  });
});

describe('parseDgm - keywords shortened to four or more letters', () => {
  it.each(['USEV', 'USEVA', 'USEVAR', 'USEVARIABLE', 'usevariables'])('reads `%s`', (word) => {
    const dgm = parseDgm(synthDgm(`VARIABLE: NAMES = y1 y2 y3;\n${word} = y1 y2;\nMODEL:\nf BY y1 y2;`));
    expect(dgm.useVar).toEqual(['y1', 'y2']);
  });

  it('reads `NAME`', () => {
    expect(parseDgm(synthDgm('VARIABLE: NAME = y1 y2;\nMODEL:\nf BY y1 y2;')).variables).toEqual(['y1', 'y2']);
  });

  it.each(['USE = y1 y2;', 'USEVX = y1 y2;'])('does not read `%s`, which Mplus rejects', (option) => {
    const dgm = parseDgm(synthDgm(`VARIABLE: NAMES = y1 y2 y3;\n${option}\nMODEL:\nf BY y1 y2;`));
    expect(dgm.useVar).toEqual([]);
  });

  it('reads shortened command headers, and a short header ends the MODEL block', () => {
    const dgm = parseDgm(
      synthDgm('VARI: NAMES = y1 y2 y3;\nMODE:\nf BY y1 y2 y3;\nMODE CONS:\ny1 ON y2;\nOUTP:\ny2 ON y3;'),
    );
    expect(dgm.variables).toEqual(['y1', 'y2', 'y3']);
    expect(dgm.modelStatements.map((s) => s.op)).toEqual(['BY']);
  });
});

describe('parseDgm - weight options', () => {
  const weight = (variables: string) => [{ option: 'WEIGHT', variables }];

  it('reads the weight variable, whichever form the option takes', () => {
    expect(parseY('WEIGHT IS w;').weights).toEqual(weight('w'));
    expect(parseY('WEIG = w;').weights).toEqual(weight('w'));
    expect(parseY('WEIGHT = w (SAMPLING);').weights).toEqual(weight('w'));
    expect(parseY('WEIGHT = w(SAMPLING);').weights).toEqual(weight('w'));
  });

  it('reads each option in use, a range as written', () => {
    expect(parseY('WEIGHT = w;\nREPWEIGHTS = r1-r4;\nFREQWEIGHT = f;').weights).toEqual([
      { option: 'WEIGHT', variables: 'w' },
      { option: 'FREQWEIGHT', variables: 'f' },
      { option: 'REPWEIGHTS', variables: 'r1-r4' },
    ]);
  });

  it('finds none in an unweighted analysis', () => {
    expect(parseY('').weights).toEqual([]);
  });

  it('is not misled by a variable named weight in NAMES', () => {
    const dgm = parseDgm(synthDgm('VARIABLE: NAMES = weight y1 y2 y3;\nUSEVARIABLES = y1 y2 y3;'));
    expect(dgm.weights).toEqual([]);
  });

  it('does not take BWEIGHT for WEIGHT', () => {
    expect(parseY('BWEIGHT = b;').weights).toEqual([]);
  });
});

describe('parseDgm - modifiers with missing or negative values (R7, R8)', () => {
  it('leaves `fixed` null for `y2@` with no value in a term list', () => {
    const rhs = byTerms('f BY y1 y2@ y3;');
    expect(rhs.map((t) => t.name)).toEqual(['y1', 'y2', 'y3']);
    expect(rhs[1].fixed).toBeNull();
  });

  it('still reads `y2@0` as fixed at 0', () => {
    expect(byTerms('f BY y1 y2@0 y3;')[1].fixed).toBe(0);
  });

  it('leaves `fixed` null for a standalone `y1@;`', () => {
    const self = statementsOf('y1@;').find((s) => s.lhs === 'y1')!;
    expect(self).toBeDefined();
    expect(self.rhs[0].fixed).toBeNull();
  });

  it('accepts a negative standalone start value `y1*-0.3;`', () => {
    const self = statementsOf('y1*-0.3;').find((s) => s.lhs === 'y1')!;
    expect(self).toBeDefined();
    expect(self.rhs[0].free).toBe(true);
    expect(self.rhs[0].start).toBeCloseTo(-0.3, 10);
  });

  it('accepts a negative standalone fixed value `y1@-1;`', () => {
    const self = statementsOf('y1@-1;').find((s) => s.lhs === 'y1')!;
    expect(self).toBeDefined();
    expect(self.rhs[0].fixed).toBe(-1);
  });
});

describe('parseDgm - one modifier grammar for term lists and standalone pins (P2)', () => {
  it('reads `y2@ 1` as y2 fixed at 1, not a variable named 1', () => {
    const rhs = byTerms('f BY y1 y2@ 1 y3;');
    expect(rhs.map((t) => t.name)).toEqual(['y1', 'y2', 'y3']);
    expect(rhs[1].fixed).toBe(1);
  });

  it('reads `y2* 0.8` as y2 free with start 0.8, not a variable named 0.8', () => {
    const rhs = byTerms('f BY y1 y2* 0.8 y3;');
    expect(rhs.map((t) => t.name)).toEqual(['y1', 'y2', 'y3']);
    expect(rhs[1].free).toBe(true);
    expect(rhs[1].start).toBeCloseTo(0.8, 10);
  });

  it('reads `y2 @ 1` (modifier and value as their own tokens)', () => {
    const rhs = byTerms('f BY y1 y2 @ 1 y3;');
    expect(rhs.map((t) => t.name)).toEqual(['y1', 'y2', 'y3']);
    expect(rhs[1].fixed).toBe(1);
  });

  it('parses a standalone pin with an exponent, `y1@1e-3;`', () => {
    const self = statementsOf('y1@1e-3;').find((s) => s.lhs === 'y1');
    expect(self).toBeDefined();
    expect(self!.rhs[0].fixed).toBeCloseTo(0.001, 12);
  });

  it('parses a standalone start value plus pin, `y1*0.5@1;`', () => {
    const self = statementsOf('y1*0.5@1;').find((s) => s.lhs === 'y1');
    expect(self).toBeDefined();
    expect(self!.rhs[0].name).toBe('y1');
    expect(self!.rhs[0].free).toBe(true);
    expect(self!.rhs[0].start).toBeCloseTo(0.5, 10);
    expect(self!.rhs[0].fixed).toBe(1);
  });

  it('parses a standalone pin with a spaced value, `y1@ 0.5;`', () => {
    const self = statementsOf('y1@ 0.5;').find((s) => s.lhs === 'y1');
    expect(self).toBeDefined();
    expect(self!.rhs[0].fixed).toBeCloseTo(0.5, 10);
  });
});

describe('parseDgm - MODEL block ends at the next section header (F1.3)', () => {
  // These inputs supply their own MODEL: line and the commands around it.
  const sectionStatements = (input: string) => parseY(input).modelStatements;

  it('does not read `MODEL CONSTRAINT: NEW(...)` lines as phantom model statements', () => {
    const stmts = sectionStatements(
      'MODEL:\nf BY y1 y2 y3;\nMODEL CONSTRAINT:\nNEW(a*0.5);\nNEW(b*0.3);',
    );
    expect(stmts.map((s) => s.raw)).toEqual(['f BY y1 y2 y3']);
  });

  it('does not read a statement-shaped line under `MODEL CONSTRAINT:` as a model statement', () => {
    // Unlike `NEW(a*0.5)`, `y2 ON y1` parses as a statement, so only the
    // section bound keeps it out.
    const stmts = sectionStatements('MODEL:\nf BY y1 y2 y3;\nMODEL CONSTRAINT:\ny2 ON y1;');
    expect(stmts.map((s) => s.raw)).toEqual(['f BY y1 y2 y3']);
  });

  it('is not hidden by a TITLE line that looks like the MODEL header', () => {
    const stmts = parseDgm(
      synthDgm('TITLE:\nMode: pilot\nDATA: FILE IS d.dat;\nVARIABLE: NAMES = y1 y2;\nMODEL:\nf BY y1 y2;'),
    ).modelStatements;
    expect(stmts.map((s) => s.op)).toEqual(['BY']);
  });

  it('stops at a later top-level command such as `OUTPUT:`', () => {
    const stmts = sectionStatements('MODEL:\nf BY y1 y2 y3;\nOUTPUT:\nf ON y1;');
    expect(stmts.map((s) => s.raw)).toEqual(['f BY y1 y2 y3']);
  });

  it('still finds the MODEL block when other commands follow it on later lines', () => {
    const stmts = sectionStatements('ANALYSIS: ESTIMATOR = ML;\nMODEL: f BY y1 y2 y3;\nf@1;\nOUTPUT: STANDARDIZED;');
    expect(stmts.map((s) => [s.op, s.lhs])).toEqual([
      ['BY', 'f'],
      ['WITH', 'f'],
    ]);
  });

  it('does not read a `*` inside a `(label)` as a pin (`y3 (a*0.5);` phantom bug)', () => {
    const stmts = sectionStatements('MODEL:\nf BY y1 y2 y3;\ny3 (a*0.5);');
    expect(stmts.map((s) => s.raw)).toEqual(['f BY y1 y2 y3']);
  });

  it('drops a statement with no variable on one side of its operator (`g BY;` made a phantom indicator `Y`)', () => {
    const stmts = sectionStatements('MODEL:\nf BY y1 y2 y3;\ng BY;\ny1 ON;\nON y2;\ny3 WITH 1;');
    expect(stmts.map((s) => s.raw)).toEqual(['f BY y1 y2 y3']);
  });

  it('rejects standalone pins whose name is not an identifier (`y1-y9@1;`, `[y1@0];`)', () => {
    // y9 is not a variable, so `y1-y9` is not a list Mplus could expand.
    const stmts = sectionStatements('MODEL:\nf BY y1 y2 y3;\ny1-y9@1;\n[y1@0];');
    expect(stmts.map((s) => s.raw)).toEqual(['f BY y1 y2 y3']);
  });
});

describe('parseDgm - spaced modifier values (F1.4, F1.5)', () => {
  it('reads a spaced value with a leading plus, `y2* +0.5` (was read as a variable named +0.5)', () => {
    const rhs = byTerms('f BY y1 y2* +0.5 y3;');
    expect(rhs.map((t) => t.name)).toEqual(['y1', 'y2', 'y3']);
    expect(rhs[1].start).toBeCloseTo(0.5, 10);
  });

  it('reads a spaced negative value, `y2@ -1`', () => {
    const rhs = byTerms('f BY y1 y2@ -1 y3;');
    expect(rhs.map((t) => t.name)).toEqual(['y1', 'y2', 'y3']);
    expect(rhs[1].fixed).toBe(-1);
  });

  it('reads a spaced value with an exponent, `y2@ 1e-3`', () => {
    const rhs = byTerms('f BY y1 y2@ 1e-3 y3;');
    expect(rhs.map((t) => t.name)).toEqual(['y1', 'y2', 'y3']);
    expect(rhs[1].fixed).toBeCloseTo(0.001, 12);
  });

  it('a `(label)` closes a valueless modifier: the number after it is neither the start value nor a variable (phantom node `0.8`)', () => {
    const rhs = byTerms('f BY y1 y2* (lab) 0.8 y3;');
    expect(rhs.map((t) => t.name)).toEqual(['y1', 'y2', 'y3']);
    expect(rhs[1].constraint).toBe('lab');
    expect(rhs[1].start).toBeNull();
  });
});

// syn_path.dgm: synthetic path analysis with no latent variables (Mplus 8.11).
describe('parseDgm - a header with no latent groupings (groupings count 0 lost every estimate)', () => {
  it('reads the estimate rows of syn_path.dgm, whose groupings count is 0', () => {
    const dgm = parseDgm(readFileSync(join(DGM_DIR, 'syn_path.dgm'), 'utf8'));
    expect(dgm.header.groupings).toEqual([]);
    expect(dgm.header.allVariables).toEqual(['m1', 'd1', 'd2', 'k1', 'k2', 'k3']);
    const paths = dgm.estimates.filter((e) => e.code === 1).map((e) => `${e.from}->${e.to}`);
    expect(paths).toEqual(['k1->m1', 'k2->m1', 'm1->d1', 'k3->d1', 'm1->d2', 'k1->d2']);
    const k1m1 = dgm.estimates.find((e) => e.code === 1 && e.from === 'k1' && e.to === 'm1');
    expect(k1m1?.value).toBeCloseTo(0.446, 3);
    expect(k1m1?.se).toBeCloseTo(0.04, 3);
  });

  it('returns no estimates, without throwing, for a header with 0 groupings and no rows', () => {
    const text = ['TITLE: t', 'MODEL: y1 ON x1;', 'INPUT_END', 'y1 x1', '2', '1 0', '0', '0', ''].join('\n');
    const dgm = parseDgm(text);
    expect(dgm.header.groupings).toEqual([]);
    expect(dgm.estimates).toEqual([]);
  });
});

/**
 * Mplus list function (User's Guide v8, ch. 17 pp. 730-732 and 736-738;
 * ch. 15 pp. 597 and 599-600): a hyphen between two names denotes every
 * variable from the first to the last in list order. Observed variables are
 * ordered by USEVARIABLES (NAMES when there is none), latents by the order of
 * their BY statements.
 */
describe('parseDgm - list ranges (y1-y3 kept as one node name)', () => {
  const parse = (variable: string, model: string) =>
    parseDgm(synthDgm(`VARIABLE: ${variable}\nMODEL:\n${model}`));
  const statements = (variable: string, model: string) => parse(variable, model).modelStatements;
  const names = (terms: { name: string }[]) => terms.map((t) => t.name);

  it('expands `f BY y1-y3` into three indicators, in NAMES order when there is no USEVARIABLES', () => {
    const by = statements('NAMES = y1 y2 y3;', 'f BY y1-y3;').find((s) => s.op === 'BY')!;
    expect(names(by.rhs)).toEqual(['y1', 'y2', 'y3']);
  });

  it('takes the order from USEVARIABLES, even when it lists every NAMES variable (Mplus 8.11)', () => {
    const by = statements(
      'NAMES = y1 y2 y3 y4;\nUSEVARIABLES = y1 y3 y2 y4;',
      'f BY y1-y2;',
    ).find((s) => s.op === 'BY')!;
    expect(names(by.rhs)).toEqual(['y1', 'y3', 'y2']);
  });

  it('expands by list position, not by name stem (`a1-c1`)', () => {
    const by = statements('NAMES = a1 b1 c1 d1;', 'f BY a1-c1;').find((s) => s.op === 'BY')!;
    expect(names(by.rhs)).toEqual(['a1', 'b1', 'c1']);
  });

  it('generates NAMES lists: numbered, zero-padded and lettered', () => {
    const dgm = parse('NAMES = y1-y3 k08-k10 itema-itemc;', 'f BY y1;');
    expect(dgm.variables).toEqual(
      ['y1', 'y2', 'y3', 'k08', 'k09', 'k10', 'itema', 'itemb', 'itemc'],
    );
  });

  it('keeps a NAMES range spanning more than 10,000 names as written (`y1-y999999999` hung the page)', () => {
    expect(parse('NAMES = y1-y20000 x;', 'f BY x;').variables).toEqual(['y1-y20000', 'x']);
    expect(parse('NAMES = y1-y10001;', 'f BY y1;').variables).toHaveLength(10001);
  });

  it('keeps a NAMES range with 20-digit suffixes as written (Number() rounding made the loop endless)', () => {
    const range = 'y10000000000000000000-y10000000000000000005';
    expect(parse(`NAMES = ${range} x;`, 'f BY x;').variables).toEqual([range, 'x']);
  });

  it('drops a name longer than 100 characters from NAMES and from a term list (unbounded identifiers)', () => {
    const ok = 'a'.repeat(100);
    const long = 'b'.repeat(101);
    const dgm = parse(`NAMES = y1 ${ok} ${long} y2;`, `f BY y1 ${long}@1 (lab) ${ok} y2;`);
    expect(dgm.variables).toEqual(['y1', ok, 'y2']);
    const by = dgm.modelStatements.find((s) => s.op === 'BY')!;
    expect(by.rhs.map((t) => [t.name, t.fixed, t.constraint])).toEqual([
      ['y1', null, null],
      [ok, null, null],
      ['y2', null, null],
    ]);
  });

  it('pairs PWITH lists in order into WITH statements (PWITH was dropped)', () => {
    const variable = 'NAMES = y1-y6;';
    const pairs = (model: string) =>
      statements(variable, model).map((s) => [s.op, s.lhs, s.rhs[0].name, s.rhs[0].constraint]);
    expect(pairs('y1-y3 PWITH y4-y6;')).toEqual([
      ['WITH', 'y1', 'y4', null],
      ['WITH', 'y2', 'y5', null],
      ['WITH', 'y3', 'y6', null],
    ]);
    expect(pairs('y1 y2 PWITH y4 y5 (c1-c2);')).toEqual([
      ['WITH', 'y1', 'y4', 'c1'],
      ['WITH', 'y2', 'y5', 'c2'],
    ]);
    // Lists of different lengths cannot be paired.
    expect(pairs('y1 y2 PWITH y4;')).toEqual([]);
  });

  it('drops random slope and XWITH statements (`s | y ON x` made a node named `|`)', () => {
    const stmts = statements('NAMES = y1 y2 y3;', 'f BY y1 y2;\ns | y3 ON y1;\nint | f XWITH y3;\ng XWITH f;');
    expect(stmts.map((s) => s.raw)).toEqual(['f BY y1 y2']);
  });

  it('expands USEVARIABLES ranges by NAMES position', () => {
    const dgm = parse('NAMES = y1 y2 y3 x1 e1;\nUSEVARIABLES = y2-x1;', 'f BY y2;');
    expect(dgm.useVar).toEqual(['y2', 'y3', 'x1']);
  });

  it('orders latents by their BY statements, wherever the range is used', () => {
    const stmts = statements(
      'NAMES = y1 y2 x1 x2;',
      'fb-fa ON x1;\nx2 ON fb-fa;\nfb BY y1;\nfa BY y2;',
    );
    const on = stmts.filter((s) => s.op === 'ON');
    expect(on.map((s) => s.lhs)).toEqual(['fb', 'fa', 'x2']);
    expect(names(on[2].rhs)).toEqual(['fb', 'fa']);
  });

  it('a range on the left of WITH implies one statement per variable', () => {
    const stmts = statements('NAMES = y1 y2 y3;', 'y1-y2 WITH y3;');
    expect(stmts.map((s) => [s.op, s.lhs, names(s.rhs).join(' ')])).toEqual([
      ['WITH', 'y1', 'y3'],
      ['WITH', 'y2', 'y3'],
    ]);
  });

  it('applies a modifier on a range to every variable in it (`*0.5`, `@1`, `(a)`)', () => {
    const rhsOf = (model: string) =>
      statements('NAMES = y1 y2 y3 y4;', model).find((s) => s.op === 'BY')!.rhs;
    const free = rhsOf('f BY y1 y2-y4*0.5;');
    expect(names(free)).toEqual(['y1', 'y2', 'y3', 'y4']);
    expect(free.slice(1).every((t) => t.free && t.start === 0.5)).toBe(true);
    expect(free[0].free).toBe(false);
    const fixed = rhsOf('f BY y1 y2-y4@1;');
    expect(fixed.slice(1).every((t) => t.fixed === 1)).toBe(true);
    const labeled = rhsOf('f BY y1\n y2-y4 (a);');
    expect(labeled.map((t) => t.constraint)).toEqual([null, 'a', 'a', 'a']);
  });

  it('expands a standalone pin on a range (`y1-y3@1;`) into one pin per variable', () => {
    const pins = statements('NAMES = y1 y2 y3;', 'f BY y1 y2 y3;\ny1-y3@1;').filter(
      (s) => s.op === 'WITH',
    );
    expect(pins.map((s) => [s.lhs, s.rhs[0].fixed])).toEqual([
      ['y1', 1],
      ['y2', 1],
      ['y3', 1],
    ]);
  });

  it('leaves a range it cannot resolve as written (reversed, unknown endpoint, observed to latent)', () => {
    const by = statements(
      'NAMES = y1 y2 y3;',
      'f BY y3-y1 y1-y9 y3-f;',
    ).find((s) => s.op === 'BY')!;
    expect(names(by.rhs)).toEqual(['y3-y1', 'y1-y9', 'y3-f']);
  });
});

// syn_cint.dgm: the syn_sem model and data, run with `OUTPUT: CINTERVAL`
// (Mplus 8.11), which adds the 95% limits to every numeric row.
describe('parseDgm - rows with confidence limits (CINTERVAL rows were dropped)', () => {
  const read = (name: string) => parseDgm(readFileSync(join(DGM_DIR, name), 'utf8')).estimates;

  it('reads the same estimates as the run without CINTERVAL, plus the limits', () => {
    const cint = read('syn_cint.dgm');
    const plain = read('syn_sem.dgm');
    const strip = (rows: typeof cint) => rows.map(({ ci: _ci, ...rest }) => rest);
    expect(strip(cint)).toEqual(strip(plain));
    expect(plain.every((r) => r.ci === null)).toBe(true);
    for (const r of cint) expect(r.ci === null, `${r.code} ${r.from} ${r.to}`).toBe(r.code === 91);
  });

  it('reads the limits of an edge row and of a variance row', () => {
    const cint = read('syn_cint.dgm');
    const loading = cint.find((r) => r.code === 1 && r.from === 'fa' && r.to === 'a1');
    expect(loading).toMatchObject({ value: 0.805, se: 0.044, ci: { lower: 0.719, upper: 0.891 } });
    const residual = cint.find((r) => r.code === 4 && r.from === 'a1');
    expect(residual).toMatchObject({ to: null, value: 0.489, se: 0.045, ci: { lower: 0.4, upper: 0.577 } });
  });
});
