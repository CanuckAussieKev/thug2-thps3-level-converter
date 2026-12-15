// NOT ORIGINAL - tests of THPS3's people (thps3_skin.ts, thps3_peds.ts): the quaternion maths, THUG2's skeleton and
// animation writers read back, the root turn, a model's rig posed as THPS3 poses it. The game-data one is skipped when
// THPS3 isn't installed.

import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as path from "node:path";
import { test } from "node:test";
import * as thps3 from "./thps3.ts";
import * as peds from "./thps3_peds.ts";
import * as skin from "./thps3_skin.ts";

const close = (a: readonly number[], b: readonly number[], eps = 1e-4): void => {
    assert.equal(a.length, b.length);
    for (const [i, x] of a.entries()) assert.ok(Math.abs(x - b[i]!) < eps, `${a} vs ${b}`);
};

test("quaternions: a turn about x, the root turn's z-up to y-up, a frame matrix's quaternion", () => {
    // THPS3's root frame: rows (1,0,0), (0,0,-1), (0,1,0) - z goes up (y), y goes back (-z)
    const q = skin.matrixQuat([1, 0, 0, 0, 0, -1, 0, 1, 0]);
    close(q, peds.ROOT);
    close(skin.rotate(peds.ROOT, [0, 0, 1]), [0, 1, 0]);
    close(skin.rotate(peds.ROOT, [0, -1, 0]), [0, 0, 1]); // (THPS3's people face -y: THUG2's +z)
    close(skin.qmul(q, skin.conj(q)), skin.IDENTITY);
});

test("worldPoses: a child's world pose is its parent's times its own", () => {
    const turn: skin.Quat = [0, 0, Math.SQRT1_2, Math.SQRT1_2]; // 90 degrees about z
    const w = peds.worldPoses(
        [-1, 0],
        [
            { q: turn, t: [1, 0, 0] },
            { q: skin.IDENTITY, t: [2, 0, 0] },
        ],
    );
    close(w[1]!.t, [1, 2, 0]);
    close(w[1]!.q, turn);
});

test("writeSkeleton / readSkeleton: ids, parents, mirrors, the rest pose in THUG2's stored form", () => {
    const bones: skin.SkeletonBone[] = [
        { name: "a", parent: -1, mirror: -1, q: peds.ROOT, t: [0, 37.5, 0] },
        { name: "b", parent: 0, mirror: 2, q: skin.IDENTITY, t: [-4, 0, -3] },
        { name: "c", parent: 0, mirror: 1, q: skin.IDENTITY, t: [4, 0, -3] },
    ];
    const data = skin.writeSkeleton(bones);
    assert.equal(data.length, 12 + 44 * 3); // (THUG2's: 44 bytes a bone)
    assert.equal(data.readUInt32LE(0), 2);
    const back = skin.readSkeleton(data);
    assert.deepEqual(back.parents, [-1, 0, 0]);
    close(back.rest[0]!.q, peds.ROOT);
    close(back.rest[1]!.t, [-4, 0, -3]);
    // (stored conjugated: the file's x is minus ours)
    close([data.readFloatLE(12 + 36)], [-peds.ROOT[0]]);
    // the mirrors: each other's ids
    assert.equal(data.readUInt32LE(12 + 24 + 4), data.readUInt32LE(12 + 8));
});

test("writeAnim / readAnim: the keys back within their rounding (1/16384, 1/32 unit, 1/60 s), w's sign kept", () => {
    const q1 = skin.normalize([0.1, -0.2, 0.3, -0.9]);
    const tracks: skin.Track[] = [
        {
            rotations: [
                { time: 0, q: q1 },
                { time: 0.5, q: skin.IDENTITY },
            ],
            translations: [
                { time: 0, t: [1.25, -3.5, 40] },
                { time: 0.5, t: [0, 0, 0] },
            ],
        },
        { rotations: [{ time: 0, q: skin.IDENTITY }], translations: [{ time: 0, t: [0, 0, 5] }] },
    ];
    const data = skin.writeAnim(0.5, tracks);
    assert.equal(data.readUInt32LE(4), skin.ANIM_FLAGS);
    assert.equal(data.readUInt32LE(12), 2); // bones
    assert.equal(data.length % 4, 0);
    const back = skin.readAnim(data);
    assert.equal(back.duration, 0.5);
    const r = back.tracks[0]!.rotations[0]!.q;
    // (q and -q are one turn: compare up to the sign)
    const sign = Math.sign(r[3]) === Math.sign(q1[3]) ? 1 : -1;
    close(
        r.map((x) => x * sign),
        q1,
        2e-4,
    );
    close(back.tracks[0]!.translations[0]!.t, [1.25, -3.5, 40], 1 / 32);
    assert.equal(back.tracks[0]!.rotations[1]!.time, 0.5);
    assert.throws(() => skin.writeAnim(1, [{ rotations: [], translations: [{ time: 0, t: [2000, 0, 0] }] }]));
});

