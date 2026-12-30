/**
 * Chart model + parser for the `sign-chart` DSL.
 *
 * A chart with n points (roots) has 2n + 3 columns after the label column:
 *
 *   -∞ | I0 | p1 | I1 | ... | pn | In | +∞
 *
 * A row may give its cells in three forms:
 *   n + 1 cells   → intervals only (points are filled automatically)
 *   2n + 1 cells  → intervals and points
 *   2n + 3 cells  → including the -∞ / +∞ end columns (limits)
 */

export type PointKind = "normal" | "double" | "undefined";

export interface ChartPoint {
	/** Label shown in the x row (plain text or $LaTeX$). */
	label: string;
	kind: PointKind;
	/** Inflection point (büküm noktası): concavity changes here. */
	inflection?: boolean;
	/** Local extremum, used for automatic "Maks"/"Min" badges. */
	extremum?: "max" | "min";
}

export type RowKind = "sign" | "variation" | "concavity";

export interface ChartRow {
	label: string;
	kind: RowKind;
	/** Always 2n + 3 cells: [-∞, I0, p1, I1, ..., pn, In, +∞]. */
	cells: string[];
	/** Cells (by column index) that should be drawn as a "double zero" (no sign change). */
	doubleZeros?: Set<number>;
	/** Where the row came from in the source, for click-to-edit. Absent for generated rows. */
	source?: RowSource;
}

export type RowForm = "intervals" | "full" | "ends";

export interface RowSource {
	/** 0-based line index inside the code block. */
	line: number;
	rawLabel: string;
	tokens: string[];
	form: RowForm;
}

export interface ChartModel {
	variable: string;
	points: ChartPoint[];
	rows: ChartRow[];
	/** LaTeX caption shown above the table (auto mode). */
	caption?: string;
	/** True when the rows were computed (auto mode) and are not editable by clicking. */
	generated: boolean;
	/** Whether to draw inflection / extremum badges. */
	badges?: { inflection: boolean; extrema: boolean };
}

export class SignChartSyntaxError extends Error {
	constructor(message: string, readonly line?: number) {
		super(message);
		this.name = "SignChartSyntaxError";
	}
}

/* ------------------------------------------------------------------ */
/* Lexical helpers                                                     */
/* ------------------------------------------------------------------ */

/** Split on commas that are not inside $…$, (), [] or {}. */
export function smartSplit(input: string, sep = ","): string[] {
	const parts: string[] = [];
	let depth = 0;
	let inMath = false;
	let current = "";
	for (let i = 0; i < input.length; i++) {
		const ch = input[i];
		if (ch === "\\" && i + 1 < input.length) {
			current += ch + input[i + 1];
			i++;
			continue;
		}
		if (ch === "$") inMath = !inMath;
		else if (!inMath && "([{".includes(ch)) depth++;
		else if (!inMath && ")]}".includes(ch)) depth = Math.max(0, depth - 1);
		if (ch === sep && depth === 0 && !inMath) {
			parts.push(current.trim());
			current = "";
		} else current += ch;
	}
	parts.push(current.trim());
	return parts;
}

/** Split "label: rest" at the first colon outside $…$ and brackets. */
function splitKeyValue(line: string): [string, string] | null {
	let depth = 0;
	let inMath = false;
	for (let i = 0; i < line.length; i++) {
		const ch = line[i];
		if (ch === "$") inMath = !inMath;
		else if (!inMath && "([{".includes(ch)) depth++;
		else if (!inMath && ")]}".includes(ch)) depth = Math.max(0, depth - 1);
		else if (ch === ":" && depth === 0 && !inMath) return [line.slice(0, i).trim(), line.slice(i + 1).trim()];
	}
	return null;
}

const ROOT_KEYS = new Set(["roots", "root", "x", "kökler", "kokler", "points", "noktalar"]);
const OPTION_KEYS = new Set(["auto", "show", "var", "variable", "değişken", "degisken", "labels", "etiketler"]);

/* ------------------------------------------------------------------ */
/* Cell vocabulary                                                     */
/* ------------------------------------------------------------------ */

export type Arrow = "up" | "down" | "const";

const ARROW_WORDS: Record<string, Arrow> = {
	up: "up", inc: "up", increasing: "up", artan: "up", "↗": "up", "/": "up",
	down: "down", dec: "down", decreasing: "down", azalan: "down", "↘": "down", "\\": "down",
	const: "const", constant: "const", sabit: "const", "→": "const", "-->": "const",
};

export type Curve = "convex" | "concave";

const CURVE_WORDS: Record<string, Curve> = {
	convex: "convex", konveks: "convex", cup: "convex", "∪": "convex",
	concave: "concave", konkav: "concave", cap: "concave", "∩": "concave",
};

