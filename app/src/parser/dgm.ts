/**
 * Parser for Mplus `.dgm` (diagrammer) files.
 *
 * A .dgm file has two sections:
 *   1) Mplus syntax block, terminated by a literal line `INPUT_END`.
 *   2) A numeric estimate table.
 *
 * Section 2 starts with a small fixed-format header containing model meta-data
 * and a per-group block listing each latent and the observed variables it
 * loads on. After that header come the estimate rows of the form:
 *
 *     <code> <group> <from> <to> <estimate> <SE>
 *
 * with two notable variants:
 *   - residual variance / latent variance rows have only 4 numbers after the
 *     code: `<code> <group> <var> <estimate> <SE>` (no `to`).
 *   - constraint-label rows (code 91) have the form
 *     `91 <group> <from> <to> <constraintLabel>` with no SE.
 */

export type ModelOp = 'BY' | 'ON' | 'WITH';

export interface ModelStmt {
  /** Original line (verbatim) for round-tripping. */
  raw: string;
  op: ModelOp;
  /** Left-hand side (for BY: latent; for ON: dependent; for WITH: lhs). */
  lhs: string;
  /** Each indicator/predictor with its modifiers. */
  rhs: ModelTerm[];
}

export interface ModelTerm {
  name: string;
  /** Literal `*` flag = freely estimated (default-loaded marker). */
  free: boolean;
  /** Start value from `*<value>` (e.g. `y2*0.8`); `null` for a bare `*` or no `*`. */
  start: number | null;
  /** Literal `@<value>` pin (e.g. `@1`, `@0.01`). */
  fixed: number | null;
  /** Literal `(label)` for equality constraint, e.g. `(cv)`, `(f2)`. */
  constraint: string | null;
}

export type EstimateCode = number;

export interface EstimateRow {
  code: EstimateCode;
  group: number;
  from: string;
  /** `null` for residual/variance rows that only describe a single variable. */
  to: string | null;
  /** Numeric estimate. `null` for constraint-label rows (`LABEL_CODE_NAMES`). */
  value: number | null;
  /** Standard error. `null` for constraint-label rows. */
  se: number | null;
  /**
   * 95% confidence limits (the `.out`'s Lower 2.5% and Upper 2.5%), present
   * when the model was run with `OUTPUT: CINTERVAL`; otherwise `null`.
   */
  ci: { lower: number; upper: number } | null;
  /** Constraint label, only set for constraint-label rows (`LABEL_CODE_NAMES`). */
  constraintLabel: string | null;
}

export interface DgmHeader {
  /** Names of every variable (observed + latent) in the model, lower-cased
   *  as Mplus emits them in the post-INPUT_END table. */
  allVariables: string[];
  /** Latents with the observed indicators they load on, in file order. */
  groupings: { latent: string; observed: string[] }[];
  /**
   * Mplus's level per variable, aligned with `allVariables`: -1 for an
   * indicator, otherwise the column Mplus's Diagrammer draws it in, left to
   * right. Not documented by Mplus; read from 49 `.dgm` files and 11
   * diagrams (docs/diagram-conventions.md D6). `null` when the header lacks
   * the line.
   */
  levels: number[] | null;
}

export interface WeightOption {
  option: string;
  /** As written, ranges included: `w`, `r1-r80`. */
  variables: string;
}

/**
 * The weight options a `.dgm` can show. Mplus 8.11 accepts these with a
 * diagram (probe 2026-11-01). BWEIGHT, B2WEIGHT and B3WEIGHT are multilevel,
 * and it writes no diagram for a multilevel analysis.
 */
const WEIGHT_OPTIONS = ['WEIGHT', 'FREQWEIGHT', 'REPWEIGHTS'];

export interface DgmFile {
  /** Verbatim text from start of file through (and including) `INPUT_END`. */
  inputBlock: string;
  variables: string[];
  useVar: string[];
  /** Weight options of the VARIABLE command; empty for an unweighted analysis. */
  weights: WeightOption[];
  modelStatements: ModelStmt[];
  header: DgmHeader;
  estimates: EstimateRow[];
  /** Convenience: latents from the post-INPUT_END groupings header. */
  latents: string[];
  /** Convenience: observed variables (members of any grouping). */
  observed: string[];
  /**
   * Set to `'out'` when the model was read from an Mplus `.out` alone
   * (`parser/outModel.ts`), so the diagram can say it was not laid out from a
   * `.dgm`. `parseDgm` leaves it unset.
   */
  origin?: 'out';
}

/**
 * The `INPUT_END` line. Its indentation is `[ \t]*`, not `\s*`: with the `m`
 * flag, `^\s*` retries from every line of a blank run and takes quadratic
 * time on a long one.
 */
const INPUT_END_RE = /^[ \t]*INPUT_END\s*$/m;

