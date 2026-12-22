import { describe, it, expect } from 'vitest';
import {
  carmichaelLambda,
  continuedFraction,
  convergents,
  divisors,
  euclid,
  extendedGcd,
  factorise,
  fermatTest,
  gcd,
  isCarmichael,
  isPrime,
  jacobiSymbol,
  lcm,
  legendreSymbol,
  millerRabin,
  mobius,
  mod,
  modInverse,
  modPow,
  multiplicativeOrder,
  omega,
  primitiveRoots,
  quadraticResidues,
  rsaCrack,
  rsaDecrypt,
  rsaEncrypt,
  rsaKey,
  sieve,
  sigma,
  tau,
  totient,
  ulamSpiral,
  units,
} from '../src/core/math/numbers';

/* Number theory.
 *
 * Nothing here has a tolerance, and nothing is checked against a number this
 * code once produced. Every assertion is either a value anybody can look up
 * (the primes below 100, φ(36) = 12, the Carmichael numbers) or a theorem the
 * result must satisfy (Bézout's identity, Euler's criterion, Fermat's little
 * theorem, the fact that RSA's two exponents are inverse). The theorems are the
 * stronger of the two: they hold for every input, so they can be checked over
 * hundreds of them rather than over a table somebody typed in.
 */

const B = (n: number) => BigInt(n);

describe('gcd and the Euclidean algorithm', () => {
  it('agrees with the values everyone knows', () => {
    expect(gcd(48n, 18n)).toBe(6n);
    expect(gcd(17n, 5n)).toBe(1n);
    expect(gcd(0n, 7n)).toBe(7n);
    expect(gcd(0n, 0n)).toBe(0n);
    expect(gcd(-48n, 18n)).toBe(6n);
    expect(lcm(4n, 6n)).toBe(12n);
    expect(lcm(0n, 5n)).toBe(0n);
  });

  it('divides both arguments and is divisible by every common divisor', () => {
    // The definition, checked rather than the answer looked up.
    for (let a = 1; a <= 60; a++) {
      for (let b = 1; b <= 60; b++) {
        const g = gcd(B(a), B(b));
        expect(B(a) % g).toBe(0n);
        expect(B(b) % g).toBe(0n);
        for (let d = 1; d <= Math.min(a, b); d++) {
          if (a % d === 0 && b % d === 0) expect(g % B(d)).toBe(0n);
        }
      }
    }
  });

  it('records a division per step, each one exact', () => {
    const { steps, gcd: g } = euclid(1071n, 462n);
    expect(g).toBe(21n);
    // 1071 = 2·462 + 147, 462 = 3·147 + 21, 147 = 7·21 + 0.
    expect(steps.map((s) => s.q)).toEqual([2n, 3n, 7n]);
    for (const s of steps) expect(s.a).toBe(s.q * s.b + s.r);
    // The last non-zero remainder is the gcd — which is the algorithm's claim.
    expect(steps[steps.length - 1].b).toBe(g);
  });

  it('takes the most steps on consecutive Fibonacci numbers, as Lamé proved', () => {
    /* Lamé's theorem: the worst case for a given number of steps is a pair of
     * consecutive Fibonacci numbers, and F(k+2), F(k+1) takes exactly k steps.
     * A sharper statement than "it is logarithmic", and it is checkable. */
    let a = 1n;
    let b = 1n;
    for (let k = 1; k <= 20; k++) {
      [a, b] = [a + b, a];
      expect(euclid(a, b).steps.length).toBe(k);
    }
  });

  it('satisfies Bézout’s identity for every pair it is given', () => {
    for (let a = -40; a <= 40; a++) {
      for (let b = -40; b <= 40; b++) {
        if (a === 0 && b === 0) continue;
        const { g, x, y } = extendedGcd(B(a), B(b));
        expect(B(a) * x + B(b) * y, `${a}, ${b}`).toBe(g);
        expect(g > 0n, `${a}, ${b} gave a non-positive gcd`).toBe(true);
        expect(g).toBe(gcd(B(a), B(b)));
      }
    }
  });
});

