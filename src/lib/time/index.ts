/**
 * Kaalchakra time engine.
 *
 * Invariants:
 * - Every year is stored in astronomical year numbering: 1 CE = 1, 1 BCE = 0, 2 BCE = -1.
 * - Years may be fractional and may be very large in magnitude (deep time, cosmology).
 * - All calendar arithmetic in the codebase goes through this module.
 */

import enTime from '../../i18n/messages/en/time.json';

export const PRESENT_YEAR = 2026;

/**
 * The words a date is written with, one set per language (the `time` namespace of the message catalogue).
 * {placeholders} are filled by this module; `ordinal` holds one form per CLDR ordinal category.
 */
export type TimeTerms = Omit<typeof enTime, 'ordinal'> & { ordinal: { other: string } & Partial<Record<'zero' | 'one' | 'two' | 'few' | 'many', string>> };

/** How dates are written in one language. Every formatter here defaults to English. */
export interface TimeFormat {
  /** BCP 47 tag, for the ordinal plural rules ("5th", "5वीं"). */
  locale: string;
  terms: TimeTerms;
}

export const EN_TIME_FORMAT: TimeFormat = { locale: 'en', terms: enTime };

function fill(template: string, vars: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (_all, name: string) => String(vars[name]));
}

function approx(date: string, circa: boolean, tf: TimeFormat): string {
  return circa ? fill(tf.terms.circa, { date }) : date;
}

export type Precision =
  | 'day'
  | 'year'
  | 'decade'
  | 'century'
  | 'millennium'
  | 'ka'
  | 'Ma'
  | 'cosmological';

export type Era = 'CE' | 'BCE';

/** Convert a historical (era) year to astronomical numbering. There is no year 0 in BCE/CE. */
export function toAstronomical(year: number, era: Era): number {
  if (!Number.isFinite(year) || year <= 0) {
    throw new RangeError(`Historical years are positive; got ${year} ${era}`);
  }
  return era === 'CE' ? year : 1 - year;
}

/** Convert an astronomical year to a historical (era) year. */
export function fromAstronomical(astro: number): { year: number; era: Era } {
  if (!Number.isFinite(astro)) throw new RangeError(`Not a finite year: ${astro}`);
  return astro >= 1 ? { year: astro, era: 'CE' } : { year: 1 - astro, era: 'BCE' };
}

/** Years before the present reference year (PRESENT_YEAR). Positive for the past. */
export function yearsAgo(astro: number, present = PRESENT_YEAR): number {
  return present - astro;
}

const KA = 1_000;
const MA = 1_000_000;
const GA = 1_000_000_000;

/**
 * A number as `n.toLocaleString('en-US', { maximumFractionDigits, useGrouping })` writes it ("1,234.5"), without Intl.
 * The first Intl call in a page loads ICU's number formatting data, about 5 ms on a fast desktop and several times that
 * on a throttled phone, and the Kaalchakra wheel's first render was where that call happened (Lighthouse TBT).
 * Intl rounds the shortest decimal that reads back as the double (1.005, not 1.00499...), half away from zero, so this
 * rounds the digits of toExponential() the same way rather than using toFixed; the tests compare the two.
 */
export function formatNumber(n: number, maxFractionDigits = 0, useGrouping = true): string {
  if (!Number.isFinite(n) || Math.abs(n) >= 1e21) return n.toLocaleString('en-US', { maximumFractionDigits: maxFractionDigits, useGrouping });
  const [mantissa, exponent] = Math.abs(n).toExponential().split('e');
  let digits = mantissa.replace('.', '');
  // The decimal point falls after `point` digits; pad with zeros so it lies inside the digits.
  let point = Number(exponent) + 1;
  if (point < 1) {
    digits = '0'.repeat(1 - point) + digits;
    point = 1;
  }
  digits = digits.padEnd(point, '0');
  const keep = point + maxFractionDigits;
  if (digits.length > keep) {
    const up = digits[keep] >= '5';
    digits = digits.slice(0, keep);
    if (up) {
      // Add one in the last kept place, carrying leftwards; a carry out of the first digit adds a digit.
      let i = keep - 1;
      while (i >= 0 && digits[i] === '9') i--;
      digits = i < 0 ? `1${'0'.repeat(keep)}` : `${digits.slice(0, i)}${Number(digits[i]) + 1}${'0'.repeat(keep - i - 1)}`;
      if (i < 0) point += 1;
    }
  }
  const whole = digits.slice(0, point);
  const fraction = digits.slice(point).replace(/0+$/, '');
  const grouped = useGrouping ? whole.replace(/\B(?=(\d{3})+$)/g, ',') : whole;
  return `${n < 0 || Object.is(n, -0) ? '-' : ''}${grouped}${fraction ? `.${fraction}` : ''}`;
}

