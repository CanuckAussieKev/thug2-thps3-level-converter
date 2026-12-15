// NOT ORIGINAL (round SAVEIMPORT) - THPS3's save imported into the ported career: the struct buffer read back, the
// container, the bit mappings (synthetic saves - no user data in the repo). With THPS3_SAVE_TEST=<main.opt>;<THPS3
// install> set, the player's own save is read too (skipped otherwise).

import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as path from "node:path";
import { test } from "node:test";
import {
    importSave,
    readSave,
    SaveConstants,
    type SaveImport,
} from "thug2-level-converter-core/level_port/career_save.ts";
import { checksum, QbFile } from "thug2-level-converter-core/level_port/qb.ts";
import {
    SaveFormatError,
    type SaveStruct,
    type SaveValue,
    writeStruct,
} from "thug2-level-converter-core/level_port/save_buffer.ts";
import { type FlagGoal, type PortedLevel, readCareer } from "./thps3_career.ts";
import { CAS_FOLDER, casFiles, SAVE_FILE, saveImport } from "./thps3_save.ts";

const C = checksum;
const int = (v: number): SaveValue => ({ t: "int", v });
const name = (v: string): SaveValue => ({ t: "name", v: C(v) });
const words = (w: number[]): SaveValue => ({ t: "array", kind: 1, v: w.map(int) });
const struct = (s: SaveStruct): SaveValue => ({ t: "struct", v: s });

const SPEC: SaveImport = {
    game: "THPS3",
    path: "main.opt",
    container: "name_header",
    names: ["DisplayName"],
    career: "skater",
    level_words: 2,
    shared_flags_from: 100,
    global_flags: [
        { bit: 11, flag: "ported_career_open_can" },
        { bit: 100, flag: "LEVEL_UNLOCKED_WAREHOUSE" },
        { bit: 12, flag: "ported_career_open_rio" },
    ],
    goal_bits: [
        { level: 1, bit: 0, goal: "foun_classic_goal_HighScore" },
        { level: 1, bit: 5, goal: "foun_classic_goal_SecretTape" },
        { level: 3, bit: 2, goal: "rio_classic_goal_Competition", medal: 1 },
        { level: 3, bit: 1, goal: "rio_classic_goal_Competition", medal: 2 },
        { level: 3, bit: 0, goal: "rio_classic_goal_Competition", medal: 3 },
    ],
    level_flag_bits: [{ level: 2, bit: 51, flag: "can_stat_point_5" }],
    source: "test",
};

function skater(goal: number[], level: number[], global: number[], air: number): SaveValue {
    return struct([
        [
            C("Career"),
            struct([
                [C("GoalFlags"), words(goal)],
                [C("LevelFlags"), words(level)],
                [C("GlobalFlags"), words(global)],
            ]),
        ],
        [
            C("info"),
            struct([
                [C("air"), int(air)],
                [C("points_available"), int(1)],
                [C("trick_mapping"), struct([])],
            ]),
        ],
    ]);
}
function thps3Save(): Uint8Array {
    const goals = new Array<number>(32).fill(0);
    goals[2] = 1 << 5; // Foundry: the tape
    goals[6] = 0x3; // Rio: bronze and silver
    const levels = new Array<number>(32).fill(0);
    levels[5] = 1 << (51 - 32);
    const top: SaveStruct = [
        [C("DisplayName"), { t: "string", v: "x" }],
        [C("hawk"), skater(new Array(32).fill(0), new Array(32).fill(0), [0, 0, 0, 1 << 4, 0, 0, 0, 0], 3)],
        [C("burnquist"), skater(goals, levels, [1 << 11, 0, 0, 0, 0, 0, 0, 0], 7)],
        [C("CurrentSkater"), name("burnquist")],
    ];
    return Buffer.concat([Buffer.from("Options and Pros\0", "latin1"), writeStruct(top, [C("DisplayName")])]);
}
const CAREER = {
    goals: ["foun_classic_goal_HighScore", "foun_classic_goal_SecretTape", "rio_classic_goal_Competition"],
    stat_names: ["air"],
    stat_floor: 5,
};