describe('continued fractions', () => {
  it('expands the textbook example', () => {
    // 415/93 = [4; 2, 6, 7]
    expect(continuedFraction(415n, 93n)).toEqual([4n, 2n, 6n, 7n]);
  });

  it('rebuilds the fraction it came from', () => {
    for (let p = 1; p <= 40; p++) {
      for (let q = 1; q <= 40; q++) {
        const cf = continuedFraction(B(p), B(q));
        const last = convergents(cf).pop();
        const g = gcd(B(p), B(q));
        // The final convergent is the fraction in lowest terms.
        expect(last!.p, `${p}/${q}`).toBe(B(p) / g);
        expect(last!.q, `${p}/${q}`).toBe(B(q) / g);
      }
    }
  });

  it('gives the convergents of 355/113, the classic π approximation', () => {
    const cf = continuedFraction(355n, 113n);
    expect(cf).toEqual([3n, 7n, 16n]);
    expect(convergents(cf).map((c) => `${c.p}/${c.q}`)).toEqual(['3/1', '22/7', '355/113']);
  });
});

describe('modular arithmetic', () => {
  it('always lands in 0…n−1, whatever the sign', () => {
    expect(mod(-1n, 7n)).toBe(6n);
    expect(mod(-8n, 7n)).toBe(6n);
    expect(mod(15n, 7n)).toBe(1n);
    expect(mod(0n, 7n)).toBe(0n);
  });

  it('exponentiates exactly where doubles would not', () => {
    /* 7^128 mod 1_000_003 with double-precision intermediates loses the low
     * bits silently. The answer here is checked against a slow repeated
     * multiplication in BigInt, which is a different implementation. */
    const slow = (b: bigint, e: bigint, n: bigint) => {
      let r = 1n;
      for (let i = 0n; i < e; i++) r = (r * b) % n;
      return r;
    };
    for (const [b, e, n] of [
      [7n, 128n, 1_000_003n],
      [123_456n, 97n, 999_983n],
      [2n, 1000n, 1_000_000_007n],
    ] as const) {
      expect(modPow(b, e, n)).toBe(slow(b, e, n));
    }
    expect(modPow(5n, 0n, 13n)).toBe(1n);
    expect(modPow(5n, 3n, 1n)).toBe(0n);
  });

  it('inverts exactly the units, and the inverse really is one', () => {
    for (const n of [2n, 7n, 12n, 30n, 97n]) {
      for (let a = 0n; a < n; a++) {
        const inv = modInverse(a, n);
        if (gcd(a, n) === 1n) {
          expect(inv, `${a} mod ${n}`).not.toBeNull();
          expect((a * (inv as bigint)) % n, `${a} mod ${n}`).toBe(1n);
        } else {
          expect(inv, `${a} mod ${n} should have no inverse`).toBeNull();
        }
      }
    }
  });

  it('gives every unit an order that divides φ(n) — Lagrange’s theorem', () => {
    for (const n of [7n, 9n, 12n, 15n, 16n, 21n]) {
      const phi = totient(n);
      for (const a of units(n)) {
        const order = multiplicativeOrder(a, n);
        expect(order, `${a} mod ${n}`).not.toBeNull();
        expect(phi % (order as bigint), `ord(${a}) mod ${n}`).toBe(0n);
        expect(modPow(a, order as bigint, n)).toBe(1n);
      }
    }
  });

  it('finds primitive roots exactly where the group is cyclic', () => {
    /* (ℤ/n)* is cyclic precisely for n = 1, 2, 4, p^k and 2p^k with p an odd
     * prime — a classification, so it can be checked against rather than
     * against a list of answers. */
    const cyclic = (n: bigint): boolean => {
      if (n === 1n || n === 2n || n === 4n) return true;
      let m = n;
      if (m % 2n === 0n) m /= 2n;
      if (m % 2n === 0n) return false;
      const f = factorise(m);
      return f.length === 1 && f[0].prime !== 2n;
    };
    for (let n = 2; n <= 40; n++) {
      const roots = primitiveRoots(B(n));
      expect(roots.length > 0, `n = ${n}`).toBe(cyclic(B(n)));
      // When they exist there are exactly φ(φ(n)) of them.
      if (roots.length) expect(B(roots.length), `n = ${n}`).toBe(totient(totient(B(n))));
    }
    expect(primitiveRoots(7n)).toEqual([3n, 5n]);
  });
});

