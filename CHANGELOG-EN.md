# ChangeLog

## 2026-12-16 · Plus v2.0.1

[Download v2.0.1](https://github.com/InphinitiZ/transmission-web-control-plus/releases/tag/v2.0.1) · [Installation and rollback (Chinese)](https://github.com/InphinitiZ/transmission-web-control-plus/blob/v2.0.1/release/INSTALL.md)

- Both interfaces open **Downloading** if any torrent is downloading, even at zero speed. Otherwise they show all torrents. Filters and searches you choose while connecting take precedence and stay in place on refresh.
- The browser remembers the last interface for each site and web directory, including pages restored with Back or Forward. Manual switching works even if local storage is blocked.
- Fixed an intermittent error on redirects to the classic mobile page and a WebKit error when leaving the classic page while its locale file was still loading.
- The modern sidebar restores **Active** for torrents currently uploading or downloading data. [Tracker warnings](docs/modern-alerts.png) appear under torrent names alongside the transfer status. Both interfaces recheck pending announces to catch initial failures.
- The modern [sort menu](docs/modern-sort.png) offers 19 fields, a secondary sort for ties and an option to put warnings and errors first. The desktop list adds 11 optional columns. The browser remembers these settings.

Bookmark `/transmission/web/` to reopen your preferred interface. Opening `index.html` or `modern.html` directly selects and remembers that interface.

## 2026-12-13 · Plus v2.0.1-rc.1

[Download the release candidate](https://github.com/InphinitiZ/transmission-web-control-plus/releases/tag/v2.0.1-rc.1) · [Installation and rollback (Chinese)](https://github.com/InphinitiZ/transmission-web-control-plus/blob/v2.0.1-rc.1/release/INSTALL.md)

- The modern sidebar includes **Active** again. Both Active and Transferring count torrents currently transferring data in either direction.
- Tracker warnings show a reason under the name while preserving the transfer status. Filter for warnings in the sidebar. Both interfaces recheck queued and in-flight announces so an initial failure is visible after starting a torrent.
- Sort by any of 19 fields, choose a secondary field for ties and optionally put issues first. The modern desktop list offers 11 additional columns. The browser remembers these settings.

## 2026-12-13 · Plus v2.0.0

[Download v2.0.0](https://github.com/InphinitiZ/transmission-web-control-plus/releases/tag/v2.0.0) · [Installation and rollback (Chinese)](https://github.com/InphinitiZ/transmission-web-control-plus/blob/v2.0.0/release/INSTALL.md) · [Desktop](docs/modern-overview.png) · [Mobile](docs/modern-phone.png)

- Both interfaces ship in one package. Classic opens on the first visit. Choose **Modern UI** on the classic desktop toolbar or in the mobile menu. Choose **Classic UI** to return. The browser remembers your choice for that Web directory.
- The modern list supports virtual scrolling, pagination, combined filters, configurable columns, a speed chart and dark mode. A stable row container prevents WebKit from losing the scroll position when a focused row leaves the viewport.
- Inspect files, priorities, peers, pieces and tracker tiers. Rename files and folders or change a torrent’s location. Bulk tracker replacement in the modern UI is limited to selected torrents.
- Add local torrents, URLs, hashes and magnets together. Choose files before submitting supported local torrents. For magnets, wait for metadata and open Files. Removing a torrent from the modern UI keeps files on disk.
- Configure queues, speed schedules, seeding, networking and bandwidth groups. Sequential downloads and IP-specific port tests require Transmission 4.1 or later. The new interface supports English and Simplified and Traditional Chinese.

After upgrading, force a browser refresh. Open `index.html` directly to return to the classic interface. Its local label migration and plugins remain available.

## 2026-12-13 · Plus v1.10.0

[Download v1.10.0](https://github.com/InphinitiZ/transmission-web-control-plus/releases/tag/v1.10.0) · [Installation and rollback (Chinese)](https://github.com/InphinitiZ/transmission-web-control-plus/blob/v1.10.0/release/INSTALL.md) · [Benchmarks (Chinese)](https://github.com/InphinitiZ/transmission-web-control-plus/blob/v1.10.0/PERFORMANCE.md)

- Keep unchanged desktop rows in place and skip index rebuilds on idle polls. Both interfaces request tables on RPC 16 and later to avoid sending the same field names for every torrent.
- Reuse tracker statistics during automatic refreshes and fetch missing or changed entries as needed. The client checks the full list roughly once a minute and refreshes all tracker statistics about every two minutes. Use the desktop refresh button to see current counts and warnings immediately.
- Use JSON-RPC 2.0 automatically on Transmission 4.1 and later. Older daemons keep the legacy protocol. Both interfaces translate field names, encryption settings and file selection flags.
- Match each JSON-RPC response to its request ID. Timeouts, lost connections and mismatched IDs do not trigger automatic retries of writes. An HTTP 409 with a session token allows one retry with the same request body.

Force a browser refresh after upgrading and check for version 1.10.0. No manual protocol configuration is needed.

## 2026-12-13 · Plus v1.9.0

[Download v1.9.0](https://github.com/InphinitiZ/transmission-web-control-plus/releases/tag/v1.9.0) · [Installation and rollback (Chinese)](https://github.com/InphinitiZ/transmission-web-control-plus/blob/v1.9.0/release/INSTALL.md)

- Select one torrent on desktop or mobile to inspect piece availability. Transmission 4.0 and later can show which missing pieces have no connected source. Transmission 4.1 also maps them to files, including shared pieces and skipped files.
- Edit tracker tiers on desktop and mobile with Transmission 4.0 and later. Move addresses between tiers, reorder groups, undo edits and preview changes. The editor masks paths and keys, checks for concurrent changes and verifies the saved list.
- Confirm new tracker addresses and batch replacements for private torrents. On Transmission 4.x, Plus checks new addresses against the server's public defaults. Clearing every tier requires confirmation.
- Fix an implicit settings write during desktop port tests. Transmission 4.1 supports IPv4 and IPv6 tests together or separately, plus TCP and µTP preferences. Transmission 4.0 retains a single test and the µTP switch.

Tests contact an external service using the current listening port. Failed checks leave the port status unknown. Force a browser refresh after upgrading. Rolling back the Web UI preserves changes already saved on the server.

## 2026-12-13 · Plus v1.8.0

[Download v1.8.0](https://github.com/InphinitiZ/transmission-web-control-plus/releases/tag/v1.8.0) · [Installation and rollback (Chinese)](https://github.com/InphinitiZ/transmission-web-control-plus/blob/v1.8.0/release/INSTALL.md)

- Filter torrents by server label, view totals, edit labels in batches and preview migration on desktop. Existing browser labels stay local. Desktop and mobile users can set labels when adding torrents on Transmission 4.x.
- Create bandwidth groups on desktop with Transmission 4.x. Torrents share upload and download limits while retaining their individual settings.
- Toggle sequential downloads for new or existing torrents on desktop and mobile with Transmission 4.1. Desktop users can also change the default for new torrents.
- Review selections across pages and open batch actions from the sidebar. Fix stale selections after switching filters, empty last pages, outdated search results and truncated names. Track label edits and stop pending changes.

Tested on isolated instances of Transmission 4.0.5 and 4.1.5. Force a browser refresh after upgrading. Rolling back the Web UI preserves changes already saved on the server.

## 2026-12-12 · Plus v1.7.0

[Download the first stable Plus release](https://github.com/InphinitiZ/transmission-web-control-plus/releases/tag/v1.7.0) · [Installation and rollback (Chinese)](https://github.com/InphinitiZ/transmission-web-control-plus/blob/v1.7.0/release/INSTALL.md)

Tested with Transmission 4.0.5 and 4.1.5.

- Preview tracker replacements across all torrents, recheck tiers before writing, and verify each result. Fix replacements when the same URL appears at different positions.
- Keep folders with similar names distinct. Update counts and sizes when hiding subfolders.
- Resume polling after an empty list or a disconnect. Preserve unchanged per-torrent speed settings when editing multiple torrents.
- Ship a standalone Web archive and an offline installation kit. Repeated upgrades preserve the original backup. The upstream update check is disabled.
- Upgrading from rc.1? Use the new script with `--sha256-file` to select the Web archive digest by filename, even when the ZIP appears first. The original `--sha256` option is still supported.

The long-running upload limit issue on Synology [#649](https://github.com/ronggang/transmission-web-control/issues/649) remains unconfirmed. Rolling back the Web UI keeps changes already applied to torrents.

## Upstream history

### 2018.03.30 v1.5.1-update2
* Fixed
	* Fix the torrent list to show misplaced bugs; Fixed #169 #170
	* Fix prompt text for some buttons in the torrent Properties window;
	* Fix right-click "Copy download location to clipboard" feature in the torrent list; #171
* Add
	* Add "Restore UI Default Settings" feature;
	* Add "Copy download location to clipboard" in Base>Download Dir ; #171

### 2018.03.29 v1.5.1-update1
* Fixed #165 #166 #167 #168

### 2018.03.28 v1.5.1
#### Note: The new update address will be enabled from this release, please download the installation script again. 

https://github.com/ronggang/transmission-web-control/blob/master/release/install-tr-control.sh

* [-] Delete the src.tar.gz files under this repository, and then no longer save the packaging documents under this repository; 

* [!] Fix the remaining time sorting error; fixed #161
* [!] Fix width of the "Config" window; Fixed #158
* [!] Fix parameter Configuration "Use schedule" when clicked, the Time input box status has no updated bug;

* [*] Update the installation script, the package file address points to the new repository;
* [*] Restore display of the list of BT servers, add parameters can be set; Close #161

* [+] Add the interface state memory function, cancel the "Auto expand attribute" function;
* [+] Add additional parameter setting options for configuring some parameters outside of TR's own function; 
* [+] Add the "Copy Save directory to clipboard" feature;

Before 2018
 - Updated the install tar file
 - Fixed several typos in English interface
 - Added http install script
 - Added install.sh with English comments
 - Updated easyui to 1.5.1 and jquery to 1.12.4 By -- @balonik
 - Fixed issue #20, #21, #23, #39, #40, #43, #44 #53 By -- @balonik
 - Replaced some Chinese comments to English
 - Fixed issue #77，#81 (Please clear your cookies if you encounter any error) By -- @balonik
 - Now the maximum number of torrents per page is 300，meanwhile, you can still modify the file config.js "pagination:true" to "pagination:false" in order to show ALL the torrents. By -- @balonik
