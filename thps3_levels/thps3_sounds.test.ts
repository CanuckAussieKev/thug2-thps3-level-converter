// NOT ORIGINAL (round T3GLASS) - thps3_sounds.ts: THPS3's LoadSound statements and their files as THUG2 .snd.

import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { test } from "node:test";
import { checksum } from "thug2-level-converter-core/level_port/qb.ts";
import { Tok } from "thug2-level-converter-core/level_port/script_port.ts";
import { readWav, SoundSet, soundRewrites, writeSnd, writeSounds } from "./thps3_sounds.ts";

const name = (n: string): Tok => new Tok(0x16, Buffer.from(new Uint32Array([checksum(n)]).buffer), 0);
const text = (s: string): Tok => new Tok(0x1b, Buffer.from(`${s}\0`, "latin1"), 0);

function wav(samples: number[], opts: { channels?: number; rate?: number; loop?: boolean } = {}): Buffer {
    const channels = opts.channels ?? 1;
    const data = Buffer.alloc(samples.length * 2);
    for (const [i, s] of samples.entries()) data.writeInt16LE(s, i * 2);
    const fmt = Buffer.alloc(16);
    fmt.writeUInt16LE(1, 0);
    fmt.writeUInt16LE(channels, 2);
    fmt.writeUInt32LE(opts.rate ?? 22050, 4);
    fmt.writeUInt32LE((opts.rate ?? 22050) * 2 * channels, 8);
    fmt.writeUInt16LE(2 * channels, 12);
    fmt.writeUInt16LE(16, 14);
    const chunk = (id: string, body: Buffer): Buffer => {
        const head = Buffer.alloc(8);
        head.write(id, 0, "latin1");
        head.writeUInt32LE(body.length, 4);
        return Buffer.concat([head, body]);
    };
    const parts = [chunk("fmt ", fmt), chunk("data", data)];
    if (opts.loop) {
        const smpl = Buffer.alloc(60);
        smpl.writeUInt32LE(1, 28);
        parts.push(chunk("smpl", smpl));
    }
    const body = Buffer.concat([Buffer.from("WAVE"), ...parts]);
    const head = Buffer.alloc(8);
    head.write("RIFF", 0, "latin1");
    head.writeUInt32LE(body.length, 4);
    return Buffer.concat([head, body]);
}

test("LoadSound's file goes under THPS3's own sound folder and is recorded; the rest of the statement stays", () => {
    const found = new SoundSet();
    const rewrite = soundRewrites(found).get(checksum("LoadSound"))!;
    const rest = [name("Vol"), new Tok(0x07, Buffer.alloc(0), 0), new Tok(0x17, Buffer.from([100, 0, 0, 0]), 0)];
    const out = rewrite([name("LoadSound"), text("shared\\GlassPane2X"), ...rest])!;
    assert.equal(out[1]!.p.toString("latin1"), "thps3\\shared\\GlassPane2X\0");
    assert.equal(out.length, 5);
    assert.deepEqual([...found.paths.values()], ["shared\\GlassPane2X"]);
    // the same file in another case is one sound; a LoadSound without a string is left alone
    rewrite([name("LoadSound"), text("SHARED\\glasspane2x")]);
    assert.equal(found.size, 1);
    assert.equal(rewrite([name("LoadSound"), name("x")]), null);
});

test("a PCM WAVE is read, mixed to one channel, and written as THUG2's ADPCM .snd with a loop when it has one", () => {
    const w = readWav(wav([100, 300, -200, -400], { channels: 2, rate: 11025, loop: true }));
    assert.equal(w.rate, 11025);
    assert.deepEqual([...w.samples], [200, -300]);
    assert.ok(w.looping);
    const snd = writeSnd(w.samples, w.rate, w.looping);
    assert.equal(snd.toString("latin1", 0, 4), "RIFF");
    assert.ok(snd.includes(Buffer.from("smpl")));
    assert.equal(snd.readUInt32LE(28), w.samples.length * 2); // the decoded size where the bytes per second go
    assert.throws(() => readWav(Buffer.from("nope")), /not a RIFF/);
});

test("writeSounds: the files found under THPS3's Data\\Sounds, case aside, become sounds\\thps3\\<path>.snd", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "t3sounds_"));
    try {
        const install = path.join(dir, "THPS3");
        fs.mkdirSync(path.join(install, "Data", "Sounds", "Shared"), { recursive: true });
        fs.mkdirSync(path.join(install, "Data", "Levels"), { recursive: true });
        fs.writeFileSync(path.join(install, "Data", "Sounds", "Shared", "glasspane2X.wav"), wav([0, 500, 1000, 500]));
        const found = new SoundSet();
        found.paths.set("shared\\glasspane2x", "shared\\GlassPane2X");
        found.paths.set("shared\\nothere", "shared\\NotHere");
        const out = path.join(dir, "out");
        const report: string[] = [];
        writeSounds(install, out, found, report);
        assert.ok(fs.existsSync(path.join(out, "sounds", "thps3", "shared", "GlassPane2X.snd")));
        assert.match(report[0]!, /1 of THPS3's.*no file for: shared\\NotHere/);
    } finally {
        fs.rmSync(dir, { recursive: true, force: true });
    }
});

test("the ADPCM follows THUG2's decoder: a slow sine comes back near itself", () => {
    // (THUG2's decoder - src/platform/platform_system.cpp decode_adpcm: IMA ADPCM, low nibble first, from 0 at step 0)
    const index = [-1, -1, -1, -1, 2, 4, 6, 8];
    const steps = [
        7, 8, 9, 10, 11, 12, 13, 14, 16, 17, 19, 21, 23, 25, 28, 31, 34, 37, 41, 45, 50, 55, 60, 66, 73, 80, 88, 97,
        107, 118, 130, 143, 157, 173, 190, 209, 230, 253, 279, 307, 337, 371, 408, 449, 494, 544, 598, 658, 724, 796,
        876, 963, 1060, 1166, 1282, 1411, 1552, 1707, 1878, 2066, 2272, 2499, 2749, 3024, 3327, 3660, 4026, 4428, 4871,
        5358, 5894, 6484, 7132, 7845, 8630, 9493, 10442, 11487, 12635, 13899, 15289, 16818, 18500, 20350, 22385, 24623,
        27086, 29794, 32767,
    ];
    const wave = Int16Array.from({ length: 2000 }, (_, i) => Math.round(8000 * Math.sin(i / 20)));
    const snd = writeSnd(wave, 22050, false);
    const at = snd.indexOf(Buffer.from("data")) + 8;
    let sample = 0;
    let step = 0;
    let worst = 0;
    for (let i = 0; i < wave.length; i++) {
        const byte = snd[at + (i >> 1)]!;
        const nibble = i & 1 ? byte >> 4 : byte & 15;
        step = Math.min(88, Math.max(0, step + index[nibble & 7]!));
        const change = ((steps[step]! * (nibble & 7)) >> 2) + (steps[step]! >> 3);
        sample = Math.min(32767, Math.max(-32768, sample + (nibble >> 3 ? -change : change)));
        if (i > 100) worst = Math.max(worst, Math.abs(sample - wave[i]!));
    }
    assert.ok(worst < 1500, `worst error ${worst}`);
});
