// THPS3's vehicles as THUG2 Vehicles with THPS3's own models (round T3CARS): the bones, the hierarchy, the box, the
// skeleton and the vehicles' own scripts.

import assert from "node:assert/strict";
import { test } from "node:test";
import * as qb from "thug2-level-converter-core/level_port/qb.ts";
import { Name, Struct } from "thug2-level-converter-core/level_port/qb.ts";
import * as scriptPort from "thug2-level-converter-core/level_port/script_port.ts";
import * as skeleton from "thug2-level-converter-core/level_port/thug2_skeleton.ts";
import type * as thps3 from "./thps3.ts";
import * as v from "./thps3_vehicles.ts";

const IDENTITY = [1, 0, 0, 0, 1, 0, 0, 0, 1];
const Z_UP = [1, 0, 0, 0, 0, -1, 0, 1, 0];

// A clump: frame 0 the root (THPS3's Z up turned Y up), the others wheel frames at `wheels` positions; an atomic on
// every frame, each with a one-triangle geometry of `points`.
function clump(wheels: number[][], points: number[][] = [[0, 0, 0]]): thps3.Clump {
    const frames: thps3.Frame[] = [
        { rotation: Z_UP, position: [0, 0, 0], parent: -1 },
        ...wheels.map((p) => ({ rotation: IDENTITY, position: p, parent: 0 })),
    ];
    const geometry = { positions: points } as unknown as thps3.Geometry;
    return {
        frames,
        geometries: [geometry],
        atomics: frames.map((_, i) => ({ frame: i, geometry: 0, flags: 0 })),
        checksum: 0,
    };
}

test("bone slots: the root 0, front wheels (y < 0, as THPS3 steers them) 2 / 3 then 9, back wheels from 4", () => {
    const c = clump([
        [30, -60, 10],
        [-30, -60, 10],
        [0, 50, 10],
        [0, 120, 10],
        [0, -20, 10],
    ]);
    assert.deepEqual(
        [...v.boneSlots(c, "kart")],
        [
            [0, 0],
            [1, 2],
            [2, 3],
            [3, 4],
            [4, 5],
            [5, 9],
        ],
    );
    // (a plane or a boat: the root only)
    assert.deepEqual([...v.boneSlots(clump([]), "plane")], [[0, 0]]);
    // (more wheels than the skeleton has: an error, not a dropped wheel)
    assert.throws(
        () =>
            v.boneSlots(
                clump([
                    [0, -1, 0],
                    [0, -2, 0],
                    [0, -3, 0],
                    [0, -4, 0],
                ]),
                "x",
            ),
        /front wheel/,
    );
});

test("hierarchy: THUG2's car physics turns each slot by its name; wheels at their frame without rotation", () => {
    const c = clump([
        [30, -60, 10],
        [0, 50, 10],
    ]);
    const h = v.hierarchy(c, v.boneSlots(c, "car"));
    assert.equal(h.length, v.BONES.length * v.HIERARCHY_SIZE);
    const at = (slot: number) => slot * v.HIERARCHY_SIZE;
    const matrix = (slot: number) => Array.from({ length: 16 }, (_, k) => h.readFloatLE(at(slot) + 16 + 4 * k));
    assert.equal(h.readUInt32LE(at(0)), qb.checksum("Car_Shadow"));
    assert.equal(h.readUInt16LE(at(0) + 8), 0xffff);
    assert.deepEqual(matrix(0), [1, 0, 0, 0, 0, 0, -1, 0, 0, 1, 0, 0, 0, 0, 0, 1]);
    assert.equal(h.readUInt32LE(at(2)), qb.checksum("Car_Wheel01"));
    assert.equal(h.readUInt32LE(at(2) + 4), qb.checksum("Car_Shadow"));
    assert.equal(h.readUInt16LE(at(2) + 8), 0);
    assert.equal(h.readUInt8(at(2) + 10), 2);
    assert.deepEqual(matrix(2), [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 30, -60, 10, 1]);
    assert.equal(h.readUInt32LE(at(4)), qb.checksum("Car_Wheel03"));
    assert.deepEqual(matrix(4).slice(12), [0, 50, 10, 1]);
    // (the fifth back slot spins as Car_Wheel03, the third front one steers as Car_Wheel01)
    assert.equal(h.readUInt32LE(at(8)), qb.checksum("Car_Wheel03"));
    assert.equal(h.readUInt32LE(at(9)), qb.checksum("Car_Wheel01"));
});