/**
 * Regex source for the separator between an Mplus option name and its value.
 * Mplus accepts `=`, `ARE`, `IS` and plain whitespace interchangeably
 * (`NAMES = ...`, `NAMES ARE ...`, `NAMES IS ...`, `NAMES ...`; the last
 * checked with Mplus 8.11, 2026-11-01). The word forms need whitespace on both
 * sides so a value starting with e.g. `arena` is not mistaken for `ARE`.
 */
const OPTION_ASSIGN = String.raw`(?:\s*=\s*|\s+(?:ARE|IS)\s+|\s+)`;

/**
 * Regex source for an Mplus keyword or any shortening of it: commands and
 * options can be shortened to four or more letters (User's Guide v8; `USEV`
 * runs and `USE` is an unknown option in Mplus 8.11). Case is left to the
 * caller's `i` flag. A keyword does not end the match itself, so the caller
 * follows it with `\b` or an assignment.
 */
function keyword(word: string): string {
  let tail = '';
  for (const letter of [...word.slice(4)].reverse()) tail = `(?:${letter}${tail})?`;
  return word.slice(0, 4) + tail;
}

/** Regex for one option of the VARIABLE command, capturing its value. */
function optionRe(name: string): RegExp {
  return new RegExp(`(?:^|;)\\s*${keyword(name)}${OPTION_ASSIGN}([\\s\\S]*?);`, 'i');
}

/** What an Mplus input gives: the parts of `DgmFile` read from the syntax. */
export type ParsedInput = Pick<DgmFile, 'variables' | 'useVar' | 'weights' | 'modelStatements'>;

/**
 * Read an Mplus input (the syntax before a `.dgm`'s `INPUT_END`, or the
 * input echo of a `.out`): the NAMES and USEVARIABLES lists, the weight
 * options and the MODEL statements. Never throws; a missing command gives
 * empty lists.
 */
export function parseInputBlock(input: string): ParsedInput {
  const cleanedInput = stripCommentsAndJoin(input);
  // Options are read from the VARIABLE command only, so a TITLE or a model
  // statement that happens to start with an option name is not taken for one.
  const variableCommand = commandBody(cleanedInput, VARIABLE_HEADER_RE) ?? '';
  const variables = generateNamesList(parseNamesList(variableCommand, optionRe('NAMES')));
  const useVar = expandByPosition(
    parseNamesList(variableCommand, optionRe('USEVARIABLES')),
    variables,
  );
  const weights = WEIGHT_OPTIONS.flatMap((option) => {
    // A qualifier may follow the name, with or without a space: `w (SAMPLING)`.
    const names = parseNamesList(variableCommand, optionRe(option)).join(' ').split('(')[0].trim();
    return names ? [{ option, variables: names }] : [];
  });
  // List order for observed variables in MODEL ranges: USEVARIABLES, or
  // NAMES when there is no USEVARIABLES (see `rangeByPosition`).
  const modelStatements = parseModelBlock(cleanedInput, useVar.length > 0 ? useVar : variables);
  return { variables, useVar, weights, modelStatements };
}

export function parseDgm(text: string): DgmFile {
  const split = splitOnInputEnd(text);
  const inputBlock = split.before + 'INPUT_END\n';

  const { variables, useVar, weights, modelStatements } = parseInputBlock(split.before);

  const { header, estimates } = parseEstimateSection(split.after);

  const latents = header.groupings.map((g) => g.latent);
  const observed = uniq(header.groupings.flatMap((g) => g.observed));

  return {
    inputBlock,
    variables,
    useVar,
    weights,
    modelStatements,
    header,
    estimates,
    latents,
    observed,
  };
}

// ---------- syntax-block parsing ----------

function splitOnInputEnd(text: string): { before: string; after: string } {
  const match = INPUT_END_RE.exec(text);
  if (!match) {
    throw new Error('Missing INPUT_END marker; not a valid .dgm file.');
  }
  const before = text.slice(0, match.index);
  const after = text.slice(match.index + match[0].length);
  return { before, after };
}

/**
 * Strip Mplus comments (`!` to end of line) and normalize line endings.
 * The cleaned text is still line-oriented so other regexes work normally.
 */
function stripCommentsAndJoin(text: string): string {
  return text
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((line) => line.replace(/!.*$/, ''))
    .join('\n');
}

function parseNamesList(text: string, re: RegExp): string[] {
  const m = re.exec(text);
  if (!m) return [];
  return m[1]
    .split(/[\s,]+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0 && !hasOverlongName(s));
}

/**
 * A line that starts an Mplus command: a command keyword at the start of the
 * line, optionally followed by more words (`MODEL CONSTRAINT`, `DATA
 * IMPUTATION`, `MODEL g2`), then a colon. Mplus itself reads such a line as
 * a new command, so it ends whatever section came before it. Model
 * statements never contain a colon, so they cannot match.
 */
