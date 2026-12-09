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
