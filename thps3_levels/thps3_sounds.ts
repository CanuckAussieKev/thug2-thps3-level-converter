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
import { EOL, plainTokens, type Source, Tok } from "thug2-level-converter-core/level_port/script_port.ts";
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
    // (round GLOBALSFX2) the names THUG2 loads at start-up: a sound of THPS3's with one of them is loaded under a name
    // of its own (sound_clash.ts) - `renamed`: the checksum of the old name -> the new
    startup: ReadonlySet<number> = new Set();
    readonly renamed = new Map<number, string>();
    get size(): number {
        return this.paths.size;
    }
    reset(startup: ReadonlySet<number>): void {
        this.paths.clear();
        this.renamed.clear();
        this.startup = startup;
    }
    // The path a sound is loaded and written under (below sounds\thps3): THPS3's own, or - when THUG2 has a sound of
    // the name already - with the last part prefixed.
    target(original: string): string {
        const parts = original.split(/[\\/]/).filter(Boolean);
        const base = parts.pop() ?? original;
        if (!this.startup.has(checksum(base))) return original;
        this.renamed.set(checksum(base), `${SOUND_FOLDER}_${base}`);
        return [...parts, `${SOUND_FOLDER}_${base}`].join("\\");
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
                    new Tok(0x1b, Buffer.from(`${SOUND_FOLDER}\\${found.target(original)}\0`, "latin1"), file.i),
                    ...toks.slice(2),
                ];
            },
        ],
    ]);
}

// --- THPS3's global sounds (round GLOBALSFX) --------------------------------------------------------------------------
// THPS3 loads the sounds every level plays in one script of its own, run once at start-up (the exe runs
// LoadPermSFX, skater_sfx.qb: 46 LoadSound statements with FLAG_PERM): the goal sounds, the bail and hit sounds, the
// cash sound. A level's own scripts load only their own (<Level>_Startup's LoadSounds), so the sounds a ported script
// plays - `PlaySound GapSound`, `Obj_PlaySound bail04`, a `sound = <name>` handed on - were never loaded in a level whose
// scripts don't happen to load them: the play found no sound and was silent. The rule (as THPS4's, round GLOBALSFX): a
// global sound a level's scripts name is loaded by the level (permSounds reads the global script, soundsNeeded finds
// what a set of converted scripts names and doesn't load, loadsNs writes the statements). Not all 46 in every level:
// THUG2's engine has one flat sound table by the name without its folders, and its own skater / menu sounds have the
// same names - the sounds a script names are the ones THPS3's version is meant for. (THUG2 ignores FLAG_PERM: a sound
// is loaded for the level whatever its flags.)

export const THUG2_ENTRY = "LoadPermSounds"; // (THUG2's start-up script, the same name)
export const PERM_ENTRY = "LoadPermSFX"; // the script THPS3's start-up runs (skater_sfx.qb)
const FLAG_PERM = checksum("FLAG_PERM");

export interface PermSound {
    path: string; // LoadSound's file as THPS3 writes it ("Shared\\Goals\\GapSound")
    name: number; // the checksum of the name without its folders - what the scripts play it by
    params: Tok[]; // what follows the file (vol = 100 ...), without FLAG_PERM
}

const baseName = (file: string): string => file.split(/[\\/]/).filter(Boolean).pop() ?? file;

// The LoadSound statements of THPS3's start-up script (and the scripts it calls, each once), in order.
export function permSounds(sfx: Source, entry: string = PERM_ENTRY): PermSound[] {
    const out: PermSound[] = [];
    const seen = new Set<number>();
    const visit = (script: number): void => {
        const body = sfx.scripts.get(script);
        if (body === undefined || seen.has(script)) return;
        seen.add(script);
        const statements: Tok[][] = [[]];
        for (const tok of body) {
            if (EOL.includes(tok.t)) statements.push([]);
            else statements[statements.length - 1]!.push(tok);
        }
        for (const st of statements) {
            const head = st[0];
            if (head === undefined || head.t !== 0x16) continue;
            const command = head.p.readUInt32LE(0);
            if (command === LOAD_SOUND && st[1]?.t === 0x1b) {
                const file = text(st[1]);
                out.push({
                    path: file,
                    name: checksum(baseName(file)),
                    params: st.slice(2).filter((t) => !(t.t === 0x16 && t.p.readUInt32LE(0) === FLAG_PERM)),
                });
            } else visit(command);
        }
    };
    visit(checksum(entry));
    return out;
}

// (round GLOBALSFX3) The sounds THPS3's scripts load, by the checksum of their name: the first LoadSound of a name with a
// folder in its path (a bare `LoadSound "FallPungee"` in terrain.qb is the same sound as `Shared\FallPungee`), with
// its parameters. What a kill's DeathSound plays when it is not one of the start-up sounds (GapSound, FallPungee...).
export function loadableSounds(sources: readonly Source[]): Map<number, PermSound> {
    const out = new Map<number, PermSound>();
    for (const src of sources)
        for (const body of src.scripts.values()) {
            const statements: Tok[][] = [[]];
            for (const tok of body) {
                if (EOL.includes(tok.t)) statements.push([]);
                else statements[statements.length - 1]!.push(tok);
            }
            for (const st of statements) {
                const head = st[0];
                if (head === undefined || head.t !== 0x16 || head.p.readUInt32LE(0) !== LOAD_SOUND) continue;
                if (st[1]?.t !== 0x1b) continue;
                const file = text(st[1]);
                const name = checksum(baseName(file));
                const have = out.get(name);
                if (have !== undefined && (/[\\/]/.test(have.path) || !/[\\/]/.test(file))) continue;
                out.set(name, {
                    path: file,
                    name,
                    params: st.slice(2).filter((t) => !(t.t === 0x16 && t.p.readUInt32LE(0) === FLAG_PERM)),
                });
            }
        }
    return out;
}

