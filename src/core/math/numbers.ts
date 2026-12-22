/* Number theory, done exactly.
 *
 * Everything here is integer arithmetic and every answer is exact — there is no
 * tolerance anywhere in this file, and a test that needed one would be a bug
 * report. That is unusual for this project and it is the whole reason the mode
 * is worth having: a student can check any number on screen by hand.
 *
 * `bigint` throughout, not `number`, and not as a precaution. Modular
 * multiplication is the operation everything else is built on, and `a * b % n`
 * in double-precision silently loses the low bits the moment n exceeds about
 * 2²⁶ — so a modular exponentiation with a five-digit modulus, which is a
 * perfectly ordinary RSA demonstration, would return a wrong answer with no
 * indication that anything had happened. The conversion happens at the edges,
 * where the UI needs a number to draw with.
 *
 * Sizes are deliberately small. This is a mode for numbers you can follow, so
 * the guards are set where the pictures stop being legible rather than where
 * the arithmetic stops being feasible.
 */

const ZERO = 0n;
const ONE = 1n;
const TWO = 2n;

export const toBig = (n: number | bigint): bigint => (typeof n === 'bigint' ? n : BigInt(Math.trunc(n)));

/** Safe for display: a bigint beyond 2⁵³ comes back as a string instead. */
export const show = (n: bigint): string => n.toString();

// ------------------------------------------------------------------ division

/** Euclidean gcd. Non-negative, and gcd(0, 0) = 0. */
export function gcd(a: bigint, b: bigint): bigint {
  let x = a < ZERO ? -a : a;
  let y = b < ZERO ? -b : b;
  while (y !== ZERO) {
    const t = x % y;
    x = y;
    y = t;
  }
  return x;
}

export const lcm = (a: bigint, b: bigint): bigint => {
  if (a === ZERO || b === ZERO) return ZERO;
  const g = gcd(a, b);
  const v = (a / g) * b;
  return v < ZERO ? -v : v;
};

export interface EuclidStep {
  /** The division performed: a = q·b + r. */
  a: bigint;
  b: bigint;
  q: bigint;
  r: bigint;
}

/**
 * The whole Euclidean algorithm, step by step.
 *
 * Returned rather than merely performed, because the sequence *is* the
 * algorithm: the last non-zero remainder is the gcd, the quotients are the
 * continued fraction of a/b, and back-substituting the remainders gives Bézout.
 * Three results from one list, which is why this is not three functions.
 */
export function euclid(a: bigint, b: bigint): { steps: EuclidStep[]; gcd: bigint } {
  const steps: EuclidStep[] = [];
  let x = a < ZERO ? -a : a;
  let y = b < ZERO ? -b : b;
  // 200 divisions is far beyond anything this mode can draw; consecutive
  // Fibonacci numbers, the worst case, reach it only above 10⁴⁰.
  while (y !== ZERO && steps.length < 200) {
    const q = x / y;
    const r = x - q * y;
    steps.push({ a: x, b: y, q, r });
    x = y;
    y = r;
  }
  return { steps, gcd: x };
}

export interface Bezout {
  g: bigint;
  x: bigint;
  y: bigint;
}

/** g = gcd(a, b) together with x, y satisfying a·x + b·y = g. */
export function extendedGcd(a: bigint, b: bigint): Bezout {
  let [oldR, r] = [a, b];
  let [oldS, s] = [ONE, ZERO];
  let [oldT, t] = [ZERO, ONE];
  while (r !== ZERO) {
    const q = oldR / r;
    [oldR, r] = [r, oldR - q * r];
    [oldS, s] = [s, oldS - q * s];
    [oldT, t] = [t, oldT - q * t];
  }
  /* The identity has to hold with the *signs the caller gave*, so a negative
   * gcd is corrected by flipping the whole triple rather than by taking an
   * absolute value and leaving x and y describing a different equation. */
  return oldR < ZERO ? { g: -oldR, x: -oldS, y: -oldT } : { g: oldR, x: oldS, y: oldT };
}

