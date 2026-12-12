// Desktop bandwidth groups. Use the legacy RPC spelling on both 4.0 and 4.1.
(function(client) {
	const flags = ["honorsSessionLimits", "speed-limit-up-enabled", "speed-limit-down-enabled"];
	const limits = ["speed-limit-up", "speed-limit-down"];
	const fields = flags.concat(limits);

	function requireSupport() {
		if (!client.capabilities.bandwidthGroups) throw new Error("unsupported");
	}

	function valid(group) {
		return typeof group?.name === "string" && group.name.length > 0 && !group.name.includes("\0") &&
			flags.every(key => typeof group[key] === "boolean") &&
			limits.every(key => Number.isFinite(group[key]) && group[key] >= 0);
	}

	function matches(group, expected) {
		return group?.name === expected.name && fields.every(key => group[key] === expected[key]);
	}

	async function readGroups() {
		requireSupport();
		const { group } = await client.rpc("group-get");
		if (!Array.isArray(group)) throw new Error("invalid");
		const groups = new Map();
		for (const item of group) {
			if (!valid(item) || groups.has(item.name)) throw new Error("invalid");
			groups.set(item.name, item);
		}
		return groups;
	}

	// A failed transport can still mean a committed change. Verify once, never replay.
	async function write(method, args) {
		requireSupport();
		try {
			await client.rpc(method, args);
		} catch (error) {
			if (error.message !== "offline" && error.message !== "invalid") throw error;
		}
	}

	async function saveGroup(previous, draft) {
		requireSupport();
		if (!valid(draft) || (!previous && !draft.name.trim()) ||
			(previous && previous.name !== draft.name)) throw new Error("invalid");
		const patch = { name: draft.name };
		for (const key of fields) {
			if (previous?.[key] !== draft[key]) patch[key] = draft[key];
		}
		for (const key of limits) {
			const invalidRate = key in patch && (!Number.isSafeInteger(patch[key]) || patch[key] > 2147483647);
			if (invalidRate || (draft[key + "-enabled"] && draft[key] === 0)) throw new Error("badLimit");
		}
		const current = (await readGroups()).get(draft.name);
		if (previous ? !matches(current, previous) : current) throw new Error("changed");
		if (Object.keys(patch).length === 1) return current;
		await write("group-set", patch);
		const saved = (await readGroups()).get(draft.name);
		if (!matches(saved, draft)) throw new Error("failed");
		return saved;
	}

	async function readMembers(hashes, allowMissing = false) {
		requireSupport();
		if (!Array.isArray(hashes) || !hashes.length || hashes.some(hash =>
			typeof hash !== "string" || !/^[a-f0-9]{40}$/.test(hash))) throw new Error("invalid");
		const ids = new Set(hashes);
		if (ids.size !== hashes.length) throw new Error("invalid");
		const { torrents } = await client.rpc("torrent-get", {
			ids: hashes, fields: ["hashString", "name", "group"]
		});
		if (!Array.isArray(torrents)) throw new Error("invalid");
		const rows = new Map();
		for (const row of torrents) {
			if (!ids.has(row?.hashString) || rows.has(row.hashString) ||
				typeof row.name !== "string" || typeof row.group !== "string") throw new Error("invalid");
			rows.set(row.hashString, row);
		}
		if (!allowMissing && rows.size !== hashes.length) throw new Error("changed");
		return hashes.map(hash => rows.get(hash));
	}

	async function moveMembers(preview, target) {
		requireSupport();
		if (!Array.isArray(preview) || !preview.length || preview.some(row => typeof row?.group !== "string") ||
			(target !== null && !valid(target))) throw new Error("invalid");
		if (target && !matches((await readGroups()).get(target.name), target)) throw new Error("changed");
		const group = target ? target.name : "";
		const current = await readMembers(preview.map(row => row.hashString), true);
		const ids = [];
		const pending = [];
		const results = preview.map((row, i) => {
			if (row.group !== current[i]?.group) return "changed";
			if (row.group === group) return "unchanged";
			ids.push(row.hashString);
			pending.push(i);
			return "failed";
		});
		if (ids.length) {
			await write("torrent-set", { ids, group });
			const saved = await readMembers(ids, true);
			saved.forEach((row, i) => {
				if (row?.group === group) results[pending[i]] = "saved";
			});
		}
		return results;
	}

	// The regular torrent snapshot is enough for filters. Fetch empty groups on demand.
	function index(all) {
		const views = new Map();
		if (!client.capabilities.bandwidthGroups) return views;
		function view(id, name) {
			if (!views.has(id)) views.set(id, { name, size: 0, torrents: [] });
			return views.get(id);
		}
		const empty = view("bw-empty");
		const groups = new Map();
		for (const row of Object.values(all)) {
			const name = row.group;
			if (name && typeof name === "string" && !groups.has(name)) {
				groups.set(name, view(client.torrents.viewId("bw", name), name));
			}
			const item = name === "" ? empty : groups.get(name) || view("bw-unknown");
			item.torrents.push(row);
			item.size += row.totalSize;
		}
		return views;
	}

	client.bandwidth = { index, readGroups, saveGroup, readMembers, moveMembers };
})(transmission);
