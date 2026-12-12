# ChangeLog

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