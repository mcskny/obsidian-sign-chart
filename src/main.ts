import {
	App,
	Editor,
	MarkdownPostProcessorContext,
	Notice,
	Plugin,
	PluginSettingTab,
	Setting,
	TFile,
	moment,
} from "obsidian";
import { buildAutoModel } from "./auto";
import { ChartModel, ChartRow, SignChartSyntaxError, columnToToken, parseBlock } from "./model";
import { STRINGS, renderChart, renderError } from "./render";

interface SignChartSettings {
	colorSigns: boolean;
	clickToEdit: boolean;
	lineStyle: "dashed" | "solid";
	language: "tr" | "en";
}

const DEFAULT_SETTINGS: SignChartSettings = {
	colorSigns: true,
	clickToEdit: true,
	lineStyle: "dashed",
	// Follow Obsidian's interface language until the user picks one.
	language: moment.locale().startsWith("tr") ? "tr" : "en",
};

const manualTemplate = (max: string): string => [
	"```sign-chart",
	"roots: -2, 0 [double], 2 [undefined]",
	"f'(x): +, 0, -, 0, -, ||, +",
	`f(x): up, ${max}, down, , down, ||, up`,
	"```",
	"",
].join("\n");

const CONCAVITY_TEMPLATE = [
	"```sign-chart",
	"auto: f(x) = x^4 - 6x^2",
	"show: f', f'', conc, var",
	"labels: on",
	"```",
	"",
].join("\n");

const AUTO_TEMPLATE = ["```sign-chart", "auto: f(x) = 3x^5 - 20x^3", "show: f', var", "```", ""].join("\n");

/** Cycles used by click-to-edit; each keeps the user's own vocabulary. */
const CYCLES: string[][] = [
	["+", "-"],
	["+", "−"],
	["up", "down", "const"],
	["inc", "dec", "const"],
	["increasing", "decreasing", "constant"],
	["artan", "azalan", "sabit"],
	["↗", "↘", "→"],
	["∪", "∩"],
	["convex", "concave"],
	["konveks", "konkav"],
	["cup", "cap"],
];

function nextToken(token: string): string | null {
	const t = token.trim();
	for (const cycle of CYCLES) {
		const i = cycle.findIndex((c) => c.toLowerCase() === t.toLowerCase());
		if (i >= 0) return cycle[(i + 1) % cycle.length];
	}
	return null;
}

export default class SignChartPlugin extends Plugin {
	settings: SignChartSettings = { ...DEFAULT_SETTINGS };

	async onload(): Promise<void> {
		await this.loadSettings();

		this.registerMarkdownCodeBlockProcessor("sign-chart", (source, el, ctx) => this.process(source, el, ctx));

		this.addCommand({
			id: "insert-sign-chart-template",
			name: "Insert Sign Chart template",
			editorCallback: (editor: Editor) => insertBlock(editor, manualTemplate(STRINGS[this.settings.language].max)),
		});

		this.addCommand({
			id: "insert-auto-sign-chart-template",
			name: "Insert automatic Sign Chart (from a function)",
			editorCallback: (editor: Editor) => insertBlock(editor, AUTO_TEMPLATE),
		});

		this.addCommand({
			id: "insert-concavity-sign-chart-template",
			name: "Insert convexity / concavity chart (konveks / konkav)",
			editorCallback: (editor: Editor) => insertBlock(editor, CONCAVITY_TEMPLATE),
		});

		this.addSettingTab(new SignChartSettingTab(this.app, this));
	}

	async loadSettings(): Promise<void> {
		this.settings = { ...DEFAULT_SETTINGS, ...((await this.loadData()) as Partial<SignChartSettings> | null) };
	}

	async saveSettings(): Promise<void> {
		await this.saveData(this.settings);
	}

	private async process(source: string, el: HTMLElement, ctx: MarkdownPostProcessorContext): Promise<void> {
		el.empty();
		let model: ChartModel;
		try {
			const parsed = parseBlock(source);
			if (parsed.kind === "auto") {
				model = buildAutoModel(parsed.expression ?? "", parsed.variable, parsed.show, {
					labels: parsed.labels,
					concavityLabel: STRINGS[this.settings.language].concavityRow,
				});
			} else if (parsed.model) {
				model = parsed.model;
			} else {
				throw new SignChartSyntaxError("Could not read this block.");
			}
		} catch (e) {
			if (e instanceof SignChartSyntaxError) renderError(el, e.message, e.line);
			else renderError(el, e instanceof Error ? e.message : String(e));
			return;
		}

		try {
			await renderChart(el, model, {
				colorSigns: this.settings.colorSigns,
				lineStyle: this.settings.lineStyle,
				strings: STRINGS[this.settings.language],
				canToggle: (token) => nextToken(token) !== null,
				onCellClick:
					this.settings.clickToEdit && !model.generated
						? (row, column) => void this.toggleCell(row, column, model, el, ctx)
						: undefined,
			});
		} catch (e) {
			el.empty();
			renderError(el, `Rendering failed: ${e instanceof Error ? e.message : String(e)}`);
		}
	}

