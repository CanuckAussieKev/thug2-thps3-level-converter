// NOT ORIGINAL - THPS3's sound effects for THUG2 (round T3GLASS).
//
// THPS3 loads each sound effect its scripts play with `LoadSound "<folder>\<name>" Vol= dropoff= ...` - the file is
// Data\Sounds\<folder>\<name>.wav - and plays it by the name's checksum (PlaySound <name>, Obj_PlaySound <name>: the
// breaking glass's `PlaySound GlassPane2X`). THUG2 has the same commands and the same lookup (src/engine/sound/
// sound_cfuncs.cpp cfunc_load_sound / sfx.cpp ingest_sound: the checksum of the name without its folders), but reads
// the file as data\sounds\<path>.snd, and has none of THPS3's: every LoadSound of a THPS3 script loaded nothing and
// every play of its name was silent.
//
// The rule: every sound a THPS3 script loads is converted (every LoadSound of the scripts' sources is rewritten to
// the path `thps3\<path>` and the file recorded: soundRewrites) and written as a THUG2 .snd into
// <staging>\sounds\thps3\<path>.snd (writeSounds), which make_menu_level installs into the data overlay's sounds
// folder (core ported_levels.installFiles: "sounds"). Under a folder of THPS3's own: THPS3's Shared\<name> must not
// replace another game's file of the same path.
//
// The .snd - 4-bit IMA ADPCM in a RIFF WAVE, a "smpl" chunk for a loop - and the wav reader (a stereo file mixed down:
// THUG2 reads one channel) are the converter core's (level_port/snd.ts), shared with THPS4's, THAW's and the BMX's.

import * as fs from "node:fs";
import * as path from "node:path";
import { checksum } from "thug2-level-converter-core/level_port/qb.ts";
import { Tok } from "thug2-level-converter-core/level_port/script_port.ts";
import { readWav, type Wav, writeSnd } from "thug2-level-converter-core/level_port/snd.ts";
import type { StatementRewrite } from "thug2-level-converter-core/level_port/source_rewrites.ts";
import { findCaseless, resolveInstall } from "thug2-level-converter-core/lib/install.ts";
import { installPath } from "./install_path.ts";

export const SOUND_FOLDER = "thps3"; // under the overlay's sounds\
export const LOAD_SOUND = checksum("LoadSound");

// What a convert has found of THPS3's sounds: the LoadSound paths its scripts' sources have (case-insensitive: the
// first spelling kept).
export class SoundSet {
    readonly paths = new Map<string, string>();
    get size(): number {
        return this.paths.size;
    }
}

const text = (t: Tok): string => t.p.toString("latin1").replace(/\0+$/, "");

// LoadSound "<path>" ... -> LoadSound "thps3\<path>" ... (THPS3's path in a folder of its own; the file recorded). A
// LoadSound whose first argument isn't a string is left as it is.
export function soundRewrites(found: SoundSet): ReadonlyMap<number, StatementRewrite> {
    return new Map<number, StatementRewrite>([
        [
            LOAD_SOUND,
            (toks) => {
                const file = toks[1];
                if (file === undefined || file.t !== 0x1b) return null;
                const original = text(file);
                if (!found.paths.has(original.toLowerCase())) found.paths.set(original.toLowerCase(), original);
                return [
                    toks[0]!,
                    new Tok(0x1b, Buffer.from(`${SOUND_FOLDER}\\${original}\0`, "latin1"), file.i),
                    ...toks.slice(2),
                ];
            },
        ],
    ]);
}

// The recorded sounds as .snd files under <out>\sounds\thps3\ (their LoadSound paths); one line into the report. A
// path no Data\Sounds file is found for is reported (the game's own scripts name sounds that were never shipped).
export function writeSounds(thps3Dir: string, out: string, found: SoundSet, report: string[]): void {
    const root = findCaseless(installPath(resolveInstall(thps3Dir, "thps3"), "Data"), "Sounds");
    const missing: string[] = [];
    const unreadable: string[] = [];
    let written = 0;
    let bytes = 0;
    for (const original of [...found.paths.values()].sort()) {
        const source =
            root === null
                ? null
                : findCaseless(
                      root,
                      ...original
                          .split(/[\\/]/)
                          .filter(Boolean)
                          .map((p, i, all) => (i === all.length - 1 ? `${p}.wav` : p)),
                  );
        if (source === null) {
            missing.push(original);
            continue;
        }
        let wav: Wav;
        try {
            wav = readWav(fs.readFileSync(source), original);
        } catch (e) {
            unreadable.push((e as Error).message);
            continue;
        }
        const target = path.join(out, "sounds", SOUND_FOLDER, ...original.split(/[\\/]/).filter(Boolean));
        fs.mkdirSync(path.dirname(target), { recursive: true });
        const snd = writeSnd(wav.samples, wav.rate, wav.looping);
        fs.writeFileSync(`${target}.snd`, snd);
        written += 1;
        bytes += snd.length;
    }
    report.push(
        `sounds: ${written} of THPS3's in sounds${path.sep}${SOUND_FOLDER} (${(bytes / 1e6).toFixed(1)} MB)` +
            (missing.length ? `; no file for: ${missing.join(", ")}` : "") +
            (unreadable.length ? `; unreadable: ${unreadable.join("; ")}` : ""),
    );
}
