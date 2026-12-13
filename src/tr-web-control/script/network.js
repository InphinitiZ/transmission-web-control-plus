// Port tests always use the daemon's listening port. This module never writes
// settings. The dialog passes an explicit draft to saveSession on Save only.
(function(client) {
	const families = ["ipv4", "ipv6"];
	const transports = ["tcp", "utp", "tcp,utp", "utp,tcp"];
	const validPort = value => Number.isInteger(value) && value > 0 && value <= 65535;

	async function check(family) {
		try {
			const args = family ? { ip_protocol: family } : {};
			const result = await client.rpc("port-test", args);
			if (family && result?.ip_protocol !== family) return "invalid";
			const open = result?.["port-is-open"] ?? result?.port_is_open;
			return typeof open === "boolean" ? (open ? "open" : "closed") : "invalid";
		} catch (error) {
			return ["auth", "offline", "noResponse", "invalid"].includes(error.message) ? error.message : "failed";
		}
	}

	async function testPorts(choice, onStart, expected = client.capabilities.portByProtocol) {
		const session = await client.rpc("session-get");
		const port = session["peer-port"];
		if (!validPort(port) || !Number.isInteger(session["rpc-version"])) throw new Error("invalid");
		const dual = client.rpcCapabilities(session).portByProtocol;
		if (dual !== expected) throw new Error("changed");
		if (choice !== "all" && (!dual || !families.includes(choice))) throw new Error("unsupported");
		const targets = !dual ? [null] : choice === "all" ? families : [choice];
		if (onStart) onStart(port);
		const results = await Promise.all(targets.map(async family => ({ family, status: await check(family) })));
		const after = await client.rpc("session-get");
		if (after["peer-port"] !== port || client.rpcCapabilities(after).portByProtocol !== dual) {
			throw new Error("changed");
		}
		return { port, results };
	}

	function editor(dialog, session) {
		const lang = system.lang.network;
		const caps = client.rpcCapabilities(session);
		const panel = dialog.find("#network-tests");
		const port = dialog.find("#peer-port");
		const random = dialog.find("#peer-port-random-on-start");
		const save = dialog.find("#system-config-button-save");
		const hint = panel.find(".port-hint");
		const results = panel.find(".port-results");
		const actions = panel.find(".port-actions");
		let active = session["peer-port"];
		let testing = false;
		let select;

		function describe() {
			const draft = Number(port.val());
			const dirty = !random.prop("checked") && draft !== session["peer-port"];
			const message = dirty ? lang.unsaved : active !== session["peer-port"] ? lang.stale : lang.active;
			hint.text(message.replace("%n", active));
		}
		function randomChanged() {
			port.prop("disabled", random.prop("checked"));
			describe();
		}
		random.on("change", randomChanged);
		port.attr("aria-label", lang.port).val(active).on("input change", describe);
		randomChanged();

		const legacy = dialog.find("#utp-enabled");
		if (caps.transportPreferences) {
			legacy.closest("td").empty();
			const row = dialog.find("#transport-row").prop("hidden", false);
			row.find("label").text(lang.transports);
			select = row.find("select");
			for (const value of transports) $("<option>").val(value).text(lang[value]).appendTo(select);
			select.val(session.preferred_transports.join(","));
		} else if (caps.portByProtocol || typeof session["utp-enabled"] !== "boolean") {
			// Do not turn a future transport list into an old boolean on Save.
			legacy.closest("td").empty();
		}

		function report(key, family, number) {
			const result = $("<span>", { class: "port-result", "data-status": key });
			if (number) {
				const protocol = family ? lang[family] : lang.port;
				$("<strong>").text(protocol + " · " + number + "  ").appendTo(result);
			}
			result.append(document.createTextNode(lang[key] || system.lang.rpc[key] || lang.failed)).appendTo(results);
		}

		const choices = caps.portByProtocol ? ["all", ...families] : ["all"];
		for (const choice of choices) {
			const title = choice === "all" ? (caps.portByProtocol ? lang.both : lang.test) : lang.test + " " + lang[choice];
			const id = choice === "all" ? "system-config-test-port" : "port-test-" + choice;
			$("<button>", { type: "button", id }).text(title).on("click", async event => {
				if (testing || save.hasClass("l-btn-disabled") || event.detail > 1) return;
				testing = true;
				actions.find("button").prop("disabled", true);
				save.linkbutton("disable");
				results.text(lang.testing);
				try {
					const checked = await testPorts(choice, number => {
						active = number;
						describe();
					}, caps.portByProtocol);
					results.empty();
					for (const { family, status } of checked.results) report(status, family, checked.port);
				} catch (error) {
					results.empty();
					report(error.message);
				} finally {
					testing = false;
					actions.find("button").prop("disabled", false);
					if (save[0]?.isConnected) save.linkbutton("enable");
				}
			}).appendTo(actions);
		}

		return function collect(config) {
			const number = Number(port.val());
			delete config["peer-port"];
			if (!random.prop("checked") && number !== session["peer-port"]) {
				if (!validPort(number)) {
					results.empty();
					report("invalidPort");
					dialog.find("#system-config-tabs").tabs("select", 1);
					port.trigger("focus");
					return false;
				}
				config["peer-port"] = number;
			}
			if (select && select.val() !== session.preferred_transports.join(",")) {
				config.preferred_transports = select.val().split(",");
			}
			return true;
		};
	}

	client.network = { testPorts, editor };
})(transmission);
