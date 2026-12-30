import { finishRenderMath, loadMathJax, renderMath } from "obsidian";
import {
	Arrow,
	ChartModel,
	ChartPoint,
	ChartRow,
	Curve,
	arrowOf,
	arrowSpecOf,
	columnToToken,
	curveOf,
	isUndefinedCell,
	signOf,
} from "./model";

export interface ChartStrings {
	inflection: string;
	max: string;
	min: string;
	convex: string;
	concave: string;
}

export const STRINGS: Record<"tr" | "en", ChartStrings & { concavityRow: string }> = {
	tr: { inflection: "Büküm N.", max: "Maks", min: "Min", convex: "konveks", concave: "konkav", concavityRow: "Bükeylik" },
	en: { inflection: "Inflection", max: "Max", min: "Min", convex: "convex", concave: "concave", concavityRow: "Concavity" },
};

export interface RenderOptions {
	colorSigns: boolean;
	lineStyle: "dashed" | "solid";
	strings: ChartStrings;
	/** Whether a source token can be toggled by clicking. */
	canToggle?: (token: string) => boolean;
	/** Called when an editable cell is clicked. Omit to disable click-to-edit. */
	onCellClick?: (row: ChartRow, column: number) => void;
}

const SVG_NS = "http://www.w3.org/2000/svg";
let arrowCounter = 0;

/* ------------------------------------------------------------------ */
/* Text + math                                                         */
/* ------------------------------------------------------------------ */

const NUMERIC = /^([+\-−]?)\s*(\d+(?:[.,]\d+)?)(?:\s*\/\s*(\d+(?:[.,]\d+)?))?$/;
const FUNCTION_LABEL = /^[A-Za-z]{1,3}('{0,3})\s*\(\s*[A-Za-z]\s*\)$/;
const INFINITY = /^([+\-−]?)\s*(∞|inf|infty|infinity|sonsuz)$/i;

/** Convert simple plain-text tokens into LaTeX so they match the rendered math around them. */
export function autoTex(text: string): string | null {
	const t = text.trim();
	const num = NUMERIC.exec(t);
	if (num) {
		const sign = num[1] === "−" ? "-" : num[1];
		if (num[3]) return `${sign}\\frac{${num[2]}}{${num[3]}}`;
		return `${sign}${num[2]}`;
	}
	const inf = INFINITY.exec(t);
	if (inf) return `${inf[1] === "−" ? "-" : inf[1]}\\infty`;
	if (FUNCTION_LABEL.test(t)) return t.replace(/\s+/g, "");
	if (/^[A-Za-z]$/.test(t)) return t;
	return null;
}

function mathEl(tex: string): HTMLElement {
	const wrap = activeDocument.createElement("span");
	wrap.className = "sc-math";
	try {
		wrap.appendChild(renderMath(tex, false));
	} catch {
		wrap.textContent = tex;
	}
	return wrap;
}

/** Render text that may contain $…$ math segments. */
export function renderRich(parent: HTMLElement, text: string): void {
	const trimmed = text.trim();
	if (!trimmed) return;
	if (!trimmed.includes("$")) {
		const tex = autoTex(trimmed);
		if (tex !== null) parent.appendChild(mathEl(tex));
		else parent.appendChild(activeDocument.createTextNode(trimmed));
		return;
	}
	const re = /\$([^$]+)\$/g;
	let last = 0;
	let m: RegExpExecArray | null;
	while ((m = re.exec(trimmed)) !== null) {
		if (m.index > last) parent.appendChild(activeDocument.createTextNode(trimmed.slice(last, m.index)));
		parent.appendChild(mathEl(m[1]));
		last = m.index + m[0].length;
	}
	if (last < trimmed.length) parent.appendChild(activeDocument.createTextNode(trimmed.slice(last)));
}

/* ------------------------------------------------------------------ */
/* Cells                                                               */
/* ------------------------------------------------------------------ */

function div(cls: string, parent?: HTMLElement): HTMLDivElement {
	const el = activeDocument.createElement("div");
	el.className = cls;
	if (parent) parent.appendChild(el);
	return el;
}

function span(cls: string, text: string, parent: HTMLElement): HTMLSpanElement {
	const el = activeDocument.createElement("span");
	el.className = cls;
	el.textContent = text;
	parent.appendChild(el);
	return el;
}

function arrowSvg(arrow: Arrow): SVGSVGElement {
	const id = `sc-arrowhead-${++arrowCounter}`;
	const svg = activeDocument.createElementNS(SVG_NS, "svg");
	svg.setAttribute("class", `sc-arrow sc-arrow-${arrow}`);
	svg.setAttribute("aria-label", arrow === "up" ? "increasing" : arrow === "down" ? "decreasing" : "constant");
	svg.setAttribute("role", "img");

	const defs = activeDocument.createElementNS(SVG_NS, "defs");
	const marker = activeDocument.createElementNS(SVG_NS, "marker");
	marker.setAttribute("id", id);
	marker.setAttribute("viewBox", "0 0 10 10");
	marker.setAttribute("refX", "8");
	marker.setAttribute("refY", "5");
	marker.setAttribute("markerWidth", "5");
	marker.setAttribute("markerHeight", "5");
	marker.setAttribute("orient", "auto");
	const head = activeDocument.createElementNS(SVG_NS, "path");
	head.setAttribute("d", "M 0 0 L 10 5 L 0 10 z");
	head.setAttribute("fill", "currentColor");
	marker.appendChild(head);
	defs.appendChild(marker);
	svg.appendChild(defs);

	const [y1, y2] = arrow === "up" ? ["80%", "20%"] : arrow === "down" ? ["20%", "80%"] : ["50%", "50%"];
	const line = activeDocument.createElementNS(SVG_NS, "line");
	line.setAttribute("x1", "12%");
	line.setAttribute("x2", "88%");
	line.setAttribute("y1", y1);
	line.setAttribute("y2", y2);
	line.setAttribute("stroke", "currentColor");
	line.setAttribute("stroke-width", "1.6");
	line.setAttribute("stroke-linecap", "round");
	line.setAttribute("marker-end", `url(#${id})`);
	svg.appendChild(line);
	return svg;
}

function svgEl<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string>): SVGElementTagNameMap[K] {
	const el = activeDocument.createElementNS(SVG_NS, tag);
	for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
	return el;
}

