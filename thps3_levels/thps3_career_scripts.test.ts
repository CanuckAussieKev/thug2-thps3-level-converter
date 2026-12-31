// NOT ORIGINAL - tests of the career's copy of THPS3's scripts (thps3_career_scripts.ts): the goal-flag scripts, the
// GetGoal rewrite and THPS3's object variables as tags.

import assert from "node:assert/strict";
import { test } from "node:test";
import * as qb from "thug2-level-converter-core/level_port/qb.ts";
import * as scriptPort from "thug2-level-converter-core/level_port/script_port.ts";
import { Float } from "thug2-level-converter-core/lib/numbers.ts";
import * as cs from "./thps3_career_scripts.ts";

const word = (text: string): scriptPort.Tok => scriptPort.nameTok(qb.checksum(text), 0);
const eq = (): scriptPort.Tok => new scriptPort.Tok(0x07, Buffer.alloc(0), 0);
const int = (v: number): scriptPort.Tok => {
    const b = Buffer.alloc(4);
    b.writeInt32LE(v, 0);
    return new scriptPort.Tok(0x17, b, 0);
};

test("THPS3's own Got_ scripts run: the career's text has no stand-ins for them (D-146)", () => {
    const ns = cs.careerScriptsNs("foun", ["TrickSpot", "Scripted2"]);
    assert.ok(!ns.includes("script Got_TrickSpot"));
    assert.ok(!ns.includes("GoalManager_SetGoalFlag"));
    assert.ok(!cs.CAREER_PROVIDED.includes(qb.checksum("Got_TrickSpot")));
});

test("THPS3's goal commands: SetGoal / JustGotGoal / SetScoreGoal over the career's records (D-146)", () => {
    const rw = cs.careerRewrites("foun", new Set(["foun_classic_goal_HighScore", "foun_classic_goal_Skate"]));
    const setGoal = rw.get(qb.checksum("SetGoal"))!;
    const set = setGoal([word("SetGoal"), word("goal"), eq(), word("GOAL_SKATE")])!;
    assert.deepEqual(
        set.map((t) => t.name()),
        [qb.checksum(cs.SET_GOAL_WON), qb.checksum("name"), null, qb.checksum("foun_classic_goal_Skate")],
    );
    // (a goal the level hasn't: left out)
    assert.equal(setGoal([word("SetGoal"), word("goal"), eq(), word("GOAL_TAPE")]), null);
    const just = rw.get(qb.checksum("JustGotGoal"))!([word("JustGotGoal"), word("goal"), eq(), word("GOAL_SKATE")])!;
    assert.equal(just[0]!.name(), qb.checksum(cs.JUST_GOT_GOAL));
    const score = rw.get(qb.checksum("SetScoreGoal"))!([
        word("SetScoreGoal"),
        word("Score"),
        eq(),
        int(10000),
        word("GoalScript"),
        eq(),
        word("Got_HighScore"),
        word("goal"),
        eq(),
        word("GOAL_HIGHSCORE"),
    ])!;
    assert.deepEqual(
        score.map((t) => t.name()),
        [
            qb.checksum(cs.SET_SCORE_GOAL),
            qb.checksum("Score"),
            null,
            null,
            qb.checksum("GoalScript"),
            null,
            qb.checksum("Got_HighScore"),
            qb.checksum("name"),
            null,
            qb.checksum("foun_classic_goal_HighScore"),
        ],
    );
    const clear = rw.get(qb.checksum("ClearScoreGoals"))!([word("ClearScoreGoals")])!;
    assert.equal(clear[0]!.name(), qb.checksum(cs.CLEAR_SCORE_GOALS));
});

test("GetGoal becomes HasWonGoal, or never true without the goal", () => {
    const rw = cs.careerRewrites("can", new Set(["can_classic_goal_Skate"]));
    const getGoal = rw.get(qb.checksum("GetGoal"))!;
    const won = getGoal([word("GetGoal"), word("Goal"), eq(), word("GOAL_SKATE")]);
    assert.ok(won !== null);
    assert.equal(won[0]!.name(), qb.checksum("GoalManager_HasWonGoal"));
    assert.equal(getGoal([word("GetGoal"), word("Goal"), eq(), word("GOAL_TAPE")]), null);
});