describe('primality', () => {
  it('finds exactly the primes below 100', () => {
    const found: number[] = [];
    for (let n = 0; n < 100; n++) if (isPrime(B(n))) found.push(n);
    expect(found).toEqual([
      2, 3, 5, 7, 11, 13, 17, 19, 23, 29, 31, 37, 41, 43, 47, 53, 59, 61, 67, 71, 73, 79, 83, 89, 97,
    ]);
  });

  it('agrees with trial division everywhere up to ten thousand', () => {
    const naive = (n: number) => {
      if (n < 2) return false;
      for (let d = 2; d * d <= n; d++) if (n % d === 0) return false;
      return true;
    };
    for (let n = 0; n <= 10_000; n++) expect(isPrime(B(n)), `n = ${n}`).toBe(naive(n));
  });

  it('is right about the large primes and near-misses that catch weak tests', () => {
    expect(isPrime(2n ** 31n - 1n)).toBe(true); // Mersenne
    expect(isPrime(2n ** 61n - 1n)).toBe(true);
    expect(isPrime(1_000_000_007n)).toBe(true);
    expect(isPrime(3_215_031_751n)).toBe(false); // the classic 4-base pseudoprime
    expect(isPrime(2n ** 64n + 1n)).toBe(false); // F₆, famously composite
  });

  it('shows Miller–Rabin refusing to be fooled where Fermat is', () => {
    /* 561 = 3·11·17 is Carmichael: it passes Fermat for every coprime base, so
     * no number of Fermat rounds can expose it. Miller–Rabin takes one. */
    expect(isCarmichael(561n)).toBe(true);
    for (const a of [2n, 4n, 5n, 7n, 8n, 10n, 13n]) {
      expect(fermatTest(561n, a).passes, `Fermat base ${a}`).toBe(true);
    }
    expect(millerRabin(561n, 2n).witness).toBe(true);
    expect(millerRabin(561n, 2n).reason).toMatch(/square root of 1|never reached/);
  });

  it('knows the Carmichael numbers below 10,000', () => {
    const found: number[] = [];
    for (let n = 3; n < 10_000; n += 2) if (isCarmichael(B(n))) found.push(n);
    expect(found).toEqual([561, 1105, 1729, 2465, 2821, 6601, 8911]);
  });

  it('never calls a prime composite, whatever base it is given', () => {
    // A prime has no witnesses at all — that is what makes the test sound.
    for (const p of [97n, 101n, 7919n, 104_729n]) {
      for (let a = 2n; a < 40n; a++) {
        expect(millerRabin(p, a).witness, `${p} with base ${a}`).toBe(false);
      }
    }
  });

  it('writes n − 1 as d·2^s correctly, which the whole test rests on', () => {
    for (const n of [561n, 1105n, 97n, 65537n]) {
      const { d, s } = millerRabin(n, 2n);
      expect(d * 2n ** BigInt(s)).toBe(n - 1n);
      expect(d % 2n).toBe(1n);
    }
  });
});

describe('the sieve', () => {
  it('matches the primality test exactly', () => {
    const s = sieve(5000);
    for (let n = 0; n <= 5000; n++) expect(s.prime[n], `n = ${n}`).toBe(isPrime(B(n)));
  });

  it('counts π(x) correctly at the usual checkpoints', () => {
    expect(sieve(10).primes.length).toBe(4);
    expect(sieve(100).primes.length).toBe(25);
    expect(sieve(1000).primes.length).toBe(168);
    expect(sieve(10_000).primes.length).toBe(1229);
  });

  it('records the smallest prime factor of every composite', () => {
    const s = sieve(200);
    for (let n = 4; n <= 200; n++) {
      if (s.prime[n]) continue;
      const smallest = Number(factorise(B(n))[0].prime);
      expect(s.struckBy[n], `n = ${n}`).toBe(smallest);
    }
  });
});