test("contact box: every atomic's geometry as it is, Z up turned Y up (THPS3's 0x004FB390)", () => {
    const c = clump(
        [[100, 100, 100]],
        [
            [-10, -20, 0],
            [10, 30, 15],
        ],
    );
    assert.deepEqual(v.contactBox(c), [
        [-10, 0, -30],
        [10, 15, 20],
    ]);
});

test("the skeleton: every bone under the root, at rest", () => {
    const data = v.skeletonFile();
    assert.deepEqual(
        [...Array(v.BONES.length).keys()].map((i) => data.readUInt32LE(12 + 4 * i)),
        v.BONES.map((b) => qb.checksum(b)),
    );
    const read = skeleton.readSkeleton(data, v.SKELETON);
    assert.deepEqual(
        read.parents,
        v.BONES.map((_, i) => (i === 0 ? -1 : 0)),
    );
    assert.deepEqual(
        read.rest.map((b) => b.q),
        v.BONES.map(() => skeleton.IDENTITY),
    );
    assert.match(v.skeletonScript()[1], /LoadSkeleton name="skeletons\/thps3_car\.ske" thps3_car/);
    assert.equal(v.thug2Model("Buick_Blue"), "thps3\\buick_blue\\thps3_buick_blue.mdl");
});

test("the vehicles' own scripts THUG2 also has are renamed THPS3_ everywhere they are named", () => {
    const tok = (name: string) => scriptPort.nameTok(qb.checksum(name), 0);
    const source = {
        label: "sk3_scripts.qb",
        names: new Map(["Car_Generic01", "Car_Helper", "Car_Decel01"].map((s) => [qb.checksum(s), s])),
        scripts: new Map([
            [qb.checksum("TRG_CarScript"), [tok("Car_Generic01")]],
            [qb.checksum("Car_Generic01"), [tok("Car_Helper"), tok("Car_Decel01")]],
            [qb.checksum("Car_Helper"), [tok("Car_Decel01")]],
            [qb.checksum("Car_Decel01"), [tok("Obj_SetPathVelocity")]],
            [qb.checksum("Unrelated"), [tok("Car_Decel01")]],
        ]),
        globals: new Map(),
    } as unknown as scriptPort.Source;
    const thug2 = new Set(["Car_Generic01", "Car_Decel01"].map(qb.checksum));
    const renames = v.ownScriptRenames([source], thug2, [qb.checksum("TRG_CarScript")]);
    assert.deepEqual([...renames.values()].sort(), ["THPS3_Car_Decel01", "THPS3_Car_Generic01"]);
    const [[out], count] = v.renameScripts([source], renames);
    assert.notEqual(out, source);
    assert.equal(count, 4);
    assert.ok(out!.scripts.has(qb.checksum("THPS3_Car_Generic01")));
    assert.ok(!out!.scripts.has(qb.checksum("Car_Generic01")));
    assert.deepEqual(
        out!.scripts.get(qb.checksum("THPS3_Car_Generic01"))!.map((t) => t.name()),
        [qb.checksum("Car_Helper"), qb.checksum("THPS3_Car_Decel01")],
    );
    assert.equal(out!.names.get(qb.checksum("THPS3_Car_Decel01")), "THPS3_Car_Decel01");
    // (the shared source itself untouched)
    assert.ok(source.scripts.has(qb.checksum("Car_Generic01")));
    // (a waypoint naming one in its SpawnObjScript)
    const wp = new Struct([[new Name(qb.checksum("SpawnObjScript")), new Name(qb.checksum("Car_Decel01"))]]);
    assert.deepEqual(v.renameNodeScripts([wp], renames), ["THPS3_Car_Decel01"]);
    assert.equal((wp.get("SpawnObjScript") as Name).value, qb.checksum("THPS3_Car_Decel01"));
});
