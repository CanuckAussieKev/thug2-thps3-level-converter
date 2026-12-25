// NOT ORIGINAL - unit tests of the THPS3 converter's THUGPRO compatibility pieces (no game data needed).

import assert from "node:assert/strict";
import { test } from "node:test";
import * as qb from "thug2-level-converter-core/level_port/qb.ts";
import { Name, type QbValue, Struct, Vector } from "thug2-level-converter-core/level_port/qb.ts";
import * as scriptEffects from "thug2-level-converter-core/level_port/script_effects.ts";
import * as scriptPort from "thug2-level-converter-core/level_port/script_port.ts";
import * as thug2Scene from "thug2-level-converter-core/level_port/thug2_scene.ts";
import { zfightGates } from "thug2-level-converter-core/level_port/zfight_gate.ts";
import { pack } from "thug2-level-converter-core/lib/struct.ts";
import { renameScene } from "./migrate_layouts.ts";
import * as thps3 from "./thps3.ts";
import * as levels from "./thps3_levels.ts";
import {
    appendRails,
    applyNodeEdits,
    applySpawns,
    blendMode,
    CREATE_ONCE,
    CREATE_ONCE_SCRIPT,
    careerStartNodes,
    collisionObjects,
    createOnceRewrite,
    ctfNodes,
    FREE_SKATE_KEPT,
    legacyName,
    levelCollides,
    levelName,
    netRailsScript,
    PAUSE_REWRITES,
    PED_WALK,
    planWaypointSpawns,
    skaterGotoRewrite,
    solidCollision,
    textureChecksum,
    toThug2Material,
} from "./thps3_levels.ts";
import { nodeEdits } from "./thugpro_compare.ts";

const n = (text: string): Name => new Name(qb.checksum(text));
const vec = (...values: number[]): Vector => new Vector("vector", values);

test("level names: THPS3's own for its network levels, thps3_ for the rest and for THUG2's own names", () => {
    const regular = new Struct([
        [n("load_script"), n("Load_Foun")],
        [null, n("regular_level")],
    ]);
    const debug = new Struct([
        [n("load_script"), n("Load_SkateShop")],
        [null, n("debug_level")],
    ]);
    const thug2 = new Set([qb.checksum("Load_AP"), qb.checksum("Level_AP")]);
    assert.equal(levelName("Foun", regular, thug2), "foun");
    assert.equal(levelName("Ap", regular, thug2), "thps3_ap"); // (THUG2's own Load_AP: checksums are case-blind)
    assert.equal(levelName("SkateShop", debug, thug2), "thps3_skateshop");
    assert.equal(levelName("Sk3Ed_Bch", null, thug2), "thps3_sk3ed_bch");
    assert.equal(levelName("Foun", regular, thug2, true), "thps3_foun");
    assert.equal(legacyName("Rio_Sky"), "thps3_rio_sky");
});

test("capture the flag: THPS3's flag bases and team restarts as THUG2's game-mode nodes", () => {
    const names = new Map<number, string>();
    const blue = qb.checksum("CTF_1");
    const array: QbValue[] = [
        new Struct([
            [n("Position"), vec(10, 0, 20)],
            [n("Angles"), vec(0, 1, 0)],
            [n("Name"), n("TRG_CTF_TEAM1")],
            [n("Class"), n("GenericNode")],
            [n("Type"), n("CTF_1")],
        ]),
        new Struct([
            [n("Position"), vec(500, 0, 20)],
            [n("Name"), n("TRG_CTF1_Restart_1P")],
            [n("Class"), n("Restart")],
            [n("restart_types"), [n("MultiPlayer"), n("CTF_1")]],
        ]),
        new Struct([
            [n("Position"), vec(40, 0, 20)],
            [n("Name"), n("TRG_CTF1_Restart_2P")],
            [n("Class"), n("Restart")],
            [n("restart_types"), [n("MultiPlayer"), n("CTF_1")]],
        ]),
        new Struct([
            [n("Position"), vec(11, 0, 20)],
            [n("Name"), n("TRG_Restart_Other")],
            [n("Class"), n("Restart")],
            [n("restart_types"), [n("MultiPlayer")]],
        ]),
    ];
    for (const t of ["GenericNode", "Restart", "TRG_CTF_TEAM1", "TRG_CTF1_Restart_2P"]) names.set(qb.checksum(t), t);
    const [made, scripts, report] = ctfNodes(array, names, [
        { colour: "Blue", type: blue },
        { colour: "Red", type: qb.checksum("CTF_2") }, // (no base in this array: nothing made)
    ]);
    const byName = new Map(made.map((s) => [(s.get("Name") as Name).value, s]));
    assert.deepEqual(
        [...byName.keys()],
        ["TRG_CTF_Blue", "TRG_CTF_Blue_Base", "TRG_CTF_Restart_Blue"].map(qb.checksum),
    );
    const flag = byName.get(qb.checksum("TRG_CTF_Blue"))!;
    assert.deepEqual((flag.get("Position") as Vector).values, [10, 0, 20]);
    assert.equal(flag.get("Model"), "gameobjects\\flags\\flag_blue\\flag_blue.mdl");
    assert.equal((flag.get("TriggerScript") as Name).value, qb.checksum("TRG_CTF_BlueScript"));
    assert.ok(flag.hasFlag("NeverSuspend") && !flag.hasFlag("CreatedAtStart"));
    // the team's restart: its own type's nearest to the base (not the closer restart of another type)
    const restart = byName.get(qb.checksum("TRG_CTF_Restart_Blue"))!;
    assert.deepEqual((restart.get("Position") as Vector).values, [40, 0, 20]);
    assert.deepEqual(
        (restart.get("restart_types") as Name[]).map((t) => t.value),
        ["CTF", "MultiPlayer", "Horse"].map(qb.checksum),
    );
    assert.equal(scripts, "script TRG_CTF_BlueScript {\n    Team_Flag blue \n}\n");
    assert.match(report, /Blue \(base TRG_CTF_TEAM1, restart at TRG_CTF1_Restart_2P\)/);
});

test("capture the flag with the compatibility data (TP-10 / TP-11): places from it, the form and restarts ours", () => {
    const names = new Map<number, string>();
    const array: QbValue[] = [
        new Struct([
            [n("Position"), vec(10, 0, 20)],
            [n("Name"), n("TRG_CTF_TEAM1")],
            [n("Class"), n("GenericNode")],
            [n("Type"), n("CTF_1")],
        ]),
        new Struct([
            [n("Position"), vec(100, 0, -200)], // (THUG2's world: z 200)
            [n("Name"), n("TRG_MP_1")],
            [n("Class"), n("Restart")],
            [n("restart_types"), [n("MultiPlayer"), n("CTF_1")]],
        ]),
        new Struct([
            [n("Position"), vec(900, 0, 0)],
            [n("Name"), n("TRG_MP_2")],
            [n("Class"), n("Restart")],
            [n("restart_types"), [n("Multiplayer")]],
        ]),
    ];
    for (const t of ["GenericNode", "Restart"]) names.set(qb.checksum(t), t);
    const p = (pos: number[]) => ({ pos, angles: [0, 0, 0] });
    const [made, scripts] = ctfNodes(array, names, [{ colour: "Blue", type: qb.checksum("CTF_1") }], {
        flags: { TRG_CTF_Blue: p([90, 0, 210]), TRG_CTF_Blue_Base: p([91, 0, 210]) },
        extra: { TRG_CTF_Green: p([880, 0, 0]), TRG_Flag_Red: p([1, 2, 3]), TRG_Team_Restart: p([4, 5, 6]) },
    });
    const byName = new Map(made.map((s) => [(s.get("Name") as Name).value, s]));
    const posOf = (nm: string): readonly number[] => (byName.get(qb.checksum(nm))!.get("Pos") as Vector).values;
    assert.deepEqual(posOf("TRG_CTF_Blue"), [90, 0, 210]);
    assert.deepEqual(posOf("TRG_CTF_Blue_Base"), [91, 0, 210]);
    assert.deepEqual(posOf("TRG_CTF_Green"), [880, 0, 0]);
    assert.deepEqual(posOf("TRG_Team_Restart"), [4, 5, 6]);
    // restarts: THPS3's (Position), nearest to the flag in THUG2's world
    const restartOf = (c: string) =>
        (byName.get(qb.checksum(`TRG_CTF_Restart_${c}`))!.get("Position") as Vector).values;
    assert.deepEqual(restartOf("Blue"), [100, 0, -200]);
    assert.deepEqual(restartOf("Green"), [900, 0, 0]);
    assert.equal(byName.get(qb.checksum("TRG_Flag_Red"))!.get("Model"), "gameobjects\\flags\\flag_red\\flag_red.mdl");
    assert.match(scripts, /script TRG_Flag_RedScript \{\n {4}Team_Flag red \n\}/);
    assert.match(scripts, /script TRG_CTF_GreenScript \{\n {4}Team_Flag green \n\}/);
});

