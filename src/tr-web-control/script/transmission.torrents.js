// Torrent related information
transmission.torrents = {
	all: null,
	puased: null,
	downloading: null,
	actively: null,
	searchResult: null,
	error: null,
	warning: null,
	folders: {},
	status: {},
	count: 0,
	totalSize: 0,
	activeTorrentCount: 0,
	pausedTorrentCount: 0,
	fields: {
		base: "id,name,status,hashString,totalSize,percentDone,addedDate,trackerStats,leftUntilDone,rateDownload,rateUpload,recheckProgress" + ",rateDownload,rateUpload,peersGettingFromUs,peersSendingToUs,uploadRatio,uploadedEver,downloadedEver,downloadDir,error,errorString,doneDate,queuePosition,activityDate",
		status: "id,name,status,hashString,addedDate,totalSize,percentDone,trackerStats,leftUntilDone,rateDownload,rateUpload,recheckProgress" + ",rateDownload,rateUpload,peersGettingFromUs,peersSendingToUs,uploadRatio,uploadedEver,downloadedEver,error,errorString,doneDate,queuePosition,activityDate",
		config: "id,name,downloadLimit,downloadLimited,peer-limit,seedIdleLimit,seedIdleMode,seedRatioLimit,seedRatioMode,uploadLimit,uploadLimited"
	},
	// List of all the torrents that have been acquired
	datas: {},
	// The list of recently acquired torrents
	recently: null,
	// The recently removed seed
	removed: null,
	// A table starts with column names; the daemon chooses their order.
	// Accept object replies from older servers and proxies that ignore format.
	unpackRows: function(rows, fields) {
		if (!Array.isArray(rows)) throw new Error("invalid");
		if (!Array.isArray(rows[0])) return rows;
		const columns = rows[0];
		if (columns.length !== fields.length || new Set(columns).size !== columns.length ||
			columns.some(key => !fields.includes(key)) ||
			!["id", "name", "status", "totalSize", "hashString"].every(key => columns.includes(key))) {
			throw new Error("invalid");
		}
		const result = [];
		for (let i = 1; i < rows.length; i++) {
			const values = rows[i];
			if (!Array.isArray(values) || values.length !== columns.length) throw new Error("invalid");
			const row = {};
			for (let j = 0; j < columns.length; j++) row[columns[j]] = values[j];
			result.push(row);
		}
		return result;
	},
	// Reuse only the current in-memory snapshot. Resolve misses in batches
	// before publishing any changes, and never match by numeric ID alone.
	fillTrackerStats: async function(rows) {
		const pending = [];
		for (const row of rows) {
			const old = this.all[row.id];
			if (old && old.hashString === row.hashString && Number.isInteger(row.editDate) &&
				old.editDate === row.editDate && old.status === row.status && old.totalSize === row.totalSize &&
				!row.error && !old.error && !("warning" in old) && old.errorString === row.errorString &&
				// A queued or in-flight announce can fail with no change to row.error.
				Array.isArray(old.trackerStats) && !old.trackerStats.some(stat =>
					stat.announceState === transmission._trackerStatus.queued ||
					stat.announceState === transmission._trackerStatus.active)) {
				row.trackerStats = old.trackerStats;
			} else {
				pending.push(row);
			}
		}
		for (let i = 0; i < pending.length; i += 256) {
			const batch = new Map(pending.slice(i, i + 256).map(row => [row.id, row]));
			const data = await transmission.rpc("torrent-get", {
				ids: [...batch.keys()], fields: ["id", "hashString", "trackerStats"]
			});
			if (!Array.isArray(data?.torrents)) throw new Error("invalid");
			for (const item of data.torrents) {
				const row = batch.get(item?.id);
				if (!row || item.hashString !== row.hashString || !Array.isArray(item.trackerStats)) {
					throw new Error("invalid");
				}
				row.trackerStats = item.trackerStats;
				batch.delete(item.id);
			}
			if (batch.size) throw new Error("invalid");
		}
	},
	// Apply a snapshot only after a successful read. A reconnect needs a full
	// snapshot because recently-active may no longer include older removals.
	readRows: async function(ids, moreFields, forceFull = false, reuse = false) {
		const full = forceFull || !this.all;
		const incremental = !full && ids == null;
		const fields = (full ? this.fields.base : this.fields.status).split(",");
		if (transmission.options.getFolders) fields.push("downloadDir");
		const serverLabels = transmission.options.getServerLabels && transmission.capabilities.labels;
		if (serverLabels) fields.push("labels");
		if (transmission.capabilities.sequentialDownload) fields.push("sequential_download");
		if (transmission.bandwidth && transmission.capabilities.bandwidthGroups) fields.push("group");
		const sessionId = transmission.SessionId;
		const args = { fields: [...new Set(fields.concat(moreFields || []))] };
		if (transmission.capabilities.torrentTable) {
			args.format = "table";
			if (!args.fields.includes("editDate")) args.fields.push("editDate");
			if (reuse && this.all && !moreFields?.includes("trackerStats")) {
				args.fields = args.fields.filter(key => key !== "trackerStats");
			}
		}
		if (!full) args.ids = incremental ? "recently-active" : ids;
		const data = await transmission.rpc("torrent-get", args);
		const rows = this.unpackRows(data?.torrents, args.fields);
		if (rows.some(row =>
			!row || !Number.isInteger(row.id) || typeof row.name !== "string" ||
			typeof row.hashString !== "string" || !row.hashString ||
			!Number.isFinite(row.totalSize) || !Number.isInteger(row.status)) ||
			(data.removed != null && !Array.isArray(data.removed))) throw new Error("invalid");
		if (!args.fields.includes("trackerStats")) {
			if (sessionId === transmission.SessionId) await this.fillTrackerStats(rows);
			if (sessionId !== transmission.SessionId) return this.readRows(ids, moreFields, true);
		}
		// Reject malformed tracker objects before splitid mutates live indexes.
		if (rows.some(row => row.trackerStats != null && (!Array.isArray(row.trackerStats) ||
			row.trackerStats.some(item => typeof item?.host !== "string" ||
				(item.lastAnnounceResult != null && typeof item.lastAnnounceResult !== "string"))))) {
			throw new Error("invalid");
		}
		// The existing "labels" column holds browser-local numeric indices.
		for (const row of rows) {
			if (serverLabels) row.serverLabels = this.validLabels(row.labels) ? row.labels : null;
			delete row.labels;
		}
		return { rows, full, incremental, removed: data.removed || [] };
	},
	getallids: async function(callback, ids, moreFields, forceFull = false, reuse = false) {
		const { rows, full, incremental, removed } = await this.readRows(ids, moreFields, forceFull, reuse);
		if (full) {
			this.all = {};
			this.datas = {};
		}
		this.recently = rows;
		this.removed = removed;
		// An empty snapshot clears the library. Only an empty delta is a no-op.
		if (!incremental || this.recently.length || this.removed.length) this.splitid();
		if (callback) callback(rows);
		return rows;
	},
	// These scalar settings share the same selection and readback rules. Never
	// accept arbitrary RPC keys or an empty ids array (which can mean all tasks).
	selectionType: function(field) {
		if (field === "group" && transmission.capabilities.bandwidthGroups) return "string";
		if (field === "sequential_download" && transmission.capabilities.sequentialDownload) return "boolean";
		throw new Error("unsupported");
	},
	readSelection: async function(hashes, field, allowMissing = false) {
		const type = this.selectionType(field);
		if (!Array.isArray(hashes) || !hashes.length || hashes.some(hash =>
			typeof hash !== "string" || !/^[a-f0-9]{40}$/.test(hash))) throw new Error("invalid");
		const ids = new Set(hashes);
		if (ids.size !== hashes.length) throw new Error("invalid");
		const { torrents } = await transmission.rpc("torrent-get", {
			ids: hashes, fields: ["hashString", "name", field]
		});
		if (!Array.isArray(torrents)) throw new Error("invalid");
		const rows = new Map();
		for (const row of torrents) {
			if (!ids.has(row?.hashString) || rows.has(row.hashString) ||
				typeof row.name !== "string" || typeof row[field] !== type) throw new Error("invalid");
			rows.set(row.hashString, row);
		}
		if (!allowMissing && rows.size !== hashes.length) throw new Error("changed");
		return hashes.map(hash => rows.get(hash));
	},
	updateSelection: async function(preview, field, value) {
		const type = this.selectionType(field);
		if (typeof value !== type || !Array.isArray(preview) || !preview.length ||
			preview.some(row => typeof row?.[field] !== type)) throw new Error("invalid");
		const current = await this.readSelection(preview.map(row => row.hashString), field, true);
		const ids = [];
		const pending = [];
		const results = preview.map((row, i) => {
			if (row[field] !== current[i]?.[field]) return "changed";
			if (row[field] === value) return "unchanged";
			ids.push(row.hashString);
			pending.push(i);
			return "failed";
		});
		if (ids.length) {
			this.selectionType(field);
			try {
				await transmission.rpc("torrent-set", { ids, [field]: value });
			} catch (error) {
				// The write may have succeeded. Read back once without replaying.
				if (!["offline", "invalid"].includes(error.message)) throw error;
			}
			const saved = await this.readSelection(ids, field, true);
			saved.forEach((row, i) => {
				if (row?.[field] === value) results[pending[i]] = "saved";
			});
		}
		return results;
	},
	validLabels: function(labels) {
		return Array.isArray(labels) && labels.every(label => typeof label === "string") &&
			new Set(labels).size === labels.length;
	},
	labelId: function(name) {
		return this.viewId("sl", name);
	},
	viewId: function(prefix, name) {
		// Stable, selector-safe IDs. Do not case-fold or strip path separators.
		return prefix + "-key-" + Array.from(name, ch => ch.codePointAt(0).toString(16)).join("-");
	},
	indexServerLabels: function() {
		const views = new Map();
		if (!transmission.capabilities.labels || !transmission.options.getServerLabels) return views;
		const group = (id, name) => {
			if (!views.has(id)) views.set(id, { id, name, size: 0, torrents: [] });
			return views.get(id);
		};
		const tagged = group("sl-tagged");
		const empty = group("sl-empty");
		function add(view, torrent) {
			view.torrents.push(torrent);
			view.size += torrent.totalSize;
		}
		const names = new Map();
		for (const torrent of Object.values(this.all)) {
			const labels = torrent.serverLabels;
			if (!labels) {
				add(group("sl-unknown"), torrent);
				continue;
			}
			add(labels.length ? tagged : empty, torrent);
			for (const name of labels) {
				if (!names.has(name)) names.set(name, group(this.labelId(name), name));
				add(names.get(name), torrent);
			}
		}
		return views;
	},
	planLabelMigration: function(rows, config) {
		return rows.map(row => {
			const indices = config.labelMaps[row.hashString];
			const additions = new Set();
			for (const index of Array.isArray(indices) ? indices : []) {
				if (!/^(0|[1-9]\d*)$/.test(String(index))) continue;
				const value = config.labels[index]?.name;
				if (typeof value !== "string") continue;
				const label = value.trim();
				if (label && !row.labels.includes(label)) additions.add(label);
			}
			return { ...row, additions: [...additions] };
		});
	},
	readServerLabels: async function(hashes) {
		if (!transmission.capabilities.labels || !Array.isArray(hashes) || !hashes.length ||
			hashes.some(hash => typeof hash !== "string" || !/^[a-f0-9]{40}$/i.test(hash)) ||
			new Set(hashes).size !== hashes.length) throw new Error("invalid");
		const { torrents } = await transmission.rpc("torrent-get", {
			ids: hashes, fields: ["hashString", "name", "labels"]
		});
		const byHash = new Map(torrents.map(row => [row.hashString, row]));
		if (torrents.length !== hashes.length || hashes.some(hash => !byHash.has(hash))) {
			throw new Error("changed");
		}
		return hashes.map(hash => {
			const row = byHash.get(hash);
			if (!this.validLabels(row.labels) || typeof row.name !== "string") throw new Error("invalid");
			return row;
		});
	},
	changeServerLabels: async function(preview, action, label, { signal, onProgress } = {}) {
		if (!transmission.capabilities.labels || !Array.isArray(preview) || !preview.length ||
			preview.some(row => !/^[a-f0-9]{40}$/i.test(row?.hashString) || !this.validLabels(row.labels)) ||
			new Set(preview.map(row => row.hashString)).size !== preview.length) {
			throw new Error("invalid");
		}
		if (action === "merge") {
			if (preview.some(row => !this.validLabels(row.additions) || row.additions.some(s => !s.trim()))) {
				throw new Error("invalid");
			}
		} else if (!["add", "remove"].includes(action) || typeof label !== "string" || !label.trim()) {
			throw new Error("invalid");
		}
		const equal = (a, b) => a.length === b.length && a.every(value => b.includes(value));
		const apply = async row => {
			const ids = [row.hashString];
			// torrent-set replaces the entire array. Recheck each individual
			// torrent just before writing to preserve edits by other clients.
			const [current] = await this.readServerLabels(ids);
			if (signal?.aborted) return "cancelled";
			if (!equal(current.labels, row.labels)) return "changed";
			const additions = action === "merge" ? row.additions : [label];
			const labels = action === "remove" ? current.labels.filter(value => value !== label) :
				[...new Set([...current.labels, ...additions])];
			if (equal(current.labels, labels)) return "unchanged";
			try {
				await transmission.rpc("torrent-set", { ids, labels });
			} catch (error) {
				if (!["offline", "invalid"].includes(error.message)) throw error;
			}
			// A write may have succeeded. Even after Stop, verify it once without replaying.
			const [saved] = await this.readServerLabels(ids);
			return equal(saved.labels, labels) ? "saved" : "failed";
		};
		const results = Array(preview.length).fill("cancelled");
		for (const [i, row] of preview.entries()) {
			if (signal?.aborted) break;
			try {
				results[i] = await apply(row);
			} catch (error) {
				if (error.message === "offline" || error.message === "auth") {
					return results.fill("failed", i);
				}
				results[i] = error.message === "changed" ? "changed" : "failed";
			}
			if (results[i] !== "cancelled") onProgress?.(i + 1, results[i]);
		}
		return results;
	},
	splitid: function() {
		// Downloading
		this.downloading = new Array();
		// Paused
		this.puased = new Array();
		// Active lately
		this.actively = new Array();
		// With Errors
		this.error = new Array();
		// With Warnings
		this.warning = new Array();
		this.btItems = new Array();
		// All download directories used by current torrents
		if (transmission.downloadDirs == undefined){
			transmission.downloadDirs = new Array();
		}

		var _Status = transmission._status;
		this.status = {};
		transmission.trackers = {};
		this.totalSize = 0;
		this.folders = {};
		this.count = 0;

		const byPath = new Map();
		const encoder = new Base64();

		// Merge two numbers
		for (var index in this.recently) {
			var item = this.recently[index];
			this.datas[item.id] = item;
		}

		var removed = new Array();

		// Remove the torrents that have been removed
		for (var index in this.removed) {
			var item = this.removed[index];
			removed.push(item);
		}

		// Torrents are classified
		for (var index in this.datas) {
			var item = this.datas[index];
			if (!item) {
				return;
			}
			if ($.inArray(item.id, removed) != -1 && removed.length > 0) {
				if (this.all[item.id]) {
					this.all[item.id] = null;
					delete this.all[item.id];
				}
				this.datas[index] = null;
				delete this.datas[index];

				continue;
			}
			const old = this.all[item.id];
			if (old && old.hashString === item.hashString) item = $.extend(old, item);
			// 没有活动数据时，将分享率标记为 -1
			if (item.uploadedEver == 0 && item.downloadedEver == 0) {
				item.uploadRatio = -1;
			}
			// 转为数值
			item.uploadRatio = parseFloat(item.uploadRatio);
			item.infoIsLoading = false;
			var type = this.status[item.status];
			this.addTracker(item);
			if (!type) {
				this.status[item.status] = new Array();
				type = this.status[item.status];
			}

			// Total size
			this.totalSize += item.totalSize;

			// Time left
			if (item.rateDownload > 0 && item.leftUntilDone > 0) {
				item["remainingTime"] = Math.floor(item.leftUntilDone / item.rateDownload * 1000);
			} else if (item.rateDownload == 0 && item.leftUntilDone == 0 && item.totalSize != 0) {
				item["remainingTime"] = 0;
			} else {
				// ~100 years
				item["remainingTime"] = 3153600000000;
			}


			type.push(item);
			// The seed for which the error occurred
			if (item.error != 0) {
				this.error.push(item);
			}

			// There is currently a number of seeds
			if (item.rateUpload > 0 || item.rateDownload > 0) {
				this.actively.push(item);
			}

			switch (item.status) {
				case _Status.stopped:
					this.puased.push(item);
					break;

				case _Status.download:
					this.downloading.push(item);
					break;
			}

			this.all[item.id] = item;

			if (item.downloadDir && $.inArray(item.downloadDir, transmission.downloadDirs) == -1) {
				transmission.downloadDirs.push(item.downloadDir);
			}
			if (transmission.options.getFolders && item.downloadDir) {
				this.addFolder(item, byPath, encoder);
			}

			this.count++;

		}
		transmission.downloadDirs = transmission.downloadDirs.sort();
		this.labelViews = this.indexServerLabels();
		if (transmission.bandwidth) this.bandwidthViews = transmission.bandwidth.index(this.all);

	},
	// Build each prefix once. Labels and native download paths are separate from
	// the normalized path used for matching and its URL-safe EasyUI identifier.
	addFolder: function(item, byPath, encoder) {
		const dir = item.downloadDir.replace(/\\/g, "/");
		const parts = dir.split("/").filter(Boolean);
		const unc = dir.startsWith("//") && !dir.startsWith("///") && parts.length;
		let path = unc ? "//" : dir.startsWith("/") ? "/" : "";
		if (!parts.length) parts.push("/");
		let parentid = "folders";
		for (const [index, name] of parts.entries()) {
			if (name !== "/") {
				if (path && !path.endsWith("/")) path += "/";
				path += name;
				if (!index && /^[a-z]:\//i.test(dir)) path += "/";
			}
			let folder = byPath.get(path);
			if (!folder) {
				// Encode the entire path including separators. Do not collapse +, / and = to one character.
				const key = encoder.encode(JSON.stringify(path)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
				folder = {
					nodeid: "folders-v2-" + key, parentid, path, name,
					downDir: item.downloadDir.includes("\\") ? path.replace(/\//g, "\\") : path,
					get count() { return this.torrents.length; },
					torrents: [], size: 0, direct: { torrents: [], size: 0 }
				};
				byPath.set(path, folder);
				this.folders[folder.nodeid] = folder;
			}
			folder.torrents.push(item);
			folder.size += item.totalSize;
			if (index === parts.length - 1) {
				folder.direct.torrents.push(item);
				folder.direct.size += item.totalSize;
			}
			parentid = folder.nodeid;
		}
	},
	folderView: function(id, hideSubfolders) {
		const folder = this.folders[id];
		return folder && hideSubfolders ? folder.direct : folder;
	},
	addTracker: function(item) {
		var trackerStats = Array.isArray(item.trackerStats) ? item.trackerStats : [];
		var trackers = [];

		// Derived values must disappear when a tracker recovers or is removed.
		delete item.warning;
		delete item.nextAnnounceTime;
		if (!trackerStats.length) {
			delete item.leecher;
			delete item.seeder;
			delete item.trackers;
		}
		item.leecherCount = 0;
		item.seederCount = 0;

		if (trackerStats.length > 0) {
			var warnings = [];
			for (var index in trackerStats) {
				var trackerInfo = trackerStats[index];
				var lastResult = (trackerInfo.lastAnnounceResult || "").toLowerCase();
				var hostName = trackerInfo.host.getHostName();
				var trackerUrl = hostName.split(".");
				if ($.inArray(trackerUrl[0], "www,tracker,announce".split(",")) != -1) {
					trackerUrl.shift();
				}

				var name = trackerUrl.join(".");
				var id = "tracker-" + name.replace(/\./g, "-");
				var tracker = transmission.trackers[id];
				if (!tracker) {
					transmission.trackers[id] = {
						count: 0,
						torrents: new Array(),
						size: 0,
						connected: true,
						isBT: (trackerStats.length>5)
					};
					tracker = transmission.trackers[id];
				}

				tracker["name"] = name;
				tracker["nodeid"] = id;
				tracker["host"] = trackerInfo.host;

				// 判断当前tracker状态
				if (!trackerInfo.lastAnnounceSucceeded && trackerInfo.announceState != transmission._trackerStatus.inactive) {
					warnings.push(trackerInfo.lastAnnounceResult);

					if (lastResult == "could not connect to tracker") {
						tracker.connected = false;
					}
				}

				if (tracker.torrents.indexOf(item)==-1) {
					tracker.torrents.push(item);
					tracker.count++;
					tracker.size += item.totalSize;
				}
				
				item.leecherCount += trackerInfo.leecherCount;
				item.seederCount += trackerInfo.seederCount;
				if (trackers.indexOf(name)==-1) {
					trackers.push(name);
				}
			}

			if (trackerStats.length>5) {
				this.btItems.push(item);
			}

			if (warnings.length == trackerStats.length) {
				if ((warnings.join(";")).replace(/;/g,"") == ""){
					item["warning"] = "";
				} else {
					item["warning"] = warnings.join(";");
				}
				// 设置下次更新时间
				if (!item["nextAnnounceTime"])
					item["nextAnnounceTime"] = trackerInfo.nextAnnounceTime;
				else if (item["nextAnnounceTime"] > trackerInfo.nextAnnounceTime)
					item["nextAnnounceTime"] = trackerInfo.nextAnnounceTime;

				this.warning.push(item);
			}

			if (item.leecherCount < 0) item.leecherCount = 0;
			if (item.seederCount < 0) item.seederCount = 0;

			item.leecher = item.leecherCount + " (" + item.peersGettingFromUs + ")";
			item.seeder = item.seederCount + " (" + item.peersSendingToUs + ")";
			item.trackers = trackers.join(";");
		}
	},
	// 获取下载者和做种者数量测试

	getPeers: function(ids) {
		transmission.exec({
			method: "torrent-get",
			arguments: {
				fields: ("peers,peersFrom").split(","),
				ids: ids
			}
		}, function(data) {
			console.log("data:", data);
		});
	},
	// 获取更多信息

	getMoreInfos: function(fields, ids, callback) {
		transmission.exec({
			method: "torrent-get",
			arguments: {
				fields: fields.split(","),
				ids: ids
			}
		}, function(data) {
			if (data.result == "success") {
				if (callback)
					callback(data.arguments.torrents);
			} else if (callback)
				callback(null);
		});
	},
	// 从当前已获取的种子列表中搜索指定关键的种子

	search: function(key, source = this.all) {
		const term = key.toLowerCase();
		this.searchResult = Object.values(source).filter(row => row.name.toLowerCase().includes(term));
		return this.searchResult;
	},
	// 获取指定种子的文件列表

	getFiles: function(id, callback) {
		transmission.exec({
			method: "torrent-get",
			arguments: {
				fields: ("files,fileStats").split(","),
				ids: id
			}
		}, function(data) {
			if (data.result == "success") {
				if (callback)
					callback(data.arguments.torrents);
			} else if (callback)
				callback(null);
		});
	},
	// 获取指定种子的设置信息

	getConfig: function(id, callback) {
		this.getMoreInfos(this.fields.config, id, callback);
	},
	// 获取错误/警告的ID列表

	getErrorIds: function(ignore, needUpdateOnly) {
		var result = new Array();
		var now = new Date();
		if (needUpdateOnly == true) {
			now = now.getTime() / 1000;
		}
		for (var index in this.error) {
			var item = this.error[index];
			if ($.inArray(item.id, ignore) != -1 && ignore.length > 0) {
				continue;
			}
			if (needUpdateOnly == true) {
				// 当前时间没有超过“下次更新时间”时，不需要更新
				if (now < item.nextAnnounceTime) {
					continue;
				}
			}

			// 已停止的種子不計算在內
			if (item.status == transmission._status.stopped) {
				continue;
			}

			result.push(item.id);
		}

		for (var index in this.warning) {
			var item = this.warning[index];
			if ($.inArray(item.id, ignore) != -1 && ignore.length > 0) {
				continue;
			}

			if (needUpdateOnly == true) {
				// 当前时间没有超过“下次更新时间”时，不需要更新
				if (now < item.nextAnnounceTime) {
					continue;
				}
			}
			result.push(item.id);
		}

		return result;
	},
	// Preview from the daemon, not the filtered table. Only the closure keeps the URLs.
	previewTrackerReplacement: async function(oldUrl, newUrl, rpcVersion, hashes) {
		function validUrl(value) {
			if (typeof value !== 'string' || /[\s\x00-\x1f\x7f\\]/.test(value) || !/^(https?|udp):\/\/[^/]/i.test(value)) {
				return false;
			}
			try {
				return !!new URL(value).hostname;
			} catch (_) {
				return false;
			}
		}
		if (!validUrl(oldUrl) || !validUrl(newUrl) || oldUrl === newUrl) {
			throw new Error('invalid');
		}
		if (!Number.isInteger(rpcVersion) || rpcVersion < 14) throw new Error('read');

		const modern = rpcVersion >= 17;
		const field = modern ? 'trackerList' : 'trackers';
		const request = (method, args) => transmission.rpc(method, args);

		// Keep tier boundaries (empty lines) and all unrelated addresses in order.
		function list(row) {
			if (modern) {
				if (typeof row.trackerList !== 'string') throw new Error('read');
				return row.trackerList.replace(/\r\n/g, '\n').split('\n');
			}
			return row.trackers.map(({ id, tier, announce }) => ({ id, tier, announce }));
		}
		function address(item) {
			return modern ? item : item.announce;
		}
		// Transmission 4.x groups trackers by host and path, even across protocols.
		// Avoid a write if this would pull another tracker out of its tier.
		const target = new URL(newUrl);
		function tiers(lines) {
			return lines.join('\n').split('\n\n').map(group => group.split('\n'));
		}
		function wouldMerge(lines) {
			return tiers(lines).some(group => !group.includes(oldUrl) && group.some(url => {
				if (!url) return false;
				const other = new URL(url);
				return other.hostname === target.hostname && other.pathname === target.pathname;
			}));
		}
		// Some daemons sort the replacement within its tier. All other URLs must
		// stay in the same order and the replacement count must match in each tier.
		function onlyMovedReplacement(expected, actual) {
			const groups = tiers(expected);
			const received = tiers(actual);
			const others = group => JSON.stringify(group.filter(url => url !== newUrl));
			return groups.length === received.length && groups.every((group, i) =>
				group.length === received[i].length && others(group) === others(received[i]));
		}
		async function readOne(hash, isPrivate) {
			const data = await request('torrent-get', { ids: [hash], fields: ['hashString', 'isPrivate', field] });
			const row = data.torrents.find(item => item.hashString === hash);
			return row && row.isPrivate === isPrivate ? list(row) : null;
		}

		// Classic previews cover the entire daemon. A scoped replacement must
		// never expand a missing or empty selection into a global operation.
		const selected = hashes === undefined ? null : new Set(hashes);
		if (selected && (!Array.isArray(hashes) || !selected.size || selected.size !== hashes.length ||
			hashes.some(hash => typeof hash !== 'string' || !/^[a-f0-9]{40}$/i.test(hash)))) throw new Error('invalid');
		const data = await request('torrent-get', { ...(selected ? { ids: hashes } : {}),
			fields: ['id', 'name', 'hashString', 'isPrivate', field] });
		if (selected && (data.torrents.length !== selected.size ||
			data.torrents.some(row => !selected.delete(row.hashString)))) throw new Error('changed');
		const jobs = [];
		for (const row of data.torrents) {
			const before = list(row);
			if (!before.some(item => address(item) === oldUrl)) continue;
			if (!/^[0-9a-f]{40}$/i.test(row.hashString)) throw new Error('read');
			if (typeof row.isPrivate !== 'boolean') throw new Error('read');
			jobs.push({ id: row.id, name: row.name, hash: row.hashString, isPrivate: row.isPrivate, before });
		}

		async function replace({ hash, before, isPrivate }, isPublicDefault) {
			if (isPrivate && isPublicDefault) return 'protected';
			if (before.some(item => address(item) === newUrl)) return 'duplicate';
			if (modern && wouldMerge(before)) return 'conflict';
			const current = await readOne(hash, isPrivate);
			if (!current || JSON.stringify(current) !== JSON.stringify(before)) return 'changed';

			const args = { ids: [hash] };
			const expected = current.map(item => address(item) === oldUrl ? newUrl : address(item));
			if (modern) {
				args.trackerList = expected.join('\n');
			} else {
				args.trackerReplace = [];
				for (const item of current) {
					if (item.announce !== oldUrl) continue;
					if (!Number.isInteger(item.id)) return 'read';
					args.trackerReplace.push(item.id, newUrl);
				}
			}

			// A timeout may follow a successful write. Read back once instead of replaying it.
			let acknowledged = true;
			try {
				await request('torrent-set', args);
			} catch (_) {
				acknowledged = false;
			}
			let after;
			try {
				after = await readOne(hash, isPrivate);
			} catch (_) {
				return 'unverified';
			}
			if (!after) return 'unverified';
			// Older daemons can assign fresh IDs when a tracker changes.
			const verified = after.length === before.length && after.every((item, index) =>
				address(item) === expected[index] && (modern || item.tier === before[index].tier));
			if (verified) return 'success';
			if (modern && onlyMovedReplacement(expected, after)) return 'reordered';
			return acknowledged ? 'mismatch' : 'write';
		}

		let used = false;
		return {
			matches: jobs.map(({ id, name, isPrivate }) => ({ id, name, isPrivate })),
			async apply(progress, privateAcknowledged = false) {
				if (used) throw new Error('expired');
				const privateMatch = jobs.some(job => job.isPrivate);
				if (privateMatch && privateAcknowledged !== true) throw new Error('consent');
				used = true;
				const isPublicDefault = modern && privateMatch && await transmission.trackerTiers.hasPublicDefault([newUrl]);
				const results = [];
				let next = 0;
				async function worker() {
					while (next < jobs.length) {
						const job = jobs[next++];
						let reason;
						try {
							reason = await replace(job, isPublicDefault);
						} catch (_) {
							reason = 'read';
						}
						const skipped = ['changed', 'duplicate', 'conflict', 'protected'].includes(reason);
						const succeeded = reason === 'success' || reason === 'reordered';
						const status = skipped ? 'skipped' : succeeded ? 'success' : 'failed';
						results.push({ id: job.id, name: job.name, isPrivate: job.isPrivate, status, reason });
						if (progress) progress(results.length);
					}
				}
				await Promise.all(Array.from({ length: Math.min(4, jobs.length) }, worker));
				return results;
			}
		};
	},

	// 获取磁力链接
	getMagnetLink: function(ids, callback){
		var result = "";
		// is single number
		if(ids.constructor.name != "Array")
			ids = [ids];
		if(ids.length == 0) {
			if(callback) callback(result);
			return;
		}
		// 跳过己获取的
		var req_list = [];
		for(var id in ids){
			id = ids[id];
			if (!this.all[id]) continue;
			if (!this.all[id].magnetLink)
				req_list.push(id)
			else
				result += this.all[id].magnetLink + "\n";
		}
		
		if(req_list.length == 0){
			if(callback) callback(result.trim());
			return;
		}

		transmission.exec({
			method: "torrent-get",
			arguments: {
				fields: [ "id", "magnetLink" ],
				ids: req_list
			}
		}, function(data) {
			if (data.result == "success") {
				for(var item in data.arguments.torrents){
					item = data.arguments.torrents[item];
					transmission.torrents.all[item.id].magnetLink = item.magnetLink;
					result += item.magnetLink + "\n";
				}
				if(callback) callback(result.trim());
			}
		});
	}
};