/** True when `ago` shown in `unit` with `digits` decimals would not round to zero. */
function shows(ago: number, unit: number, digits: number): boolean {
  return Math.round((ago / unit) * 10 ** digits) > 0;
}

/**
 * Format an astronomical year for display.
 * Deep time (older than 10,000 BCE, or precision ka/Ma) is shown as "years ago" because BCE
 * numbering is meaningless at that scale. Precision cosmological uses million or billion years ago
 * only for values at least 1 million years ago; more recent values (such as the Kali Yuga epoch)
 * fall through to ka or BCE/CE.
 * A deep-time precision never prints a value that rounds to zero: a recent endpoint of a deep range
 * falls through to the next unit, down to BCE/CE, and the present itself reads "the present".
 */
export function formatYear(astro: number, precision: Precision = 'year', circa = false, extraDigits = 0, tf: TimeFormat = EN_TIME_FORMAT): string {
  const ago = yearsAgo(astro);
  const t = tf.terms;
  const c = (date: string) => approx(date, circa, tf);
  const deepPrecision = precision === 'cosmological' || precision === 'Ma' || precision === 'ka';
  if (deepPrecision && ago <= 0) return t.present;
  if ((precision === 'cosmological' && ago >= MA) || ago >= 100 * MA) {
    if (ago >= GA) return c(fill(t.billionYearsAgo, { n: formatNumber(ago / GA, 3 + extraDigits) }));
    return c(fill(t.millionYearsAgo, { n: formatNumber(ago / MA, 1 + extraDigits) }));
  }
  if ((precision === 'Ma' || ago >= MA) && shows(ago, MA, 2 + extraDigits)) return c(fill(t.ma, { n: formatNumber(ago / MA, 2 + extraDigits) }));
  if ((precision === 'ka' || ago >= 10 * KA + PRESENT_YEAR) && shows(ago, KA, 1 + extraDigits)) return c(fill(t.ka, { n: formatNumber(ago / KA, 1 + extraDigits) }));

  const { year, era } = fromAstronomical(Math.round(astro));
  switch (precision) {
    case 'millennium':
      return c(fill(t.millennium, { ordinal: ordinal(Math.ceil(year / 1000), tf), era: t.era[era] }));
    case 'century':
      return c(fill(t.century, { ordinal: ordinal(Math.ceil(year / 100), tf), era: t.era[era] }));
    case 'decade':
    case 'year':
    case 'day':
    default:
      return c(fill(t.year, { year: formatNumber(year, 0, year >= 10000), era: t.era[era] }));
  }
}

const ordinalRules = new Map<string, Intl.PluralRules>();

/** "5th" in English, "5वीं" in Hindi: the language's ordinal form for n, chosen by its CLDR ordinal rules. */
export function ordinal(n: number, tf: TimeFormat = EN_TIME_FORMAT): string {
  let rules = ordinalRules.get(tf.locale);
  if (!rules) ordinalRules.set(tf.locale, (rules = new Intl.PluralRules(tf.locale, { type: 'ordinal' })));
  const forms: Partial<Record<Intl.LDMLPluralRule, string>> = tf.terms.ordinal;
  return fill(forms[rules.select(n)] ?? tf.terms.ordinal.other, { count: n });
}

export interface YearRange {
  earliest: number;
  latest: number;
  best?: number;
  precision: Precision;
  circa: boolean;
}

