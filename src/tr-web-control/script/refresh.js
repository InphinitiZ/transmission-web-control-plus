// One scheduler for desktop and mobile. Only reads are retried after an outage.
(function (client) {
	function notice(kind, action) {
		const id = action ? "rpc-action-error" : "rpc-connection-error";
		$("#" + id).remove();
		const strings = system.lang.rpc;
		const box = $("<div>", { id, role: "alert", class: "rpc-notice" });
		$("<span>").text(strings[kind] || strings.invalid).appendTo(box);
		$("<button>", { type: "button" }).text(action ? strings.close : strings.retry)
			.on("click", function () {
				box.remove();
				if (!action) system.reloadData();
			}).appendTo(box);
		box.appendTo(document.body);
	}

	client.connectUI = function () {
		client.on.postError = kind => notice(kind, true);
		return client.refresh();
	};

	client.refresh = async function (ids, moreFields) {
		const ui = system;
		clearTimeout(ui.autoReloadTimer);
		if (ui.reloading) {
			ui.refreshPending = true;
			return;
		}
		ui.reloading = true;
		let failed;
		try {
			if (!client.isInitialized) {
				await new Promise((resolve, reject) => {
					client.init({ islocal: true }, resolve, kind => reject(new Error(kind)));
				});
			}
			const session = await client.rpc("session-get");
			const stats = await client.rpc("session-stats");
			if (!session || !Number.isInteger(session["rpc-version"]) || !stats ||
				!Number.isInteger(stats.torrentCount) || !stats["current-stats"] || !stats["cumulative-stats"]) {
				throw new Error("invalid");
			}
			const list = client.torrents;
			const capabilities = client.rpcCapabilities(session);
			if (capabilities.labels !== client.capabilities.labels ||
				capabilities.bandwidthGroups !== client.capabilities.bandwidthGroups ||
				capabilities.sequentialDownload !== client.capabilities.sequentialDownload) ui.lastSnapshot = 0;
			client.capabilities = capabilities;
			const previous = { trackers: client.trackers, folders: list.folders };
			const now = Date.now();
			const reset = !ui.lastSnapshot || client.SessionId !== ui.lastSessionId ||
				stats.torrentCount !== list.count ||
				session["default-trackers"] !== ui.serverConfig?.["default-trackers"];
			// Reconcile membership every minute and renew all tracker statistics
			// every two minutes. Explicit reads and recovery always include them.
			const expired = !ui.lastTrackerSnapshot || now - ui.lastTrackerSnapshot >= 120000;
			const full = reset || expired || now - ui.lastSnapshot >= 60000;
			const reuse = capabilities.torrentTable && !reset && !expired && ids == null;
			const rows = await list.getallids(null, ids, moreFields, full, reuse);
			let idle = !full && ids == null && !rows.length && !list.removed.length;
			if (full) {
				ui.lastSnapshot = now;
				if (!reuse) ui.lastTrackerSnapshot = now;
			} else if (!ids) {
				const due = list.getErrorIds(rows.map(row => row.id), true);
				if (due.length) {
					await list.getallids(null, due);
					idle = false;
				}
			}
			// A challenge during torrent-get requires a fresh snapshot on the next poll.
			if (!full && client.SessionId !== ui.lastSessionId) ui.refreshPending = true;
			else ui.lastSessionId = client.SessionId;
			list.activeTorrentCount = stats.activeTorrentCount;
			list.pausedTorrentCount = stats.pausedTorrentCount;
			ui.serverSessionStats = stats;
			$("#status_downloadspeed").text(formatSize(stats.downloadSpeed, false, "speed"));
			$("#status_uploadspeed").text(formatSize(stats.uploadSpeed, false, "speed"));
			ui.renderSession(session, !ui.serverConfig);
			ui.resetTorrentInfos(previous, idle);
			$("#rpc-connection-error").remove();
		} catch (error) {
			failed = error.message;
			ui.lastSnapshot = 0;
			if (failed === "auth" || failed === "invalid") client.isInitialized = false;
			notice(failed, false);
			if (!["offline", "auth", "rejected", "invalid"].includes(failed)) throw error;
		} finally {
			ui.reloading = false;
			const pending = ui.refreshPending && !failed;
			ui.refreshPending = false;
			if (pending || (ui.config.autoReload && failed !== "auth")) {
				ui.autoReloadTimer = setTimeout(() => ui.reloadData(), pending ? 0 : ui.config.reloadStep);
			}
		}
	};
})(transmission);
