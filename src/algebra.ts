/**
 * Small symbolic/numeric engine for polynomial and rational functions.
 * A polynomial is an array of coefficients in ascending order: [a0, a1, a2, ...].
 */

export type Poly = number[];

export interface Rational {
	num: Poly;
	den: Poly;
}

const COEF_EPS = 1e-12;

export class AlgebraError extends Error {
	constructor(message: string) {
		super(message);
		this.name = "AlgebraError";
	}
}

/* ------------------------------------------------------------------ */
/* Polynomial arithmetic                                               */
/* ------------------------------------------------------------------ */

export function trim(p: Poly): Poly {
	const out = p.slice();
	const scale = Math.max(1, ...out.map((c) => Math.abs(c)));
	while (out.length > 1 && Math.abs(out[out.length - 1]) <= COEF_EPS * scale) out.pop();
	if (out.length === 0) out.push(0);
	return out;
}

export function degree(p: Poly): number {
	const t = trim(p);
	if (t.length === 1 && t[0] === 0) return -Infinity;
	return t.length - 1;
}

export function isZero(p: Poly): boolean {
	return degree(p) === -Infinity;
}

export function add(a: Poly, b: Poly): Poly {
	const n = Math.max(a.length, b.length);
	const out: Poly = [];
	for (let i = 0; i < n; i++) out.push((a[i] ?? 0) + (b[i] ?? 0));
	return trim(out);
}

export function scale(a: Poly, k: number): Poly {
	return trim(a.map((c) => c * k));
}

export function sub(a: Poly, b: Poly): Poly {
	return add(a, scale(b, -1));
}

export function mul(a: Poly, b: Poly): Poly {
	const out: Poly = new Array<number>(a.length + b.length - 1).fill(0);
	for (let i = 0; i < a.length; i++) {
		for (let j = 0; j < b.length; j++) out[i + j] += a[i] * b[j];
	}
	return trim(out);
}

export function pow(a: Poly, n: number): Poly {
	let out: Poly = [1];
	for (let i = 0; i < n; i++) out = mul(out, a);
	return out;
}

export function derivative(p: Poly): Poly {
	if (p.length <= 1) return [0];
	const out: Poly = [];
	for (let i = 1; i < p.length; i++) out.push(p[i] * i);
	return trim(out);
}

export function evaluate(p: Poly, x: number): number {
	let acc = 0;
	for (let i = p.length - 1; i >= 0; i--) acc = acc * x + p[i];
	return acc;
}

/** Sum of |a_i| * |x|^i — the natural magnitude scale for rounding error at x. */
function evalScale(p: Poly, x: number): number {
	let acc = 0;
	const ax = Math.abs(x);
	for (let i = p.length - 1; i >= 0; i--) acc = acc * ax + Math.abs(p[i]);
	return acc;
}

/** True when p(x) is zero up to floating point noise. */
export function vanishesAt(p: Poly, x: number, tol = 1e-8): boolean {
	if (isZero(p)) return true;
	// Perturb |x| slightly so roots at (or numerically near) 0 are judged on a sane scale.
	const probe = Math.abs(x) * (1 + 1e-6) + 1e-6;
	return Math.abs(evaluate(p, x)) <= tol * Math.max(evalScale(p, probe), 1e-300);
}

/* ------------------------------------------------------------------ */
/* Rational functions                                                  */
/* ------------------------------------------------------------------ */

export function rConst(c: number): Rational {
	return { num: [c], den: [1] };
}

export function rVar(): Rational {
	return { num: [0, 1], den: [1] };
}

export function rAdd(a: Rational, b: Rational): Rational {
	if (polyEqual(a.den, b.den)) return { num: add(a.num, b.num), den: a.den };
	return normalize({ num: add(mul(a.num, b.den), mul(b.num, a.den)), den: mul(a.den, b.den) });
}

export function rSub(a: Rational, b: Rational): Rational {
	return rAdd(a, rNeg(b));
}

export function rNeg(a: Rational): Rational {
	return { num: scale(a.num, -1), den: a.den };
}

export function rMul(a: Rational, b: Rational): Rational {
	return normalize({ num: mul(a.num, b.num), den: mul(a.den, b.den) });
}

export function rDiv(a: Rational, b: Rational): Rational {
	if (isZero(b.num)) throw new AlgebraError("Division by zero in expression.");
	return normalize({ num: mul(a.num, b.den), den: mul(a.den, b.num) });
}