test("mirrors: the bones mirrored in x pair up, the middle ones have none", () => {
    const bone = (x: number, parent: number): skin.SknBone => ({
        frame: 0,
        parent,
        position: [x, 0, 0],
        rotation: skin.IDENTITY,
    });
    assert.deepEqual(peds.mirrors([bone(0, -1), bone(-4.25, 0), bone(4.25, 0)]), [-1, 2, 1]);
});

test("joinTriangles: only degenerate triangles at the joins, every triangle kept with its winding", () => {
    const tris = [
        [0, 1, 2],
        [3, 4, 5],
        [6, 7, 8],
        [9, 10, 11],
    ];
    const strip = peds.joinTriangles(tris);
    const drawn: string[] = [];
    for (let i = 0; i + 2 < strip.length; i++) {
        const [a, b, c] = [strip[i]!, strip[i + 1]!, strip[i + 2]!];
        if (a === b || b === c || a === c) continue;
        drawn.push((i % 2 ? [a, c, b] : [a, b, c]).join(","));
    }
    assert.deepEqual(
        drawn,
        tris.map((t) => t.join(",")),
    );
});

test("outwardStrip: triangles turned to face along their normals; inwardTriangles counts the others", () => {
    // a square in z = 0 as a strip of two triangles, both wound clockwise seen from +z, the normals +z
    const positions = [
        [0, 0, 0],
        [0, 1, 0],
        [1, 0, 0],
        [1, 1, 0],
    ];
    const normals = positions.map(() => [0, 0, 1]);
    const strip = [0, 1, 2, 3];
    assert.equal(peds.inwardTriangles(strip, positions, normals), 2);
    const fixed = peds.outwardStrip(strip, positions, normals);
    assert.equal(peds.inwardTriangles(fixed, positions, normals), 0);
    assert.equal(peds.inwardTriangles([0, 2, 1, 3], positions, normals), 0);
});

test("rig: a set's skeleton isn't named as a profile (THPS3_<model>: the set's base model has the set's name)", () => {
    for (const set of Object.keys(peds.SETS)) {
        const rig = peds.Thps3Peds.rig(set);
        assert.notEqual(rig.skeleton.toLowerCase(), peds.Thps3Peds.ours(peds.SETS[set]!.base).toLowerCase());
        assert.ok(rig.skeleton.startsWith(peds.PREFIX));
    }
});

const THPS3 = "C:\\Games\\THPS3";
const model = path.join(THPS3, "Data", "Models", "ped_Constr_A", "ped_Constr_A.SKN");
const walk = path.join(THPS3, "Data", "Anims", "pedestrian_a", "pedestrian_a_Walk1.ska");
test("THPS3's construction worker walking: posed through the written skeleton and animation where THPS3 has him", {
    skip: !fs.existsSync(model) && "THPS3 not installed",
}, () => {
    const s = skin.readSkn(fs.readFileSync(model), model);
    assert.equal(s.bones.length, 14);
    const anim = skin.readSka(fs.readFileSync(walk), 14, walk);
    for (const time of [0, 0.3, 0.6]) assert.ok(peds.poseError(s, s, 37.85, anim, time) < 0.1);
});

test("writeCas: THUG2's .cas version 2 - the part's flags, a break per masked triangle as mesh << 16 | a, b | c << 16", () => {
    const cas = peds.writeCas(0x1018, [[0x804, 3, 10, 12, 11]]);
    assert.deepEqual(
        [...new Uint32Array(cas.buffer, cas.byteOffset, cas.length / 4)],
        [2, 0x1018, 1, 0x804, (3 << 16) | 10, 12 | (11 << 16)],
    );
});

test("withoutDuplicates: a triangle drawn twice the same way round drawn once; the other way round kept", () => {
    // (0 1 2), (1 2 0) again - the same triangle -, (0 2 1) its other side
    const strip = peds.joinTriangles([
        [0, 1, 2],
        [1, 2, 0],
        [0, 2, 1],
        [3, 4, 5],
    ]);
    const once = peds.withoutDuplicates(strip);
    assert.equal(once.duplicates, 1);
    assert.deepEqual(
        once.strip,
        peds.joinTriangles([
            [0, 1, 2],
            [0, 2, 1],
            [3, 4, 5],
        ]),
    );
    assert.deepEqual(peds.withoutDuplicates([0, 1, 2, 3]), { strip: [0, 1, 2, 3], duplicates: 0 });
});

test("writeCas: version 3 - THPS3's order of removal - when asked", () => {
    assert.equal(peds.writeCas(1, [], peds.CAS_ORDERED).readUInt32LE(0), 3);
});

