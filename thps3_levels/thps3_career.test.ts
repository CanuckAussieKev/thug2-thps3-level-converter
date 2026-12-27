// NOT ORIGINAL - tests of THPS3's career as a ported career (thps3_career.ts): the goals script in THUG2's classic goal
// set, the competition goal, the unlocks as goal counts. The game-data test is skipped when THPS3 isn't installed; its
// values were read by hand from THPS3's scripts (goal_scripts.qb StartRunScript, comp_scripts.qb SIScoreParams /
// RioCompParams, mainmenu.qb UnlockRequirements).

import assert from "node:assert/strict";
import * as fs from "node:fs";
import { test } from "node:test";
import * as qb from "thug2-level-converter-core/level_port/qb.ts";
import * as career from "./thps3_career.ts";
import * as levels from "./thps3_levels.ts";
import { scriptNames } from "./thps3_levels.ts";

const level = (over: Partial<career.CareerLevel>): career.CareerLevel => ({
    title: "Foundry",
    loadScript: "Load_Foun",
    levelNum: "LevelNum_Foundry",
    unlockFlag: null,
    scores: [],
    texts: new Map(),
    scripts: new Map(),
    competition: null,
    ...over,
});

test("goal texts: THPS3's | line break read as a space", () => {
    assert.equal(career.goalText("Get a HIGH SCORE:| 10,000 Points"), "Get a HIGH SCORE: 10,000 Points");
    assert.equal(career.goalText("Cannonball Over the | Half Pipe"), "Cannonball Over the Half Pipe");
});

test("a goals level: the score goals as records of the goal manager, won by THPS3's own score goals (D-146)", () => {
    const l = level({
        scores: [
            { kind: "HighScore", score: 10000, text: "Get a HIGH SCORE:| 10,000 Points" },
            { kind: "SickScore", score: 60000, text: 'A "SICK" one' },
        ],
    });
    assert.equal(
        career.goalsScript(l, "foun_career_goals"),
        [
            "script foun_career_goals {",
            '    GoalManager_CreateGoalName goal_type="HighScore" classic_mode_goal',
            "    GoalManager_AddGoal name=<goal_id> {",
            '        params={Goal_Gaps_GenericParams unlimited_time classic_mode_goal goal_text="Get a HIGH SCORE: 10,000 Points" view_goals_text="Get a HIGH SCORE: 10,000 Points" goal_flags=[got_1]}',
            "    }",
            '    GoalManager_CreateGoalName goal_type="SickScore" classic_mode_goal',
            "    GoalManager_AddGoal name=<goal_id> {",
            '        params={Goal_Gaps_GenericParams unlimited_time classic_mode_goal goal_text="A \\"SICK\\" one" view_goals_text="A \\"SICK\\" one" goal_flags=[got_1]}',
            "    }",
            "}",
            "",
        ].join("\n"),
    );
    assert.deepEqual(career.goalIds(l, "foun"), ["foun_classic_goal_HighScore", "foun_classic_goal_SickScore"]);
});

test("the goals' cameras: THPS3's GameStart cameras as view_goals_cameras, loaded by the career's LoadCameras", () => {
    const l = level({
        scores: [{ kind: "HighScore", score: 10000, text: "High" }],
        texts: new Map([
            ["CameraStart", "Cam_Goals"],
            ["CameraTape", "Cam_Goal_04"],
            ["Goal_Tape_Text", "Get the Secret Tape"],
        ]),
    });
    const cameras = new Map([["cam_goals", { name: "Cam_Goals", frames: 480 }]]);
    const goals = { skate: null, tape: "TRG_Tape_Career", flags: [] };
    const text = career.goalsScript(l, "foun_career_goals", goals, cameras);
    assert.match(
        text,
        /goal_type="HighScore" classic_mode_goal\n.*\n.* view_goals_text="High" goal_flags=\[got_1\] view_goals_cameras=\[\{name=Cam_Goals frames=480 skippable=1\}\] view_goals_frames=120\}\n/,
    );
    // (the tape's camera isn't in the level: no cameras for it)
    assert.match(
        text,
        /goal_type="SecretTape" classic_mode_goal\n.*\n.* view_goals_text="Get the Secret Tape" goal_flags=\[got_1\]\}\n/,
    );
    assert.equal(career.goalCameraName(l, "Scripted1"), null);
    assert.equal(
        career.loadCamerasScript("foun", [{ name: "Cam_Goals", frames: 480 }]),
        'script LoadCameras {\n    LoadAsset "levels\\\\foun\\\\Cam_Goals.ska" desc=Cam_Goals\n}\n',
    );
    assert.equal(career.loadCamerasScript("foun", []), "");
});