export function rPow(a: Rational, n: number): Rational {
	if (!Number.isInteger(n)) throw new AlgebraError("Only integer exponents are supported in auto mode.");
	if (Math.abs(n) > 40) throw new AlgebraError("Exponent is too large (max 40).");
	if (n >= 0) return { num: pow(a.num, n), den: pow(a.den, n) };
	if (isZero(a.num)) throw new AlgebraError("Division by zero in expression.");
	return normalize({ num: pow(a.den, -n), den: pow(a.num, -n) });
}

export function rDerivative(a: Rational): Rational {
	if (a.den.length === 1) return { num: scale(derivative(a.num), 1 / a.den[0]), den: [1] };
	return normalize({
		num: sub(mul(derivative(a.num), a.den), mul(a.num, derivative(a.den))),
		den: mul(a.den, a.den),
	});
}

export function rEvaluate(a: Rational, x: number): number {
	return evaluate(a.num, x) / evaluate(a.den, x);
}

function polyEqual(a: Poly, b: Poly): boolean {
	const ta = trim(a);
	const tb = trim(b);
	return ta.length === tb.length && ta.every((c, i) => c === tb[i]);
}

/** Make the denominator monic-ish (leading coefficient 1) and fold constant denominators. */
function normalize(r: Rational): Rational {
	const den = trim(r.den);
	const num = trim(r.num);
	const lead = den[den.length - 1];
	if (lead === 0) throw new AlgebraError("Division by zero in expression.");
	if (den.length === 1) return { num: scale(num, 1 / lead), den: [1] };
	return { num: scale(num, 1 / lead), den: scale(den, 1 / lead) };
}

/* ------------------------------------------------------------------ */
/* Real roots                                                          */
/* ------------------------------------------------------------------ */

/**
 * All distinct real roots of p, sorted ascending.
 * Works recursively: the roots of p' split the line into monotone pieces,
 * each of which contains at most one root (found by bisection). Roots that
 * coincide with critical points (multiple roots) are detected directly.
 */
export function realRoots(p: Poly): number[] {
	const t = trim(p);
	const d = t.length - 1;
	if (d <= 0) return [];
	if (d === 1) return [-t[0] / t[1]];
	if (d === 2) return quadraticRoots(t);

	const lead = t[d];
	let bound = 0;
	for (let i = 0; i < d; i++) bound = Math.max(bound, Math.abs(t[i] / lead));
	bound += 1;

	const crit = realRoots(derivative(t)).filter((c) => c > -bound && c < bound);
	const marks = [-bound, ...crit, bound];
	const roots: number[] = [];

	for (let i = 0; i < marks.length - 1; i++) {
		const a = marks[i];
		const b = marks[i + 1];
		const fa = evaluate(t, a);
		const fb = evaluate(t, b);
		if (vanishesAt(t, a) || vanishesAt(t, b)) continue;
		if (Math.sign(fa) !== Math.sign(fb)) roots.push(bisect(t, a, b));
	}
	for (const c of crit) if (vanishesAt(t, c, 1e-7)) roots.push(c);

	return dedupe(roots.map((r) => (Math.abs(r) < 1e-12 * bound ? 0 : r)).sort((x, y) => x - y));
}

function quadraticRoots(t: Poly): number[] {
	const [c, b, a] = t;
	const disc = b * b - 4 * a * c;
	const scaleD = Math.max(b * b, Math.abs(4 * a * c), 1e-300);
	if (Math.abs(disc) <= 1e-12 * scaleD) return [-b / (2 * a)];
	if (disc < 0) return [];
	const s = Math.sqrt(disc);
	// Numerically stable form
	const q = -0.5 * (b + (b >= 0 ? s : -s));
	const r1 = q / a;
	const r2 = q !== 0 ? c / q : -b / a - r1;
	return [r1, r2].sort((x, y) => x - y);
}

function bisect(p: Poly, a: number, b: number): number {
	let lo = a;
	let hi = b;
	let flo = evaluate(p, lo);
	for (let i = 0; i < 200; i++) {
		const mid = (lo + hi) / 2;
		if (mid === lo || mid === hi) break;
		const fm = evaluate(p, mid);
		if (fm === 0) return mid;
		if (Math.sign(fm) === Math.sign(flo)) {
			lo = mid;
			flo = fm;
		} else {
			hi = mid;
		}
	}
	return (lo + hi) / 2;
}

export function sameNumber(a: number, b: number): boolean {
	return Math.abs(a - b) <= 1e-7 * Math.max(1, Math.abs(a), Math.abs(b));
}

export function dedupe(sorted: number[]): number[] {
	const out: number[] = [];
	for (const x of sorted) {
		if (out.length === 0 || !sameNumber(out[out.length - 1], x)) out.push(x);
	}
	return out;
}

/* ------------------------------------------------------------------ */
/* Expression parser: polynomials / rational functions in one variable */
/* ------------------------------------------------------------------ */

