// NOT ORIGINAL - counts the sounds of a converted game that THUG2 plays instead (round GLOBALSFX2), from the finished
// files alone:
//
//   node thps3_levels/clash_audit.ts --out <converter's output folder> --thug2 <THUG2's game folder> [--entry LoadPermSounds]
//
// THUG2's sound table is flat by name and keeps the first wave loaded under a name (sound_clash.ts), so a sound of the
// port that has the name of one THUG2 loads at start-up (--entry's script) must be loaded and played under a name of
// its own. Per .qb file under levels\ (the converted scripts; careers\<game>_scripts is a copy of the game's own files the pipeline builds the career's trick set from) it counts
//   loads - LoadSound statements whose file's name THUG2 has at start-up (THUG2's wave plays, not the port's),
//   plays - names of a sound a script or a node's structure gives a sound command (sound_clash.ts: the commands'
//           arguments, the sound parameters' values) that THUG2 has at start-up.
// Both are 0 when every such sound has its own name. Exit code 1 when any file has one.

import * as fs from "node:fs";
import * as path from "node:path";
import { checksum } from "thug2-level-converter-core/level_port/qb.ts";
import { Thug2 } from "thug2-level-converter-core/level_port/script_port.ts";
import { helpFromHeader, isMain, print, runMain } from "thug2-level-converter-core/lib/cli.ts";
import {
    baseName,
    fileWords,
    qbFiles,
    scriptList,
    soundParams,
    soundRefs,
    startupNames,
    type Word,
} from "./sound_clash.ts";

export interface ClashRow {
    file: string;
    loads: string[]; // the names of the loaded sounds
    plays: string[]; // the names played
}

const LOAD_SOUND = checksum("LoadSound");

export function auditClashes(
    folders: readonly string[],
    startup: ReadonlySet<number>,
    thug2: Iterable<readonly [number, readonly Word[]]> = [],
): ClashRow[] {
    const files = folders
        .filter((f) => fs.existsSync(f))
        .flatMap((f) => [...qbFiles(f)])
        .map((file) => ({ file, ...fileWords(fs.readFileSync(file)) }));
    const scripts = scriptList(
        files.map((f) => f.words),
        thug2,
    );
    const params = soundParams(scripts);
    const known = new Set(scripts.map(([k]) => k));
    const rows: ClashRow[] = [];
    for (const f of files) {
        const names = new Map<number, string>();
        for (const w of f.words)
            if (w.t === 0x2b) names.set(w.p.readUInt32LE(0), w.p.subarray(4, w.p.length - 1).toString("latin1"));
        const loads = new Set<string>();
        f.words.forEach((w, i) => {
            const next = f.words[i + 1];
            if (w.t === 0x16 && w.p.readUInt32LE(0) === LOAD_SOUND && next?.t === 0x1b) {
                const base = baseName(next.p.toString("latin1").replace(/\0+$/, ""));
                if (startup.has(checksum(base))) loads.add(base);
            }
        });
        const plays = new Set<string>();
        for (const j of soundRefs(f.words, params, known)) {
            const sum = f.words[j]!.p.readUInt32LE(0);
            if (startup.has(sum)) plays.add(names.get(sum) ?? sum.toString(16));
        }
        if (loads.size || plays.size) rows.push({ file: f.file, loads: [...loads].sort(), plays: [...plays].sort() });
    }
    return rows;
}

function main(argv: readonly string[]): number {
    helpFromHeader(import.meta.url, argv);
    const value = (flag: string): string | undefined => {
        const i = argv.indexOf(flag);
        return i < 0 ? undefined : argv[i + 1];
    };
    const out = value("--out");
    const thug2Dir = value("--thug2");
    if (out === undefined || thug2Dir === undefined) {
        print("--out <converter's output folder> and --thug2 <THUG2's game folder> are needed (--help)");
        return 2;
    }
    const thug2 = new Thug2(thug2Dir);
    const startup = startupNames((n) => thug2.scriptBody(n), value("--entry") ?? "LoadPermSounds");
    if (startup.size === 0) {
        print("no start-up sounds found in THUG2's scripts: --entry names its start-up script");
        return 2;
    }
    const others = [...thug2.bodies.keys()].map((k): [number, readonly Word[]] => [k, thug2.scriptBody(k) ?? []]);
    const rows = auditClashes([path.join(out, "levels")], startup, others);
    for (const r of rows)
        print(
            `${path.relative(out, r.file)}: ${r.loads.length} loads (${r.loads.join(", ")}), ${r.plays.length} plays (${r.plays.join(", ")})`,
        );
    const loads = rows.reduce((n, r) => n + r.loads.length, 0);
    const plays = rows.reduce((n, r) => n + r.plays.length, 0);
    print(
        `${startup.size} start-up sounds of THUG2's; ${rows.length} files with a clash: ${loads} loads, ${plays} plays`,
    );
    return rows.length > 0 ? 1 : 0;
}

if (isMain(import.meta.url)) runMain(() => main(process.argv.slice(2)));
