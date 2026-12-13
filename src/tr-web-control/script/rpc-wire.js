// The UI uses the original RPC names. Only translate protocol keys, the fields
// selector, the special ID selector and table headers. Never rewrite user data.
var rpcWire = (function() {
	const unchanged = new Set([
		"sequential_download", "sequential_download_from_piece", "preferred_transports", "ip_protocol",
		"begin_piece", "end_piece", "peer_id", "bytes_to_client", "bytes_to_peer", "downloader_count"
	]);
	const hyphenated = new Set([
		"current_stats", "cumulative_stats", "torrent_added", "torrent_duplicate", "peer_limit",
		"primary_mime_type", "file_count", "port_is_open", "size_bytes", "blocklist_size"
	]);

	function snake(key) {
		if (key === "cache-size-mb") return "cache_size_mib";
		if (key === "isUTP") return "is_utp";
		return key.replace(/-/g, "_").replace(/[A-Z]/g, c => "_" + c.toLowerCase());
	}

	function original(method, key) {
		if (!key.includes("_") || unchanged.has(key)) return key;
		if (key === "cache_size_mib") return "cache-size-mb";
		if (key === "is_utp") return "isUTP";
		if (method === "free-space" && key === "total_size") return key;
		if (hyphenated.has(key) || key.startsWith("speed_limit_") ||
			(method === "session-get" && key !== "seed_ratio_limit" && key !== "seed_ratio_limited")) {
			return key.replace(/_/g, "-");
		}
		return key.replace(/_([a-z])/g, (_, c) => c.toUpperCase());
	}

	function request(config, id) {
		const params = {};
		for (const [key, value] of Object.entries(config.arguments || {})) {
			if (key === "fields") params.fields = value.map(snake);
			else if (key === "ids" && value === "recently-active") params.ids = "recently_active";
			else if (config.method === "session-set" && key === "encryption" && value === "tolerated") params.encryption = "allowed";
			else params[snake(key)] = value;
		}
		return { jsonrpc: "2.0", id, method: snake(config.method), params };
	}

	const object = value => value !== null && typeof value === "object" && !Array.isArray(value);

	function decode(method, result) {
		// Cache per response, including nested keys shared by thousands of trackers.
		const names = new Map();
		function key(name) {
			if (typeof name !== "string") throw new Error("invalid");
			if (!names.has(name)) names.set(name, original(method, name));
			return names.get(name);
		}
		function visit(value) {
			if (Array.isArray(value)) {
				for (let i = 0; i < value.length; i++) {
					if (value[i] && typeof value[i] === "object") value[i] = visit(value[i]);
				}
				return value;
			}
			if (!object(value)) return value;
			const converted = {};
			for (const name of Object.keys(value)) {
				const field = key(name);
				if (field === "__proto__" || Object.prototype.hasOwnProperty.call(converted, field)) throw new Error("invalid");
				converted[field] = visit(value[name]);
			}
			return converted;
		}
		if (method === "session-get" && result.encryption === "allowed") result.encryption = "tolerated";
		if (method === "torrent-get" && Array.isArray(result.torrents)) {
			const rows = result.torrents;
			const table = Array.isArray(rows[0]);
			if (table) rows[0] = rows[0].map(key);
			// Only the top-level wanted array used 0/1. fileStats[].wanted
			// has always been a boolean. Skip the extra pass on list tables.
			const wanted = table ? rows[0].indexOf("wanted") : "wanted";
			if (wanted !== -1) {
				for (let i = table ? 1 : 0; i < rows.length; i++) {
					const flags = rows[i]?.[wanted];
					if (Array.isArray(flags)) rows[i][wanted] = flags.map(flag => typeof flag === "boolean" ? +flag : flag);
				}
			}
		}
		return visit(result);
	}

	function response(method, id, reply) {
		if (!object(reply) || reply.jsonrpc !== "2.0" || reply.id !== id ||
			("error" in reply) === ("result" in reply)) throw new Error("invalid");
		if ("error" in reply) {
			const error = reply.error;
			if (!Number.isInteger(error?.code) || typeof error.message !== "string") throw new Error("invalid");
			if (method === "port-test" && /No Response \(0\)/i.test(error.data?.error_string || error.message)) {
				throw new Error("noResponse");
			}
			throw new Error("rejected");
		}
		if (!object(reply.result)) throw new Error("invalid");
		return { result: "success", arguments: decode(method, reply.result) };
	}
	return { request, response };
})();