test("THPS3: the current skater's career, the shared flags the first skater's", () => {
    const i = importSave(SPEC, thps3Save(), CAREER);
    assert.deepEqual(
        [...i.won],
        [
            ["foun_classic_goal_SecretTape", 0],
            ["rio_classic_goal_Competition", 2],
        ],
    );
    assert.deepEqual(i.flags, ["ported_career_open_can", "LEVEL_UNLOCKED_WAREHOUSE", "can_stat_point_5"]);
    assert.deepEqual(i.stats, { air: 7, points_available: 1 });
    assert.deepEqual(i.params, {});
    assert.equal(i.bindings, 2);
});

test("THPS3: a stat below the career's floor is raised to it", () => {
    const save = thps3Save();
    const i = importSave({ ...SPEC }, save, { ...CAREER, stat_floor: 8 });
    assert.equal(i.stats.air, 8);
});

test("THPS3: a file without its title is refused", () => {
    assert.throws(() => readSave(SPEC, Uint8Array.from([1, 2, 3])), SaveFormatError);
});

// (the player's own save, when the test is told where - never written: read only)
const own = process.env.THPS3_SAVE_TEST?.split(";");
test("THPS3: the player's own save", { skip: own === undefined ? "THPS3_SAVE_TEST not set" : false }, () => {
    const [save, install] = own as [string, string];
    const dir = path.join(install, "Data", "Scripts");
    const qbs: QbFile[] = [];
    for (const f of fs.readdirSync(dir).filter((f) => /\.qb$/i.test(f)))
        try {
            qbs.push(new QbFile(fs.readFileSync(path.join(dir, f)), f));
        } catch {}
    const career = readCareer(qbs);
    const ported = new Map<string, PortedLevel>();
    const all: string[] = [];
    for (const l of career.levels) {
        const level = l.loadScript.toLowerCase().replace(/^load_/, "");
        const flags: FlagGoal[] = ["TrickSpot", "Scripted1", "Scripted2", "Scripted3"];
        ported.set(l.loadScript.toLowerCase(), {
            level,
            loadScript: l.loadScript,
            goals: { skate: [], tape: "tape", flags, statPoints: l.competition ? [] : ["1", "2", "3", "4", "5"] },
        });
    }
    const spec = saveImport(new SaveConstants(qbs), career, ported, save);
    assert.equal(spec.names.length, 166, "compress.qb's 166 short names");
    for (const g of spec.goal_bits ?? []) all.push(g.goal);
    const i = importSave(spec, fs.readFileSync(save), { goals: all, stat_names: ["air"], stat_floor: 5 });
    assert.ok(i.skater !== null);
    assert.ok(i.won.size > 0 || i.flags.length > 0, "something to import");
    console.log(`own save: ${i.won.size} goals won, flags ${i.flags.join(" ")}, stats ${JSON.stringify(i.stats)}`);
});

// (round T3LOAD) THPS3's saved created skaters: beside OptionsAndPros, the custom skater, version 1, its Career's words
test("casFiles: THPS3's saved skaters' folder and format facts", () => {
    const spec = casFiles("C:/THPS3/Data/Settings/Cas", { int: (n: string) => (n === "GOAL_DECK" ? 9 : 0) });
    assert.equal(spec.path, "C:/THPS3/Data/Settings/Cas");
    assert.equal(spec.pattern, "*.cas");
    assert.equal(spec.skater, "custom");
    assert.equal(spec.version, 1);
    assert.deepEqual([spec.goal_words, spec.level_flag_words, spec.global_words], [32, 32, 8]);
    assert.deepEqual(CAS_FOLDER.slice(0, 2), SAVE_FILE.slice(0, 2));
    // (round T3LOAD2) DeckFlags: deck 0 at first, a level's bit with its GOAL_DECK level flag
    assert.deepEqual(spec.deck_flags, { start: 1, level_flag: 9 });
    assert.equal(spec.select_load, false, "THPS3's skater select had no Load Skater");
});
