// Load per-piece information only when opened. The ordinary list and detail
// refreshes must not transfer an array proportional to every torrent's size.
(function(client) {
	// File ranges are zero-based and end-exclusive. Two or more files can
	// share a piece. Avoid expanding a large file into millions of entries.
	function indexFiles(files, wanted, count) {
		if (!Array.isArray(files)) return null;
		const ranges = [];
		let end = 0;
		for (const [i, file] of files.entries()) {
			if (file?.length === 0) continue;
			const start = file?.begin_piece;
			const next = file?.end_piece;
			if (typeof file?.name !== "string" || !Number.isSafeInteger(file.length) || file.length < 0 ||
				!Number.isSafeInteger(start) || !Number.isSafeInteger(next) ||
				start < 0 || start >= next || start > end || start < end - 1 || next > count) return null;
			ranges.push({ start, end: next, name: file.name, skipped: wanted?.[i] === false || wanted?.[i] === 0 });
			end = next;
		}
		if (end !== count) return null;
		return piece => {
			let low = 0, high = ranges.length;
			while (low < high) {
				const mid = Math.floor((low + high) / 2);
				if (ranges[mid].end <= piece) low = mid + 1;
				else high = mid;
			}
			const matches = [];
			for (let i = low; i < ranges.length && ranges[i].start <= piece; i++) matches.push(ranges[i]);
			return matches;
		};
	}

	function analyse(row) {
		const { availability, pieceCount: count } = row;
		if (row.metadataPercentComplete < 1) throw new Error("metadata");
		if (!Number.isSafeInteger(count) || count <= 0 || !Array.isArray(availability) ||
			availability.length !== count) throw new Error("unavailable");
		const data = { name: row.name, paused: row.status === client._status.stopped,
			availability, owned: 0, available: 0, absent: 0, blocks: [],
			filesAt: indexFiles(row.files, row.wanted, count) };
		const width = Math.ceil(count / 320);
		for (let start = 0; start < count; start += width) {
			const block = { start, end: Math.min(count, start + width), owned: 0, available: 0, absent: 0 };
			for (let i = start; i < block.end; i++) {
				const value = availability[i];
				if (!Number.isSafeInteger(value) || value < -1) throw new Error("unavailable");
				if (value === -1) block.owned++;
				else if (value === 0) block.absent++;
				else block.available++;
			}
			data.blocks.push(block);
			for (const key of ["owned", "available", "absent"]) data[key] += block[key];
		}
		return data;
	}

	async function read(hash) {
		const caps = client.capabilities;
		if (!caps.pieceAvailability) throw new Error("unsupported");
		const fields = ["status", "metadataPercentComplete", "pieceCount", "availability"];
		if (caps.filePieces) fields.push("files", "wanted");
		return analyse(await client.inspector.read(hash, fields));
	}

	function open(hash) {
		if (!client.capabilities.pieceAvailability) return;
		const dialog = client.inspector.open("pieces");
		if (!dialog) return;
		const { box, body } = dialog;
		const lang = system.lang.pieces;
		const line = $("<div class='inspect-line'>").appendTo(body);
		const title = $("<strong class='inspect-name' dir='auto'>").appendTo(line);
		const refresh = $("<button type='button' class='piece-refresh'>").text(lang.refresh).appendTo(line);
		const status = $("<div role='status'>").appendTo(body);
		const content = $("<div class='piece-content'>").appendTo(body);
		const summary = $("<div class='piece-summary'>").appendTo(content);
		const map = $("<div class='piece-map' aria-hidden='true'>").appendTo(content);
		const note = $("<div class='inspect-note'>").appendTo(content);
		const controls = $("<div class='inspect-line'>").appendTo(content);
		const filter = $("<select>").attr("aria-label", lang.filter).appendTo(controls);
		for (const key of ["missing", "absent", "all"]) $("<option>").val(key).text(lang[key]).appendTo(filter);
		const pager = $("<div class='inspect-line'>").appendTo(controls);
		const prev = $("<button type='button'>").text(lang.prev).appendTo(pager);
		const counter = $("<span role='status'>").appendTo(pager);
		const next = $("<button type='button'>").text(lang.next).appendTo(pager);
		const table = $("<table class='piece-list'><thead><tr></tr></thead><tbody></tbody></table>").appendTo(content);
		for (const key of ["number", "sources", "file"]) $("<th scope='col'>").text(lang[key]).appendTo(table.find("tr"));
		const rows = table.find("tbody");
		const size = 25;
		let data, indices, page = 0;

		function showPage(number) {
			const total = indices ? indices.length : data.availability.length;
			const pages = Math.ceil(total / size);
			page = Math.max(0, Math.min(pages - 1, number));
			prev.prop("disabled", page === 0);
			next.prop("disabled", page + 1 >= pages);
			counter.text(pages ? (page + 1) + " / " + pages : lang.empty);
			table.toggle(total > 0);
			rows.empty();
			for (let n = page * size; n < Math.min(total, (page + 1) * size); n++) {
				const i = indices ? indices[n] : n;
				const value = data.availability[i];
				const tr = $("<tr>").appendTo(rows);
				$("<td>").text(i + 1).appendTo(tr);
				$("<td>").addClass(value < 0 ? "owned" : value ? "available" : "absent")
					.text(value < 0 ? lang.owned : value ? lang.peers.replace("%n", value) : lang.absent).appendTo(tr);
				if (data.filesAt) {
					const cell = $("<td>").appendTo(tr);
					const files = data.filesAt(i);
					let offset = 0;
					function showFiles() {
						cell.find("button").remove();
						for (const file of files.slice(offset, offset + 10)) {
							const item = $("<div dir='auto'>").text(file.name).appendTo(cell);
							if (file.skipped) $("<small>").text(" " + lang.skipped).appendTo(item);
						}
						offset += 10;
						if (offset < files.length) {
							$("<button type='button'>").text(lang.moreFiles.replace("%n", files.length - offset))
								.on("click", showFiles).appendTo(cell);
						}
					}
					showFiles();
				}
			}
		}

		function list(number) {
			const mode = filter.val();
			indices = null;
			if (mode !== "all") {
				indices = [];
				data.availability.forEach((value, i) => {
					if (mode === "missing" ? value >= 0 : value === 0) indices.push(i);
				});
			}
			showPage(number);
		}

		function draw(first) {
			const keys = ["owned", "available", "absent"];
			summary.empty();
			for (const key of keys) $("<span>").addClass(key).text(lang[key] + " " + data[key]).appendTo(summary);
			const cells = document.createDocumentFragment();
			for (const b of data.blocks) {
				const cell = document.createElement("i");
				// The least available piece takes priority in a combined cell.
				cell.className = b.absent ? "absent" : b.available ? "available" : "owned";
				const range = b.start + 1 === b.end ? String(b.end) : (b.start + 1) + "–" + b.end;
				cell.title = lang.number + " " + range + " · " + keys.map(key => lang[key] + " " + b[key]).join(" · ");
				cells.appendChild(cell);
			}
			map.empty().append(cells);
			const notes = [data.paused ? lang.paused : lang.note];
			if (!data.filesAt) notes.push(lang.noFiles);
			if (data.blocks.length < data.availability.length) notes.push(lang.combined);
			note.text(notes.join(" "));
			table.find("th").last().toggle(!!data.filesAt);
			if (first) filter.val(data.absent + data.available ? "missing" : "all");
			list(page);
		}

		async function load() {
			if (refresh.prop("disabled")) return;
			refresh.prop("disabled", true);
			status.text(lang.loading);
			content.prop("hidden", true);
			try {
				const first = !data;
				data = await read(hash);
				if (!box[0].open) return;
				title.text(data.name);
				draw(first);
				status.text("");
				content.prop("hidden", false);
			} catch (error) {
				status.text(client.inspector.errorText(lang, error));
			} finally {
				refresh.prop("disabled", false);
			}
		}

		prev.on("click", () => showPage(page - 1));
		next.on("click", () => showPage(page + 1));
		filter.on("change", () => list(0));
		refresh.on("click", load);
		load();
	}

	client.pieces = { analyse, read, open };
})(transmission);
