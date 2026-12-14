# Technical Reference

This document provides a descriptive technical record of the project's components and configuration.

## 📁 Directory Structure

```text
migasfree-play/
├── 📦 src-electron/           # Electron main process
│   ├── electron-main.js       # Window, IPC, CLI spawn
│   ├── electron-preload.js    # Secure bridge renderer ↔ main
│   ├── handlers/              # IPC Handlers
│   ├── resources/             # Static resources
│   │   └── scripts/           # Python scripts (.py)
│   └── python-utils.js        # Python execution utilities
│
├── 🎨 src/                    # Renderer process (Vue/Quasar)
│   ├── boot/                  # App initialization (axios, i18n)
│   ├── stores/                # Pinia Stores (Business Logic)
│   ├── pages/                 # Main views
│   ├── components/            # Reusable components
│   └── i18n/                  # Translations (6 languages)
│
├── 🧪 test/                   # Unit tests
└── 📋 packaging/              # Debian/RPM/Arch/WPT packaging
```

## 📡 IPC Channels

| Channel                                                                          | Type    | Description                                                               |
| -------------------------------------------------------------------------------- | ------- | ------------------------------------------------------------------------- |
| `app:get-env-config`                                                             | invoke  | Get non-sensitive `MFP_*` config (`executionsLimit`)                      |
| `app:get-platform`                                                               | invoke  | Get OS platform (`linux`/`win32`)                                         |
| `app:get-sync-after-start`                                                       | invoke  | Check if synchronization on startup is requested                          |
| `app:set-can-exit`                                                               | send    | Toggle window close prevention                                            |
| `app:trigger-sync`                                                               | receive | Listen for synchronization requests from secondary instances              |
| `app:update-available`                                                           | receive | Notify renderer that a background app update occurred                     |
| `app:relaunch`                                                                   | send    | Restart the application safely                                            |
| `window:show`                                                                    | invoke  | Force show the application window                                         |
| `window:is-minimized`                                                            | invoke  | Check whether the window is minimized                                     |
| `window:close`                                                                   | invoke  | Close the application window                                              |
| `theme:should-use-dark-colors`                                                   | invoke  | Query effective OS dark theme (async, root-safe on Linux)                 |
| `theme:native-updated`                                                           | receive | Notify renderer when OS theme preference changes                          |
| `preferences:*`                                                                  | invoke  | Read/write `settings.json` and query client/server config                 |
| `token:*`                                                                        | invoke  | Read/write cached token (`0600`) and request server auth token            |
| `packages:*`                                                                     | invoke  | Query available, installed, and inventory packages                        |
| `apps:*` / `devices:*` / `computer:*` / `tags:*` / `executions:*` / `user:check` | invoke  | Domain IPC handlers backed by `migasfree` CLI (v5) or Python scripts (v4) |
| `command:spawn`                                                                  | send    | Execute allowlisted `migasfree` system command (`shell: false`)           |
| `command:kill`                                                                   | send    | Terminate running command process tree                                    |

## 🔐 Environment Variables

| Variable               | Description                                | Default          |
| ---------------------- | ------------------------------------------ | ---------------- |
| `MFP_USER`             | Username for server authentication         | `migasfree-play` |
| `MFP_PASSWORD`         | Password for server authentication         | `migasfree-play` |
| `MFP_EXECUTIONS_LIMIT` | Maximum stored executions in history (int) | `5`              |
| `MFP_QUASAR_PORT`      | Dev server port (Development only)         | `9999`           |

> **Note on Client v5**: When working with `migasfree-client` v5 or higher, `MFP_USER` and `MFP_PASSWORD` are completely **optional and innocuous**. Mutual TLS (mTLS) is automatically enabled using the system's client certificates, rendering plaintext password authentication unnecessary.

## 🧭 UI Navigation Icons

| Icon | Section         | Description                    |
| ---- | --------------- | ------------------------------ |
| ⠿    | **Apps**        | The application catalog.       |
| 🖨️   | **Devices**     | Hardware and peripherals.      |
| 🏷️   | **Tags**        | Computer categories/tags.      |
| 📋   | **Details**     | Execution logs and details.    |
| ℹ️   | **Info**        | System and server information. |
| ⚙️   | **Preferences** | Application settings.          |

## 📦 Application States

Each application in the catalog card can be in one of the following states based on the availability of its packages in the configured repositories and the user's privilege level:

| State                   | Badge / Button Icon                                         | Color       | Description                                                                                                                                                     |
| ----------------------- | ----------------------------------------------------------- | ----------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Installed**           | `mdi-check-circle-outline` (Badge)<br>`mdi-delete` (Action) | Green / Red | All packages are installed. If the user has privileges (or the app's level is User), a red trash bin button is available to uninstall it.                       |
| **Installable**         | `mdi-download` (Action)                                     | Green       | The packages are available in the repositories but not installed. Clicking the green arrow installs them.                                                       |
| **Requires Privileges** | `mdi-wizard-hat` (Action)                                   | Orange      | The packages are available, but the app's level is Administrator. Clicking this button prompts for administrative credentials.                                  |
| **Not Available**       | `mdi-package-variant-remove` (Status)                       | Brown       | One or more packages associated with the application are missing from the repositories configured for this computer. The tooltip displays the missing packages. |

## 📋 Packaging

### Debian/Ubuntu

```bash
sudo apt install devscripts build-essential debhelper
yarn build
cd packaging
DEB_BUILD_OPTIONS=noautodbgsym debuild --no-lintian --no-tgz-check -us -uc
```

### RPM (Fedora/RHEL)

```bash
yarn build
cd packaging/rpm
./create-package
```

### Arch Linux

```bash
cd packaging
makepkg
```

## 🚀 Production Usage

| Mode           | Command                     | Description                                                     |
| -------------- | --------------------------- | --------------------------------------------------------------- |
| Normal         | `sudo migasfree-play`       | Standard graphical launch                                       |
| Immediate Sync | `sudo migasfree-play sync`  | Syncs and minimizes (or triggers sync in already open instance) |
| Debug Mode     | `sudo migasfree-play debug` | Run with logs and devtools enabled                              |

## ⚙️ Settings Schema

File location: `~/.migasfree-play/settings.json` (usually `/root/.migasfree-play/` when running with sudo)

| Key                 | Description                            | Type    |
| ------------------- | -------------------------------------- | ------- |
| `language`          | App locale (e.g., `es_ES`)             | string  |
| `dark_mode`         | Theme mode (`system`, `light`, `dark`) | string  |
| `show_sync_details` | Show detailed logs in sync             | boolean |
| `show_*`            | Toggle visibility of UI sections       | boolean |

## 🌐 Available Languages

- English (en_US)
- Español (es_ES)
- Français (fr_FR)
- Català (ca_ES)
- Euskara (eu_ES)
- Galego (gl_ES)

---

_Back to [README.md](../../README.md)_