const SECTION_HEADER_RE = new RegExp(
  `^[ \\t]*(?:${[
    'TITLE',
    'DATA',
    'VARIABLE',
    'DEFINE',
    'ANALYSIS',
    'MODEL',
    'OUTPUT',
    'SAVEDATA',
    'PLOT',
    'MONTECARLO',
  ]
    .map(keyword)
    .join('|')})\\b[^:;\\n]*:`,
  'im',
);

/** The `MODEL:` command itself, at the start of a line. */
const MODEL_HEADER_RE = new RegExp(`^[ \\t]*${keyword('MODEL')}[ \\t]*:`, 'gim');

/** The `VARIABLE:` command itself, at the start of a line. */
const VARIABLE_HEADER_RE = new RegExp(`^[ \\t]*${keyword('VARIABLE')}[ \\t]*:`, 'gim');

/**
 * The body of a command, up to the next command header, or null when the
 * command is absent. `headerRe` must be global. The last header wins, because
 * a TITLE line can look like one (`Model: pilot`) and TITLE comes first.
 */
function commandBody(text: string, headerRe: RegExp): string | null {
  const headers = [...text.matchAll(headerRe)];
  if (headers.length === 0) return null;
  const last = headers[headers.length - 1];
  const rest = text.slice(last.index + last[0].length);
  const next = SECTION_HEADER_RE.exec(rest);
  return next ? rest.slice(0, next.index) : rest;
}

/**
 * An operator a MODEL statement is split at. PWITH pairs its two lists and
 * becomes WITH statements in `parseModelBlock`.
 */
type SplitOp = ModelOp | 'PWITH';

/** A MODEL statement split at its operator, before list ranges are expanded. */
interface SplitStmt {
  raw: string;
  /** `null` for a statement without BY / ON / PWITH / WITH (a variance pin such as `f@1`). */
  op: SplitOp | null;
  lhs: ModelTerm[];
  rhs: ModelTerm[];
}

/**
 * Parse the MODEL block. `observedOrder` is the list order of observed
 * variables, used to expand list ranges such as `y1-y3`.
 */
function parseModelBlock(text: string, observedOrder: string[]): ModelStmt[] {
  // The MODEL block runs from `MODEL:` to the next command header
  // (`MODEL CONSTRAINT:`, `OUTPUT:`, ...) or the end of the input section.
  const body = commandBody(text, MODEL_HEADER_RE);
  if (body === null) return [];

  // Split on `;` while ignoring inline whitespace/newlines. Each "statement"
  // ends in `;`. Discard empty fragments.
  const statements = body
    .split(';')
    .map((s) => spreadLabelLists(s).replace(/\s+/g, ' ').trim())
    .filter((s) => s.length > 0)
    .map(splitStatement)
    .filter((s): s is SplitStmt => s !== null);

  // Latents are ordered by their BY statements, wherever a range naming
  // them appears (User's Guide v8, ch. 17 p. 731), so collect them first.
  const latentOrder = uniqIgnoreCase(
    statements.filter((s) => s.op === 'BY' && s.lhs.length > 0).map((s) => s.lhs[0].name),
  );
  const resolve: RangeResolver = (first, last) =>
    rangeByPosition(first, last, observedOrder) ?? rangeByPosition(first, last, latentOrder);

  const out: ModelStmt[] = [];
  for (const s of statements) {
    if (s.op === null) {
      // Standalone like `f@1` or `Y1@0.01` - store as a synthetic WITH-self
      // entry so callers can recover the variance/pin if they care. We model
      // these as a single-term "WITH" statement against itself with the pin.
      for (const self of parsePinStatement(s.raw, resolve)) {
        out.push({ raw: s.raw, op: 'WITH', lhs: self.name, rhs: [self] });
      }
      continue;
    }
    // A range may stand on either side of ON and WITH but only on the right
    // of BY (ch. 17 p. 731): the left of BY is the one latent it defines.
    const rhs = assignLabelLists(expandTerms(s.rhs, resolve));
    if (s.op === 'PWITH') {
      // `a b PWITH c d` pairs the lists in order: `a WITH c`, `b WITH d`.
      // Lists of different lengths cannot be paired, so the statement is
      // dropped (provisional, review of 2026-12-08).
      const lhs = expandTerms(s.lhs, resolve);
      if (lhs.length !== rhs.length) continue;
      lhs.forEach((l, k) => out.push({ raw: s.raw, op: 'WITH', lhs: l.name, rhs: [rhs[k]] }));
      continue;
    }
    if (s.op === 'BY') {
      out.push({ raw: s.raw, op: s.op, lhs: s.lhs[0]?.name ?? '', rhs });
    } else {
      // Expand `a b ON c d` (and `a1-a3 ON c`) into one statement per LHS so
      // consumers can iterate edges trivially. RHS is shared.
      const op = s.op;
      const lhs = expandTerms(s.lhs, resolve);
      const perLhs = labelsAcrossLhs(rhs, lhs.length);
      lhs.forEach((l, k) => {
        out.push({ raw: s.raw, op, lhs: l.name, rhs: perLhs ? [{ ...rhs[0], constraint: perLhs[k] }] : rhs });
      });
    }
  }
  return out;
}

