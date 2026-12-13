// Full URLs never go into rendered labels, preview text, DOM data or storage.
(function(client) {
	const api = client.trackerTiers;

	api.open = function(hash) {
		if (!client.capabilities.trackerTiers) return;
		const dialog = client.inspector.open("trackerTiers");
		if (!dialog) return;
		const { box, body, setBusy } = dialog;
		const lang = system.lang.trackerTiers;
		const tierName = index => lang.group.replace("%n", index + 1);
		const heading = $("<div class='inspect-line'>").appendTo(body);
		const name = $("<strong class='inspect-name' dir='auto'>").appendTo(heading);
		const kind = $("<span class='tier-kind'>").appendTo(heading);
		const note = $("<div class='inspect-note'>").appendTo(body);
		const editor = $("<div class='tier-editor'>").appendTo(body);
		const status = $("<div class='tier-status' role='status'>").appendTo(body);
		const footer = $("<div class='inspect-line tier-footer'>").appendTo(body);
		const history = [];
		const labels = new Map();
		let original, draft;

		function button(parent, action, handler, disabled = false) {
			return $("<button>", { type: "button", class: "tier-" + action }).text(lang[action])
				.prop("disabled", disabled).on("click", handler).appendTo(parent);
		}

		function clear() {
			editor.empty();
			footer.empty();
			status.text("").removeClass("tier-error");
		}

		function fail(error) {
			status.addClass("tier-error").text(client.inspector.errorText(lang, error));
		}

		async function load() {
			clear();
			name.empty();
			kind.empty();
			note.empty();
			history.length = 0;
			labels.clear();
			status.text(lang.loading);
			try {
				original = await api.read(hash);
				if (!box[0].open) return;
				name.text(original.name);
				kind.text(original.private ? lang.private : lang.public);
				note.text((original.private ? lang.privateNote : lang.publicNote) + " " + lang.masked);
				draft = original.tiers;
				draw();
			} catch (error) {
				fail(error);
				button(footer, "reload", load);
			}
		}

		// Only mutate a copy. Validation, cancellation and undo never touch the daemon.
		function change(mutate) {
			const next = draft.map(urls => [...urls]);
			mutate(next);
			const groups = next.filter(urls => urls.length);
			try {
				api.validate(groups);
			} catch (error) {
				fail(error);
				return;
			}
			if (history.length >= 20) history.shift();
			history.push(draft);
			draft = groups;
			draw();
		}

		function addressForm(i, j) {
			clear();
			const add = j === undefined;
			const form = $("<form autocomplete='off' class='tier-form'>").appendTo(editor);
			const id = "tracker-new-address";
			const title = (i === draft.length ? lang.newGroup : tierName(i)) + " · " +
				(add ? lang.add : lang.edit + " " + label(draft[i][j]));
			$("<label>").attr("for", id).text(title).appendTo(form);
			const input = $("<input>", { id, type: "password", autocomplete: "new-password",
				inputmode: "url", spellcheck: "false", placeholder: lang.url }).appendTo(form);
			$("<div class='inspect-note'>").text(add ? lang.paste : lang.replace).appendTo(form);
			const pending = $("<div>").appendTo(form);
			let pasted;
			function display() {
				const urls = pasted || [input.val().trim()];
				pending.empty();
				if (!urls[0]) return;
				for (const url of urls) $("<div>").text(api.mask(url)).appendTo(pending);
			}
			input.on("input", () => { pasted = null; display(); }).on("paste", event => {
				const raw = event.originalEvent.clipboardData?.getData("text/plain");
				if (!raw || !/[\r\n]/.test(raw)) return;
				event.preventDefault();
				input.val("");
				pasted = raw.split(/\r?\n/).map(s => s.trim()).filter(Boolean);
				display();
			});
			function submit(event) {
				event.preventDefault();
				const urls = pasted || [input.val().trim()];
				if (!urls.length || (!add && urls.length !== 1)) return fail(new Error("invalidAddress"));
				change(groups => {
					if (i === groups.length) groups.push([]);
					if (add) groups[i].push(...urls);
					else groups[i][j] = urls[0];
				});
			}
			form.on("submit", submit);
			button(footer, "cancel", draw);
			button(footer, "accept", submit).addClass("inspect-primary");
			input.trigger("focus");
		}

		function label(url) {
			if (!labels.has(url)) labels.set(url, labels.size + 1);
			return "#" + labels.get(url) + " " + api.mask(url);
		}

		function draw() {
			clear();
			labels.clear();
			for (const url of original.tiers.flat()) {
				if (!labels.has(url)) labels.set(url, labels.size + 1);
			}
			let activePicker;
			if (!draft.length) $("<div>").text(lang.empty).appendTo(editor);
			draft.forEach((urls, i) => {
				const section = $("<section class='tier-group'>").appendTo(editor);
				const heading = $("<div class='inspect-line'>").appendTo(section);
				$("<strong>").text(tierName(i)).appendTo(heading);
				const tools = $("<div class='inspect-line'>").appendTo(heading);
				const move = delta => change(groups => {
					groups.splice(i + delta, 0, groups.splice(i, 1)[0]);
				});
				button(tools, "up", () => move(-1), i === 0);
				button(tools, "down", () => move(1), i === draft.length - 1);
				button(tools, "removeGroup", () => change(groups => groups.splice(i, 1)));
				urls.forEach((url, j) => {
					const row = $("<div class='inspect-line tier-row'>").appendTo(section);
					const address = label(url);
					$("<span class='inspect-name'>").text(address).appendTo(row);
					const controls = $("<div class='inspect-line'>").appendTo(row);
					const picker = $("<select>").attr("aria-label", lang.move + " " + address).appendTo(controls);
					function populate() {
						if (activePicker?.element === picker) return;
						if (activePicker) activePicker.collapse();
						const choices = draft.map((_, n) => new Option(tierName(n), n));
						if (urls.length > 1) choices.push(new Option(lang.newGroup, draft.length));
						picker[0].replaceChildren(...choices);
						picker.val(i);
					}
					// Avoid constructing one complete set of options per URL for
					// torrents with long announce lists. Include keyboard focus.
					if (draft.length > 16) {
						const collapse = () => picker[0].replaceChildren(new Option(tierName(i), i));
						collapse();
						picker.on("pointerdown focus", () => {
							populate();
							activePicker = { element: picker, collapse };
						});
					} else populate();
					picker.prop("disabled", draft.length === 1 && urls.length === 1).on("change", () => {
						const target = Number(picker.val());
						picker.val(i);
						change(groups => {
							if (target === groups.length) groups.push([]);
							groups[target].push(groups[i].splice(j, 1)[0]);
						});
					});
					button(controls, "edit", () => addressForm(i, j));
					button(controls, "remove", () => change(groups => groups[i].splice(j, 1)));
				});
				button(section, "add", () => addressForm(i));
			});
			const actions = $("<div class='inspect-line'>").appendTo(footer);
			button(actions, "newGroup", () => addressForm(draft.length));
			button(actions, "undo", () => { draft = history.pop(); draw(); }, !history.length);
			button(footer, "preview", preview, JSON.stringify(draft) === JSON.stringify(original.tiers))
				.addClass("inspect-primary");
		}

		function comparison(parent, heading, groups) {
			const col = $("<div>").appendTo(parent);
			$("<strong>").text(heading).appendTo(col);
			if (!groups.length) $("<div>").text(lang.empty).appendTo(col);
			groups.forEach((lines, i) => {
				$("<div class='tier-number'>").text(tierName(i)).appendTo(col);
				for (const address of lines) $("<div>").text(address).appendTo(col);
			});
		}

		function preview() {
			let plan;
			try {
				plan = api.plan(original, draft);
			} catch (error) {
				fail(error);
				return;
			}
			clear();
			const columns = $("<div class='tier-columns'>").appendTo(editor);
			comparison(columns, lang.before, plan.before);
			comparison(columns, lang.after, plan.after);
			const consent = plan.privateAdd || plan.clear;
			const back = button(footer, "back", draw);
			const save = button(footer, "save", apply, consent).addClass("inspect-primary");
			let check;
			if (consent) {
				const label = $("<label class='tier-consent'>").appendTo(editor);
				check = $("<input type='checkbox'>").on("change", () => save.prop("disabled", !check.prop("checked")))
					.appendTo(label);
				$("<span>").text(plan.clear ? lang.clear : lang.consent).appendTo(label);
			}
			(check || back).trigger("focus");
			async function apply(event) {
				if (save.prop("disabled") || event.detail > 1) return;
				setBusy(true);
				save.add(back).add(check).prop("disabled", true);
				status.text(lang.saving);
				try {
					const result = await plan.apply(check?.prop("checked"));
					status.text(lang[result]);
					footer.empty();
					button(footer, "reload", load);
				} catch (error) {
					fail(error);
					footer.empty();
					if (["publicTracker", "rejected"].includes(error.message)) button(footer, "back", draw);
					button(footer, "reload", load);
				} finally {
					setBusy(false);
					system.lastSnapshot = 0;
					system.reloadData();
				}
			}
		}

		load();
	};
})(transmission);
