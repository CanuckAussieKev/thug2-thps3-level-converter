// NOT ORIGINAL (round T3GLASS) - thps3_sounds.ts: THPS3's LoadSound statements and their files as THUG2 .snd
// (the .snd and wav formats' tests: the converter core's level_port/snd.test.ts).

import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { test } from "node:test";
import { checksum } from "thug2-level-converter-core/level_port/qb.ts";
import type { Source } from "thug2-level-converter-core/level_port/script_port.ts";
import { Tok } from "thug2-level-converter-core/level_port/script_port.ts";
import {
    hookStart,
    loadableSounds,
    loadsNs,
    permSounds,
    SoundSet,
    soundRewrites,
    soundsNeeded,
    writeSounds,
} from "./thps3_sounds.ts";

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

const EOL_TOK = new Tok(0x01, Buffer.alloc(0), 0);

// A start-up script: LoadPermSFX with two sounds.
function startup(): Source {
    const scripts = new Map<number, Tok[]>([
        [
            checksum("LoadPermSFX"),
            [
                name("LoadSound"),
                text("Skater\\bail04"),
                name("FLAG_PERM"),
                EOL_TOK,
                name("LoadSound"),
                text("Skater\\GapSound"),
                name("FLAG_PERM"),
                EOL_TOK,
            ],
        ],
    ]);
    return { scripts, names: new Map() } as unknown as Source;
}

test("permSounds / soundsNeeded: the start-up sounds a script names and doesn't load (round GLOBALSFX)", () => {
    const perm = permSounds(startup(), "LoadPermSFX");
    assert.deepEqual(
        perm.map((s) => s.path),
        ["Skater\\bail04", "Skater\\GapSound"],
    );
    const plays = [
        { t: 0x16, p: name("Playsound").p },
        { t: 0x16, p: name("GapSound").p },
    ];
    assert.deepEqual(
        soundsNeeded(perm, [plays]).map((s) => s.path),
        ["Skater\\GapSound"],
    );
    const loads = [
        { t: 0x16, p: name("LoadSound").p },
        { t: 0x1b, p: text("thps3\\Skater\\GapSound").p },
    ];
    assert.equal(soundsNeeded(perm, [plays, loads]).length, 0);
});

test("a sound of a name THUG2 loads at start-up loads under a name of its own (round GLOBALSFX2)", () => {
    const found = new SoundSet();
    found.reset(new Set([checksum("bail04")]));
    assert.equal(found.target("Skater\\bail04"), "Skater\\thps3_bail04");
    assert.equal(found.target("Skater\\GapSound"), "Skater\\GapSound");
    assert.deepEqual([...found.renamed], [[checksum("bail04"), "thps3_bail04"]]);
    const out = soundRewrites(found).get(checksum("LoadSound"))!([name("LoadSound"), text("Skater\\bail04")])!;
    assert.equal(out[1]!.p.toString("latin1"), "thps3\\Skater\\thps3_bail04\0");
    const perm = permSounds(startup(), "LoadPermSFX");
    assert.equal(loadsNs(perm, new Map(), found).includes('"thps3\\\\Skater\\\\thps3_bail04"'), true);
    // named under its new name, and loaded under it: no second load
    const plays = [
        { t: 0x16, p: name("Obj_PlaySound").p },
        { t: 0x16, p: name("thps3_bail04").p },
    ];
    assert.deepEqual(
        soundsNeeded(perm, [plays]).map((s) => s.path),
        ["Skater\\bail04"],
    );
});

test("hookStart: the loader spawned first by the setup script, or a setup script made", () => {
    assert.equal(
        hookStart("script a_setup {\n    X \n}\n", "a_setup", "a_ported_sounds", true)[0],
        "script a_setup {\n    SpawnScript a_ported_sounds \n    X \n}\n",
    );
    assert.equal(
        hookStart("", "a_setup", "a_ported_sounds", false)[0],
        "script a_setup {\n    SpawnScript a_ported_sounds \n}\n",
    );
});

test("loadableSounds: a name's LoadSound with a folder wins over a bare one (round GLOBALSFX3)", () => {
    const body = [name("LoadSound"), text("FallPungee"), name("EOL")];
    const body2 = [
        name("LoadSound"),
        text("Shared\\FallPungee"),
        name("vol"),
        new Tok(0x07, Buffer.alloc(0), 0),
        new Tok(0x17, Buffer.from([70, 0, 0, 0]), 0),
    ];
    const src = {
        scripts: new Map([
            [1, body.slice(0, 2)],
            [2, body2],
        ]),
    } as unknown as Source;
    const got = loadableSounds([src]).get(checksum("fallpungee"));
    assert.equal(got?.path, "Shared\\FallPungee");
    assert.equal(got?.params.length, 3);
});
