/**
 * Auto mode: build a sign chart / variation table directly from a
 * polynomial or rational function such as `f(x) = 3x^5 - 20x^3`.
 */

import {
	AlgebraError,
	Rational,
	dedupe,
	degree,
	formatNumberTex,
	isZero,
	parseRational,
	rDerivative,
	rEvaluate,
	realRoots,
	sameNumber,
	trim,
	vanishesAt,
} from "./algebra";
import { ChartModel, ChartPoint, ChartRow, SignChartSyntaxError } from "./model";

type ShowItem = { kind: "sign"; order: number } | { kind: "variation" } | { kind: "concavity" };

export interface AutoOptions {
	/** true: Maks/Min + inflection badges; false: none; undefined: inflection badges only when concavity is shown. */
	labels?: boolean;
	/** Label of the generated concavity row. */
	concavityLabel: string;
}

const CONCAVITY_WORDS = [
	"conc", "concavity", "convexity", "curvature", "bükeylik", "bukeylik", "konkavlık", "konkavlik",
	"konvekslik", "eğrilik", "egrilik", "konveks", "konkav", "convex", "concave",
];

interface FunctionHeader {
	name: string;
	variable: string;
	body: string;
}

/** Accepts "f(x) = …", "y = …", or a bare expression. */
export function splitHeader(expression: string, fallbackVar: string): FunctionHeader {
	const fn = /^\s*([A-Za-z][A-Za-z0-9_]*)\s*\(\s*([A-Za-z])\s*\)\s*=\s*(.+)$/.exec(expression);
	if (fn) return { name: fn[1], variable: fn[2], body: fn[3] };
	const y = /^\s*([A-Za-z])\s*=\s*(.+)$/.exec(expression);
	if (y) return { name: y[1], variable: fallbackVar, body: y[2] };
	return { name: "f", variable: fallbackVar, body: expression };
}

