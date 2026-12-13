// NOT ORIGINAL (round T3GLASS) - thps3_sounds.ts: THPS3's LoadSound statements and their files as THUG2 .snd
// (the .snd and wav formats' tests: the converter core's level_port/snd.test.ts).

import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { test } from "node:test";
import { checksum } from "thug2-level-converter-core/level_port/qb.ts";
import { Tok } from "thug2-level-converter-core/level_port/script_port.ts";
import { SoundSet, soundRewrites, writeSounds } from "./thps3_sounds.ts";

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
