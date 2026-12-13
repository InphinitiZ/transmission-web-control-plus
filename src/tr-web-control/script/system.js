// Current system global object
var system = {
	version: "2.0.0-alpha.1",
	rootPath: "tr-web-control/",
	codeupdate: "20261213",
	configHead: "transmission-web-control",
	// default config, can be customized in config.js
	config: {
		autoReload: true,
		reloadStep: 5000,
		pageSize: 30,
		pagination: true,
		pageList: [10, 20, 30, 40, 50, 100, 150, 200, 250, 300, 5000],
		defaultSelectNode: null,
		autoExpandAttribute: false,
		defaultLang: "",
		foldersShow: false,
		// theme
		theme: "default",
		// 是否显示BT服务器
		showBTServers: false,
		// ipinfo.io token
		ipInfoToken: '',
		ipInfoFlagUrl: '',
		ipInfoDetailUrl: '',
		ui: {
			status: {
				tree: {},
				layout: {
					main: {},
					body: {},
					left: {}
				},
				panel: {},
				size: {
					nav: {},
					attribute: {}
				}
			}
		},
		hideSubfolders: false,
		simpleCheckMode: false,
		nav: {
			servers: true,
			folders: true,
			statistics: true,
			labels: false
		},
		labels: [],
		labelMaps: {},
		serverLabelColors: {},
		ignoreVersion: []
	},
	storageKeys: {
		dictionary: {
			folders: "dictionary.folders"
		}
	},
	// Local data storage
	dictionary: {
		folders: null
	},
	contextMenus: {},
	panel: null,
	lang: null,
	reloading: false,
	autoReloadTimer: null,
	downloadDir: "",
	islocal: false,
	B64: new Base64(),
	// The currently selected torrent number
	currentTorrentId: 0,
	flags: [],
	ipdetail: [],
	control: {
		tree: null,
		torrentlist: null
	},
	userConfig: {
		torrentList: {
			fields: [],
			sortName: null,
			sortOrder: "asc"
		}
	},
	serverConfig: null,
	serverSessionStats: null,
	// Dialog Templates Temporary list
	templates: {},
	// 当前已选中的行
	checkedRows: [],
	uiIsInitialized: false,
	popoverCount: 0,
	// 当前数据目录，用于添加任务的快速保存路径选择
	currentListDir: "",
	/**
	 * 设置语言
	 */
	setlang: function (lang, callback) {
		// If no language is specified, acquires the current browser default language
		if (!lang) {
			if (this.config.defaultLang)
				lang = this.config.defaultLang;
			else
				lang = navigator.language || navigator.browserLanguage;
			//this.debug("lang",lang);
		}
		if (!lang) lang = "zh-CN";

		// If - contains the language code, you need to turn the second half to uppercase
		if (lang.indexOf("-") != -1) {
			// Because Linux file size restrictions
			lang = lang.split("-")[0].toLocaleLowerCase() + "-" + lang.split("-")[1].toLocaleUpperCase();
		}

		// If the language pack is not defined, English is used
		if (!this.languages[lang]) {
			lang = "en";
		}

		// 统一使用 _ 替代 -
		lang = lang.replace("-", "_");

		$.getJSON(system.rootPath + "i18n/" + lang + ".json?v=" + system.version, function (result) {
			if (result) {
				system.lang = $.extend(true, system.defaultLang, result);
			}
			
			system.resetLangText();
			// Set the easyui language
			$.getScript(system.rootPath + "script/easyui/locale/easyui-lang-" + lang + ".js")
				.done(function (script, textStatus) {
					if (callback)
						callback();
					// If the loading fails, the English language is loaded
				})
				.fail(function (jqxhr, settings, exception) {
					$.getScript(system.rootPath + "script/easyui/locale/easyui-lang-en.js", function () {
						if (callback)
							callback();
					});
				});
		});
	},
	/**
	 * 程序初始化
	 */
	init: function (lang, islocal, devicetype) {
		this.readConfig();
		this.lastUIStatus = JSON.parse(JSON.stringify(this.config.ui.status));
		this.islocal = (islocal == 1 ? true : false);
		this.panel = {
			main: $("#main"),
			top: $("#m_top"),
			toolbar: $("#m_toolbar"),
			left_layout: $("#m_left_layout"),
			left: $("#m_left"),
			body: $("#m_body"),
			layout_body: $("#layout_body"),
			layout_left: $("#layout_left"),
			list: $("#m_list"),
			attribute: $("#m_attribute"),
			bottom: $("#m_bottom"),
			title: $("#m_title"),
			status: $("#m_status"),
			statusbar: $("#m_statusbar"),
			status_text: $("#status_text"),
			droparea: $("#dropArea")
		};

		if (this.lang == null) {
			this.setlang(lang, function () {
				system.initdata()
			});
		} else {
			this.initdata();
		}

		this.initThemes();
		// 剪切板组件
		this.clipboard = new ClipboardJS('#toolbar_copyPath');

	},
	// Set the language information
	resetLangText: function (parent) {
		if (!parent)
			parent = $;
		var items = parent.find("*[system-lang]");

		$.each(items, function (key, item) {
			var name = $(item).attr("system-lang");
			if (name.substr(0, 1) == "[") {
				$(item).html(eval("system.lang" + name));
			} else {
				$(item).html(eval("system.lang." + name));
			}
		});

		items = parent.find("*[system-tip-lang]");

		$.each(items, function (key, item) {
			var name = $(item).attr("system-tip-lang");
			if (name.substr(0, 1) == "[") {
				$(item).attr("title", eval("system.lang" + name));
			} else {
				$(item).attr("title", eval("system.lang." + name));
			}

		});
	},
	initdata: function () {
		//this.panel.title.text(this.lang.system.title+" "+this.version+" ("+this.codeupdate+")");
		$(document).attr("title", this.lang.system.title + " " + this.version);

		// 设置开关组件默认文字
		$.fn.switchbutton.defaults.onText = this.lang["public"]["text-on"];
		$.fn.switchbutton.defaults.offText = this.lang["public"]["text-off"];

		// The initial navigation bar
		var buttons = new Array();
		var title = "<span>" + this.lang.title.left + "</span>";
		// 暂时取消导航栏上的额外按钮
		// buttons.push("<span class='tree-title-toolbar'>");
		// for (var key in this.lang.tree.toolbar.nav) {
		// 	var value = this.lang.tree.toolbar.nav[key];
		// 	buttons.push('<a href="javascript:void(0);" id="tree-toolbar-nav-' + key + '" class="easyui-linkbutton" data-options="plain:true,iconCls:\'icon-disabled\'" onclick="javascript:system.navToolbarClick(this);">' + value + "</a>");
		// }
		// buttons.push("</span>");
		if (buttons.length > 1) {
			title += buttons.join("");
			this.panel.left_layout.panel("setTitle", title);
			for (var key in this.lang.tree.toolbar.nav) {
				$("#tree-toolbar-nav-" + key).linkbutton();
				switch (key) {
					case "folders":
						if (system.config.foldersShow) {
							$("tree-toolbar-nav-" + key).linkbutton({
								iconCls: "icon-enabled"
							}).data("status", 1);
						} else {
							$("tree-toolbar-nav-" + key).linkbutton({
								iconCls: "icon-disabled"
							}).data("status", 0);
						}
						break;
					default:
						break;
				}
			}
		} else {
			this.panel.left_layout.panel("setTitle", title);
		}

		// Initialize the torrent list column title
		title = "<span>" + this.lang.title.list + "</span>";
		buttons.length = 0;
		// buttons.push("<span class='tree-title-toolbar'>");
		// for (var key in this.lang["torrent-head"].buttons) {
		// 	var value = this.lang["torrent-head"].buttons[key];
		// 	buttons.push('<a href="javascript:void(0);" id="torrent-head-buttons-' + key + '" class="easyui-linkbutton" data-options="plain:true,iconCls:\'icon-disabled\'" onclick="javascript:system.navToolbarClick(this);">' + value + "</a>");
		// }
		// buttons.push("</span>");
		if (buttons.length > 1) {
			title += buttons.join("");
			this.panel.body.panel("setTitle", title);
			for (var key in this.lang["torrent-head"].buttons) {
				$("#torrent-head-buttons-" + key).linkbutton();
				switch (key) {
					case "autoExpandAttribute":
						if (system.config.autoExpandAttribute) {
							$("#torrent-head-buttons-" + key).linkbutton({
								iconCls: "icon-enabled"
							}).data("status", 1);
						} else {
							$("#torrent-head-buttons-" + key).linkbutton({
								iconCls: "icon-disabled"
							}).data("status", 0);
						}
						break;

					default:
						break;
				}

			}
		} else {
			this.panel.body.panel("setTitle", title);
		}

		this.panel.status.panel("setTitle", this.lang.title.status);
		// 设置属性栏
		this.panel.attribute.panel({
			title: this.lang.title.attribute,
			onExpand: function () {
				if (system.currentTorrentId != 0 && $(this).data("isload")) {
					system.getTorrentInfos(system.currentTorrentId);
				} else {
					system.clearTorrentAttribute();
				}
			},
			onLoad: function () {
				if (!$(this).data("isload")) {
					$(this).data("isload", true);
					if (system.currentTorrentId != 0) {
						setTimeout(function () {
							system.getTorrentInfos(system.currentTorrentId);
						}, 500);
					}
				}
			}
		});

		// Set the language
		$.each(this.languages, function (key, value) {
			$("<option/>").text(value).val(key).attr("selected", (key == system.lang.name ? true : false)).appendTo(system.panel.top.find("#lang"));
		});
		this.panel.top.find("#lang").change(function () {
			location.href = "?lang=" + this.value;
		});

		this.panel.toolbar.attr("class", "panel-header");
		this.initTree();
		this.initToolbar();
		this.initStatusBar();
		this.initTorrentTable();
		this.connect();
		this.initEvent();
	},
	/**
	 * 初始化相关事件
	 */
	initEvent: function () {
		// When the window size changes
		$(window).resize(function () {
			$("#main").layout("resize");
		});

		// Add file drag-and-drop event handling - Begin
		this.panel.droparea[0].addEventListener("dragover", function (e) {
			e.stopPropagation();
			e.preventDefault();
			system.debug("#dropArea.dragover");
		}, false);

		this.panel.list[0].addEventListener("dragover", function (e) {
			e.stopPropagation();
			e.preventDefault();
			system.panel.droparea.show();
			system.debug("dragover");
		}, false);

		this.panel.droparea[0].addEventListener("drop", function (e) {
			e.stopPropagation();
			e.preventDefault();
			system.panel.droparea.hide();
			system.debug("drop.e.dataTransfer:", e.dataTransfer);
			system.checkDropFiles(e.dataTransfer.files);
		}, false);

		this.panel.droparea[0].addEventListener("dragleave", function (e) {
			e.stopPropagation();
			e.preventDefault();
			system.panel.droparea.hide();
			system.debug("dragleave");
		}, false);

		$("#text-drop-title").html(this.lang["public"]["text-drop-title"]);
		// End

		// 取消选择所有已选中的种子
		$("#button-cancel-checked").text(this.lang.selection.clear).on("click", function(){
			system.control.torrentlist.datagrid("clearChecked");
		});

		// 树型目录事件
		this.panel.left.tree({
			onExpand: function(node) {
				system.config.ui.status.tree[node.id] = node.state;
				system.saveConfig();
			},
			onCollapse: function(node) {
				system.config.ui.status.tree[node.id] = node.state;
				system.saveConfig();
			}
		});

		// 设置属性栏
		this.panel.layout_body.layout({
			onExpand: function (region) {
				system.config.ui.status.layout.body[region] = "open";
				system.saveConfig();
			},
			onCollapse: function(region) {
				system.config.ui.status.layout.body[region] = "closed";
				system.saveConfig();
			}
		});

		this.panel.layout_left.layout({
			onExpand: function (region) {
				system.config.ui.status.layout.left[region] = "open";
				system.saveConfig();
			},
			onCollapse: function(region) {
				system.config.ui.status.layout.left[region] = "closed";
				system.saveConfig();
			}
		});

		this.panel.main.layout({
			onExpand: function (region) {
				system.config.ui.status.layout.main[region] = "open";
				system.saveConfig();
			},
			onCollapse: function(region) {
				system.config.ui.status.layout.main[region] = "closed";
				system.saveConfig();
			}
		});
	},
	layoutResize: function(target, size) {
		if (!system.uiIsInitialized) return;
		if (system.config.ui.status.size[target]) {
			system.config.ui.status.size[target] = size;
			system.saveConfig();
		}
	},
	// Navigation toolbar Click Events
	navToolbarClick: function (source) {
		var key = source.id;
		var status = $(source).data("status");
		var treenode = null;
		switch (key) {
			case "tree-toolbar-nav-folders":
				treenode = this.panel.left.tree("find", "folders");
				if (status == 1) {
					this.config.foldersShow = false;
				} else {
					this.config.foldersShow = true;
				}
				break;

			case "tree-toolbar-nav-statistics":
				treenode = this.panel.left.tree("find", "statistics");
				break;

			case "torrent-head-buttons-autoExpandAttribute":
				treenode = {};
				treenode.target = null;
				if (status == 1) {
					this.config.autoExpandAttribute = false;
				} else {
					this.config.autoExpandAttribute = true;
				}
				break;

		}

		if (!treenode) {
			return;
		}

		if (status == 1) {
			$(source).linkbutton({
				iconCls: "icon-disabled"
			});
			$(treenode.target).parent().hide();
			status = 0;
		} else {
			$(source).linkbutton({
				iconCls: "icon-enabled"
			});
			$(treenode.target).parent().show();
			status = 1;
		}

		$(source).data("status", status);
		this.saveConfig();
	},
	// Check the dragged files
	checkDropFiles: function (sources) {
		if (!sources || !sources.length) return;
		var files = new Array();
		for (var i = 0; i < sources.length; i++) {
			var file = sources[i];
			if ((file.name.split(".")).pop().toLowerCase() == "torrent")
				files.push(file);
		}

		if (files.length > 0) {
			system.openDialogFromTemplate({
				id: "dialog-torrent-addfile",
				options: {
					title: system.lang.toolbar["add-torrent"],
					width: 620,
					height: (system.config.nav.labels ? 500 : 300) + system.addOptionsHeight(),
					resizable: true
				},
				datas: {
					"files": files
				}
			});
		}
	},
	// Initialize the tree list
	initTree: function () {
		var items = [{
			id: "torrent-all",
			iconCls: "iconfont tr-icon-home",
			text: this.lang.tree.all + " (" + this.lang.tree.status.loading + ")",
			children: [{
				id: "downloading",
				text: this.lang.tree.downloading,
				iconCls: "iconfont tr-icon-download"
			}, {
				id: "paused",
				text: this.lang.tree.paused,
				iconCls: "iconfont tr-icon-pause2"
			}, {
				id: "sending",
				text: this.lang.tree.sending,
				iconCls: "iconfont tr-icon-upload"
			}, {
				id: "check",
				text: this.lang.tree.check,
				iconCls: "iconfont tr-icon-data-check"
			}, {
				id: "actively",
				text: this.lang.tree.actively,
				iconCls: "iconfont tr-icon-actively"
			}, {
				id: "error",
				text: this.lang.tree.error,
				iconCls: "iconfont tr-icon-errors"
			}, {
				id: "warning",
				text: this.lang.tree.warning,
				iconCls: "iconfont tr-icon-warning"
			}]}
		];

		var navContents = {
			"servers": {
				id: "servers",
				text: this.lang.tree.servers,
				state: "closed",
				iconCls: "iconfont tr-icon-servers",
				children: [{
					id: "servers-loading",
					text: this.lang.tree.status.loading,
					iconCls: "tree-loading"
				}]
			},
			"folders": {
				id: "folders",
				text: this.lang.tree.folders,
				iconCls: "iconfont tr-icon-folder",
				state: "closed",
				children: [{
					id: "folders-loading",
					text: this.lang.tree.status.loading,
					iconCls: "tree-loading"
				}]
			}, 
			"statistics": {
				id: "statistics",
				text: this.lang.tree.statistics.title,
				state: "closed",
				iconCls: "iconfont tr-icon-shuju",
				children: [{
					id: "cumulative-stats",
					text: this.lang.tree.statistics.cumulative,
					iconCls: "iconfont tr-icon-folder",
					children: [{
						id: "uploadedBytes",
						text: this.lang.tree.statistics.uploadedBytes,
						iconCls: "iconfont tr-icon-empty"
					}, {
						id: "downloadedBytes",
						text: this.lang.tree.statistics.downloadedBytes,
						iconCls: "iconfont tr-icon-empty"
					}, {
						id: "filesAdded",
						text: this.lang.tree.statistics.filesAdded,
						iconCls: "iconfont tr-icon-empty"
					}, {
						id: "sessionCount",
						text: this.lang.tree.statistics.sessionCount,
						iconCls: "iconfont tr-icon-empty"
					}, {
						id: "secondsActive",
						text: this.lang.tree.statistics.secondsActive,
						iconCls: "iconfont tr-icon-empty"
					}]
				}, {
					id: "current-stats",
					text: this.lang.tree.statistics.current,
					iconCls: "iconfont tr-icon-folder",
					children: [{
						id: "current-uploadedBytes",
						text: this.lang.tree.statistics.uploadedBytes,
						iconCls: "iconfont tr-icon-empty"
					}, {
						id: "current-downloadedBytes",
						text: this.lang.tree.statistics.downloadedBytes,
						iconCls: "iconfont tr-icon-empty"
					}, {
						id: "current-filesAdded",
						text: this.lang.tree.statistics.filesAdded,
						iconCls: "iconfont tr-icon-empty"
					}, {
						id: "current-sessionCount",
						text: this.lang.tree.statistics.sessionCount,
						iconCls: "iconfont tr-icon-empty"
					}, {
						id: "current-secondsActive",
						text: this.lang.tree.statistics.secondsActive,
						iconCls: "iconfont tr-icon-empty"
					}]
				}]
			},
			"labels": {
				id: "labels",
				text: this.lang.tree.labels,
				iconCls: "iconfont tr-icon-labels"
			}
		}

		for (var key in this.config.nav) {
			var value = this.config.nav[key];
			var data = navContents[key];
			if (data) {
				if (value) {
					items.push(data);
				}
			}
		}
		
		this.panel.left.tree({
			data: items,
			onSelect: function (node) {
				system.loadTorrentToList({
					node: node
				});
				system.currentListDir = node.downDir;
			},
			lines: true
		});
	},
	/**
	 * 初始化界面状态
	 */
	initUIStatus: function() {
		if (this.uiIsInitialized) return;
		system.uiIsInitialized = true;
		var status = this.lastUIStatus.tree;
		for (var key in status) {
			var node = this.panel.left.tree("find", key);
			if (node && node.target) {
				if (status[key]=="open") {
					this.panel.left.tree("expand", node.target);
				} else {
					this.panel.left.tree("collapse", node.target);
				}
			}
		}

		// A saved folder ID from an older build or a removed path cannot be
		// resolved safely. Keep other preferences and select All instead.
		if (this.config.defaultSelectNode) {
			var node = this.panel.left.tree("find", this.config.defaultSelectNode)
				|| this.panel.left.tree("find", "torrent-all");
			this.panel.left.tree("select", node.target);
		}

		// 恢复尺寸
		if (this.lastUIStatus.size.nav && this.lastUIStatus.size.nav.width) {
			this.panel.main.layout('panel', 'west').panel('resize', { width: this.lastUIStatus.size.nav.width + 5 });
			this.panel.main.layout("resize");
		}

		if (this.lastUIStatus.size.attribute && this.lastUIStatus.size.attribute.height) {
			this.panel.layout_body.layout('panel', 'south').panel('resize', { height: this.lastUIStatus.size.attribute.height });
			this.panel.layout_body.layout("resize");
		}

		// 恢复展开状态
		status = this.lastUIStatus.layout.body;
		for (var key in status) {
			if (status[key]=="open") {
				this.panel.layout_body.layout("expand", key);
			} else {
				this.panel.layout_body.layout("collapse", key);
			}
		}

		status = this.lastUIStatus.layout.left;
		for (var key in status) {
			if (status[key]=="open") {
				this.panel.layout_left.layout("expand", key);
			} else {
				this.panel.layout_left.layout("collapse", key);
			}
		}

		status = this.lastUIStatus.layout.main;
		for (var key in status) {
			if (status[key]=="open") {
				this.panel.main.layout("expand", key);
			} else {
				this.panel.main.layout("collapse", key);
			}
		}
	},
	// Initialize the torrent list display table
	initTorrentTable: function () {
		this.control.torrentlist = $("<table/>").attr("class", "torrent-list").appendTo(this.panel.list);
		var headContextMenu = null;
		var selectedIndex = -1;
		$.get(system.rootPath + "template/torrent-fields.json?time=" + (new Date()), function (data) {
			var fields = data.fields;
			var _fields = {}
			for (var i=0;i<fields.length;i++) {
				var item = fields[i];
				_fields[item.field] = item;
			}

			if (system.userConfig.torrentList.fields.length != 0) {
				fields = $.extend(fields, system.userConfig.torrentList.fields);
			}

			// User field settings
			system.userConfig.torrentList.fields = fields;

			for (var key in fields) {
				var item = fields[key];
				var _field = _fields[item.field];
				if (_field && _field["formatter"]) {
					item["formatter"] = _field["formatter"];
				} else if (item["formatter"]) {
					delete item["formatter"];
				}

				if (_field && _field["sortable"]) {
					item["sortable"] = _field["sortable"];
				} else if (item["sortable"]) {
					delete item["sortable"];
				}
				
				item.title = system.lang.torrent.fields[item.field] || item.field;
				system.setFieldFormat(item);
			}

			// 初始化种子列表
			system.control.torrentlist.datagrid({
				autoRowHeight: false,
				pagination: system.config.pagination,
				rownumbers: true,
				remoteSort: false,
				checkOnSelect: false,
				pageSize: system.config.pageSize,
				pageList: system.config.pageList,
				idField: "id",
				fit: true,
				striped: true,
				sortName: system.userConfig.torrentList.sortName,
				sortOrder: system.userConfig.torrentList.sortOrder,
				drophead: true,
				columns: [fields],
				onCheck: () => system.checkTorrentRow(),
				onUncheck: () => system.checkTorrentRow(),
				onCheckAll: () => system.checkTorrentRow(),
				onUncheckAll: () => system.checkTorrentRow(),
				onSelect: function (rowIndex, rowData) {
					if (selectedIndex != -1) {
						system.control.torrentlist.datagrid("unselectRow", selectedIndex);
					}
					system.getTorrentInfos(rowData.id);
					selectedIndex = rowIndex;
				},
				onUnselect: function (rowIndex, rowData) {
					system.currentTorrentId = 0;
					selectedIndex = -1;
				},
				// Before loading data
				onBeforeLoad: function (param) {
					system.currentTorrentId = 0;
				},
				// Header sorting
				onSortColumn: function (field, order) {
					var field_func = field;
					var datas = system.control.torrentlist.datagrid("getData").originalRows.sort(arrayObjectSort(field_func, order));
					system.control.torrentlist.datagrid("loadData", datas);

					system.resetTorrentListFieldsUserConfig(system.control.torrentlist.datagrid("options").columns[0]);
					system.userConfig.torrentList.sortName = field;
					system.userConfig.torrentList.sortOrder = order;
					system.saveUserConfig();
				},
				onRowContextMenu: function (e, rowIndex, rowData) {
					// Keep a batch only when the context menu was opened on a member.
					if (system.config.simpleCheckMode || !system.checkedRows.some(row => row.hashString === rowData.hashString)) {
						system.control.torrentlist.datagrid("clearChecked").datagrid("checkRow", rowIndex);
					}
					e.preventDefault();
					system.showContextMenu("torrent-list", e);

				},
				onHeadDrop: function (sourceField, targetField) {
					//console.log("onHeadDrop");
					system.resetTorrentListFieldsUserConfig(system.control.torrentlist.datagrid("options").columns[0]);
					system.saveUserConfig();
				},
				onResizeColumn: function (field, width) {
					system.resetTorrentListFieldsUserConfig(system.control.torrentlist.datagrid("options").columns[0]);
					system.saveUserConfig();
				},
				onHeaderContextMenu: function (e, field) {
					//console.log("onHeaderContextMenu");
					e.preventDefault();
					// Available columns can change when reconnecting to a different daemon.
					createHeadContextMenu();
					headContextMenu.menu('show', {
						left: e.pageX,
						top: e.pageY
					});
				}
			});
		}, "json");

		// 刷新当前页数据
		this.control.torrentlist.refresh = function() {
			// A local label edit can change filter membership without an RPC delta.
			system.localLabelsChanged = true;
			system.control.torrentlist.datagrid("getPager").find(".pagination-load").click();
		};

		// Create a header right-click menu
		function createHeadContextMenu() {
			if (headContextMenu) {
				headContextMenu.menu("destroy");
			}
			headContextMenu = $('<div/>').appendTo('body');
			headContextMenu.menu({
				onClick: function (item) {
					if (item.iconCls == 'icon-ok') {
						system.control.torrentlist.datagrid('hideColumn', item.name);
						headContextMenu.menu('setIcon', {
							target: item.target,
							iconCls: 'icon-empty'
						});
					} else {
						system.control.torrentlist.datagrid('showColumn', item.name);
						headContextMenu.menu('setIcon', {
							target: item.target,
							iconCls: 'icon-ok'
						});
					}
					system.resetTorrentListFieldsUserConfig(system.control.torrentlist.datagrid("options").columns[0]);
					system.saveUserConfig();
				}
			});
			var fields = system.control.torrentlist.datagrid('getColumnFields');
			for (var i = 0; i < fields.length; i++) {
				var field = fields[i];
				if (field === "sequential_download" && !transmission.capabilities.sequentialDownload) continue;
				if (field === "group" && !transmission.capabilities.bandwidthGroups) continue;
				if (field === "serverLabels" && !transmission.capabilities.labels) continue;
				var col = system.control.torrentlist.datagrid('getColumnOption', field);
				if (col.allowCustom != false && col.allowCustom != "false") {
					headContextMenu.menu('appendItem', {
						text: col.title,
						name: field,
						iconCls: (col.hidden ? "icon-empty" : "icon-ok")
					});
				}
			}
		}
		/*
		this.panel.list.bind('contextmenu',function(e){
			 e.preventDefault();
			 system.showContextMenu("torrent-list",e);
		});
		*/
	},
	resetTorrentListFieldsUserConfig: function (columns) {
		var fields = {};
		$.each(this.userConfig.torrentList.fields, function (index, item) {
			fields[item.field] = item;
		});

		this.userConfig.torrentList.fields = [];
		$.each(columns, function (index, item) {
			var field = $.extend({}, fields[item.field]);
			field.width = item.width;
			field.hidden = item.hidden;
			system.userConfig.torrentList.fields.push(field);
		});
	},
	// Show context menu
	showContextMenu: function (type, e) {
		var parent = this.contextMenus[type];
		if (!parent) {
			parent = $("<div/>").attr("class", "easyui-menu").css({
				"min-width": "180px"
			}).appendTo(this.panel.main);
			this.contextMenus[type] = parent;
			parent.menu();
		} else {
			parent.empty();
		}
		var menus = null;

		switch (type) {
			case "torrent-list":
				menus = new Array("start", "pause", "-", 
										"rename", "remove", "recheck", "-", 
										"morepeers", "changeDownloadDir", "copyPath", "-", 
										"menu-queue-move-top", "menu-queue-move-up", "menu-queue-move-down", "menu-queue-move-bottom",
										"magnetLink"
										);

				menus.push(...this.selectionActions());
				// 是否显示标签菜单
				if (this.config.nav.labels) {
					menus.push("-");
					menus.push("setLabels");
				}
				var toolbar = this.panel.toolbar;
				for (var item in menus) {
					var key = menus[item];
					if (key == "-") {
						$("<div class='menu-sep'></div>").appendTo(parent);
					} else {
						var menu = toolbar.find("#toolbar_" + key);
						if (menu.length > 0) {
							parent.menu("appendItem", {
								text: menu.attr("title"),
								id: key,
								iconCls: menu.linkbutton("options").iconCls,
								disabled: menu.linkbutton("options").disabled,
								onclick: function () {
									system.panel.toolbar.find("#toolbar_" + $(this).attr("id")).click();
								}
							});
						} else {
							menu = $("#" + key);
							if (menu.length > 0) {
								parent.menu("appendItem", {
									text: menu.attr("title"),
									id: key,
									iconCls: menu.attr("id").replace("menu-queue-move", "iconfont tr-icon"),
									disabled: toolbar.find("#toolbar_queue").linkbutton("options").disabled,
									onclick: function () {
										$("#" + $(this).attr("id")).click();
									}
								});
							} else {
								menu = this.getContentMenuWithKey(key, parent);
								if (menu) {
									parent.menu("appendItem", menu);
								}
							}
						}
						menu = null;
					}
				}
				// 设置剪切板组件，因为直接调用 click 不能执行相关操作
				var btn = $('#copyPath', parent);
				btn.attr({
					"data-clipboard-action": "copy",
					"data-clipboard-target": "#clipboard-source"
				});
    			var clipboard = new ClipboardJS(btn.get(0));

				break;
		}
		parent.menu("show", {
			left: e.pageX,
			top: e.pageY,
			hideOnUnhover: false
		});
		parent = null;
		menus = null;
	},
	/**
	 * 根据指定的key获取右键菜单
	 * @param key
	 * @param parent 父节点
	 * @return 菜单对象
	 */
	getContentMenuWithKey: function(key, parent) {
		switch (key) {
			case "trackerTiers":
				return {
					id: key, text: system.lang.trackerTiers.title, iconCls: "icon-tracker-edit",
					onclick: () => {
						if (system.checkedRows.length === 1) transmission.trackerTiers.open(system.checkedRows[0].hashString);
					}
				};
			case "pieceAvailability":
				return {
					id: key, text: system.lang.pieces.title, iconCls: "icon-search",
					onclick: () => {
						if (system.checkedRows.length === 1) transmission.pieces.open(system.checkedRows[0].hashString);
					}
				};
			case "sequential":
				return {
					id: "sequential",
					text: system.lang.sequential.title,
					iconCls: "iconfont tr-icon-queue-move",
					disabled: !this.checkedRows.length,
					onclick: function() {
						const hashes = system.checkedRows.map(row => row.hashString);
						if (!hashes.length || !transmission.capabilities.sequentialDownload) return;
						const box = $("<div id='dialog-sequential'>").appendTo(document.body);
						box.dialog({
							title: system.lang.sequential.title, width: 490, height: 335, modal: true,
							onBeforeClose: () => !box.data("saving"),
							onClose: () => box.dialog("destroy")
						});
						transmission.sequential.editor(box, hashes, () => box.dialog("close"), () => system.reloadData());
					}
				};
			case "bandwidth":
				return {
					id: "bandwidth",
					text: system.lang.bandwidth.title,
					iconCls: "iconfont tr-icon-speedlimit",
					disabled: !this.checkedRows.length,
					onclick: function() {
						if (system.checkedRows.length) system.openBandwidth(system.checkedRows);
					}
				};
			case "serverLabels":
				return {
					id: "serverLabels",
					text: system.lang.serverLabels.title,
					iconCls: "iconfont tr-icon-labels",
					disabled: !this.checkedRows.length,
					onclick: function() {
						const hashes = system.checkedRows.map(row => row.hashString);
						if (!hashes.length || !transmission.capabilities.labels) return;
						system.openDialogFromTemplate({
							id: "dialog-serverLabels",
							options: {
								title: system.lang.serverLabels.title, width: 500, height: 350,
								onBeforeClose: function() { return !$(this).data("savingLabels"); }
							},
							datas: { hashes }
						});
					}
				};
			case "setLabels":
				return {
					id: "setLabels",
					text: system.lang.menus.setLabels,
					iconCls: "iconfont tr-icon-labels",
					disabled: this.checkedRows.length==0,
					onclick: function() {
						var rows = system.checkedRows;
						var values = new Array();
						for (var i in rows) {
							values.push(rows[i].hashString);
						}
						if (values.length == 0) return;

						system.openDialogFromTemplate({
							id: "dialog-torrent-setLabels",
							options: {
								title: system.lang.dialog["torrent-setLabels"].title,
								width: 520,
								height: 200
							},
							datas: {
								"hashs": values
							}
						});
					}
				};
			case "magnetLink":
				return{
					id: "magnetLink",
					text: system.lang.menus.copyMagnetLink,
					iconCls: "iconfont tr-icon-labels",
					disabled: this.checkedRows.length==0,
					onclick: function() {
						system.getTorrentMagnetLink(function(data){
							system.copyToClipboard(data);
							parent.css("display","block"); // 防止第一次复制碰链失败
						});
					}
				}
		}
	},
	/**
	 * 格式化指定种子的标签
	 * @param ids 标签id列表, 数组
	 * @param hashString 种子的hash值
	 * @return 返回一组标签内容
	 */
	formetTorrentLabels: function(ids, hashString) {
		var box = $("<div style='position: relative;'/>");
		if (ids) {
			if (typeof(ids)=="string") {
				ids = ids.split(",");
			}

			for (var i = 0; i < ids.length; i++) {
				var index = ids[i];
				var item = this.config.labels[index];
				if (item) {
					$("<span class='user-label'/>").html(item.name).css({
						"background-color": item.color,
						"color": (getGrayLevel(item.color) > 0.5 ? "#000" : "#fff")
					}).appendTo(box);
				}
			}
		}
		
		var button = $("<button onclick='javascript:system.setTorrentLabels(this,\""+hashString+"\");' data-options=\"iconCls:'iconfont tr-icon-labels',plain:true\" class=\"easyui-linkbutton user-label-set\"/>").appendTo(box);
		button.linkbutton();
		button.find("span").first().attr({
			"title": system.lang.dialog["torrent-setLabels"].title
		});
		return box.get(0).outerHTML;
	},
	/**
	 * 快速设置当前种子标签
	 */
	setTorrentLabels: function(button, hashString) {
		system.openDialogFromTemplate({
			id: "dialog-torrent-setLabels",
			options: {
				title: system.lang.dialog["torrent-setLabels"].title,
				width: 520,
				height: 200
			},
			datas: {
				"hashs": [hashString]
			},
			type: 1,
			source: $(button)
		});
	},
	selectionActions: function() {
		const actions = [];
		const caps = transmission.capabilities;
		if (caps.labels) actions.push("serverLabels");
		if (caps.bandwidthGroups) actions.push("bandwidth");
		if (caps.sequentialDownload) actions.push("sequential");
		if (this.checkedRows.length === 1 && caps.pieceAvailability) actions.push("pieceAvailability");
		if (this.checkedRows.length === 1 && caps.trackerTiers) actions.push("trackerTiers");
		return actions;
	},
	checkTorrentRow: function() {
		// getChecked includes selections on other pages. The last event can
		// refer to a row we just unchecked, not the one that remains.
		this.checkedRows = this.control.torrentlist.datagrid("getChecked");
		for (const row of this.checkedRows) {
			const current = transmission.torrents.all[row.id];
			if (!current || current.hashString !== row.hashString) {
				this.control.torrentlist.datagrid("clearChecked");
				return;
			}
		}
		this.showCheckedInStatus();
		// 如果没有被选中的数据时
		if (this.checkedRows.length == 0) {
			// 禁用所有菜单
			$("#toolbar_start, #toolbar_pause, #toolbar_rename, #toolbar_remove, #toolbar_recheck, #toolbar_changeDownloadDir,#toolbar_changeSpeedLimit,#toolbar_morepeers,#toolbar_copyPath", this.panel.toolbar).linkbutton({
				disabled: true
			});
			this.panel.toolbar.find("#toolbar_queue").menubutton("disable");
			return;

			// 当仅有一条数据被选中时
		} else if (this.checkedRows.length == 1) {
			// 设置 删除、改名、变更保存目录、移动队列功能可用
			$("#toolbar_remove, #toolbar_rename, #toolbar_changeDownloadDir,#toolbar_changeSpeedLimit,#toolbar_copyPath", this.panel.toolbar).linkbutton({
				disabled: false
			});
			this.panel.toolbar.find("#toolbar_queue").menubutton("enable");

			var torrent = transmission.torrents.all[this.checkedRows[0].id];
			// 确认当前种子状态
			switch (torrent.status) {
				// 已停止
				case transmission._status.stopped:
					this.panel.toolbar.find("#toolbar_start, #toolbar_recheck").linkbutton({
						disabled: false
					});
					this.panel.toolbar.find("#toolbar_pause, #toolbar_morepeers").linkbutton({
						disabled: true
					});
					break;

				// 校验
				case transmission._status.check:
				case transmission._status.checkwait:
					this.panel.toolbar.find("#toolbar_start, #toolbar_pause, #toolbar_recheck, #toolbar_morepeers").linkbutton({
						disabled: true
					});
					break;

				// 其他
				default:
					this.panel.toolbar.find("#toolbar_start, #toolbar_recheck").linkbutton({
						disabled: true
					});
					this.panel.toolbar.find("#toolbar_pause, #toolbar_morepeers").linkbutton({
						disabled: false
					});
					break;
			}

		// 多条数据被选中时
		} else {
			$("#toolbar_start, #toolbar_pause, #toolbar_remove, #toolbar_recheck, #toolbar_changeDownloadDir,#toolbar_changeSpeedLimit,#toolbar_copyPath", this.panel.toolbar).linkbutton({
				disabled: false
			});
			$("#toolbar_rename, #toolbar_morepeers", this.panel.toolbar).linkbutton({
				disabled: true
			});
			this.panel.toolbar.find("#toolbar_queue").menubutton("disable");
		}
	},
	/**
	 * 显示已选中的内容
	 */
	showCheckedInStatus: function() {
		const summary = $("#selection-summary");
		const count = this.checkedRows.length;
		if (!count && !summary.prop("hidden")) {
			// A context click can clear and replace the selection in one event.
			queueMicrotask(() => {
				if (!this.checkedRows.length && !this.panel.status_text.is(":visible")) {
					this.setStatusPanel(false);
				}
			});
		}
		summary.prop("hidden", !count);
		const list = summary.find("ol").empty();
		const actions = summary.find(".selection-actions").empty();
		const selected = this.checkedRows.map(row => transmission.torrents.all[row.id]);
		$("#clipboard-source").val([...new Set(selected.map(row => row.downloadDir))].join("\n"));
		if (!count) return;

		// A pending connection notice must not close the selection panel.
		this.panel.status_text.stop(true).hide();
		this.setStatusPanel(true);
		summary.find("strong").text(this.lang.selection.count.replace("%n", count));
		const keys = this.selectionActions();
		this.selectionKeys = keys.join();
		for (const key of keys) {
			const action = this.getContentMenuWithKey(key);
			$("<button>", { type: "button", "data-action": key }).text(action.text)
				.on("click", action.onclick).appendTo(actions);
		}
		const items = document.createDocumentFragment();
		for (const row of selected) {
			const item = document.createElement("li");
			item.textContent = item.title = row.name;
			items.appendChild(item);
		}
		list.append(items);
	},
	// by https://stackoverflow.com/questions/22581345/click-button-copy-to-clipboard-using-jquery?utm_medium=organic&utm_source=google_rich_qa&utm_campaign=google_rich_qa
	copyToClipboard: function (text) {
		// Create a "hidden" input
		var id = "copy_to_clipboard_textarea";
		var aux = document.getElementById(id);
		if(!aux) aux = document.createElement("textarea"); // <input/> 不接受换行
		aux.id = id;
		aux.style.display = "block";
		// Assign it the value of the specified element
		aux.value = text; // <textarea/> 不能使用 setAttribute
		// Append it to the body
		document.body.appendChild(aux);
		// Highlight its content
		aux.select();
		// Copy the highlighted text
		document.execCommand("copy");
		// Remove it from the body
		aux.style.display = "none";
	},
	// Initialize the System Toolbar
	initToolbar: function () {
		// refresh time
		this.panel.toolbar.find("#toolbar_label_reload_time").html(this.lang.toolbar["reload-time"]);
		this.panel.toolbar.find("#toolbar_label_reload_time_unit").html(this.lang.toolbar["reload-time-unit"]);
		this.panel.toolbar.find("#toolbar_reload_time").numberspinner({
			value: this.config.reloadStep / 1000,
			min: 3,
			disabled: !this.config.autoReload,
			onChange: function () {
				var value = this.value;
				if ($.isNumeric(value)) {
					system.config.reloadStep = value * 1000;
					system.saveConfig();
				}
			}
		});

		// Enable / disable auto-refresh
		this.panel.toolbar.find("#toolbar_autoreload")
			.linkbutton({
				text: (this.config.autoReload ? this.lang.toolbar["autoreload-enabled"] : this.lang.toolbar["autoreload-disabled"]),
				iconCls: (this.config.autoReload ? "icon-enabled" : "icon-disabled")
			})
			.attr("title", (this.config.autoReload ? this.lang.toolbar.tip["autoreload-disabled"] : this.lang.toolbar.tip["autoreload-enabled"]))
			.click(function () {
				if (system.config.autoReload) {
					system.config.autoReload = false;
					clearTimeout(system.autoReloadTimer);
					system.panel.toolbar.find("#toolbar_reload_time").numberspinner("disable");
				} else {
					system.config.autoReload = true;
					system.reloadData();
					system.panel.toolbar.find("#toolbar_reload_time").numberspinner("enable");
				}
				system.saveConfig();

				$(this).linkbutton({
						text: (system.config.autoReload ? system.lang.toolbar["autoreload-enabled"] : system.lang.toolbar["autoreload-disabled"]),
						iconCls: (system.config.autoReload ? "icon-enabled" : "icon-disabled")
					})
					.attr("title", (system.config.autoReload ? system.lang.toolbar.tip["autoreload-disabled"] : system.lang.toolbar.tip["autoreload-enabled"]));
			});

		// Add torrents
		this.panel.toolbar.find("#toolbar_add_torrents")
			.linkbutton({
				text: this.lang.toolbar["add-torrent"],
				disabled: false
			})
			.attr("title", this.lang.toolbar.tip["add-torrent"])
			.click(function () {
				system.openDialogFromTemplate({
					id: "dialog-torrent-add",
					options: {
						title: system.lang.toolbar["add-torrent"],
						width: 620,
						height: (system.config.nav.labels ? 600 : 400) + system.addOptionsHeight(),
						resizable: true
					}
				});
			});

		// Start all
		this.panel.toolbar.find("#toolbar_start_all")
			//.linkbutton({text:this.lang.toolbar["start-all"],disabled:false})
			.linkbutton({
				disabled: false
			})
			.attr("title", this.lang.toolbar.tip["start-all"])
			.click(function () {
				var button = $(this);
				var icon = button.linkbutton("options").iconCls;
				button.linkbutton({
					disabled: true,
					iconCls: "icon-loading"
				});
				transmission.exec({
					method: "torrent-start"
				}, function (data) {
					button.linkbutton({
						iconCls: icon,
						disabled: false
					});
					if (data.result === "success") system.reloadData();
				});
			});

		// Pause all
		this.panel.toolbar.find("#toolbar_pause_all")
			//.linkbutton({text:this.lang.toolbar["pause-all"],disabled:false})
			.linkbutton({
				disabled: false
			})
			.attr("title", this.lang.toolbar.tip["pause-all"])
			.click(function () {
				var button = $(this);
				var icon = button.linkbutton("options").iconCls;
				button.linkbutton({
					disabled: true,
					iconCls: "icon-loading"
				});
				transmission.exec({
					method: "torrent-stop"
				}, function (data) {
					button.linkbutton({
						iconCls: icon,
						disabled: false
					});
					if (data.result === "success") system.reloadData();
				});
			});

		// Start Selected
		this.panel.toolbar.find("#toolbar_start")
			.linkbutton({
				disabled: true
			})
			.attr("title", this.lang.toolbar.tip["start"])
			.click(function () {
				system.changeSelectedTorrentStatus("start", $(this));
			});

		// Pause Selected
		this.panel.toolbar.find("#toolbar_pause")
			.linkbutton({
				disabled: true
			})
			.attr("title", this.lang.toolbar.tip["pause"])
			.click(function () {
				system.changeSelectedTorrentStatus("stop", $(this));
			});

		// Recalculate selected
		this.panel.toolbar.find("#toolbar_recheck")
			.linkbutton({
				disabled: true
			})
			.attr("title", this.lang.toolbar.tip["recheck"])
			.click(function () {
				var rows = system.control.torrentlist.datagrid("getChecked");
				if (rows.length > 0) {
					if (rows.length == 1) {
						var torrent = transmission.torrents.all[rows[0].id];
						if (torrent.percentDone > 0) {
							if (confirm(system.lang.toolbar.tip["recheck-confirm"])) {
								system.changeSelectedTorrentStatus("verify", $(this));
							}
						} else {
							system.changeSelectedTorrentStatus("verify", $(this));
						}
					} else if (confirm(system.lang.toolbar.tip["recheck-confirm"])) {
						system.changeSelectedTorrentStatus("verify", $(this));
					}
				}
			});

		// Get more peers
		this.panel.toolbar.find("#toolbar_morepeers")
			.linkbutton({
				disabled: true
			})
			.click(function () {
				system.changeSelectedTorrentStatus("reannounce", $(this));
			});

		// Deletes the selected
		this.panel.toolbar.find("#toolbar_remove")
			.linkbutton({
				disabled: true
			})
			.attr("title", this.lang.toolbar.tip["remove"])
			.click(function () {
				var rows = system.control.torrentlist.datagrid("getChecked");
				var ids = new Array();
				for (var i in rows) {
					ids.push(rows[i].id);
				}
				if (ids.length == 0) return;

				system.openDialogFromTemplate({
					id: "dialog-torrent-remove-confirm",
					options: {
						title: system.lang.dialog["torrent-remove"].title,
						width: 350,
						height: 150
					},
					datas: {
						"ids": ids
					}
				});
			});

		// Renames the selected
		this.panel.toolbar.find("#toolbar_rename")
			.linkbutton({
				disabled: true
			})
			.click(function () {
				var rows = system.control.torrentlist.datagrid("getChecked");
				if (rows.length == 0) return;

				system.openDialogFromTemplate({
					id: "dialog-torrent-rename",
					options: {
						title: system.lang.dialog["torrent-rename"].title,
						width: 520,
						height: 200,
						resizable: true
					},
					datas: {
						id: rows[0].id
					}
				});
			});

		// Modify the selected torrent data save directory
		this.panel.toolbar.find("#toolbar_changeDownloadDir")
			.linkbutton({
				disabled: true
			})
			.attr("title", this.lang.toolbar.tip["change-download-dir"])
			.click(function () {
				var rows = system.control.torrentlist.datagrid("getChecked");
				var ids = new Array();
				for (var i in rows) {
					ids.push(rows[i].id);
				}
				if (ids.length == 0) return;

				system.openDialogFromTemplate({
					id: "dialog-torrent-changeDownloadDir",
					options: {
						title: system.lang.dialog["torrent-changeDownloadDir"].title,
						width: 520,
						height: 200
					},
					datas: {
						"ids": ids
					}
				});
			});

		this.panel.toolbar
			.find("#toolbar_changeSpeedLimit")
			.linkbutton({
				disabled: true,
			})
			.attr("title", this.lang.toolbar.tip["change-speedlimit"])
			.click(function () {
				var rows = system.control.torrentlist.datagrid("getChecked");
				var ids = new Array();
				for (var i in rows) {
					ids.push(rows[i].id);
				}
				if (ids.length == 0) return;

				system.openDialogFromTemplate({
					id: "dialog-torrent-changeSpeedLimit",
					options: {
						title: system.lang.dialog["torrent-changeSpeedLimit"].title,
						width: 600,
						height: 200,
						resizable: true,
					},
					datas: {
						ids: ids,
					},
					type: 0,
				});
			});

		// Speed limit
		this.panel.toolbar.find("#toolbar_alt_speed")
			.linkbutton()
			.attr("title", this.lang.toolbar.tip["alt-speed"])
			.click(function () {
				var button = $(this);
				var options = button.linkbutton("options");
				const previousIcon = options.iconCls;
				var enabled = false;
				if (options.iconCls == "iconfont tr-icon-rocket") {
					enabled = true;
				}
				transmission.exec({
					method: "session-set",
					arguments: {
						"alt-speed-enabled": enabled
					}
				}, function (data) {
					if (data.result !== "success") button.linkbutton({ iconCls: previousIcon });
					else {
						system.serverConfig["alt-speed-enabled"] = enabled;
						button.linkbutton({
							iconCls: "iconfont tr-icon-" + (enabled?"woniu":"rocket")//"icon-alt-speed-" + enabled.toString()
						});
						if (enabled) {
							$("#status_alt_speed").show();
						} else {
							$("#status_alt_speed").hide();
						}
					}
				});

				button.linkbutton({
					iconCls: "icon-loading"
				});
			});

		// configuration
		this.panel.toolbar.find("#toolbar_config")
			.linkbutton()
			.attr("title", this.lang.toolbar.tip["system-config"])
			.click(function () {
				system.openDialogFromTemplate({
					id: "dialog-system-config",
					options: {
						title: system.lang.toolbar["system-config"],
						width: Math.min(680, window.innerWidth - 16),
						height: Math.min(600, window.innerHeight - 16),
						resizable: true
					}
				});
			});

		// reload
		this.panel.toolbar.find("#toolbar_reload")
			.linkbutton()
			.attr("title", this.lang.toolbar.tip["system-reload"])
			.click(function () {
				system.lastSnapshot = 0;
				system.reloadData();
			});

		// search
		this.panel.toolbar.find("#toolbar_search").searchbox({
			searcher: function (value) {
				system.searchTorrents(value);
			},
			prompt: this.lang.toolbar["search-prompt"]
		});

		this.panel.toolbar.find("#toolbar_copyPath")
			.linkbutton()
			.attr("title", this.lang.toolbar.tip["copy-path-to-clipboard"]);
	},
	// Initialize the status bar
	initStatusBar: function () {
		this.panel.statusbar.find("#status_title_downloadspeed").html(this.lang.statusbar.downloadspeed);
		this.panel.statusbar.find("#status_title_uploadspeed").html(this.lang.statusbar.uploadspeed);
	},
	// connect to the server
	connect: transmission.connectUI,
	renderSession: function (result, isinit) {
		system.serverConfig = result;
		$("#torrent-servers-table").data("refreshButtons")?.();
		if (system.checkedRows.length && system.selectionKeys !== system.selectionActions().join()) {
			system.showCheckedInStatus();
		}
		$("#m_list").toggleClass("no-server-labels", !transmission.capabilities.labels)
			.toggleClass("no-bandwidth-groups", !transmission.capabilities.bandwidthGroups)
			.toggleClass("no-sequential", !transmission.capabilities.sequentialDownload);
		// Version Information
		$("#status_version").html("Transmission " + system.lang.statusbar.version + result["version"] + ", RPC: " + result["rpc-version"] +
			", WEB Control: " + system.version + "(" + system.codeupdate + ")");
		if (result["alt-speed-enabled"] == true) {
			system.panel.toolbar.find("#toolbar_alt_speed").linkbutton({
				iconCls: "iconfont tr-icon-woniu"
			});
			$("#status_alt_speed").show();
		} else {
			system.panel.toolbar.find("#toolbar_alt_speed").linkbutton({
				iconCls: "iconfont tr-icon-rocket"
			});
			$("#status_alt_speed").hide();
		}

		system.downloadDir = result["download-dir"];

		// Always push default download dir to the Dirs array
		if (transmission.downloadDirs.length == 0) {
			transmission.downloadDirs.push(system.downloadDir);
		}

		// Rpc-version version 15, no longer provide download-dir-free-space parameters, to be obtained from the new method
		if (parseInt(system.serverConfig["rpc-version"]) >= 15) {
			transmission.getFreeSpace(system.downloadDir, function (datas) {
				if (datas.result !== "success") return;
				system.serverConfig["download-dir-free-space"] = datas.arguments["size-bytes"];
				system.showFreeSpace(datas.arguments["size-bytes"]);
			});
		} else {
			system.showFreeSpace(system.serverConfig["download-dir-free-space"]);
		}

		if (isinit) {
			system.showStatus(system.lang.system.status.connected);
		}
	},
	showFreeSpace: function (size) {
		var tmp = size;
		if (tmp == -1) {
			tmp = system.lang["public"]["text-unknown"];
		} else {
			tmp = formatSize(tmp);
		}
		$("#status_freespace").text(system.lang.dialog["system-config"]["download-dir-free-space"] + " " + tmp);
	},
	// Retrieve the torrent information again
	reloadTorrentBaseInfos: transmission.refresh,
	resetTorrentInfos: function (oldInfos, idle) {
		// Navigation, search and paging already render changes made locally.
		if (idle && this.uiIsInitialized && !this.localLabelsChanged) {
			this.resetNavStatistics();
			if (this.currentTorrentId) this.getTorrentInfos(this.currentTorrentId);
			return;
		}
		this.localLabelsChanged = false;
		this.resetNavServerLabels();
		this.resetNavBandwidth();
		if (this.searchKey) this.refreshSearchResults();
		this.resetNavTorrentStatus();
		this.resetNavServers(oldInfos);
		this.resetNavStatistics();
		this.resetNavFolders(oldInfos);
		this.resetNavLabels();

		// FF browser displays the total size, will be moved down a row, so a separate treatment
		// 新版本已无此问题
		if ($.ua.browser.name == "Firefox" && $.ua.browser.major < 60) {
			system.panel.left.find("span.nav-total-size").css({
				"margin-top": "-19px"
			});
		}
	},
	/**
	 * 重置导航栏种子状态信息
	 */
	resetNavTorrentStatus: function() {
		const currentTorrentId = this.currentTorrentId;
		const grid = this.control.torrentlist;
		const previousPage = currentTorrentId && grid.datagrid("getRows");
		// Paused
		if (transmission.torrents.status[transmission._status.stopped]) {
			system.updateTreeNodeText("paused", system.lang.tree.paused + this.showNodeMoreInfos(transmission.torrents.status[transmission._status.stopped].length));
		} else {
			system.updateTreeNodeText("paused", system.lang.tree.paused);
		}

		// Seeding
		if (transmission.torrents.status[transmission._status.seed]) {
			system.updateTreeNodeText("sending", system.lang.tree.sending + this.showNodeMoreInfos(transmission.torrents.status[transmission._status.seed].length));
		} else {
			system.updateTreeNodeText("sending", system.lang.tree.sending);
		}
		// Waiting for seed
		if (transmission.torrents.status[transmission._status.seedwait]) {
			var node = system.panel.left.tree("find", "sending");
			var childs = system.panel.left.tree("getChildren", node.target);
			var text = system.lang.tree.wait + this.showNodeMoreInfos(transmission.torrents.status[transmission._status.seedwait].length);
			if (childs.length > 0) {
				system.updateTreeNodeText(childs[0].id, text);
			} else {
				system.appendTreeNode(node, [{
					id: "seedwait",
					text: text,
					iconCls: "iconfont tr-icon-wait"
				}]);
			}
		} else {
			system.removeTreeNode("seedwait");
		}

		// check
		if (transmission.torrents.status[transmission._status.check]) {
			system.updateTreeNodeText("check", system.lang.tree.check + this.showNodeMoreInfos(transmission.torrents.status[transmission._status.check].length));
		} else {
			system.updateTreeNodeText("check", system.lang.tree.check);
		}
		// Waiting for check
		if (transmission.torrents.status[transmission._status.checkwait]) {
			var node = system.panel.left.tree("find", "check");
			var childs = system.panel.left.tree("getChildren", node.target);
			var text = system.lang.tree.wait + this.showNodeMoreInfos(transmission.torrents.status[transmission._status.checkwait].length);
			if (childs.length > 0) {
				system.updateTreeNodeText(childs[0].id, text);
			} else {
				system.appendTreeNode(node, [{
					id: "checkwait",
					text: text,
					iconCls: "iconfont tr-icon-wait"
				}]);
			}
		} else {
			system.removeTreeNode("checkwait");
		}

		// downloading
		if (transmission.torrents.status[transmission._status.download]) {
			system.updateTreeNodeText("downloading", system.lang.tree.downloading + this.showNodeMoreInfos(transmission.torrents.status[transmission._status.download].length));
		} else {
			system.updateTreeNodeText("downloading", system.lang.tree.downloading);
		}
		// Waiting for download
		if (transmission.torrents.status[transmission._status.downloadwait]) {
			var node = system.panel.left.tree("find", "downloading");
			var childs = system.panel.left.tree("getChildren", node.target);
			var text = system.lang.tree.wait + this.showNodeMoreInfos(transmission.torrents.status[transmission._status.downloadwait].length);
			if (childs.length > 0) {
				system.updateTreeNodeText(childs[0].id, text);
			} else {
				system.appendTreeNode(node, [{
					id: "downloadwait",
					text: text,
					iconCls: "iconfont tr-icon-wait"
				}]);
			}
		} else {
			system.removeTreeNode("downloadwait");
		}

		// Active
		system.updateTreeNodeText("actively", system.lang.tree.actively + this.showNodeMoreInfos(transmission.torrents.actively.length));
		// With error
		system.updateTreeNodeText("error", system.lang.tree.error + this.showNodeMoreInfos(transmission.torrents.error.length));
		// With warning
		system.updateTreeNodeText("warning", system.lang.tree.warning + this.showNodeMoreInfos(transmission.torrents.warning.length));

		var node = system.panel.left.tree("getSelected");
		if (node != null) {
			var p = system.control.torrentlist.datagrid("options").pageNumber;
			system.loadTorrentToList({
				node: node,
				page: p
			});
		}

		if (currentTorrentId) {
			// Reselecting an existing row scrolls it into view. Refresh its details
			// directly unless pagination or sorting actually replaced the page.
			if (grid.datagrid("getRows") === previousPage) this.getTorrentInfos(currentTorrentId);
			else grid.datagrid("selectRecord", currentTorrentId);
		}

		// Total count
		system.updateTreeNodeText("torrent-all", system.lang.tree.all + this.showNodeMoreInfos(transmission.torrents.count, transmission.torrents.totalSize));
	},
	/**
	 * 重置导航栏服务器信息
	 */
	resetNavServers: function(oldInfos) {
		// 获取服务器分布主节点
		var serversNode = this.panel.left.tree("find", "servers");
		if (!this.config.nav.servers) {
			if (serversNode) {
				this.panel.left.tree("remove", serversNode.target);
			}
			return;
		}
		
		if (serversNode) {
			var serversNode_collapsed = serversNode.state;
			this.removeTreeNode("servers-loading");
		} else {
			this.appendTreeNode(null, [{
				id: "servers",
				text: this.lang.tree.servers,
				state: "closed",
				iconCls: "iconfont tr-icon-servers"
			}]);
			serversNode = this.panel.left.tree("find", "servers");
		}

		var datas = new Array();
		var BTServersNode = this.panel.left.tree("find", "btservers");
		var BTServersNodeState = (BTServersNode?BTServersNode.state:"close");

		// 先添加一个“BT”目录节点，用于增加BT服务器列表
		if (!BTServersNode && system.config.showBTServers) {
			this.appendTreeNode(serversNode, [{
				id: "btservers",
				text: "BT",
				state: "open",
				iconCls: "iconfont tr-icon-bt"
			}]);
			BTServersNode = this.panel.left.tree("find", "btservers");
		}

		// 加载服务器列表
		for (var index in transmission.trackers) {
			var tracker = transmission.trackers[index];
			if (tracker.isBT) {
				// 是否显示BT服务器
				if (!system.config.showBTServers) {
					continue;
				}
			}
			var node = system.panel.left.tree("find", tracker.nodeid);
			var text = tracker.name + this.showNodeMoreInfos(tracker.count, tracker.size);
			if (node) {
				system.updateTreeNodeText(tracker.nodeid, text, (tracker.connected ? "iconfont tr-icon-server" : "iconfont tr-icon-server-error"));
			} else {
				system.appendTreeNode((tracker.isBT? BTServersNode: serversNode), [{
					id: tracker.nodeid,
					text: text,
					iconCls: (tracker.connected ? "iconfont tr-icon-server" : "iconfont tr-icon-server-error")
				}]);
			}
		}
		// Collapse the node if it was before
		if (serversNode_collapsed == "closed") {
			this.panel.left.tree("collapse", serversNode.target);
		}

		if (system.config.showBTServers && BTServersNode && BTServersNodeState == "closed") {
			this.panel.left.tree("collapse", BTServersNode.target);
		}

		// A local edit can reuse the same index. Never mark entries on it.
		for (const id in oldInfos.trackers) {
			const current = transmission.trackers[id];
			if (!current || (current.isBT && !this.config.showBTServers)) this.removeTreeNode(id);
		}
	},
	/**
	 * 重置导航栏数据统计信息
	 */
	resetNavStatistics: function() {
		if (!this.config.nav.statistics) {
			var node = this.panel.left.tree("find", "statistics");
			if (node) {
				this.panel.left.tree("remove", node.target);
			}
			return;
		}
		// Statistics
		var items = ("uploadedBytes,downloadedBytes,filesAdded,sessionCount,secondsActive").split(",");
		$.each(items, function (key, item) {
			switch (item) {
				case "uploadedBytes":
				case "downloadedBytes":
					system.updateTreeNodeText(item, system.lang.tree.statistics[item] + " " + formatSize(system.serverSessionStats["cumulative-stats"][item]));
					system.updateTreeNodeText("current-" + item, system.lang.tree.statistics[item] + " " + formatSize(system.serverSessionStats["current-stats"][item]));
					break;
				case "secondsActive":
					system.updateTreeNodeText(item, system.lang.tree.statistics[item] + " " + getTotalTime(system.serverSessionStats["cumulative-stats"][item] * 1000));
					system.updateTreeNodeText("current-" + item, system.lang.tree.statistics[item] + " " + getTotalTime(system.serverSessionStats["current-stats"][item] * 1000));
					break;
				default:
					system.updateTreeNodeText(item, system.lang.tree.statistics[item] + " " + system.serverSessionStats["cumulative-stats"][item]);
					system.updateTreeNodeText("current-" + item, system.lang.tree.statistics[item] + " " + system.serverSessionStats["current-stats"][item]);
					break;
			}
		});
	},
	/**
	 * 重置导航栏数据目录信息
	 */
	resetNavFolders: function(oldInfos) {
		if (!this.config.nav.folders) {
			this.initUIStatus();
			var node = this.panel.left.tree("find", "folders");
			if (node) {
				this.panel.left.tree("remove", node.target);
			}
			return;
		}
		const selected = this.panel.left.tree("getSelected");
		const folders = transmission.torrents.folders;
		if (selected && selected.id.startsWith("folders-") && !folders[selected.id]) {
			this.panel.left.tree("select", this.panel.left.tree("find", "torrent-all").target);
		}
		for (const id in oldInfos.folders) {
			if (!folders[id]) this.removeTreeNode(id);
		}
		this.loadFolderList();
	},
	serverLabelColor: function(id) {
		const value = this.config.serverLabelColors[id];
		if (/^#[0-9a-f]{6}$/i.test(value)) return value;
		const palette = ["#307fbe", "#9c52be", "#278460", "#cb6141", "#bd8321", "#397981", "#c13d69"];
		let hash = 0;
		for (const c of id) hash = (31 * hash + c.charCodeAt(0)) >>> 0;
		return palette[hash % palette.length];
	},
	openBandwidth: function(rows = []) {
		if (!transmission.capabilities.bandwidthGroups) return;
		const id = this.panel.left.tree("getSelected")?.id;
		this.openDialogFromTemplate({
			id: "dialog-bandwidth",
			options: {
				title: this.lang.bandwidth.title, width: 540, height: 490,
				onBeforeClose: function() { return !$(this).data("savingGroup"); }
			},
			datas: {
				hashes: rows.map(row => row.hashString),
				groupName: transmission.torrents.bandwidthViews.get(id)?.name || ""
			}
		});
		// The dialog is reused between the manager and the per-torrent preview.
		$("#dialog-bandwidth").dialog("resize", { height: rows.length ? 490 : 370 }).dialog("center");
	},
	resetNavBandwidth: function() {
		const strings = this.lang.bandwidth;
		const root = this.syncNavViews("bandwidth", "bw-", "iconfont tr-icon-speedlimit",
			transmission.torrents.bandwidthViews, strings);
		if (!root || $(".bandwidth-manage", root.target).length) return;
		$("<button>", { type: "button", class: "bandwidth-manage" }).text(strings.manage)
			.on("mousedown click", event => {
				event.stopPropagation();
				if (event.type === "click") this.openBandwidth();
			}).appendTo($(".tree-title", root.target));
	},
	syncNavViews: function(rootId, prefix, iconCls, views, strings) {
		const tree = this.panel.left;
		const selected = tree.tree("getSelected");
		let root = tree.tree("find", rootId);
		if (selected && ((selected.id.startsWith(prefix) && !views.has(selected.id)) ||
			(selected.id === rootId && !views.size))) {
			tree.tree("select", tree.tree("find", "torrent-all").target);
		}
		if (!views.size) {
			if (root) tree.tree("remove", root.target);
			return;
		}
		if (!root) {
			this.appendTreeNode(null, [{
				id: rootId, text: strings.title, iconCls
			}]);
			root = tree.tree("find", rootId);
		}
		const nodes = new Map(tree.tree("getChildren", root.target).map(node => [node.id, node]));
		for (const [id, node] of nodes) {
			if (!views.has(id)) tree.tree("remove", node.target);
		}
		const pending = [];
		for (const [id, view] of views) {
			const title = view.name === undefined ? strings[id] : view.name;
			const text = $("<span>").text(title).html() +
				this.showNodeMoreInfos(view.torrents.length, view.size, true);
			const node = nodes.get(id);
			if (!node) pending.push({ id, text, iconCls });
			else if (node.text !== text) tree.tree("update", { target: node.target, text });
		}
		if (pending.length) this.appendTreeNode(root, pending);
		return root;
	},
	resetNavServerLabels: function() {
		const tree = this.panel.left;
		const views = transmission.torrents.labelViews;
		const strings = this.lang.serverLabels;
		const root = this.syncNavViews("server-labels", "sl-", "iconfont tr-icon-labels", views, strings);
		if (!root) return;
		// Use a separate local preference. Transmission stores names, not colours.
		for (const node of tree.tree("getChildren", root.target)) {
			const view = views.get(node.id);
			if (view?.name === undefined) continue;
			const icon = $(".tree-icon", node.target);
			if (icon.find("input").length) continue;
			const title = strings.color.replace("%s", () => view.name);
			$("<input>", { type: "color", class: "server-label-color", title, "aria-label": title })
				.val(this.serverLabelColor(node.id)).on("click mousedown", e => e.stopPropagation())
				.on("change", event => {
					const color = event.target.value;
					this.config.serverLabelColors[node.id] = color;
					this.saveConfig();
					$(".server-label-mark[data-label='" + node.id + "']").css("background-color", color);
				}).appendTo(icon.removeClass("iconfont tr-icon-labels"));
		}
	},
	/**
	 * 重置导航栏用户标签信息
	 */
	resetNavLabels: function(clear) {
		if (!this.config.nav.labels) {
			var node = this.panel.left.tree("find", "labels");
			if (node) {
				this.panel.left.tree("remove", node.target);
			}
			return;
		}

		if (clear) {
			var items = this.panel.left.tree("getChildren", this.panel.left.tree("find","labels").target);
			for (var index = 0; index < items.length; index++) {
				this.panel.left.tree("remove", items[index].target);
			}
		}

		var prefix = "label-";

		for (var index = 0; index < this.config.labels.length; index++) {
			var item = this.config.labels[index];
			var key = prefix + this.getValidTreeKey(item.name);
			var node = this.panel.left.tree("find", key);
			if (!node) {
				this.appendTreeNode("labels", [{
					id: key,
					text: item.name,
					labelIndex: index,
					iconCls: "iconfont tr-icon-label"
				}]);
				node = this.panel.left.tree("find", key);
				$(".tree-icon", node.target).css({
					color: item.color
				});

				$(".tree-title", node.target).addClass("user-label").css({
					"background-color": item.color,
					"color": (getGrayLevel(item.color) > 0.5 ? "#000" : "#fff")
				});
			}
		}
	},
	// Displays the current torrent count and size
	showNodeMoreInfos: function (count, size, showEmpty) {
		var result = "";
		if (count > 0 || showEmpty) {
			result = " <span class='nav-torrents-number'>(" + count + ")</span>";
		}
		if (size > 0 || showEmpty) {
			result += "<span class='nav-total-size'>[" + (size ? formatSize(size) : "0 B") + "]</span>";
		}

		return result;
	},
	// Gets the current state of the server
	getServerStatus: transmission.refresh,
	setStatusPanel: function(open) {
		// EasyUI sets "collapsed" only at the end of the slide animation.
		// Finish a pending transition before deciding whether to reverse it.
		this.panel.status.panel("panel").finish();
		if (this.panel.status.panel("options").collapsed === open) {
			this.panel.layout_left.layout(open ? "expand" : "collapse", "south");
		}
	},
	// Displays status information
	showStatus: function (msg, outtime) {
		this.setStatusPanel(true);
		this.panel.status_text.stop(true).css("opacity", 1).show();
		if (msg) {
			this.panel.status_text.text(msg);
		}
		if (outtime == 0) {
			return;
		}
		if (outtime == undefined) {
			outtime = 3000;
		}
		this.panel.status_text.fadeOut(outtime, function () {
			if (!system.checkedRows.length) system.setStatusPanel(false);
		});
	},
	// Updates the tree node text
	updateTreeNodeText: function (id, text, iconCls) {
		var node = this.panel.left.tree("find", id);
		if (node) {
			var data = {
				target: node.target,
				text: text
			};

			if (iconCls != undefined) {
				data["iconCls"] = iconCls
			}
			this.panel.left.tree("update", data);
		}
		node = null;
	},
	// Append tree nodes
	appendTreeNode: function (parentid, data) {
		var parent = null;
		if (typeof (parentid) == "string") {
			parent = this.panel.left.tree("find", parentid);
		} else
			parent = parentid;

		if (parent) {
			this.panel.left.tree("append", {
				parent: parent.target,
				data: data
			});
		} else {
			this.panel.left.tree("append", {
				data: data
			});
		}
		parent = null;
	},
	// Remove tree nodes
	removeTreeNode: function (id) {
		var node = this.panel.left.tree("find", id);
		if (node) {
			this.panel.left.tree("remove", node.target);
		}
		node = null;
	},
	// Load the torrent list
	loadTorrentToList: function (config) {
		if (!transmission.torrents.all) {
			return;
		}
		var def = {
			node: null,
			page: 1
		};

		jQuery.extend(def, config);
		if (!config.node) return;

		var torrents = null;
		var parent = this.panel.left.tree("getParent", config.node.target) || {
			id: ""
		};
		var currentNodeId = this.panel.left.data("currentNodeId");

		if (currentNodeId != config.node.id) {
			// 当切换了导航菜单时，取消选择所有内容
			this.control.torrentlist.datagrid("clearChecked");
			this.control.torrentlist.datagrid({
				pageNumber: 1
			});
			currentNodeId = config.node.id;
		}
		this.panel.left.data("currentNodeId", currentNodeId);

		switch (parent.id) {
			case "bandwidth":
				torrents = transmission.torrents.bandwidthViews.get(config.node.id)?.torrents || [];
				break;
			case "server-labels":
				torrents = transmission.torrents.labelViews.get(config.node.id)?.torrents || [];
				break;
			case "servers":
			case "btservers":
				if (config.node.id=="btservers") {
					torrents = transmission.torrents.btItems;
				} else {
					torrents = transmission.trackers[config.node.id]?.torrents || [];
				}
				break;
			default:
				switch (config.node.id) {
					case "torrent-all":
					case "server-labels":
					case "bandwidth":
					case "servers":
						torrents = transmission.torrents.all;
						break;
					case "paused":
						torrents = transmission.torrents.status[transmission._status.stopped];
						break;
					case "sending":
						torrents = transmission.torrents.status[transmission._status.seed];
						break;

					case "seedwait":
						torrents = transmission.torrents.status[transmission._status.seedwait];
						break;

					case "check":
						torrents = transmission.torrents.status[transmission._status.check];
						break;
					case "checkwait":
						torrents = transmission.torrents.status[transmission._status.checkwait];
						break;

					case "downloading":
						torrents = transmission.torrents.status[transmission._status.download];
						break;
					case "downloadwait":
						torrents = transmission.torrents.status[transmission._status.downloadwait];
						break;

					case "actively":
						torrents = transmission.torrents.actively;
						break;

					case "error":
						torrents = transmission.torrents.error;
						break;

					case "warning":
						torrents = transmission.torrents.warning;
						break;

					case "search-result":
						torrents = transmission.torrents.searchResult;
						break;

					case "btservers":
						torrents = transmission.torrents.btItems;
						break;

					default:
						// Categories
						if (config.node.id.startsWith("folders-")) {
							const view = transmission.torrents.folderView(config.node.id, this.config.hideSubfolders);
							torrents = view ? view.torrents : [];
						} else if (config.node.id.indexOf("label-") != -1) {
							var labelIndex = parseInt(config.node.labelIndex);
							torrents = [];
							for (var key in transmission.torrents.all) {
								var item = transmission.torrents.all[key];
								var labels = this.config.labelMaps[item.hashString];
								if (labels && $.inArray(labelIndex, labels)!=-1) {
									torrents.push(item);
								}
							}
						}
						break;
				}
				break;
		}

		if (this.config.defaultSelectNode != config.node.id) {
			this.control.torrentlist.datagrid("loadData", []);
			this.config.defaultSelectNode = config.node.id;
			this.saveConfig();
		};

		var datas = new Array();
		for (var index in torrents) {
			if (!torrents[index]) {
				return;
			}
			var status = this.lang.torrent["status-text"][torrents[index].status];
			// var percentDone = parseFloat(torrents[index].percentDone * 100).toFixed(2);
			// // Checksum, the use of verification progress
			// if (status == transmission._status.check) {
			// 	percentDone = parseFloat(torrents[index].recheckProgress * 100).toFixed(2);
			// }

			if (torrents[index].error != 0) {
				status = "<span class='text-status-error'>" + status + "</span>";
			} else if (torrents[index].warning) {
				status = $("<span>", { class: "text-status-warning", title: transmission.trackerTiers.redact(torrents[index].warning) })
					.text(status)[0].outerHTML;
			}
			var data = {};
			data = $.extend(data, torrents[index]);
			data.status = status;
			data.statusCode = torrents[index].status;
			data.completeSize = Math.max(0, torrents[index].totalSize - torrents[index].leftUntilDone);
			data.leecherCount = torrents[index].leecher;
			data.seederCount = torrents[index].seeder;
			data.labels = this.config.labelMaps[data.hashString] || null;
			
			//data.leecherCount = torrents[index].leecher;
			/*
			datas.push({
				id:torrents[index].id
				,name:torrents[index].name
				,totalSize:torrents[index].totalSize
				,percentDone:torrents[index].percentDone
				,remainingTime:torrents[index].remainingTime
				,status:status
				,statusCode:torrents[index].status
				,addedDate:torrents[index].addedDate
				,completeSize:(torrents[index].totalSize-torrents[index].leftUntilDone)
				,rateDownload:torrents[index].rateDownload
				,rateUpload:torrents[index].rateUpload
				,leecherCount:torrents[index].leecher
				,seederCount:torrents[index].seeder
				,uploadRatio:torrents[index].uploadRatio
				,uploadedEver:torrents[index].uploadedEver
			});
			*/

			datas.push(data);
		}
		/*
		this.panel.toolbar.find("#toolbar_start").linkbutton({disabled:true});
		this.panel.toolbar.find("#toolbar_pause").linkbutton({disabled:true});
		this.panel.toolbar.find("#toolbar_remove").linkbutton({disabled:true});
		this.panel.toolbar.find("#toolbar_recheck").linkbutton({disabled:true});
		this.panel.toolbar.find("#toolbar_changeDownloadDir").linkbutton({disabled:true});
		this.panel.toolbar.find("#toolbar_morepeers").linkbutton({disabled:true});
		this.panel.toolbar.find("#toolbar_queue").menubutton("disable");
		*/

		this.updateTorrentCurrentPageDatas(datas);
		this.initShiftCheck();
	},
	/**
	 * shift 键选择
	 */
	initShiftCheck: function() {
		var items = $('#m_list div.datagrid-cell-check input:checkbox');
		var eventName = "click.Shift";
		items.off(eventName);
		var lastChecked = null;
		var torrentlist = this.control.torrentlist;
		items.on(eventName, function(e) {
      if (!lastChecked) {
        lastChecked = this;
        return;
      }

      if (e.shiftKey) {
        var start = items.index(this);
        var end = items.index(lastChecked);
        var checked = lastChecked.checked;
        var startIndex = Math.min(start, end);
        var endIndex = Math.max(start, end) + 1;
				for (var index = startIndex; index < endIndex; index++) {
					if (checked) {
						torrentlist.datagrid("checkRow", index);
					} else {
						torrentlist.datagrid("uncheckRow", index);
					}
				}
      }

      lastChecked = this;
    });
	},
	// Update torrent list current page data
	updateTorrentCurrentPageDatas: function (data) {
		const grid = this.control.torrentlist;
		const options = grid.datagrid("options");
		const rows = grid.datagrid("getRows");
		const model = grid.datagrid("getData");
		// A removed task, a changed filter or a reused numeric ID must not
		// leave a hidden selection available to subsequent batch operations.
		if (this.checkedRows.length) {
			const inView = new Map(data.map(row => [row.id, row]));
			if (this.checkedRows.some(row => !inView.has(row.id) || inView.get(row.id).hashString !== row.hashString)) {
				grid.datagrid("clearChecked");
			} else if (this.checkedRows.some(row =>
				row.name !== inView.get(row.id).name || row.downloadDir !== inView.get(row.id).downloadDir)) {
				this.checkTorrentRow();
			}
		}
		if (options.sortName) data.sort(arrayObjectSort(options.sortName, options.sortOrder));
		const size = Number(options.pageSize);
		const pages = Math.max(1, Math.ceil(data.length / size));
		const page = Math.max(1, Math.min(options.pageNumber, pages));
		const start = (page - 1) * size;
		const visible = data.slice(start, start + size);
		const samePage = options.pageNumber === page && model.total === data.length &&
			rows.length === visible.length && rows.every((row, i) =>
				row.id === visible[i].id && row.hashString === visible[i].hashString);
		if (options.loadFilter !== pagerFilter || !samePage) {
			options.pageNumber = page;
			options.loadFilter = pagerFilter;
			grid.datagrid("loadData", data);
			return;
		}
		// Leave the grid and scroll position in place on ordinary refreshes.
		model.originalRows = data;
		// A second read for due errors can replace "recently" in the same poll.
		// Compare just the visible page against the final merged data instead.
		visible.forEach((row, index) => {
			const current = rows[index];
			// updateRow only merges keys. A fresh snapshot may drop optional
			// fields (e.g. after a server change). Preserve the checked row object.
			const removed = Object.keys(current).filter(key => !(key in row));
			if (removed.length) {
				for (const key of removed) delete current[key];
				Object.assign(current, row);
				grid.datagrid("refreshRow", index);
			} else if (!this.sameTorrentRow(current, row)) {
				grid.datagrid("updateRow", { index, row });
			}
		});
	},
	sameTorrentRow: function(current, row) {
		for (const field in row) {
			const a = current[field], b = row[field];
			if (a === b) continue;
			// EasyUI compares references. RPC returns new arrays on every read.
			if (field !== "serverLabels" && field !== "trackerStats") return false;
			if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
			for (let i = 0; i < a.length; i++) {
				if (a[i] === b[i]) continue;
				if (field === "serverLabels") return false;
				const old = a[i], next = b[i];
				if (Object.keys(old).length !== Object.keys(next).length) return false;
				for (const key in next) if (old[key] !== next[key]) return false;
			}
		}
		return true;
	},
	// Gets the contents of the torrent name display area
	getTorrentNameBar: function (torrent) {
		var className = "";
		var tip = torrent.name;
		switch (torrent.status) {
			case transmission._status.stopped:
				className = "iconlabel icon-pause-small";
				break;

			case transmission._status.check:
				className = "iconlabel icon-checking";
				break;

			case transmission._status.download:
				className = "iconlabel icon-down";
				break;

			case transmission._status.seed:
				className = "iconlabel icon-up";
				break;

			case transmission._status.seedwait:
			case transmission._status.downloadwait:
			case transmission._status.checkwait:
				className = "iconlabel icon-wait";
				break;
		}

		tip += "\n" + torrent.downloadDir;

		if (torrent.warning) {
			className = "iconlabel icon-warning-type1";
			tip += "\n\n" + this.lang["public"]["text-info"] + ": " + transmission.trackerTiers.redact(torrent.warning);
		}

		if (torrent.error != 0) {
			className = "iconlabel icon-exclamation";
			tip += "\n\n" + this.lang["public"]["text-info"] + ": " + transmission.trackerTiers.redact(torrent.errorString);
		}


		return $("<span>", { class: className, title: tip }).text(torrent.name)[0].outerHTML;
	},
	// Gets the progress bar for the specified torrent
	getTorrentProgressBar: function (progress, torrent) {
		var className = "";
		var status = 0;
		if (typeof (torrent) == "object") {
			status = torrent.status;
		} else {
			status = torrent;
		}
		switch (status) {
			case transmission._status.stopped:
				className = "torrent-progress-stop";
				break;

			case transmission._status.checkwait:
			case transmission._status.check:
				className = "torrent-progress-check";
				break;

			case transmission._status.downloadwait:
			case transmission._status.download:
				className = "torrent-progress-download";
				break;

			case transmission._status.seedwait:
			case transmission._status.seed:
				className = "torrent-progress-seed";
				break;
		}
		if (typeof (torrent) == "object") {
			if (torrent.warning) {
				className = "torrent-progress-warning";
			}
			if (torrent.error != 0) {
				className = "torrent-progress-error";
			}
		}
		if (status==transmission._status.check) {
			// 目前只有status==_status.download时 torrent 不是对象
			// 检查进度条长度保持在已完成的范围内
			var percentCheckText = parseFloat(torrent.recheckProgress * 100).toFixed(2);
			var percentCheckView = parseFloat(progress * torrent.recheckProgress).toFixed(2);
			return	'<div class="torrent-progress" title="' + progress + '%">'+
						'<div class="torrent-progress-text" style="z-index:2;">' + percentCheckText + '%</div>'+
						'<div class="torrent-progress-bar torrent-progress-seed" style="width:' + percentCheckView + '%;z-index:1;opacity:0.7;"></div>'+
						'<div class="torrent-progress-bar ' + className +     '" style="width:' + progress +     '%;"></div>'+
					'</div>';
		}
		progress = progress + "%";
		return '<div class="torrent-progress" title="' + progress + '"><div class="torrent-progress-text">' + progress + '</div><div class="torrent-progress-bar ' + className + '" style="width:' + progress + ';"></div></div>';
	},
	addOptionsHeight: function() {
		return (transmission.capabilities.addLabels ? 50 : 0) + (transmission.capabilities.sequentialDownload ? 40 : 0);
	},
	addSequentialField: function(dialog) {
		if (!transmission.capabilities.sequentialDownload) return () => undefined;
		const row = $("<tr>").insertBefore(dialog.find("#chkautostart").closest("tr"));
		const id = dialog.attr("id") + "-sequential";
		$("<label>", { for: id }).text(this.lang.sequential.title).appendTo($("<td class='title'>").appendTo(row));
		const select = $("<select>", { id, class: "add-sequential" }).appendTo($("<td>").appendTo(row));
		transmission.sequential.fill(select);
		return () => transmission.sequential.choice(select);
	},
	addServerLabelField: function(dialog) {
		if (!transmission.capabilities.addLabels) return () => [];
		const strings = this.lang.serverLabels;
		const row = $("<tr>").insertBefore(dialog.find("#chkautostart").closest("tr"));
		const id = dialog.attr("id") + "-server-labels";
		$("<label>", { for: id }).text(strings.title).appendTo($("<td class='title'>").appendTo(row));
		const input = $("<input>", { id, class: "add-server-labels", type: "text",
			autocomplete: "off", placeholder: strings.addHint }).appendTo($("<td>").appendTo(row));
		return () => transmission.parseAddLabels(input.val());
	},
	// Add torrent
	addTorrentsToServer: function (urls, count, autostart, savepath, labels, serverLabels, sequential) {
		//this.config.autoReload = false;
		var index = count - urls.length;
		var url = urls.shift();
		if (!url) {
			this.showStatus(this.lang.system.status.queuefinish);
			//this.config.autoReload = true;
			this.getServerStatus();
			if(labels != null)
				system.saveConfig();
			return;
		}
		this.showStatus(this.lang.system.status.queue + (index + 1) + "/" + (count) + "\n" + url, 0);
		transmission.addTorrentFromUrl(url, savepath, autostart, function (data) {
			if(labels != null && data.hashString != null)
				system.saveLabelsConfig(data.hashString, labels);
			system.addTorrentsToServer(urls, count, autostart, savepath, labels, serverLabels, sequential);
		}, serverLabels, sequential);
	},
	// Starts / pauses the selected torrent
	changeSelectedTorrentStatus: function (status, button, method) {
		var rows = this.control.torrentlist.datagrid("getChecked");
		var ids = new Array();
		if (!status) {
			status = "start";
		}
		for (var i in rows) {
			ids.push(rows[i].id);
		}

		if (!method) {
			method = "torrent-" + status;
		}
		if (ids.length > 0) {
			if (button) {
				var icon = button.linkbutton("options").iconCls;
				button.linkbutton({
					disabled: true,
					iconCls: "icon-loading"
				});
			}

			transmission.exec({
				method: method,
				arguments: {
					ids: ids
				}
			}, function (data) {
				if (button) {
					button.linkbutton({
						iconCls: icon, disabled: false
					});
				}
				if (data.result !== "success") return;
				system.control.torrentlist.datagrid("clearChecked");
				system.reloadTorrentBaseInfos(status === "reannounce" ? ids : undefined);
			});
		}
	},
	// get the magnetlink of torrent
	getTorrentMagnetLink: function (callback) {
		var rows = this.control.torrentlist.datagrid("getChecked");
		var ids = new Array();
		for (var i in rows) {
			ids.push(rows[i].id);
		}
		transmission.torrents.getMagnetLink(ids, callback);
	},
	// Looks for the specified torrent from the torrent list
	refreshSearchResults: function() {
		const results = transmission.torrents.search(this.searchKey);
		const text = this.lang.tree["search-result"] + " : " + this.searchKey + " (" + results.length + ")";
		// EasyUI tree titles accept HTML, including the search term.
		this.updateTreeNodeText("search-result", $("<span>").text(text).html());
	},
	searchTorrents: function (key) {
		if (!key) return;
		let node = this.panel.left.tree("find", "search-result");
		if (!node) {
			this.appendTreeNode("torrent-all", [{
				id: "search-result",
				text: "",
				iconCls: "iconfont tr-icon-search"
			}]);
			node = this.panel.left.tree("find", "search-result");
		}
		if (key !== this.searchKey && this.panel.left.data("currentNodeId") === "search-result") {
			this.control.torrentlist.datagrid("clearChecked");
			this.control.torrentlist.datagrid("options").pageNumber = 1;
		}
		this.searchKey = key;
		this.refreshSearchResults();
		this.panel.left.tree("select", node.target);
	},
	// Get the torrent details
	getTorrentInfos: function (id) {
		if (!transmission.torrents.all[id]) return;
		if (transmission.torrents.all[id].infoIsLoading) return;
		if (this.currentTorrentId > 0 && transmission.torrents.all[this.currentTorrentId]) {
			if (transmission.torrents.all[this.currentTorrentId].infoIsLoading) return;
		}
		this.currentTorrentId = id;
		// Loads only when expanded
		if (!this.panel.attribute.panel("options").collapsed) {
			//this.panel.attribute.panel({iconCls:"icon-loading"});
			var torrent = transmission.torrents.all[id];
			if (!torrent) return;
			torrent.infoIsLoading = true;
			var fields = "fileStats,trackerStats,peers,leftUntilDone,status,rateDownload,rateUpload,uploadedEver,uploadRatio,error,errorString,pieces,pieceCount,pieceSize";
			// If this is the first time to load this torrent information, load more information
			if (!torrent.moreInfosTag) {
				fields += ",files,trackers,comment,dateCreated,creator,downloadDir";
			}

			// Gets the list of files
			transmission.torrents.getMoreInfos(fields, id, function (result) {
				torrent.infoIsLoading = false;
				//system.panel.attribute.panel({iconCls:""});
				if (!result?.length || transmission.torrents.all[id] !== torrent) return;
				// Merge the currently returned value to the current torrent
				jQuery.extend(torrent, result[0]);
				if (system.currentTorrentId != id) return;

				torrent.completeSize = (torrent.totalSize - torrent.leftUntilDone);
				if (("files" in torrent) && torrent.files.length > 0) {
					torrent.moreInfosTag = true;
				}
				system.fillTorrentBaseInfos(torrent);
				system.fillTorrentFileList(torrent);
				system.fillTorrentServerList(torrent);
				system.fillTorrentPeersList(torrent);
				system.fillTorrentConfig(torrent);
				transmission.torrents.all[id] = torrent;
				transmission.torrents.datas[id] = torrent;
			});
		}
	},
	clearTorrentAttribute: function () {
		system.panel.attribute.find("#torrent-files-table").datagrid("loadData", []);
		system.panel.attribute.find("#torrent-servers-table").datagrid("loadData", []);
		system.panel.attribute.find("#torrent-peers-table").datagrid("loadData", []);
		system.panel.attribute.find("span[id*='torrent-attribute-value']").html("");
		$("#torrent-attribute-pieces").empty();
		$("#piece-inspect").prop("hidden", true);
	},
	// Updates the specified current page count
	updateCurrentPageDatas: function (keyField, datas, sourceTable) {
		// Get the current page data
		var rows = sourceTable.datagrid("getRows");
		var _options = sourceTable.datagrid("options");
		var orderField = null;
		if (_options.sortName) {
			orderField = _options.sortName;
			datas = datas.sort(arrayObjectSort(orderField, _options.sortOrder));
		}

		var isFileTable = (sourceTable.selector.indexOf("#torrent-files-table")!=-1);
		var tableData = sourceTable.datagrid("getData");
		var isFileFilterMode = isFileTable && !!tableData.filterString && tableData.torrentId==system.currentTorrentId;
		if (isFileFilterMode){
			datas = fileFilter(datas, tableData.filterString);
		}

		if (isFileFilterMode==false && (rows.length == 0 || (datas.length != tableData.total))) {
			sourceTable.datagrid({
				loadFilter: pagerFilter,
				pageNumber: 1,
				sortName: orderField,
				sortOrder: _options.sortOrder
			}).datagrid("loadData", datas);
			return;
		}

		// Setting data
		sourceTable.datagrid("getData").originalRows = datas;
		var start = (_options.pageNumber - 1) * parseInt(_options.pageSize);
		var end = start + parseInt(_options.pageSize);
		datas = (datas.slice(start, end));

		var newDatas = {};
		// Initializes the data under the current type
		for (var index in datas) {
			var item = datas[index];
			newDatas[item[keyField]] = item;
			item = null;
		}

		// Update the changed data
		for (var index = rows.length - 1; index >= 0; index--) {
			var item = rows[index];

			var data = newDatas[item[keyField]];

			if (data) {
				sourceTable.datagrid("updateRow", {
					index: index,
					row: data
				});
			} else {
				sourceTable.datagrid("deleteRow", index);
			}
			data = null;

			item = null;
		}
	},
	// Fill the seed with basic information
	fillTorrentBaseInfos: function (torrent) {
		$.each(torrent, function (key, value) {
			switch (key) {
				// Speed
				case "rateDownload":
				case "rateUpload":
					value = formatSize(value, true, "speed");
					break;

					// Size
				case "totalSize":
				case "uploadedEver":
				case "leftUntilDone":
				case "completeSize":
					value = formatSize(value);
					break;

					// Dates
				case "addedDate":
				case "dateCreated":
				case "doneDate":
					value = formatLongTime(value);
					break;

					// status
				case "status":
					value = system.lang.torrent["status-text"][value];
					break;
					// error
				case "error":
					if (value == 0) {
						system.panel.attribute.find("#torrent-attribute-tr-error").hide();
					} else {
						system.panel.attribute.find("#torrent-attribute-tr-error").show();
					}
					break;

				case "remainingTime":
					if (value>=3153600000000) {
						value = "∞";
					} else {
						value = getTotalTime(value);
					}
					
					break;

					// description
				case "errorString":
					value = transmission.trackerTiers.redact(value);
					// fall through
				case "name":
				case "downloadDir":
				case "creator":
					system.panel.attribute.find("#torrent-attribute-value-" + key).text(value);
					return;
				case "comment":
					value = system.replaceURI(value);
					break;

			}
			system.panel.attribute.find("#torrent-attribute-value-" + key).html(value);
		});
		$("#piece-inspect").prop("hidden", !transmission.capabilities.pieceAvailability);
		if (!torrent.pieceCount || !torrent.pieces) {
			$("#torrent-attribute-pieces").empty();
			return;
		}
		var pieces = new Base64().decode_bytes(torrent.pieces);
		var piece = 0;
		var pieceCount = torrent.pieceCount;
		var pieceSize = torrent.pieceSize;
		var piecesFlag = []; //inverted
		while(piece < pieceCount) {
			var bset = pieces.codePointAt(piece >> 3);
			for (var test=0x80; test > 0 && piece < pieceCount; test=test>>1, ++piece) {
				piecesFlag.push((bset & test)?false:true);
			}
		}
		var MAXCELLS = 500;
		
		var piecePerCell = parseInt((MAXCELLS-1+pieceCount)/MAXCELLS);
		var totalSize = torrent.totalSize;
		var cellCount = parseInt((piecePerCell-1+pieceCount)/piecePerCell);
		var cell = 0;
		var cells = '';
		for (var cell = 0, piece = 0; cell < cellCount; ++ cell) {
			var inCell = Math.min(piecePerCell, pieceCount - piece);
			var done = inCell;
			for (var i=0; i<inCell; ++i,++piece) {
				if (piecesFlag[piece]) --done;
			}
			var cellSize = formatSize(Math.min(pieceSize * inCell, totalSize - pieceSize * (piece - inCell)));
			var percent = parseInt(done*100/inCell);
			var rate = percent/100;
			var ramp = parseInt((Math.pow(128, rate)-1)*100/127)/100;
			cells += ('<i style="filter:saturate(' + ramp + ')" title="'+cellSize+' x '+percent+'%"></i>');
		}
		system.panel.attribute.find("#torrent-attribute-pieces").html(cells);
	},
	// Fill the torrent with a list of files
	fillTorrentFileList: function (torrent) {
		var files = torrent.files;
		var fileStats = torrent.fileStats;
		var datas = new Array();
		var namelength = torrent.name.length + 1;
		for (var index in files) {
			var file = files[index];
			var stats = fileStats[index];
			var percentDone = parseFloat(stats.bytesCompleted / file.length * 100).toFixed(2);
			datas.push({
				name: (file.name == torrent.name ? file.name : file.name.substr(namelength)),
				index: index,
				bytesCompleted: stats.bytesCompleted,
				percentDone: system.getTorrentProgressBar(percentDone, transmission._status.download),
				length: file.length,
				wanted: system.lang.torrent.attribute["status"][stats.wanted],
				priority: '<span class="iconlabel icon-flag-' + stats.priority + '">' + system.lang.torrent.attribute["priority"][stats.priority] + '</span>'
			});
		}

		this.updateCurrentPageDatas("index", datas, system.panel.attribute.find("#torrent-files-table"));

	},
	// Fill in the torrent server list
	fillTorrentServerList: function (torrent) {
		var trackerStats = torrent.trackerStats;
		var datas = new Array();
		for (var index in trackerStats) {
			var stats = trackerStats[index];
			var rowdata = {};
			for (var key in stats) {
				switch (key) {
					case "downloadCount":
					case "leecherCount":
					case "seederCount":
						rowdata[key] = (stats[key] == -1 ? system.lang["public"]["text-unknown"] : stats[key]);
						break;

					// state
					case "announceState":
						rowdata[key] = system.lang.torrent.attribute["servers-fields"]["announceStateText"][stats[key]];
						break;
					// Dates
					case "lastAnnounceTime":
					case "nextAnnounceTime":
						rowdata[key] = formatLongTime(stats[key]);
						break;

						// true/false
					case "lastAnnounceSucceeded":
					case "lastAnnounceTimedOut":
						rowdata[key] = system.lang.torrent.attribute["status"][stats[key]];
						break;

					default:
						rowdata[key] = stats[key];
						break;
				}
			}

			datas.push(rowdata);
		}
		// Replace the tracker information
		transmission.torrents.addTracker(torrent);

		this.updateCurrentPageDatas("id", datas, system.panel.attribute.find("#torrent-servers-table"));
		//console.log("datas:",datas);
		//system.panel.attribute.find("#torrent-servers-table").datagrid({loadFilter:pagerFilter,pageNumber:1}).datagrid("loadData",datas);
	},
	// Fill the torrent user list
	fillTorrentPeersList: function (torrent) {
		var peers = torrent.peers;
		var datas = new Array();

		for (var index in peers) {
			var item = peers[index];
			var rowdata = {};
			for (var key in item) {
				rowdata[key] = item[key];
			}

			if (system.config.ipInfoToken !== '' || system.config.ipInfoFlagUrl !== '') {
				let flag = '';
				let detail = '';
				let ip = rowdata['address'];

				if (system.config.ipInfoDetailUrl !== '') {
					if (this.ipdetail[ip] === undefined ){
							$.ajax({
								type: 'GET',
								url: this.expandIpInfoUrl(system.config.ipInfoDetailUrl, ip)
							}).done((data) => {
								if (data) {
									detail = data.trim();
									this.ipdetail[ip] = detail;
								}
							});
					} else {
						detail = this.ipdetail[ip];
					}
				}

				if (this.flags[ip] === undefined) {
					let url = ''
					if (system.config.ipInfoFlagUrl !== '') {
						url = this.expandIpInfoUrl(system.config.ipInfoFlagUrl, ip);
					} else {
						url = 'https://ipinfo.io/' + ip + '/country?token=' + system.config.ipInfoToken;
					}
					$.ajax({
						type: "GET",
						url: url
					}).done((data) => {
						if (data) {
							flag = data.toLowerCase().trim();
							this.flags[ip] = flag;
							$("img.img_ip-"+ip.replaceAll(/[:.]+/g,'_')).attr({
								src: this.rootPath + 'style/flags/' + flag + '.png',
								alt: flag,
								title: detail!==''? detail : flag
							}).show();
						}
					});
				} else {
					flag = this.flags[ip];
				}

				let img = "";
				if (flag) {
					img = '<img src="' + this.rootPath + 'style/flags/' + flag + '.png" alt="' + flag + '" title="' + (detail!==''? detail : flag) + '"> ';
				} else {
					img = '<img src="" class="img_ip-'+ip.replaceAll(/[:.]+/g,'_')+'" style="display:none;"> ';
				}
				rowdata['address'] = img + ip;
			}

			// 使用同类已有的翻译文本
			rowdata.isUTP = system.lang.torrent.attribute["status"][item.isUTP];
			var percentDone = parseFloat(item.progress * 100).toFixed(2);
			rowdata.progress = system.getTorrentProgressBar(percentDone, transmission._status.download)
			datas.push(rowdata);
		}

		this.updateCurrentPageDatas("address", datas, system.panel.attribute.find("#torrent-peers-table"));
		//console.log("datas:",datas);
		//system.panel.attribute.find("#torrent-peers-table").datagrid({loadFilter:pagerFilter,pageNumber:1}).datagrid("loadData",datas);
	},
	// Fill torrent parameters
	fillTorrentConfig: function (torrent) {
		if (system.panel.attribute.find("#torrent-attribute-tabs").data("selectedIndex") != 4) {
			return;
		}
		transmission.torrents.getConfig(torrent.id, function (result) {
			if (!result?.length || system.currentTorrentId !== torrent.id ||
				transmission.torrents.all[torrent.id] !== torrent) return;

			// Merge the currently returned value to the current torrent
			jQuery.extend(torrent, result[0]);
			if (system.currentTorrentId == 0) return;
			$.each(result[0], function (key, value) {
				var indeterminate = false;
				var checked = false;
				var useTag = false;
				switch (key) {
					//
					case "seedIdleMode":
					case "seedRatioMode":
						if (value == 0) {
							checked = false;
							indeterminate = true;
						}
						useTag = true;
					case "downloadLimited":
					case "uploadLimited":
						if (value == true || value == 1) {
							checked = true;
						}

						system.panel.attribute.find("input[enabledof='" + key + "']").prop("disabled", !checked);
						if (useTag) {
							system.panel.attribute.find("#" + key).prop("indeterminate", indeterminate).data("_tag", value)
						}
						system.panel.attribute.find("#" + key).prop("checked", checked);

						break;

					default:
						system.panel.attribute.find("#" + key).val(value);
						system.panel.attribute.find("#" + key).numberspinner("setValue", value);
						break;

				}
			});
		});
	},
	// Set the field display format		
	setFieldFormat: function (field) {
		if (field.formatter) {
			switch (field.formatter) {
				case "size":
					field.formatter = function (value, row, index) {
						return formatSize(value);
					};
					break;
				case "speed":
					field.formatter = function (value, row, index) {
						return formatSize(value, true, "speed");
					};
					break;

				case "longtime":
					field.formatter = function (value, row, index) {
						return formatLongTime(value);
					};
					break;

				case "progress":
					field.formatter = function (value, row, index) {
						var percentDone = parseFloat(value * 100).toFixed(2);
						return system.getTorrentProgressBar(percentDone, transmission.torrents.all[row["id"]]);
					};
					break;

				case "_usename_":
					switch (field.field) {
						case "name":
							field.formatter = function (value, row, index) {
								return system.getTorrentNameBar(transmission.torrents.all[row["id"]]);
							};
							break;
					}
					break;
				case "ratio":
					field.formatter = function (value, row, index) {
						var className = '';
						if (parseFloat(value) < 1 && value!=-1) {
							className = 'text-status-warning';
						}
						return '<span class="' + className + '">' + (value==-1?"∞":value) + '</span>';
					};
					break;

				case "remainingTime":
					field.formatter = function (value, row, index) {
						if (value>=3153600000000) {
							return "∞";
						}
						return getTotalTime(value);
					};
					break;

				case "sequential":
					field.formatter = function(value) {
						if (typeof value !== "boolean") return "—";
						return value ? system.lang.sequential.on : system.lang.sequential.off;
					};
					break;
				case "bandwidthGroup":
					field.formatter = function(value) {
						const text = typeof value === "string" ? value || system.lang.bandwidth["bw-empty"] :
							system.lang.bandwidth["bw-unknown"];
						return $("<span>").text(text).html();
					};
					break;
				case "serverLabels":
					field.formatter = function(value) {
						if (!Array.isArray(value)) return "";
						const box = $("<span>");
						for (const name of value) {
							const id = transmission.torrents.labelId(name);
							$("<i>", { class: "server-label-mark", "data-label": id })
								.css("background-color", system.serverLabelColor(id)).appendTo(box);
							$("<span>").text(name).appendTo(box);
						}
						return box.html();
					};
					break;
				case "labels":
					field.formatter = function(value, row, index) {
						return system.formetTorrentLabels(value, row.hashString);
					}
					break;
				
				case "color":
					field.formatter = function(value, row, index) {
						var box = $("<span class='user-label'/>").html(value).css({
							"background-color": value,
							"color": (getGrayLevel(value) > 0.5 ? "#000" : "#fff")
						});
						return box.get(0).outerHTML;
					}
					break;
			}
		}
	},
	// Reload the data		
	reloadData: function () {
		if (this.popoverCount>0) {
			clearTimeout(this.autoReloadTimer);
			this.autoReloadTimer = setTimeout(function(){
				system.reloadData();
			}, 2000);
			return;
		}
		return transmission.refresh();
	},
	// Each parent sorts ahead of its children. Use the same live index as
	// filtering, without rebuilding the tree from historical download choices.
	loadFolderList: function () {
		this.removeTreeNode("folders-loading");
		const folders = Object.values(transmission.torrents.folders);
		if (!folders.length) {
			this.initUIStatus();
			return;
		}
		folders.sort((a, b) => a.path < b.path ? -1 : a.path > b.path ? 1 : 0);
		timedChunk(folders, this.appendFolder, this, 10, function () {
			if ($.ua.browser.name == "Firefox" && $.ua.browser.major < 60) {
				system.panel.left.find("span.nav-total-size").css("margin-top", "-19px");
			}
			system.initUIStatus();
		});
	},
	appendFolder: function (folder) {
		const id = folder.nodeid;
		// A refresh may have removed this folder while the chunk was queued.
		const view = transmission.torrents.folderView(id, this.config.hideSubfolders);
		if (!view) return;
		const label = $("<span>").text(folder.name).html();
		const text = label + this.showNodeMoreInfos(view.torrents.length, view.size, true);
		const tree = this.panel.left;
		if (tree.tree("find", id)) {
			this.updateTreeNodeText(id, text);
			return;
		}
		const parent = tree.tree("find", folder.parentid);
		if (!parent) return;
		const firstChild = tree.tree("isLeaf", parent.target);
		this.appendTreeNode(parent, [{
			id, text, downDir: folder.downDir, iconCls: "iconfont tr-icon-file"
		}]);
		if (firstChild && folder.parentid !== "folders") tree.tree("collapse", parent.target);
	},
	replaceURI: function (text) {
		var reg = /(http|https|ftp):\/\/([^/:]+)(:\d*)?([^# ]*)/ig;
		return text.replace(reg, function (url) {
			return '<a href="' + url + '" target="_blank">' + url + '</a>';
		});
	},
	// Load the parameters from cookies		
	readConfig: function () {
		this.readUserConfig();
		// 将原来的cookies的方式改为本地存储的方式
		var config = this.getStorageData(this.configHead + '.system');
		if (config) {
			this.config = $.extend(true, this.config, JSON.parse(config));
		}

		for (var key in this.storageKeys.dictionary) {
			this.dictionary[key] = this.getStorageData(this.storageKeys.dictionary[key]);
		}
	},
	// Save the parameters in cookies		
	saveConfig: function () {
		this.setStorageData(this.configHead + '.system', JSON.stringify(this.config));
		for (var key in this.storageKeys.dictionary) {
			this.setStorageData(this.storageKeys.dictionary[key], this.dictionary[key]);
		}
		this.saveUserConfig();
	},
	// Save labels config for torrent if need
	saveLabelsConfig: function(hash, labels){
		if(system.config.nav.labels){
			if (labels.length==0) {
				delete system.config.labelMaps[hash];
			} else {
				system.config.labelMaps[hash] = labels;
			}
		}
	},
	readUserConfig: function () {
		var local = window.localStorage[this.configHead];
		if (local) {
			var localOptions = JSON.parse(local);
			this.userConfig = $.extend(true, this.userConfig, localOptions);
		}
	},
	saveUserConfig: function () {
		window.localStorage[this.configHead] = JSON.stringify(this.userConfig);
	},
	// Upload the torrent file		
	uploadTorrentFile: function (fileInputId, savePath, paused, callback, serverLabels, sequential) {
		// Determines whether the FileReader interface is supported
		if (window.FileReader) {
			var files = $("input[id='" + fileInputId + "']")[0].files;
			$.each(files, function (index, file) {
				transmission.addTorrentFromFile(file, savePath, paused, callback, files.length, serverLabels, sequential);
			});
		} else {
			alert(system.lang["public"]["text-browsers-not-support-features"]);
		}
	},
	// Set the language to reload the page		
	changeLanguages: function (lang) {
		if (lang == this.lang.name || !lang) return;

		this.config.defaultLang = lang;
		this.saveConfig();
		location.href = "?lang=" + lang;
	},
	getStorageData: function (key, defaultValue) {
		return (window.localStorage[key] == null ? defaultValue : window.localStorage[key]);
	},
	setStorageData: function (key, value) {
		window.localStorage[key] = value;
	},
	/**
	 * Opens the specified template window
	 * 打开指定的模板
	 * @param config 指定参数
	 * 	type: 0 窗口，1 tooltip；默认为 0
	 */
	openDialogFromTemplate: function (config) {
		var defaultConfig = {
			id: null,
			options: null,
			datas: null,
			// 0 窗口，1 tooltip
			type: 0
		};
		config = $.extend(true, defaultConfig, config);

		if (config.id == null) return;

		var dialogId = config.id;
		var options = config.options;
		var datas = config.datas;

		var dialog = $("#" + dialogId);
		if (dialog.length) {
			if (datas) {
				$.each(datas, function (key, value) {
					dialog.data(key, value);
				});
			}

			if (config.type==0 && dialog.attr("type")==config.type) {
				dialog.dialog("open");
				dialog.dialog({
					content: system.templates[dialogId]
				});
				return;
			} else {
				if (system.popoverCount!=0) {
					setTimeout(function(){
						system.openDialogFromTemplate(config);
					}, 350);
					return;
				}
				dialog.remove();
			}
		}

		var defaultOptions = {
			title: "",
			width: 100,
			height: 100,
			resizable: false,
			cache: true,
			content: system.lang.dialog["system-config"].loading,
			modal: true
		};
		options = $.extend(true, defaultOptions, options);

		dialog = $("<div/>").attr({
			"id": dialogId,
			"type": config.type
		}).appendTo(document.body);
		if (config.type==0) {
			dialog.dialog(options);
		} else {
			dialog.css({
				width: options.width,
				height: options.height
			}).data("popoverSource", config.source);

			$(config.source).webuiPopover({
				url: '#' + dialogId,
				title: options.title,
				width: options.width, 
				height: options.height -18,
				padding: false,
				onHide: function(e) {
					$(config.source).webuiPopover("destroy");
					$("#" + dialogId).remove();
					$(e).remove();
					system.popoverCount--;
					if (config.onClose) {
						config.onClose(config.source);
					}
				},
				onShow: function() {
					system.popoverCount++;
				}
			});
		}

		$.get(system.rootPath + "template/" + dialogId + ".html?time=" + (new Date()), function (data) {
			system.templates[dialogId] = data;
			if (datas) {
				$.each(datas, function (key, value) {
					$("#" + dialogId).data(key, value);
				});
			}

			if (config.type==0) {
				$("#" + dialogId).dialog({
					content: data
				});
			} else {
				dialog.html(data);
				$.parser.parse("#" + dialogId);
				$(config.source).webuiPopover("show");
			}
		});
	},
	// Debugging information		
	debug: function (label, text) {
		if (window.console) {
			if (window.console.log) {
				window.console.log(label, text);
			}
		}
	},
	/**
	 * 初始化主题
	 */
	initThemes: function () {
		if (this.themes) {
			$('#select-themes').combobox({
				groupField: 'group',
				data: this.themes,
				editable: false,
				panelHeight: 'auto',
				onChange: function (value) {
					var values = (value + ";").split(";");
					var theme = values[0];
					var logo = values[1] || "logo.png";
					$("#styleEasyui").attr('href', 'tr-web-control/script/easyui/themes/' + theme + '/easyui.css');
					$("#logo").attr("src", "tr-web-control/" + logo);
					system.config.theme = value;
					system.saveConfig();
				},
				onLoadSuccess: function () {
					$(this).combobox('setValue', system.config.theme || "default");
				}
			});
		}
	},
	/**
	 * 根据指定的文本获取有效的树形目录Key
	 */
	getValidTreeKey: function(text) {
		if (!text) return "";
		var _key = this.B64.encode(text);
		return _key.replace(/[+|\/|=]/g,"0");
	},

	expandIpInfoUrl: function (url, ip) {
		if (url=='' || url==undefined) {
			return '';
		}
		return url.replace("%ip", ip)
				  .replace("%lang", system.lang.name)
				  .replace("%hostname", document.location.hostname)
				  .replace("%host", document.location.host)
				  .replace("%protocol", document.location.protocol)
				  .replace("%navlang", navigator.language);
	}
};

$(document).ready(function () {
	// Translations without the new dialog strings must inherit the English defaults.
	$.when(
		$.getJSON(system.rootPath + "i18n/en.json?v=" + system.version),
		$.getJSON(system.rootPath + "i18n.json")
	).done(function(defaults, languages){
		system.defaultLang = defaults[0];
		system.languages = languages[0];
		system.init(location.search.getQueryString("lang"), location.search.getQueryString("local"));
	});
});

function fileFilter(dataRows, filterString) {
	var filter = new RegExp(filterString || ".*");
	var rawDataFiltered = new Array;
	for (var j=0;j<dataRows.length;++j){
		if (filter.test(dataRows[j].name)){
			rawDataFiltered.push(dataRows[j]);
		}
	}
	return rawDataFiltered;
}

function restoreFileFilterInputbox(defaultFilter) {
	var langText = system.lang.torrent.attribute["filter-template-text"];
	var filterTemplate =[{
							"id":1,
							"text": langText ? langText["1"] : "All",
							"desc":".*"
						},{
							"id":2,
							"text": langText ? langText["2"] : "BitComet padding file",
							"desc":"____padding_file"
						},{
							"id":3,
							"text": langText ? langText["3"] : "Unnecessary files",
							"desc":"(.*\\.(url|lnk)$)|(RARBG_DO_NOT_MIRROR\\.exe)|(____padding_file)"
						}];
	$('<input id="torrent-files-filter-string" style="width:300px;">').insertAfter("#torrent-files-filter").combobox({
		valueField: 'desc',
		textField: 'desc',
		panelWidth: 400,
		panelHeight: 'auto',
		formatter: function(row){
			var s = '<span style="font-weight:bold; padding:3px;">'+row.text+'</span><br/>'+
					'<span style="padding-left:10px;">'+row.desc+'</span>';
			return s;
		}
	}).combobox("loadData", filterTemplate).combobox("setValue", defaultFilter);
}

function pagerFilter(data) {
	var isFileData = false;
	var filterChanged = false;

	if (typeof data.length == 'number' && typeof data.splice == 'function') { // is array
		data = {
			total: data.length,
			rows: data
		}
	}

	isFileData = this.id=="torrent-files-table";
	if (isFileData) {
		var fileFilterString = $("#torrent-files-filter-string").val();
		filterChanged = ( (data.filterString!==fileFilterString) || 
						  (data.filterString && data.originalRows.length==data.unfilteredRows.length)
						);
		if (filterChanged) {
			data.torrentId = system.currentTorrentId;
			var rawData = (data.unfilteredRows) || (data.originalRows) || (data.rows);
			var rawDataFiltered = fileFilter(rawData, fileFilterString);
			data.originalRows = rawDataFiltered;
			data.total = rawDataFiltered.length;
			if (!data.unfilteredRows) {
				data.unfilteredRows = (rawData);
			}
			data.filterString = fileFilterString;
		}
	}
	
	var dg = $(this);
	var opts = dg.datagrid('options');
	var pager = dg.datagrid('getPager');
	var buttons = dg.data("buttons");
	//system.debug("pagerFilter.buttons:",buttons);
	pager.pagination({
		onSelectPage: function (pageNum, pageSize) {
			opts.pageNumber = pageNum;
			opts.pageSize = pageSize;
			pager.pagination('refresh', {
				pageNumber: pageNum,
				pageSize: pageSize
			});
			dg.datagrid('loadData', data);
		},
		buttons: buttons
	});
	if (!data.originalRows) {
		data.originalRows = (data.rows);
	}
	var start = filterChanged ? 0 : (opts.pageNumber - 1) * parseInt(opts.pageSize);
	var end = start + parseInt(opts.pageSize);
	data.rows = (data.originalRows.slice(start, end));

	if (buttons && buttons.length) {
		for (var i=0;i<buttons.length;i++) {
			var button = buttons[i];
			if (button.id && button.title) {
				$("#"+button.id, pager).attr("title", button.title);
			}
		}
	}

	if (isFileData) {
		restoreFileFilterInputbox(fileFilterString);
	}

	return data;
}
