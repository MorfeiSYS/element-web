/*
Copyright 2026 MorfeiSYS

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

/** Squirrel Windows architecture label used in staged asset names. */
export type Win32SquirrelArch = "x64" | "arm64";

/**
 * Staged full nupkg file name for a GitHub Release (flat layout, per architecture).
 */
export function windowsFullNupkgName(version: string, arch: Win32SquirrelArch): string {
    return `element-desktop-${version}-win32-${arch}-full.nupkg`;
}

/** Asset attached to a GitHub Release. */
export interface GithubReleaseAsset {
    name: string;
    browser_download_url: string;
}

/** Latest release payload from the GitHub REST API. */
export interface GithubRelease {
    tag_name: string;
    name: string;
    assets: GithubReleaseAsset[];
}

/**
 * Strips a leading `v` from a semver tag when present.
 */
export function normalizeVersion(version: string): string {
    const semVerRegex = /^v\d+\.\d+\.\d+(-.+)?$/;
    if (semVerRegex.test(version)) {
        return version.substring(1);
    }
    return version;
}

function parseVersionParts(version: string): Array<number | string> {
    return normalizeVersion(version)
        .split(/[.-]/)
        .map((part) => (/^\d+$/.test(part) ? parseInt(part, 10) : part));
}

/**
 * Compares two semver-ish version strings. Returns positive when `a` is newer than `b`.
 */
export function compareVersions(a: string, b: string): number {
    const aParts = parseVersionParts(a);
    const bParts = parseVersionParts(b);
    const len = Math.max(aParts.length, bParts.length);
    for (let i = 0; i < len; i++) {
        const av = aParts[i] ?? 0;
        const bv = bParts[i] ?? 0;
        if (av === bv) continue;
        if (typeof av === "number" && typeof bv === "number") return av - bv;
        return String(av).localeCompare(String(bv));
    }
    return 0;
}

/**
 * Returns true when `latest` is strictly newer than `current`.
 */
export function isVersionNewer(latest: string, current: string): boolean {
    return compareVersions(latest, current) > 0;
}

/**
 * Maps `process.arch` to the Squirrel arch label used in release asset names.
 */
export function win32ArchFromProcessArch(arch: string): Win32SquirrelArch {
    return arch === "arm64" ? "arm64" : "x64";
}

/**
 * Finds the full nupkg asset for the given desktop version and Windows architecture.
 */
export function findWindowsNupkgAsset(
    assets: GithubReleaseAsset[],
    version: string,
    arch: Win32SquirrelArch,
): GithubReleaseAsset | undefined {
    const primary = windowsFullNupkgName(version, arch);
    const primaryMatch = assets.find((a) => a.name === primary);
    if (primaryMatch) return primaryMatch;

    const legacy = `element-desktop-${version}-full.nupkg`;
    if (arch === "x64") {
        return assets.find((a) => a.name === legacy);
    }
    return undefined;
}

/**
 * Finds the macOS Squirrel.Mac manifest uploaded to the release.
 */
export function findMacReleasesJsonAsset(assets: GithubReleaseAsset[]): GithubReleaseAsset | undefined {
    return assets.find((a) => a.name === "releases.json");
}

const GITHUB_API = "https://api.github.com";

/**
 * Fetches the latest GitHub Release for `owner/repo`.
 */
export async function fetchLatestGithubRelease(repo: string): Promise<GithubRelease> {
    const [owner, name] = repo.split("/");
    if (!owner || !name) {
        throw new Error(`Invalid update_github_repo: ${repo}`);
    }
    const url = `${GITHUB_API}/repos/${owner}/${name}/releases/latest`;
    const res = await fetch(url, {
        headers: {
            Accept: "application/vnd.github+json",
            "User-Agent": "element-desktop-updater",
        },
    });
    if (res.status === 404) {
        throw new Error("No GitHub releases published yet");
    }
    if (!res.ok) {
        throw new Error(`GitHub API error: ${res.status} ${res.statusText}`);
    }
    return (await res.json()) as GithubRelease;
}

/**
 * Version string advertised by a release tag.
 */
export function releaseVersion(release: GithubRelease): string {
    return normalizeVersion(release.tag_name);
}