test("readRemoval: a skin part's triangle masks and flags from its geometry's Neversoft data (version 5 on)", () => {
    const words = (...w: number[]): Buffer => Buffer.from(new Uint32Array(w).buffer);
    const data = Buffer.concat([
        words(6, 1),
        Buffer.alloc(24), // version, n + n * 24
        words(1),
        Buffer.alloc(2), // n + n * 2
        Buffer.alloc(2), // two bytes
        Buffer.from([1, 0, 0, 0]),
        Buffer.alloc(8), // a u16 count read as 4 bytes + count * 8
        words(2, 0x4, 0x38000003, 0x200), // n masks, the flags
        words(0), // version 6's
    ]);
    assert.deepEqual(thps3.readRemoval(data, 0, data.length, "t"), {
        masks: [0x4, 0x38000003],
        flags: 0x200,
    });
    assert.equal(thps3.readRemoval(Buffer.concat([words(4, 0, 0), Buffer.alloc(2), words(0)]), 0, 18, "t"), undefined);
});

test("readAtomicChunks: the atomic data read by what it holds, the extension walked by the sizes it says", () => {
    const header = (kind: number, size: number): Buffer => Buffer.from(new Uint32Array([kind, size, 0x310]).buffer);
    // a version 2 atomic data saying 52 bytes and holding 47, a skin of 4 and a 0x105 of 4 after it
    const own = Buffer.concat([Buffer.from(new Uint32Array([2]).buffer), Buffer.alloc(43)]);
    const ext = Buffer.concat([
        header(thps3.NEVERSOFT, 52),
        own,
        header(0x116, 4),
        Buffer.alloc(4),
        header(0x105, 4),
        Buffer.alloc(4),
    ]);
    const atomic = Buffer.concat([
        header(thps3.STRUCT, 16),
        Buffer.alloc(16),
        header(thps3.EXTENSION, 64 + 16 + 16),
        ext,
    ]);
    const [struct, chunks, end] = thps3.readAtomicChunks(atomic, 0, atomic.length, "t");
    assert.deepEqual(struct, [thps3.STRUCT, 12, 16]);
    assert.deepEqual(
        chunks.map((c) => [c[0], c[2]]),
        [
            [thps3.NEVERSOFT, 47],
            [0x116, 4],
            [0x105, 4],
        ],
    );
    assert.equal(end, atomic.length);
});

const THPS3_MODELS = path.join(THPS3, "Data", "Models");
test("THPS3's CAS parts: every skater part read, its removal masks as THUG2 strip breaks", {
    skip: !fs.existsSync(path.join(THPS3_MODELS, "skater_m", "skater_m.SKN")) && "THPS3 isn't installed",
}, () => {
    const base = skin.readSkn(fs.readFileSync(path.join(THPS3_MODELS, "skater_m", "skater_m.SKN")), "skater_m");
    // (pant_cargoshorts.skn: one of the 26 whose atomic data says 52 bytes and holds 47)
    const shorts = skin.readSkn(fs.readFileSync(path.join(THPS3_MODELS, "skater_m", "pant_cargoshorts.skn")), "shorts");
    const converted = peds.convertCasModel(shorts, base, 0, "shorts", new Set());
    assert.equal(converted.scene.sectors.length, 1);
    assert.ok(converted.flags !== 0 && converted.unplaced === 0);
    assert.equal(converted.cas.readUInt32LE(0), peds.CAS_ORDERED);
    // (the base model: its head, arms, legs... masked for the parts that cover them, in one sector; its board atomic -
    // skinned to the board's bones only - a part of its own)
    const board = peds.boardAtomics(base, 26);
    assert.deepEqual(board, [0]);
    const others = base.parts.map((_, k) => k).filter((k) => !board.includes(k));
    const body = peds.convertCasModel(base, base, 0, "skater_m", new Set(), others);
    assert.ok(body.flags === 0 && body.breaks > 0 && body.unplaced === 0);
    assert.equal(body.scene.sectors.length, 1);
    const deck = peds.convertCasModel(base, base, 0, "skater_m_board", new Set(), board);
    assert.ok(deck.breaks === 0 && deck.scene.sectors[0]!.meshes.length > 0);
    // (the helmets' doubled triangles drawn once: every masked triangle then has its break)
    for (const name of ["hat_helmet", "hat_helmet_cab"]) {
        const file = fs.readdirSync(path.join(THPS3_MODELS, "skater_m")).find((f) => f.toLowerCase() === `${name}.skn`);
        if (file === undefined) continue;
        const helmet = peds.convertCasModel(
            skin.readSkn(fs.readFileSync(path.join(THPS3_MODELS, "skater_m", file)), name),
            base,
            0,
            name,
            new Set(),
        );
        assert.ok(helmet.duplicates > 0 && helmet.unplaced === 0, `${name}: ${helmet.duplicates} ${helmet.unplaced}`);
    }
    const head = skin.readSkn(fs.readFileSync(path.join(THPS3_MODELS, "skater_m", "Head_M_W_Bald.SKN")), "bald");
    assert.equal(head.parts[0]!.geometry.removal?.flags, 4); // (it takes away the base's own head)
});