	/** Rewrite one row of the code block in the note with the clicked cell toggled. */
	private async toggleCell(
		row: ChartRow,
		column: number,
		model: ChartModel,
		el: HTMLElement,
		ctx: MarkdownPostProcessorContext
	): Promise<void> {
		const src = row.source;
		if (!src) return;
		const tokenIndex = columnToToken(column, src.form, model.points.length);
		if (tokenIndex === null) return;
		const replacement = nextToken(src.tokens[tokenIndex] ?? "");
		if (replacement === null) return;

		const info = ctx.getSectionInfo(el);
		const file = this.app.vault.getAbstractFileByPath(ctx.sourcePath);
		if (!info || !(file instanceof TFile)) {
			new Notice("Sign chart: open the note in editing or reading view to edit cells.");
			return;
		}

		const tokens = src.tokens.slice();
		tokens[tokenIndex] = replacement;
		const targetLine = info.lineStart + 1 + src.line;
		let applied = false;

		await this.app.vault.process(file, (data) => {
			const eol = data.includes("\r\n") ? "\r\n" : "\n";
			const lines = data.split(/\r?\n/);
			const current = lines[targetLine];
			if (current === undefined) return data;
			const labelAt = current.indexOf(src.rawLabel);
			if (labelAt < 0 || !current.slice(labelAt + src.rawLabel.length).trimStart().startsWith(":")) return data;
			const prefix = current.slice(0, labelAt);
			lines[targetLine] = `${prefix}${src.rawLabel}: ${tokens.join(", ")}`;
			applied = true;
			return lines.join(eol);
		});

		if (!applied) new Notice("Sign chart: the note changed; could not update the cell.");
	}
}

function insertBlock(editor: Editor, template: string): void {
	const cursor = editor.getCursor();
	const lineText = editor.getLine(cursor.line);
	const needsNewline = lineText.trim().length > 0 && cursor.ch > 0;
	const text = (needsNewline ? "\n" : "") + template;
	editor.replaceSelection(text);
	// Put the cursor on the first content line of the block.
	const firstLine = cursor.line + (needsNewline ? 2 : 1);
	editor.setCursor({ line: firstLine, ch: editor.getLine(firstLine).length });
}

class SignChartSettingTab extends PluginSettingTab {
	constructor(app: App, private readonly plugin: SignChartPlugin) {
		super(app, plugin);
	}

	display(): void {
		const { containerEl } = this;
		containerEl.empty();

		new Setting(containerEl)
			.setName("Colour signs")
			.setDesc("Show + in green and − in red. Turn off for a plain black-and-white textbook look.")
			.addToggle((t) =>
				t.setValue(this.plugin.settings.colorSigns).onChange(async (v) => {
					this.plugin.settings.colorSigns = v;
					await this.plugin.saveSettings();
				})
			);

		new Setting(containerEl)
			.setName("Root lines")
			.setDesc("Style of the vertical lines drawn under each root.")
			.addDropdown((d) =>
				d
					.addOption("dashed", "Dashed")
					.addOption("solid", "Solid")
					.setValue(this.plugin.settings.lineStyle)
					.onChange(async (v) => {
						this.plugin.settings.lineStyle = v === "solid" ? "solid" : "dashed";
						await this.plugin.saveSettings();
					})
			);

		new Setting(containerEl)
			.setName("Label language")
			.setDesc("Language of generated labels: Büküm N. / Maks / Min / konveks / konkav, or English.")
			.addDropdown((d) =>
				d
					.addOption("tr", "Türkçe")
					.addOption("en", "English")
					.setValue(this.plugin.settings.language)
					.onChange(async (v) => {
						this.plugin.settings.language = v === "en" ? "en" : "tr";
						await this.plugin.saveSettings();
					})
			);

		new Setting(containerEl)
			.setName("Click to edit")
			.setDesc("Click a sign (+/−), ∪/∩ or an arrow in a rendered chart to toggle it. The code block in your note is updated.")
			.addToggle((t) =>
				t.setValue(this.plugin.settings.clickToEdit).onChange(async (v) => {
					this.plugin.settings.clickToEdit = v;
					await this.plugin.saveSettings();
				})
			);

		containerEl.createEl("p", {
			text: "Changes apply to charts the next time they are rendered (reopen the note or switch view).",
			cls: "setting-item-description",
		});
	}
}
