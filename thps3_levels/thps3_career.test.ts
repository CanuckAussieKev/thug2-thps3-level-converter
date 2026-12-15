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

test("a goals level: classic score goals with THPS3's scores and texts", () => {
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
            '    AddGoal_HighScore unlimited_time classic_mode_goal score=10000 goal_text="Get a HIGH SCORE: 10,000 Points" view_goals_text="Get a HIGH SCORE: 10,000 Points"',
            '    AddGoal_SickScore unlimited_time classic_mode_goal score=60000 goal_text="A \\"SICK\\" one" view_goals_text="A \\"SICK\\" one"',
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
        /AddGoal_HighScore .* view_goals_text="High" view_goals_cameras=\[\{name=Cam_Goals frames=480 skippable=1\}\] view_goals_frames=120\n/,
    );
    // (the tape's camera isn't in the level: no cameras for it)
    assert.match(text, /AddGoal_SecretTape .* view_goals_text="Get the Secret Tape"\n/);
    assert.equal(career.goalCameraName(l, "Scripted1"), null);
    assert.equal(
        career.loadCamerasScript("foun", [{ name: "Cam_Goals", frames: 480 }]),
        'script LoadCameras {\n    LoadAsset "levels\\\\foun\\\\Cam_Goals.ska" desc=Cam_Goals\n}\n',
    );
    assert.equal(career.loadCamerasScript("foun", []), "");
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

test("the career's .qb: the custom skater's letter line and the tape as career nodes, THUG2's pick-up goals", () => {
    const names = new Map<number, string>();
    const name = (t: string): qb.Name => {
        names.set(qb.checksum(t), t);
        return new qb.Name(qb.checksum(t));
    };
    const node = (n: string, model: string, type?: string): qb.Struct =>
        new qb.Struct([
            [name("Position"), new qb.Vector("vector", [1, 2, 3])],
            [name("Name"), name(n)],
            [name("Class"), name("GameObject")],
            ...(type ? ([[name("Type"), name(type)]] as qb.Entry[]) : []),
            [null, name("AbsentInNetGames")],
            [name("model"), model],
            [name("TriggerScript"), name(`Foun${n}Script`)],
        ]);
    const array = [
        ...[..."SKATE"].map((l) => node(`TRG_Goal_LetterC_${l}`, `Letter_${l}`)),
        node("TRG_Goal_LetterA_S", "Letter_S"),
        node("TRG_Goal_Secret_Tape", "secret_tape", "Secret_Tape"),
        node("TRG_Stat_Point_D01", "Stat_Point"),
    ];
    const l = level({ texts: new Map([["Goal_SKATE_Text", "Collect | S-K-A-T-E"]]) });
    const c = career.careerLevelQb(l, "foun", array, names, {
        letterPrefix: "TRG_Goal_LetterC",
        tape: "TRG_Goal_Secret_Tape",
        statPoints: STAT_POINTS,
    });
    assert.deepEqual(
        c.goals.skate,
        [..."SKATE"].map((x) => `TRG_Goal_LetterC_${x}_Career`),
    );
    assert.equal(c.goals.tape, "TRG_Goal_Secret_Tape_Career");
    assert.equal(c.nodes, 6);
    assert.deepEqual([...c.models].sort(), ["Letter_A", "Letter_E", "Letter_K", "Letter_S", "Letter_T", "secret_tape"]);
    assert.match(
        c.text,
        /AddGoal_Skate unlimited_time classic_mode_goal S_obj_id=TRG_Goal_LetterC_S_Career .* goal_text="Collect S-K-A-T-E"/,
    );
    assert.match(
        c.text,
        /AddGoal_SecretTape unlimited_time classic_mode_goal secret_tape_id=TRG_Goal_Secret_Tape_Career/,
    );
    assert.match(c.text, /foun_career_nodes = \[/);
    // (NeverScript's escaped \: one in the compiled string, as the flags' gameobjects\flags\... models)
    assert.ok(c.text.includes('Model="THPS3_Goals\\\\letter_s\\\\letter_s.mdl"'));
    assert.match(c.text, /Type=Secret_Tape/);
    assert.doesNotMatch(c.text, /TriggerScript|CreatedAtStart|Stat_Point/);
    assert.deepEqual(career.goalIds(l, "foun", c.goals), ["foun_classic_goal_Skate", "foun_classic_goal_SecretTape"]);
    // (a competition level: no pick-ups)
    const comp = career.careerLevelQb(
        { ...l, competition: { competitors: [], steps: [] } as unknown as career.Competition },
        "si",
        array,
        names,
        {
            letterPrefix: "TRG_Goal_LetterC",
            tape: "TRG_Goal_Secret_Tape",
            statPoints: STAT_POINTS,
        },
    );
    assert.equal(comp.nodes, 0);
    assert.doesNotMatch(comp.text, /career_nodes/);
});

test("the career's .qb: the custom skater's stat points as career nodes the framework picks up, in every level", () => {
    const names = new Map<number, string>();
    const name = (t: string): qb.Name => {
        names.set(qb.checksum(t), t);
        return new qb.Name(qb.checksum(t));
    };
    const node = (n: string): qb.Struct =>
        new qb.Struct([
            [name("Position"), new qb.Vector("vector", [1, 2, 3])],
            [name("Name"), name(n)],
            [name("model"), "Stat_Point"],
            [name("TriggerScript"), name(`Foun${n}Script`)],
        ]);
    const array = [...STAT_POINTS, "TRG_Stat_Point_A01"].map(node);
    const rule = { letterPrefix: "TRG_Goal_LetterC", tape: "TRG_Goal_Secret_Tape", statPoints: STAT_POINTS };
    for (const comp of [null, { competitors: [], steps: [] } as unknown as career.Competition]) {
        const c = career.careerLevelQb({ ...level({}), competition: comp }, "foun", array, names, rule);
        assert.deepEqual(
            c.goals.statPoints,
            STAT_POINTS.map((p) => `${p}_Career`),
        );
        assert.equal(c.nodes, 5);
        assert.deepEqual([...c.models], ["Stat_Point"]);
        assert.match(
            c.text,
            /Name=TRG_Stat_Point_D03_Career\s.*?CreatedAtStart\s+TriggerScript=ported_career_stat_point/s,
        );
        assert.match(
            c.text,
            /params=\{\s+flag=foun_stat_point_3\s+flags=\[foun_stat_point_1, foun_stat_point_2, foun_stat_point_3, foun_stat_point_4, foun_stat_point_5\]\s+sound=gapsound\s+\}/,
        );
        assert.doesNotMatch(c.text, /TRG_Stat_Point_A01/);
    }
    // (a set not whole: left out, reported)
    const part = career.careerLevelQb(level({}), "foun", array.slice(1), names, rule);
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
    const first = lines.find((l) => l.includes("AddGoal_"))!;
    assert.match(
        first,
        / view_goals_scripts=\{always_start=LevelStart\} view_goals_complete_scripts=\{always_start=LevelComplete\}/,
    );
    assert.match(
        lines.find((l) => l.includes("AddGoal_ProScore"))!,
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
    assert.equal(career.careerJson(c, new Map())["secrets_script"], "Goal_UnlockingSecrets");
});