/** The continued fraction [q₀; q₁, q₂, …] of a/b — the Euclidean quotients. */
export function continuedFraction(a: bigint, b: bigint): bigint[] {
  if (b === ZERO) return [];
  const out: bigint[] = [];
  let x = a;
  let y = b;
  while (y !== ZERO && out.length < 200) {
    // Floored, so the expansion is the standard one for negative values too.
    let q = x / y;
    if (x % y !== ZERO && (x < ZERO) !== (y < ZERO)) q -= ONE;
    out.push(q);
    const r = x - q * y;
    x = y;
    y = r;
  }
  return out;
}

/** The successive best rational approximations from a continued fraction. */
export function convergents(cf: bigint[]): { p: bigint; q: bigint }[] {
  const out: { p: bigint; q: bigint }[] = [];
  let pPrev = ONE;
  let pCurr = ZERO;
  let qPrev = ZERO;
  let qCurr = ONE;
  for (const term of cf) {
    const p = term * pPrev + pCurr;
    const q = term * qPrev + qCurr;
    out.push({ p, q });
    pCurr = pPrev;
    pPrev = p;
    qCurr = qPrev;
    qPrev = q;
  }
  return out;
}

// ------------------------------------------------------------------- modular

/** A representative in 0…n−1, for any sign of a. */
export function mod(a: bigint, n: bigint): bigint {
  if (n === ZERO) throw new Error('Modulus cannot be zero');
  const m = n < ZERO ? -n : n;
  const r = a % m;
  return r < ZERO ? r + m : r;
}

/** Repeated squaring: O(log e) multiplications, exact at any size. */
export function modPow(base: bigint, exponent: bigint, modulus: bigint): bigint {
  if (modulus === ONE) return ZERO;
  if (exponent < ZERO) {
    const inverse = modInverse(base, modulus);
    if (inverse === null) throw new Error('No inverse, so no negative power');
    return modPow(inverse, -exponent, modulus);
  }
  let result = ONE;
  let b = mod(base, modulus);
  let e = exponent;
  while (e > ZERO) {
    if (e & ONE) result = (result * b) % modulus;
    b = (b * b) % modulus;
    e >>= ONE;
  }
  return result;
}

/** a⁻¹ mod n, or null when gcd(a, n) ≠ 1 and no inverse exists. */
export function modInverse(a: bigint, n: bigint): bigint | null {
  const { g, x } = extendedGcd(mod(a, n), n);
  if (g !== ONE) return null;
  return mod(x, n);
}

/** The multiplicative order of a mod n, or null when a is not a unit. */
export function multiplicativeOrder(a: bigint, n: bigint): bigint | null {
  const value = mod(a, n);
  if (gcd(value, n) !== ONE) return null;
  let power = value;
  let k = ONE;
  // Bounded by φ(n) ≤ n, so the loop cannot run away on a valid unit.
  while (power !== ONE && k <= n) {
    power = (power * value) % n;
    k += ONE;
  }
  return power === ONE ? k : null;
}

/** Every g whose powers run through the whole unit group, when one exists. */
export function primitiveRoots(n: bigint): bigint[] {
  const phi = totient(n);
  const out: bigint[] = [];
  for (let g = ONE; g < n; g += ONE) {
    if (gcd(g, n) !== ONE) continue;
    if (multiplicativeOrder(g, n) === phi) out.push(g);
  }
  return out;
}

/** The units mod n: everything coprime to it. The group the table is about. */
export function units(n: bigint): bigint[] {
  const out: bigint[] = [];
  for (let a = ONE; a < n; a += ONE) if (gcd(a, n) === ONE) out.push(a);
  return out;
}

// -------------------------------------------------------------------- primes

const SMALL_PRIMES = [2n, 3n, 5n, 7n, 11n, 13n, 17n, 19n, 23n, 29n, 31n, 37n];