/** Curved arrow: the bend shows convexity (∪) or concavity (∩) while rising or falling. */
function curvedArrowSvg(dir: "up" | "down", curve: Curve): SVGSVGElement {
	const id = `sc-arrowhead-${++arrowCounter}`;
	const svg = svgEl("svg", {
		class: `sc-arrow sc-arrow-${dir} sc-arrow-curved sc-${curve}`,
		viewBox: "0 0 60 44",
		preserveAspectRatio: "xMidYMid meet",
		role: "img",
		"aria-label": `${dir === "up" ? "increasing" : "decreasing"}, ${curve}`,
	});
	const defs = svgEl("defs", {});
	const marker = svgEl("marker", {
		id,
		viewBox: "0 0 10 10",
		refX: "8",
		refY: "5",
		markerWidth: "7",
		markerHeight: "7",
		markerUnits: "userSpaceOnUse",
		orient: "auto",
	});
	marker.appendChild(svgEl("path", { d: "M 0 0 L 10 5 L 0 10 z", fill: "currentColor" }));
	defs.appendChild(marker);
	svg.appendChild(defs);

	// Quadratic Bézier: the control point decides the bend.
	const [start, end] = dir === "up" ? ["6 38", "54 6"] : ["6 6", "54 38"];
	let control: string;
	if (dir === "up") control = curve === "convex" ? "44 38" : "16 6";
	else control = curve === "convex" ? "16 38" : "44 6";
	svg.appendChild(
		svgEl("path", {
			d: `M ${start} Q ${control} ${end}`,
			fill: "none",
			stroke: "currentColor",
			"stroke-width": "1.8",
			"stroke-linecap": "round",
			"marker-end": `url(#${id})`,
		})
	);
	return svg;
}

/** ∪ (convex) or ∩ (concave) symbol for the concavity row. */
function curveSymbolSvg(curve: Curve): SVGSVGElement {
	const svg = svgEl("svg", {
		class: `sc-curve sc-${curve}`,
		viewBox: "0 0 40 22",
		role: "img",
		"aria-label": curve,
	});
	const d = curve === "convex" ? "M 4 3 Q 20 34 36 3" : "M 4 19 Q 20 -12 36 19";
	svg.appendChild(svgEl("path", { d, fill: "none", stroke: "currentColor", "stroke-width": "2.2", "stroke-linecap": "round" }));
	return svg;
}

type VPos = "top" | "middle" | "bottom";

/** Vertical placement of a value in a variation row, based on the neighbouring arrows. */
function placement(left: Arrow | null, right: Arrow | null): VPos {
	let score = 0;
	if (left === "up") score++;
	if (left === "down") score--;
	if (right === "down") score++;
	if (right === "up") score--;
	return score > 0 ? "top" : score < 0 ? "bottom" : "middle";
}