// ---------- label lists ----------
//
// A list of labels in parentheses at the end of a line (`(a1-a3)`) gives one
// label per parameter on that line, in order: Mplus writes
// `y2-y3(lam2-lam3)` as label rows `lam2` for y2 and `lam3` for y3 (User's
// Guide ex5.20), and `V013_1* V013_4 (a1-a2)` as `a1` and `a2` (the
// Verkuyten et al. replication inputs, Mplus 8.11 runs of 2026-10-22).

/** A label list: two labels joined by a hyphen, in parentheses at the end of a line. */
const LABEL_LIST_RE = /\(\s*([A-Za-z_][A-Za-z0-9_]*-[A-Za-z_][A-Za-z0-9_]*)\s*\)\s*$/;

/**
 * Give every parameter on a line that ends in a label list a copy of the
 * list, so `assignLabelLists` can hand them out in order once ranges are
 * expanded. Lines with brackets (means and intercepts) are left alone.
 */
function spreadLabelLists(statement: string): string {
  return statement
    .split('\n')
    .map((line) => {
      const m = LABEL_LIST_RE.exec(line);
      if (!m || /[[\]]/.test(line)) return line;
      const list = `(${m[1]})`;
      const before = line.slice(0, m.index);
      // Only the parameters after an operator on the same line take labels.
      const op = /(^|\s)(BY|ON|PWITH|WITH)(\s|$)/i.exec(before);
      const head = op ? before.slice(0, op.index + op[0].length) : '';
      // One parameter per entry: a modifier written apart from its name
      // (`y2 @ 1`, `y2 * 0.8`, `y2 @1`) stays with it, so the list lands
      // after the whole parameter and the value is not cut off.
      const params: string[] = [];
      for (const t of before.slice(head.length).trim().split(/\s+/).filter(Boolean)) {
        const last = params.length - 1;
        // A bare trailing `*` (`y1*`, free) takes a value only when one follows.
        const joins = /^[@*]/.test(t) || (/[@*]$/.test(params[last] ?? '') && MODIFIER_VALUE_RE.test(t));
        if (last >= 0 && joins) params[last] += ` ${t}`;
        else params.push(t);
      }
      // Parameters before another label on the line keep that label.
      let from = 0;
      params.forEach((t, k) => {
        if (t.includes('(') || t.includes(')')) from = k + 1;
      });
      const spread = params.map((p, k) => (k < from || MODIFIER_VALUE_RE.test(p) ? p : `${p} ${list}`));
      return `${head}${spread.join(' ')}`;
    })
    .join('\n');
}

/**
 * Hand out label lists: a run of consecutive terms carrying the same list
 * (`lam2-lam3`) takes one generated label each, in order, when the run is as
 * long as the list. Otherwise the list is kept as written.
 */
function assignLabelLists(terms: ModelTerm[]): ModelTerm[] {
  const out = terms.map((t) => ({ ...t }));
  for (let i = 0; i < out.length; ) {
    const list = out[i].constraint;
    let j = i + 1;
    while (j < out.length && list !== null && out[j].constraint === list) j++;
    const r = list === null ? null : splitRange(list);
    const labels = r && generateNames(r[0], r[1]);
    if (labels && labels.length === j - i) labels.forEach((label, k) => (out[i + k].constraint = label));
    i = j;
  }
  return out;
}

/**
 * A label list on the one right-hand term of a statement whose left-hand
 * side expands to as many variables (`y1-y3 ON x (b1-b3)`) gives one label
 * per left-hand variable, in order, as there is one parameter per variable;
 * null when that does not apply, and the list is then kept as written.
 */
function labelsAcrossLhs(rhs: ModelTerm[], lhsCount: number): string[] | null {
  if (rhs.length !== 1 || lhsCount < 2 || rhs[0].constraint === null) return null;
  const r = splitRange(rhs[0].constraint);
  const labels = r && generateNames(r[0], r[1]);
  return labels && labels.length === lhsCount ? labels : null;
}

/**
 * Split one flattened MODEL statement at its BY / ON / PWITH / WITH
 * operator, or null when the statement is dropped:
 * - an operator with no variable on one side (`f BY;`, `ON x;`) is not a
 *   statement Mplus could run;
 * - a random slope (`s | y ON x`) or a latent interaction (`int | f1 XWITH
 *   f2`) defines a variable the diagram cannot draw yet, so the statement
 *   makes no edges or nodes (provisional, review of 2026-12-08).
 */