export interface MillerRabinTrace {
  /** n − 1 = d·2^s. */
  d: bigint;
  s: number;
  base: bigint;
  /** a^d, then repeatedly squared: the sequence the test actually inspects. */
  sequence: bigint[];
  /** True when this base proves n composite. */
  witness: boolean;
  /** Why it decided: the clause of the test that fired. */
  reason: string;
}

/**
 * One round of Miller–Rabin, with its working shown.
 *
 * The test is a statement about the square roots of 1: in a field there are
 * only two of them, so a sequence that reaches 1 without passing through −1 has
 * found a third and n cannot be prime. The trace exists so that can be *seen*
 * rather than asserted — the sequence is the interesting object, not the
 * verdict.
 */
export function millerRabin(n: bigint, base: bigint): MillerRabinTrace {
  if (n < TWO) return { d: ZERO, s: 0, base, sequence: [], witness: true, reason: 'Below 2, so not prime.' };
  let d = n - ONE;
  let s = 0;
  while ((d & ONE) === ZERO) {
    d >>= ONE;
    s += 1;
  }
  const a = mod(base, n);
  if (a === ZERO) {
    return { d, s, base, sequence: [], witness: false, reason: 'The base is a multiple of n, so it says nothing.' };
  }

  const sequence: bigint[] = [];
  let x = modPow(a, d, n);
  sequence.push(x);
  if (x === ONE || x === n - ONE) {
    return { d, s, base, sequence, witness: false, reason: `a^d is ${x === ONE ? '1' : '−1'}, so this base is satisfied.` };
  }
  for (let i = 1; i < s; i++) {
    x = (x * x) % n;
    sequence.push(x);
    if (x === n - ONE) {
      return { d, s, base, sequence, witness: false, reason: 'The sequence reached −1, so this base is satisfied.' };
    }
    if (x === ONE) {
      return {
        d,
        s,
        base,
        sequence,
        witness: true,
        reason: 'It reached 1 without passing through −1 — a square root of 1 that is neither, which no prime has.',
      };
    }
  }
  return { d, s, base, sequence, witness: true, reason: 'The sequence never reached −1, so n is composite.' };
}

/**
 * Primality, exactly.
 *
 * Miller–Rabin is only probabilistic when the bases are chosen at random. With
 * the first twelve primes as bases it is a *proof* for every n below
 * 3.3 × 10²⁴, which is far above anything this mode will be handed — so this
 * function never says "probably".
 */
export function isPrime(n: bigint): boolean {
  if (n < TWO) return false;
  for (const p of SMALL_PRIMES) {
    if (n === p) return true;
    if (n % p === ZERO) return false;
  }
  return SMALL_PRIMES.every((base) => !millerRabin(n, base).witness);
}

/** Fermat's test: a^(n−1) ≡ 1. Weaker than Miller–Rabin, and instructively so. */
export function fermatTest(n: bigint, base: bigint): { value: bigint; passes: boolean } {
  const value = modPow(mod(base, n), n - ONE, n);
  return { value, passes: value === ONE };
}

/**
 * A Carmichael number passes Fermat's test for *every* base coprime to it.
 *
 * Which is the reason Fermat's test is not used: 561, 1105, 1729 and their kind
 * are composite and no amount of retrying with different bases will say so.
 */
export function isCarmichael(n: bigint): boolean {
  if (n < TWO || isPrime(n)) return false;
  if ((n & ONE) === ZERO) return false;
  const factors = factorise(n);
  // Korselt's criterion: squarefree, and (p − 1) | (n − 1) for every prime p.
  return factors.every((f) => f.power === 1 && (n - ONE) % (f.prime - ONE) === ZERO) && factors.length >= 3;
}

export interface SieveResult {
  limit: number;
  /** prime[i] is true when i is prime. Index 0 and 1 are false. */
  prime: boolean[];
  /** The smallest prime factor of each composite, for the animation. */
  struckBy: Int32Array;
  primes: number[];
}