// The sound file (.wav) a LoadSound path names under THPS3's Data\Sounds, or null.
function wavOf(root: string | null, original: string): string | null {
    if (root === null) return null;
    const parts = original.split(/[\\/]/).filter(Boolean);
    return findCaseless(root, ...parts.map((p, i) => (i === parts.length - 1 ? `${p}.wav` : p)));
}

// The names (as the scripts spell them) of the sounds THPS3 ships: a LoadSound of THPS3's scripts that has a file.
export function shippedNames(thps3Dir: string, loads: ReadonlyMap<number, PermSound>): string[] {
    const root = findCaseless(installPath(resolveInstall(thps3Dir, "thps3"), "Data"), "Sounds");
    return [...loads.values()].filter((s) => wavOf(root, s.path) !== null).map((s) => baseName(s.path));
}

// A script's tokens: a compiled script (THUG2 tokens - a translation's output) or a Source's.
export interface Word {
    t: number;
    p: Buffer;
}
export const compiledWords = (code: Uint8Array): Word[] => [...plainTokens(code)].map(([t, p]) => ({ t, p }));

// What scripts name and load: every name token, and the names of the files their LoadSound statements load.
// (a sound of THUG2's name is loaded and named under its own name, `thps3_<name>` - sound_clash.ts: counted as the
// name: `alias`)
function namedAndLoaded(
    scripts: Iterable<readonly Word[]>,
    alias: ReadonlyMap<number, number>,
): { named: Set<number>; loaded: Set<number> } {
    const named = new Set<number>();
    const loaded = new Set<number>();
    const plain = (n: number): number => alias.get(n) ?? n;
    for (const words of scripts) {
        let previous: number | null = null;
        for (const { t, p } of words) {
            if (t === 0x16) named.add(plain(p.readUInt32LE(0)));
            else if (t === 0x1b && previous === LOAD_SOUND)
                loaded.add(plain(checksum(baseName(text(new Tok(t, p, 0))))));
            previous = t === 0x16 ? p.readUInt32LE(0) : null;
        }
    }
    return { named, loaded };
}

// The global sounds `scripts` name and don't load themselves (each name once).
export function soundsNeeded(perm: readonly PermSound[], scripts: Iterable<readonly Word[]>): PermSound[] {
    const alias = new Map(perm.map((s) => [checksum(`${SOUND_FOLDER}_${baseName(s.path)}`), s.name]));
    const { named, loaded } = namedAndLoaded(scripts, alias);
    const seen = new Set<number>();
    return perm.filter((s) => {
        if (!named.has(s.name) || loaded.has(s.name) || seen.has(s.name)) return false;
        seen.add(s.name);
        return true;
    });
}

// `LoadSound "thps3\<path>" <params>` for each, as ns text (indented), and the files recorded for writeSounds.
export function loadsNs(sounds: readonly PermSound[], names: ReadonlyMap<number, string>, found: SoundSet): string {
    const word = (t: Tok): string => {
        switch (t.t) {
            case 0x16: {
                const n = names.get(t.p.readUInt32LE(0));
                if (n === undefined)
                    throw new TypeError(`LoadSound: a name with no text (${t.p.readUInt32LE(0).toString(16)})`);
                return n;
            }
            case 0x07:
                return "=";
            case 0x17:
                return String(t.p.readInt32LE(0));
            case 0x1a:
                return String(t.p.readFloatLE(0));
            case 0x1b:
                return `"${text(t).replaceAll("\\", "\\\\")}"`;
            default:
                throw new TypeError(`LoadSound: a parameter token ${t.t.toString(16)} this writer doesn't know`);
        }
    };
    let out = "";
    for (const s of sounds) {
        if (!found.paths.has(s.path.toLowerCase())) found.paths.set(s.path.toLowerCase(), s.path);
        out += `    LoadSound "${SOUND_FOLDER}\\\\${found.target(s.path).replaceAll("\\", "\\\\")}" ${s.params.map(word).join(" ")}\n`;
    }
    return out;
}

// The setup script text with the start script spawned first (or a new setup script): [text, has setup now].
export function hookStart(text: string, setup: string, start: string, hasSetup: boolean): [string, boolean] {
    if (hasSetup) {
        const head = `script ${setup} {\n`;
        const at = text.indexOf(head);
        if (at < 0) throw new TypeError(`no setup script ${setup} to spawn ${start} from`);
        return [`${text.slice(0, at + head.length)}    SpawnScript ${start} \n${text.slice(at + head.length)}`, true];
    }
    return [`${text}script ${setup} {\n    SpawnScript ${start} \n}\n`, true];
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
        const source = wavOf(root, original);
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
        const target = path.join(out, "sounds", SOUND_FOLDER, ...found.target(original).split(/[\\/]/).filter(Boolean));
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