describe('factorisation and the arithmetic functions', () => {
  it('factors correctly, and the factors multiply back', () => {
    for (let n = 2; n <= 2000; n++) {
      const f = factorise(B(n));
      const product = f.reduce((acc, x) => acc * x.prime ** BigInt(x.power), 1n);
      expect(product, `n = ${n}`).toBe(B(n));
      for (const x of f) expect(isPrime(x.prime), `${x.prime} from ${n}`).toBe(true);
    }
  });

  it('splits a semiprime built from two six-digit primes', () => {
    const p = 999_983n;
    const q = 961_748_941n;
    expect(factorise(p * q)).toEqual([{ prime: p, power: 1 }, { prime: q, power: 1 }]);
  });

  it('counts and sums the divisors it lists', () => {
    for (let n = 1; n <= 500; n++) {
      const d = divisors(B(n));
      expect(B(d.length), `τ(${n})`).toBe(tau(B(n)));
      expect(d.reduce((a, b) => a + b, 0n), `σ(${n})`).toBe(sigma(B(n)));
      for (const x of d) expect(B(n) % x, `${x} should divide ${n}`).toBe(0n);
    }
  });

  it('gets the values anybody can check by hand', () => {
    expect(tau(36n)).toBe(9n);
    expect(sigma(28n)).toBe(56n); // perfect: σ(n) = 2n
    expect(totient(36n)).toBe(12n);
    expect(totient(1n)).toBe(1n);
    expect(omega(360n)).toBe(3);
    expect(mobius(30n)).toBe(-1);
    expect(mobius(12n)).toBe(0);
    expect(mobius(1n)).toBe(1);
  });

  it('counts φ(n) by hand and gets the same answer', () => {
    for (let n = 1; n <= 300; n++) {
      let count = 0;
      for (let a = 1; a <= n; a++) if (gcd(B(a), B(n)) === 1n) count++;
      expect(totient(B(n)), `φ(${n})`).toBe(B(count));
    }
  });

  it('satisfies Σ φ(d) = n over the divisors of n — Gauss’s identity', () => {
    for (let n = 1; n <= 200; n++) {
      const total = divisors(B(n)).reduce((acc, d) => acc + totient(d), 0n);
      expect(total, `n = ${n}`).toBe(B(n));
    }
  });

  it('satisfies Σ μ(d) = 0 for every n above one', () => {
    for (let n = 2; n <= 200; n++) {
      const total = divisors(B(n)).reduce((acc, d) => acc + BigInt(mobius(d)), 0n);
      expect(total, `n = ${n}`).toBe(0n);
    }
  });

  it('gives λ(n) as the true exponent of the unit group', () => {
    /* λ is the smallest exponent that kills every unit, so a^λ = 1 for all of
     * them and some unit has order exactly λ. Both halves are checked. */
    for (let n = 2; n <= 60; n++) {
      const lambda = carmichaelLambda(B(n));
      const u = units(B(n));
      for (const a of u) expect(modPow(a, lambda, B(n)), `${a}^λ mod ${n}`).toBe(1n);
      expect(u.some((a) => multiplicativeOrder(a, B(n)) === lambda), `n = ${n}`).toBe(true);
      expect(totient(B(n)) % lambda, `λ should divide φ at n = ${n}`).toBe(0n);
    }
  });
});

describe('quadratic residues', () => {
  it('finds exactly (p−1)/2 of them for an odd prime', () => {
    for (const p of [7n, 11n, 13n, 17n, 23n, 101n]) {
      expect(B(quadraticResidues(p).length), `p = ${p}`).toBe((p - 1n) / 2n);
    }
  });

  it('agrees with Euler’s criterion, which is a different computation', () => {
    for (const p of [7n, 11n, 13n, 17n, 19n, 23n, 97n]) {
      const residues = new Set(quadraticResidues(p).map(String));
      for (let a = 1n; a < p; a++) {
        expect(legendreSymbol(a, p), `(${a}|${p})`).toBe(residues.has(a.toString()) ? 1 : -1);
      }
      expect(legendreSymbol(p, p)).toBe(0);
    }
  });

  it('is multiplicative, as the symbol must be', () => {
    for (const p of [13n, 17n, 23n]) {
      for (let a = 1n; a < p; a++) {
        for (let b = 1n; b < p; b++) {
          expect(legendreSymbol(a * b, p), `(${a}·${b}|${p})`).toBe(legendreSymbol(a, p) * legendreSymbol(b, p));
        }
      }
    }
  });

  it('gives a Jacobi symbol that agrees with Legendre at every prime', () => {
    for (const p of [7n, 11n, 13n, 17n, 19n, 23n, 29n]) {
      for (let a = 0n; a < 3n * p; a++) expect(jacobiSymbol(a, p), `(${a}|${p})`).toBe(legendreSymbol(a, p));
    }
  });

  it('and agrees with the product of Legendre symbols at a composite', () => {
    // Which is the definition of the Jacobi symbol, and the reason a Jacobi
    // value of 1 does not mean a is a square.
    for (const n of [15n, 21n, 35n, 45n]) {
      const f = factorise(n);
      for (let a = 1n; a < n; a++) {
        const product = f.reduce((acc, x) => acc * Math.pow(legendreSymbol(a, x.prime), x.power), 1);
        // A factor of 0 can leave the product as −0, which is the same number
        // and a different value to toBe. Normalised so the assertion is about
        // the symbol rather than about IEEE signed zero.
        expect(jacobiSymbol(a, n), `(${a}|${n})`).toBe(product === 0 ? 0 : product);
      }
    }
  });
});

