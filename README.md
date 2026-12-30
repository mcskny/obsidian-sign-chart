# Sign Chart for Obsidian

**English** · [Türkçe](README.tr.md)

Draw textbook-style **sign charts** and **variation tables** (*tableaux de variations*, *işaret tablosu*) from a
`sign-chart` code block. Write the table by hand, or give a polynomial or rational function and let the plugin
work out the derivative, roots, limits and concavity.

![Sign chart and variation table computed from a function](docs/auto-light.png)

- Sign rows, variation rows with arrows, and concavity rows (∪ / ∩)
- Curved arrows that show direction and concavity together
- Double roots, undefined points, one-sided limits, inflection points, max/min labels
- LaTeX in any cell (`$...$`)
- Click a sign or an arrow to change it; the code block in your note is updated
- Follows your light or dark theme
- Works offline and makes no network requests

## Installation

Open [Sign Chart in the Obsidian Community directory](https://community.obsidian.md/plugins/sign-chart) and select
**Add to Obsidian**, or search for "Sign Chart" under **Settings → Community plugins → Browse**.

**Manually**

1. Download `main.js`, `manifest.json` and `styles.css` from the [latest release](https://github.com/mcskny/obsidian-sign-chart/releases/latest).
2. Put them in `<your vault>/.obsidian/plugins/sign-chart/`.
3. In Obsidian, open **Settings → Community plugins**, refresh the list and enable **Sign Chart**.

**With [BRAT](https://github.com/TfTHacker/obsidian42-brat)**: add `mcskny/obsidian-sign-chart` as a beta plugin.

## Automatic charts

````markdown
```sign-chart
auto: f(x) = x^3 - 3x
show: f', f'', conc, var
labels: on
```
````

Supported functions are polynomials and rational functions: numbers, one variable, `+ - * / ^`, parentheses,
implicit multiplication (`2x(x-1)^2`) and superscripts (`x²`). Trigonometric, exponential and logarithmic
functions are not supported in automatic mode; write those charts by hand.

| Option | Meaning |
|---|---|
| `auto: f(x) = ...` | The function. The variable comes from the header, so `g(t) = t^3 - 3t` works too. |
| `show: ...` | Rows to draw: `f`, `f'`, `f''`, `conc` (concavity), `var` (variation). Default: `f', var`. |
| `labels: on` / `off` | Show or hide the Max / Min / Inflection labels. |

A rational function with an undefined point:

````markdown
```sign-chart
auto: f(x) = (x^2 - 4) / (x - 1)
show: f, f', var
```
````

![Chart of a rational function in a dark theme](docs/rational-dark.png)

## Charts written by hand

````markdown
```sign-chart
roots: -2, 0 [double], 2 [undefined]
f'(x): +, 0, -, 0, -, ||, +
f(x): up, Max, down, , down, -∞ || -∞, up
```
````

![Hand-written chart](docs/manual-light.png)

### Roots

`roots:` lists the points from left to right. Labels can be LaTeX: `roots: $-\sqrt{2}$, 1/2, $\pi$`.

| Modifier | Meaning |
|---|---|
| none | Simple root |
| `[double]` | Double root: the sign does not change |
| `[undefined]` | The function is undefined here: double vertical line |
| `[inflection]` | Inflection point |
| `[max]`, `[min]` | Adds a Max or Min label in the variation row |

Modifiers can be combined: `0 [double, inflection]`.

### Rows

Each row is `label: cell, cell, ...`. With `n` roots, a row can have:

| Cells | Contents |
|---|---|
| `n + 1` | Intervals only; `0` or `‖` is added at the roots |
| `2n + 1` | Intervals and roots in order |
| `2n + 3` | The same, plus the `-∞` and `+∞` ends |

| Cell | Meaning |
|---|---|
| `+`, `-`, `0` | Sign |
| `\|\|` | Undefined |
| `up`, `down`, `const` (or `↗`, `↘`, `→`) | Arrow; makes the row a variation row |
| `convex`, `concave` (or `∪`, `∩`) | Concavity |
| `up convex`, `down concave`, ... | Curved arrow |
| `-∞ \|\| +∞` | Left and right limits at an undefined point |
| anything else | Text or `$LaTeX$` |

Commas inside `( )`, `[ ]`, `{ }` and `$...$` do not split cells. Lines starting with `#`, `//` or `%` are comments.
The Turkish keywords are listed in [README.tr.md](README.tr.md).

````markdown
```sign-chart
roots: -1 [inflection], 1 [inflection]
f''(x): ∪, ∩, ∪
f(x): up convex, up concave, up convex
```
````

## Commands and settings

Three commands insert a template: a hand-written chart, an automatic chart, and a concavity chart.

Settings: coloured signs, dashed or solid root lines, label language (English or Turkish), click to edit.

## Building from source

Requires Node.js 18 or later.

```bash
git clone https://github.com/mcskny/obsidian-sign-chart.git
cd obsidian-sign-chart
npm ci
npm test
npm run build
```

`npm run build` checks the types and writes `main.js`. `npm run dev` rebuilds on every change.

## License

[GPL-3.0](LICENSE)