test("expand16: 16-bit texels as 32-bit BGRA, each channel widened from its top bits", () => {
    const level = Buffer.alloc(6);
    level.writeUInt16LE(0xffff, 0); // A1R5G5B5 white, opaque
    level.writeUInt16LE(0x7c00, 2); // red, clear
    level.writeUInt16LE(0x0421, 4); // 1 / 31 each, clear
    assert.deepEqual([...thps3.expand16(level, thps3.RASTER_1555)], [255, 255, 255, 255, 0, 0, 255, 0, 8, 8, 8, 0]);
    const rgb = Buffer.alloc(2);
    rgb.writeUInt16LE(0x07e0, 0); // R5G6B5 green
    assert.deepEqual([...thps3.expand16(rgb, thps3.RASTER_565)], [0, 255, 0, 255]);
});

test("convertCasPart: a part without a dictionary of its own takes the skater's textures", {
    skip: !fs.existsSync(path.join(THPS3_MODELS, "skater_m", "skater_m.SKN")) && "THPS3 isn't installed",
}, () => {
    const dir = path.join(THPS3_MODELS, "skater_m");
    const base = skin.readSkn(fs.readFileSync(path.join(dir, "skater_m.SKN")), "skater_m");
    const shared = peds.readTdxBeside(path.join(dir, "skater_m.SKN"));
    assert.ok(shared.length > 0);
    const knee = fs.readdirSync(dir).find((f) => f.toLowerCase() === "extra_knee.skn")!;
    const part = peds.convertCasPart(path.join(dir, knee), base, shared, 38, "knee");
    assert.deepEqual(part.missing, []);
    assert.ok(part.tex.length > 16);
});

test("withinStripScratch: a strip whose breaks would overrun THUG2's scratch halved until each piece fits", () => {
    const tris: number[][] = [];
    for (let i = 0; i < 40; i++) tris.push([3 * i, 3 * i + 1, 3 * i + 2]);
    const strip = peds.joinTriangles(tris);
    const all = () => true;
    assert.deepEqual(
        peds.withinStripScratch(strip, () => false, 50),
        [strip],
    );
    const pieces = peds.withinStripScratch(strip, all, 50);
    assert.ok(pieces.length > 1);
    for (const p of pieces) {
        let breaks = 0;
        for (let i = 0; i + 2 < p.length; i++) if (new Set(p.slice(i, i + 3)).size === 3) breaks++;
        assert.ok(p.length + 2 * breaks <= 50, `${p.length} + 2 * ${breaks}`);
    }
    // (every triangle kept, once)
    const drawn = pieces.flatMap((p) => {
        const out: string[] = [];
        for (let i = 0; i + 2 < p.length; i++)
            if (new Set(p.slice(i, i + 3)).size === 3) out.push([...p.slice(i, i + 3)].sort((a, b) => a - b).join());
        return out;
    });
    assert.equal(new Set(drawn).size, 40);
});

test("readAnimScripts: a set made of other sets loads theirs; a model's script running one set is of that set", {
    skip: !fs.existsSync(model) && "THPS3 not installed",
}, () => {
    const a = peds.readAnimScripts(path.join(THPS3, "Data", "Scripts"));
    // (animload_PedPro_Cab { animload_skater_m }, animload_Crowd_C { animload_Crowd_a })
    assert.equal(a.calls.get("pedpro_cab"), "skater_m");
    assert.equal(a.calls.get("crowd_c"), "crowd_a");
    // (round T3ANIMALS: the animals' models run animload_Bird_A - the sharks too: Shark_swim is its clip)
    for (const animal of ["bird_a_resting", "bird_b", "bird_b_resting", "shark_a"])
        assert.equal(a.calls.get(animal), "bird_a", animal);
    assert.deepEqual(
        a.loads.get("bird_a")!.map(([desc]) => desc.toLowerCase()),
        ["flap", "shark_swim"],
    );
    // (animload_skater_m runs skater_m_fliptricks ... skater_m_misc: their rows, in that order)
    const rows = a.loads.get("skater_m")!.map(([desc]) => desc.toLowerCase());
    for (const clip of ["standidle", "boardidle", "manual_range", "pushcycle"]) assert.ok(rows.includes(clip), clip);
    assert.ok(rows.indexOf("boardidle") > rows.indexOf("manual_range"));
    for (const set of Object.keys(peds.SETS)) assert.ok(a.loads.get(set)?.length, set);
});