test("the trick spot goal's text follows the skater's trickstyle, as THPS3's goal scripts (round TWINTH26, D-29)", () => {
    const l = level({
        scores: [],
        texts: new Map([
            ["Goal_TrickspotStreet_Text", "Street spot"],
            ["Goal_TrickspotVert_Text", "Vert spot"],
            ["CameraTrickspotStreet", "Cam_Goal_05street"],
            ["CameraTrickspotVert", "Cam_Goal_05vert"],
        ]),
    });
    const cameras = new Map([
        ["cam_goal_05street", { name: "Cam_Goal_05street", frames: 150 }],
        ["cam_goal_05vert", { name: "Cam_Goal_05vert", frames: 150 }],
    ]);
    const text = career.goalsScript(l, "foun_career_goals", { skate: null, tape: null, flags: ["TrickSpot"] }, cameras);
    assert.match(text, /"Vert spot" goal_flags=\[got_1\] view_goals_cameras=\[\{name=Cam_Goal_05vert /);
    assert.match(text, /"Street spot" goal_flags=\[got_1\] view_goals_cameras=\[\{name=Cam_Goal_05street /);
    // (the vert record inside `if ProfileEquals trickstyle=vert`, the street one in its else)
    const vertAt = text.indexOf('view_goals_text="Vert spot"');
    const elseAt = text.indexOf("} else {");
    const streetAt = text.indexOf('view_goals_text="Street spot"');
    assert.ok(text.indexOf("if ProfileEquals trickstyle=vert {") < vertAt);
    assert.ok(vertAt < elseAt && elseAt < streetAt);
    // (no vert text in the level: the street record alone)
    const street = career.goalsScript(
        level({ scores: [], texts: new Map([["Goal_TrickspotStreet_Text", "S"]]) }),
        "x",
        {
            skate: null,
            tape: null,
            flags: ["TrickSpot"],
        },
    );
    assert.ok(!street.includes("ProfileEquals"));
});

test("a competition level: THUG2's Competition goal with THPS3's medal rules and 60-second runs", () => {
    // (SIScoreParams: Bronze 85 Silver 90 Gold 93 Bail 0.35 - a 32-bit float in the qb)
    const l = level({
        competition: {
            params: "SICompParams",
            scoreParams: "SIScoreParams",
            bronze: 85,
            silver: 90,
            gold: 93,
            bronzeScore: 45000,
            silverScore: 80000,
            goldScore: 150000,
            bail: Math.fround(0.35),
            restartNode: "TRG_Restart_Player1",
            competitors: ["Tony Hawk", "Elissa Steamer"],
            steps: [],
        },
    });
    const text = career.goalsScript(l, "si_career_goals");
    assert.match(text, /GoalManager_CreateGoalName goal_type="Competition" classic_mode_goal/);
    assert.match(text, /params=\{Goal_Comp_GenericParams/);
    assert.match(text, /time=60\n/);
    assert.match(text, /bronze=85 silver=90 gold=93\n/);
    assert.match(text, /bronze_score=45000 silver_score=80000 gold_score=150000\n/);
    assert.match(text, /bail=0\.35\n/);
    assert.match(text, /restart_node=TRG_Restart_Player1\n/);
    // (THPS3's pros take the other places: leader_board_names, which goal_comp_activate passes to StartCompetition)
    assert.match(text, /leader_board_names=\["Tony Hawk", "Elissa Steamer"\]\n/);
    // (no competitors read: THUG2's own profiles are what the standings show)
    assert.doesNotMatch(
        career.goalsScript(level({ competition: { ...l.competition!, competitors: [] } }), "si_career_goals"),
        /leader_board_names/,
    );
    assert.deepEqual(career.goalIds(l, "si"), ["si_classic_goal_Competition"]);
});

test("unlocks: goals in the goal levels, medals as goals in the competition levels, nested ones all", () => {
    const c: career.Career = {
        levels: [
            level({}),
            level({ title: "Rio", loadScript: "load_rio", levelNum: "LevelNum_Rio", unlockFlag: "R" }),
            level({ title: "Suburbia", loadScript: "Load_Sub", levelNum: "LevelNum_Suburbia", unlockFlag: "S" }),
            level({ title: "Gone", loadScript: "Load_Gone", levelNum: "LevelNum_Gone", unlockFlag: "G" }),
        ],
        unlocks: new Map([
            ["R", [{ what: "goals" as const, greaterThan: 9 }]],
            [
                "S",
                [
                    { what: "goals" as const, greaterThan: 2 },
                    { what: "goals" as const, greaterThan: 9 },
                    { what: "medals" as const, greaterThan: 0 },
                ],
            ],
        ]),
        requirements: [
            { level: "LevelNum_Rio", count: 10, what: "Goals" },
            { level: "LevelNum_Suburbia", count: 1, what: "Medal" },
        ],
        secrets: [],
    };
    c.levels[1]!.competition = {
        params: "RioCompParams",
        scoreParams: "RioScoreParams",
        bronze: 80,
        silver: 85,
        gold: 90,
        bronzeScore: 25000,
        silverScore: 70000,
        goldScore: 120000,
        bail: 0.25,
        restartNode: null,
        competitors: [],
        steps: [],
    };
    assert.deepEqual(career.requirementMismatches(c), []);
    const ported = new Map([
        ["load_foun", { level: "foun", loadScript: "Load_foun" }],
        ["load_rio", { level: "rio", loadScript: "Load_rio" }],
        ["load_sub", { level: "sub", loadScript: "Load_sub" }],
    ]);
    const json = career.careerJson(c, ported) as { levels: { level: string; unlock: unknown }[]; left_out: unknown[] };
    assert.deepEqual(
        json.levels.map((l) => [l.level, l.unlock]),
        [
            ["foun", { kind: "start" }],
            ["rio", { kind: "goals", goals: 10, from: ["foun", "sub"] }],
            [
                "sub",
                {
                    kind: "all",
                    of: [
                        { kind: "goals", goals: 10, from: ["foun", "sub"] },
                        { kind: "goals", goals: 1, from: ["rio"] },
                    ],
                },
            ],
        ],
    );
    // (a career level not converted: listed as left out)
    assert.ok(JSON.stringify(json.left_out).includes("level Gone"));
});

const thps3 = "C:/Games/THPS3/Data/Scripts/goal_scripts.qb";
test("THPS3's own career", { skip: !fs.existsSync(thps3) && "THPS3 not installed" }, () => {
    const c = career.readCareer(scriptNames("C:/Games/THPS3"));
    // (round T3CAS5: SecretScripts - the 22 secrets UnlockNextSecret gives, in order)
    assert.equal(c.secrets.length, 22);
    assert.equal(c.secrets[0]!.toLowerCase(), "thps3_secret_1");
    assert.equal(c.secrets[21]!.toLowerCase(), "thps3_secret_22");
    assert.deepEqual(
        c.levels.map((l) => [l.title, l.scores.map((s) => s.score), l.competition?.restartNode ?? null]),
        [
            ["Foundry", [10000, 30000, 60000], null],
            ["Canada", [35000, 70000, 120000], null],
            ["Rio", [], "Trg_Restart_1P"],
            ["Suburbia", [55000, 110000, 200000], null],
            ["Airport", [75000, 150000, 300000], null],
            ["Skater Island", [], "TRG_Restart_Player1"],
            ["Los Angeles", [100000, 190000, 400000], null],
            ["Tokyo", [], "TRG_Restart_Single"],
            ["Cruise Ship", [150000, 225000, 500000], null],
        ],
    );
    const rio = c.levels[2]!.competition!;
    // (the standings' other places: the 13 pros and the 4 Japanese skaters, all without an unlock_flag - the nine secret characters carry one)
    const pros = [
        "Tony Hawk",
        "Steve Caballero",
        "Kareem Campbell",
        "Rune Glifberg",
        "Eric Koston",
        "Bucky Lasek",
        "Bam Margera",
        "Rodney Mullen",
        "Chad Muska",
        "Andrew Reynolds",
        "Geoff Rowley",
        "Elissa Steamer",
        "Jamie Thomas",
        "Junnosuke Y",
        "Shin Okada",
        "Hiroki Saegusa",
        "Sukehachi",
    ];
    assert.deepEqual(career.readCompetitors(scriptNames("C:/Games/THPS3")), pros);
    for (const l of c.levels) if (l.competition) assert.deepEqual(l.competition.competitors, pros);
    assert.deepEqual(
        [rio.bronze, rio.silver, rio.gold, rio.bronzeScore, rio.silverScore, rio.goldScore, rio.bail],
        [80, 85, 90, 25000, 70000, 120000, 0.25],
    );
    // (round COMPS: every competition level's game flow runs all nine sequences with its own parameters; the flow
    // waits only on the heat's start - GameFlow_StartRun's pause_game_flow)
    for (const l of c.levels) {
        if (!l.competition) continue;
        assert.deepEqual(
            l.competition.steps.map((s) => [s.step, s.script, s.waitsFlow]),
            career.COMP_FLOW.map((f) => [f.step, f.script, f.step === "heat_start"]),
            l.title,
        );
    }
    const judged = rio.steps.find((s) => s.step === "judged")!.params;
    assert.equal(judged.get(qb.checksum("CameraJudgeFlyBy")), "Cam_CompJudge_FlyBy");
    assert.equal(
        (judged.get(qb.checksum("Comp_CamJudged_Script")) as qb.Name).value,
        qb.checksum("CJR_Rio_Judge_CloseUp"),
    );
    assert.equal(c.levels[0]!.scores[1]!.text, "Get a PRO SCORE:| 30,000 Points"); // (FoundryScoreParams over FoundryGoalParams' 40,000)
    assert.deepEqual(c.unlocks.get("LEVEL_UNLOCKED_SHIP"), [{ what: "medals", greaterThan: 2 }]);
    assert.equal(c.requirements.length, 8);
    assert.deepEqual(career.requirementMismatches(c), []);
    // (the custom skater's pick-ups: SetUpSkaterDefaults' is_custom sets SKATE_LINE3, CreateSkateLines2 creates
    // TRG_Goal_LetterC for it; CreateSecretTape creates TRG_Goal_Secret_Tape)
    // (and its stat points: is_custom sets STAT_SET_D, CreateTrickPoints2 creates TRG_Stat_Point_D0<n> for
    // GOAL_STAT_POINT<n>; round CAREERUI: its deck, CreateDeckIcon's TRG_Goal_Deck_<n> for DECK_ICON<n> - DECK_ICON1)
    assert.deepEqual(career.readPickupRule(scriptNames("C:/Games/THPS3")), {
        letterPrefix: "TRG_Goal_LetterC",
        tape: "TRG_Goal_Secret_Tape",
        statPoints: STAT_POINTS,
        deck: "TRG_Goal_Deck_1",
    });
    // (round PHYS17: the skater's exception list in tricks.qb's order - Ollied before GroundGone, the order the exception
    // step runs them in)
    const order = career.readExceptionOrder(scriptNames("C:/Games/THPS3"));
    assert.equal(order.length, 20);
    assert.ok(order.indexOf("Ollied") < order.indexOf("GroundGone"));
    // (the custom skater's stats: THPS3's nine, all 5, no points to spend; the stats screen's rows in its order)
    const stats = career.readCareerStats(scriptNames("C:/Games/THPS3"));
    assert.deepEqual(stats.start, {
        air: 5,
        hangtime: 5,
        ollie: 5,
        speed: 5,
        spin: 5,
        switch: 5,
        rail_balance: 5,
        lip_balance: 5,
        manual_balance: 5,
    });
    assert.deepEqual(
        stats.names.map((n) => `${n.name}:${n.label}`),
        [
            "air:Air",
            "hangtime:Hangtime",
            "ollie:Ollie",
            "speed:Speed",
            "spin:Spin",
            "switch:Switch",
            "rail_balance:Rail Balance",
            "lip_balance:Lip Balance",
            "manual_balance:Manual Balance",
        ],
    );
    assert.equal(stats.points_available, 0);
    assert.equal(stats.floor, 5); // (round CAREERRULES: the user's 5 - THPS3's own is 0, the stats element's lower, 0x004D3640)
});

const STAT_POINTS = [
    "TRG_Stat_Point_D01",
    "TRG_Stat_Point_D02",
    "TRG_Stat_Point_D03",
    "TRG_Stat_Point_D04",
    "TRG_Stat_Point_D05",
];

// (THPS3's goal layer: the nodes its Create statements make - goal_scripts.qb's CreateSkateLines2, CreateSecretTape,
// CreateTrickPoints2 - careerScripts.goalLayerCreates)
const CREATES = {
    names: new Set(["TRG_Goal_Secret_Tape", ...STAT_POINTS, "TRG_Stat_Point_A01"].map(qb.checksum)),
    prefixes: ["TRG_Goal_LetterA", "TRG_Goal_LetterC"],
};

test("the career's .qb: the pick-ups THPS3's goal layer makes are THPS3's own nodes, every set (D-146)", () => {
    const names = new Map<number, string>();
    const name = (t: string): qb.Name => {
        names.set(qb.checksum(t), t);
        return new qb.Name(qb.checksum(t));
    };
    const node = (n: string, model: string, type?: string, start = false): qb.Struct =>
        new qb.Struct([
            [name("Position"), new qb.Vector("vector", [1, 2, 3])],
            [name("Name"), name(n)],
            [name("Class"), name("GameObject")],
            ...(type ? ([[name("Type"), name(type)]] as qb.Entry[]) : []),
            ...(start ? ([[null, name("CreatedAtStart")]] as qb.Entry[]) : []),
            [null, name("AbsentInNetGames")],
            [name("model"), model],
            [name("TriggerScript"), name(`Foun${n}Script`)],
        ]);
    const array = [
        ...[..."SKATE"].map((l) => node(`TRG_Goal_LetterC_${l}`, `Letter_${l}`)),
        node("TRG_Goal_LetterA_S", "Letter_S"),
        node("TRG_Goal_Secret_Tape", "secret_tape", "Secret_Tape", true),
        node("TRG_Stat_Point_D01", "Stat_Point"),
        node("TRG_Other_Object", "Letter_S"),
    ];
    const l = level({ texts: new Map([["Goal_SKATE_Text", "Collect | S-K-A-T-E"]]) });
    const rule = { letterPrefix: "TRG_Goal_LetterC", tape: "TRG_Goal_Secret_Tape", statPoints: STAT_POINTS };
    const c = career.careerLevelQb(l, "foun", array, names, rule, [], "", [], new Map(), CREATES);
    assert.deepEqual(
        c.goals.skate,
        [..."SKATE"].map((x) => `TRG_Goal_LetterC_${x}`),
    );
    assert.equal(c.goals.tape, "TRG_Goal_Secret_Tape");
    // (the C letters, the A line's S, the tape, the stat point - not the object no Create names)
    assert.equal(c.nodes, 8);
    assert.deepEqual([...c.models].sort(), [
        "Letter_A",
        "Letter_E",
        "Letter_K",
        "Letter_S",
        "Letter_T",
        "Stat_Point",
        "secret_tape",
    ]);
    assert.match(
        c.text,
        /goal_type="Skate" classic_mode_goal\n.*\n.* goal_text="Collect S-K-A-T-E" .*goal_flags=\[got_1\]/,
    );
    assert.match(c.text, /goal_type="SecretTape" classic_mode_goal/);
    assert.doesNotMatch(c.text, /AddGoal_Skate|AddGoal_SecretTape|_Career\b|ported_career_stat_point/);
    assert.match(c.text, /foun_career_nodes = \[/);
    // (NeverScript's escaped \: one in the compiled string, as the flags' gameobjects\flags\... models)
    assert.ok(c.text.includes('Model="THPS3_Goals\\\\letter_s\\\\letter_s.mdl"'));
    assert.match(c.text, /Name=TRG_Goal_LetterA_S\s/);
    assert.match(c.text, /Name=TRG_Goal_LetterC_S\s[^}]*TriggerScript=FounTRG_Goal_LetterC_SScript/);
    assert.match(c.text, /Name=TRG_Goal_Secret_Tape\s[^}]*Type=Secret_Tape\s+Model=[^}]*CreatedAtStart/);
    assert.doesNotMatch(c.text, /Name=TRG_Goal_LetterC_S\s[^}]*CreatedAtStart/);
    assert.doesNotMatch(c.text, /TRG_Other_Object/);
    assert.deepEqual(career.goalIds(l, "foun", c.goals), ["foun_classic_goal_Skate", "foun_classic_goal_SecretTape"]);
    // (a competition level: no letters or tape goal - the stat point still, CreateTrickPoints2 runs there too)
    const comp = career.careerLevelQb(
        { ...l, competition: { competitors: [], steps: [] } as unknown as career.Competition },
        "si",
        array,
        names,
        rule,
        [],
        "",
        [],
        new Map(),
        CREATES,
    );
    assert.equal(comp.goals.skate, null);
    assert.equal(comp.goals.tape, null);
});

test("the career's .qb: the stat points are THPS3's own nodes, counted by the career's flags (D-146)", () => {
    const names = new Map<number, string>();
    const name = (t: string): qb.Name => {
        names.set(qb.checksum(t), t);
        return new qb.Name(qb.checksum(t));
    };
    const node = (n: string): qb.Struct =>
        new qb.Struct([
            [name("Position"), new qb.Vector("vector", [1, 2, 3])],
            [name("Name"), name(n)],
            [name("Class"), name("GameObject")],
            [name("model"), "Stat_Point"],
            [name("TriggerScript"), name(`Foun${n}Script`)],
        ]);
    const array = [...STAT_POINTS, "TRG_Stat_Point_A01"].map(node);
    const rule = { letterPrefix: "TRG_Goal_LetterC", tape: "TRG_Goal_Secret_Tape", statPoints: STAT_POINTS };
    const c = career.careerLevelQb(level({}), "foun", array, names, rule, [], "", [], new Map(), CREATES);
    assert.deepEqual(c.goals.statPoints, STAT_POINTS);
    assert.equal(c.nodes, 6);
    assert.match(c.text, /Name=TRG_Stat_Point_D03\s[^}]*TriggerScript=FounTRG_Stat_Point_D03Script/);
    assert.match(c.text, /Name=TRG_Stat_Point_A01\s/);
    // (a set not whole: left out of the level's screen, reported)
    const part = career.careerLevelQb(level({}), "foun", array.slice(1), names, rule, [], "", [], new Map(), CREATES);
    assert.equal(part.goals.statPoints, undefined);
    assert.match(part.report.join("\n"), /stat points left out - 4 of the 5/);
});

test("the goal parameters' scripts go on the goals they run with (THPS3GOALS)", () => {
    const lvl = level({
        scores: [
            { kind: "HighScore", score: 1000, text: "a" },
            { kind: "ProScore", score: 2000, text: "b" },
        ],
        scripts: new Map([
            ["Goal_Start_Script", "LevelStart"],
            ["Goal_Start_End_Script", "LevelStartEnd"],
            ["Goal_Scripted1_Start_Script", "S1Start"],
            ["Goal_Scripted1_Complete_End_Script", "S1CompleteEnd"],
            ["Goal_Complete_Start_Script", "LevelComplete"],
        ]),
    });
    const text = career.goalsScript(lvl, "x_career_goals", { skate: null, tape: null, flags: ["Scripted1"] });
    const lines = text.split("\n");
    const first = lines.find((l) => l.includes("Goal_Gaps_GenericParams"))!;
    assert.match(
        first,
        / view_goals_scripts=\{always_start=LevelStart\} view_goals_complete_scripts=\{always_start=LevelComplete\}/,
    );
    assert.match(
        lines.filter((l) => l.includes("Goal_Gaps_GenericParams"))[1]!,
        / view_goals_scripts=\{always_end=LevelStartEnd\}/,
    );
    assert.match(
        text,
        /goal_flags=\[got_1\][^\n]* view_goals_scripts=\{listed_start=S1Start\} view_goals_complete_scripts=\{listed_end=S1CompleteEnd\}/,
    );
    assert.deepEqual(career.goalScriptNames(lvl).sort(), [
        "LevelComplete",
        "LevelStart",
        "LevelStartEnd",
        "S1CompleteEnd",
        "S1Start",
    ]);
});

test("a competition's steps (round COMPS): the goal's comp_steps and the career scripts that run THPS3's sequences", () => {
    const params = new Map<number, qb.QbValue>([
        [qb.checksum("CameraJudgeFlyBy"), "Cam_CompJudge_FlyBy"],
        [qb.checksum("CompEndPeds"), "Ped_End"],
        [qb.checksum("Comp_CamJudged_Script"), new qb.Name(qb.checksum("CJR_Rio_Judge_CloseUp"))],
    ]);
    const l = level({
        competition: {
            params: "RioCompParams",
            scoreParams: "RioScoreParams",
            bronze: 80,
            silver: 85,
            gold: 90,
            bronzeScore: 25000,
            silverScore: 70000,
            goldScore: 120000,
            bail: 0.25,
            restartNode: "Trg_Restart_1P",
            competitors: [],
            steps: [
                { step: "judged", script: "CompEndRun", params, waitsFlow: false },
                { step: "heat_start", script: "Comp_Wait_RunStart_Setup", params, waitsFlow: true },
            ],
        },
    });
    assert.match(
        career.goalsScript(l, "rio_career_goals"),
        /comp_steps=\{judged=rio_comp_judged heat_start=rio_comp_heat_start\}\n/,
    );
    const names = new Map<number, string>([
        [qb.checksum("CameraJudgeFlyBy"), "CameraJudgeFlyBy"],
        [qb.checksum("CompEndPeds"), "CompEndPeds"],
        [qb.checksum("Comp_CamJudged_Script"), "Comp_CamJudged_Script"],
        [qb.checksum("CJR_Rio_Judge_CloseUp"), "CJR_Rio_Judge_CloseUp"],
    ]);
    const text = career.compStepsNs(l, "rio", names, new Set(["cam_compjudge_flyby"]));
    // (the level's camera as a name, a ped prefix stays a string; the flow's wait on the heat's start)
    assert.match(text, /script rio_comp_judged \{\n {4}CompEndRun \{\n/);
    assert.match(text, /CameraJudgeFlyBy=Cam_CompJudge_FlyBy\n/);
    assert.match(text, /CompEndPeds="Ped_End"\n/);
    assert.match(text, /Comp_CamJudged_Script=CJR_Rio_Judge_CloseUp\n/);
    assert.match(text, /script rio_comp_heat_start \{[^}]*\}\n {4}WaitForEvent type=thps3_game_flow_unpaused\n\}/);
    assert.doesNotMatch(text.split("script rio_comp_heat_start")[0]!, /WaitForEvent/);
    assert.deepEqual(career.compStepStrings(l).sort(), ["Cam_CompJudge_FlyBy", "Ped_End"]);
    assert.deepEqual(
        career.compStepScripts(l.competition!.steps, (v) => v === qb.checksum("CJR_Rio_Judge_CloseUp")),
        [qb.checksum("CJR_Rio_Judge_CloseUp")],
    );
});

test("a career level's unlock flag is its open flag in the career's scripts (T3CAS5)", () => {
    const c: career.Career = {
        levels: [level({}), level({ title: "Rio", loadScript: "load_rio", unlockFlag: "LEVEL_UNLOCKED_RIO" })],
        unlocks: new Map(),
        requirements: [],
        secrets: ["THPS3_secret_1"],
    };
    assert.deepEqual(
        levels.careerFlagRenames(c, (l) => (l === "load_rio" ? "rio" : null)),
        { LEVEL_UNLOCKED_RIO: "ported_career_open_rio" },
    );
    assert.equal(career.careerJson(c, new Map()).secrets_script, "Goal_UnlockingSecrets");
});
