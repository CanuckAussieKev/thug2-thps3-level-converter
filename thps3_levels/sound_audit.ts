// NOT ORIGINAL - finds the sounds a converted level's scripts play without loading (round GLOBALSFX), from the
// finished files alone:
//
//   node thps3_levels/sound_audit.ts --source <THPS3's data folder> --out <converter's output folder>
//                                    [--entry LoadPermSFX] [<level>...]
//
// THPS3 loads the sounds every level plays once, in a start-up script of its own (--entry, the one the exe runs:
// skater_sfx.qb's LoadPermSFX). A level's own scripts load only theirs. So per level, in free skate
// (levels\<l>\<l>.qb) and in the career (that file with <l>_career.qb), a global sound's name that a script names
// (Playsound GapSound, `sound = bail04`, a RANDOM list of names) while no LoadSound of the file is among the level's
// scripts is a sound the port plays silently. Names are the sound file's name without its folders, the way the engine
// finds a sound (the checksum). A name used for another thing too (`GotParam Cash`) counts as named: the load it costs
// is harmless, the sound it would miss isn't.
// Exit code 1 when any level is missing one (or no level was looked at).

import * as fs from "node:fs";
import * as path from "node:path";
import { checksum } from "thug2-level-converter-core/level_port/qb.ts";
import * as scriptPort from "thug2-level-converter-core/level_port/script_port.ts";
import { helpFromHeader, isMain, print, runMain } from "thug2-level-converter-core/lib/cli.ts";
import { installPath } from "./install_path.ts";
import { PERM_ENTRY, permSounds, soundsNeeded, type Word } from "./thps3_sounds.ts";

export interface Missing {
    level: string;
    mode: "free skate" | "career";
    names: string[]; // the sounds' files, as THPS3's global script loads them
}

// The global sound set of a game's data folder: the Source whose scripts hold `entry`, read.
export function readPerm(source: string, entry: string): ReturnType<typeof permSounds> {
    const folder = installPath(source, "scripts");
    for (const f of fs.readdirSync(folder).sort()) {
        if (!f.toLowerCase().endsWith(".qb")) continue;
        const src = new scriptPort.Source(fs.readFileSync(path.join(folder, f)), f.toLowerCase());
        if (src.scripts.has(checksum(entry))) return permSounds(src, entry);
    }
    return [];
}

// What each level's converted files miss (levels with something missing only).
export function auditOutput(out: string, perm: ReturnType<typeof permSounds>, only: readonly string[] = []): Missing[] {
    const rows: Missing[] = [];
    const levels = path.join(out, "levels");
    for (const level of fs.readdirSync(levels).sort()) {
        if (only.length > 0 && !only.includes(level.toLowerCase())) continue;
        const words = (file: string): Word[][] => {
            const f = path.join(levels, level, file);
            if (!fs.existsSync(f)) return [];
            return [...new scriptPort.Source(fs.readFileSync(f), file, true).scripts.values()];
        };
        const free = words(`${level}.qb`);
        const career = words(`${level}_career.qb`);
        if (free.length === 0) continue;
        for (const [mode, set] of [
            ["free skate", free],
            ["career", career.length > 0 ? [...free, ...career] : []],
        ] as const) {
            if (set.length === 0) continue;
            const names = soundsNeeded(perm, set).map((s) => s.path);
            if (names.length > 0) rows.push({ level, mode, names });
        }
    }
    return rows;
}

function main(argv: readonly string[]): number {
    helpFromHeader(import.meta.url, argv);
    const value = (flag: string): string | undefined => {
        const i = argv.indexOf(flag);
        return i < 0 ? undefined : argv[i + 1];
    };
    const source = value("--source");
    const out = value("--out");
    if (source === undefined || out === undefined) {
        print("--source <the game's data folder> and --out <converter's output folder> are needed (--help)");
        return 2;
    }
    const only = argv
        .filter((a, i) => !a.startsWith("--") && !argv[i - 1]?.startsWith("--"))
        .map((l) => l.toLowerCase());
    const perm = readPerm(source, value("--entry") ?? PERM_ENTRY);
    if (perm.length === 0) {
        print("no global sounds found: --entry names a script of the game's scripts that loads sounds");
        return 2;
    }
    const rows = auditOutput(out, perm, only);
    for (const r of rows) print(`${r.level} (${r.mode}): ${r.names.length} - ${r.names.join(", ")}`);
    const total = rows.reduce((n, r) => n + r.names.length, 0);
    print(`${perm.length} global sounds; ${rows.length} level files miss ${total} loads`);
    return rows.length > 0 ? 1 : 0;
}

if (isMain(import.meta.url)) runMain(() => main(process.argv.slice(2)));