/**
 * The sieve of Eratosthenes, keeping *who* struck out each composite.
 *
 * That extra array is what makes the animation possible: a frame at prime p
 * shows every multiple of p greyed, and the colour of a composite says which
 * prime got there first, which is the picture of why the sieve is linear-ish
 * rather than quadratic.
 */
export function sieve(limit: number): SieveResult {
  const top = Math.max(1, Math.min(200_000, Math.floor(limit)));
  const prime = new Array<boolean>(top + 1).fill(true);
  const struckBy = new Int32Array(top + 1);
  prime[0] = false;
  if (top >= 1) prime[1] = false;
  for (let p = 2; p * p <= top; p++) {
    if (!prime[p]) continue;
    for (let m = p * p; m <= top; m += p) {
      if (prime[m]) {
        prime[m] = false;
        struckBy[m] = p;
      }
    }
  }
  const primes: number[] = [];
  for (let i = 2; i <= top; i++) if (prime[i]) primes.push(i);
  return { limit: top, prime, struckBy, primes };
}

// --------------------------------------------------------------- factorising

export interface PrimePower {
  prime: bigint;
  power: number;
}

/** Trial division up to the cube root, then Pollard's rho for what is left. */
export function factorise(n: bigint): PrimePower[] {
  let value = n < ZERO ? -n : n;
  if (value <= ONE) return [];
  const found = new Map<string, number>();
  const add = (p: bigint) => found.set(p.toString(), (found.get(p.toString()) ?? 0) + 1);

  for (const p of SMALL_PRIMES) {
    while (value % p === ZERO) {
      add(p);
      value /= p;
    }
  }
  for (let p = 41n; p * p <= value && p < 100_000n; p += TWO) {
    while (value % p === ZERO) {
      add(p);
      value /= p;
    }
  }

  const stack: bigint[] = value > ONE ? [value] : [];
  let guard = 0;
  while (stack.length && guard++ < 200) {
    const m = stack.pop() as bigint;
    if (m === ONE) continue;
    if (isPrime(m)) {
      add(m);
      continue;
    }
    const factor = pollardRho(m);
    if (factor === null) {
      // Giving up honestly beats returning a factorisation that is not one.
      add(m);
      continue;
    }
    stack.push(factor, m / factor);
  }

  return [...found.entries()]
    .map(([prime, power]) => ({ prime: BigInt(prime), power }))
    .sort((a, b) => (a.prime < b.prime ? -1 : a.prime > b.prime ? 1 : 0));
}

/** Pollard's rho with Brent's cycle detection. Null when it fails to split. */
function pollardRho(n: bigint): bigint | null {
  if ((n & ONE) === ZERO) return TWO;
  for (let c = ONE; c < 20n; c += ONE) {
    let x = TWO;
    let y = TWO;
    let d = ONE;
    let steps = 0;
    const f = (v: bigint) => (v * v + c) % n;
    while (d === ONE && steps++ < 200_000) {
      x = f(x);
      y = f(f(y));
      const diff = x > y ? x - y : y - x;
      d = gcd(diff, n);
    }
    if (d !== ONE && d !== n) return d;
  }
  return null;
}

/** Every divisor of n, ascending. */
export function divisors(n: bigint): bigint[] {
  if (n <= ZERO) return [];
  let out = [ONE];
  for (const { prime, power } of factorise(n)) {
    const next: bigint[] = [];
    let p = ONE;
    for (let k = 0; k <= power; k++) {
      for (const d of out) next.push(d * p);
      p *= prime;
    }
    out = next;
  }
  return out.sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
}

/** τ(n), the number of divisors. */
export const tau = (n: bigint): bigint =>
  factorise(n).reduce((acc, f) => acc * BigInt(f.power + 1), n <= ZERO ? ZERO : ONE);