function renderSignCell(cell: HTMLElement, value: string, isPoint: boolean, doubleZero: boolean): void {
	const sign = signOf(value);
	if (sign === "+") span("sc-sign sc-pos", "+", cell);
	else if (sign === "-") span("sc-sign sc-neg", "−", cell);
	else if (sign === "0") span(`sc-zero${doubleZero ? " sc-zero-double" : ""}`, "0", cell);
	else if (isUndefinedCell(value)) {
		if (!isPoint) span("sc-undefined-text", "∄", cell);
		else div("sc-dbar", cell);
	} else {
		const wrap = span("sc-text", "", cell);
		renderRich(wrap, value);
	}
}

function renderValue(parent: HTMLElement, text: string, pos: VPos, badges: string[] = []): void {
	const box = div(`sc-value sc-pos-${pos}`, parent);
	const addBadges = (): void => badges.forEach((b) => span("sc-badge", b, box));
	if (pos === "bottom") addBadges();
	if (text.trim()) renderRich(span("sc-text", "", box), text);
	if (pos !== "bottom") addBadges();
}

function pointBadges(point: ChartPoint | null, model: ChartModel, strings: ChartStrings, hasConcavityRow: boolean): string[] {
	if (!point || !model.badges) return [];
	const out: string[] = [];
	if (model.badges.extrema && point.extremum) out.push(point.extremum === "max" ? strings.max : strings.min);
	if (model.badges.inflection && point.inflection && !hasConcavityRow) out.push(strings.inflection);
	return out;
}

/* ------------------------------------------------------------------ */
/* Chart                                                               */
/* ------------------------------------------------------------------ */

