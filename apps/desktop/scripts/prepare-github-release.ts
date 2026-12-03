#!/usr/bin/env node
/*
Copyright 2026 MorfeiSYS

SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE in the repository root for full details.
*/

import * as childProcess from "node:child_process";
import * as fsp from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

import pkg from "../package.json" with { type: "json" };
import {
    packageElementWebTarball,
    stageGithubReleaseArtifacts,
} from "./prepare-github-release-lib.ts";

const execFile = promisify(childProcess.execFile);
const desktopRoot = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");

function usage(): void {
    console.log(`Usage: node scripts/prepare-github-release.ts [--stage-only] [--dist <dir>]

Builds (unless --stage-only) and stages desktop artifacts for a flat GitHub Release.

Environment:
  VERSION                  Override package version used for naming
  VARIANT_PATH             electron-builder variant (default: morfei/release/build.json)
  ED_BASE_URL              macOS releases.json base URL (github-flat layout)
  ED_RELEASES_JSON_LAYOUT  Set to github-flat when ED_BASE_URL points at a GitHub release download folder

Examples:
  pnpm build:github-release
  pnpm build:github-release --stage-only
`);
}

async function run(command: string, args: string[], cwd: string, env: NodeJS.ProcessEnv): Promise<void> {
    console.log(`> ${command} ${args.join(" ")}`);
    const isWin = process.platform === "win32";
    const executable = command === "pnpm" && isWin ? "pnpm.cmd" : command;
    await execFile(executable, args, {
        cwd,
        env: { ...process.env, ...env },
        shell: isWin,
    });
}

async function main(): Promise<number> {
    const argv = process.argv.slice(2);
    let stageOnly = false;
    let distDir = path.join(desktopRoot, "dist");

    for (let i = 0; i < argv.length; i++) {
        switch (argv[i]) {
            case "--stage-only":
                stageOnly = true;
                break;
            case "--dist":
                distDir = path.resolve(argv[++i] ?? "");
                break;
            case "--help":
            case "-h":
                usage();
                return 0;
            default:
                console.error(`Unknown argument: ${argv[i]}`);
                usage();
                return 1;
        }
    }

    const rawVersion = process.env.VERSION ?? pkg.version;
    const version = rawVersion.replace(/^v/, "");
    const variantPath = process.env.VARIANT_PATH ?? "morfei/release/build.json";
    const tag = rawVersion.startsWith("v") ? rawVersion : `v${version}`;
    const githubBase = `https://github.com/MorfeiSYS/element-web/releases/download/${tag}`;

    const outDir = path.join(distDir, "github-release");
    const webappDir = path.join(desktopRoot, "../web/webapp");
    const morfeiConfig = path.join(desktopRoot, "morfei/release/config.json");

    await fsp.mkdir(outDir, { recursive: true });
    try {
        await fsp.access(webappDir);
        const webTar = path.join(outDir, `element-v${version}.tar.gz`);
        console.log(`Packing ${webTar}`);
        await packageElementWebTarball(webappDir, morfeiConfig, version, webTar);
    } catch (e) {
        if (!stageOnly) throw e;
        console.warn(`Skipping web tarball: ${e}`);
    }

    if (!stageOnly) {
        const repoRoot = path.join(desktopRoot, "../..");
        await run("pnpm", ["--filter", "element-web", "build"], repoRoot, {});
        await run("pnpm", ["run", "fetch", "--noverify", "--cfgdir", "morfei/release"], desktopRoot, {});
        await run("pnpm", ["exec", "electron-builder", "--publish", "never"], desktopRoot, {
            VARIANT_PATH: variantPath,
            ED_BASE_URL: process.env.ED_BASE_URL ?? githubBase,
            ED_RELEASES_JSON_LAYOUT: process.env.ED_RELEASES_JSON_LAYOUT ?? "github-flat",
            VERSION: version,
        });
    }

    console.log(`Staging artifacts from ${distDir} -> ${outDir}`);
    const files = await stageGithubReleaseArtifacts(distDir, outDir, version);
    console.log(`Staged ${files.length} files under ${outDir}`);
    return 0;
}

main()
    .then((code) => process.exit(code))
    .catch((e) => {
        console.error(e);
        process.exit(1);
    });