test("ResetLevelGoals' writes: UnSetGoal unbeats the career's goal, the kept level bits are the career's flags (T3CHEATS2)", () => {
    const flags = new Map([[qb.checksum("GOAL_DECK"), "can_deck"]]);
    const rw = cs.careerRewrites("can", new Set(["can_classic_goal_Skate"]), new Map(), null, [], flags);
    const unset = rw.get(qb.checksum("UnSetGoal"))!;
    const out = unset([word("UnSetGoal"), word("goal"), eq(), word("GOAL_SKATE")])!;
    assert.deepEqual(
        out.map((t) => t.name()),
        [qb.checksum(cs.UNSET_GOAL), qb.checksum("name"), undefined, qb.checksum("can_classic_goal_Skate")].map(
            (v) => v ?? null,
        ),
    );
    assert.equal(unset([word("UnSetGoal"), word("goal"), eq(), word("GOAL_TAPE")]), null);
    const flag = rw.get(qb.checksum("UnSetFlag"))!;
    const deck = flag([word("UnSetFlag"), word("flag"), eq(), word("GOAL_DECK")])!;
    assert.equal(deck[0]!.name(), qb.checksum("PortedCareer_UnSetFlag"));
    assert.equal(deck[3]!.name(), qb.checksum("can_deck"));
    // (round REACH-T3GOALS: any other level bit is the career's level flag of that number, not THUG2's own career's)
    const own = flag([word("UnSetFlag"), word("flag"), eq(), word("LEVEL_FLAG_X")])!;
    assert.equal(own[0]!.name(), qb.checksum("PortedCareer_UnSetLevelFlag"));
    assert.equal(own[3]!.name(), qb.checksum("LEVEL_FLAG_X"));
    const just = rw.get(qb.checksum("JustGotFlag"))!([word("JustGotFlag"), word("flag"), eq(), word("GOAL_DECK")])!;
    assert.equal(just[0]!.name(), qb.checksum(cs.JUST_GOT_FLAG));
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

// (THUG2's compiled argument random: 0x2F, the count, a u16 weight and a u32 offset per branch - each offset from the
// end of its own field; a branch ends in a jump 0x2E + i32)
const name5 = (w: string): Buffer => {
    const b = Buffer.alloc(5);
    b[0] = 0x16;
    b.writeUInt32LE(qb.checksum(w), 1);
    return b;
};
const random2 = (a: string, b: string): Buffer => {
    const head = Buffer.alloc(17);
    head[0] = 0x2f;
    head.writeUInt32LE(2, 1);
    head.writeUInt16LE(1, 5);
    head.writeUInt16LE(1, 7);
    head.writeUInt32LE(4, 9); // (branch 0 right after the token: 17 - (1 + 8 + 0 + 4))
    head.writeUInt32LE(10, 13); // (branch 1 after branch 0's name and jump: 27 - (1 + 8 + 4 + 4))
    const jump = Buffer.from([0x2e, 5, 0, 0, 0]);
    return Buffer.concat([head, name5(a), jump, name5(b)]);
};

test("ped animations: each Anim = value through the scripts run - a name or a random's choices, not the flags after", () => {
    const scripts = new Map<number, Buffer>([
        [qb.checksum("A"), code(["Obj_CycleAnim", "Anim", "=", "StuckPull", "NumCycles", "=", "x"], ["B"], ["C"])],
        [qb.checksum("B"), code(["Obj_PlayAnim", "Anim", "=", "GunRun", "Cycle"])],
        [
            qb.checksum("C"),
            Buffer.concat([
                name5("Obj_PlayAnim"),
                name5("Anim"),
                Buffer.from([0x07]),
                random2("Punch", "push"),
                name5("NoRestart"),
                Buffer.from([0x01]),
            ]),
        ],
    ]);
    assert.deepEqual(
        [...cs.pedAnims(scripts, [qb.checksum("A")])].sort(),
        ["StuckPull", "GunRun", "Punch", "push"].map(qb.checksum).sort(),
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
    // (round T3PEDS: a flag after the animation is no animation - Airport's pickpockets' `Anim = GunRun Cycle`)
    assert.ok(play([word("Obj_PlayAnim"), word("Anim"), eq(), word("Cower"), word("Cycle")]) !== null);
    // (a parameter: its values are the scripts' - pedAnims loads them -, not its own name)
    const param = new scriptPort.Tok(0x2d, Buffer.alloc(0), 0);
    assert.ok(play([word("Obj_PlayAnim"), word("Anim"), eq(), param, word("Rotate"), word("Cycle")]) !== null);
    // (a random: its choices, each checked)
    const at = (t: scriptPort.Tok, i: number): scriptPort.Tok => new scriptPort.Tok(t.t, t.p, i, t.targets);
    const rnd = (b: string): scriptPort.Tok[] => [
        at(word("Obj_PlayAnim"), 0),
        at(word("Anim"), 1),
        at(eq(), 2),
        new scriptPort.Tok(0x2f, Buffer.alloc(12), 3, [4, 6]),
        at(word("Cower"), 4),
        new scriptPort.Tok(0x2e, Buffer.alloc(4), 5, [7]),
        at(word(b), 6),
        at(word("Cycle"), 7),
    ];
    assert.ok(play(rnd("Cower")) !== null);
    assert.equal(play(rnd("Idle1")), null);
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

// (round GOALFLOW) THPS3's styles: goal_scripts.qb's panel_message_goal as THPS3 has it (cut short) and a held one
const v2 = (x: number, y: number): qb.Vector => new qb.Vector("pair", [x, y]);
const key = (entries: [string, qb.QbValue][]): qb.Struct =>
    new qb.Struct(entries.map(([k, v]) => [new qb.Name(qb.checksum(k)), v]));
const styleNames = new Map(
    ["panel_message_goal", "panel_message_XtoContinue", "message_prop_default", "blue_props"].map(
        (n): [number, string] => [qb.checksum(n), n],
    ),
);
const styleGlobals = new Map<number, qb.QbValue>([
    [
        qb.checksum("message_prop_default"),
        key([
            ["font", "small.fnt"],
            [
                "key_points",
                [
                    key([
                        ["pos", v2(320, 224)],
                        ["alpha", 0],
                        ["time", 0],
                    ]),
                    key([
                        ["alpha", 128],
                        ["time", 1],
                    ]),
                ],
            ],
        ]),
    ],
    // (a style built on another: its fields under its own)
    [
        qb.checksum("blue_props"),
        new qb.Struct([
            [null, new qb.Name(qb.checksum("message_prop_default"))],
            [new qb.Name(qb.checksum("font")), "title.fnt"],
        ]),
    ],
    [
        qb.checksum("panel_message_goal"),
        key([
            ["font", "title.fnt"],
            [
                "colors",
                [
                    new qb.Struct([
                        [null, new qb.Vector("vector", [128, 128, 128])],
                        [new qb.Name(qb.checksum("alpha")), 70],
                    ]),
                ],
            ],
            [
                "key_points",
                [
                    key([
                        ["pos", v2(320, 200)],
                        ["alpha", 0],
                        ["scale", 0.3],
                        ["time", 0],
                    ]),
                    key([
                        ["pos", v2(320, 212)],
                        ["alpha", 130],
                        ["scale", new Float(1.01)],
                        ["time", new Float(0.4)],
                    ]),
                    key([["time", 1.8]]),
                    key([
                        ["pos", v2(320, 222)],
                        ["alpha", 0],
                        ["scale", 0.25],
                        ["time", 2.2],
                    ]),
                ],
            ],
        ]),
    ],
    [
        qb.checksum("panel_message_XtoContinue"),
        key([
            ["font", "small.fnt"],
            [
                "key_points",
                [
                    key([
                        ["pos", v2(330, 410)],
                        ["alpha", 0],
                        ["time", 0],
                    ]),
                    key([
                        ["alpha", 128],
                        ["time", 0.2],
                    ]),
                    key([["time", 1000000000]]),
                    key([
                        ["alpha", 0],
                        ["time", 7],
                    ]),
                ],
            ],
        ]),
    ],
]);

// (the value after `key =` in a rewritten statement)
const argValue = (toks: scriptPort.Tok[], key: string): scriptPort.Tok | undefined =>
    toks[toks.findIndex((t, k) => t.name() === qb.checksum(key) && toks[k + 1]?.t === 0x07) + 2];

test("messages: THPS3's panel / local messages as THPS3's text box in its style and font; icons too", () => {
    const styles = new cs.MessageStyles(styleGlobals, (n) => styleNames.get(n) ?? "");
    const rw = cs.messageRewrite(styles);
    const out = rw([
        word("LaunchPanelMessage"),
        str("1 of 5 Valves Un-Jammed"),
        word("properties"),
        eq(),
        word("panel_message_goal"),
    ])!;
    assert.equal(out[0]!.name(), qb.checksum(cs.PANEL_MESSAGE));
    assert.deepEqual(strings(out), ["1 of 5 Valves Un-Jammed", "thps3_font_title"]);
    assert.equal(out.at(-1)!.name(), qb.checksum("thps3_style_panel_message_goal"));
    // (round T3COMP: THPS3's own font - title.fnt -, its style's box; a style without dims: the default style's)
    assert.equal(argValue(out, "font_face")!.name(), qb.checksum("thps3_font_title"));
    assert.equal(argValue(out, "dims")!.t, 0x1f);
    assert.deepEqual([argValue(out, "dims")!.p.readFloatLE(0), argValue(out, "dims")!.p.readFloatLE(4)], [320, 112]);
    // (no id: the style's slot)
    assert.equal(argValue(out, "id")!.name(), qb.checksum("thps3_message_panel_message_goal"));
    // (no style: THPS3's default, message_prop_default)
    const plain = rw([word("LaunchPanelMessage"), str("1 of 5 Pumpkins Squashed")])!;
    assert.equal(plain.at(-1)!.name(), qb.checksum("thps3_style_message_prop_default"));
    assert.equal(argValue(plain, "id")!.name(), qb.checksum("thps3_message_message_prop_default"));
    assert.equal(argValue(plain, "font_face")!.name(), qb.checksum("thps3_font_small"));
    const blue = rw([word("LaunchLocalMessage"), str("Blue"), word("blue_props")])!;
    assert.equal(argValue(blue, "font_face")!.name(), qb.checksum("thps3_font_title"));
    // (an id-less local message: THPS3's one local slot, id 0)
    assert.equal(argValue(blue, "id")!.name(), qb.checksum(cs.LOCAL_SLOT));
    // (a text the script was given - UnlockNormalLvl's <S_Name> - is passed on, not taken for the style)
    const named = rw([
        word("LaunchLocalMessage"),
        word("id"),
        eq(),
        word("complete"),
        new scriptPort.Tok(0x2d, Buffer.alloc(0), 0),
        word("S_Name"),
        word("panel_message_goal"),
    ])!;
    assert.equal(argValue(named, "text")!.t, 0x2d);
    assert.equal(named.at(-1)!.name(), qb.checksum("thps3_style_panel_message_goal"));
    assert.equal(argValue(named, "id")!.name(), qb.checksum("complete"));
    // (round REACH-T3GOALS2: a style's places from the message's base_pos, (0, 0) when it has none)
    assert.ok(
        styles
            .stylesNs()
            .includes(
                "script thps3_style_blue_props {\n    if ! GotParam base_pos {\n        base_pos = (0.0, 0.0)\n    }\n    DoMorph time=0.0 pos=((320.0, 224.0) + <base_pos>)",
            ),
    );
    // (a style THPS3 doesn't define: THUG2's goal message)
    const done = rw([word("LaunchLocalMessage"), str("You've found an axe!"), word("panel_message_unknown")])!;
    assert.equal(done.at(-1)!.name(), qb.checksum("panel_message_goal"));
    // (round GOALSWEEP: an icon - the axe "@" - shown as THPS3 drew it, in its slot)
    const icon = rw([
        word("LaunchLocalMessage"),
        word("id"),
        eq(),
        word("A01"),
        str("@"),
        word("panel_message_PickUp"),
    ])!;
    assert.equal(argValue(icon, "id")!.name(), qb.checksum("A01"));
    assert.equal(argValue(icon, "text")!.p.toString("latin1").replace(/\0+$/, ""), "@");
    rw([word("LaunchLocalMessage"), str("Press X"), word("panel_message_XtoContinue")]);
    const ns = styles.stylesNs();
    // (key times are times from the start: DoMorph steps between them; the message goes after the last key)
    assert.ok(ns.includes("script thps3_style_panel_message_goal {"));
    assert.ok(ns.includes("    DoMorph time=0.0 pos=((320.0, 200.0) + <base_pos>) scale=0.3 alpha=0.0"));
    assert.ok(ns.includes("    DoMorph time=0.4 pos=((320.0, 212.0) + <base_pos>) scale=1.01 alpha=1.0"));
    assert.ok(ns.includes("    DoMorph time=1.4 pos=((320.0, 212.0) + <base_pos>) scale=1.01 alpha=1.0"));
    assert.ok(ns.includes("    DoMorph time=0.4 pos=((320.0, 222.0) + <base_pos>) scale=0.25 alpha=0.0\n    Die\n}"));
    // (a key "until taken away": the message stays - no Die)
    const held = ns.slice(ns.indexOf("script thps3_style_panel_message_xtocontinue"));
    assert.ok(!held.includes("Die"));
    assert.ok(held.includes("    DoMorph time=0.2 pos=((330.0, 410.0) + <base_pos>) scale=1.0 alpha=1.0"));
});

test("messages: an id and base_pos given as parameters, KillMessages and ChangeLocalMessage (round REACH-T3GOALS2)", () => {
    const styles = new cs.MessageStyles(styleGlobals, (n) => styleNames.get(n) ?? "");
    const rw = cs.messageRewrite(styles);
    const param = (name: string): scriptPort.Tok[] => [new scriptPort.Tok(0x2d, Buffer.alloc(0), 0), word(name)];
    const pair = (x: number, y: number): scriptPort.Tok => {
        const b = Buffer.alloc(8);
        b.writeFloatLE(x, 0);
        b.writeFloatLE(y, 4);
        return new scriptPort.Tok(0x1f, b, 0);
    };
    // (goal_scripts.qb DisplayTodoGoal: `LaunchLocalMessage id = <id> <GoalText> panel_message_goal base_pos = <pos>`)
    const todo = rw([
        word("LaunchLocalMessage"),
        word("id"),
        eq(),
        ...param("id"),
        ...param("GoalText"),
        word("panel_message_goal"),
        word("base_pos"),
        eq(),
        ...param("pos"),
    ])!;
    const at = (key: string): number =>
        todo.findIndex((t, k) => t.name() === qb.checksum(key) && todo[k + 1]?.t === 0x07);
    assert.deepEqual([todo[at("id") + 2]!.t, todo[at("id") + 3]!.name()], [0x2d, qb.checksum("id")]);
    assert.deepEqual([todo[at("text") + 2]!.t, todo[at("text") + 3]!.name()], [0x2d, qb.checksum("GoalText")]);
    assert.deepEqual([todo[at("base_pos") + 2]!.t, todo[at("base_pos") + 3]!.name()], [0x2d, qb.checksum("pos")]);
    assert.equal(todo.at(-1)!.name(), qb.checksum("thps3_style_panel_message_goal"));
    // (a base_pos value)
    const placed = rw([word("LaunchPanelMessage"), str("Hi"), word("base_pos"), eq(), pair(10, 20)])!;
    assert.equal(placed[placed.findIndex((t) => t.name() === qb.checksum("base_pos")) + 2]!.t, 0x1f);
    // (KillMessages: every THPS3 message gone - its container emptied)
    const kill = rw([word("KillMessages"), word("all_panels")])!;
    assert.deepEqual(
        kill.map((t) => t.name()),
        [qb.checksum(cs.KILL_MESSAGES_SCRIPT)],
    );
    // (ChangeLocalMessage <...> {key_points=[{alpha=0 time=0}]}: KillGoalMessage - a style of those key points, run
    // from where the message is: no pos, no scale - they stay)
    const keyStruct = [
        new scriptPort.Tok(0x03, Buffer.alloc(0), 0),
        word("key_points"),
        eq(),
        new scriptPort.Tok(0x05, Buffer.alloc(0), 0),
        new scriptPort.Tok(0x03, Buffer.alloc(0), 0),
        word("alpha"),
        eq(),
        new scriptPort.Tok(0x17, Buffer.alloc(4), 0),
        word("time"),
        eq(),
        new scriptPort.Tok(0x17, Buffer.alloc(4), 0),
        new scriptPort.Tok(0x04, Buffer.alloc(0), 0),
        new scriptPort.Tok(0x06, Buffer.alloc(0), 0),
        new scriptPort.Tok(0x04, Buffer.alloc(0), 0),
    ];
    const change = rw([word("ChangeLocalMessage"), new scriptPort.Tok(0x2c, Buffer.alloc(0), 0), ...keyStruct])!;
    assert.equal(change[0]!.name(), qb.checksum(cs.CHANGE_MESSAGE_SCRIPT));
    assert.equal(change[1]!.t, 0x2c);
    const changeStyle = change.at(-1)!.name();
    const ns = styles.stylesNs();
    assert.ok(ns.includes(`script ${cs.KILL_MESSAGES_SCRIPT} {`));
    assert.ok(ns.includes(`script ${cs.CHANGE_MESSAGE_SCRIPT} {`));
    const own = ns.slice(ns.search(/script thps3_change_[0-9a-f]{8} /));
    assert.equal(qb.checksum(own.slice(7, own.indexOf(" {"))), changeStyle);
    assert.ok(own.includes("    DoMorph time=0.0 alpha=0.0\n    Die\n}"));
    // (a style by name - the judges' judge_clear - and an id value)
    const named = rw([word("ChangeLocalMessage"), word("id"), eq(), word("judge1"), word("blue_props")])!;
    assert.equal(named[named.findIndex((t) => t.name() === qb.checksum("id")) + 2]!.name(), qb.checksum("judge1"));
    assert.ok(styles.stylesNs().includes("pos=((320.0, 224.0) + <base_pos>)"));
    // (the panel message keeps how it was made, for a change; its place from base_pos)
    assert.ok(ns.includes("pos=((320.0, 224.0) + <base_pos>)"));
    assert.ok(ns.includes("<id>:SetTags thps3_message="));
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

test("goal peds: the peds a goal's own script creates or flags, whatever their own scripts reach (round SHPPED)", () => {
    // (Cruise Ship's prop cut scene: the goal's script creates the flying ped and flags it; the ped's own script flies it
    // along its path and names no goal. A script that reaches no goal starting a ped doesn't make it a goal ped.)
    const scripts = new Map<number, Buffer>([
        [
            qb.checksum("PropLogic"),
            code([cs.CREATE_ONCE_NAME, "Name", "=", "Flyer"], ["SendFlag", "Name", "=", "Flagged", "BOARD"], ["Done"]),
        ],
        [qb.checksum("Done"), code(["Got_Scripted2"])],
        [qb.checksum("FlyerScript"), code(["Obj_FollowPathLinked"])],
        [qb.checksum("FlaggedScript"), code(["Obj_FlagSet", "BOARD"])],
        [qb.checksum("Ambient"), code(["Create", "Name", "=", "Walker"])],
        [qb.checksum("WalkerScript"), code(["Obj_FollowPathLinked"])],
    ]);
    const peds = new Map(
        [
            ["Flyer", "FlyerScript"],
            ["Flagged", "FlaggedScript"],
            ["Walker", "WalkerScript"],
        ].map(([p, s]) => [qb.checksum(p!), qb.checksum(s!)]),
    );
    assert.deepEqual(cs.goalPeds(scripts, peds).sort(), ["Flyer", "Flagged"].map(qb.checksum).sort());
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

test("ProfileEquals in the career copy is asked at run time, not decided (round TWINTH25, D-29)", () => {
    const name = (text: string): Buffer => {
        const b = Buffer.alloc(5);
        b[0] = 0x16;
        b.writeUInt32LE(qb.checksum(text), 1);
        return b;
    };
    const equals = Buffer.from([0x07]);
    const data = Buffer.concat([
        Buffer.from([0x01, 0x25]),
        name("ProfileEquals"),
        name("is_named"),
        equals,
        name("hawk"),
        Buffer.from([0x01, 0x25]),
        name("ProfileEquals"),
        name("is_custom"),
        Buffer.from([0x01, 0x25]),
        name("ProfileEquals"),
        name("trickstyle"),
        equals,
        name("street"),
        Buffer.from([0x01, 0x00]),
    ]);
    assert.ok(cs.careerEdit(data, "LevelNum_Foundry").equals(data));
});

test("IsCareerMode in the career copy is the ported career's flag, asked at run time (round TWINTH8)", () => {
    const name = (text: string): Buffer => {
        const b = Buffer.alloc(5);
        b[0] = 0x16;
        b.writeUInt32LE(qb.checksum(text), 1);
        return b;
    };
    const data = Buffer.concat([Buffer.from([0x01, 0x25]), name("IsCareerMode"), Buffer.from([0x01, 0x00])]);
    // (not decided by careerEdit: the twin's free skate reads the career copy too)
    assert.ok(cs.careerEdit(data, "LevelNum_Foundry").equals(data));
    const rw = cs.careerRewrites("foun", new Set()).get(qb.checksum("IsCareerMode"))!([word("IsCareerMode")])!;
    assert.deepEqual(
        rw.map((t) => t.name()),
        [qb.checksum("GameModeEquals"), qb.checksum(cs.IS_PORTED_CAREER)],
    );
});

test("THPS3's X button glyph (¬) and line break (|) in a message become THUG2's \\m0 and \\n (round COMPS)", () => {
    assert.equal(
        cs.messageText(Buffer.from("Congratulations! | You Won The GOLD Medal!\0", "latin1")).toString("latin1"),
        "Congratulations! \\n You Won The GOLD Medal!\0",
    );
    assert.equal(
        cs.messageText(Buffer.from("Press \xac to Continue\0", "latin1")).toString("latin1"),
        "Press \\m0 to Continue\0",
    );
    const plain = Buffer.from("Final Run\0", "latin1");
    assert.equal(cs.messageText(plain), plain);
});

test("THPS3's font's button glyphs become THUG2's button tags, in every string (round T3TUT3)", () => {
    // (the tutorials' lines: the d-pad, the four buttons; the park editor's shoulder buttons and X)
    assert.equal(
        cs.buttonText("left (\xa7) or right (\xa3), Hold Down (\xa5), up (\xa1)"),
        "left (\\b6) or right (\\b5), Hold Down (\\b4), up (\\b7)",
    );
    assert.equal(cs.buttonText("\xa2\xa4\xa6\xa8"), "\\bd\\ba\\bc\\bb");
    assert.equal(cs.buttonText("(\xa9+\xa7) (\xaa) (\xab+\xa7) (\xac)"), "(\\b1+\\b6) (\\b0) (\\b2+\\b6) (\\m0)");
    assert.equal(cs.buttonText("\xbd/\xbe/\xbf/\xba \xbc"), "\\bh/\\bf/\\bg/\\be \\b3");
    // (the copyright sign and other letters are the font's characters)
    assert.equal(cs.buttonText("\xae 2001 \xe9"), "\xae 2001 \xe9");
    // (a message gets the same, with its line breaks)
    assert.equal(
        cs.messageText(Buffer.from("Grind (\xaa)|Manual (\xa1\xa5)\0", "latin1")).toString("latin1"),
        "Grind (\\b0)\\nManual (\\b7\\b4)\0",
    );
});

test("the scripts a competition's sequences hand to the skater are roots too (round COMPS)", () => {
    // CompEndRun -> MakeSkaterGoto SkaterJudgedAnims_Idle; Comp_Wait_RunStart_Setup -> SpawnSkaterScript
    // Comp_Wait_RunStart, which goes to <CompSkaterWaitStart> (a parameter: not a name); FreezeSkaterTemp only called
    const bodies = new Map<number, scriptPort.Tok[]>([
        [qb.checksum("CompEndRun"), [word("MakeSkaterGoto"), word("SkaterJudgedAnims_Idle")]],
        [qb.checksum("Comp_Wait_RunStart_Setup"), [word("SpawnSkaterScript"), word("Comp_Wait_RunStart")]],
        [qb.checksum("Comp_Wait_RunStart"), [word("MakeSkaterGoto"), new scriptPort.Tok(0x2c, Buffer.alloc(4), 0)]],
        [qb.checksum("SkaterJudgedAnims_Idle"), [word("FreezeSkaterTemp")]],
        [qb.checksum("FreezeSkaterTemp"), [word("PausePhysics")]],
    ]);
    const roots = [qb.checksum("CompEndRun"), qb.checksum("Comp_Wait_RunStart_Setup")];
    assert.deepEqual(cs.skaterHandOffs(roots, bodies), [
        ...roots,
        qb.checksum("SkaterJudgedAnims_Idle"),
        qb.checksum("Comp_Wait_RunStart"),
    ]);
});

test("a blank message with an id takes that id's message away (round COMPS: BottomInfo)", () => {
    const styles = new cs.MessageStyles(styleGlobals, (n) => styleNames.get(n) ?? "");
    const rw = cs.messageRewrite(styles);
    const out = rw([
        word("LaunchLocalMessage"),
        word("id"),
        eq(),
        word("BottomInfo"),
        str(" "),
        word("panel_message_XtoContinue"),
    ])!;
    assert.deepEqual(
        out.map((t) => t.name()),
        [qb.checksum("kill_panel_message_if_it_exists"), qb.checksum("id"), null, qb.checksum("BottomInfo")],
    );
    // (an icon without an id: in the local slot)
    assert.ok(rw([word("LaunchLocalMessage"), str("@"), word("panel_message_PickUp")]) !== null);
    // (round T3COMP: a blank text without an id empties its slot - the style's for LaunchPanelMessage, THPS3.exe
    // 0x004594D0; the competitions' `LaunchPanelMessage "" properties=Panel_Message_CompRule`)
    for (const blank of ["", " "])
        assert.deepEqual(
            rw([word("LaunchPanelMessage"), str(blank), word("properties"), eq(), word("panel_message_goal")])!.map(
                (t) => t.name(),
            ),
            [
                qb.checksum("kill_panel_message_if_it_exists"),
                qb.checksum("id"),
                null,
                qb.checksum("thps3_message_panel_message_goal"),
            ],
        );
    // (and a message of the same style comes into the same slot: the one before it goes)
    const first = rw([
        word("LaunchPanelMessage"),
        str("Final Results"),
        word("properties"),
        eq(),
        word("panel_message_goal"),
    ])!;
    const second = rw([
        word("LaunchPanelMessage"),
        str("1st Place"),
        word("properties"),
        eq(),
        word("panel_message_goal"),
    ])!;
    assert.equal(argValue(first, "id")!.name(), argValue(second, "id")!.name());
});

test("THPS3's message script: its font loaded, a text box, the style run on it (round T3COMP)", () => {
    const styles = new cs.MessageStyles(styleGlobals, (n) => styleNames.get(n) ?? "");
    assert.equal(styles.stylesNs(), "");
    cs.messageRewrite(styles)([
        word("LaunchPanelMessage"),
        str("Hi"),
        word("properties"),
        eq(),
        word("panel_message_goal"),
    ]);
    const ns = styles.stylesNs();
    assert.ok(
        ns.startsWith(
            `script ${cs.PANEL_MESSAGE} {\n    if GotParam color_tab {\n        LoadFont <font_file> color_tab=<color_tab>\n    } else {\n        LoadFont <font_file>\n    }\n`,
        ),
    );
    assert.ok(ns.includes("type=TextBlockElement"));
    assert.ok(ns.includes("dims=<dims>"));
    assert.ok(ns.includes("RunScriptOnScreenElement id=<id> <style>"));
    assert.deepEqual([...styles.fonts], ["thps3_font_title"]);
});

test("THPS3's one camera animation: a new one replaces what plays, finished reads no name (round COMPS)", () => {
    const cams = new Set<string>();
    const rw = cs.cameraRewrites(cams);
    const play = rw.get(qb.checksum("PlaySkaterCamAnim"))!([
        word("PlaySkaterCamAnim"),
        word("skater"),
        eq(),
        int(0),
        word("Name"),
        eq(),
        str("Cam_CompEnd_Medals"),
    ])!;
    assert.equal(play[0]!.name(), qb.checksum(cs.PLAY_CAM));
    assert.equal(play.at(-1)!.name(), qb.checksum("Cam_CompEnd_Medals"));
    assert.ok(cams.has("Cam_CompEnd_Medals"));
    const done = rw.get(qb.checksum("SkaterCamAnimFinished"))!([
        word("SkaterCamAnimFinished"),
        word("skater"),
        eq(),
        int(0),
        word("Name"),
        eq(),
        word("Cam_CompEnd_Win"),
    ])!;
    assert.deepEqual(
        done.map((t) => t.name()),
        [qb.checksum("SkaterCamAnimFinished"), qb.checksum("skater"), null, null],
    );
    assert.ok(
        cs
            .careerScriptsNs("rio", [])
            .includes(`script ${cs.PLAY_CAM} {\n    KillSkaterCamAnim all\n    PlaySkaterCamAnim <...>\n}`),
    );
});

test("THPS3's colour codes: &c<n> is THUG2's \\c<n>, the style's colours the font's table (round CAREERSKATER2)", () => {
    assert.equal(cs.messageText(Buffer.from("&c1All wet", "latin1")).toString("latin1"), "\\c1All wet");
    assert.equal(cs.messageText(Buffer.from("&C1You &c2won", "latin1")).toString("latin1"), "\\c1You \\c2won");
    const styles = new cs.MessageStyles(styleGlobals, (n) => styleNames.get(n) ?? "");
    const rw = cs.messageRewrite(styles);
    const plain = rw([word("LaunchPanelMessage"), str("Hi")])!;
    assert.equal(
        plain.some((t) => t.name() === qb.checksum("color_tab")),
        false,
    );
    const coded = rw([word("LaunchPanelMessage"), str("&c1All wet")])!;
    assert.equal(argValue(coded, "color_tab")!.t, 0x05);
    assert.equal(styles.use(qb.checksum("message_prop_default"))!.table.length, 16);
    // (the layer's own copies: the prefix names its scripts)
    const layer = new cs.MessageStyles(styleGlobals, (n) => styleNames.get(n) ?? "", null, "thps3_layer");
    assert.equal(layer.panelMessage, "thps3_layer_panel_message");
    const out = cs.messageRewrite(layer)([word("LaunchPanelMessage"), str("Hi")])!;
    assert.equal(out[0]!.name(), qb.checksum("thps3_layer_panel_message"));
    assert.equal(out.at(-1)!.name(), qb.checksum("thps3_layer_style_message_prop_default"));
});

test("THPS3's global flags are the career's, its goal counts the engine's, UnlockNextSecret the career's own (T3CAS5)", () => {
    const rw = cs.careerRewrites("foun", new Set());
    const names = (toks: scriptPort.Tok[] | null): number[] => toks!.filter((t) => t.t === 0x16).map((t) => t.name()!);
    const set = rw.get(qb.checksum("SetGlobalFlag"))!([
        word("SetGlobalFlag"),
        word("flag"),
        eq(),
        word("GOT_GOLD_RIO"),
    ]);
    assert.deepEqual(names(set), ["PortedCareer_SetFlag", "flag", "GOT_GOLD_RIO"].map(qb.checksum));
    const get = rw.get(qb.checksum("GetGlobalFlag"))!([word("GetGlobalFlag"), word("flag"), eq(), word("X")]);
    assert.equal(names(get)[0], qb.checksum("PortedCareer_GetFlag"));
    const goals = rw.get(qb.checksum("GoalsGreaterThan"))!([word("GoalsGreaterThan"), int(53)]);
    assert.deepEqual(names(goals), [qb.checksum(cs.GOAL_COUNT)]);
    const medals = rw.get(qb.checksum("MedalsGreaterThan"))!([word("MedalsGreaterThan"), int(2)]);
    assert.deepEqual(names(medals), [qb.checksum(cs.GOAL_COUNT), qb.checksum("competitions")]);
    const next = rw.get(qb.checksum("UnlockNextSecret"))!([word("UnlockNextSecret")]);
    assert.deepEqual(names(next), [qb.checksum(cs.UNLOCK_NEXT_SECRET)]);
    for (const n of [cs.UNLOCK_NEXT_SECRET, ...cs.CAREER_COMMANDS])
        assert.ok(cs.CAREER_PROVIDED.includes(qb.checksum(n)), n);
});

test("the career's UnlockNextSecret: the first secret not given yet, its flag set and its script run (THPS3.exe 0x00420E70)", () => {
    assert.equal(cs.secretFlag(0), "SECRET_UNLOCKED_01");
    assert.equal(cs.secretFlag(9), "SECRET_UNLOCKED_10");
    assert.equal(cs.secretFlag(21), "SECRET_UNLOCKED_22");
    const ns = cs.unlockNextSecretNs(["THPS3_secret_1", "THPS3_secret_2"]);
    assert.match(
        ns,
        /script thps3_unlock_next_secret \{\n {4}if ! PortedCareer_GetFlag flag=SECRET_UNLOCKED_01 \{\n {8}PortedCareer_SetFlag flag=SECRET_UNLOCKED_01\n {8}THPS3_secret_1\n {8}return\n {4}\}\n {4}if ! PortedCareer_GetFlag flag=SECRET_UNLOCKED_02/,
    );
});

test("the run's career block: GameFlow_StartRun's IsCareerMode statements as a script of their own (D-146)", () => {
    // (round REACH-T3GOALS2: after the not-a-competition branch - its camera stop - of the IsCompetition block)
    const flow = Buffer.concat([
        Buffer.from([0x23]),
        code(["GameFlow_StartRun"]).subarray(0, 5),
        Buffer.from([0x01]),
        Buffer.from([0x25]),
        code(["IsCompetition"]),
        code(["StartCompetitionRun"]),
        Buffer.from([0x25]),
        code(["InMultiPlayerGame"]),
        code(["KillMessages"]),
        Buffer.from([0x26]),
        code(["PauseStream"]),
        Buffer.from([0x28, 0x01]),
        Buffer.from([0x26, 0x01]),
        code(["PlaySkaterCamAnim", "skater", "=", "stop"]),
        Buffer.from([0x28, 0x01]),
        code(["ResetLevel"]),
        Buffer.from([0x25]),
        code(["IsCareerMode"]),
        code(["KillTrickPoints"]),
        code(["CreateSkateLines2"]),
        Buffer.from([0x28, 0x01]),
        code(["PauseMusic"]),
        Buffer.from([0x24, 0x01, 0x00]),
    ]);
    const source = cs.runStartSource(flow);
    assert.deepEqual([...source.scripts.keys()], [qb.checksum(cs.RUN_START_SCRIPT)]);
    const body = source.scripts.get(qb.checksum(cs.RUN_START_SCRIPT))!;
    assert.deepEqual(
        body.filter((t) => t.t === 0x16).map((t) => t.name()),
        [
            qb.checksum("PlaySkaterCamAnim"),
            qb.checksum("skater"),
            qb.checksum("stop"),
            qb.checksum("KillTrickPoints"),
            qb.checksum("CreateSkateLines2"),
        ],
    );
});

test("the goal layer's pick-ups and camera parameters, read from its scripts (D-146)", () => {
    const goals = Buffer.concat([
        Buffer.from([0x23]),
        code(["CreateThings"]).subarray(0, 5),
        Buffer.from([0x01]),
        code(["Create", "name", "=", "TRG_Goal_Deck_1"]),
        Buffer.from([0x16]),
        Buffer.from(new Uint32Array([qb.checksum("Create")]).buffer),
        Buffer.from([0x16]),
        Buffer.from(new Uint32Array([qb.checksum("prefix")]).buffer),
        Buffer.from([0x07, 0x1b, 0x11, 0, 0, 0]),
        Buffer.from("TRG_Goal_LetterC\0", "latin1"),
        Buffer.from([0x01]),
        code(["Kill", "name", "=", "TRG_Goal_Deck_Icon"]), // (killed, never made: the level's node all the same)
        code(["Wait", "name", "=", "TRG_Other"]),
        code(["PlaySkaterCamAnim", "name", "=", "<", "CameraStart"]),
        Buffer.from([0x24, 0x01, 0x00]),
    ]);
    const source = new scriptPort.Source(goals, cs.GOAL_SOURCES[0]!);
    const made = cs.goalLayerCreates([source]);
    assert.deepEqual([...made.names], [qb.checksum("TRG_Goal_Deck_1"), qb.checksum("TRG_Goal_Deck_Icon")]);
    assert.deepEqual(made.prefixes, ["TRG_Goal_LetterC"]);
    assert.ok(cs.goalLayerMakes(made, qb.checksum("TRG_Goal_LetterC_S"), "TRG_Goal_LetterC_S"));
    assert.ok(!cs.goalLayerMakes(made, qb.checksum("TRG_Goal_LetterA_S"), "TRG_Goal_LetterA_S"));
    assert.deepEqual([...cs.cameraParams([source])], [qb.checksum("CameraStart")]);
});

// (round T3TUT2) Free skate's flags are the THPS3 career's (career=thps3), the level bits by the career's names; TogglePanel
// is THUG2's HUD scripts.
test("freeSkateFlagRewrites and panelRewrites", () => {
    const rw = cs.freeSkateFlagRewrites(new Map([[qb.checksum("GOAL_DECK"), "can_deck"]]));
    const names = (toks: scriptPort.Tok[]): (number | null)[] => toks.map((t) => t.name());
    const global = rw.get(qb.checksum("SetGlobalFlag"))!([word("SetGlobalFlag"), word("flag"), eq(), word("F")])!;
    assert.deepEqual(names(global), [
        qb.checksum("PortedCareer_SetFlag"),
        qb.checksum("flag"),
        null,
        qb.checksum("F"),
        qb.checksum("career"),
        null,
        qb.checksum("thps3"),
    ]);
    const deck = rw.get(qb.checksum("GetFlag"))!([word("GetFlag"), word("flag"), eq(), word("GOAL_DECK")])!;
    assert.equal(deck[0]!.name(), qb.checksum("PortedCareer_GetFlag"));
    assert.equal(deck[3]!.name(), qb.checksum("can_deck"));
    assert.equal(deck[6]!.name(), qb.checksum("thps3"));
    const bit = rw.get(qb.checksum("UnSetFlag"))!([word("UnSetFlag"), word("flag"), eq(), word("TUTORIAL_RUNNING")])!;
    assert.equal(bit[0]!.name(), qb.checksum("PortedCareer_UnSetLevelFlag"));
    assert.equal(bit[3]!.name(), qb.checksum("TUTORIAL_RUNNING"));
    const toggle = cs.panelRewrites().get(qb.checksum("TogglePanel"))!;
    const int = (v: number): scriptPort.Tok => {
        const p = Buffer.alloc(4);
        p.writeInt32LE(v, 0);
        return new scriptPort.Tok(0x17, p, 0);
    };
    assert.deepEqual(names(toggle([word("TogglePanel"), int(0)])!), [qb.checksum("hide_panel_stuff")]);
    assert.deepEqual(names(toggle([word("TogglePanel"), int(1)])!), [qb.checksum("show_panel_stuff")]);
});

test("free skate's career-module commands: CareerLevelIs and the score goals the engine's THPS3 state (T3INTRO2)", () => {
    const rewrites = cs.freeSkateCareerStateRewrites();
    const w = (text: string): scriptPort.Tok => scriptPort.nameTok(qb.checksum(text), 0);
    const heads = (toks: scriptPort.Tok[] | null): (number | null)[] => (toks ?? []).map((t) => t.name());
    assert.deepEqual(heads(rewrites.get(qb.checksum("CareerLevelIs"))!([w("CareerLevelIs"), w("LevelNum_Foundry")])), [
        qb.checksum(cs.CAREER_LEVEL_IS),
        qb.checksum("LevelNum_Foundry"),
    ]);
    const set = [w("SetScoreGoal"), w("Score"), new scriptPort.Tok(0x07, Buffer.alloc(0), 0), w("x")];
    assert.equal(heads(rewrites.get(qb.checksum("SetScoreGoal"))!(set))[0], qb.checksum(cs.SET_SCORE_GOAL));
    assert.equal(
        heads(rewrites.get(qb.checksum("ClearScoreGoals"))!([w("ClearScoreGoals")]))[0],
        qb.checksum(cs.CLEAR_SCORE_GOALS),
    );
    // (and free skate's rewrites carry them)
    const free = cs.freeSkateRewrites(new Map(), new cs.MessageStyles(new Map(), String), new Set());
    for (const m of ["CareerLevelIs", "SetScoreGoal", "ClearScoreGoals"]) assert.ok(free.has(qb.checksum(m)), m);
});

test("free skate's MedalsGreaterThan: the THPS3 career's competition medals - the engine's goal count with career= (TWINTH29)", () => {
    const rw = cs.freeSkateFlagRewrites();
    const names = (toks: scriptPort.Tok[] | null): number[] => toks!.filter((t) => t.t === 0x16).map((t) => t.name()!);
    const medals = rw.get(qb.checksum("MedalsGreaterThan"))!([word("MedalsGreaterThan"), int(2)]);
    assert.deepEqual(
        names(medals),
        [cs.GOAL_COUNT, "competitions", "career", cs.FLAG_CAREER].map((n) => qb.checksum(n)),
    );
    assert.ok(cs.FREE_SKATE_STATE_COMMANDS.includes("MedalsGreaterThan"));
    // (GoalsGreaterThan stays THUG2's command in free skate)
    assert.equal(rw.get(qb.checksum("GoalsGreaterThan")), undefined);
});
