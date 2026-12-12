// Shared desktop and mobile controls for the three distinct add modes.
transmission.sequential = {
	fill: function(select) {
		const strings = system.lang.sequential;
		const current = system.serverConfig.sequential_download;
		const inherit = typeof current === "boolean" ?
			strings.inheritCurrent.replace("%s", current ? strings.on : strings.off) : strings.inherit;
		select.empty();
		for (const [key, label] of [["inherit", inherit], ["on", strings.on], ["off", strings.off]]) {
			$("<option>").val(key).text(label).appendTo(select);
		}
		select.val("inherit");
	},
	choice: function(select) {
		const value = select.val();
		return value === "on" ? true : value === "off" ? false : undefined;
	},
	editor: async function(box, hashes, close, refresh) {
		const strings = system.lang.sequential;
		const torrents = transmission.torrents;
		const field = "sequential_download";
		const panel = $("<div class='sequential-editor'>").appendTo(box.empty());
		$("<div>").text(strings.note).appendTo(panel);
		const message = $("<div>", { role: "status", "aria-live": "polite" }).text(strings.loading).appendTo(panel);
		const list = $("<ul>").appendTo(panel);
		const actions = $("<div class='sequential-actions'>").appendTo(panel);
		function button(text) {
			return $("<button>", { type: "button" }).text(text).appendTo(actions);
		}
		const cancel = button(system.lang.dialog.public["button-cancel"]).on("click", close);
		const off = button(strings.disable).prop("disabled", true);
		const on = button(strings.enable).prop("disabled", true);
		function failure(error) {
			message.text(system.lang.rpc[error.message] || strings.failed);
		}
		let preview;
		try {
			preview = await torrents.readSelection(hashes, field);
			let enabled = 0;
			for (const row of preview) {
				const item = $("<li>").appendTo(list);
				$("<span>").text(row.name).appendTo(item);
				$("<strong>").text(row[field] ? strings.on : strings.off).appendTo(item);
				if (row[field]) enabled++;
			}
			message.text(strings.preview.replace("%n", enabled).replace("%t", preview.length));
			on.prop("disabled", enabled === preview.length);
			off.prop("disabled", !enabled);
		} catch (error) {
			failure(error);
			return;
		}
		async function apply(value) {
			if (box.data("saving") || (value ? on : off).prop("disabled")) return;
			box.data("saving", true);
			actions.find("button").prop("disabled", true);
			message.text(strings.saving);
			try {
				const results = await torrents.updateSelection(preview, field, value);
				list.children().each(function(i) {
					const status = results[i];
					$(this).find("strong").text(status === "saved" ? (value ? strings.on : strings.off) : strings[status]);
				});
				message.text(strings.result.replace("%n", results.filter(s => s === "saved").length)
					.replace("%t", results.length));
			} catch (error) {
				failure(error);
			} finally {
				box.data("saving", false);
				cancel.text(system.lang.dialog.public["button-close"]).prop("disabled", false).focus();
				system.lastSnapshot = 0;
				refresh();
			}
		}
		on.on("click", () => apply(true));
		off.on("click", () => apply(false));
	}
};
