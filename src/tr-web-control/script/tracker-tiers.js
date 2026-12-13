// Use trackerList for editing. trackerStats can include the session's public
// defaults, which must never be copied into a private torrent's announce list.
(function(client) {
	function parse(value) {
		if (typeof value !== "string") throw new Error("invalid");
		const text = value.replace(/\r\n/g, "\n").replace(/^\n+|\n+$/g, "");
		return text ? text.split(/\n\n+/).map(group => group.split("\n")) : [];
	}

	function address(value) {
		if (typeof value !== "string" || !/^(https?|udp):\/\/[^/]/i.test(value) ||
			/[\s\x00-\x1f\x7f\\]/.test(value)) throw new Error("invalidAddress");
		let url;
		try { url = new URL(value); } catch (_) { throw new Error("invalidAddress"); }
		if (!url.hostname) throw new Error("invalidAddress");
		return url;
	}

	function mask(value) {
		try {
			const url = address(value);
			return url.protocol + "//" + url.host + "/…";
		} catch (_) {
			return "•••";
		}
	}

	function redact(value) {
		return String(value || "").replace(/(?:https?|udp):\/\/[^\s<>"']+/gi, mask)
			.replace(/\b(passkey|authkey|token|api_key|apikey|key)=[^&\s]*/gi, "$1=•••");
	}

	function validate(tiers) {
		const urls = new Set();
		const hosts = new Map();
		for (const [tier, lines] of tiers.entries()) {
			if (!Array.isArray(lines) || !lines.length) throw new Error("emptyTier");
			for (const text of lines) {
				const url = address(text);
				if (urls.has(url.href)) throw new Error("duplicate");
				urls.add(url.href);
				// Both Transmission 4.x branches can combine matching host and
				// path across ports, queries or protocols without warning.
				const key = url.hostname.toLowerCase() + (url.pathname || "/");
				if (hosts.has(key) && hosts.get(key) !== tier) throw new Error("merge");
				hosts.set(key, tier);
			}
		}
	}

	async function read(hash) {
		if (!client.capabilities.trackerTiers) throw new Error("unsupported");
		const row = await client.inspector.read(hash, ["trackerList", "isPrivate", "metadataPercentComplete"]);
		if (row.metadataPercentComplete !== 1) throw new Error("metadata");
		if (typeof row.isPrivate !== "boolean") throw new Error("invalid");
		return { hash, name: row.name, private: row.isPrivate, tiers: parse(row.trackerList) };
	}

	async function hasPublicDefault(urls) {
		const session = await client.rpc("session-get");
		if (!client.rpcCapabilities(session).trackerTiers) throw new Error("changed");
		const defaults = new Set(parse(session["default-trackers"]).flat().map(url => address(url).href));
		return urls.some(url => defaults.has(address(url).href));
	}

	const encode = tiers => tiers.length ? tiers.map(group => group.join("\n")).join("\n\n") + "\n" : "";
	const sorted = tiers => tiers.map(group => [...group].sort());

	// An edit is single-use. The only values put into previews are masked
	// labels. Stable ordinals distinguish different paths on the same host.
	function plan(initial, draft) {
		const { hash, private: isPrivate, tiers } = initial;
		validate(draft);
		const before = encode(tiers);
		const next = encode(draft);
		if (before === next) throw new Error("unchanged");
		const known = new Set(tiers.flat());
		const additions = draft.flat().filter(url => !known.has(url));
		const privateAdd = isPrivate && additions.length > 0;
		const clear = !draft.length;
		const ids = new Map();
		const describe = groups => groups.map(group => group.map(url => {
			if (!ids.has(url)) ids.set(url, ids.size + 1);
			return "#" + ids.get(url) + " " + mask(url);
		}));
		let used = false;
		return {
			privateAdd, clear, before: describe(tiers), after: describe(draft),
			async apply(consent = false) {
				if (used) throw new Error("expired");
				if ((privateAdd || clear) && consent !== true) throw new Error("consent");
				used = true;
				if (privateAdd && await hasPublicDefault(additions)) throw new Error("publicTracker");
				const current = await read(hash);
				if (current.private !== isPrivate || encode(current.tiers) !== before) throw new Error("changed");
				try {
					await client.rpc("torrent-set", { ids: [hash], trackerList: next });
				} catch (error) {
					// No retry after a missing or malformed reply. The daemon may have saved it.
					if (!["offline", "invalid"].includes(error.message)) throw error;
				}
				let result;
				try {
					result = await read(hash);
				} catch (_) {
					throw new Error("unverified");
				}
				if (result.private !== isPrivate) throw new Error("unverified");
				if (encode(result.tiers) === next) return "saved";
				if (encode(sorted(result.tiers)) === encode(sorted(parse(next)))) return "reordered";
				throw new Error("unverified");
			}
		};
	}

	client.trackerTiers = { read, plan, mask, redact, validate, parse, hasPublicDefault };
})(transmission);
