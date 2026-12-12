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
                if (w === "<") return Buffer.from([0x2d]); // (a parameter: `<name>`)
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

test("ped animations named by a parameter: the values calls and the structures they name give it", () => {
    // (sk3_pedscripts: ImpressPed_Startup GrommetParams -> ImpressPed_Waiting: Obj_CycleAnim Anim = <Idle2>)
    const scripts = new Map<number, Buffer>([
        [qb.checksum("A"), code(["Startup", "GrommetParams"], ["Waiting", "Idle3", "=", "Wave"])],
        [qb.checksum("Startup"), code(["Waiting"])],
        [
            qb.checksum("Waiting"),
            code(["Obj_CycleAnim", "Anim", "=", "<", "Idle2"], ["Obj_PlayAnim", "Anim", "=", "<", "Idle3"]),
        ],
    ]);
    const globals = new Map<number, qb.QbValue>([
        [
            qb.checksum("GrommetParams"),
            new qb.Struct([
                [new qb.Name(qb.checksum("Idle2")), new qb.Name(qb.checksum("GrommetIdle"))],
                [new qb.Name(qb.checksum("Walk")), new qb.Name(qb.checksum("NotPlayed"))],
            ]),
        ],
        [
            qb.checksum("ChickParams"),
            new qb.Struct([[new qb.Name(qb.checksum("Idle2")), new qb.Name(qb.checksum("Unnamed"))]]),
        ],
    ]);
    // (the parameters' own names are no animations; ChickParams isn't named by the scripts run)
    assert.deepEqual(
        [...cs.pedAnims(scripts, [qb.checksum("A")], globals)].sort(),
        ["GrommetIdle", "Wave"].map(qb.checksum).sort(),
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

const str = (text: string): scriptPort.Tok => new scriptPort.Tok(0x1b, Buffer.from(`${text}\0`, "latin1"), 0);
const strings = (toks: scriptPort.Tok[]): string[] =>
    toks.filter((t) => t.t === 0x1b).map((t) => t.p.toString("latin1").replace(/\0+$/, ""));

test("a gap trick's text: every THUG2 trick whose name contains it, case aside (THPS3's CheckGapTricks)", () => {
    assert.deepEqual(cs.gapTrickNames("50-50", ["BS 50-50", "FS 50-50", "5-0", "Nosegrind"]), [
        "50-50",
        "BS 50-50",
        "FS 50-50",
    ]);
    assert.deepEqual(cs.gapTrickNames("heelflip", ["Heelflip", "Varial Heelflip"]), [
        "heelflip",
        "Heelflip",
        "Varial Heelflip",
    ]);
    const rw = cs.careerRewrites("foun", new Set(), new Map(), null, ["BS 50-50", "FS 50-50"]);
    const out = rw.get(qb.checksum("StartGapTrick"))!([
        word("StartGapTrick"),
        word("tricktext"),
        eq(),
        str("50-50"),
        word("GapScript"),
        eq(),
        word("Got_TrickSpot"),
    ])!;
    assert.equal(out[0]!.name(), qb.checksum(cs.START_GAP_TRICK));
    assert.deepEqual(strings(out), ["50-50", "50-50", "BS 50-50", "FS 50-50"]);
    assert.ok(out.some((t) => t.name() === qb.checksum("tricktexts")));
});

test("THUG2's trick names: Name= texts, not files", () => {
    const tok = (b: Buffer[]): Buffer => Buffer.concat(b);
    const nameIs = (text: string, local: boolean): Buffer => {
        const len = Buffer.alloc(4);
        len.writeUInt32LE(text.length + 1, 0);
        const crc = Buffer.alloc(4);
        crc.writeUInt32LE(qb.checksum("Name"), 0);
        return tok([Buffer.from([0x16]), crc, Buffer.from([0x07, local ? 0x1c : 0x1b]), len, Buffer.from(`${text}\0`)]);
    };
    const data = tok([
        nameIs("BS 50-50", true),
        nameIs("anims\\x\\Init_FiftyFifty.ska", false),
        nameIs("Melon", false),
    ]);
    assert.deepEqual(cs.thug2TrickNames([data]), ["BS 50-50", "Melon"]);
});

test("messages: THPS3's panel / local messages as create_panel_message; an icon-only one left out", () => {
    const rw = cs.messageRewrite(new Set([qb.checksum("panel_message_goalcomplete")]));
    const out = rw([
        word("LaunchPanelMessage"),
        str("1 of 5 Valves Un-Jammed"),
        word("properties"),
        eq(),
        word("panel_message_goal"),
    ])!;
    assert.equal(out[0]!.name(), qb.checksum(cs.CREATE_PANEL_MESSAGE));
    assert.deepEqual(strings(out), ["1 of 5 Valves Un-Jammed"]);
    assert.equal(out.at(-1)!.name(), qb.checksum("panel_message_goal"));
    const done = rw([word("LaunchLocalMessage"), str("You've found an axe!"), word("panel_message_goalcomplete")])!;
    assert.equal(done.at(-1)!.name(), qb.checksum("panel_message_goalcomplete"));
    assert.equal(
        rw([word("LaunchLocalMessage"), word("id"), eq(), word("A01"), str("@"), word("panel_message_PickUp")]),
        null,
    );
});

test('cut scene cameras: Name="Cam_x" as a name, the camera recorded', () => {
    const cameras = new Set<string>();
    const rw = cs.cameraRewrites(cameras);
    const out = rw.get(qb.checksum("PlaySkaterCamAnim"))!([
        word("PlaySkaterCamAnim"),
        word("skater"),
        eq(),
        int(0),
        word("Name"),
        eq(),
        str("Cam_Soaker_Crane"),
    ])!;
    assert.equal(out.at(-1)!.name(), qb.checksum("Cam_Soaker_Crane"));
    assert.deepEqual([...cameras], ["Cam_Soaker_Crane"]);
});

test("the made NeverScript says not as ! (NOT would be a name - a call of a script NOT)", () => {
    const text = cs.careerScriptsNs("foun", ["TrickSpot", "Scripted1"]);
    assert.doesNotMatch(text, /\bNOT\b/);
    assert.match(text, /if ! IsInBail/);
});

test("goal peds: followed through the create-once rewrite and through the objects the peds' scripts tell", () => {
    // (Suburbia's Thin Man: his script creates the axe man with thps3_create_once; Canada's grommets: their script
    // sends the counter object its exception, whose handler calls Got_Scripted2)
    const scripts = new Map<number, Buffer>([
        [qb.checksum("ThinScript"), code([cs.CREATE_ONCE_NAME, "Name", "=", "Axe"])],
        [qb.checksum("AxeScript"), code(["Got_Scripted1"])],
        [qb.checksum("GromScript"), code(["SendException", "EX_IMPRESSED", "Name", "=", "Counter"])],
        [qb.checksum("CounterScript"), code(["Obj_SetException", "Ex", "=", "EX_IMPRESSED", "Scr", "=", "Count"])],
        [qb.checksum("Count"), code(["Got_Scripted2"])],
    ]);
    const peds = new Map(
        [
            ["Thin", "ThinScript"],
            ["Axe", "AxeScript"],
            ["Grom", "GromScript"],
        ].map(([p, s]) => [qb.checksum(p!), qb.checksum(s!)]),
    );
    const objects = new Map([[qb.checksum("Counter"), qb.checksum("CounterScript")]]);
    assert.deepEqual(cs.goalPeds(scripts, peds, objects).sort(), ["Thin", "Axe", "Grom"].map(qb.checksum).sort());
});

test("CareerLevelIs is decided for the level the career copy is for", () => {
    const name = (text: string): Buffer => {
        const b = Buffer.alloc(5);
        b[0] = 0x16;
        b.writeUInt32LE(qb.checksum(text), 1);
        return b;
    };
    const ifLine = (level: string): Buffer =>
        Buffer.concat([Buffer.from([0x25]), name("CareerLevelIs"), name(level), Buffer.from([0x01])]);
    const data = Buffer.concat([
        Buffer.from([0x01]),
        ifLine("LevelNum_Canada"),
        ifLine("LevelNum_Rio"),
        Buffer.from([0x00]),
    ]);
    const edited = cs.careerEdit(data, "LevelNum_Canada");
    assert.equal(edited.readUInt32LE(3), qb.checksum(scriptPort.ALWAYS));
    assert.equal(edited.readUInt32LE(3 + 12), qb.checksum(scriptPort.NEVER));
    // (no level: left as it is)
    assert.ok(cs.careerEdit(data).equals(data));
    assert.ok(cs.namesCareerLevel(data));
});