/** Format a range. A zero-width range is formatted as a point. */
export function formatRange(r: YearRange, tf: TimeFormat = EN_TIME_FORMAT): string {
  if (r.earliest === r.latest) return formatYear(r.earliest, r.precision, r.circa, 0, tf);
  const t = tf.terms;
  const a = fromAstronomical(Math.round(r.earliest));
  const b = fromAstronomical(Math.round(r.latest));
  const deep = yearsAgo(r.earliest) >= 10 * KA + PRESENT_YEAR || r.precision === 'ka' || r.precision === 'Ma';
  if (deep) {
    let from = formatYear(r.earliest, r.precision, false, 0, tf);
    let to = formatYear(r.latest, r.precision, false, 0, tf);
    for (let extra = 1; from === to && extra <= 9; extra++) {
      from = formatYear(r.earliest, r.precision, false, extra, tf);
      to = formatYear(r.latest, r.precision, false, extra, tf);
    }
    return approx(fill(t.range, { from, to }), r.circa, tf);
  }
  // Ordinal centuries read well only for a single century or millennium; wider ranges use round years.
  if ((r.precision === 'century' || r.precision === 'millennium') && formatYear(r.earliest, r.precision) === formatYear(r.latest, r.precision)) {
    return formatYear(r.earliest, r.precision, r.circa, 0, tf);
  }
  if (a.era === b.era) return approx(fill(t.rangeSameEra, { from: a.year, to: b.year, era: t.era[a.era] }), r.circa, tf);
  return approx(fill(t.range, { from: fill(t.year, { year: a.year, era: t.era[a.era] }), to: fill(t.year, { year: b.year, era: t.era[b.era] }) }), r.circa, tf);
}

/** Midpoint used for placement when no explicit best estimate is given. */
export function rangeAnchor(r: YearRange): number {
  return r.best ?? (r.earliest + r.latest) / 2;
}

/*
 * Indian era systems. These are year-level approximations: the regnal and civil year of each era
 * begins in spring (Chaitra) in most regional usage, so a Gregorian year straddles two era years.
 * We report the era year that begins in the given Gregorian year.
 */

/** Vikram Samvat year beginning in the given astronomical year (VS 1 began in 57 BCE). */
export function vikramSamvat(astro: number): number | null {
  const vs = astro + 57;
  return vs >= 1 ? vs : null;
}

/** Shaka Samvat year beginning in the given astronomical year (Shaka 1 began in 79 CE; Shaka 0 epoch 78 CE). */
export function shakaSamvat(astro: number): number | null {
  const s = astro - 78;
  return s >= 1 ? s : null;
}

/**
 * Kali Yuga year (current, 1-based) beginning in the given astronomical year.
 * Epoch: 18 February 3102 BCE (Julian), midnight at Ujjain, per Siddhantic reckoning
 * (Surya Siddhanta; Aryabhata, Aryabhatiya 3.10). 3102 BCE is astronomical -3101, which is Kali year 1.
 */
export function kaliYuga(astro: number): number | null {
  const k = astro + 3102;
  return k >= 1 ? k : null;
}

/** Traditional cosmological durations (Vishnu Purana 1.3; Surya Siddhanta 1.15-21). */
export const YUGA_YEARS = {
  kali: 432_000,
  dvapara: 864_000,
  treta: 1_296_000,
  satya: 1_728_000,
  mahayuga: 4_320_000,
  manvantara: 71 * 4_320_000,
  kalpa: 1000 * 4_320_000,
} as const;

export type CalendarSystem = 'ce' | 'vs' | 'shaka' | 'kali' | 'ago';

export function formatInCalendar(astro: number, system: CalendarSystem, precision: Precision = 'year', circa = false, tf: TimeFormat = EN_TIME_FORMAT): string {
  const t = tf.terms;
  const inEra = (template: string, n: number | null) => (n === null ? formatYear(astro, precision, circa, 0, tf) : approx(fill(template, { n: formatNumber(n) }), circa, tf));
  switch (system) {
    case 'ce':
      return formatYear(astro, precision, circa, 0, tf);
    case 'ago': {
      const ago = Math.round(yearsAgo(astro));
      if (ago >= MA) return formatYear(astro, 'Ma', circa, 0, tf);
      if (ago >= 10 * KA) return formatYear(astro, 'ka', circa, 0, tf);
      return approx(fill(t.yearsAgo, { n: formatNumber(ago) }), circa, tf);
    }
    case 'vs':
      return inEra(t.vs, vikramSamvat(Math.round(astro)));
    case 'shaka':
      return inEra(t.shaka, shakaSamvat(Math.round(astro)));
    case 'kali':
      return inEra(t.kali, kaliYuga(Math.round(astro)));
  }
}
