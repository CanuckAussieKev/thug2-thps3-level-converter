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
// The .snd (as THAW's bouncy sounds and the content pipeline's BMX sounds write it - thug2-thaw-level-converter
// thaw/thaw_sfx.ts, tools/pipeline/thaw_bmx/sounds.ts): a RIFF WAVE whose "fmt " says PCM 16-bit mono at the rate with
// the decoded size in bytes where the bytes per second go, whose "data" is 4-bit IMA ADPCM (low nibble first, from
// 0 at step 0 - THUG2's decoder, src/platform/platform_system.cpp decode_adpcm) and a "smpl" chunk with one loop for a
// looping sound (src/engine/sound/sfx_voices.cpp read_in). THUG2 reads one channel: a stereo file is mixed down.

import * as fs from "node:fs";
import * as path from "node:path";
import { checksum } from "thug2-level-converter-core/level_port/qb.ts";
import { Tok } from "thug2-level-converter-core/level_port/script_port.ts";
import { findCaseless, resolveInstall } from "thug2-level-converter-core/lib/install.ts";
import type { StatementRewrite } from "./source_rewrites.ts";

export const SOUND_FOLDER = "thps3"; // under the overlay's sounds\
export const LOAD_SOUND = checksum("LoadSound");

// IMA ADPCM's tables, as THUG2's decoder has them.
const INDEX_STEPS = [-1, -1, -1, -1, 2, 4, 6, 8];
const STEPS = [
    7, 8, 9, 10, 11, 12, 13, 14, 16, 17, 19, 21, 23, 25, 28, 31, 34, 37, 41, 45, 50, 55, 60, 66, 73, 80, 88, 97, 107,
    118, 130, 143, 157, 173, 190, 209, 230, 253, 279, 307, 337, 371, 408, 449, 494, 544, 598, 658, 724, 796, 876, 963,
    1060, 1166, 1282, 1411, 1552, 1707, 1878, 2066, 2272, 2499, 2749, 3024, 3327, 3660, 4026, 4428, 4871, 5358, 5894,
    6484, 7132, 7845, 8630, 9493, 10442, 11487, 12635, 13899, 15289, 16818, 18500, 20350, 22385, 24623, 27086, 29794,
    32767,
];

// The samples as THUG2's 4-bit ADPCM: each nibble the one of the 16 whose decoded sample is nearest (the decoder's
// state followed exactly).
export function encode(samples: Int16Array): Buffer {
    const out = Buffer.alloc((samples.length + 1) >> 1);
    let sample = 0;
    let index = 0;
    for (let i = 0; i < samples.length; i++) {
        let best = 0;
        let bestError = Infinity;
        let bestSample = 0;
        let bestIndex = 0;
        for (let nibble = 0; nibble < 16; nibble++) {
            const magnitude = nibble & 7;
            const nextIndex = Math.min(88, Math.max(0, index + INDEX_STEPS[magnitude]!));
            const step = STEPS[nextIndex]!;
            let change = ((step * magnitude) >> 2) + (step >> 3);
            if (nibble >> 3) change = -change;
            const next = Math.min(32767, Math.max(-32768, sample + change));
            const error = Math.abs(next - samples[i]!);
            if (error < bestError) {
                bestError = error;
                best = nibble;
                bestSample = next;
                bestIndex = nextIndex;
            }
        }
        sample = bestSample;
        index = bestIndex;
        out[i >> 1] = (out[i >> 1] ?? 0) | (i & 1 ? best << 4 : best);
    }
    return out;
}

function chunk(id: string, data: Buffer): Buffer {
    const head = Buffer.alloc(8);
    head.write(id, 0, "latin1");
    head.writeUInt32LE(data.length, 4);
    return Buffer.concat([head, data, Buffer.alloc(data.length & 1)]);
}

// A THUG2 .snd of the samples (one channel) at `rate`.
export function writeSnd(samples: Int16Array, rate: number, looping: boolean): Buffer {
    const fmt = Buffer.alloc(16);
    fmt.writeUInt16LE(1, 0);
    fmt.writeUInt16LE(1, 2);
    fmt.writeUInt32LE(rate, 4);
    fmt.writeUInt32LE(samples.length * 2, 8);
    fmt.writeUInt16LE(2, 12);
    fmt.writeUInt16LE(16, 14);
    const chunks: Buffer[] = [chunk("fmt ", fmt), chunk("data", encode(samples))];
    if (looping) {
        const smpl = Buffer.alloc(36 + 24);
        smpl.writeUInt32LE(Math.round(1e9 / rate), 8); // sample period (ns)
        smpl.writeUInt32LE(60, 12); // MIDI unity note
        smpl.writeUInt32LE(1, 28); // one loop
        smpl.writeUInt32LE(0, 36 + 8); // its start
        smpl.writeUInt32LE(Math.max(0, samples.length - 1), 36 + 12); // its end
        chunks.push(chunk("smpl", smpl));
    }
    const body = Buffer.concat([Buffer.from("WAVE", "latin1"), ...chunks]);
    const head = Buffer.alloc(8);
    head.write("RIFF", 0, "latin1");
    head.writeUInt32LE(body.length, 4);
    return Buffer.concat([head, body]);
}

export interface Wav {
    rate: number;
    samples: Int16Array; // one channel
    looping: boolean;
}

// A RIFF WAVE of uncompressed PCM (8 or 16 bits, any channels - mixed to one) read; anything else throws.
export function readWav(file: Buffer, name = "sound"): Wav {
    if (file.length < 12 || file.toString("latin1", 0, 4) !== "RIFF" || file.toString("latin1", 8, 12) !== "WAVE")
        throw new Error(`${name}: not a RIFF WAVE`);
    let fmt: { format: number; channels: number; rate: number; bits: number } | null = null;
    let data: Buffer | null = null;
    let looping = false;
    for (let at = 12; at + 8 <= file.length; ) {
        const id = file.toString("latin1", at, at + 4);
        const size = file.readUInt32LE(at + 4);
        const body = file.subarray(at + 8, Math.min(file.length, at + 8 + size));
        if (id === "fmt " && body.length >= 16)
            fmt = {
                format: body.readUInt16LE(0),
                channels: body.readUInt16LE(2),
                rate: body.readUInt32LE(4),
                bits: body.readUInt16LE(14),
            };
        else if (id === "data") data = body;
        else if (id === "smpl" && body.length >= 36) looping = body.readUInt32LE(28) > 0;
        at += 8 + size + (size & 1);
    }
    if (fmt === null || data === null) throw new Error(`${name}: no format or data`);
    if (fmt.format !== 1 || (fmt.bits !== 16 && fmt.bits !== 8) || fmt.channels < 1)
        throw new Error(`${name}: format ${fmt.format}, ${fmt.channels} channels, ${fmt.bits} bits`);
    const width = fmt.bits >> 3;
    const frames = Math.floor(data.length / (width * fmt.channels));
    const samples = new Int16Array(frames);
    for (let f = 0; f < frames; f++) {
        let sum = 0;
        for (let c = 0; c < fmt.channels; c++) {
            const at = (f * fmt.channels + c) * width;
            sum += width === 2 ? data.readInt16LE(at) : (data[at]! - 128) << 8;
        }
        samples[f] = Math.round(sum / fmt.channels);
    }
    return { rate: fmt.rate, samples, looping };
}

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
    const root = findCaseless(path.join(resolveInstall(thps3Dir, "thps3"), "Data"), "Sounds");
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
