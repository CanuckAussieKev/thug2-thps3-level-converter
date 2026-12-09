// NOT ORIGINAL - tests of the career's copy of THPS3's scripts (thps3_career_scripts.ts): the goal-flag scripts, the
// GetGoal rewrite and THPS3's object variables as tags.

import assert from "node:assert/strict";
import { test } from "node:test";
import * as qb from "thug2-level-converter-core/level_port/qb.ts";
import * as scriptPort from "thug2-level-converter-core/level_port/script_port.ts";
import * as cs from "./thps3_career_scripts.ts";

const word = (text: string): scriptPort.Tok => scriptPort.nameTok(qb.checksum(text), 0);
const eq = (): scriptPort.Tok => new scriptPort.Tok(0x07, Buffer.alloc(0), 0);
const int = (v: number): scriptPort.Tok => {
    const b = Buffer.alloc(4);
    b.writeInt32LE(v, 0);
    return new scriptPort.Tok(0x17, b, 0);
};

test("the Got_ scripts set the classic goals' flags", () => {
    const ns = cs.careerScriptsNs("foun", ["TrickSpot", "Scripted2"]);
    assert.ok(ns.includes("script Got_TrickSpot"));
    assert.ok(ns.includes("GoalManager_SetGoalFlag name=foun_classic_goal_TrickSpot got_1 1"));
    assert.ok(ns.includes("GoalManager_SetGoalFlag name=foun_classic_goal_Scripted2 got_1 1"));
    assert.ok(!ns.includes("foun_classic_goal_Scripted1"));
});

test("GetGoal becomes HasWonGoal, or never true without the goal", () => {
    const rw = cs.careerRewrites("can", new Set(["can_classic_goal_Skate"]));
    const getGoal = rw.get(qb.checksum("GetGoal"))!;
    const won = getGoal([word("GetGoal"), word("Goal"), eq(), word("GOAL_SKATE")]);
    assert.ok(won !== null);
    assert.equal(won[0]!.name(), qb.checksum("GoalManager_HasWonGoal"));
    assert.equal(getGoal([word("GetGoal"), word("Goal"), eq(), word("GOAL_TAPE")]), null);
});

test("object variables as tags", () => {
    const vars = new cs.CareerVars(() => "x");
    const rw = vars.rewrites();
    const set = rw.get(qb.checksum("Obj_VarSet"))!([
        word("Obj_VarSet"),
        word("var"),
        eq(),
        int(0),
        word("value"),
        eq(),
        int(0),
    ])!;
    assert.equal(set[0]!.name(), qb.checksum("thps3_career_var_set_0"));
    const test5 = rw.get(qb.checksum("Obj_VarEQ"))!([
        word("Obj_VarEQ"),
        word("var"),
        eq(),
        int(0),
        word("value"),
        eq(),
        int(5),
    ])!;
    assert.deepEqual(
        test5.map((t) => t.name()),
        [qb.checksum("GetSingleTag"), qb.checksum("thps3_var_0_5")],
    );
    rw.get(qb.checksum("Obj_VarGT"))!([word("Obj_VarGT"), word("var"), eq(), int(0), word("value"), eq(), int(5)]);
    const ns = vars.helpersNs();
    assert.ok(ns.includes("script thps3_career_var_set_0 {"));
    assert.ok(ns.includes("script thps3_career_var_inc_0 {"));
    assert.ok(ns.includes("SetTags thps3_var_0_gt_5=1"));
    // (a counter stops at one more than the largest value tested: 5, and > 5 -> 6 -> top 7)
    assert.ok(ns.includes("value = 7"));
});

// (compiled statements: names 0x16 + checksum, `=` 0x07, end of line 0x01)
const code = (...lines: string[][]): Buffer =>
    Buffer.concat(
        lines.flatMap((line) => [
            ...line.map((w) => {
                if (w === "=") return Buffer.from([0x07]);
                const b = Buffer.alloc(5);
                b[0] = 0x16;
                b.writeUInt32LE(qb.checksum(w), 1);
                return b;
            }),
            Buffer.from([0x01]),
        ]),
    );

test("goal peds: a ped's own script reaching a Got_ script through handlers, calls and the peds it creates", () => {
    // (Canada's bully: its script sets the handler that calls Got_Scripted1; a ped creating it; one only asking for it)
    const scripts = new Map<number, Buffer>([
        [qb.checksum("BullyScript"), code(["Obj_SetException", "Ex", "=", "EX_DUMP", "Scr", "=", "Finished"])],
        [qb.checksum("Finished"), code(["Got_Scripted1"])],
        [qb.checksum("MakerScript"), code(["Create", "Name", "=", "Bully"])],
        [qb.checksum("AskerScript"), code(["IsAlive", "Name", "=", "Bully"])],
        [qb.checksum("WalkerScript"), code(["Obj_FollowPathLinked"])],
    ]);
    const peds = new Map(
        [
            ["Bully", "BullyScript"],
            ["Maker", "MakerScript"],
            ["Asker", "AskerScript"],
            ["Walker", "WalkerScript"],
        ].map(([p, s]) => [qb.checksum(p!), qb.checksum(s!)]),
    );
    assert.deepEqual(cs.goalPeds(scripts, peds).sort(), [qb.checksum("Bully"), qb.checksum("Maker")].sort());
});

test("ped animations: every name after Anim = up to the next key, through the scripts run", () => {
    const scripts = new Map<number, Buffer>([
        [qb.checksum("A"), code(["Obj_CycleAnim", "Anim", "=", "StuckPull", "NumCycles", "=", "x"], ["B"])],
        [qb.checksum("B"), code(["Obj_PlayAnim", "Anim", "=", "Punch", "push"])],
    ]);
    assert.deepEqual(
        [...cs.pedAnims(scripts, [qb.checksum("A")])].sort(),
        ["StuckPull", "Punch", "push"].map(qb.checksum).sort(),
    );
});

test("an animation the peds' sets haven't leaves its statement out", () => {
    const rw = cs.animRewrites(new Set([qb.checksum("Cower")]));
    const play = rw.get(qb.checksum("Obj_PlayAnim"))!;
    assert.ok(play([word("Obj_PlayAnim"), word("Anim"), eq(), word("Cower")]) !== null);
    assert.equal(play([word("Obj_PlayAnim"), word("Anim"), eq(), word("Idle1")]), null);
});

test("the gap trick watch loops (NeverScript's while: a `begin` would be a name)", () => {
    const ns = cs.careerScriptsNs("foun", []);
    assert.ok(ns.includes("    while {"));
    assert.ok(!/^\s*begin\s*$/m.test(ns));
});

test("link gaps: a statement ending a gap without a GapID", () => {
    const name = (text: string): Buffer => Buffer.concat([Buffer.from([0x16]), u32(qb.checksum(text))]);
    const u32 = (v: number): Buffer => {
        const b = Buffer.alloc(4);
        b.writeUInt32LE(v >>> 0, 0);
        return b;
    };
    const nl = Buffer.from([0x01]);
    const end = Buffer.from([0x00]);
    const byLink = Buffer.concat([nl, name("EndGap"), name("Text"), nl, end]);
    const byId = Buffer.concat([nl, name("EndGap"), name("GapID"), name("OverPipe01"), nl, name("EndGap"), nl, end]);
    const started = Buffer.concat([nl, name("StartGap"), nl, end]);
    const ends = cs.linkGapEnds(
        new Map([
            [1, byLink],
            [2, byId],
            [3, started],
        ]),
    );
    assert.deepEqual([...ends].sort(), [1, 2]);
});
