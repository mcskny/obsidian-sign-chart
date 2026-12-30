import assert from "node:assert/strict";
import { parseBlock, buildAutoModel, realRoots, formatNumberTex, parseRational } from "./.build/logic.mjs";

let passed = 0;
const t = (name, fn) => { try { fn(); passed++; } catch (e) { console.error("FAIL", name, "\n ", e.message); process.exitCode = 1; } };
const close = (a, b) => a.length === b.length && a.every((x, i) => Math.abs(x - b[i]) < 1e-9);

t("roots of x^3-3x", () => assert.ok(close(realRoots([0, -3, 0, 1]), [-Math.sqrt(3), 0, Math.sqrt(3)])));
t("double root (x-1)^2(x+2)", () => assert.ok(close(realRoots([2, -3, 0, 1]), [-2, 1])));
t("triple root (x-1)^3", () => assert.ok(close(realRoots([-1, 3, -3, 1]).map(r => Math.round(r * 1e6) / 1e6), [1])));
t("no real roots x^4+1", () => assert.deepEqual(realRoots([1, 0, 0, 0, 1]), []));
t("quintic 3x^5-20x^3", () => assert.ok(close(realRoots([0, 0, 0, -20, 0, 3]), [-Math.sqrt(20 / 3), 0, Math.sqrt(20 / 3)])));
t("format", () => {
	assert.equal(formatNumberTex(2), "2");
	assert.equal(formatNumberTex(-0.5), "-\\frac{1}{2}");
	assert.equal(formatNumberTex(Math.sqrt(3)), "\\sqrt{3}");
	assert.equal(formatNumberTex(-2 * Math.sqrt(2)), "-2\\sqrt{2}");
	assert.equal(formatNumberTex(Math.sqrt(20 / 3)), "\\frac{2\\sqrt{15}}{3}");
	assert.equal(formatNumberTex(1 + Math.sqrt(2)), "1 + \\sqrt{2}");
	assert.equal(formatNumberTex(Math.PI), "\\approx 3.142");
	assert.equal(formatNumberTex(-Math.sqrt(2 + Math.sqrt(3))), "-\\sqrt{2 + \\sqrt{3}}");
	assert.equal(formatNumberTex(Math.sqrt(2 - Math.sqrt(3))), "\\sqrt{2 - \\sqrt{3}}");
});
t("parse implicit mult", () => {
	const r = parseRational("2x(x-1)^2", "x");
	assert.deepEqual(r.num, [0, 2, -4, 2]);
});
t("manual block 3 forms", () => {
	const p = parseBlock("roots: -2, 0 [double], 2 [undefined]\nf'(x): +, -, -, +\nf(x): up, Maks (-2, 64), down, , down, ||, up\ng: $-\\infty$, +, 0, -, 0, -, ||, +, 5");
	const m = p.model;
	assert.equal(m.points.length, 3);
	assert.deepEqual(m.points.map(x => x.kind), ["normal", "double", "undefined"]);
	assert.deepEqual(m.rows[0].cells, ["", "+", "0", "-", "0", "-", "||", "+", ""]);
	assert.ok(m.rows[0].doubleZeros.has(4));
	assert.equal(m.rows[1].kind, "variation");
	assert.equal(m.rows[1].cells[2], "Maks (-2, 64)");
	assert.equal(m.rows[2].source.form, "ends");
});
t("manual errors", () => {
	assert.throws(() => parseBlock("roots: 1, 2\nf: +, -"), /needs 3/);
	assert.throws(() => parseBlock("f: +, -"), /roots/);
	assert.throws(() => parseBlock("roots: 1 [triple]\nf: +, -"), /modifier/);
});
t("auto quintic", () => {
	const m = buildAutoModel("f(x) = 3x^5 - 20x^3", "x", undefined);
	assert.deepEqual(m.points.map(p => p.label), ["$-2$", "$0$", "$2$"]);
	assert.deepEqual(m.rows[0].cells, ["", "+", "0", "-", "0", "-", "0", "+", ""]);
	assert.ok(m.rows[0].doubleZeros.has(4));
	assert.deepEqual(m.rows[1].cells, ["$-\\infty$", "up", "$64$", "down", "$0$", "down", "$-64$", "up", "$+\\infty$"]);
});
t("auto rational", () => {
	const m = buildAutoModel("f(x) = (x^2 - 4)/(x - 1)", "x", ["f", "f'", "var"]);
	assert.deepEqual(m.points.map(p => [p.label, p.kind]), [["$-2$", "normal"], ["$1$", "undefined"], ["$2$", "normal"]]);
	assert.deepEqual(m.rows[0].cells, ["", "-", "0", "+", "||", "-", "0", "+", ""]);
	assert.deepEqual(m.rows[1].cells, ["", "+", "", "+", "||", "+", "", "+", ""]);
	assert.equal(m.rows[2].cells[4], "$+\\infty$ || $-\\infty$");
	assert.equal(m.rows[2].cells[0], "$-\\infty$");
});
t("auto hole", () => {
	const m = buildAutoModel("y = (x^2-1)/(x-1)", "x", ["f", "var"]);
	assert.equal(m.rows[1].cells.find(c => c.includes("||")), "$2$ || $2$");
});
t("auto horizontal asymptote", () => {
	const m = buildAutoModel("f(x) = (2x+1)/(x-3)", "x", ["var"]);
	assert.equal(m.rows[0].cells[0], "$2$");
	assert.deepEqual(m.rows[0].cells.slice(1, 4), ["down", "$-\\infty$ || $+\\infty$", "down"]);
});
t("auto f'' and variable t", () => {
	const m = buildAutoModel("g(t) = t^3 - 3t", "x", ["g''", "var"]);
	assert.equal(m.variable, "t");
	assert.equal(m.rows[0].label, "$g''(t)$");
	assert.equal(m.points.length, 3);
});
t("auto unsupported", () => assert.throws(() => buildAutoModel("f(x) = sin(x)", "x"), /Unsupported/));
t("auto constant", () => {
	const m = buildAutoModel("f(x) = 5", "x", undefined);
	assert.deepEqual(m.rows[1].cells, ["$5$", "const", "$5$"]);
});

