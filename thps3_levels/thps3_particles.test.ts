// NOT ORIGINAL - tests of THPS3's level particle systems as THUG2 particle objects (thps3_particles.ts, the reader in
// thps3.ts) and of the source statement rewrites (source_rewrites.ts).

import assert from "node:assert/strict";
import { test } from "node:test";
import { checksum } from "thug2-level-converter-core/level_port/qb.ts";
import { Source, Tok } from "thug2-level-converter-core/level_port/script_port.ts";
import { rewriteSources } from "thug2-level-converter-core/level_port/source_rewrites.ts";
import { pack } from "thug2-level-converter-core/lib/struct.ts";
import { bspParticleSystems, NEVERSOFT_WORLD, type ParticleSystem, readParticleSystems, VERSION } from "./thps3.ts";
import { loadParticleTexturesNs, PARTICLE_REWRITES, particleShape, particleVisibility } from "./thps3_particles.ts";

const name = (n: string): Tok => new Tok(0x16, pack("<I", checksum(n)), 0);
const equals = (): Tok => new Tok(0x07, Buffer.alloc(0), 0);
const string = (s: string): Tok => new Tok(0x1b, Buffer.from(`${s}\0`, "latin1"), 0);
const int = (v: number): Tok => new Tok(0x17, pack("<i", v), 0);

// One system's bytes as THPS3's plugin writes them (version 4, no texture).
function systemBytes(sysName: string): Buffer {
    const identity = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
    return Buffer.concat([
        pack("<3f", 10, 20, 30),
        pack("<16f", ...identity),
        pack("<3f", 4, 6, 45), // emitter w, h, angle
        pack("<I", 30), // count
        pack("<f", 3), // life
        pack("<I", 0),
        Buffer.from([255, 128, 0, 255, 0, 0, 0, 0]), // start, end colours
        pack("<2f", 1, 8), // aspect, size
        pack("<3f", 0, -2, 0), // force
        pack("<4f", 2, 10, 4, 0), // growth, speed, variation, falloff
        Buffer.from([0]), // no texture
        pack("<2I", 5, 0), // blend, fixed alpha
        pack("<I", checksum(sysName)),
        Buffer.from([0]),
    ]);
}

test("the particle plugin chunk: version, count, each system's fields, read to the chunk's end", () => {
    const body = Buffer.concat([pack("<2I", 4, 2), systemBytes("Smoke01"), systemBytes("Smoke02")]);
    const systems = readParticleSystems(body, 0, body.length, "test");
    assert.equal(systems.length, 2);
    const s = systems[0]!;
    assert.deepEqual(s.position, [10, 20, 30]);
    assert.deepEqual(s.at, [0, 0, 1]);
    assert.equal(s.emitterWidth, 4);
    assert.equal(s.angle, 45);
    assert.equal(s.count, 30);
    assert.equal(s.life, 3);
    assert.deepEqual(s.startColor, [255, 128, 0, 255]);
    assert.equal(s.size, 8);
    assert.equal(s.growth, 2);
    assert.equal(s.speed, 10);
    assert.equal(s.blend, 5);
    assert.equal(systems[1]!.name, checksum("Smoke02"));
    assert.throws(() => readParticleSystems(Buffer.concat([body, Buffer.alloc(1)]), 0, body.length + 1, "test"));
});

test("a .bsp: the systems from its extension's particle plugin chunk", () => {
    const body = Buffer.concat([pack("<2I", 4, 1), systemBytes("Steam")]);
    const plugin = Buffer.concat([pack("<3I", NEVERSOFT_WORLD, body.length, VERSION), body]);
    const extension = Buffer.concat([pack("<3I", 0x03, plugin.length, VERSION), plugin]);
    const world = Buffer.concat([pack("<3I", 0x0b, extension.length, VERSION), extension]);
    const systems = bspParticleSystems(world, "test");
    assert.equal(systems.length, 1);
    assert.equal(systems[0]!.name, checksum("Steam"));
});