function splitStatement(flat: string): SplitStmt | null {
  if (flat.includes('|') || /(^|\s)XWITH(\s|$)/i.test(flat)) return null;
  // Detect the first operator, a whole word in any case. The padding lets it
  // stand first or last, and the split uses the same match.
  const padded = ` ${flat} `;
  const opMatch = /\s(BY|ON|PWITH|WITH)\s/i.exec(padded);
  if (!opMatch) return { raw: flat, op: null, lhs: [], rhs: [] };

  const op = opMatch[1].toUpperCase() as SplitOp;
  // Mplus allows multiple LHS for ON/WITH (e.g. `x1 x2 ON f`).
  // For BY there is exactly one latent.
  const lhs = parseTermList(padded.slice(0, opMatch.index));
  const rhs = parseTermList(padded.slice(opMatch.index + opMatch[0].length));
  if (lhs.length === 0 || rhs.length === 0) return null;
  return { raw: flat, op, lhs, rhs };
}

/**
 * Parse a list of terms like `y1* y2 y3`, `y2*0.8` or
 * `y1* y2 (la) y3 (lb)`. Whitespace is the separator; modifiers
 * (`*`, `*<start>`, `@<value>`, `(label)`) attach to the preceding name,
 * whether glued on (`y2*0.8`) or written as their own token (`y2 @1`).
 * A number written as its own token directly after a valueless `*` or `@`
 * (`y2@ 1`, `y2 * 0.8`) is that modifier's value. Mplus variable names start
 * with a letter, so a number token is never a variable: one with no
 * modifier waiting for it (`y2* (lab) 0.8`) is dropped, not made a term.
 * So is a name longer than `MAX_NAME_LENGTH`, with its modifiers.
 */
function parseTermList(s: string): ModelTerm[] {
  const tokens = tokenizeTerms(s);
  const terms: ModelTerm[] = [];
  let current: ModelTerm | null = null;
  // The modifier of the previous token if it was left without a value.
  let pending: Modifier | null = null;

  for (const tok of tokens) {
    if (tok.startsWith('(') && tok.endsWith(')')) {
      if (current) current.constraint = tok.slice(1, -1).trim();
      pending = null;
      continue;
    }
    // Split `name` from any glued-on `*...` / `@...` modifiers. A token that
    // is only modifiers (e.g. a standalone `@1`) belongs to the previous term.
    const m = /^([^*@]*)(.*)$/.exec(tok)!;
    const name = m[1];
    const modifiers = m[2];
    if (MODIFIER_VALUE_RE.test(name)) {
      if (current && pending) {
        setModifier(current, pending, name);
        pending = applyModifiers(current, modifiers);
      } else {
        pending = null;
      }
      continue;
    }
    if (!name) {
      pending = current ? applyModifiers(current, modifiers) : null;
      continue;
    }
    if (hasOverlongName(name)) {
      // Not a name: dropped, and its modifiers and label go with it.
      current = null;
      pending = null;
      continue;
    }

    current = { name, free: false, start: null, fixed: null, constraint: null };
    pending = applyModifiers(current, modifiers);
    terms.push(current);
  }
  return terms;
}

type Modifier = '*' | '@';