type Token =
	| { kind: "num"; value: number }
	| { kind: "var" }
	| { kind: "op"; value: "+" | "-" | "*" | "/" | "^" }
	| { kind: "lp" }
	| { kind: "rp" };

const SUPERSCRIPTS: Record<string, string> = {
	"⁰": "0", "¹": "1", "²": "2", "³": "3", "⁴": "4",
	"⁵": "5", "⁶": "6", "⁷": "7", "⁸": "8", "⁹": "9",
};

function tokenize(src: string, variable: string): Token[] {
	const tokens: Token[] = [];
	let s = src
		.replace(/[−–]/g, "-")
		.replace(/[·×]/g, "*")
		.replace(/÷/g, "/")
		.replace(/\\cdot|\\times/g, "*")
		.replace(/\\left|\\right/g, "")
		.replace(/[{[]/g, "(")
		.replace(/[}\]]/g, ")");
	s = s.replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹]+/g, (m) => "^" + m.split("").map((ch) => SUPERSCRIPTS[ch]).join(""));
	s = s.replace(/\\frac\s*\(/g, "frac(");

	let i = 0;
	while (i < s.length) {
		const ch = s[i];
		if (/\s/.test(ch)) {
			i++;
			continue;
		}
		if (/[0-9.]/.test(ch)) {
			let j = i;
			while (j < s.length && /[0-9.]/.test(s[j])) j++;
			const raw = s.slice(i, j).replace(/,/g, ".");
			const value = Number(raw);
			if (!Number.isFinite(value)) throw new AlgebraError(`Invalid number "${raw}".`);
			tokens.push({ kind: "num", value });
			i = j;
			continue;
		}
		if (ch === variable) {
			tokens.push({ kind: "var" });
			i++;
			continue;
		}
		if ("+-*/^".includes(ch)) {
			tokens.push({ kind: "op", value: ch as "+" | "-" | "*" | "/" | "^" });
			i++;
			continue;
		}
		if (ch === "(") {
			tokens.push({ kind: "lp" });
			i++;
			continue;
		}
		if (ch === ")") {
			tokens.push({ kind: "rp" });
			i++;
			continue;
		}
		const word = /^[A-Za-z\\]+/.exec(s.slice(i))?.[0] ?? ch;
		throw new AlgebraError(
			`Unsupported symbol "${word}". Auto mode understands polynomials and rational functions in ${variable} ` +
				`(numbers, ${variable}, + − * / ^ and parentheses).`
		);
	}
	return tokens;
}

/**
 * Recursive-descent parser with implicit multiplication:
 *   expr   := term (('+'|'-') term)*
 *   term   := unary (('*'|'/')? unary)*        (juxtaposition = multiplication)
 *   unary  := ('-'|'+') unary | power
 *   power  := atom ('^' unary)?
 *   atom   := number | var | '(' expr ')'
 */
class Parser {
	private pos = 0;
	constructor(private readonly tokens: Token[]) {}

	parse(): Rational {
		if (this.tokens.length === 0) throw new AlgebraError("The function expression is empty.");
		const r = this.expr();
		if (this.pos < this.tokens.length) throw new AlgebraError("Unexpected input near the end of the expression.");
		return r;
	}

	private peek(): Token | undefined {
		return this.tokens[this.pos];
	}

	private expr(): Rational {
		let left = this.term();
		for (;;) {
			const t = this.peek();
			if (t?.kind === "op" && (t.value === "+" || t.value === "-")) {
				this.pos++;
				const right = this.term();
				left = t.value === "+" ? rAdd(left, right) : rSub(left, right);
			} else return left;
		}
	}

	private term(): Rational {
		let left = this.unary();
		for (;;) {
			const t = this.peek();
			if (t?.kind === "op" && (t.value === "*" || t.value === "/")) {
				this.pos++;
				const right = this.unary();
				left = t.value === "*" ? rMul(left, right) : rDiv(left, right);
			} else if (t && (t.kind === "num" || t.kind === "var" || t.kind === "lp")) {
				left = rMul(left, this.power());
			} else return left;
		}
	}

	private unary(): Rational {
		const t = this.peek();
		if (t?.kind === "op" && (t.value === "-" || t.value === "+")) {
			this.pos++;
			const inner = this.unary();
			return t.value === "-" ? rNeg(inner) : inner;
		}
		return this.power();
	}

	private power(): Rational {
		const base = this.atom();
		const t = this.peek();
		if (t?.kind === "op" && t.value === "^") {
			this.pos++;
			const exp = this.unary();
			if (exp.den.length !== 1 || exp.num.length !== 1) {
				throw new AlgebraError("Exponents must be constant integers in auto mode.");
			}
			const n = exp.num[0] / exp.den[0];
			if (!Number.isInteger(n)) throw new AlgebraError("Only integer exponents are supported in auto mode.");
			return rPow(base, n);
		}
		return base;
	}