export interface ArrowSpec {
	dir: Arrow;
	/** Curvature of the arrow (curved arrows), or null for a straight arrow. */
	curve: Curve | null;
}

/**
 * Parse a variation cell: "up", "↗", or a curved arrow combining a direction
 * and a curvature in any order, e.g. "up convex", "artan-konkav", "↗∪", "down cap".
 */
export function arrowSpecOf(cell: string): ArrowSpec | null {
	const t = cell.trim().toLowerCase();
	if (!t) return null;
	const straight = ARROW_WORDS[t];
	if (straight) return { dir: straight, curve: null };
	const parts = t
		.replace(/([↗↘→∪∩])/g, " $1 ")
		.split(/[\s_+,-]+/)
		.filter(Boolean);
	if (parts.length !== 2) return null;
	for (const [a, b] of [parts, [parts[1], parts[0]]]) {
		const dir = ARROW_WORDS[a];
		const curve = CURVE_WORDS[b];
		if (dir && curve) return { dir, curve: dir === "const" ? null : curve };
	}
	return null;
}

export function arrowOf(cell: string): Arrow | null {
	return arrowSpecOf(cell)?.dir ?? null;
}

/** Concavity cell: ∪ / convex / konveks, ∩ / concave / konkav. */
export function curveOf(cell: string): Curve | null {
	return CURVE_WORDS[cell.trim().toLowerCase()] ?? null;
}

export function isUndefinedCell(cell: string): boolean {
	const c = cell.trim().toLowerCase();
	return c === "||" || c === "undefined" || c === "tanımsız" || c === "tanimsiz" || c === "∄";
}

export type SignValue = "+" | "-" | "0";

export function signOf(cell: string): SignValue | null {
	const c = cell.trim();
	if (c === "+") return "+";
	if (c === "-" || c === "−" || c === "–") return "-";
	if (c === "0") return "0";
	return null;
}

/* ------------------------------------------------------------------ */
/* Root parsing                                                        */
/* ------------------------------------------------------------------ */

function parsePoint(token: string, line: number): ChartPoint {
	const m = /^(.*?)\s*\[\s*([^\]]+)\s*\]\s*$/.exec(token);
	if (!m) {
		if (!token) throw new SignChartSyntaxError("Empty root in the roots list.", line);
		return { label: token, kind: "normal" };
	}
	const label = m[1].trim();
	if (!label) throw new SignChartSyntaxError(`Root modifier [${m[2]}] has no root value before it.`, line);
	const point: ChartPoint = { label, kind: "normal" };
	for (const raw of m[2].split(",")) {
		const mod = raw.trim().toLowerCase();
		if (!mod) continue;
		if (["double", "çift", "cift", "2", "even", "çift katlı"].includes(mod)) point.kind = "double";
		else if (["undefined", "tanımsız", "tanimsiz", "pole", "||", "u"].includes(mod)) point.kind = "undefined";
		else if (["single", "simple", "tek"].includes(mod)) point.kind = "normal";
		else if (["inflection", "infl", "büküm", "bukum", "bn", "b.n.", "dönüm", "donum"].includes(mod)) point.inflection = true;
		else if (["max", "maks", "maksimum", "maximum"].includes(mod)) point.extremum = "max";
		else if (["min", "minimum"].includes(mod)) point.extremum = "min";
		else {
			throw new SignChartSyntaxError(
				`Unknown root modifier [${raw.trim()}]. Use [double], [undefined], [inflection], [max] or [min].`,
				line
			);
		}
	}
	return point;
}

/* ------------------------------------------------------------------ */
/* Row normalisation                                                   */
/* ------------------------------------------------------------------ */

export function detectRowKind(tokens: string[]): RowKind {
	if (tokens.some((t) => arrowOf(t) !== null)) return "variation";
	if (tokens.some((t) => curveOf(t) !== null)) return "concavity";
	return "sign";
}

export function expandRow(
	tokens: string[],
	points: ChartPoint[],
	kind: RowKind,
	line: number,
	label: string
): { cells: string[]; form: RowForm } {
	const n = points.length;
	const total = 2 * n + 3;
	if (tokens.length === n + 1 && n > 0) {
		const cells = new Array<string>(total).fill("");
		tokens.forEach((t, k) => (cells[1 + 2 * k] = t));
		points.forEach((p, k) => {
			const col = 2 + 2 * k;
			if (p.kind === "undefined") cells[col] = "||";
			else if (kind === "sign") cells[col] = "0";
		});
		return { cells, form: "intervals" };
	}
	if (tokens.length === 2 * n + 1) {
		return { cells: ["", ...tokens, ""], form: "full" };
	}
	if (tokens.length === total) {
		return { cells: tokens.slice(), form: "ends" };
	}
	const options =
		n > 0
			? `${n + 1} (one per interval), ${2 * n + 1} (intervals and roots) or ${total} (with ±∞ ends)`
			: `1 or 3`;
	throw new SignChartSyntaxError(
		`Row "${label}" has ${tokens.length} cell${tokens.length === 1 ? "" : "s"}, but with ${n} root${n === 1 ? "" : "s"} it needs ${options}.`,
		line
	);
}