test("layouts: the scene line renamed, the rest kept byte for byte", () => {
    const old = qb.checksum("thps3_foun");
    const now = qb.checksum("foun");
    const hex = (v: number): string => v.toString(16).toUpperCase().padStart(8, "0");
    const text = `# layout\r\nscene ${hex(old)}  # thps3_foun\r\nsector 12345678 1 0.5 0 0  # x\r\n`;
    const [out, lines] = renameScene(text, old, now, "foun");
    assert.equal(lines, 1);
    assert.equal(out, `# layout\r\nscene ${hex(now)}  # foun\r\nsector 12345678 1 0.5 0 0  # x\r\n`);
    assert.throws(() => renameScene(text, now, old, "x"));
});

test("TP-12: spawns made as THUGPRO's - changed in place, added, removed ones no longer network spawns", () => {
    const names = new Map<number, string>();
    for (const t of ["Restart", "MultiPlayer"]) names.set(qb.checksum(t), t);
    const restart = (name: string, extra: qb.Entry[] = []): Struct =>
        new Struct([
            [n("Position"), vec(1, 2, 3)],
            [n("Name"), n(name)],
            [n("Class"), n("Restart")],
            [n("Type"), n("MultiPlayer")],
            [null, n("CreatedAtStart")],
            [n("restart_types"), [n("MultiPlayer"), n("CTF_1")]],
            ...extra,
        ]);
    const converted = [restart("TRG_A", [[n("TriggerScript"), n("SomeScript")]]), restart("TRG_B")];
    const spawn = { angles: [0, 1, 0], type: "MultiPlayer", restart_name: "Multi: Restart", created: true };
    const report = applySpawns(converted, names, {
        changed: {
            TRG_A: { ...spawn, pos: [7, 8, 9], restart_types: ["MultiPlayer"] },
            TRG_New: { ...spawn, pos: [4, 5, 6], restart_types: ["MultiPlayer", "Horse"] },
        },
        removed: ["TRG_B"],
    });
    assert.equal(report, "TP-12 spawns as THUGPRO's: 1 changed, 1 added, 1 no longer network spawns");
    const [a, b, added] = converted as [Struct, Struct, Struct];
    assert.deepEqual((a.get("Pos") as Vector).values, [7, 8, 9]);
    assert.equal(a.get("Position"), undefined);
    assert.deepEqual(
        (a.get("restart_types") as Name[]).map((x) => x.value),
        [qb.checksum("MultiPlayer")],
    );
    assert.equal((a.get("TriggerScript") as Name).value, qb.checksum("SomeScript")); // (kept)
    assert.equal(a.get("RestartName"), "Multi: Restart");
    assert.ok(a.hasFlag("CreatedAtStart"));
    assert.equal((b.get("Type") as Name).value, qb.checksum("Generic"));
    assert.deepEqual(
        (b.get("restart_types") as Name[]).map((x) => x.value),
        [qb.checksum("Generic")],
    );
    assert.equal((added.get("Name") as Name).value, qb.checksum("TRG_New"));
    assert.deepEqual((added.get("Pos") as Vector).values, [4, 5, 6]);
    assert.equal(applySpawns(converted, names, undefined), "");
});