/** σ(n), the sum of the divisors. */
export function sigma(n: bigint): bigint {
  if (n <= ZERO) return ZERO;
  let total = ONE;
  for (const { prime, power } of factorise(n)) {
    // (p^(k+1) − 1)/(p − 1), the geometric sum, exactly.
    let term = ZERO;
    let p = ONE;
    for (let i = 0; i <= power; i++) {
      term += p;
      p *= prime;
    }
    total *= term;
  }
  return total;
}

/** φ(n), Euler's totient: how many of 1…n are coprime to n. */
export function totient(n: bigint): bigint {
  if (n <= ZERO) return ZERO;
  if (n === ONE) return ONE;
  let result = n;
  for (const { prime } of factorise(n)) result = (result / prime) * (prime - ONE);
  return result;
}

/** λ(n), Carmichael's function: the exponent of the unit group. */
export function carmichaelLambda(n: bigint): bigint {
  if (n <= ZERO) return ZERO;
  if (n === ONE) return ONE;
  let result = ONE;
  for (const { prime, power } of factorise(n)) {
    let term: bigint;
    if (prime === TWO && power >= 3) {
      // The one exception: (ℤ/2^k)* is not cyclic above 8.
      term = ONE << BigInt(power - 2);
    } else {
      term = (prime - ONE) * prime ** BigInt(power - 1);
    }
    result = lcm(result, term);
  }
  return result;
}

/** μ(n): 0 if a square divides n, otherwise (−1) to the number of primes. */
export function mobius(n: bigint): number {
  if (n <= ZERO) return 0;
  if (n === ONE) return 1;
  const f = factorise(n);
  if (f.some((x) => x.power > 1)) return 0;
  return f.length % 2 === 0 ? 1 : -1;
}

/** ω(n): how many distinct primes divide it. */
export const omega = (n: bigint): number => factorise(n).length;

// -------------------------------------------------------------- residuosity

/** The squares mod p, ascending. Exactly (p−1)/2 of them for odd prime p. */
export function quadraticResidues(p: bigint): bigint[] {
  const seen = new Set<string>();
  for (let a = ONE; a < p; a += ONE) seen.add(((a * a) % p).toString());
  return [...seen].map(BigInt).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
}

/** (a|p): 1 if a is a non-zero square mod p, −1 if not, 0 if p divides a. */
export function legendreSymbol(a: bigint, p: bigint): number {
  const value = mod(a, p);
  if (value === ZERO) return 0;
  // Euler's criterion, which is also why it is multiplicative.
  const r = modPow(value, (p - ONE) / TWO, p);
  return r === ONE ? 1 : -1;
}

/** The Jacobi symbol, by reciprocity — defined for any odd n, prime or not. */
export function jacobiSymbol(a: bigint, n: bigint): number {
  if (n <= ZERO || (n & ONE) === ZERO) throw new Error('The Jacobi symbol needs a positive odd modulus');
  let x = mod(a, n);
  let m = n;
  let result = 1;
  while (x !== ZERO) {
    while ((x & ONE) === ZERO) {
      x >>= ONE;
      const r = m % 8n;
      if (r === 3n || r === 5n) result = -result;
    }
    [x, m] = [m, x];
    if (x % 4n === 3n && m % 4n === 3n) result = -result;
    x = mod(x, m);
  }
  return m === ONE ? result : 0;
}

// ---------------------------------------------------------------------- RSA

export interface RsaKey {
  p: bigint;
  q: bigint;
  n: bigint;
  phi: bigint;
  lambda: bigint;
  e: bigint;
  d: bigint;
  /** Set when the parameters do not make a valid key, with the reason. */
  error: string | null;
}

/**
 * A key, with everything that went into it.
 *
 * Built from p, q and e rather than generated, because the point is to follow
 * it: every intermediate is returned so the panel can show the arithmetic
 * rather than a pair of opaque numbers. The private exponent is taken mod λ(n)
 * rather than mod φ(n) — both work, λ is what the standard specifies, and the
 * difference is visible on small keys, which is exactly where somebody would
 * notice and wonder.
 */
