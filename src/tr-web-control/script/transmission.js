// transmission RPC 操作类
// 栽培者
var transmission = {
	SessionId: "",
	jsonRpc: false,
	rpcSequence: 0,
	legacyOnly: false,
	isInitialized: false,
	host: "",
	port: "9091",
	path: "/transmission/rpc",
	rpcpath: "../rpc",
	fullpath: "",
	on: {
		postError: null
	},
	username: "",
	password: "",
	// 种子状态
	_status: {
		stopped: 0,
		checkwait: 1,
		check: 2,
		downloadwait: 3,
		download: 4,
		seedwait: 5,
		seed: 6,
		// 自定义状态
		actively: 101
	},
	// TrackerStats' announceState
	_trackerStatus: {
		inactive: 0,
		waiting: 1,
		queued: 2,
		active: 3
	},
	options: {
		getFolders: true,
		getServerLabels: true,
		getTarckers: true
	},
	// Server capabilities, independent of the protocol used for this request.
	// Older daemons only report an integer. If both signals exist, require both.
	capabilities: {},
	validTransports: function(value) {
		return Array.isArray(value) && value.length > 0 && new Set(value).size === value.length &&
			value.every(item => item === "tcp" || item === "utp");
	},
	rpcCapabilities: function(session) {
		const version = session["rpc-version"] ?? session.rpc_version;
		const semver = session["rpc-version-semver"] ?? session.rpc_version_semver;
		const parts = typeof semver === "string" && /^(\d+)\.(\d+)\.\d+$/.exec(semver);
		const supports = (integer, major, minor) => {
			const numbered = Number.isInteger(version);
			if (!numbered && !parts) return false;
			if (numbered && version < integer) return false;
			return !parts || +parts[1] > major || (+parts[1] === major && +parts[2] >= minor);
		};
		return {
			torrentTable: supports(16, 5, 2),
			labels: supports(16, 5, 2),
			addLabels: supports(17, 5, 3),
			bandwidthGroups: supports(17, 5, 3),
			pieceAvailability: supports(17, 5, 3),
			trackerTiers: supports(17, 5, 3),
			filePieces: supports(18, 6, 0),
			portByProtocol: supports(18, 6, 0),
			transportPreferences: supports(18, 6, 0) && this.validTransports(session.preferred_transports),
			sequentialDownload: supports(18, 6, 0),
			jsonRpc2: supports(18, 6, 0)
		};
	},
	headers: {},
	trackers: {},
	islocal: false,
	// The list of directories that currently exist
	downloadDirs: new Array(),
	// Only an explicit session challenge permits retransmitting a write.
	// Never expose the response body, which may contain private announce URLs.
	acceptSession: function(request) {
		const header = "X-Transmission-Session-Id";
		const id = request.status === 409 && request.getResponseHeader(header);
		if (!id) return false;
		const version = request.getResponseHeader("X-Transmission-Rpc-Version");
		if (!this.isInitialized || this.SessionId !== id) {
			this.legacyOnly = false;
			// A proxy can also strip the hint during a token renewal.
			if (!this.isInitialized || version) {
				this.jsonRpc = this.rpcCapabilities({ rpc_version_semver: version }).jsonRpc2;
			}
		}
		this.isInitialized = true;
		this.SessionId = this.headers[header] = id;
		return true;
	},
	errorKind: function(request, event) {
		if (request.status === 401 || request.status === 403) return "auth";
		if (request.status === 409 || event === "parsererror") return "invalid";
		return "offline";
	},
	init: function(config, callback, onError) {
		jQuery.extend(this, config);
		if (this.username && this.password) {
			this.headers.Authorization = "Basic " + new Base64().encode(this.username + ":" + this.password);
		}
		this.fullpath = this.rpcpath;
		this.isInitialized = false;
		delete this.headers["X-Transmission-Session-Id"];
		const fail = onError || this.on.postError || jQuery.noop;
		jQuery.ajax({
			type: "POST", url: this.fullpath, headers: this.headers, timeout: 15000,
			success: () => fail("invalid"),
			error: (request, event) => {
				if (this.acceptSession(request)) {
					if (callback) callback();
				} else fail(this.errorKind(request, event));
			}
		});
	},
	exec: function(config, callback, tags, onError) {
		const fail = kind => {
			if (onError) return onError(kind);
			if (this.on.postError) this.on.postError(kind);
			// Legacy actions release their busy state in the completion callback.
			if (callback) callback({ result: "error", arguments: {} }, tags);
		};
		if (!this.isInitialized) {
			fail("offline");
			return false;
		}
		const method = config.method;
		let renewed = false;
		const send = modern => {
			const payload = modern ? rpcWire.request(config, ++this.rpcSequence) :
				jQuery.extend({ arguments: {}, tag: "" }, config);
			const settings = {
				type: "POST", url: this.fullpath, headers: this.headers,
				timeout: 15000, dataType: "json", contentType: "application/json",
				data: JSON.stringify(payload),
				success: reply => {
					if (modern) {
						// A proxy may advertise a newer daemon than the one it
						// forwards to. Only negotiate on read-only session calls.
						const unsupported = reply?.jsonrpc === "2.0" && reply.id === payload.id &&
							!("result" in reply) && reply.error?.code === -32601 &&
							typeof reply.error.message === "string";
						if ((method === "session-get" || method === "session-stats") &&
							(unsupported || (reply?.jsonrpc == null && reply?.result === "method name not recognized"))) {
							this.legacyOnly = true;
							this.jsonRpc = false;
							return send(false);
						}
						try {
							reply = rpcWire.response(method, payload.id, reply);
						} catch (error) {
							return fail(["rejected", "noResponse"].includes(error.message) ? error.message : "invalid");
						}
					}
					if (!reply || typeof reply.result !== "string") return fail("invalid");
					if (reply.result !== "success") {
						if (method === "port-test" && /No Response \(0\)/i.test(reply.result)) return fail("noResponse");
						return fail("rejected");
					}
					if (method.endsWith("-get") && !reply.arguments) return fail("invalid");
					if (method === "torrent-get" && !Array.isArray(reply.arguments.torrents)) return fail("invalid");
					if (method === "session-get" && Number.isInteger(reply.arguments["rpc-version"])) {
						// Some proxies strip the version header from the first 409.
						this.jsonRpc = !this.legacyOnly && this.rpcCapabilities(reply.arguments).jsonRpc2;
					}
					if (callback) callback(reply, tags);
				},
				error: (request, event) => {
					if (!renewed && this.acceptSession(request)) {
						renewed = true;
						// Retry the exact same body and request ID once, never a
						// different encoding after a timeout or ambiguous response.
						jQuery.ajax(settings);
					} else if (event === "timeout" && method === "port-test") fail("noResponse");
					else fail(this.errorKind(request, event));
				}
			};
			jQuery.ajax(settings);
		};
		send(this.jsonRpc);
	},
	rpc: function(method, args = {}) {
		return new Promise((resolve, reject) => {
			this.exec({ method, arguments: args }, data => resolve(data.arguments), null,
				kind => reject(new Error(kind)));
		});
	},
	getStatus: function(callback) {
		this.exec({ method: "session-stats" }, function(data) {
			if (data.result === "success" && callback) callback(data.arguments);
		});
	},
	getSession: function(callback) {
		this.exec({
			method: "session-get"
		}, function(data) {
			if (data.result == "success") {
				if (callback) {
					callback(data.arguments);
				}
			}
		});
	},
	parseAddLabels: function(text) {
		return [...new Set(text.split(/[,，]/).map(value => value.trim()).filter(Boolean))];
	},
	addOptions: function(labels, sequential) {
		const options = {};
		if (this.capabilities.addLabels && labels?.length) options.labels = labels;
		// Omit the field to inherit the daemon's current default, even for queued URLs.
		if (this.capabilities.sequentialDownload && typeof sequential === "boolean") {
			options.sequential_download = sequential;
		}
		return options;
	},
	saveSession: async function(config, previousSequential, previous = {}) {
		// A fresh read protects settings being edited in two clients. Compare
		// transport arrays in order, since reversing them changes the preference.
		const changed = key => Object.prototype.hasOwnProperty.call(config, key);
		const preferences = "preferred_transports";
		const sequential = "sequential_download";
		const port = "peer-port";
		const random = "peer-port-random-on-start";
		const legacy = "utp-enabled";
		const guarded = [sequential, preferences, port, random, legacy].filter(changed);
		const equal = (a, b) => JSON.stringify(a) === JSON.stringify(b);
		if (changed(sequential) && (!this.capabilities.sequentialDownload ||
			typeof config[sequential] !== "boolean" || typeof previousSequential !== "boolean")) throw new Error("invalid");
		if (changed(preferences) && (!this.capabilities.transportPreferences || !this.validTransports(config[preferences]) ||
			!this.validTransports(previous[preferences]) || changed(legacy))) throw new Error("invalid");
		if (changed(port) && (!Number.isInteger(config[port]) || config[port] < 1 || config[port] > 65535)) throw new Error("invalid");
		if (guarded.length) {
			const current = await this.rpc("session-get");
			const caps = this.rpcCapabilities(current);
			if ((changed(sequential) && !caps.sequentialDownload) || (changed(preferences) && !caps.transportPreferences) ||
				(changed(legacy) && caps.portByProtocol)) throw new Error("changed");
			for (const key of guarded) {
				const original = key === sequential ? previousSequential : previous[key];
				if (original === undefined || !equal(current[key], original)) throw new Error("changed");
			}
			if (changed(port) && current[random] !== previous[random]) throw new Error("changed");
		}
		try {
			await this.rpc("session-set", config);
		} catch (error) {
			// Do not repeat a write after losing the response. Only resolve an
			// ambiguous result when every requested change can be verified.
			if (!guarded.length || guarded.length !== Object.keys(config).length ||
				!["offline", "invalid"].includes(error.message)) throw error;
		}
		const session = await this.rpc("session-get");
		if (!session?.["rpc-version"]) throw new Error("invalid");
		if (guarded.some(key => !equal(session[key], config[key]))) throw new Error("unverified");
		return session;
	},
	// 添加种子
	addTorrentFromUrl: function(url, savepath, autostart, callback, labels, sequential) {
		// 磁性连接（代码来自原版WEBUI）
		if (url.match(/^[0-9a-f]{40}$/i)) {
			url = 'magnet:?xt=urn:btih:' + url;
		}
		var options = {
			method: "torrent-add",
			arguments: {
				filename: url,
				...this.addOptions(labels, sequential),
				paused: (!autostart)
			}
		};

		if (savepath) {
			options.arguments["download-dir"] = savepath;
		}
		this.exec(options, function(data) {
			switch (data.result) {
				// 添加成功
				case "success":
					if (callback) {
						if (data.arguments["torrent-added"]) {
							callback(data.arguments["torrent-added"]);
						}
						// 重复的种子
						else if (data.arguments["torrent-duplicate"]) {
							callback({
								status: "duplicate",
								torrent: data.arguments["torrent-duplicate"]
							});
						}

					}
					break;

					// 重复的种子
				case "duplicate torrent":
				default:
					if (callback) {
						callback(data.result);
					}
					break;

			}
		});
	},
	// 从文件内容增加种子
	addTorrentFromFile: function(file, savePath, paused, callback, filecount, labels, sequential) {
		var fileReader = new FileReader();
		fileReader.onerror = fileReader.onabort = function() {
			if (transmission.on.postError) transmission.on.postError("invalid");
			if (callback) callback("error", filecount);
		};
		fileReader.onload = function(e) {
			var contents = e.target.result;
			var key = "base64,";
			var index = contents.indexOf(key);
			if (index == -1) return fileReader.onerror();
			var metainfo = contents.substring(index + key.length);

			transmission.exec({
				method: "torrent-add",
				arguments: {
					metainfo: metainfo,
					...transmission.addOptions(labels, sequential),
					"download-dir": savePath,
					paused: paused
				}
			}, function(data) {
				switch (data.result) {
					// 添加成功
					case "success":
						if (callback) {
							if(data.arguments["torrent-added"] != null)
								callback(data.arguments["torrent-added"], filecount);
							else if (data.arguments["torrent-duplicate"] != null)
								callback({
									status: "duplicate",
									torrent: data.arguments["torrent-duplicate"]
									}, filecount);
							else
								callback("error", filecount);
						}
						break;
						// 重复的种子
					case "duplicate torrent":
						if (callback) {
							callback("duplicate", filecount);
						}
						break;
					default:
						if (callback) callback("error", filecount);
				}
			});
		}
		fileReader.readAsDataURL(file);

	},
	// 删除种子
	removeTorrent: function(ids, removeData, callback) {
		this.exec({
			method: "torrent-remove",
			arguments: {
				ids: ids,
				"delete-local-data": removeData
			}
		}, function(data) {
			if (callback)
				callback(data.result);
		});
	},
	// 獲取指定目錄的大小
	getFreeSpace: function(path, callback) {
		this.exec({
			method: "free-space",
			arguments: {
				"path": path
			}
		}, function(result) {
			if (callback)
				callback(result);
		});
	},
	// 更新黑名單
	updateBlocklist: function(callback) {
		this.exec({
			method: "blocklist-update"
		}, function(data) {
			if (callback)
				callback(data.result);
		});
	},
	// 重命名指定的种子文件/目录名称
	// torrentId 		只能指定一个
	// oldpath 			原文件路径或目录，如：opencd/info.txt 或 opencd/cd1
	// newname			新的文件或目录名，如：into1.txt 或 disc1
	renameTorrent: function(torrentId, oldpath, newname, callback) {
		var torrent = this.torrents.all[torrentId];
		if (!torrent)
			return false;

		this.exec({
			method: "torrent-rename-path",
			arguments: {
				ids: [torrentId],
				path: oldpath || torrent.name,
				name: newname
			}
		}, function(data) {
			if (callback)
				callback(data);
		});
	},
	// 关闭连接？		
	closeSession: function(callback) {
		this.exec({
			method: "session-close"
		}, function(result) {
			if (callback)
				callback(result);
		});
	}
};

/*
(function($){
	var items = $("script");
	var index = -1;
	for (var i=0;i<items.length ;i++ )
	{
		var src = items[i].src.toLowerCase();
		index = src.indexOf("min/transmission.js");
		if (index!=-1)
		{
			// 种子相关信息
			$.getScript("script/min/transmission.torrents.js");
			break;
		}
	}
	if (index==-1)
	{
		$.getScript("script/transmission.torrents.js");
	}
})(jQuery);
*/
