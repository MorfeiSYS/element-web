/*
Copyright 2026 MorfeiSYS

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import { app, autoUpdater, ipcMain } from "electron";

import { getSquirrelExecutable } from "./squirrelhooks.js";
import {
    fetchLatestGithubRelease,
    findMacReleasesJsonAsset,
    findWindowsNupkgAsset,
    isVersionNewer,
    releaseVersion,
    win32ArchFromProcessArch,
} from "./github-release-update-lib.js";

const UPDATE_POLL_INTERVAL_MS = 60 * 60 * 1000;
const INITIAL_UPDATE_DELAY_MS = 30 * 1000;

let pendingWindowsUpdateUrl: string | undefined;
let pendingWindowsReleaseName: string | undefined;

function ipcChannelSendUpdateStatus(status: boolean | string): void {
    global.mainWindow?.webContents.send("check_updates", status);
}

function notifyUpdateDownloaded(releaseName: string, updateURL: string): void {
    const payload = {
        releaseNotes: "",
        releaseName,
        releaseDate: new Date(),
        updateURL,
    };
    global.mainWindow?.webContents.send("update-downloaded", payload);
}

async function checkMacGithubRelease(repo: string): Promise<void> {
    const release = await fetchLatestGithubRelease(repo);
    const latest = releaseVersion(release);
    if (!isVersionNewer(latest, app.getVersion())) {
        ipcChannelSendUpdateStatus(false);
        return;
    }

    const manifest = findMacReleasesJsonAsset(release.assets);
    if (!manifest) {
        console.warn("Latest GitHub release has no releases.json asset; cannot auto-update on macOS");
        ipcChannelSendUpdateStatus("Release is missing releases.json");
        return;
    }

    autoUpdater.setFeedURL({ url: manifest.browser_download_url, serverType: "json" });
    try {
        const res = await fetch(manifest.browser_download_url);
        const { currentRelease } = (await res.json()) as { currentRelease: string };
        if (currentRelease === app.getVersion()) {
            ipcChannelSendUpdateStatus(false);
            return;
        }
    } catch (err) {
        console.error("Error checking macOS GitHub release manifest", err);
        ipcChannelSendUpdateStatus(false);
        return;
    }
    autoUpdater.checkForUpdates();
}

async function checkWin32GithubRelease(repo: string): Promise<void> {
    const release = await fetchLatestGithubRelease(repo);
    const latest = releaseVersion(release);
    const arch = win32ArchFromProcessArch(process.arch);
    const nupkg = findWindowsNupkgAsset(release.assets, latest, arch);

    if (!isVersionNewer(latest, app.getVersion())) {
        ipcChannelSendUpdateStatus(false);
        pendingWindowsUpdateUrl = undefined;
        pendingWindowsReleaseName = undefined;
        return;
    }

    if (!nupkg) {
        console.warn(`No Windows nupkg asset for arch ${arch} in latest GitHub release`);
        ipcChannelSendUpdateStatus(`Release is missing ${arch} nupkg`);
        return;
    }

    pendingWindowsUpdateUrl = nupkg.browser_download_url;
    pendingWindowsReleaseName = latest;
    ipcChannelSendUpdateStatus(true);
    notifyUpdateDownloaded(latest, nupkg.browser_download_url);
}

async function pollGithubRelease(repo: string): Promise<void> {
    try {
        if (process.platform === "darwin") {
            await checkMacGithubRelease(repo);
        } else if (process.platform === "win32") {
            await checkWin32GithubRelease(repo);
        }
    } catch (e) {
        const message = e instanceof Error ? e.message : String(e);
        console.log("Couldn't check GitHub release for update", message);
        ipcChannelSendUpdateStatus(message);
    }
}

/**
 * Whether a GitHub Release Windows update is waiting to be installed.
 */
export function hasPendingGithubWindowsUpdate(): boolean {
    return Boolean(pendingWindowsUpdateUrl);
}

/**
 * Applies a pending Windows update from the latest GitHub Release nupkg.
 */
export async function applyPendingGithubWindowsUpdate(): Promise<void> {
    if (!pendingWindowsUpdateUrl) {
        console.warn("install_update called but no GitHub Windows update is pending");
        return;
    }
    global.appQuitting = true;
    const { spawn } = await import("node:child_process");
    const updateExe = getSquirrelExecutable();
    console.log(`Applying GitHub release update via ${updateExe}`);
    spawn(updateExe, ["--update", pendingWindowsUpdateUrl], { detached: true });
    app.quit();
}

/**
 * Polls GitHub Releases for desktop updates when `update_github_repo` is set in config.
 */
export async function runGithubReleaseUpdates(repo: string): Promise<void> {
    if (process.platform === "linux") {
        console.warn("GitHub release auto-update is not supported on Linux");
        return;
    }

    console.log(`Starting GitHub release auto-update for ${repo}`);
    setTimeout(() => void pollGithubRelease(repo), INITIAL_UPDATE_DELAY_MS);
    setInterval(() => void pollGithubRelease(repo), UPDATE_POLL_INTERVAL_MS);

    ipcMain.on("check_updates", () => void pollGithubRelease(repo));
}