export async function renderChart(container: HTMLElement, model: ChartModel, options: RenderOptions): Promise<void> {
	await loadMathJax();

	const n = model.points.length;
	const dataCols = 2 * n + 3;
	const hasConcavityRow = model.rows.some((r) => r.kind === "concavity");

	const root = div(
		`sign-chart${options.colorSigns ? " sc-colored" : ""} sc-lines-${options.lineStyle}`,
		container
	);

	if (model.caption) {
		const cap = div("sc-caption", root);
		cap.appendChild(mathEl(model.caption));
	}

	const scroll = div("sc-scroll", root);
	const grid = div("sc-grid", scroll);
	const templates: string[] = ["max-content"];
	for (let c = 0; c < dataCols; c++) {
		if (c === 0 || c === dataCols - 1) templates.push("minmax(2.8em, max-content)");
		else if (c % 2 === 1) templates.push("minmax(3.6em, 1fr)");
		else templates.push("minmax(2.4em, max-content)");
	}
	grid.style.gridTemplateColumns = templates.join(" ");
	grid.setAttribute("role", "table");

	const place = (el: HTMLElement, row: number, col: number): void => {
		el.style.gridRow = String(row + 1);
		el.style.gridColumn = String(col + 1);
	};

	/* Header (x row) */
	const xLabel = div("sc-cell sc-head sc-label", grid);
	xLabel.appendChild(mathEl(model.variable));
	place(xLabel, 0, 0);
	for (let c = 0; c < dataCols; c++) {
		const cell = div("sc-cell sc-head", grid);
		place(cell, 0, c + 1);
		if (c === 0) cell.appendChild(mathEl("-\\infty"));
		else if (c === dataCols - 1) cell.appendChild(mathEl("+\\infty"));
		else if (c % 2 === 0) {
			const p = model.points[c / 2 - 1];
			cell.classList.add("sc-point");
			renderRich(span("sc-text", "", cell), p.label);
		}
	}

	/* Body rows */
	model.rows.forEach((row, r) => {
		const gridRow = r + 1;
		const isLast = r === model.rows.length - 1;
		const rowCls = `sc-row-${row.kind}${isLast ? " sc-last" : ""}`;

		const label = div(`sc-cell sc-label ${rowCls}`, grid);
		renderRich(label, row.label);
		place(label, gridRow, 0);

		const arrows: (Arrow | null)[] = row.cells.map((c) => arrowOf(c));

		for (let c = 0; c < dataCols; c++) {
			const value = row.cells[c] ?? "";
			const isEnd = c === 0 || c === dataCols - 1;
			const isPoint = !isEnd && c % 2 === 0;
			const point = isPoint ? model.points[c / 2 - 1] : null;
			const cell = div(
				`sc-cell ${rowCls} ${isEnd ? "sc-end" : isPoint ? "sc-point" : "sc-interval"}`,
				grid
			);
			place(cell, gridRow, c + 1);

			if (row.kind === "concavity") {
				const curve = curveOf(value);
				if (isPoint && isUndefinedCell(value)) {
					if (point?.kind !== "undefined") div("sc-dbar", cell);
				} else if (!isPoint && !isEnd && curve) {
					const wrap = div(`sc-curve-cell sc-${curve}`, cell);
					wrap.appendChild(curveSymbolSvg(curve));
					span("sc-curve-word", curve === "convex" ? options.strings.convex : options.strings.concave, wrap);
				} else if (value.trim()) {
					renderRich(span("sc-text", "", cell), value);
				} else if (isPoint && point?.inflection && model.badges?.inflection) {
					span("sc-badge", options.strings.inflection, cell);
				}
			} else if (row.kind === "sign") {
				if (isPoint && point?.kind === "undefined" && isUndefinedCell(value)) {
					// The column's double line already shows it.
				} else if (isEnd) {
					if (value.trim()) renderRich(span("sc-text", "", cell), value);
				} else {
					renderSignCell(cell, value, isPoint, row.doubleZeros?.has(c) ?? false);
				}
			} else {
				const spec = arrowSpecOf(value);
				if (!isPoint && !isEnd && spec) {
					if (spec.curve && spec.dir !== "const") cell.appendChild(curvedArrowSvg(spec.dir, spec.curve));
					else cell.appendChild(arrowSvg(spec.dir));
				} else if (isEnd) {
					const pos = c === 0 ? placement(null, arrows[1]) : placement(arrows[c - 1], null);
					renderValue(cell, value, pos);
				} else if (isPoint) {
					const parts = value.split("||");
					if (parts.length === 2 || (point?.kind === "undefined" && parts.length <= 2)) {
						const split = div("sc-split", cell);
						renderValue(split, parts.length === 2 ? parts[0] : "", placement(arrows[c - 1], null));
						renderValue(split, parts.length === 2 ? parts[1] : "", placement(null, arrows[c + 1]));
						if (point?.kind !== "undefined") div("sc-dbar", cell);
					} else {
						renderValue(
							cell,
							value,
							placement(arrows[c - 1], arrows[c + 1]),
							pointBadges(point, model, options.strings, hasConcavityRow)
						);
					}
				} else {
					renderValue(cell, value, "middle");
				}
			}

			if (options.onCellClick && row.source && !isEnd && !isPoint) {
				const tokenIndex = columnToToken(c, row.source.form, n);
				const token = tokenIndex !== null ? row.source.tokens[tokenIndex] ?? "" : "";
				const editable =
					tokenIndex !== null &&
					(options.canToggle ? options.canToggle(token) : signOf(value) !== null || arrows[c] !== null);
				if (editable) {
					cell.classList.add("sc-clickable");
					cell.setAttribute("aria-label", "Click to toggle");
					cell.addEventListener("click", (evt) => {
						evt.preventDefault();
						evt.stopPropagation();
						options.onCellClick?.(row, c);
					});
				}
			}
		}
	});

	/* Vertical lines through every root column */
	model.points.forEach((p, k) => {
		const line = div(`sc-vline sc-vline-${p.kind}${p.inflection ? " sc-vline-inflection" : ""}`, grid);
		line.style.gridRow = `2 / ${model.rows.length + 2}`;
		// Data column 2 + 2k sits after the label column, i.e. CSS grid column 2k + 4.
		line.style.gridColumn = String(2 * k + 4);
		line.setAttribute("aria-hidden", "true");
	});

	await finishRenderMath();
}

/* ------------------------------------------------------------------ */
/* Errors                                                              */
/* ------------------------------------------------------------------ */

export const SYNTAX_HINT = [
	"roots: -2, 0 [double], 3 [undefined]",
	"f'(x): +, -, -, +",
	"f(x): up, down, down, up",
	"",
	"# concavity (konveks ∪ / konkav ∩) and curved arrows:",
	"roots: -1 [inflection], 1 [inflection]",
	"f''(x): ∪, ∩, ∪",
	"f(x): up convex, up concave, up convex",
	"",
	"# or let the plugin compute everything:",
	"auto: f(x) = (x^2 - 4) / (x - 1)",
	"show: f, f', var",
].join("\n");

export function renderError(container: HTMLElement, message: string, line?: number): void {
	const box = div("sign-chart-error", container);
	const title = div("sc-error-title", box);
	title.textContent = `Sign chart: ${line !== undefined ? `line ${line + 1}: ` : ""}${message}`;
	const hint = div("sc-error-hint", box);
	hint.textContent = "Example syntax:";
	const pre = activeDocument.createElement("pre");
	pre.className = "sc-error-example";
	pre.textContent = SYNTAX_HINT;
	box.appendChild(pre);
}
