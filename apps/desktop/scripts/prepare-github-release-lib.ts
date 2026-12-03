/*
Copyright 2026 MorfeiSYS

SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE in the repository root for full details.
*/

import * as fsp from "node:fs/promises";
import path from "node:path";
import * as tar from "tar";

/** Squirrel Windows architecture label used in staged asset names. */
export type Win32SquirrelArch = "x64" | "arm64";

/**
 * Staged full nupkg file name for a GitHub Release (flat layout, per architecture).
 */
export function windowsFullNupkgName(version: string, arch: Win32SquirrelArch): string {
    return `element-desktop-${version}-win32-${arch}-full.nupkg`;
}

/**
 * Staged RELEASES file name for Squirrel (one per Windows architecture in flat releases).
 */
export function windowsReleasesAssetName(arch: Win32SquirrelArch): string {
    return `RELEASES-win32-${arch}`;
}

const SQUIRREL_DIR: Record<Win32SquirrelArch, RegExp> = {
    x64: /^squirrel-windows$/,
    arm64: /^squirrel-windows-arm64$/,
};

/**
 * Rewrites the package file name on the single line of a Squirrel RELEASES file.
 */
export function rewriteReleasesPackageFile(releasesContent: string, newFileName: string): string {
    const line = releasesContent.trim().split(/\r?\n/)[0];
    if (!line) {
        throw new Error("RELEASES file is empty");
    }
    const parts = line.trim().split(/\s+/);
    if (parts.length < 3) {
        throw new Error(`Unrecognised RELEASES line: ${line}`);
    }
    parts[1] = newFileName;
    return parts.join(" ") + "\n";
}

interface SquirrelArtifact {
    setupExe: string;
    fullNupkg: string;
    releases: string;
}

async function findSquirrelArtifacts(distDir: string, arch: Win32SquirrelArch): Promise<SquirrelArtifact | undefined> {
    const entries = await fsp.readdir(distDir, { withFileTypes: true });
    const dirName = entries.find((e) => e.isDirectory() && SQUIRREL_DIR[arch].test(e.name))?.name;
    if (!dirName) return undefined;

    const squirrelDir = path.join(distDir, dirName);
    const names = await fsp.readdir(squirrelDir);
    const fullNupkg = names.find((n) => n.endsWith("-full.nupkg"));
    const setupExe = names.find((n) => n.endsWith(".exe") && n.includes("Setup"));
    if (!fullNupkg || !setupExe) {
        throw new Error(`Missing Squirrel artifacts in ${squirrelDir}`);
    }
    const releasesPath = path.join(squirrelDir, "RELEASES");
    try {
        await fsp.access(releasesPath);
    } catch {
        throw new Error(`Missing RELEASES in ${squirrelDir}`);
    }
    return {
        setupExe: path.join(squirrelDir, setupExe),
        fullNupkg: path.join(squirrelDir, fullNupkg),
        releases: releasesPath,
    };
}

function setupExeStageName(setupPath: string, arch: Win32SquirrelArch): string {
    const base = path.basename(setupPath);
    const ext = path.extname(base);
    const stem = base.slice(0, -ext.length);
    return `${stem}-${arch}${ext}`;
}

/**
 * Packs the built Element Web `webapp` tree into `element-v{version}.tar.gz` for GitHub Releases.
 */
export async function packageElementWebTarball(
    webappDir: string,
    configJsonPath: string,
    version: string,
    outFile: string,
): Promise<string> {
    const tag = `v${version}`;
    const archiveRoot = `element-${tag}`;
    const tmpParent = path.join(path.dirname(outFile), `.pack-element-web-${process.pid}`);
    const contentRoot = path.join(tmpParent, archiveRoot);

    await fsp.rm(tmpParent, { recursive: true, force: true });
    await fsp.mkdir(contentRoot, { recursive: true });
    await fsp.cp(webappDir, contentRoot, { recursive: true });
    await fsp.copyFile(configJsonPath, path.join(contentRoot, "config.json"));
    await fsp.writeFile(path.join(contentRoot, "version"), `${version}\n`);

    await fsp.mkdir(path.dirname(outFile), { recursive: true });
    await tar.c({ gzip: true, file: outFile, cwd: tmpParent }, [archiveRoot]);
    await fsp.rm(tmpParent, { recursive: true, force: true });
    return path.basename(outFile);
}

/**
 * Copies built desktop artifacts from `distDir` into `outDir` with names suitable for a flat GitHub Release.
 */
export async function stageGithubReleaseArtifacts(distDir: string, outDir: string, version: string): Promise<string[]> {
    await fsp.mkdir(outDir, { recursive: true });
    const staged: string[] = [];

    for (const arch of ["x64", "arm64"] as const) {
        const artifacts = await findSquirrelArtifacts(distDir, arch);
        if (!artifacts) continue;

        const nupkgName = windowsFullNupkgName(version, arch);
        const nupkgDest = path.join(outDir, nupkgName);
        await fsp.copyFile(artifacts.fullNupkg, nupkgDest);
        staged.push(nupkgName);

        const releasesSrc = await fsp.readFile(artifacts.releases, "utf8");
        const releasesName = windowsReleasesAssetName(arch);
        await fsp.writeFile(
            path.join(outDir, releasesName),
            rewriteReleasesPackageFile(releasesSrc, nupkgName),
            "utf8",
        );
        staged.push(releasesName);

        const setupName = setupExeStageName(artifacts.setupExe, arch);
        await fsp.copyFile(artifacts.setupExe, path.join(outDir, setupName));
        staged.push(setupName);
    }

    const topEntries = await fsp.readdir(distDir, { withFileTypes: true });
    for (const entry of topEntries) {
        if (!entry.isFile()) continue;
        const lower = entry.name.toLowerCase();
        if (
            lower.endsWith(".dmg") ||
            lower.endsWith("-mac.zip") ||
            lower.endsWith(".deb") ||
            lower.endsWith(".msi") ||
            (lower.endsWith(".tar.gz") && !entry.name.startsWith("element-"))
        ) {
            await fsp.copyFile(path.join(distDir, entry.name), path.join(outDir, entry.name));
            staged.push(entry.name);
        }
    }

    const releasesJson = path.join(distDir, "releases.json");
    try {
        await fsp.access(releasesJson);
        await fsp.copyFile(releasesJson, path.join(outDir, "releases.json"));
        staged.push("releases.json");
    } catch {
        // macOS build may not have produced releases.json without ED_BASE_URL
    }

    const existing = await fsp.readdir(outDir);
    for (const name of existing) {
        if (/^element-v.+\.tar\.gz$/i.test(name) && !staged.includes(name)) {
            staged.push(name);
        }
    }

    const manifest = {
        version,
        files: staged.sort(),
    };
    const manifestName = "manifest.json";
    await fsp.writeFile(path.join(outDir, manifestName), JSON.stringify(manifest, null, 2) + "\n", "utf8");
    staged.push(manifestName);

    return staged;
}