test("the shape: path along the system's at axis with the force, boxes growing with the cone, sizes with growth", () => {
    const body = Buffer.concat([pack("<2I", 4, 1), systemBytes("X")]);
    const s: ParticleSystem = readParticleSystems(body, 0, body.length, "test")[0]!;
    const shape = particleShape(s);
    assert.equal(shape.life, 3);
    assert.equal(shape.rate, 10);
    // mean speed 10 + 4/2 = 12 along z; force (0, -2, 0) / 2 t^2
    assert.deepEqual(shape.path[0], [10, 20, 30]);
    assert.deepEqual(shape.path[2], [10, 20 - 9, 30 + 36]);
    // the emitter's rectangle at the start; the cone (45 degrees: 1/2 each way) widens it by 2 x 1/2 x 12 t
    assert.deepEqual(shape.boxes[0], [4, 6, 0]);
    assert.deepEqual(shape.boxes[2], [4 + 36, 6 + 36, 2 * 3]);
    // half the mean side (8 x (1 + 1) / 4), x growth 2 at the end
    assert.deepEqual(shape.radii, [4, 6, 8]);
});

test("SetParticleSysVisibility system=<string> visible=<n>: Visible / Invisible name=<the string's checksum>", () => {
    const on = particleVisibility([
        name("SetParticleSysVisibility"),
        name("system"),
        equals(),
        string("Smoke_A"),
        name("visible"),
        equals(),
        int(1),
    ])!;
    assert.equal(on[0]!.name(), checksum("Visible"));
    assert.equal(on[1]!.name(), checksum("name"));
    assert.equal(on[3]!.name(), checksum("smoke_a"));
    const off = particleVisibility([
        name("SetParticleSysVisibility"),
        name("visible"),
        equals(),
        int(0),
        name("system"),
        equals(),
        string("Smoke_A"),
    ])!;
    assert.equal(off[0]!.name(), checksum("Invisible"));
    assert.equal(particleVisibility([name("SetParticleSysVisibility"), name("visible"), equals(), int(0)]), null);
});

test("rewriteSources: the statement replaced in its line, other sources untouched, counted per command", () => {
    const eol = new Tok(0x01, Buffer.alloc(0), 0);
    const statement = [
        name("SetParticleSysVisibility"),
        name("system"),
        equals(),
        string("S"),
        name("visible"),
        equals(),
        int(0),
    ];
    const changed = Object.create(Source.prototype) as Source;
    Object.assign(changed, {
        label: "a",
        names: new Map(),
        globals: new Map(),
        scripts: new Map([[1, [eol, ...statement, eol, name("Wait"), eol]]]),
    });
    const untouched = Object.create(Source.prototype) as Source;
    Object.assign(untouched, {
        label: "b",
        names: new Map(),
        globals: new Map(),
        scripts: new Map([[2, [name("Wait"), eol]]]),
    });
    const [out, counts] = rewriteSources([changed, untouched], PARTICLE_REWRITES);
    assert.equal(out[1], untouched);
    assert.notEqual(out[0], changed);
    assert.equal(changed.scripts.get(1)!.length, 11);
    const body = out[0]!.scripts.get(1)!;
    assert.deepEqual(
        body.map((t) => t.t),
        [0x01, 0x16, 0x16, 0x07, 0x16, 0x01, 0x16, 0x01],
    );
    assert.equal(body[1]!.name(), checksum("Invisible"));
    assert.equal(counts.get(checksum("SetParticleSysVisibility")), 1);
});

test("LoadAllParticleTextures: each texture once, from the level's folder", () => {
    assert.equal(loadParticleTexturesNs("can", []), "");
    assert.equal(
        loadParticleTexturesNs("can", ["B", "A", "B"]),
        'script LoadAllParticleTextures {\n    LoadParticleTexture "../levels/can/A" \n    LoadParticleTexture "../levels/can/B" \n}\n',
    );
});
