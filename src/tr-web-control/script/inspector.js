// On-demand dialogs work from the selected row on either UI. Keep using the
// pinned info hash even if polling replaces the list or the numeric ID changes.
transmission.inspector = {
	async read(hash, fields) {
		if (typeof hash !== "string" || !/^[\da-f]{40}$/i.test(hash)) throw new Error("invalid");
		const { torrents } = await transmission.rpc("torrent-get", {
			ids: [hash], fields: ["hashString", "name", ...fields]
		});
		if (torrents.length !== 1 || torrents[0]?.hashString !== hash) throw new Error("changed");
		if (typeof torrents[0].name !== "string") throw new Error("invalid");
		return torrents[0];
	},
	errorText(strings, error) {
		return strings[error.message] || system.lang.rpc[error.message] || system.lang.rpc.invalid;
	},
	open(key) {
		const id = "inspector-" + key;
		if (document.getElementById(id)) return;
		const box = $("<dialog>", { id, class: "tw-inspector", "aria-labelledby": id + "-title" }).appendTo(document.body);
		const header = $("<header>").appendTo(box);
		$("<h2>", { id: id + "-title" }).text(system.lang[key].title).appendTo(header);
		const close = $("<button>", { type: "button", class: "inspect-close" }).text(system.lang.rpc.close).appendTo(header);
		const body = $("<div>", { class: "inspect-body" }).appendTo(box);
		const setBusy = value => close.prop("disabled", value);
		box.on("cancel", event => {
			if (close.prop("disabled")) event.preventDefault();
		}).on("close", () => box.remove());
		close.on("click", () => box[0].close());
		box[0].showModal();
		return { box, body, setBusy };
	}
};