function parseShow(items: string[] | undefined): ShowItem[] {
	if (!items || items.length === 0) return [{ kind: "sign", order: 1 }, { kind: "variation" }];
	return items.map((raw) => {
		const t = raw.trim().toLowerCase().replace(/\s+/g, "");
		if (["var", "variation", "değişim", "degisim", "table", "tablo", "behaviour", "behavior"].includes(t)) {
			return { kind: "variation" } as ShowItem;
		}
		if (CONCAVITY_WORDS.includes(t)) return { kind: "concavity" } as ShowItem;
		const m = /^[a-z]*('*|′*|″)(\(.*\))?$/.exec(t);
		if (!m) throw new SignChartSyntaxError(`Unknown "show" item "${raw}". Use f, f', f'', conc or var.`);
		const marks = m[1];
		const order = marks === "″" ? 2 : marks.length;
		if (order > 2) throw new SignChartSyntaxError(`"show" supports up to the second derivative (f'').`);
		return { kind: "sign", order } as ShowItem;
	});
}

function signAt(f: Rational, x: number): -1 | 0 | 1 {
	const v = rEvaluate(f, x);
	if (!Number.isFinite(v) || Math.abs(v) < 1e-14) return 0;
	return v > 0 ? 1 : -1;
}

function testPoints(points: number[]): number[] {
	if (points.length === 0) return [0];
	const out: number[] = [points[0] - 1];
	for (let i = 0; i < points.length - 1; i++) out.push((points[i] + points[i + 1]) / 2);
	out.push(points[points.length - 1] + 1);
	return out;
}

function zerosOf(f: Rational, poles: number[]): number[] {
	if (isZero(f.num)) return [];
	return realRoots(f.num).filter((r) => !poles.some((p) => sameNumber(p, r)));
}

function texWrap(tex: string): string {
	return `$${tex}$`;
}

function limitTex(sign: number): string {
	return sign > 0 ? "+\\infty" : "-\\infty";
}

/** LaTeX for f evaluated at x (finite points of the domain). */
function valueTex(f: Rational, x: number): string {
	return formatNumberTex(rEvaluate(f, x));
}

/** One-sided limit near a point excluded from the domain. */
function sideLimitTex(f: Rational, x: number, side: -1 | 1): string {
	const numVanishes = vanishesAt(f.num, x, 1e-7);
	const h = 1e-6 * Math.max(1, Math.abs(x));
	if (numVanishes) {
		// Removable discontinuity (hole): estimate the finite limit.
		const v = rEvaluate(f, x + side * h);
		return formatNumberTex(Number(v.toPrecision(6)));
	}
	return limitTex(Math.sign(rEvaluate(f, x + side * h)));
}

/** Limit at ±∞ from degrees and leading coefficients. */
function infinityLimitTex(f: Rational, side: -1 | 1): string {
	const num = trim(f.num);
	const den = trim(f.den);
	const p = degree(num);
	const q = degree(den);
	if (p === -Infinity) return "0";
	const lead = num[num.length - 1] / den[den.length - 1];
	if (p < q) return "0";
	if (p === q) return formatNumberTex(lead);
	const parity = (p - q) % 2 === 0 ? 1 : side;
	return limitTex(Math.sign(lead) * parity);
}

function arrowFor(sign: number): string {
	if (sign > 0) return "up";
	if (sign < 0) return "down";
	return "const";
}

function primeLabel(name: string, variable: string, order: number): string {
	return texWrap(`${name}${"'".repeat(order)}(${variable})`);
}

/** Turn the user's expression into a readable LaTeX caption. */
function captionTex(name: string, variable: string, body: string): string {
	const tex = body
		.replace(/\*\*/g, "^")
		.replace(/\*/g, " \\cdot ")
		.replace(/\^\(([^()]*)\)/g, "^{$1}")
		.replace(/\^(-?\d+(?:\.\d+)?)/g, "^{$1}");
	return `${name}(${variable}) = ${tex}`;
}

export function buildAutoModel(
	expression: string,
	fallbackVar: string,
	show: string[] | undefined,
	options: AutoOptions = { concavityLabel: "Concavity" }
): ChartModel {
	const header = splitHeader(expression, fallbackVar);
	let f: Rational;
	try {
		f = parseRational(header.body, header.variable);
	} catch (e) {
		if (e instanceof AlgebraError) throw new SignChartSyntaxError(e.message);
		throw e;
	}

	const items = parseShow(show);
	const showsConcavity = items.some((i) => i.kind === "concavity" || (i.kind === "sign" && i.order === 2));
	const derivs: Rational[] = [f];
	const maxOrder = Math.max(
		1,
		...items.map((i) => (i.kind === "sign" ? i.order : i.kind === "concavity" ? 2 : showsConcavity ? 2 : 1))
	);
	for (let k = 1; k <= maxOrder; k++) derivs.push(rDerivative(derivs[k - 1]));

	const poles = dedupe(realRoots(f.den).sort((a, b) => a - b));

	// Collect every x where some displayed row changes or vanishes.
	let xs: number[] = [...poles];
	for (const item of items) {
		if (item.kind === "sign") xs.push(...zerosOf(derivs[item.order], poles));
		else if (item.kind === "concavity") xs.push(...zerosOf(derivs[2], poles));
		else {
			xs.push(...zerosOf(derivs[1], poles));
			if (showsConcavity) xs.push(...zerosOf(derivs[2], poles));
		}
	}
	xs = dedupe(xs.sort((a, b) => a - b));

	const isPole = xs.map((x) => poles.some((p) => sameNumber(p, x)));
	const tests = testPoints(xs);
	const total = 2 * xs.length + 3;

	const slopeSigns = tests.map((t) => (isZero(derivs[1].num) ? 0 : signAt(derivs[1], t)));
	const bendSigns = derivs.length > 2 ? tests.map((t) => (isZero(derivs[2].num) ? 0 : signAt(derivs[2], t))) : null;

	const points: ChartPoint[] = xs.map((x, k) => {
		const point: ChartPoint = { label: texWrap(formatNumberTex(x)), kind: isPole[k] ? "undefined" : "normal" };
		if (isPole[k]) return point;
		const [l, r] = [slopeSigns[k], slopeSigns[k + 1]];
		if (l > 0 && r < 0) point.extremum = "max";
		else if (l < 0 && r > 0) point.extremum = "min";
		if (bendSigns) {
			const [bl, br] = [bendSigns[k], bendSigns[k + 1]];
			if (bl !== 0 && br !== 0 && bl !== br) point.inflection = true;
		}
		return point;
	});

	const rows: ChartRow[] = items.map((item) => {
		const cells = new Array<string>(total).fill("");
		const doubleZeros = new Set<number>();

		if (item.kind === "sign") {
			const g = derivs[item.order];
			const intervalSigns = tests.map((t) => signAt(g, t));
			intervalSigns.forEach((s, k) => (cells[1 + 2 * k] = s > 0 ? "+" : s < 0 ? "-" : "0"));
			xs.forEach((x, k) => {
				const col = 2 + 2 * k;
				if (isPole[k]) cells[col] = "||";
				else if (vanishesAt(g.num, x, 1e-7)) {
					cells[col] = "0";
					const left = intervalSigns[k];
					const right = intervalSigns[k + 1];
					if (left !== 0 && left === right) doubleZeros.add(col);
				}
			});
			return { label: primeLabel(header.name, header.variable, item.order), kind: "sign", cells, doubleZeros };
		}

		if (item.kind === "concavity") {
			const bends = bendSigns ?? [];
			bends.forEach((s, k) => (cells[1 + 2 * k] = s > 0 ? "convex" : s < 0 ? "concave" : ""));
			xs.forEach((_, k) => {
				if (isPole[k]) cells[2 + 2 * k] = "||";
			});
			return { label: options.concavityLabel, kind: "concavity", cells, doubleZeros };
		}

		slopeSigns.forEach((s, k) => {
			const bend = showsConcavity && bendSigns ? bendSigns[k] : 0;
			const curve = s !== 0 && bend > 0 ? " convex" : s !== 0 && bend < 0 ? " concave" : "";
			cells[1 + 2 * k] = arrowFor(s) + curve;
		});
		xs.forEach((x, k) => {
			const col = 2 + 2 * k;
			if (isPole[k]) {
				cells[col] = `${texWrap(sideLimitTex(f, x, -1))} || ${texWrap(sideLimitTex(f, x, 1))}`;
			} else {
				cells[col] = texWrap(valueTex(f, x));
			}
		});
		cells[0] = texWrap(infinityLimitTex(f, -1));
		cells[total - 1] = texWrap(infinityLimitTex(f, 1));
		return { label: primeLabel(header.name, header.variable, 0), kind: "variation", cells, doubleZeros };
	});

	return {
		variable: header.variable,
		points,
		rows,
		caption: captionTex(header.name, header.variable, header.body),
		generated: true,
		badges: {
			inflection: options.labels ?? showsConcavity,
			extrema: options.labels ?? false,
		},
	};
}