describe('RSA', () => {
  const key = rsaKey(61n, 53n, 17n);

  it('builds the worked example from every textbook', () => {
    expect(key.error).toBeNull();
    expect(key.n).toBe(3233n);
    expect(key.phi).toBe(3120n);
    expect(key.lambda).toBe(780n);
    expect(key.d).toBe(413n); // the inverse of 17 mod λ = 780
    expect((key.e * key.d) % key.lambda).toBe(1n);
  });

  it('round-trips every message in the whole space', () => {
    // Not a sample: every residue mod n, so there is nowhere for a failure to hide.
    for (let m = 0n; m < key.n; m++) {
      expect(rsaDecrypt(rsaEncrypt(m, key), key), `m = ${m}`).toBe(m);
    }
  });

  it('round-trips in the other direction too, which is what signing is', () => {
    for (let m = 0n; m < 200n; m++) {
      expect(rsaEncrypt(rsaDecrypt(m, key), key), `m = ${m}`).toBe(m);
    }
  });

  it('refuses the parameters that do not make a key, and says why', () => {
    expect(rsaKey(60n, 53n, 17n).error).toMatch(/not prime/);
    expect(rsaKey(61n, 61n, 17n).error).toMatch(/different/);
    // gcd(e, λ) ≠ 1 — 13 divides λ(61, 53) = 780.
    expect(rsaKey(61n, 53n, 13n).error).toMatch(/shares a factor/);
    expect(rsaKey(61n, 53n, 1n).error).toMatch(/between 1 and/);
  });

  it('is broken by factoring n, and by nothing else here', () => {
    const cracked = rsaCrack(key.n, key.e);
    expect(cracked).not.toBeNull();
    expect(new Set([cracked!.p, cracked!.q])).toEqual(new Set([61n, 53n]));
    // The recovered exponent must decrypt, which is the only test that matters.
    for (let m = 0n; m < 100n; m++) {
      const c = rsaEncrypt(m, key);
      expect(modPow(c, cracked!.d, key.n), `m = ${m}`).toBe(m);
    }
  });

  it('works on a larger key where the arithmetic is beyond doubles', () => {
    const big = rsaKey(1_000_003n, 999_983n, 65_537n);
    expect(big.error).toBeNull();
    for (const m of [0n, 1n, 2n, 424_242n, 999_999_999n]) {
      const inRange = m % big.n;
      expect(rsaDecrypt(rsaEncrypt(inRange, big), big), `m = ${m}`).toBe(inRange);
    }
  });
});

describe('the Ulam spiral', () => {
  it('lays the first ring out in the right places', () => {
    const { x, y } = ulamSpiral(10);
    const at = (n: number) => [x[n], y[n]];
    expect(at(1)).toEqual([0, 0]);
    expect(at(2)).toEqual([1, 0]);
    expect(at(3)).toEqual([1, 1]);
    expect(at(4)).toEqual([0, 1]);
    expect(at(5)).toEqual([-1, 1]);
    expect(at(6)).toEqual([-1, 0]);
    expect(at(7)).toEqual([-1, -1]);
    expect(at(8)).toEqual([0, -1]);
    expect(at(9)).toEqual([1, -1]);
    expect(at(10)).toEqual([2, -1]);
  });

  it('puts the odd squares on one diagonal, which is what makes it a spiral', () => {
    const { x, y } = ulamSpiral(2000);
    for (let k = 1; k * k <= 2000; k += 2) {
      const n = k * k;
      // (2m+1)² sits at (m, −m). Negating zero gives −0, which toEqual
      // distinguishes from 0 and the spiral does not.
      const m = (k - 1) / 2;
      expect([x[n], y[n]], `${n} = ${k}²`).toEqual([m, m === 0 ? 0 : -m]);
    }
  });

  it('visits every cell exactly once', () => {
    const { x, y } = ulamSpiral(5000);
    const seen = new Set<string>();
    for (let n = 1; n <= 5000; n++) seen.add(`${x[n]},${y[n]}`);
    expect(seen.size).toBe(5000);
  });
});