/** A modifier value written as its own token: a plain decimal number, optionally signed. */
const MODIFIER_VALUE_RE = /^[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?$/;

/**
 * Apply a modifier suffix such as `*`, `*0.8`, `@1` or `*0.5@1` to a term.
 * `*` marks the parameter free, with an optional start value; `@` fixes it.
 * Returns the last modifier if it had no value (so a following number token
 * can supply it), otherwise `null`.
 */
function applyModifiers(term: ModelTerm, suffix: string): Modifier | null {
  const re = /([*@])([^*@]*)/g;
  let pending: Modifier | null = null;
  for (let m = re.exec(suffix); m; m = re.exec(suffix)) {
    const op = m[1] as Modifier;
    const value = m[2].trim();
    setModifier(term, op, value);
    pending = value === '' ? op : null;
  }
  return pending;
}

/** Set one modifier on a term; `value` may be empty (bare `*` or `@`). */
function setModifier(term: ModelTerm, op: Modifier, value: string): void {
  if (op === '*') {
    term.free = true;
    term.start = parseOptionalNumber(value);
  } else {
    term.fixed = parseOptionalNumber(value);
  }
}

/** `null` for an empty or non-numeric string, otherwise the number. */
function parseOptionalNumber(s: string): number | null {
  if (s === '') return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

/**
 * Split a term string into atomic tokens. Parenthesized groups stay intact
 * so the caller can recognize `(label)` modifiers, even when there is no
 * space between the previous name and the opening `(`.
 */
function tokenizeTerms(s: string): string[] {
  const out: string[] = [];
  let i = 0;
  const n = s.length;
  while (i < n) {
    const c = s[i];
    if (/\s/.test(c)) {
      i++;
      continue;
    }
    if (c === '(') {
      const close = s.indexOf(')', i);
      if (close < 0) {
        out.push(s.slice(i));
        return out;
      }
      out.push(s.slice(i, close + 1));
      i = close + 1;
      continue;
    }
    let j = i;
    while (j < n && !/\s/.test(s[j]) && s[j] !== '(') j++;
    out.push(s.slice(i, j));
    i = j;
  }
  return out;
}

/**
 * Parse a free-standing pin like `Y1@0.01`, `f@1`, `f*0.5` or
 * `y1*0.5@1`, using the same modifier grammar as `parseTermList`. The
 * statement must be a single term carrying at least one `*` or `@` modifier
 * outside any `(label)`. A list range (`f1-f3@1`) gives one pin per variable
 * it denotes (User's Guide v8, ch. 17 p. 736). Anything else (a bare name, a
 * name with only a label such as `y3 (a*0.5)`, a list of names, a range that
 * cannot be resolved, an intercept in brackets) is not a pin and yields no
 * terms.
 */
function parsePinStatement(s: string, resolve: RangeResolver): ModelTerm[] {
  if (!/[*@]/.test(s.replace(/\([^)]*\)/g, ''))) return [];
  const terms = parseTermList(s);
  if (terms.length !== 1) return [];
  const pins = expandTerms(terms, resolve);
  return pins.every((t) => IDENT_RE.test(t.name)) ? pins : [];
}

// ---------- list ranges ----------
//
// Mplus's list function (User's Guide v8, ch. 17 "Convenience features for
// the MODEL command", pp. 730-732): a hyphen between two names denotes every
// variable from the first to the last, by position in a list order.
// - Observed variables: the USEVARIABLES order, or NAMES when there is no
//   USEVARIABLES. Ch. 17 p. 730 says NAMES order is used when every NAMES
//   variable is analyzed; ch. 15 pp. 599-600 says USEVARIABLES order decides.
//   Mplus 8.11 follows USEVARIABLES in that case too (probe 2026-10-22:
//   `USEVARIABLES = k1 k4 k2 k3 k5`, `fk BY k1-k3` loads on k1 k4 k2 k3).
// - Continuous latents: the order of their BY statements (p. 731).
// - A range may appear on both sides of ON and WITH and on the right of BY;
//   a modifier or label after it applies to each variable (pp. 733, 736-737).
// - In NAMES, a range generates names instead (ch. 15 p. 597); in
//   USEVARIABLES it is resolved by NAMES position.
// A range that cannot be resolved (an endpoint not in the list, a reversed
// range, which Mplus 8.11 rejects, or a span from an observed variable to a
// latent, which the Guide does not describe) is kept as written.

/**
 * The longest identifier read as a name. Mplus names are far shorter; the
 * cap keeps a malformed file from producing huge names. A longer one is not
 * a name: its list entry or term is dropped (`hasOverlongName`).
 */
const MAX_NAME_LENGTH = 100;

/**
 * The most names one generated range (`y1-y10001`) may span, beyond the
 * first. A wider range is not generated and is kept as written, so a typo
 * such as `y1-y999999999` cannot hang the page.
 */
const MAX_RANGE_SPAN = 10_000;

const NAME_SRC = `[A-Za-z_][A-Za-z0-9_]{0,${MAX_NAME_LENGTH - 1}}`;

const IDENT_RE = new RegExp(`^${NAME_SRC}$`);

/** `first-last`: two names joined by a hyphen, with no spaces. */
const RANGE_RE = new RegExp(`^(${NAME_SRC})-(${NAME_SRC})$`);

const OVERLONG_NAME_RE = new RegExp(`[A-Za-z0-9_]{${MAX_NAME_LENGTH + 1}}`);

/** True when `token` holds a run of identifier characters longer than `MAX_NAME_LENGTH`. */
function hasOverlongName(token: string): boolean {
  return OVERLONG_NAME_RE.test(token);
}

/** The names a list range `first-last` denotes, or `null` if it cannot be resolved. */
type RangeResolver = (first: string, last: string) => string[] | null;

function splitRange(token: string): [string, string] | null {
  const m = RANGE_RE.exec(token);
  return m ? [m[1], m[2]] : null;
}

/**
 * The variables from `first` to `last` by position in `order` (case-
 * insensitive), spelled as in `order`; `null` if either end is missing or
 * `last` comes before `first`.
 */
function rangeByPosition(first: string, last: string, order: string[]): string[] | null {
  const lowered = order.map((n) => n.toLowerCase());
  const a = lowered.indexOf(first.toLowerCase());
  const b = lowered.indexOf(last.toLowerCase());
  if (a < 0 || b < 0 || a > b) return null;
  return order.slice(a, b + 1);
}

/** Expand each range token in a list by position in `order`. */
function expandByPosition(tokens: string[], order: string[]): string[] {
  return tokens.flatMap((t) => {
    const r = splitRange(t);
    return (r && rangeByPosition(r[0], r[1], order)) ?? [t];
  });
}

/**
 * Replace each range term with one copy per variable it denotes, carrying
 * the term's modifiers and label to every copy.
 */
function expandTerms(terms: ModelTerm[], resolve: RangeResolver): ModelTerm[] {
  return terms.flatMap((term) => {
    const r = splitRange(term.name);
    const names = r ? resolve(r[0], r[1]) : null;
    return names ? names.map((name) => ({ ...term, name })) : [term];
  });
}

/** Expand the ranges in a NAMES list into the names they generate. */
function generateNamesList(tokens: string[]): string[] {
  return tokens.flatMap((t) => {
    const r = splitRange(t);
    return (r && generateNames(r[0], r[1])) ?? [t];
  });
}

/**
 * The names a NAMES range generates (User's Guide v8, ch. 15 p. 597):
 * `y1-y5` gives y1 to y5, `itema-itemd` gives itema to itemd. Numbers keep
 * the width of the first one (`k08-k10` gives k08 k09 k10; Mplus 8.11
 * probe). `null` when the two names do not share a stem, run backwards or
 * span more than `MAX_RANGE_SPAN`.
 */
function generateNames(first: string, last: string): string[] | null {
  const numbered = /^(.*?)(\d+)$/;
  const a = numbered.exec(first);
  const b = numbered.exec(last);
  if (a && b) {
    const from = Number(a[2]);
    const to = Number(b[2]);
    // A suffix past 2^53 is rounded by Number(), and `n++` then leaves it
    // unchanged, so such a range is not generated.
    if (!Number.isSafeInteger(from) || !Number.isSafeInteger(to)) return null;
    if (a[1].toLowerCase() !== b[1].toLowerCase() || from > to || to - from > MAX_RANGE_SPAN) return null;
    const out: string[] = [];
    for (let i = 0; i <= to - from; i++) out.push(a[1] + String(from + i).padStart(a[2].length, '0'));
    return out;
  }
  // Lettered: same stem, a single final letter that runs forwards.
  const stem = first.slice(0, -1);
  const fromCh = first.slice(-1).toLowerCase();
  const toCh = last.slice(-1).toLowerCase();
  const lettered =
    !a &&
    !b &&
    first.length === last.length &&
    stem.toLowerCase() === last.slice(0, -1).toLowerCase() &&
    /[a-z]/.test(fromCh) &&
    /[a-z]/.test(toCh) &&
    fromCh <= toCh;
  if (!lettered) return null;
  const upper = first.slice(-1) !== fromCh;
  const out: string[] = [];
  for (let c = fromCh.charCodeAt(0); c <= toCh.charCodeAt(0); c++) {
    const ch = String.fromCharCode(c);
    out.push(stem + (upper ? ch.toUpperCase() : ch));
  }
  return out;
}

// ---------- estimate-section parsing ----------

interface ParsedSection {
  header: DgmHeader;
  estimates: EstimateRow[];
}

function parseEstimateSection(text: string): ParsedSection {
  const lines = text
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  let i = 0;
  // Skip the small fixed-format prefix until we find the line containing every
  // variable name. We detect it as: the first line whose tokens are >1 and all
  // tokens are identifier-shaped (letters/digits/underscore). This is robust
  // against version drift in the integer prefix.
  while (i < lines.length && !looksLikeVariableList(lines[i])) i++;

  if (i >= lines.length) {
    throw new Error('Could not locate variable-list line in post-INPUT_END section.');
  }
  const allVariables = lines[i].split(/\s+/);
  i++;

  const found =
    readGroupingsCount(lines, i, allVariables.length) ?? scanForGroupingsCount(lines, i);
  // Without a groupings count the rest of the header cannot be told apart
  // from estimate rows, so nothing more is read.
  const groupCount = found?.count ?? null;
  const levels = found?.levels ?? null;
  i = found?.next ?? lines.length;

  const groupings: DgmHeader['groupings'] = [];
  if (groupCount != null) {
    for (let g = 0; g < groupCount && i + 1 < lines.length; g++) {
      const latent = lines[i];
      const observed = lines[i + 1].split(/\s+/);
      groupings.push({ latent, observed });
      i += 2;
    }
  }

  // Remaining lines are estimate rows. Each starts with an integer code.
  const estimates: EstimateRow[] = [];
  for (; i < lines.length; i++) {
    const row = parseEstimateRow(lines[i]);
    if (row) estimates.push(row);
  }

  return { header: { allVariables, groupings, levels }, estimates };
}

/**
 * Where the groupings count is: its value, the index of the line after it,
 * and the level line when the layout around it was recognized.
 */
interface GroupingsCount {
  count: number;
  next: number;
  levels: number[] | null;
}

/**
 * Read the groupings count from the fixed header layout that follows the
 * variable list:
 *
 *     <int>                one line: the number of levels
 *     <code code ...>      one integer per variable: its level, -1 for an indicator
 *     0                    single-integer lines; the last one is
 *     <N>                  the number of latent groupings (0 with no latents)
 *     <latent> / <obs1 obs2 ...>   N pairs, then the estimate rows
 *
 * Every .dgm checked on 2026-10-22 has this layout: the fixtures in `dgm/`
 * (Mplus 8.11), local runs of User's Guide examples and of a public
 * replication package. `null` when the header does not, so the caller can
 * fall back.
 */
function readGroupingsCount(
  lines: string[],
  start: number,
  variableCount: number,
): GroupingsCount | null {
  let i = start;
  if (!/^\d+$/.test(lines[i] ?? '')) return null;
  i++;
  const codes = (lines[i] ?? '').split(/\s+/);
  if (codes.length !== variableCount || !codes.every((t) => /^-?\d+$/.test(t))) return null;
  i++;
  let count: number | null = null;
  while (i < lines.length && /^\d+$/.test(lines[i])) count = Number(lines[i++]);
  if (count == null) return null;
  // A latent name must follow a non-zero count.
  if (count > 0 && !/^[A-Za-z_]/.test(lines[i] ?? '')) return null;
  return { count, next: i, levels: codes.map(Number) };
}

/**
 * Fallback for a header that does not have the layout `readGroupingsCount`
 * expects: the first single-integer line followed by a latent name and a
 * list of names. It cannot find a count of 0.
 */
function scanForGroupingsCount(lines: string[], start: number): GroupingsCount | null {
  for (let i = start; i + 2 < lines.length; i++) {
    if (
      /^\d+$/.test(lines[i]) &&
      /^[A-Za-z_]/.test(lines[i + 1]) &&
      looksLikeVariableList(lines[i + 2])
    ) {
      return { count: Number(lines[i]), next: i + 1, levels: null };
    }
  }
  return null;
}

function looksLikeVariableList(line: string): boolean {
  const tokens = line.split(/\s+/);
  if (tokens.length < 2) return false;
  return tokens.every((t) => /^[A-Za-z_][A-Za-z0-9_]*$/.test(t));
}

/**
 * A number in an estimate row. Mplus writes a value too small for three
 * decimals in full and without the leading zero (`-.0003941533214`, in a
 * Verkuyten et al. replication run and `dgm/idnfc41b.dgm`).
 */
const NUM_RE = /^-?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][-+]?\d+)?$/;