	private atom(): Rational {
		const t = this.peek();
		if (!t) throw new AlgebraError("The expression ends unexpectedly.");
		this.pos++;
		if (t.kind === "num") return rConst(t.value);
		if (t.kind === "var") return rVar();
		if (t.kind === "lp") {
			const inner = this.expr();
			if (this.peek()?.kind !== "rp") throw new AlgebraError("Missing closing parenthesis.");
			this.pos++;
			return inner;
		}
		throw new AlgebraError("Unexpected operator in expression.");
	}
}

export function parseRational(src: string, variable: string): Rational {
	return new Parser(tokenize(src, variable)).parse();
}

/* ------------------------------------------------------------------ */
/* Pretty LaTeX formatting of numbers                                  */
/* ------------------------------------------------------------------ */

function gcd(a: number, b: number): number {
	a = Math.abs(a);
	b = Math.abs(b);
	while (b) [a, b] = [b, a % b];
	return a;
}

/** Find p/q (q ≤ maxDen) with p/q ≈ x. */
function asFraction(x: number, maxDen = 24, tol = 1e-7): [number, number] | null {
	for (let q = 1; q <= maxDen; q++) {
		const p = Math.round(x * q);
		if (Math.abs(p / q - x) <= tol * Math.max(1, Math.abs(x))) {
			const g = gcd(p, q) || 1;
			return [p / g, q / g];
		}
	}
	return null;
}

function fracTex(p: number, q: number): string {
	if (q === 1) return `${p}`;
	return `${p < 0 ? "-" : ""}\\frac{${Math.abs(p)}}{${q}}`;
}

/** Simplify √n for integer n into [outside, inside]. */
function simplifySqrt(n: number): [number, number] {
	let outside = 1;
	let inside = n;
	for (let k = Math.floor(Math.sqrt(n)); k > 1; k--) {
		if (inside % (k * k) === 0) {
			outside *= k;
			inside /= k * k;
			break;
		}
	}
	return [outside, inside];
}

/**
 * LaTeX for a number: integers, simple fractions, a + b√c surds from
 * quadratics, otherwise a rounded decimal.
 */
export function formatNumberTex(x: number): string {
	if (Math.abs(x) < 1e-10) return "0";
	const frac = asFraction(x);
	if (frac) return fracTex(frac[0], frac[1]);

	// ±√r with rational r = n/d
	const sq = asFraction(x * x, 24);
	if (sq && sq[0] > 0 && sq[0] < 1e6) {
		const [n, d] = sq;
		const [out, inside] = simplifySqrt(n * d);
		if (inside > 1) {
			const sign = x < 0 ? "-" : "";
			const g = gcd(out, d);
			const o = out / g;
			const den = d / g;
			const core = `${o === 1 ? "" : o}\\sqrt{${inside}}`;
			return den === 1 ? `${sign}${core}` : `${sign}\\frac{${core}}{${den}}`;
		}
	}

	const surd = surdTex(x);
	if (surd) return surd;

	// ±√(a + b√c), e.g. roots of biquadratics like x⁴ − 4x² + 1
	const inner = surdTex(x * x);
	if (inner && !inner.startsWith("\\frac") && x * x > 0) return `${x < 0 ? "-" : ""}\\sqrt{${inner}}`;

	const rounded = Number(x.toFixed(3));
	return `\\approx ${rounded}`;
}

/** a + b√c with small rationals (typical for quadratic roots), or null. */
function surdTex(x: number): string | null {
	for (const c of [2, 3, 5, 6, 7, 10, 11, 13, 14, 15, 17, 19, 21, 22, 23]) {
		const s = Math.sqrt(c);
		for (let den = 1; den <= 12; den++) {
			for (let bNum = 1; bNum <= 12; bNum++) {
				for (const sign of [1, -1]) {
					const rest = x - (sign * bNum * s) / den;
					const a = asFraction(rest, 12, 1e-9);
					if (a && a[0] !== 0 && den % a[1] === 0) {
						const aNum = (a[0] * den) / a[1];
						const g = gcd(gcd(aNum, bNum), den);
						const A = aNum / g;
						const B = bNum / g;
						const D = den / g;
						const surd = `${B === 1 ? "" : B}\\sqrt{${c}}`;
						const numer = `${A} ${sign > 0 ? "+" : "-"} ${surd}`;
						return D === 1 ? numer : `\\frac{${numer}}{${D}}`;
					}
				}
			}
		}
	}
	return null;
}