/** Map a column index (0 … 2n+2) back to a token index for a given row form. */
export function columnToToken(col: number, form: RowForm, n: number): number | null {
	if (form === "ends") return col;
	if (form === "full") return col >= 1 && col <= 2 * n + 1 ? col - 1 : null;
	// intervals: only odd columns (intervals)
	if (col % 2 === 1) return (col - 1) / 2;
	return null;
}

/* ------------------------------------------------------------------ */
/* Main parser                                                         */
/* ------------------------------------------------------------------ */

export interface ParsedBlock {
	kind: "manual" | "auto";
	variable: string;
	/** Auto mode only. */
	expression?: string;
	show?: string[];
	/** Auto mode: "on" / "off" for Maks/Min + inflection badges; undefined = default. */
	labels?: boolean;
	/** Manual mode only. */
	model?: ChartModel;
}

export function parseBlock(source: string): ParsedBlock {
	const lines = source.split(/\r?\n/);
	let variable = "x";
	let autoExpr: string | undefined;
	let show: string[] | undefined;
	let labels: boolean | undefined;
	let points: ChartPoint[] | null = null;
	const pendingRows: { label: string; rawLabel: string; tokens: string[]; line: number }[] = [];

	lines.forEach((rawLine, idx) => {
		const line = rawLine.trim();
		if (!line || line.startsWith("#") || line.startsWith("//") || line.startsWith("%")) return;
		const kv = splitKeyValue(line);
		if (!kv) {
			throw new SignChartSyntaxError(
				`Line "${line}" is missing a "label:" prefix (e.g. "f(x): +, -, +").`,
				idx
			);
		}
		const [key, value] = kv;
		const lower = key.toLowerCase();

		if (OPTION_KEYS.has(lower)) {
			if (lower === "auto") autoExpr = value;
			else if (lower === "show") show = smartSplit(value).filter(Boolean);
			else if (lower === "labels" || lower === "etiketler") {
				const v = value.trim().toLowerCase();
				if (["on", "true", "yes", "evet", "açık", "acik", "1"].includes(v)) labels = true;
				else if (["off", "false", "no", "hayır", "hayir", "kapalı", "kapali", "0"].includes(v)) labels = false;
				else throw new SignChartSyntaxError(`"labels:" must be on or off.`, idx);
			}
			else variable = value || "x";
			return;
		}
		if (ROOT_KEYS.has(lower) && points === null) {
			points = value === "" ? [] : smartSplit(value).map((t) => parsePoint(t, idx));
			return;
		}
		if (!key) throw new SignChartSyntaxError(`Row label is empty before ":".`, idx);
		pendingRows.push({ label: key, rawLabel: rawLine.slice(0, rawLine.indexOf(":")).trim(), tokens: smartSplit(value), line: idx });
	});

	if (autoExpr !== undefined) {
		if (!autoExpr) throw new SignChartSyntaxError(`"auto:" needs a function, e.g. "auto: f(x) = x^3 - 3x".`);
		return { kind: "auto", variable, expression: autoExpr, show, labels };
	}

	if (points === null) {
		throw new SignChartSyntaxError(`Missing a "roots:" line (e.g. "roots: -2, 0 [double], 2 [undefined]").`);
	}
	const pts: ChartPoint[] = points;
	if (pendingRows.length === 0) {
		throw new SignChartSyntaxError(`Add at least one row after "roots:", e.g. "f(x): +, 0, -".`);
	}

	const rows: ChartRow[] = pendingRows.map((r) => {
		const kind = detectRowKind(r.tokens);
		const { cells, form } = expandRow(r.tokens, pts, kind, r.line, r.label);
		const doubleZeros = new Set<number>();
		pts.forEach((p, k) => {
			const col = 2 + 2 * k;
			if (p.kind === "double" && signOf(cells[col]) === "0") doubleZeros.add(col);
		});
		return {
			label: r.label,
			kind,
			cells,
			doubleZeros,
			source: { line: r.line, rawLabel: r.rawLabel, tokens: r.tokens, form },
		};
	});

	return {
		kind: "manual",
		variable,
		model: { variable, points: pts, rows, generated: false, badges: { inflection: true, extrema: true } },
	};
}