t("auto mixed multiplicities", () => {
	const m = buildAutoModel("f(x) = (x-1)^2 (x+2)^3 / (x^2+1)", "x", ["f"]);
	assert.deepEqual(m.points.map(p => p.label), ["$-2$", "$1$"]);
	assert.deepEqual(m.rows[0].cells, ["", "-", "0", "+", "0", "+", ""]);
	assert.ok(m.rows[0].doubleZeros.has(4) && !m.rows[0].doubleZeros.has(2));
});
t("degree 6 with 6 roots", () => {
	// (x+3)(x+2)(x+0.5)(x-1)(x-2.5)(x-4)
	const m = buildAutoModel("f(x) = (x+3)(x+2)(x+0.5)(x-1)(x-2.5)(x-4)", "x", ["f"]);
	assert.deepEqual(m.points.map(p => p.label), ["$-3$", "$-2$", "$-\\frac{1}{2}$", "$1$", "$\\frac{5}{2}$", "$4$"]);
});
t("unicode input", () => {
	const m = buildAutoModel("f(x) = x³ − 3x", "x", ["f"]);
	assert.equal(m.points.length, 3);
});

t("curved arrow parsing", () => {
	const p = parseBlock("roots: -1 [inflection], 1 [inflection, max]\nf''(x): ∪, ∩, ∪\nf(x): down convex, artan-konkav, ↗∪");
	const m = p.model;
	assert.equal(m.rows[0].kind, "concavity");
	assert.equal(m.rows[1].kind, "variation");
	assert.ok(m.points[0].inflection && m.points[1].inflection);
	assert.equal(m.points[1].extremum, "max");
	assert.deepEqual(m.rows[0].cells, ["", "∪", "", "∩", "", "∪", ""]);
});
t("auto concavity x^4-6x^2", () => {
	const m = buildAutoModel("f(x) = x^4 - 6x^2", "x", ["f''", "conc", "var"], { concavityLabel: "Bükeylik", labels: true });
	assert.deepEqual(m.points.map(p => p.label), ["$-\\sqrt{3}$", "$-1$", "$0$", "$1$", "$\\sqrt{3}$"]);
	assert.deepEqual(m.points.map(p => !!p.inflection), [false, true, false, true, false]);
	assert.deepEqual(m.points.map(p => p.extremum ?? ""), ["min", "", "max", "", "min"]);
	assert.deepEqual(m.rows[1].cells.filter((_, i) => i % 2 === 1), ["convex", "convex", "concave", "concave", "convex", "convex"]);
	assert.deepEqual(m.rows[2].cells.filter((_, i) => i % 2 === 1), ["down convex", "up convex", "up concave", "down concave", "down convex", "up convex"]);
	assert.deepEqual(m.badges, { inflection: true, extrema: true });
});
t("auto default has no badges", () => {
	const m = buildAutoModel("f(x) = x^3", "x", undefined);
	assert.deepEqual(m.badges, { inflection: false, extrema: false });
});
t("labels option parse", () => {
	assert.equal(parseBlock("auto: f(x)=x^3\nlabels: on").labels, true);
	assert.throws(() => parseBlock("auto: f(x)=x^3\nlabels: maybe"), /on or off/);
});

console.log(`${passed} tests passed`);