test("TP-12: the spawns refilled in THUGPRO's order, Links following", () => {
    const names = new Map<number, string>();
    for (const t of ["Restart", "RailNode", "MultiPlayer", "Player1"]) names.set(qb.checksum(t), t);
    const node = (name: string, cls: string, types: string[], links: number[] = []): Struct =>
        new Struct([
            [n("Name"), n(name)],
            [n("Class"), n(cls)],
            ...(types.length ? ([[n("restart_types"), types.map(n)]] as qb.Entry[]) : []),
            ...(links.length ? ([[n("Links"), links]] as qb.Entry[]) : []),
        ]);
    // [A (spawn), rail -> 2, B (spawn), P1 (not a spawn), C (spawn)]
    const converted = [
        node("A", "Restart", ["MultiPlayer"]),
        node("R", "RailNode", [], [2]),
        node("B", "Restart", ["MultiPlayer"]),
        node("P1", "Restart", ["Player1"]),
        node("C", "Restart", ["MultiPlayer"]),
    ];
    const report = applySpawns(converted, names, { changed: {}, removed: [], order: ["C", "A", "B"] });
    assert.match(report, /3 spawns in THUGPRO's order/);
    const order = converted.map((s) => (s.get("Name") as Name).value);
    assert.deepEqual(order, ["C", "R", "A", "P1", "B"].map(qb.checksum));
    assert.deepEqual(converted[1]!.get("Links"), [4]); // (B moved from 2 to 4)
    assert.throws(() => applySpawns(converted, names, { changed: {}, removed: [], order: ["C", "A"] }));
});

test("TP-13 .. TP-17: THUGPRO's node edits applied to THPS3's array in place", () => {
    const names = new Map<number, string>();
    const array: QbValue[] = [
        new Struct([
            [n("Position"), vec(1, 2, 3)],
            [n("Angles"), vec(0, 0, 0)],
            [n("Name"), n("Ped")],
            [n("Class"), n("Pedestrian")],
        ]),
        new Struct([
            [n("Name"), n("Rail")],
            [n("Class"), n("RailNode")],
            [n("TerrainType"), n("TERRAIN_MEATALSMOOTH")],
            [null, n("CreatedAtStart")],
            [null, n("TrickObject")],
        ]),
        new Struct([
            [n("Name"), n("Old")],
            [n("Class"), n("Restart")],
        ]),
        new Struct([
            [n("Name"), n("Box")],
            [n("Class"), n("EnvironmentObject")],
        ]),
    ];
    const before = array[0];
    const [report, removed] = applyNodeEdits(array, names, {
        moved: { Ped: { pos: [10, 20, 30], angles: [0, 1, 0] } },
        flags: { Rail: { add: ["AbsentInNetGames"], remove: ["CreatedAtStart", "TrickObject"] } },
        terrain: { Rail: "TERRAIN_METALSMOOTH" },
        removed: ["Box", "NotThere"],
        renamed: { Old: "New" },
        rails: [],
    });
    assert.match(
        report,
        /1 moved \(TP-13\), 1 flags changed \(TP-14\), 0 terrains \(TP-15\), 2 removed \(TP-16\), 1 renamed.*left out \(the original kept\): 1 flags, 1 terrains/,
    );
    assert.notEqual(array[0], before); // (a copy: q's other users see the edited node)
    assert.deepEqual((array[0] as Struct).get("Position"), vec(10, 20, -30)); // (THPS3's Position: z negated)
    assert.deepEqual((array[0] as Struct).get("Angles"), vec(0, 1, 0));
    const rail = array[1] as Struct;
    // (round ROCKETARM: CreatedAtStart stays THPS3's - the edit makes the rail absent in network games, so taking it off
    // would show only outside them)
    assert.ok(rail.hasFlag("AbsentInNetGames") && rail.hasFlag("CreatedAtStart") && !rail.hasFlag("TrickObject"));
    assert.deepEqual(rail.get("TerrainType"), n("TERRAIN_MEATALSMOOTH")); // (a terrain: never physical - THPS3's)
    assert.deepEqual((array[2] as Struct).get("Name"), n("New"));
    assert.ok(removed.has(qb.checksum("Box")));
    assert.deepEqual(applyNodeEdits(array, names, undefined), ["", new Set()]);
});

// (round BATCH10, from SILIGHT) THUGPRO's edits that change nothing physical keep THPS3's original: TP-14 took
// CreatedAtStart off Skater Island's SI_ParticlesOff, whose script hides THPS3's particle systems at the start (six
// flashes 2000 units wide drew all the time); the cannons' trigger, whose script also makes and breaks things, is
// physical - THUGPRO's edit stands.
test("THUGPRO's node edits: a node whose start script only hides particles keeps THPS3's CreatedAtStart", () => {
    const names = new Map<number, string>();
    const call = (script: string): [number, Buffer][] => [[0x16, pack("<I", qb.checksum(script))]];
    const set = (system: string, visible: number): [number, Buffer][] => [
        [0x16, pack("<I", qb.checksum("SetParticleSysVisibility"))],
        [0x16, pack("<I", qb.checksum("system"))],
        [0x07, Buffer.alloc(0)],
        [0x1b, Buffer.from(`${system}\0`, "latin1")],
        [0x16, pack("<I", qb.checksum("visible"))],
        [0x07, Buffer.alloc(0)],
        [0x17, pack("<i", visible)],
    ];
    const q = {
        scripts: new Map([
            [qb.checksum("Off"), [set("Flash01", 0), set("Smoke01", 0)]],
            [qb.checksum("OffScript"), [call("Off")]],
            [qb.checksum("Fire"), [set("Flash01", 1), call("Shatter"), call("Off")]],
        ]),
    } as unknown as qb.QbFile;
    const visual = scriptEffects.nonPhysicalScripts([q]);
    const n = (s: string): Name => new Name(qb.checksum(s));
    const node = (name: string, script: string): Struct =>
        new Struct([
            [n("Name") as unknown as Name, n(name)],
            [n("TriggerScript"), n(script)],
            [null, n("CreatedAtStart")],
        ]);
    const array: QbValue[] = [node("SI_Off", "OffScript"), node("Cannons", "Fire")];
    const edits = {
        moved: {},
        flags: {
            SI_Off: { add: ["AbsentInNetGames"], remove: ["CreatedAtStart"] },
            Cannons: { add: [], remove: ["CreatedAtStart"] },
        },
        terrain: {},
        removed: [],
        renamed: {},
        rails: [],
    };
    const [report] = applyNodeEdits(array, names, edits, {
        collides: () => false,
        nonPhysicalScript: (script) => visual.has(script),
    });
    const off = array[0] as Struct;
    assert.ok(off.hasFlag("CreatedAtStart")); // (THPS3's: the start hides the particles)
    assert.ok(off.hasFlag("AbsentInNetGames")); // (a net-only flag: THUGPRO's, online only)
    assert.ok(!(array[1] as Struct).hasFlag("CreatedAtStart"));
    assert.match(report, /non-physical edits left out \(the original kept\): 1 flags/);
});

// (round ROCKETARM) An edit to a node a network game never has shows only outside network games: THPS3's original
// stays (Burnside's peds THUGPRO moved, Tokyo's judges it took CreatedAtStart off).
test("THUGPRO's node edits: a node absent in network games keeps THPS3's place and CreatedAtStart", () => {
    const names = new Map<number, string>();
    const node = (name: string, absent: boolean): Struct =>
        new Struct([
            [n("Position"), vec(1, 2, 3)],
            [n("Name"), n(name)],
            [n("Class"), n("Pedestrian")],
            [null, n("CreatedAtStart")],
            ...(absent ? [[null, n("AbsentInNetGames")] as qb.Entry] : []),
        ]);
    const array: QbValue[] = [node("Ped", true), node("Judge", true), node("NetPed", false), node("Back", true)];
    applyNodeEdits(
        array,
        names,
        {
            moved: { Ped: { pos: [10, 20, 30], angles: [0, 1, 0] }, NetPed: { pos: [10, 20, 30], angles: [0, 1, 0] } },
            flags: {
                Judge: { add: [], remove: ["CreatedAtStart"] },
                Back: { add: [], remove: ["CreatedAtStart", "AbsentInNetGames"] },
            },
            terrain: {},
            removed: [],
            renamed: {},
            rails: [],
        },
        { collides: () => true, nonPhysicalScript: () => false },
    );
    assert.deepEqual((array[0] as Struct).get("Position"), vec(1, 2, 3)); // (THPS3's)
    assert.ok((array[1] as Struct).hasFlag("CreatedAtStart")); // (THPS3's)
    assert.deepEqual((array[2] as Struct).get("Position"), vec(10, 20, -30)); // (a network game sees it: THUGPRO's)
    const back = array[3] as Struct;
    assert.ok(!back.hasFlag("CreatedAtStart") && !back.hasFlag("AbsentInNetGames")); // (made present: THUGPRO's)
});

test("TP-18: added rails as our rail nodes, Links by name, a missing cluster left out with TrickObject", () => {
    const names = new Map<number, string>();
    const converted = [
        new Struct([
            [n("Name"), n("Banner")],
            [n("Class"), n("LevelGeometry")],
        ]),
    ];
    const rail = (name: string, cluster: string | null, links: string[]) => ({
        name,
        pos: [1, 2, 3],
        angles: [0, 0, 0],
        terrain: "TERRAIN_GRINDMETAL",
        flags: ["CreatedAtStart", "TrickObject"],
        cluster,
        links,
    });
    const netOnly: string[] = [];
    const report = appendRails(converted, names, [rail("A", "Banner", ["B"]), rail("B", "Wire", [])], netOnly);
    assert.match(report, /2 rails THUGPRO added \(1 without their cluster/);
    // (round PHYS6: THPS3 had none of them - network games only, made there by the setup script)
    assert.deepEqual(netOnly, ["A", "B"]);
    const [a, b] = [converted[1]!, converted[2]!];
    assert.deepEqual(a.get("Links"), [2]);
    assert.deepEqual(a.get("Cluster"), n("Banner"));
    assert.ok(a.hasFlag("TrickObject"));
    assert.equal(b.get("Cluster"), undefined);
    assert.ok(!b.hasFlag("TrickObject") && !b.hasFlag("CreatedAtStart") && !a.hasFlag("CreatedAtStart"));
    assert.deepEqual(b.get("Pos"), vec(1, 2, 3));
    assert.throws(() => appendRails(converted, names, [rail("C", null, ["Nowhere"])]));
    assert.equal(appendRails(converted, names, []), "");
});

test("TP-18: a cluster THUGPRO added goes with its rails, THPS3's own stays (round PHYS7)", () => {
    const names = new Map<number, string>();
    const geometry = (name: string) =>
        new Struct([
            [n("Name"), n(name)],
            [n("Class"), n("LevelGeometry")],
            [null, n("CreatedAtStart")],
        ]);
    const converted = [geometry("Banner"), geometry("foun_wire")];
    const rail = (name: string, cluster: string) => ({
        name,
        pos: [1, 2, 3],
        angles: [0, 0, 0],
        terrain: "TERRAIN_GRINDCABLE",
        flags: ["CreatedAtStart", "TrickObject"],
        cluster,
        links: [],
    });
    const netOnly: string[] = [];
    const added = new Set([qb.checksum("foun_wire")]);
    const rails = [rail("W0", "foun_wire"), rail("W1", "foun_wire"), rail("B0", "Banner")];
    const report = appendRails(converted, names, rails, netOnly, added);
    assert.deepEqual(netOnly, ["W0", "W1", "B0", "foun_wire"]);
    assert.ok(!converted[1]!.hasFlag("CreatedAtStart")); // (THUGPRO's mesh: network games only)
    assert.equal(converted[1]!.get("Class")?.toString(), n("LevelGeometry").toString());
    assert.ok(converted[0]!.hasFlag("CreatedAtStart")); // (THPS3's banner)
    assert.match(report, /1 cluster THUGPRO added with them \(foun_wire\)/);
});

test("TP-18: the network-game rails made by the setup script (round PHYS6)", () => {
    const [text, setup] = netRailsScript("foun", ["A", "B"], "script foun_setup {\n    SpawnScript X \n}\n");
    assert.equal(
        text,
        "script foun_TP18_NetRails {\n    if InNetGame {\n        Create name=A \n        Create name=B \n    } \n}\n",
    );
    assert.equal(setup, "script foun_setup {\n    SpawnScript X \n    foun_TP18_NetRails \n}\n");
    assert.deepEqual(netRailsScript("foun", ["A"], null)[1], "script foun_setup {\n    foun_TP18_NetRails \n}\n");
    assert.deepEqual(netRailsScript("foun", [], null), ["", null]);
});

test("TP-19: collision edits - an object's collision dropped, faces taken out by their corners and turning", () => {
    const sector = (checksum: number): thps3.Sector => ({
        checksum,
        materialBase: 0,
        positions: [
            [0, 0, 0],
            [1, 0, 0],
            [0, 1, 0],
        ],
        uvs: [],
        uvSets: 0,
        // (the same triangle both ways round, then the first again from another corner)
        triangles: [
            [0, 0, 1, 2],
            [0, 0, 2, 1],
            [0, 1, 2, 0],
        ],
        binmesh: null,
        faceFlags: [0, 0, 0],
    });
    const materials = [{ ns: null } as unknown as thps3.RwMaterial];
    const counts = { dropped: 0, faces: 0, missing: 0 };
    const edits = new Map([
        [1, { drop: true }],
        [
            2,
            {
                remove: [
                    [
                        [1, 0, 0],
                        [0, 1, 0],
                        [0, 0, 0],
                    ],
                    [
                        [5, 5, 5],
                        [0, 1, 0],
                        [0, 0, 0],
                    ],
                ],
            },
        ],
    ]);
    const out = collisionObjects([sector(1), sector(2), sector(3)], materials, new Set(), edits, counts);
    assert.deepEqual(
        out.objects.map((o) => [o.checksum, o.faces.length]),
        [
            [2, 2],
            [3, 3],
        ],
    );
    // (the first face with those corners in that turning went - (0 1 2); the other way round stayed)
    assert.deepEqual(
        out.objects[0]!.faces.map((f) => f.slice(2)),
        [
            [0, 2, 1],
            [1, 2, 0],
        ],
    );
    assert.deepEqual(counts, { dropped: 1, faces: 1, missing: 1, backs: 0 });
});

test("TP-19: the back of a two-sided surface stays - its reverse twin stays and no copy of it does (round ONESIDED)", () => {
    // a curtain: one triangle both ways round; THUGPRO's edit removes its back
    const sector: thps3.Sector = {
        checksum: 4,
        materialBase: 0,
        positions: [
            [0, 0, 0],
            [1, 0, 0],
            [0, 1, 0],
            [5, 0, 0],
            [6, 0, 0],
            [5, 1, 0],
        ],
        uvs: [],
        uvSets: 0,
        triangles: [
            [0, 0, 1, 2],
            [0, 0, 2, 1],
            [0, 3, 4, 5],
            [0, 3, 5, 4],
        ],
        binmesh: null,
        faceFlags: [0, 0, 0, 0],
    };
    const materials = [{ ns: null } as unknown as thps3.RwMaterial];
    const counts = { dropped: 0, faces: 0, missing: 0, backs: 0 };
    const edits = new Map([
        [
            4,
            {
                remove: [
                    // the first curtain's back: kept (its front stays)
                    [
                        [0, 0, 0],
                        [0, 1, 0],
                        [1, 0, 0],
                    ],
                    // both sides of the second: removed (no twin stays)
                    [
                        [5, 0, 0],
                        [6, 0, 0],
                        [5, 1, 0],
                    ],
                    [
                        [5, 0, 0],
                        [5, 1, 0],
                        [6, 0, 0],
                    ],
                ],
            },
        ],
    ]);
    const out = collisionObjects([sector], materials, new Set(), edits, counts);
    assert.deepEqual(
        out.objects[0]!.faces.map((f) => f.slice(2)),
        [
            [0, 1, 2],
            [0, 2, 1],
        ],
    );
    assert.deepEqual(counts, { dropped: 0, faces: 2, missing: 0, backs: 1 });
});

test("THUGPRO's node edits found against THPS3's array (nodeEdits)", () => {
    const at = (name: string, cls: string, pos: number[], extra: qb.Entry[] = []): Struct =>
        new Struct([[n("Position"), vec(...pos)], [n("Name"), n(name)], [n("Class"), n(cls)], ...extra]);
    const own: QbValue[] = [
        at("Ped", "Pedestrian", [0, 0, 0]),
        at(
            "Rail",
            "RailNode",
            [5, 0, 0],
            [
                [null, n("CreatedAtStart")],
                [n("TerrainType"), n("TERRAIN_WOOD")],
            ],
        ),
        at("Light", "EnvironmentObject", [7, 0, 0], [[null, n("CreatedAtStart")]]),
        at("Gone", "EnvironmentObject", [9, 0, 0]),
        at("Named", "EnvironmentObject", [11, 0, 0]),
        at("OldName", "Restart", [13, 0, 0]),
    ];
    const theirs: QbValue[] = [
        at("Ped", "Pedestrian", [0, 0, 10]),
        at(
            "Rail",
            "RailNode",
            [5, 0, 0],
            [
                [null, n("AbsentInNetGames")],
                [n("TerrainType"), n("TERRAIN_METALSMOOTH")],
            ],
        ),
        at("Light", "GenericNode", [7, 0, 0]),
        at("NewName", "Restart", [13, 0, 0]),
        at(
            "Added",
            "RailNode",
            [1, 1, 1],
            [
                [n("Links"), [5]],
                [n("Cluster"), n("Wire")],
                [null, n("TrickObject")],
            ],
        ),
        at("Added2", "RailNode", [2, 2, 2]),
    ];
    const names = new Map<number, string>();
    for (const t of [
        ...["Ped", "Rail", "Light", "Gone", "Named", "OldName", "NewName", "Added", "Added2", "Wire"],
        ...["Pedestrian", "RailNode", "EnvironmentObject", "GenericNode", "Restart"],
        ...["TERRAIN_WOOD", "TERRAIN_METALSMOOTH"],
    ])
        names.set(qb.checksum(t), t);
    const uses = new Map([[qb.checksum("Named"), 2]]); // (its own Name and a script)
    const edits = nodeEdits(own, names, theirs, names, uses);
    assert.deepEqual(Object.keys(edits.moved), ["Ped"]);
    assert.deepEqual(edits.moved.Ped!.pos, [0, 0, -10]); // (THUGPRO's Position, z negated: THUG2's world)
    assert.deepEqual(edits.flags, { Rail: { add: ["AbsentInNetGames"], remove: ["CreatedAtStart"] } });
    assert.deepEqual(edits.terrain, { Rail: "TERRAIN_METALSMOOTH" });
    assert.deepEqual(edits.renamed, { OldName: "NewName" });
    assert.deepEqual(edits.removed, ["Gone"]); // (Named: a script uses it)
    assert.deepEqual(
        edits.rails.map((r) => [r.name, r.links, r.cluster, r.flags]),
        [
            ["Added", ["Added2"], "Wire", ["TrickObject"]],
            ["Added2", [], null, []],
        ],
    );
    assert.ok(edits.notes.some((x) => /Light: class environmentobject -> genericnode/.test(x)));
    assert.ok(edits.notes.some((x) => /removed Named: used by a script/.test(x)));
});

test("PC-THPS3-15: a solid moving sector's collision - every face, flags 0 (clumps have none), its material's terrain", () => {
    const sector = (checksum: number): thps3.Sector => ({
        checksum,
        materialBase: 0,
        positions: [
            [-5, 0, -5],
            [5, 0, -5],
            [0, 10, 5],
        ],
        uvs: [],
        uvSets: 0,
        triangles: [
            [1, 0, 1, 2],
            [1, 0, 2, 1],
        ],
        binmesh: null,
    });
    const materials = [{ ns: null }, { ns: { terrain: 7 } }] as unknown as thps3.RwMaterial[];
    const out = solidCollision([sector(1), sector(2), sector(3)], materials, new Set([2, 3]), new Set([3]));
    assert.deepEqual(
        out.map((o) => o.checksum),
        [2],
    );
    assert.deepEqual(out[0]!.faces, [
        [0, 7, 0, 1, 2],
        [0, 7, 0, 2, 1],
    ]);
    assert.deepEqual(out[0]!.bbox, [-5, 0, -5, 1, 5, 10, 5, 1]);
    assert.deepEqual(solidCollision([sector(1)], materials, new Set(), new Set()), []);
});

test("an environment-mapped pass (uv flag 0x80) as THUG2's env pass, not a uv scroll; a plain uv wibble kept", () => {
    const material = (uvFlags: number, uvWibble: number[]): thps3.RwMaterial => ({
        rwColor: [255, 255, 255, 255],
        texture: null,
        ns: {
            id: 1,
            passCount: 1,
            flags: 0x18,
            terrain: 0,
            colors: [[127, 127, 127, 255]],
            blend: 0x8,
            fixedAlpha: 20,
            texture: { name: "Foun_CG_QP_Reflect_01.png", mask: "", filter: 6, uAddress: 1, vAddress: 1 },
            uvFlags,
            uvWibble,
        },
    });
    const textures = new Set([textureChecksum("Foun_CG_QP_Reflect_01.png")]);
    const reflect = toThug2Material(5, material(0x81, [1, 0, 1, 1, 0, 0, 1, 1]), textures).passes[0]!;
    assert.equal(reflect.flags & thug2Scene.PASS_ENVIRONMENT, thug2Scene.PASS_ENVIRONMENT);
    assert.equal(reflect.flags & thug2Scene.PASS_UV_WIBBLE, 0);
    assert.equal(reflect.uvWibble, undefined);
    assert.deepEqual(reflect.envmapTiling, [3, 3]);
    const scroll = toThug2Material(6, material(0x01, [0, -0.5, 0, 0, 0, 0, 0, 0]), textures).passes[0]!;
    assert.equal(scroll.flags & thug2Scene.PASS_ENVIRONMENT, 0);
    assert.equal(scroll.flags & thug2Scene.PASS_UV_WIBBLE, thug2Scene.PASS_UV_WIBBLE);
    assert.deepEqual(scroll.uvWibble, [0, -0.5, 0, 0, 0, 0, 0, 0]);
    // (round T3LOOK) a sway: THPS3's (velocity, amplitude, phase, frequency) as THUG2's (velocity, frequency in radians a
    // second, amplitude, phase in radians) - Airport's palm leaves, 0.03 / 0.01 of the texture at 0.1 cycles a second
    const palm = toThug2Material(7, material(0x01, [0, 0, 0.03, 0.01, 0.5, 0, 0.1, 0.1]), textures).passes[0]!;
    const w = palm.uvWibble!;
    assert.deepEqual([w[0], w[1], w[4], w[5], w[7]], [0, 0, 0.03, 0.01, 0]);
    assert.ok(Math.abs(w[2]! - 0.2 * Math.PI) < 1e-12 && Math.abs(w[3]! - 0.2 * Math.PI) < 1e-12);
    assert.ok(Math.abs(w[6]! - 0.1 * Math.PI) < 1e-12);
    // (and the same offsets as THPS3's formula over time)
    for (const t of [0, 0.7, 3.25]) {
        const thps3U = 0.03 * Math.sin(((0.5 + t) * 360 * 0.1 * Math.PI) / 180);
        assert.ok(Math.abs(w[4]! * Math.sin(w[2]! * t + w[6]!) - thps3U) < 1e-12);
    }
    // (an atomic's material - a skin, a level's object: THPS3 never wibbles one - none)
    const shorts = toThug2Material(8, material(0x01, [1, 1, 1, 1, 25, 0, 1, 1]), textures, true).passes[0]!;
    assert.equal(shorts.flags & thug2Scene.PASS_UV_WIBBLE, 0);
    assert.equal(shorts.uvWibble, undefined);
});

test("an atomic's material (a skin, a vehicle, a game object): MAT_TRANSPARENT / MAT_DECAL are the world sectors' - its blend alone", () => {
    const material = (flags: number, blend: number): thps3.RwMaterial => ({
        rwColor: [200, 200, 200, 255],
        texture: null,
        ns: {
            id: 0xfa0,
            passCount: 1,
            flags,
            terrain: 0,
            colors: [[200, 200, 200, 255]],
            blend,
            fixedAlpha: 0,
            texture: { name: "CS_NH_hawk_face.png", mask: "", filter: 2, uAddress: 1, vAddress: 0 },
            uvFlags: 0,
        },
    });
    const textures = new Set([textureChecksum("CS_NH_hawk_face.png")]);
    // Hawk's face: flags 0x18, blend 0 - opaque, depth written, with the opaque meshes
    const face = toThug2Material(1, material(0x18, 0), textures, true);
    assert.equal(face.drawOrder, 0);
    assert.equal(face.passes[0]!.flags & (thug2Scene.PASS_DECAL | thug2Scene.PASS_TRANSPARENT), 0);
    // a blended logo (blend 0x44): transparent by its blend, no decal
    const logo = toThug2Material(2, material(0x18, 0x44), textures, true);
    assert.equal(logo.drawOrder, 1500);
    assert.equal(logo.passes[0]!.flags & thug2Scene.PASS_DECAL, 0);
    assert.equal(logo.passes[0]!.flags & thug2Scene.PASS_TRANSPARENT, thug2Scene.PASS_TRANSPARENT);
    // the world's sectors keep both flags
    const sticker = toThug2Material(3, material(0x18, 0), textures);
    assert.equal(sticker.drawOrder, 1500);
    assert.equal(sticker.passes[0]!.flags & thug2Scene.PASS_DECAL, thug2Scene.PASS_DECAL);
});

// z-fighting gates (thug2-level-converter-core/level_port/zfight_gate.ts): each level as the converter wrote and resolved it, at most
// what it was when the gate was set (2026-10-25, C:\Games\THUG2-4) - skipped
// where there is no such conversion (THUG2_ZFIGHT_GAME: the game folder, default the main install).
zfightGates("thps3", {
    foun: 324, // measured 99
});

test("career start state: THPS3's own CreatedAtStart where THUGPRO's edits differ, only for nodes career scripts name", () => {
    const names = new Map<number, string>();
    for (const t of ["UNBOARDED_01", "BOARDED_01", "DISHSTART_02", "InvisoBox01", "CreatedAtStart", "Links"])
        names.set(qb.checksum(t), t);
    const env = (name: string, created: boolean): Struct =>
        new Struct([
            [n("Name"), n(name)],
            [n("Class"), n("EnvironmentObject")],
            ...(created ? ([[null, n("CreatedAtStart")]] as qb.Entry[]) : []),
        ]);
    const geo = (name: string, created: boolean, links?: number[]): Struct =>
        new Struct([
            [n("Name"), n(name)],
            [n("Class"), n("LevelGeometry")],
            ...(created ? ([[null, n("CreatedAtStart")]] as qb.Entry[]) : []),
            ...(links ? ([[n("Links"), links]] as qb.Entry[]) : []),
        ]);
    // THPS3: the boarded house there, the open one made by the goal's script; TP-14 took DISHSTART_02's flag away
    const own: QbValue[] = [
        env("BOARDED_01", true),
        env("UNBOARDED_01", false),
        env("DISHSTART_02", true),
        env("InvisoBox01", true),
    ];
    const edited: QbValue[] = [own[0]!, own[1]!, env("DISHSTART_02", false), env("InvisoBox01", false)];
    // free skate: TP-41's edits made UNBOARDED_01 at the start (convertNodeArray's CreatedAtStart)
    const converted = [
        geo("BOARDED_01", true),
        geo("UNBOARDED_01", true, [0]),
        geo("DISHSTART_02", false),
        geo("InvisoBox01", false),
    ];
    const refs = { names: new Set<number>(), prefixes: ["boarded_", "unboarded_", "dishstart_"] };
    const out = careerStartNodes(own, edited, converted, names, () => false, refs);
    assert.deepEqual(out.changed, ["UNBOARDED_01 -CreatedAtStart", "DISHSTART_02 +CreatedAtStart"]);
    assert.deepEqual(out.unreferenced, ["InvisoBox01"]); // (no career script names it: free skate's kept)
    assert.equal(out.nodes[0]!.hasFlag("CreatedAtStart"), false);
    assert.deepEqual(out.nodes[0]!.get("Links"), [n("BOARDED_01")]); // (Links by name in a career node)
    assert.equal(out.nodes[1]!.hasFlag("CreatedAtStart"), true);
    // a sector the career's own start scripts make stays CreatedAtStart
    const made = careerStartNodes(own, edited, converted, names, (k) => k === qb.checksum("UNBOARDED_01"), refs);
    assert.deepEqual(made.changed, ["DISHSTART_02 +CreatedAtStart"]);
});

test("Create of an object node by name: made once (CREATE_ONCE); prefix= and other nodes as they were", () => {
    const word = (t: string): scriptPort.Tok => scriptPort.nameTok(qb.checksum(t), 0);
    const eq = (): scriptPort.Tok => new scriptPort.Tok(0x07, Buffer.alloc(0), 0);
    const rw = createOnceRewrite(new Set([qb.checksum("TRG_Ped_Bucket_Director")])).get(qb.checksum("Create"))!;
    const ped = rw([word("Create"), word("name"), eq(), word("TRG_Ped_Bucket_Director")])!;
    assert.equal(ped[0]!.name(), qb.checksum(CREATE_ONCE));
    assert.equal(ped[3]!.name(), qb.checksum("TRG_Ped_Bucket_Director"));
    const geometry = [word("Create"), word("name"), eq(), word("GenDoor01_Open")];
    assert.equal(rw(geometry), geometry);
    const prefix = [word("Create"), word("prefix"), eq(), word("TRG_Ped")];
    assert.equal(rw(prefix), prefix);
    assert.doesNotMatch(CREATE_ONCE_SCRIPT, /\bNOT\b/);
    assert.match(CREATE_ONCE_SCRIPT, /if ! IsAlive name=<name> \{\n {8}Create name=<name>/);
});

test("THPS3's own blend codes 0..16 read as THPS3.exe sets them (0x004F4420); the others as the PS2 register (round LEFTOUT34B)", () => {
    assert.deepEqual(blendMode(4), [5, false]); // ONE / INVSRCALPHA: Canada's clouds, translucent (were opaque)
    assert.deepEqual(blendMode(9), [1, false]);
    assert.deepEqual(blendMode(13), [7, false]);
    assert.deepEqual(blendMode(0), [0, false]);
    assert.deepEqual(blendMode(0x44), [5, false]); // (above 16: the PS2's (Cs - Cd) As + Cd)
    assert.deepEqual(blendMode(0x48), [1, false]);
    assert.deepEqual(blendMode(12), [5, false]);
    assert.notDeepEqual(blendMode(12, 0x23), [5, false]); // (SRCALPHA / SRCALPHA: no THUG2 mode, the PS2 reading)
});

test("free skate keeps the career's commands; PauseSkaters / UnPauseSkaters pause the run clock too (round LEFTOUT34B)", () => {
    for (const m of ["PauseSkaters", "UnPauseSkaters", "PlaySkaterCamAnim", "LaunchPanelMessage", "MakeSkaterGoto"])
        assert.ok(FREE_SKATE_KEPT.includes(m), m);
    const toks = [scriptPort.nameTok(qb.checksum("PauseSkaters"), 0)];
    const out = PAUSE_REWRITES.get(qb.checksum("PauseSkaters"))!(toks);
    assert.deepEqual(
        out.map((t) => t.name()),
        [qb.checksum("PauseSkaters"), qb.checksum("clock")],
    );
});

test("THPS3's kill commands are kept as THUG2's of the names, in free skate and the career (round WATERKILL)", () => {
    for (const m of ["KillSkater", "SK3_KillSkater", "SK3_KillSkater_Water"]) assert.ok(FREE_SKATE_KEPT.includes(m), m);
});

test("MakeSkaterGoto to a state given by a parameter is kept, outside a restart's script (round T3COMP)", () => {
    const goto = scriptPort.nameTok(qb.checksum("MakeSkaterGoto"), 0);
    const param = [
        new scriptPort.Tok(0x2d, Buffer.alloc(0), 0),
        scriptPort.nameTok(qb.checksum("CompSkaterWaitStart"), 0),
    ];
    const restart = qb.checksum("TRG_Restart_Script");
    const wait = qb.checksum("Comp_Wait_RunStart");
    let current = wait;
    const rewrite = skaterGotoRewrite(new Set(), new Set([restart]), () => current);
    const toks = [goto, ...param];
    // (THPS3's Comp_Wait_RunStart: the skater held at the start until X)
    assert.equal(rewrite(toks), toks);
    current = restart;
    assert.equal(rewrite(toks), null);
    // (a literal state: core's rule as before)
    current = wait;
    const literal = [goto, scriptPort.nameTok(qb.checksum("SkaterJudgedAnims_Idle"), 0)];
    assert.deepEqual(rewrite(literal), literal);
});

// (round BATCH10) what THUGPRO's node edits are judged by: a sector collides unless all its faces are THPS3's
// non-collidable (0x10); a model only when the port makes the skater meet it - every THPS3 vehicle (round T3LA; its box
// since round T3CARS) and
// PC-THPS3-15's props (the bucket, a GameObject) - Skater Island's SI_ParticlesOff draws a box, collided with by nothing.
test("levelCollides: sectors with a collidable face, every vehicle, the solid props", () => {
    const sector = (name: string, faceFlags?: number[]): thps3.Sector =>
        ({ checksum: qb.checksum(name), faceFlags }) as unknown as thps3.Sector;
    const names = new Map(["Vehicle", "GameObject"].map((c) => [qb.checksum(c), c]));
    const node = (name: string, cls: string): Struct =>
        new Struct([
            [n("Name"), n(name)],
            [n("Class"), n(cls)],
        ]);
    const collides = levelCollides(
        { sectors: [sector("Floor", [0x10, 0]), sector("Glass", [0x10, 0x10]), sector("Plain")] },
        [node("Police_Car", "Vehicle"), node("Train", "Vehicle"), node("Crate", "GameObject")],
        names,
        [qb.checksum("Bucket")],
    );
    assert.equal(collides(qb.checksum("Floor")), true);
    assert.equal(collides(qb.checksum("Glass")), false);
    assert.equal(collides(qb.checksum("Plain")), true);
    assert.equal(collides(qb.checksum("Police_Car")), true);
    assert.equal(collides(qb.checksum("Train")), true);
    assert.equal(collides(qb.checksum("Crate")), false);
    assert.equal(collides(qb.checksum("Bucket")), true);
    assert.equal(collides(qb.checksum("SI_ParticlesOff")), false);
});

test("waypoints keep THPS3's SpawnObjScript for its own walkers (its cars too); a THUG2 stand-in's path keeps it off (rounds SHPPED, T3CARS)", () => {
    // (the class names the node arrays name - nodes.classOf reads them through the names)
    const names = new Map(["Waypoint", "GameObject", "Pedestrian", "Vehicle"].map((c) => [qb.checksum(c), c]));
    const wp = (name: string, script: string | null, links: number[] = []): Struct =>
        new Struct([
            [n("Name"), n(name)],
            [n("Class"), n("Waypoint")],
            ...(script !== null ? [[n("SpawnObjScript"), n(script)] as qb.Entry] : []),
            ...(links.length ? [[n("Links"), links] as qb.Entry] : []),
        ]);
    const converted = [
        // (0-1: a path nothing links to - a script starts its object along it, as Cruise Ship's flying ped)
        wp("FlyPath01", null, [1]),
        wp("FlyPath02", "Splash"),
        // (2-3: a game object's path)
        new Struct([
            [n("Name"), n("Prop")],
            [n("Class"), n("GameObject")],
            [n("Links"), [3]],
        ]),
        wp("PropPath", "BreakWall"),
        // (4-5: a THUG2 ped AI stand-in's path)
        new Struct([
            [n("Name"), n("Walker")],
            [n("Class"), n("Pedestrian")],
            [n("TriggerScript"), n(PED_WALK)],
            [n("Links"), [5]],
        ]),
        wp("PedPath", "RampSettings"),
        // (6-7: a THPS3 car - its own model and scripts since round T3CARS: its path's spawn script runs)
        new Struct([
            [n("Name"), n("Car")],
            [n("Class"), n("Vehicle")],
            [n("Type"), n("Car")],
            [n("TriggerScript"), n("TRG_CarScript")],
            [n("Links"), [7]],
        ]),
        wp("CarPath", "RespawnCar"),
    ];
    const plan = planWaypointSpawns(converted, names, () => true);
    assert.equal(plan.kept, 3);
    assert.equal(plan.standIn, 1);
    assert.deepEqual([...plan.drop], [converted[5]]);
    assert.deepEqual(
        plan.roots.map(([s, c]) => [s, c]),
        [
            [qb.checksum("Splash"), scriptPort.OBJECT],
            [qb.checksum("BreakWall"), scriptPort.OBJECT],
            [qb.checksum("RespawnCar"), scriptPort.VEHICLE],
        ],
    );
});

test("a skin's texture is keyed as THUG2 finds a skin's texture by name (round T3CAS4)", () => {
    // TextureSet::find_texture tries the CRC of the name's .png times 2, 3, 4, 6, 12, 8, 24
    const crc = qb.checksum("cs_nh_shirt.png");
    const key = levels.skinTextureChecksum("CS_NH_shirt.png");
    assert.ok([2, 3, 4, 6, 12, 8, 24].some((k) => Math.imul(k, crc) >>> 0 === key));
    assert.equal(levels.skinTextureChecksum("CS_NH_shirt"), key); // (find_texture adds a missing .png)
    assert.equal(levels.skinTextureChecksum(""), 0);
    // a skin's material names its texture by the same key
    const known = new Set([key]);
    const m = { texture: { name: "CS_NH_shirt.png" } } as unknown as thps3.RwMaterial;
    const out = levels.toThug2Material(1, m, known, true, levels.skinTextureChecksum);
    assert.equal(out.passes[0]!.texture, key);
});

test("round PHYS9: a sector's RenderWare collision tree read as THPS3 reads it, and written with the collision's faces", () => {
    // two leaves split on x at 1 / 0.5: leaf 0 the triangle 1, leaf 1 the triangle 0 and 2 (2 not in the collision)
    const plugin = Buffer.alloc(8 + 16 + 8 + 12);
    plugin.writeUInt32LE(2, 0);
    plugin.writeUInt32LE(3, 4);
    plugin.writeUInt32LE((0 << 16) | (1 << 8) | 1, 8);
    plugin.writeUInt32LE((0 << 16) | 1, 12);
    plugin.writeFloatLE(1, 16);
    plugin.writeFloatLE(0.5, 20);
    plugin.writeUInt32LE((1 << 16) | 0, 24);
    plugin.writeUInt32LE((2 << 16) | 1, 28);
    for (const [i, t] of [1, 0, 2].entries()) plugin.writeUInt32LE(t, 32 + 4 * i);
    const tree = thps3.readCollTree(plugin, 0, plugin.length, "test");
    assert.deepEqual(tree.nodes, [
        { axis: 0, leftKind: 1, rightKind: 1, left: 0, right: 1, leftValue: 1, rightValue: 0.5 },
    ]);
    assert.deepEqual(tree.leaves, [
        { start: 0, count: 1 },
        { start: 1, count: 2 },
    ]);
    assert.deepEqual(tree.triangles, [1, 0, 2]);
    const sector = {
        checksum: 0x1234,
        triangles: [
            [0, 0, 1, 2],
            [0, 1, 2, 3],
            [0, 2, 3, 4],
        ],
        collTree: tree,
    } as unknown as thps3.Sector;
    // (the collision's faces in another order, the third left out)
    const col = {
        objects: [
            {
                checksum: 0x1234,
                faces: [
                    [0, 0, 1, 2, 3],
                    [0, 0, 0, 1, 2],
                ],
            },
        ],
        pad: 0,
    } as unknown as Parameters<typeof levels.collisionTrees>[1];
    const out = levels.collisionTrees([sector], col);
    assert.equal(out.objects, 1);
    assert.equal(out.unmatched, 1);
    const d = out.data;
    assert.deepEqual([d.readUInt32LE(0), d.readUInt32LE(4)], [1, 1]);
    assert.deepEqual(
        [0, 1, 2, 3, 4].map((k) => d.readUInt32LE(8 + 4 * k)),
        [0x1234, 2, 1, 2, 2],
    );
    const leaves = 28 + 16;
    assert.deepEqual(
        [0, 1, 2, 3].map((k) => d.readUInt16LE(leaves + 2 * k)),
        [0, 1, 1, 1],
    );
    assert.deepEqual([d.readUInt16LE(leaves + 8), d.readUInt16LE(leaves + 10)], [0, 1]);
    assert.equal(d.length, leaves + 12);
});

// (round T3CHEATS4) A level's lock in THPS3's level select: its master_level_list entry's unlock_flag - the career's
// open flag for a career level (careerFlagRenames), its own name for a secret level -, special_flag and secret_level.
test("sourceLock: the unlock flag, renamed for a career level, special flag and secret level kept", () => {
    const names = new Map(
        ["LEVEL_UNLOCKED_SHIP", "SPECIAL_HAS_SEEN_SHIP", "LEVEL_UNLOCKED_WAREHOUSE"].map((n) => [qb.checksum(n), n]),
    );
    const entry = (...entries: [string | null, QbValue][]): Struct =>
        new Struct(entries.map(([k, v]) => [k === null ? null : new Name(qb.checksum(k)), v]));
    const ship = entry(
        ["unlock_flag", new Name(qb.checksum("LEVEL_UNLOCKED_SHIP"))],
        ["special_flag", new Name(qb.checksum("SPECIAL_HAS_SEEN_SHIP"))],
    );
    assert.deepEqual(levels.sourceLock(ship, names, { LEVEL_UNLOCKED_SHIP: "ported_career_open_shp" }), {
        career: "thps3",
        flag: "ported_career_open_shp",
        special_flag: "SPECIAL_HAS_SEEN_SHIP",
    });
    const ware = entry(
        ["unlock_flag", new Name(qb.checksum("LEVEL_UNLOCKED_WAREHOUSE"))],
        [null, new Name(qb.checksum("secret_level"))],
    );
    assert.deepEqual(levels.sourceLock(ware, names, {}), {
        career: "thps3",
        flag: "LEVEL_UNLOCKED_WAREHOUSE",
        secret: true,
    });
    assert.equal(levels.sourceLock(entry(["level_name", "Foundry"]), names, {}), null);
});

// (round T3NODES) THPS3's GenericNodes of every Type are brought whole - its network game modes' nodes (Control Zone's
// ZONE / ZONE_KEY with Zone_Multiplier, capture the flag's CTF_1 / CTF_2 bases) beside King of the Hill's crowns
test("inertNodes: every GenericNode kept whole by convertNodes, its fields as THPS3 has them", async () => {
    const nodes = await import("thug2-level-converter-core/level_port/nodes.ts");
    const n = (t: string): Name => new Name(qb.checksum(t));
    const names = new Map<number, string>();
    for (const t of [
        "GenericNode",
        "Restart",
        "ZONE",
        "CTF_1",
        "Crown",
        "Zone_Multiplier",
        "Player1",
        "CreatedAtStart",
    ])
        names.set(qb.checksum(t), t);
    const generic = (name: string, type: string, extra: qb.Entry[] = []): Struct =>
        new Struct([
            [n("Position"), new Vector("vector", [1, 2, 3])],
            [n("Name"), n(name)],
            [n("Class"), n("GenericNode")],
            [n("Type"), n(type)],
            [null, n("CreatedAtStart")],
            ...extra,
        ]);
    const array: QbValue[] = [
        new Struct([
            [n("Name"), n("Start")],
            [n("Class"), n("Restart")],
            [n("Type"), n("Player1")],
        ]),
        generic("TRG_CONTROL_ZONE1", "ZONE", [[n("Zone_Multiplier"), 2]]),
        generic("TRG_CTF_TEAM1", "CTF_1"),
        generic("TRG_Crown01", "Crown"),
    ];
    // (round REACH6: a class THPS3's CreateFromNodeIndex has no branch for - Canada's snowmobile - brought whole too; the
    // converter's own placeholder of a left-out node and a class THPS3 makes something of - a GameObject - are not)
    for (const t of ["Vehicle_Misc", "LeftOut", "GameObject", "TriggerScript"]) names.set(qb.checksum(t), t);
    array.push(
        new Struct([
            [n("Position"), new Vector("vector", [4, 5, 6])],
            [n("Name"), n("TRG_Snowmobile")],
            [n("Class"), n("Vehicle_Misc")],
            [null, n("CreatedAtStart")],
            [n("TriggerScript"), n("SnowmobileScript")],
            [n("Links"), [0]],
        ]),
        new Struct([[n("Class"), n("LeftOut")]]),
        new Struct([
            [n("Name"), n("TRG_Object")],
            [n("Class"), n("GameObject")],
        ]),
    );
    const kept = levels.inertNodes(array, names);
    assert.equal(kept.length, 4);
    const [out] = nodes.convertNodes(array, names, null, [], kept, new Set(), false);
    assert.equal(out.length, 5);
    assert.equal(out[1]!.get("Zone_Multiplier"), 2);
    assert.ok(out.slice(1).every((s) => s.hasFlag("CreatedAtStart")));
    assert.equal((out[4]!.get("TriggerScript") as Name).value, qb.checksum("SnowmobileScript"));
    assert.deepEqual(out[4]!.get("Links"), [0]);
    // (without them only the crown: core's GENERIC_TYPES)
    assert.equal(nodes.convertNodes(array, names, null, [], [], new Set(), false)[0].length, 2);
});

test("the start: THPS3's first restart that lists Player1 in its restart_types, not by its Type (round T3TUT)", () => {
    const names = new Map(["Restart", "Player1"].map((w) => [qb.checksum(w), w] as const));
    // (THPS3's tutorials: the first Type Player1 restart has no restart_types; TRG_MainRestart is the start)
    const array: QbValue[] = [
        new Struct([
            [n("Name"), n("TRG_Restart_Start")],
            [n("Class"), n("Restart")],
            [n("Type"), n("Player1")],
        ]),
        new Struct([
            [n("Name"), n("TRG_MainRestart")],
            [n("Class"), n("Restart")],
            [n("Type"), n("Player1")],
            [n("restart_types"), [n("Player1")]],
        ]),
    ];
    assert.deepEqual(levels.startRestart(array, names)?.get("Name"), n("TRG_MainRestart"));
    // (none lists it: the first restart of any kind - THPS3's "trying Generic")
    assert.deepEqual(levels.startRestart(array.slice(0, 1), names)?.get("Name"), n("TRG_Restart_Start"));
    assert.equal(levels.startRestart([], names), null);
});

// (round T3INTRO2) a compiled script file: `script <name> ... endscript`; names 0x16 + checksum, `=` 0x07, line ends 0x01
const scriptFile = (scripts: [string, string[][]][]): Buffer => {
    const w = (text: string): Buffer => {
        if (text === "=") return Buffer.from([0x07]);
        const b = Buffer.alloc(5);
        b[0] = 0x16;
        b.writeUInt32LE(qb.checksum(text), 1);
        return b;
    };
    return Buffer.concat([
        ...scripts.flatMap(([name, lines]) => [
            Buffer.from([0x23]),
            w(name),
            Buffer.from([0x01]),
            ...lines.flatMap((l) => [...l.map(w), Buffer.from([0x01])]),
            Buffer.from([0x24, 0x01]),
        ]),
        Buffer.from([0x00]),
    ]);
};

test("an intro translation's files: every file its roots reach, through calls and parameters (T3INTRO2)", () => {
    const goals = new scriptPort.Source(
        scriptFile([
            ["StartRunScript", [["ClearScoreGoals"], ["CompIntroSequence", "SICompParams"]]],
            ["EndRunScript", [["SetScoreGoal", "GoalScript", "=", "Got_HighScore"]]],
            ["Got_HighScore", [["PlaySound", "goaldone"]]],
        ]),
        "goal_scripts.qb",
    );
    const comp = new scriptPort.Source(
        scriptFile([
            ["CompIntroSequence", [["CompIntroSequence2"]]],
            ["CompIntroSequence2", [["Judges_Start"]]],
        ]),
        "comp_scripts.qb",
    );
    const judges = new scriptPort.Source(scriptFile([["Judges_Start", [["wait"]]]]), "judges.qb");
    const other = new scriptPort.Source(scriptFile([["Unreached", [["wait"]]]]), "other.qb");
    const sources = [goals, comp, judges, other];
    assert.deepEqual(levels.introFiles(sources, [qb.checksum("StartRunScript")]), [
        "comp_scripts.qb",
        "goal_scripts.qb",
        "judges.qb",
    ]);
    assert.deepEqual(levels.introFiles(sources, [qb.checksum("EndRunScript")]), ["goal_scripts.qb"]);
});

test("a level's source career level: its load script's CareerStartLevel, the constant's number (T3INTRO2)", () => {
    const global = (name: string, value: number): Buffer => {
        const b = Buffer.alloc(12);
        b[0] = 0x16;
        b.writeUInt32LE(qb.checksum(name), 1);
        b[5] = 0x07;
        b[6] = 0x17;
        b.writeInt32LE(value, 7);
        b[11] = 0x01;
        return b;
    };
    const scripts = scriptFile([
        ["Load_Foun", [["CareerStartLevel", "level", "=", "LevelNum_Foundry"], ["LoadTerrain"]]],
        ["Load_Foo", [["LoadTerrain"]]],
    ]);
    const data = Buffer.concat([global("LevelNum_Foundry", 1), scripts]);
    const q = new qb.QbFile(data, "levels.qb");
    assert.equal(levels.sourceCareerLevel(q, "Foun"), 1);
    assert.equal(levels.sourceCareerLevel(q, "Foo"), null);
});
