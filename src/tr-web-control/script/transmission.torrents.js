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
	loadSimpleInfo: false,
	activeTorrentCount: 0,
	pausedTorrentCount: 0,
	fields: {
		base: "id,name,status,hashString,totalSize,percentDone,addedDate,trackerStats,leftUntilDone,rateDownload,rateUpload,recheckProgress" + ",rateDownload,rateUpload,peersGettingFromUs,peersSendingToUs,uploadRatio,uploadedEver,downloadedEver,downloadDir,error,errorString,doneDate,queuePosition,activityDate",
		status: "id,name,status,totalSize,percentDone,trackerStats,leftUntilDone,rateDownload,rateUpload,recheckProgress" + ",rateDownload,rateUpload,peersGettingFromUs,peersSendingToUs,uploadRatio,uploadedEver,downloadedEver,error,errorString,doneDate,queuePosition,activityDate",
		config: "id,name,downloadLimit,downloadLimited,peer-limit,seedIdleLimit,seedIdleMode,seedRatioLimit,seedRatioMode,uploadLimit,uploadLimited"
	},
	// List of all the torrents that have been acquired
	datas: {},
	// The list of recently acquired torrents
	recently: null,
	// The recently removed seed
	removed: null,
	// Whether the torrents are being changed
	isRecentlyActive: false,
	// New torrents
	newIds: new Array(),
	btItems: [],
	getallids: function(callback, ids, moreFields) {
		var tmp = this.fields.base;
		if (this.loadSimpleInfo && this.all)
			tmp = this.fields.status;

		var fields = tmp.split(",");
		// A second client can move an existing torrent between refreshes.
		if (transmission.options.getFolders && !fields.includes("downloadDir")) fields.push("downloadDir");
		if ($.isArray(moreFields)) {
			$.unique($.merge(fields, moreFields));
		}
		var args = {
			fields: fields
		};


		this.isRecentlyActive = false;
		// If it has been acquired
		if (this.all && ids == undefined) {
			args["ids"] = "recently-active";
			this.isRecentlyActive = true;
		} else if (ids) {
			args["ids"] = ids;
		}
		if (!this.all) {
			this.all = {};
		}
		transmission.exec({
			method: "torrent-get",
			arguments: args
		}, function(data) {
			if (data.result == "success") {
				transmission.torrents.newIds.length = 0;
				transmission.torrents.loadSimpleInfo = true;
				transmission.torrents.recently = data.arguments.torrents;
				transmission.torrents.removed = data.arguments.removed;
				transmission.torrents.splitid();
				if (callback) {
					callback(data.arguments.torrents);
				}
			} else {
				transmission.torrents.datas = null;
				if (callback) {
					callback(null);
				}
			}

		});
	},
	// The IDs are sorted according to the torrent status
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
			// If the current torrent is being acquired and there is no such torrent in the previous torrent list, that is, the new torrent needs to be reloaded with the basic information
			if (this.isRecentlyActive && !this.all[item.id]) {
				this.newIds.push(item.id);
			}
			item = $.extend(this.all[item.id], item);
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

		// If there a need to acquire new seeds
		if (this.newIds.length > 0) {
			this.getallids(null, this.newIds);
		}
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
		var trackerStats = item.trackerStats;
		var trackers = [];

		item.leecherCount = 0;
		item.seederCount = 0;

		if (trackerStats.length > 0) {
			var warnings = [];
			for (var index in trackerStats) {
				var trackerInfo = trackerStats[index];
				var lastResult = trackerInfo.lastAnnounceResult.toLowerCase();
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

	search: function(key, source) {
		if (!key) {
			return null;
		}

		if (!source) {
			source = this.all;
		}

		var arrReturn = new Array();
		$.each(source, function(item, i) {
			if (source[item].name.toLowerCase().indexOf(key.toLowerCase()) != -1) {
				arrReturn.push(source[item]);
			}
		});

		this.searchResult = arrReturn;

		return arrReturn;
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
	previewTrackerReplacement: async function(oldUrl, newUrl, rpcVersion) {
		function validUrl(value) {
			if (typeof value !== 'string' || /[\s\x00-\x1f\x7f]/.test(value) || !/^(https?|udp):\/\/[^/]/i.test(value)) {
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
		function request(method, args) {
			return new Promise((resolve, reject) => {
				// RPC messages may contain private announce URLs. Never forward them to the dialog.
				const fail = () => reject(new Error('rpc'));
				const sent = transmission.exec({ method, arguments: args }, data => {
					if (data && data.result === 'success') resolve(data.arguments);
					else fail();
				}, null, fail);
				if (sent === false) fail();
			});
		}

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
		async function readOne(hash) {
			const data = await request('torrent-get', { ids: [hash], fields: ['hashString', field] });
			const row = data.torrents.find(item => item.hashString === hash);
			return row ? list(row) : null;
		}

		const data = await request('torrent-get', { fields: ['id', 'name', 'hashString', field] });
		const jobs = [];
		for (const row of data.torrents) {
			const before = list(row);
			if (!before.some(item => address(item) === oldUrl)) continue;
			if (!/^[0-9a-f]{40}$/i.test(row.hashString)) throw new Error('read');
			jobs.push({ id: row.id, name: row.name, hash: row.hashString, before });
		}

		async function replace({ hash, before }) {
			if (before.some(item => address(item) === newUrl)) return 'duplicate';
			if (modern && wouldMerge(before)) return 'conflict';
			const current = await readOne(hash);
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
				after = await readOne(hash);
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
			matches: jobs.map(({ id, name }) => ({ id, name })),
			async apply(progress) {
				if (used) throw new Error('expired');
				used = true;
				const results = [];
				let next = 0;
				async function worker() {
					while (next < jobs.length) {
						const job = jobs[next++];
						let reason;
						try {
							reason = await replace(job);
						} catch (_) {
							reason = 'read';
						}
						const skipped = ['changed', 'duplicate', 'conflict'].includes(reason);
						const succeeded = reason === 'success' || reason === 'reordered';
						const status = skipped ? 'skipped' : succeeded ? 'success' : 'failed';
						results.push({ id: job.id, name: job.name, status, reason });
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