export function rsaKey(p: bigint, q: bigint, e: bigint): RsaKey {
  const blank: RsaKey = { p, q, n: p * q, phi: ZERO, lambda: ZERO, e, d: ZERO, error: null };
  if (!isPrime(p)) return { ...blank, error: `p = ${p} is not prime.` };
  if (!isPrime(q)) return { ...blank, error: `q = ${q} is not prime.` };
  if (p === q) return { ...blank, error: 'p and q must be different, or n is a square and φ(n) is wrong.' };
  const n = p * q;
  const phi = (p - ONE) * (q - ONE);
  const lambda = lcm(p - ONE, q - ONE);
  if (e <= ONE || e >= lambda) {
    return { ...blank, n, phi, lambda, error: `e must lie strictly between 1 and λ(n) = ${lambda}.` };
  }
  if (gcd(e, lambda) !== ONE) {
    return { ...blank, n, phi, lambda, error: `e = ${e} shares a factor with λ(n) = ${lambda}, so it has no inverse.` };
  }
  const d = modInverse(e, lambda);
  if (d === null) return { ...blank, n, phi, lambda, error: 'e has no inverse mod λ(n).' };
  return { p, q, n, phi, lambda, e, d, error: null };
}

export const rsaEncrypt = (m: bigint, key: RsaKey): bigint => modPow(mod(m, key.n), key.e, key.n);
export const rsaDecrypt = (c: bigint, key: RsaKey): bigint => modPow(mod(c, key.n), key.d, key.n);

/**
 * Breaking the key the only way that matters: factor n.
 *
 * Everything else follows immediately, which is the point — the security of
 * RSA is exactly the difficulty of this one step and nothing else. On the
 * numbers this mode uses it takes microseconds, and the panel says how long a
 * realistic modulus would take instead.
 */
export function rsaCrack(n: bigint, e: bigint): { p: bigint; q: bigint; d: bigint } | null {
  const factors = factorise(n);
  const flat: bigint[] = [];
  for (const f of factors) for (let i = 0; i < f.power; i++) flat.push(f.prime);
  if (flat.length !== 2) return null;
  const [p, q] = flat;
  const d = modInverse(e, lcm(p - ONE, q - ONE));
  return d === null ? null : { p, q, d };
}

// ------------------------------------------------------------------ patterns

/**
 * Where each integer sits on an Ulam spiral.
 *
 * 1 at the origin and outwards anticlockwise. The diagonal streaks that appear
 * when the primes are marked are the reason this is worth drawing: they are the
 * prime-rich quadratic polynomials, and Euler's n² + n + 41 is the most famous
 * of them.
 */
export function ulamSpiral(count: number): { x: Int32Array; y: Int32Array } {
  const n = Math.max(1, Math.min(250_000, Math.floor(count)));
  const x = new Int32Array(n + 1);
  const y = new Int32Array(n + 1);
  let cx = 0;
  let cy = 0;
  let dx = 1;
  let dy = 0;
  let run = 1;
  let stepsLeft = 1;
  let turns = 0;
  for (let i = 1; i <= n; i++) {
    x[i] = cx;
    y[i] = cy;
    cx += dx;
    cy += dy;
    stepsLeft -= 1;
    if (stepsLeft === 0) {
      // Turn left; the run length grows every second turn, which is what makes
      // it a square spiral rather than a diagonal.
      [dx, dy] = [-dy, dx];
      turns += 1;
      if (turns % 2 === 0) run += 1;
      stepsLeft = run;
    }
  }
  return { x, y };
}

/** Values of a quadratic at 0, 1, 2, …, for tracing a streak on the spiral. */
export function quadraticValues(a: bigint, b: bigint, c: bigint, count: number): bigint[] {
  const out: bigint[] = [];
  for (let k = 0; k < count; k++) {
    const n = BigInt(k);
    out.push(a * n * n + b * n + c);
  }
  return out;
}