/**
 * Constraint-label row codes, 90 plus the parameter type, and how many
 * variable names the row gives before the label: `91 g from to la`
 * (loading or regression), `92 g a b cv` (covariance), `94 g y rv`
 * (residual variance), `95 g f lv` (latent variance). Settled by a
 * synthetic Mplus 8.11 run (`dgm/syn_label.dgm`); 95 is from User's Guide
 * `ex5.20`. Code 93 has not been seen.
 */
const LABEL_CODE_NAMES: ReadonlyMap<number, 1 | 2> = new Map([
  [91, 2],
  [92, 2],
  [94, 1],
  [95, 1],
]);

function parseEstimateRow(line: string): EstimateRow | null {
  const tokens = line.split(/\s+/);
  if (tokens.length < 4) return null;

  const code = Number(tokens[0]);
  const group = Number(tokens[1]);
  if (!Number.isFinite(code) || !Number.isFinite(group)) return null;

  // Constraint-label row: the parameter's names, then its label (no estimate).
  const labelNames = LABEL_CODE_NAMES.get(code);
  if (labelNames !== undefined) {
    if (tokens.length < 3 + labelNames) return null;
    return {
      code,
      group,
      from: tokens[2],
      to: labelNames === 2 ? tokens[3] : null,
      value: null,
      se: null,
      ci: null,
      constraintLabel: tokens.slice(2 + labelNames).join(' '),
    };
  }

  // Otherwise one or two names, then the estimate and SE, then (with
  // `OUTPUT: CINTERVAL`) the lower and upper 95% limits:
  //   <code> <group> <from> <to> <est> <se> [<lower> <upper>]   (edge rows)
  //   <code> <group> <var>       <est> <se> [<lower> <upper>]   (variance rows)
  // Checked against Mplus 8.11 output (`dgm/syn_cint.dgm`).
  const numbers = (from: number): number[] | null =>
    tokens.slice(from).every((t) => NUM_RE.test(t)) ? tokens.slice(from).map(Number) : null;
  for (const names of [2, 1]) {
    const nums = numbers(2 + names);
    if (!nums || (nums.length !== 2 && nums.length !== 4)) continue;
    // A name is never numeric, so a variance row cannot pass as an edge row.
    if (names === 2 && NUM_RE.test(tokens[3])) continue;
    return {
      code,
      group,
      from: tokens[2],
      to: names === 2 ? tokens[3] : null,
      value: nums[0],
      se: nums[1],
      ci: nums.length === 4 ? { lower: nums[2], upper: nums[3] } : null,
      constraintLabel: null,
    };
  }
  // Unknown shape - skip rather than throw, to be tolerant of corpus drift.
  return null;
}

// ---------- utils ----------

function uniq<T>(xs: T[]): T[] {
  return Array.from(new Set(xs));
}

/** Names without repeats, compared case-insensitively; the first spelling wins. */
function uniqIgnoreCase(xs: string[]): string[] {
  const seen = new Set<string>();
  return xs.filter((x) => {
    const key = x.toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
