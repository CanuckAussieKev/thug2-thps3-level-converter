// THPS3's career as a ported career (round CAREER3): read from THPS3's own global scripts, written as the career
// declaration (careers/thps3.json, the ported-career framework's format 1) and each career level's goals script in
// THUG2's classic-mode goal set (AddGoal_HighScore / ProScore / SickScore with classic_mode_goal, as THUG2's own classic
// levels add theirs) and THUG2's Competition goal (goal_competition's Goal_Comp_GenericParams).
//
// What comes from where (THPS3's Data\Scripts):
// - the career levels and their order: levels.qb master_level_list (level_name, load_script, unlock_flag); a level's
//   number: its load script's `CareerStartLevel level=LevelNum_<x>`;
// - a level's score goals: goal_scripts.qb StartRunScript, `if CareerLevelIs LevelNum_<x>` -> `SetScoreGoal score=<n>
//   goalscript=Got_<kind> Goal=GOAL_<kind>`, then `GameStart <x>GoalParams <x>ScoreParams` (the goals' texts: the
//   ScoreParams over the GoalParams over goal_scripts.qb's DefaultGoalParams, as GameStart's later structures win);
// - a competition level: StartRunScript's `CompIntroSequence <x>CompParams`; its medal points / scores / bail:
//   comp_scripts.qb CompIntroSequence's `CompIntroSequence2 <x>CompParams <x>ScoreParams` over DefaultCompParams;
// - the unlocks: goal_scripts.qb EndRun_CheckForLevelsOpen and Goal_CheckProVideoUnlock - nested `if
//   GoalsGreaterThan <n>` / `if MedalsGreaterThan <n>` around `UnlockNormalLvl S_Flag=<flag>`; the flag's level is
//   master_level_list's unlock_flag (THPS3.exe 0x0047A330: a level is locked while its unlock_flag is not set).
// The counting rules are THPS3.exe's: GoalsGreaterThan (0x0041C760) is true when the goals got in the levels that are
// not competitions (0x004BB0B0: the sum over the levels whose competition byte 0x008E8D7C[level] is 0 of the bits set in
// the level's goal words) are more than n; MedalsGreaterThan (0x0041C8E0) when the competition levels with any goal got
// (0x004BB0E0) are more than n. In the ported career a competition level has one goal (THUG2's Competition goal, won
// for places 1-3: goal_competition goal_comp_show_results), so "medals > n" is "more than n goals won in the
// competition levels" - both are the framework's goal-count unlock over a list of levels.
import { FormatError } from "thug2-level-converter-core/level_port/binio.ts";
import * as qb from "thug2-level-converter-core/level_port/qb.ts";
import { Float } from "thug2-level-converter-core/lib/numbers.ts";
import { decodeLatin1 } from "thug2-level-converter-core/lib/text.ts";
import {
    END_RUN_SCRIPT,
    type GoalLayerCreates,
    goalLayerMakes,
    RUN_START_SCRIPT,
    SECRETS_LIST,
    SECRETS_SCRIPT,
    START_RUN_SCRIPT,
} from "./thps3_career_scripts.ts";

// --- statements as words -------------------------------------------------------------------------------------------

export type Word =
    | { k: "name"; v: number }
    | { k: "int"; v: number }
    | { k: "float"; v: number }
    | { k: "str"; v: string }
    | { k: "op"; v: string };

const OPS: ReadonlyMap<number, string> = new Map([
    [0x07, "="],
    [0x25, "if"],
    [0x26, "else"],
    [0x28, "endif"],
    [0x39, "not"],
    [0x03, "{"],
    [0x04, "}"],
]);

// (round GOALFLOW) The sound THPS3 plays for a stat point: goal_scripts.qb Got_STAT_POINT's `PlaySound gapsound
// Vol=100` (the levels' own sound scripts load shared\gapsound; one that doesn't - Burnside, Roswell - was silent in
// THPS3 too).
export const STAT_POINT_SOUND = "gapsound";

export function words(statement: qb.Statement): Word[] {
    const out: Word[] = [];
    for (const [t, p] of statement) {
        if (t === 0x16) out.push({ k: "name", v: p.readUInt32LE(0) });
        else if (t === 0x17 || t === 0x18) out.push({ k: "int", v: p.readInt32LE(0) });
        else if (t === 0x1a) out.push({ k: "float", v: p.readFloatLE(0) });
        else if (t === 0x1b || t === 0x1c) out.push({ k: "str", v: decodeLatin1(qb.rstripNul(p)) });
        else out.push({ k: "op", v: OPS.get(t) ?? `t${t.toString(16)}` });
    }
    return out;
}

function isName(w: Word | undefined, name: string): boolean {
    return w !== undefined && w.k === "name" && w.v === qb.checksum(name);
}

// `key = value` pairs of a statement (after its command word).
function args(ws: readonly Word[]): Map<number, Word> {
    const out = new Map<number, Word>();
    for (let i = 0; i + 2 < ws.length; i++) {
        const [a, eq, b] = [ws[i]!, ws[i + 1]!, ws[i + 2]!];
        if (a.k === "name" && eq.k === "op" && eq.v === "=") out.set(a.v, b);
    }
    return out;
}

// --- reading THPS3's career ----------------------------------------------------------------------------------------

export type ScoreKind = "HighScore" | "ProScore" | "SickScore";
export const SCORE_KINDS: readonly ScoreKind[] = ["HighScore", "ProScore", "SickScore"];

export interface ScoreGoal {
    kind: ScoreKind;
    score: number;
    text: string; // THPS3's goal text (its | is a line break)
}

export interface Competition {
    params: string; // <x>CompParams
    scoreParams: string; // <x>ScoreParams
    bronze: number;
    silver: number;
    gold: number;
    bronzeScore: number;
    silverScore: number;
    goldScore: number;
    bail: number;
    restartNode: string | null; // CompWaypointStart
    competitors: string[]; // the other skaters: THPS3's pros' display names (readCompetitors)
    steps: CompStep[]; // (round COMPS) THPS3's competition sequences this level's game flow runs (readCompSteps)
}

// (round COMPS) THPS3's competition, step by step: its game flow (gameflow.qb StandardGameFlow / GameFlow_StartRun,
// judges.qb, goal_scripts.qb StartRunScript -> comp_scripts.qb CompIntroSequence) calls, in each competition level's
// `if CareerLevelIs LevelNum_<x>` branch, one of comp_scripts.qb's sequences with the level's <x>CompParams (and
// <x>ScoreParams): the rules' cameras at the level's start (CompIntroSequence2), the skater at the start waiting for X
// before each heat (Comp_Wait_RunStart_Setup - the flow paused until the sequence's Unpause_Game_Flow), the judges'
// fly-by while the judges' scores show (CompEndRun), the skater judged while the standings show (CompEndRun_Leaders,
// then CompEndRun_LeadersDone) and the final results by place (placing_screen: CompEndSequence_1st / _2nd / _3rd /
// _Lose). Those sequences play the level's own cameras (the CompParams' Camera* strings) and run the level's scripts the
// CompParams name (Comp_CamJudged_Script...). The table records which script of the flow calls which sequence (the
// THPS3 data the step is read from); the step names are the ported career's (the goal's comp_steps - the content
// pipeline's goal_competition overlay runs each at THUG2's matching point).
export interface CompStep {
    step: string; // the ported career's name of the step (COMP_FLOW)
    script: string; // the comp_scripts.qb sequence
    params: Map<number, qb.QbValue>; // its parameters: DefaultCompParams under the call's structures
    waitsFlow: boolean; // the calling flow pauses after it (pause_game_flow) until the sequence unpauses it
}
export const COMP_FLOW: readonly { step: string; caller: string; script: string }[] = [
    { step: "intro", caller: "CompIntroSequence", script: "CompIntroSequence2" },
    { step: "heat_start", caller: "GameFlow_StartRun", script: "Comp_Wait_RunStart_Setup" },
    { step: "judged", caller: "new_judge_screen_gameflow_task", script: "CompEndRun" },
    { step: "leaders", caller: "leader_screen_gameflow", script: "CompEndRun_Leaders" },
    { step: "leaders_done", caller: "leader_screen_gameflow_task", script: "CompEndRun_LeadersDone" },
    { step: "end_1", caller: "placing_screen", script: "CompEndSequence_1st" },
    { step: "end_2", caller: "placing_screen", script: "CompEndSequence_2nd" },
    { step: "end_3", caller: "placing_screen", script: "CompEndSequence_3rd" },
    { step: "end_lose", caller: "placing_screen", script: "CompEndSequence_Lose" },
];
// THPS3's game flow pause (gameflow.qb pause_game_flow / unpause_game_flow): the flow waits until a sequence it started
// unpauses it.
const PAUSE_FLOW = "pause_game_flow";

// The steps of the competition level `levelNum` whose parameters are `params` (<x>CompParams): each COMP_FLOW call the
// caller makes in its `if CareerLevelIs <levelNum>` branch (at any depth) with `params` among its structures.
export function readCompSteps(g: Globals, levelNum: string, params: string): CompStep[] {
    const out: CompStep[] = [];
    for (const flow of COMP_FLOW) {
        const statements = g.maybeScript(flow.caller);
        if (statements === null) continue;
        let level: string | null = null;
        let depth = 0;
        let levelDepth = 0;
        let found: CompStep | null = null;
        for (const ws of statements) {
            const first = ws[0];
            if (first?.k === "op" && first.v === "if") {
                depth++;
                if (isName(ws[1], "CareerLevelIs") && ws[2]?.k === "name") {
                    level = g.name(ws[2].v);
                    levelDepth = depth;
                }
                continue;
            }
            if (first?.k === "op" && first.v === "endif") {
                if (depth === levelDepth) level = null;
                depth--;
                continue;
            }
            if (found !== null && isName(first, PAUSE_FLOW)) found.waitsFlow = true;
            if (level !== levelNum || !isName(first, flow.script)) continue;
            const structs = ws.slice(1).flatMap((w) => (w.k === "name" ? [g.name(w.v)] : []));
            if (!structs.includes(params)) continue;
            found = {
                step: flow.step,
                script: flow.script,
                params: merged(g, ["DefaultCompParams", ...structs]),
                waitsFlow: false,
            };
            out.push(found);
        }
    }
    return out;
}

// The names of the scripts a step's parameters name (Comp_CamJudged_Script, CompSkaterWaitStart...), NullScript left
// out: the level scripts the sequences run (`<Comp_CamJudged_Script>`, `MakeSkaterGoto <CompSkaterWaitStart>`).
export function compStepScripts(steps: readonly CompStep[], isScript: (v: number) => boolean): number[] {
    const out = new Set<number>();
    for (const s of steps)
        for (const v of s.params.values())
            if (v instanceof qb.Name && v.value !== qb.checksum("NullScript") && isScript(v.value)) out.add(v.value);
    return [...out];
}

// The career's script of a step: `<level>_comp_<step>`.
export function compStepScriptName(thug2Level: string, step: string): string {
    return `${thug2Level}_comp_${step}`;
}

// The career's scripts that run the steps (NeverScript): each calls the sequence with its parameters - a string naming
// one of the level's cameras (`cameras`: their THPS3 names in lower case) as that camera's name, THUG2's
// PlaySkaterCamAnim reading a checksum - and, for a step the flow waits on, waits for the sequence's Unpause_Game_Flow
// (UNPAUSE_FLOW_EVENT).
export const UNPAUSE_FLOW_EVENT = "thps3_game_flow_unpaused";
export function compStepsNs(
    level: CareerLevel,
    thug2Level: string,
    names: ReadonlyMap<number, string>,
    cameras: ReadonlySet<string>,
): string {
    const c = level.competition;
    if (c === null) return "";
    const lines: string[] = [];
    for (const s of c.steps) {
        const entries: qb.Entry[] = [];
        for (const [k, v] of s.params) {
            const value = typeof v === "string" && cameras.has(v.toLowerCase()) ? new qb.Name(qb.checksum(v)) : v;
            entries.push([new qb.Name(k), value]);
        }
        const own = new Map(names);
        for (const v of s.params.values())
            if (typeof v === "string" && cameras.has(v.toLowerCase())) own.set(qb.checksum(v), v);
        lines.push(`script ${compStepScriptName(thug2Level, s.step)} {`);
        lines.push(`    ${s.script} ${qb.toNs(new qb.Struct(entries), own, 1)}`);
        if (s.waitsFlow) lines.push(`    WaitForEvent type=${UNPAUSE_FLOW_EVENT}`);
        lines.push("}");
    }
    return `${lines.join("\n")}\n`;
}

// The camera names a level's competition steps give (the CompParams' strings) - those the level's .bsp has are its
// cameras (compStepsNs).
export function compStepStrings(level: CareerLevel): string[] {
    const out = new Set<string>();
    for (const s of level.competition?.steps ?? [])
        for (const v of s.params.values()) if (typeof v === "string") out.add(v);
    return [...out];
}

export interface CareerLevel {
    title: string; // level_name
    loadScript: string; // THPS3's load script (load_foun)
    levelNum: string; // LevelNum_Foundry
    unlockFlag: string | null;
    scores: ScoreGoal[]; // a goals level's
    texts: Map<string, string>; // the goals' texts by THPS3's key (Goal_SKATE_Text...)
    scripts: Map<string, string>; // the goal parameters' scripts by THPS3's key (Goal_Start_Script...), NullScript's left out
    competition: Competition | null;
}

export interface Threshold {
    what: "goals" | "medals";
    greaterThan: number;
}

export interface Career {
    levels: CareerLevel[]; // StartRunScript's levels, in master_level_list's order
    unlocks: Map<string, Threshold[]>; // unlock flag -> every threshold around its UnlockNormalLvl
    requirements: { level: string; count: number; what: string }[]; // mainmenu.qb UnlockRequirements (the menu's text)
    // (round T3CAS5) goal_scripts.qb SecretScripts: the scripts THPS3.exe's UnlockNextSecret runs, one per secret given
    // (thps3_career_scripts.ts UNLOCK_NEXT_SECRET), in order
    secrets: string[];
}

class Globals {
    readonly names = new Map<number, string>();
    private readonly qbs: readonly qb.QbFile[];
    constructor(qbs: readonly qb.QbFile[]) {
        this.qbs = qbs;
        for (const q of qbs) for (const [k, v] of q.names) if (!this.names.has(k)) this.names.set(k, v);
    }
    value(name: string): qb.QbValue | undefined {
        for (const q of this.qbs) {
            const v = q.get(name);
            if (v !== undefined) return v;
        }
        return undefined;
    }
    script(name: string): Word[][] {
        const s = this.maybeScript(name);
        if (s === null) throw new FormatError(`THPS3's ${name} script not found`);
        return s;
    }
    maybeScript(name: string): Word[][] | null {
        for (const q of this.qbs) {
            const s = q.scripts.get(qb.checksum(name));
            if (s !== undefined) return s.map(words);
        }
        return null;
    }
    name(v: number): string {
        const n = this.names.get(v);
        if (n === undefined) throw new FormatError(`THPS3 checksum ${v.toString(16)} has no name`);
        return n;
    }
    struct(name: string): qb.Struct {
        const v = this.value(name);
        if (!(v instanceof qb.Struct)) throw new FormatError(`THPS3's ${name} is not a structure`);
        return v;
    }
}

function num(v: qb.QbValue | undefined, what: string): number {
    if (typeof v === "number") return v;
    if (v instanceof Float) return v.value;
    throw new FormatError(`${what}: not a number`);
}

// The structures' entries merged, later ones winning (a script's parameters given as several structures).
function merged(g: Globals, structs: readonly string[]): Map<number, qb.QbValue> {
    const out = new Map<number, qb.QbValue>();
    for (const s of structs) for (const [k, v] of g.struct(s).entries) if (k !== null) out.set(k.value, v);
    return out;
}

// `if CareerLevelIs LevelNum_<x>` branches of a script: LevelNum name -> the branch's statements.
function levelBranches(g: Globals, script: string): Map<string, Word[][]> {
    const out = new Map<string, Word[][]>();
    let current: Word[][] | null = null;
    let depth = 0;
    for (const ws of g.script(script)) {
        const first = ws[0];
        if (first?.k === "op" && first.v === "if") {
            if (current === null && isName(ws[1], "CareerLevelIs") && ws[2]?.k === "name") {
                current = [];
                out.set(g.name(ws[2].v), current);
                depth = 1;
                continue;
            }
            depth++;
        } else if (first?.k === "op" && first.v === "endif" && current !== null) {
            if (--depth === 0) {
                current = null;
                continue;
            }
        }
        current?.push(ws);
    }
    return out;
}

// The skaters that compete against the player in THPS3's competitions: master_skater_list's pros that are available from
// the start - is_pro and no unlock_flag (the nine secret characters, Darth Maul to X - Ray, carry one; the custom skater
// is not a pro). THPS3's competition draws its competitors from its own profile list (round CAREER3's reading of its
// competition start); the display names are the list's display_name.
export function readCompetitors(qbs: readonly qb.QbFile[]): string[] {
    const list = new Globals(qbs).value("master_skater_list");
    if (!Array.isArray(list)) throw new FormatError("THPS3's master_skater_list not found");
    const out: string[] = [];
    for (const entry of list) {
        if (!(entry instanceof qb.Struct) || entry.get("is_pro") !== 1 || entry.get("unlock_flag") !== undefined)
            continue;
        const name = entry.get("display_name");
        if (typeof name !== "string")
            throw new FormatError("THPS3's master_skater_list: a skater without a display_name");
        out.push(name);
    }
    return out;
}

export function readCareer(qbs: readonly qb.QbFile[]): Career {
    const g = new Globals(qbs);
    const competitors = readCompetitors(qbs);
    const start = levelBranches(g, "StartRunScript");
    const compIntro = levelBranches(g, "CompIntroSequence");
    const list = g.value("master_level_list");
    if (!Array.isArray(list)) throw new FormatError("THPS3's master_level_list not found");
    const levels: CareerLevel[] = [];
    for (const entry of list) {
        if (!(entry instanceof qb.Struct)) continue;
        const load = entry.get("load_script");
        const title = entry.get("level_name");
        if (!(load instanceof qb.Name) || typeof title !== "string") continue;
        const loadScript = g.name(load.value);
        // (a load script that isn't a script - the park editor's custom_park - has no career)
        const careerStart = (g.maybeScript(loadScript) ?? [])
            .find((ws) => isName(ws[0], "CareerStartLevel"))
            ?.find((w, i, all) => i > 0 && all[i - 1]!.k === "op" && w.k === "name");
        if (careerStart?.k !== "name") continue;
        const levelNum = g.name(careerStart.v);
        const branch = start.get(levelNum);
        if (branch === undefined) continue; // (no career run: the tutorials, the secret levels)
        const flag = entry.get("unlock_flag");
        const level: CareerLevel = {
            title,
            loadScript,
            levelNum,
            unlockFlag: flag instanceof qb.Name ? g.name(flag.value) : null,
            scores: [],
            texts: new Map(),
            scripts: new Map(),
            competition: null,
        };
        for (const ws of branch) {
            if (isName(ws[0], "SetScoreGoal")) {
                const a = args(ws);
                const score = a.get(qb.checksum("score"));
                const goal = a.get(qb.checksum("Goal"));
                const kind = SCORE_KINDS.find((k) => goal?.k === "name" && goal.v === qb.checksum(`GOAL_${k}`));
                if (score?.k !== "int" || kind === undefined)
                    throw new FormatError(`StartRunScript ${levelNum}: a SetScoreGoal not read`);
                level.scores.push({ kind, score: score.v, text: "" });
            } else if (isName(ws[0], "GameStart")) {
                const structs = ["DefaultGoalParams", ...ws.slice(1).map((w) => (w.k === "name" ? g.name(w.v) : ""))];
                for (const [k, v] of merged(
                    g,
                    structs.filter((s) => s),
                ))
                    if (typeof v === "string") level.texts.set(g.name(k), v);
                    else if (v instanceof qb.Name && g.name(v.value) !== "NullScript")
                        level.scripts.set(g.name(k), g.name(v.value));
            } else if (isName(ws[0], "CompIntroSequence")) {
                const intro = compIntro.get(levelNum)?.find((s) => isName(s[0], "CompIntroSequence2"));
                if (intro === undefined) throw new FormatError(`CompIntroSequence: no ${levelNum} branch`);
                const structs = intro.slice(1).map((w) => (w.k === "name" ? g.name(w.v) : ""));
                const m = merged(g, ["DefaultCompParams", ...structs]);
                const get = (key: string): number => num(m.get(qb.checksum(key)), `${structs[0]} ${key}`);
                const restart = m.get(qb.checksum("CompWaypointStart"));
                level.competition = {
                    params: structs[0] ?? "",
                    scoreParams: structs[1] ?? "",
                    bronze: get("Bronze"),
                    silver: get("Silver"),
                    gold: get("Gold"),
                    bronzeScore: get("Bronze_Score"),
                    silverScore: get("Silver_Score"),
                    goldScore: get("Gold_Score"),
                    bail: get("Bail"),
                    restartNode: restart instanceof qb.Name ? g.name(restart.value) : null,
                    competitors,
                    steps: readCompSteps(g, levelNum, structs[0] ?? ""),
                };
            }
        }
        for (const s of level.scores) s.text = level.texts.get(`Goal_${s.kind}_Text`) ?? "";
        levels.push(level);
    }
    const secretList = g.value(SECRETS_LIST);
    const secrets = Array.isArray(secretList)
        ? secretList.filter((v): v is qb.Name => v instanceof qb.Name).map((v) => g.name(v.value))
        : [];
    return { levels, unlocks: readUnlocks(g), requirements: readRequirements(g), secrets };
}

// (round T3COMP) THPS3's script that opens a level and says so - goal_scripts.qb UnlockNormalLvl S_Name=<title>
// S_Flag=<flag>: the unlock_level stream, "New Level Unlocked" and the level's name in THPS3's newThing styles, "Press X
// to Continue". THPS3 runs it where the levels a run opened are checked (EndRun_CheckForLevelsOpen, below): at the
// run's end (EndGame) and after a competition's medal (CompEndSequence_*) - never mid-run. The career names it
// (`unlock_script`) and its levels' career .qb carry it; the pipeline's ported_career_show_unlocks runs it there.
export const UNLOCK_SCRIPT = "UnlockNormalLvl";
export const UNLOCK_SOURCE = "goal_scripts.qb"; // (its file)

// Each UnlockNormalLvl's flag with the GoalsGreaterThan / MedalsGreaterThan conditions around it (an `else` branch's
// condition is the negation: none of THPS3's unlocks sits in one, and a threshold read there is refused).
function readUnlocks(g: Globals): Map<string, Threshold[]> {
    const out = new Map<string, Threshold[]>();
    for (const script of ["EndRun_CheckForLevelsOpen", "Goal_CheckProVideoUnlock"]) {
        const stack: { t: Threshold | null; inElse: boolean }[] = [];
        for (const ws of g.script(script)) {
            const first = ws[0];
            if (first?.k === "op" && first.v === "if") {
                const what = isName(ws[1], "GoalsGreaterThan")
                    ? "goals"
                    : isName(ws[1], "MedalsGreaterThan")
                      ? "medals"
                      : null;
                const n = ws[2];
                stack.push({
                    t: what !== null && n?.k === "int" ? { what, greaterThan: n.v } : null,
                    inElse: false,
                });
            } else if (first?.k === "op" && first.v === "else") {
                stack[stack.length - 1]!.inElse = true;
            } else if (first?.k === "op" && first.v === "endif") {
                stack.pop();
            } else if (isName(first, UNLOCK_SCRIPT)) {
                const flag = args(ws).get(qb.checksum("S_Flag"));
                if (flag?.k !== "name") throw new FormatError(`${script}: an UnlockNormalLvl without S_Flag`);
                if (stack.some((s) => s.t !== null && s.inElse))
                    throw new FormatError(`${script}: an unlock in the else of a goal / medal condition`);
                out.set(
                    g.name(flag.v),
                    stack.flatMap((s) => (s.t ? [s.t] : [])),
                );
            }
        }
    }
    return out;
}

function readRequirements(g: Globals): { level: string; count: number; what: string }[] {
    const list = g.value("UnlockRequirements");
    if (!Array.isArray(list)) return [];
    // ({level=LevelNum_Canada 3 Goals}...: the level select's "%d goals / medals for next level", THPS3.exe 0x00414250)
    const out: { level: string; count: number; what: string }[] = [];
    for (const e of list) {
        if (!(e instanceof qb.Struct)) continue;
        const level = e.get("level");
        const count = e.entries.find(([k, v]) => k === null && typeof v === "number")?.[1];
        const what = e.entries.find(([k, v]) => k === null && v instanceof qb.Name)?.[1];
        if (level instanceof qb.Name && typeof count === "number" && what instanceof qb.Name)
            out.push({ level: g.name(level.value), count, what: g.name(what.value) });
    }
    return out;
}

// The menu's requirements (UnlockRequirements) against the unlock scripts' last condition for each level: the
// differences (none in THPS3's data - both say the same).
export function requirementMismatches(career: Career): string[] {
    const out: string[] = [];
    for (const r of career.requirements) {
        const level = career.levels.find((l) => l.levelNum === r.level);
        const thresholds = level?.unlockFlag ? career.unlocks.get(level.unlockFlag) : undefined;
        const last = thresholds?.[thresholds.length - 1];
        const what = r.what.toLowerCase().startsWith("medal") ? "medals" : "goals";
        if (last === undefined || last.what !== what || last.greaterThan + 1 !== r.count)
            out.push(
                `${r.level}: the menu says ${r.count} ${r.what}, the unlock script ${JSON.stringify(last ?? null)}`,
            );
    }
    return out;
}

// --- the ported career ---------------------------------------------------------------------------------------------

// THPS3's text in THUG2's goal text: its | (a line break in THPS3's goal list) read as a space.
export function goalText(text: string): string {
    return text.replace(/\s*\|\s*/g, " ").trim();
}

function nsString(text: string): string {
    return `"${text.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
}

function nsNumber(n: number): string {
    // (a float as the qb has it: Math.fround keeps THPS3's 0.35 as the 32-bit value it was)
    if (Number.isInteger(n)) return String(n);
    return String(Number(Math.fround(n).toPrecision(7)));
}

// THPS3.exe 0x00434030: a career run's time is the mode's default_time_limit (mode_career 120, gamemode.qb), but 60
// seconds in a competition (IsCompetition, 0x00420690: career mode and the level's competition byte).
export const COMPETITION_RUN_SECONDS = 60;

// The camera THPS3's GameStart (goal_scripts.qb) plays while it lists a goal at the run's start - the goal
// parameters' CameraStart ("Cam_Goals": the level's fly-over) under the score goals and S-K-A-T-E, CameraTape under the
// tape, CameraTrickspotStreet under the (street) trick spot, CameraScripted<n> under the scripted goals. THUG2's classic
// intro (classic_mode_menu.qb PlayClassicIntroCameras) plays a goal's view_goals_cameras while it shows the goal; a goal
// whose camera is the one before's keeps it playing (round C3RUN).
export type GoalCameraKind = ScoreKind | "Skate" | "SecretTape" | FlagGoal;
export const GOAL_CAMERA: Readonly<Record<GoalCameraKind, string>> = {
    HighScore: "CameraStart",
    ProScore: "CameraStart",
    SickScore: "CameraStart",
    Skate: "CameraStart",
    SecretTape: "CameraTape",
    TrickSpot: "CameraTrickspotStreet",
    Scripted1: "CameraScripted1",
    Scripted2: "CameraScripted2",
    Scripted3: "CameraScripted3",
};

// A camera the career's level loads (its LoadCameras - thps3_cameras.ts makes the .ska from the level's .bsp).
export interface CareerCamera {
    name: string; // the asset's name: THPS3's (the goal parameters' string, e.g. Cam_Goals)
    frames: number; // its length in 60ths of a second
}

// THPS3's camera name for a goal of the level (its goal parameters' CameraStart...), or null.
export function goalCameraName(level: CareerLevel, kind: GoalCameraKind): string | null {
    return level.texts.get(GOAL_CAMERA[kind]) ?? null;
}

// How long THPS3's GameStart shows a goal at the run's start, in frames (each goal's `repeat <n>` of one frame, ended
// sooner by its camera's end): the score goals and S-K-A-T-E 120 each, under one CameraStart played once across them
// (Foundry's Cam_Goals: 480 frames, the four goals' 4 x 120), the tape 200, the trick spot 150, a scripted goal until
// its camera ends (no count). THUG2's classic intro shows every goal 180 frames: with that, Cam_Goals ended in the third
// score goal and S-K-A-T-E started it again from the beginning (round SUBHOUSES). `view_goals_frames` gives the
// intro THPS3's (make_menu_level's classic_mode_menu overlay reads it - ported_careers.ts).
const GOAL_FRAMES: Readonly<Partial<Record<GoalCameraKind, number>>> = {
    HighScore: 120,
    ProScore: 120,
    SickScore: 120,
    Skate: 120,
    SecretTape: 200,
    TrickSpot: 150,
};

// ` view_goals_cameras=[...] view_goals_frames=<n>` for a goal whose camera the level has ("" for none).
// (`cameraKey`: THPS3's goal parameter naming the camera, when not the kind's own - TRICKSPOT_VERT_CAMERA)
function viewCameras(
    level: CareerLevel,
    kind: GoalCameraKind,
    cameras: ReadonlyMap<string, CareerCamera>,
    cameraKey: string = GOAL_CAMERA[kind],
): string {
    const name = level.texts.get(cameraKey) ?? null;
    const camera = name === null ? undefined : cameras.get(name.toLowerCase());
    return camera === undefined
        ? ""
        : ` view_goals_cameras=[{name=${camera.name} frames=${camera.frames} skippable=1}] view_goals_frames=${
              GOAL_FRAMES[kind] ?? camera.frames
          }`;
}

// The scripts THPS3's goal parameters name and its GameStart / EndGame (goal_scripts.qb) run around the goals' cameras
// (round THPS3GOALS): the run's start - `< Goal_Start_Script` before the fly-over, `< Goal_Start_End_Script` after the
// score goals and S-K-A-T-E, `< Goal_Trickspot_Start_Script` before the trick spot's camera, `< Goal_Scripted<n>_Start_Script`
// once its camera has started and `< Goal_Scripted<n>_End_Script` when it has ended (both only for a goal not yet got) -
// and the run's end: `< Goal_Complete_Start_Script` before the cameras, `< Goal_Scripted<n>_Complete_Start_Script` /
// `_Complete_End_Script` around a goal just got's. They set the level up for the cameras: Airport's
// CPF_AP_GoalStartScript makes its areas and shows them (a restart had hidden EndArea - the fly-over saw holes),
// Canada's close-ups put the bully and the grommets in view... THUG2's classic intro (PlayClassicIntroCameras) ran none.
// Goal_End_Script and Goal_Complete_End_Script, which some levels set, run nowhere in THPS3 (no script names them and
// the executable holds neither checksum). Each goes on the goal it runs with: `view_goals_scripts` (the start) and
// `view_goals_complete_scripts` (the end), {listed_start listed_end} for the goal while it is listed, {always_start always_end}
// whether it is listed or not (the level's own: on its first goal / the last of its score goals and S-K-A-T-E). The
// classic intro's overlay runs them (make_menu_level - ported_careers.ts).
type GoalScriptSlot = "listed_start" | "listed_end" | "always_start" | "always_end";
const SCRIPTED: readonly FlagGoal[] = ["Scripted1", "Scripted2", "Scripted3"];
const GOAL_SCRIPTS: readonly {
    key: string;
    goal: GoalCameraKind | "first" | "lastScore";
    complete: boolean;
    slot: GoalScriptSlot;
}[] = [
    { key: "Goal_Start_Script", goal: "first", complete: false, slot: "always_start" },
    { key: "Goal_Start_End_Script", goal: "lastScore", complete: false, slot: "always_end" },
    { key: "Goal_Trickspot_Start_Script", goal: "TrickSpot", complete: false, slot: "listed_start" },
    ...SCRIPTED.flatMap((g) => [
        { key: `Goal_${g}_Start_Script`, goal: g, complete: false, slot: "listed_start" as const },
        { key: `Goal_${g}_End_Script`, goal: g, complete: false, slot: "listed_end" as const },
        { key: `Goal_${g}_Complete_Start_Script`, goal: g, complete: true, slot: "listed_start" as const },
        { key: `Goal_${g}_Complete_End_Script`, goal: g, complete: true, slot: "listed_end" as const },
    ]),
    { key: "Goal_Complete_Start_Script", goal: "first", complete: true, slot: "always_start" },
];

// The goal scripts of a level (GOAL_SCRIPTS) its career runs: their names.
export function goalScriptNames(level: CareerLevel): string[] {
    return GOAL_SCRIPTS.map((s) => level.scripts.get(s.key)).filter((n): n is string => n !== undefined);
}

// ` view_goals_scripts={...} view_goals_complete_scripts={...}` of goal `kind` ("" for none); `order`: the goals in the
// order the goals script adds them.
function goalScripts(
    level: CareerLevel,
    kind: GoalCameraKind | "Competition",
    order: readonly (GoalCameraKind | "Competition")[],
): string {
    const scores = order.filter((k) => k === "HighScore" || k === "ProScore" || k === "SickScore" || k === "Skate");
    const out: string[] = [];
    for (const complete of [false, true]) {
        const fields: string[] = [];
        for (const s of GOAL_SCRIPTS) {
            if (s.complete !== complete) continue;
            const name = level.scripts.get(s.key);
            if (name === undefined) continue;
            const owner = s.goal === "first" ? order[0] : s.goal === "lastScore" ? (scores.at(-1) ?? order[0]) : s.goal;
            if (owner === kind) fields.push(`${s.slot}=${name}`);
        }
        if (fields.length)
            out.push(` ${complete ? "view_goals_complete_scripts" : "view_goals_scripts"}={${fields.join(" ")}}`);
    }
    return out.join("");
}

// A career level's goals script (NeverScript), `name`: the script's name; `goals`: its pick-up goals (careerLevelQb);
// `cameras`: the level's cameras the career loads, by name in lower case.
export function goalsScript(
    level: CareerLevel,
    name: string,
    goals: LevelGoals = NO_GOALS,
    cameras: ReadonlyMap<string, CareerCamera> = new Map(),
): string {
    const lines = [`script ${name} {`];
    const order: (GoalCameraKind | "Competition")[] = [
        ...level.scores.map((s) => s.kind),
        ...(goals.skate !== null ? (["Skate"] as const) : []),
        ...(goals.tape !== null ? (["SecretTape"] as const) : []),
        ...goals.flags,
        ...(level.competition !== null ? (["Competition"] as const) : []),
    ];
    const scripts = (kind: GoalCameraKind | "Competition"): string => goalScripts(level, kind, order);
    // (round REACH-T3GOALS, port decision D-146) THPS3's own goal layer wins the goals - its score goals
    // (PortedCareer_SetScoreGoal), its pick-ups' Got_ scripts, its level scripts' Got_TrickSpot / Got_Scripted<n>, each
    // ending in THPS3's SetGoal (PortedCareer_SetGoalWon). The goal manager keeps each as a record of its own: the goal's
    // id (<level>_classic_goal_<kind>: the save's goal bits, the level menus, View Goals), its text and cameras, one flag
    // nothing sets (THUG2's gaps goal - its classic goals' record without a test of its own).
    const record = (
        kind: GoalCameraKind,
        textKey: string | null,
        rawText = "",
        cameraKey = GOAL_CAMERA[kind],
    ): void => {
        const text = nsString(goalText(textKey === null ? rawText : (level.texts.get(textKey) ?? "")));
        lines.push(
            `    GoalManager_CreateGoalName goal_type="${kind}" classic_mode_goal`,
            `    GoalManager_AddGoal name=<goal_id> {`,
            `        params={Goal_Gaps_GenericParams unlimited_time classic_mode_goal goal_text=${text} view_goals_text=${text} goal_flags=[got_1]${viewCameras(level, kind, cameras, cameraKey)}${scripts(kind)}}`,
            `    }`,
        );
    };
    for (const s of level.scores) record(s.kind, null, s.text);
    if (goals.skate !== null) record("Skate", "Goal_SKATE_Text");
    if (goals.tape !== null) record("SecretTape", "Goal_Tape_Text");
    for (const kind of goals.flags) {
        const vert = kind === "TrickSpot" ? level.texts.get(TRICKSPOT_VERT_TEXT) : undefined;
        if (vert === undefined) {
            record(kind, FLAG_GOAL_TEXT[kind]);
            continue;
        }
        lines.push("    if ProfileEquals trickstyle=vert {");
        record(kind, TRICKSPOT_VERT_TEXT, "", TRICKSPOT_VERT_CAMERA);
        lines.push("    } else {");
        record(kind, FLAG_GOAL_TEXT[kind]);
        lines.push("    }");
    }
    const c = level.competition;
    if (c !== null) {
        lines.push(
            `    GoalManager_CreateGoalName goal_type="Competition" classic_mode_goal`,
            `    GoalManager_AddGoal name=<goal_id> {`,
            `        params={Goal_Comp_GenericParams`,
            `            classic_mode_goal`,
            // (THPS3's pros take the other places; goal_comp_activate shuffles the array - THUG2's own profiles
            // are what the standings show without it)
            ...(c.competitors.length > 0
                ? [`            leader_board_names=[${c.competitors.map(nsString).join(", ")}]`]
                : []),
            `            goal_text="Medal the Competition"`,
            `            view_goals_text="Medal the Competition"`,
            `            time=${COMPETITION_RUN_SECONDS}`,
            `            bronze=${nsNumber(c.bronze)} silver=${nsNumber(c.silver)} gold=${nsNumber(c.gold)}`,
            `            bronze_score=${c.bronzeScore} silver_score=${c.silverScore} gold_score=${c.goldScore}`,
            `            bail=${nsNumber(c.bail)}${scripts("Competition")}`,
            ...(c.restartNode !== null ? [`            restart_node=${c.restartNode}`] : []),
            // (round COMPS: THPS3's competition sequences, run by the goal_competition overlay at THUG2's points)
            ...(c.steps.length
                ? [
                      `            comp_steps={${c.steps.map((s) => `${s.step}=${compStepScriptName(name.replace(/_career_goals$/, ""), s.step)}`).join(" ")}}`,
                  ]
                : []),
            `        }`,
            `    }`,
        );
    }
    lines.push("}", "");
    return lines.join("\n");
}

// The goal ids a goals script adds (GoalManager_CreateGoalName with classic_mode_goal: <level>_classic_goal_<type>;
// AddGoal_Skate's type is "Skate", AddGoal_SecretTape's "SecretTape" - goal_utilities.qb).
export function goalIds(level: CareerLevel, thug2Level: string, goals: LevelGoals = NO_GOALS): string[] {
    const types = [
        ...level.scores.map((s) => s.kind as string),
        ...(goals.skate !== null ? ["Skate"] : []),
        ...(goals.tape !== null ? ["SecretTape"] : []),
        ...goals.flags,
        ...(level.competition ? ["Competition"] : []),
    ];
    return types.map((t) => `${thug2Level}_classic_goal_${t}`);
}

export interface PortedLevel {
    level: string; // THUG2's level name (levels.json)
    loadScript: string; // THUG2's load script (Load_<x>)
    goals?: LevelGoals; // what its career .qb adds (careerLevelQb; none: no career .qb)
    nodes?: number; // its career .qb's nodes (careerLevelQb; not given: the pick-ups decide)
}

// --- the career's own .qb per level (round CAREER3b) -----------------------------------------------------------------

// The trick spot and the scripted goals: THPS3's goal numbers 4, 6-8 (goal_scripts.qb GOAL_TRICKSPOT,
// GOAL_SCRIPTED1-3), completed by the level scripts' calls to Got_TrickSpot / Got_Scripted<n>.
export type FlagGoal = "TrickSpot" | "Scripted1" | "Scripted2" | "Scripted3";
export const FLAG_GOALS: readonly FlagGoal[] = ["TrickSpot", "Scripted1", "Scripted2", "Scripted3"];
// (the trick spot's text in the goal record: the street one, and the vert one for a vert skater -
// TRICKSPOT_VERT_TEXT; round TWINTH26, D-29)
export const FLAG_GOAL_TEXT: Readonly<Record<FlagGoal, string>> = {
    TrickSpot: "Goal_TrickspotStreet_Text",
    Scripted1: "Goal_Scripted1_Text",
    Scripted2: "Goal_Scripted2_Text",
    Scripted3: "Goal_Scripted3_Text",
};

// (round TWINTH26, D-29) The trick spot goal's text for a vert skater. THPS3's goal scripts pick the trick spot's text
// by the skater's trickstyle wherever they show it (goal_scripts.qb: the goal message, the goal list, the got-goal
// list - `if ProfileEquals trickstyle = vert ... Goal_TrickspotVert_Text`, `trickstyle = street ...
// Goal_TrickspotStreet_Text`). The career's goals script asks the same when it makes the goal record: ProfileEquals
// asks the current profile while there's no skater object yet (engine fact profile_equals_as_source, THPS3.exe
// 0x00421440 / 0x004AD590), so the record - and View Goals - carries the career skater's text.
export const TRICKSPOT_VERT_TEXT = "Goal_TrickspotVert_Text";
// (and its camera: THPS3's GameStart plays CameraTrickspotVert for a vert skater, CameraTrickspotStreet for a street one)
export const TRICKSPOT_VERT_CAMERA = "CameraTrickspotVert";

export interface LevelGoals {
    skate: string[] | null; // the career's letter nodes, S K A T E
    tape: string | null; // the career's tape node
    flags: FlagGoal[];
    statPoints?: string[]; // the career's stat point nodes (the ported career's flags they set: statPointFlag)
    deck?: string; // (round CAREERUI) the career's deck icon node (the flag it sets: deckFlag)
}

// (round CAREERUI) The career flag a level's deck icon sets once got (THPS3's GOAL_DECK level flag - its level screen's
// "Deck: Yes / No").
export function deckFlag(thug2Level: string): string {
    return `${thug2Level.toLowerCase()}_deck`;
}

// The career flag a level's stat point <n> (1..5) sets once got (PortedCareer_SetFlag - the career's save; THPS3's
// GOAL_STAT_POINT<n> level flag).
export function statPointFlag(thug2Level: string, n: number): string {
    return `${thug2Level.toLowerCase()}_stat_point_${n}`;
}
export const NO_GOALS: LevelGoals = { skate: null, tape: null, flags: [] };

// Whether a level has the career's pick-ups, read from the custom skater's set. THPS3 picks them by skater
// (goal_scripts.qb SetUpSkaterDefaults: each pro's SKATE_LINE1-3 / DECK_ICON1-3 / STAT_SET_A-D flags; CreateSkateLines2
// creates the letter line of the set flag, `Create prefix="TRG_Goal_Letter<A-C>"`; CreateSecretTape creates its one
// tape). (round TWINTH25, port decision D-29) The career does too: every set's nodes are ported (careerLevelQb's
// `creates`) and the career copy leaves ProfileEquals to the engine, so the player's pro takes its own set at each run's
// start. The goals script runs at load, before there's a skater to ask: the goal records and the save's flags need
// only whether the level has letters, stat points and a deck, which every set answers alike - the custom skater's
// (`if ProfileEquals is_custom`) is the one read.
// The custom skater's stat point set (STAT_SET_D): CreateTrickPoints2 creates `TRG_Stat_Point_<set><n>` unless its
// GOAL_STAT_POINT<n> flag is set - five per level, in that order (round C3STATS).
export interface PickupRule {
    letterPrefix: string; // TRG_Goal_LetterC
    tape: string; // TRG_Goal_Secret_Tape
    statPoints: string[]; // TRG_Stat_Point_D01..D05, GOAL_STAT_POINT1..5's
    deck?: string; // (round CAREERUI) TRG_Goal_Deck_1 - CreateDeckIcon's node of the custom skater's DECK_ICON<n>
}

export function readPickupRule(qbs: readonly qb.QbFile[]): PickupRule {
    const g = new Globals(qbs);
    const flags: string[] = [];
    let depth = -1; // (>= 0: inside the is_custom branch)
    for (const ws of g.script("SetUpSkaterDefaults")) {
        const first = ws[0];
        if (first?.k === "op" && first.v === "if") {
            if (depth < 0 && isName(ws[1], "ProfileEquals") && isName(ws[2], "is_custom")) depth = 0;
            else if (depth >= 0) depth++;
        } else if (first?.k === "op" && first.v === "endif" && depth >= 0) {
            depth--;
        } else if (depth >= 0 && isName(first, "SetFlag")) {
            const f = args(ws).get(qb.checksum("flag"));
            if (f?.k === "name") flags.push(g.name(f.v));
        }
    }
    let condition: string | null = null;
    let letterPrefix: string | null = null;
    for (const ws of g.script("CreateSkateLines2")) {
        const first = ws[0];
        if (first?.k === "op" && first.v === "if" && isName(ws[1], "GetFlag")) {
            const f = args(ws).get(qb.checksum("flag"));
            condition = f?.k === "name" ? g.name(f.v) : null;
        } else if (first?.k === "op" && first.v === "endif") {
            condition = null;
        } else if (isName(first, "Create") && condition !== null && flags.includes(condition)) {
            const p = args(ws).get(qb.checksum("prefix"));
            if (p?.k === "str") letterPrefix = p.v;
        }
    }
    let tape: string | null = null;
    for (const ws of g.script("CreateSecretTape")) {
        const n = isName(ws[0], "Create") ? args(ws).get(qb.checksum("name")) : undefined;
        if (n?.k === "name") tape = g.name(n.v);
    }
    if (letterPrefix === null || tape === null)
        throw new FormatError("goal_scripts.qb: the custom skater's letter line or the secret tape not read");
    // (CreateTrickPoints2: `if GetFlag flag=STAT_SET_<x>` around `if GetFlag flag=GOAL_STAT_POINT<n> else Create
    // name=<node> endif` - the conditions open around each Create read from a stack)
    const statPoints: string[] = [];
    const open: (string | null)[] = [];
    for (const ws of g.script("CreateTrickPoints2")) {
        const first = ws[0];
        if (first?.k === "op" && first.v === "if") {
            const f = isName(ws[1], "GetFlag") ? args(ws).get(qb.checksum("flag")) : undefined;
            open.push(f?.k === "name" ? g.name(f.v) : null);
        } else if (first?.k === "op" && first.v === "endif") {
            open.pop();
        } else if (isName(first, "Create")) {
            const n = args(ws).get(qb.checksum("name"));
            const set = open.find((f) => f !== null && flags.includes(f));
            const point = open.map((f) => /^GOAL_STAT_POINT([1-9])$/i.exec(f ?? "")?.[1]).find((x) => x !== undefined);
            if (n?.k === "name" && set !== undefined && point !== undefined)
                statPoints[Number(point) - 1] = g.name(n.v);
        }
    }
    if (statPoints.length === 0 || statPoints.some((p) => p === undefined))
        throw new FormatError("goal_scripts.qb: the custom skater's stat points not read (CreateTrickPoints2)");
    // (round CAREERUI: CreateDeckIcon - `if GetFlag flag=DECK_ICON<n>` around `Create name=TRG_Goal_Deck_<n>`, inside its
    // `if GetFlag flag=GOAL_DECK else`: the deck of the custom skater's DECK_ICON flag)
    let deck: string | undefined;
    const deckOpen: (string | null)[] = [];
    for (const ws of g.script("CreateDeckIcon")) {
        const first = ws[0];
        if (first?.k === "op" && first.v === "if") {
            const f = isName(ws[1], "GetFlag") ? args(ws).get(qb.checksum("flag")) : undefined;
            deckOpen.push(f?.k === "name" ? g.name(f.v) : null);
        } else if (first?.k === "op" && first.v === "endif") {
            deckOpen.pop();
        } else if (isName(first, "Create")) {
            const n = args(ws).get(qb.checksum("name"));
            if (n?.k === "name" && deckOpen.some((f) => f !== null && flags.includes(f))) deck = g.name(n.v);
        }
    }
    return { letterPrefix, tape, statPoints, ...(deck !== undefined ? { deck } : {}) };
}

// --- the career's stats (round C3STATS) ----------------------------------------------------------------------------

// THPS3's stats (the profiles' fields).
export const THPS3_STATS = [
    "air",
    "hangtime",
    "ollie",
    "speed",
    "spin",
    "switch",
    "rail_balance",
    "lip_balance",
    "manual_balance",
] as const;

export interface CareerStats {
    start: Record<string, number>; // THPS3's stats, each one's starting value
    points_available: number; // the stat points to spend at the start
    // THPS3's stats screen's rows, in its order (round CAREERPHYSICS): casmenu.qb's cas_stats_children (each row's
    // text) beside cas_stats_display_children (each row's stat: its request_stat_change field_id); THPS3 has no
    // descriptions
    names: { name: string; label: string }[];
    // (round CAREERRULES) the lowest a stat is lowered to on THPS3's stats screen (STAT_FLOOR)
    floor: number;
    source: string;
}

// THPS3's stats screen lowers a stat to its element's `lower`: the stats element's setup (THPS3.exe 0x004D3640) reads
// lower / upper from its menu entry, 0 / 10 when not given - casmenu.qb's cas_stats_display_children give neither -, and
// its step down (0x004D3B5B - 0x004D3BB1) stops at it; ApplyStatChange (0x004BCF10) refuses only a rise without the
// points. Every skater, the custom one too, can lower a stat to 0: THPS3's own floor (SOURCE_STAT_FLOOR).
export const SOURCE_STAT_FLOOR = 0;
// The ported career's floor is 5 - the user's choice, a deliberate difference from THPS3's 0 (docs/careers
// differences.md "Career rules"): no stat of the career, under its game's physics or THUG2's, is lowered below 5.
export const STAT_FLOOR = 5;

// THPS3's physics.qb: staged as careers/<PHYSICS_FILE> (the career's `physics`, the pipeline's career_physics.ts).
export const PHYSICS_FILE = "thps3_physics.qb";

// (round PHYSDIFF) Where THPS3's engine itself - its code, not its physics.qb's values - worked differently from
// THUG2's: the career's `physics.engine`, flags the engine's career_physics.h EngineDifference reads while the career
// runs. Each is THPS3.exe's code at the address beside it.
export const PHYSICS_ENGINE: readonly string[] = [
    "wobble_from_manual_params", // 0x004B29E0: the anim wobble ManualParams' (at set-up / reset, 0x004AB3A0 / 0x004ACA10)
    "no_robot_rail", // 0x00489C30: a grind's start without a robot rail's time and nudge
    "speed_cap_whole_velocity", // 0x0049E260: the speed limits on the whole velocity, its horizontal part in vert air
    "air_jump_only_in_vert_air", // 0x0049F850: the air jump speeds only in vert air
    "air_lean_in_vert_air", // 0x0049CB60: the air lean without a vert air test
    "upright_at_any_tilt", // 0x0049CE20: kept upright without the 0.95 tilt test
    "bash_counts_every_press", // 0x004B4800: the bash counts Triangle's presses too
    "no_brake_while_turning", // 0x0049D950: down and left / right never brakes above 50
    "wallride_no_top_landing", // 0x004A38C0: a wall ride's feeler ahead finding no wall: into the air
    "air_spin_before_lean", // 0x004A25A0: in the air the spin (0x0049C4C0) before the lean (0x0049CB60)
    "break_vert_keeps_up_speed", // 0x0049D3F0: pushing off vert leaves the upward speed unscaled
    "vert_wall_no_lowering", // 0x004A25A0: a vert wall followed without the lower search, at the hit's height
    "vert_wall_any_normal", // 0x004A25A0: a vert wall followed onto any face found
    "air_step_up_when_rising", // 0x004A0640 / 0x004A25A0: the air step-up only while rising, onto the hit point; never landed on after it; its down feeler, when it hits while not rising, left as the landing feeler (0x004A076D skips the restore)
    "no_air_side_collision", // 0x004A25A0: no side feelers in the air (0x004A1520 only from the ground update)
    "ceiling_onto_hit", // 0x004A0F20: slid along a ceiling into something, onto the hit point itself
    "bonk_backs_off_wall", // 0x004A08A0: a bonk turns the facing along the wall and puts the skater back off it
    "no_air_ledge_snap", // 0x004A08A0: no snap up onto a ledge from the air
    "wallride_while_tricking", // 0x004A08A0: the wall ride tried mid-trick or bailing too
    "wall_lean_push_right_time", // 0x004A1160: the wall lean push timed from right's press when both are held
    "side_feelers_every_side", // 0x004A1900: the side feelers probe every side, no 500 ms test of the opposite side
    "wall_ahead_onto_hit", // 0x004A03D0: riding into a skatable slope, onto the hit itself
    "wall_bounce_always_flails", // 0x0049FF00: a wall bounce flails at any speed
    "no_rail_corner_transfer", // 0x004A4610: off a rail's end straight off, the next rail only in a custom park
    "rail_leaves_at_any_face", // 0x004A4A60: off a rail into any face, those flagged 0x1000 too
    "no_rail_feeler_going_on", // 0x004A4A60: no feeler ahead on a rail going on (only in a custom park)
    "rail_overshoot_always_carried", // 0x004A4A60: past a rail node, the overshoot carried on even onto a shorter segment
    "regrind_any_alignment", // 0x004A60F0: soon after a rail, another rail at any angle (the alignment only in a custom park)
    "no_rail_end_distance_check", // 0x004A60F0: another rail is new whatever its ends (the 6 apart only in a custom park)
    "lip_facing_up_by_allow_angle", // 0x004A60F0: a lip trick facing up by more than LipAllowAngle, no override
    "rail_velocity_not_levelled", // 0x004A60F0: onto a rail fast, the air velocity not turned level first
    "rail_snap_straight_down_unaligned", // 0x004965D0: falling straight down, a rail counts as not lining up (half the snap reach)
    "same_grind_whole_rail", // 0x00496D70 (from 0x00489C30): a grind anywhere on the last grind's rail is the same rail
    "balance_start_by_kind_only", // 0x004B052E: DoBalanceTrick reads kind, buttons, tweak, flip check only (manual and nose manual two kinds)
    "adjust_balance_manual_only", // 0x004B0220: AdjustBalance changes the manual's balance whatever the trick
    "balance_cleared_at_reset", // 0x004ACFE0 (KillSkater 0x004AD380): the skater's reset clears every balance
    "exception_ends_balance", // 0x0049A550: an exception the skater takes ends its balance trick, but SetExceptionThatPreservesBalanceTrick's
    "bonk_no_object_push", // 0x004A08A0: an air bonk has no push from a moving object hit
    "ground_turn_float_rate", // 0x0049C130: the ground turn's rate a float, the velocity turned by rate x frame unrounded
    "ground_snap_acos_unclamped", // 0x0049ED30 (_CIacos at 0x0049F1DC): kept to the ground when the turn's acos is past [-1, 1]
    "upright_while_rotating", // 0x004A25A0: kept upright (0x0049CE20) unless in vert air - while the display turns too
    "turns_before_grind", // 0x004A8620: a script's Rotate turns (0x004A5C20) right after the state, before try_grind (0x004A60F0)
    "turn_fixed_rate", // 0x004A5C20: a Rotate turn steps (degrees / duration) x pi x frame / 180 each frame until its time is up - no last step cut
    "flip_mirrors_pose", // 0x00504080 / 0x00504B10: the pose mirrored by the skater's flip as it is now (0x00502D00 at once), the playing animation too
    "cheat_frame_time", // 0x004A8A21-0x004A8AAE: the skater's frame times Matrix_speed in the air (CheatMatrix / CHEAT_MATRIX), times Sim_speed with CHEAT_SIM
    "script_after_tricks", // 0x004A8620: the skater's script (0x00427940) after the trick checks (0x0049B160 / 0x0049ACA0 / 0x0049AF40 / 0x0049B7E0), before the bash and the state's step
    "wait_since_start", // 0x00413830 (Wait): a timed wait (n frames as n x 16.666666 ms) is set against the clock (0x00428000) and ends once that much has passed (0x00427940 case 2)
    "ground_step_runs_on", // 0x004A2130: no state test after the move loop - the turn 0x0049C130, along the facing 0x0049E5E0, the side collisions 0x004A1520, the lean 0x004A1160, the turn round 0x0049D740 and the jump 0x0049F330 run on the frame the ground ends too
    "renderware_collision", // 0x0051D690: RenderWare's line-triangle test - a face met up to 1e-5 of its size past its edges (det x -1e-5 .. det x 1.00001, det > 1e-8) - and its normal (v1 - v0) x (v2 - v0) made unit by the table inverse square root 0x00558BB0 (the table 0x00558D00), unit only to about 6e-5; the skater's up taken from it as it is
    "ground_kept_at_contact", // 0x004A7120 (0x004A7395-0x004A73B7): the frame's last ground feeler puts a skater more than 0.001 under the ground on its hit, no 0.001 over it
    "uber_frig_straight_back", // 0x004A7120 (0x004A76CF-0x004A76EE): no ground under the skater at the frame's end - back at the frame's start exactly, the velocity negated (0x004A7750), no offset per try, no nudge; never on a rail outside the park editor (0x004A76BB)
    "ground_backwards_undoes_turn", // 0x0049E5E0 (0x0049E6A8-0x0049E70F), from the ground step 0x004A2130: rolling backwards (the unit velocity against the facing) after the turn 0x0049C130, both matrices back to the display matrix the update began with (saved at 0x004A8816) - the frame's turn undone - then the velocity along that facing
    "turn_angle_acos_unclamped", // 0x0040FFB0 (_CIacos at 0x004100F9 unclamped): the turn about an axis NaN when its unit vectors' dot product came out past 1 by rounding - the side collisions' turn along a wall (0x004A1A00 at 0x004A1DEC), the turn down a slope (0x0049DA80 at 0x0049DB4D) and the turn to face along a vert ramp (0x0049C4C0 at 0x0049C895) then take their whole rate for the frame, the way positive
    "play_anim_steps_at_once", // 0x005043F0 (PlayAnim 0x0048D570 -> 0x00482110) ends with the animation's frame step (0x005291B0 with 0x00502EE0 at 0x005045AE) and the skater update's end steps it again (0x004A8E10 -> 0x00503D40): a new animation is 2 frames in after its first frame - its WaitAnim / AnimFinished a frame sooner
    "bash_sets_speed", // 0x004B4800 (from the skater update at 0x004A888F while +0x5FB9 is set, -> 0x00482BD0): the bash sets the animation's speed every frame it is on - 1 + presses x BashSpeedupFactor, at most BashMaxPercentSpeedup % - when 0.05 or more off; the skater's reset turns it on (0x004ACFE0 at 0x004AD1F3)
    "turn_angle_in_place", // 0x0040FFB0 (from 0x004A1A00 at 0x004A1DEC, 0x0049DA80 at 0x0049DB4D, 0x0049C4C0 at 0x0049C895): the turn about an axis normalises the axis and flattens / normalises both directions in place - the skater's up and forward rows passed to it come back so
    "gravity_after_spin", // 0x004A25A0: the air step takes its gravity (0x0049F670 with the hang stat, from 0x004A25DD) after the spin 0x0049C4C0, the lean 0x0049CB60 and keeping upright 0x0049CE20 - a spin that fills the special meter (0x0049C4C0 at 0x0049CB43 -> the score 0x00436300) gives the special's stats to that frame's fall
    "static_world_only", // 0x0049FC80 (-> 0x004129B0 -> 0x00412910 -> RenderWare's world intersection 0x0051D190): the skater's collision meets the world's sectors only - its moving objects are clumps, never collided with (vehicles: their own box test 0x00484C00 -> 0x0048AB90) - so nothing moving is solid to it (user_foundry 1380: Foundry's bucket's underside, solid in the port, turned the fall into the cooling vat round)
    "exceptions_at_object_step", // 0x0048F930 -> 0x0048F8C0: an event only marks the object's exception record; the object's exception step (0x0048F820, the skater's update at 0x004A8B22 after the rail and lip test) runs it, a ClearExceptions before drops it (user_foundry 1912: the Ollied of a jump let go on the frame the skater reached a lip, dropped by LipTrick's ClearExceptions)
    "jump_speed_before_take_off", // 0x0049F850: the Jump member adds its speed (pushed off along the drawn normal +0x87D4 in vert air going down) before the take-off - from the ground the jump trigger (0x0049D070) and the vert air start 0x0049D1B0, which turns the velocity up the ramp again (t3_lipseq 301)
    "ped_ai_own_streams", // (port decision D-104) THPS3's generator (0x0040E470 / 0x0040E4C0) is drawn only by THPS3's own code - the skater (its balance 0x00489E70), its scripts' random choices, its people's and cars' path code (0x00488910, 0x00483A50); the port's stand-ins for people THPS3 ran no script of their own for (pedestrian(): THUG2's ped AI) draw from streams of their own
    "terrain_sound_own_streams", // (port decision D-106) 0x00412F40 plays a terrain sound by the one entry SetTerrainSfxProperties (0x00417E80 -> 0x00412CA0) gave the terrain for the table (found by 0x00412E30) - nothing in its call tree draws from the generator; the port plays THUG2's terrain tables, whose choice among a soundAction array draws (THUG2 0x00444760): it draws from streams of its own
    "anim_wait_keeps_other_waits", // (round PHYS25) the skater update checks its WaitAnim (+0x628, 0x004A8894-0x004A891F) only while the script waits (wait type +0x394 = 4): a script no longer waiting has the flag cleared and is left alone; THUG2's 0x0047E030 lets the script go whatever it waits on
    "frame_end_feeler_plumb", // (round PHYS26) the end-of-frame ground feeler (0x004A7120) from the position 0.001 along the up (0x0058DB70) and 8 above (0x0058EA2C) to 4800 below (0x0058EA28); THUG2's 0x004F8420 starts it 0.01 along the up and ends it uber_frig_current_height x 12 below
];

function statNames(g: Globals): CareerStats["names"] {
    const labels = g.value("cas_stats_children");
    const rows = g.value("cas_stats_display_children");
    if (!Array.isArray(labels) || !Array.isArray(rows) || labels.length !== rows.length)
        throw new FormatError("casmenu.qb: cas_stats_children / cas_stats_display_children not read");
    const byChecksum = new Map<number, string>(THPS3_STATS.map((s) => [qb.checksum(s), s]));
    const out: CareerStats["names"] = [];
    for (let i = 0; i < rows.length; i++) {
        const labelRow = labels[i];
        const row = rows[i];
        const label = labelRow instanceof qb.Struct ? labelRow.get("text") : undefined;
        const handlers = row instanceof qb.Struct ? row.get("eventhandlers") : undefined;
        let stat: string | undefined;
        for (const h of Array.isArray(handlers) ? handlers : []) {
            const params = h instanceof qb.Struct ? h.get("params") : undefined;
            const field = params instanceof qb.Struct ? params.get("field_id") : undefined;
            if (field instanceof qb.Name) stat ??= byChecksum.get(field.value);
        }
        if (stat === undefined || typeof label !== "string")
            throw new FormatError(`casmenu.qb: the stats screen's row ${i} isn't one of THPS3's stats`);
        out.push({ name: stat, label });
    }
    if (out.length !== THPS3_STATS.length) throw new FormatError(`casmenu.qb: ${out.length} stat rows, 9 expected`);
    return out;
}

// (round PHYS17) The skater's exception list: THPS3.exe makes the skater's exception records once, in the order of the
// global `Exceptions` (tricks.qb; 0x004ABA60 -> 0x0048FB70), and its exception step (0x0048F820) runs the reached ones
// in that order - the career's physics `exceptions`, the engine's exceptions_at_object_step order. Empty without it.
export function readExceptionOrder(qbs: readonly qb.QbFile[]): string[] {
    const g = new Globals(qbs);
    const list = g.value("Exceptions");
    if (!Array.isArray(list)) return [];
    return list.flatMap((v) => (v instanceof qb.Name ? [g.name(v.value)] : []));
}

// The career's starting stats: the custom skater's (skater_profile.qb master_skater_list, name=custom - the skater the
// career's pick-ups are THPS3's for, PickupRule), its points_available too: THPS3's nine stats (round CAREERPHYSICS:
// hangtime with them, no run or flip_speed - the career plays on THPS3's physics). A stat point (AwardStatPoint, THPS3.exe 0x00424700 ->
// 0x004BCBB0) adds one to points_available; ApplyStatChange (0x00424770 -> 0x004BCF10) moves points between it and a
// stat - a rise refused without the points, a fall gives them back - within the stats menu element's range, 0..10
// (0x004D3640: lower 0, upper 10, delta 1), as THUG2's classic stats screen does (stats_change_menu_right / _left).
export function readCareerStats(qbs: readonly qb.QbFile[]): CareerStats {
    const g = new Globals(qbs);
    const list = g.value("master_skater_list");
    const custom = Array.isArray(list)
        ? list.find(
              (s): s is qb.Struct =>
                  s instanceof qb.Struct &&
                  s.get("name") instanceof qb.Name &&
                  (s.get("name") as qb.Name).value === qb.checksum("custom"),
          )
        : undefined;
    if (custom === undefined) throw new FormatError("skater_profile.qb: master_skater_list's custom skater not found");
    const start: Record<string, number> = {};
    for (const stat of THPS3_STATS) start[stat] = num(custom.get(stat), `the custom skater's ${stat}`);
    return {
        start,
        points_available: num(custom.get("points_available"), "the custom skater's points_available"),
        names: statNames(g),
        floor: STAT_FLOOR,
        source: "scripts/skater_profile.qb master_skater_list (name=custom); scripts/casmenu.qb cas_stats_children, cas_stats_display_children; THPS3.exe AwardStatPoint 0x004BCBB0, ApplyStatChange 0x004BCF10, the stats element's range 0x004D3640",
    };
}

// (round PERSKATER) Every skater of master_skater_list's own starting stats and points_available, by its name (lower case):
// THPS3 kept each skater's stats in its own `info` (0x004BC950), a pro's starting from its own.
export function readSkaterStarts(qbs: readonly qb.QbFile[]): Record<string, Record<string, number>> {
    const g = new Globals(qbs);
    const list = g.value("master_skater_list");
    const out: Record<string, Record<string, number>> = {};
    for (const s of Array.isArray(list) ? list : []) {
        const name = s instanceof qb.Struct ? s.get("name") : undefined;
        const text = name instanceof qb.Name ? g.names.get(name.value) : undefined;
        if (!(s instanceof qb.Struct) || text === undefined) continue;
        const own: Record<string, number> = {};
        for (const stat of [...THPS3_STATS, "points_available"]) {
            const v = s.get(stat);
            if (typeof v === "number" && Number.isInteger(v)) own[stat] = v;
        }
        out[text.toLowerCase()] = own;
    }
    return out;
}

// A career node's name: THPS3's with _Career (the level's own node of THPS3's name stays as free skate has it -
// TP-69 keeps the pick-ups there without a model; PortedCareer_AddNodes refuses a name the level has).
export function careerNodeName(thps3Name: string): string {
    return `${thps3Name}_Career`;
}

// The models' folder in the overlay (models\<folder>\<model>\<model>.mdl).
export const GOAL_MODELS_FOLDER = "THPS3_Goals";

export function goalModelPath(model: string): string {
    const stem = model.toLowerCase();
    return `${GOAL_MODELS_FOLDER}\\${stem}\\${stem}.mdl`;
}

export interface CareerQb {
    text: string; // NeverScript: the goals script, the career's nodes (and scripts)
    goals: LevelGoals;
    nodes: number; // career nodes written (0: no career_nodes array)
    models: Set<string>; // THPS3's Data\Models names the nodes draw
    usedCameras: string[]; // the cameras its goals name (CareerCamera.name)
    report: string[];
}

// The career's .qb of a level: its goals script, `<level>_career_nodes` (the custom skater's letters and the tape -
// PickupRule - as THPS3's nodes have them, with THPS3's own models, no trigger script: THUG2's goals make and pick
// them up), and `extra` (the career's scripts).
// The trick spot and the scripted goals of a level: those its goal parameters have a text for (a goals level's; the
// competitions' have none of their own).
export function flagGoalsOf(level: CareerLevel): FlagGoal[] {
    if (level.competition !== null) return [];
    return FLAG_GOALS.filter((kind) => level.texts.has(FLAG_GOAL_TEXT[kind]));
}

export function careerLevelQb(
    level: CareerLevel,
    thug2Level: string,
    nodeArray: qb.QbValue | undefined,
    names: ReadonlyMap<number, string>,
    rule: PickupRule,
    flagGoals: readonly FlagGoal[] = [],
    extra = "",
    extraNodes: readonly string[] = [], // (more career nodes as NeverScript - round CAREER3c's peds)
    cameras: ReadonlyMap<string, CareerCamera> = new Map(), // (the level's cameras the career loads - round C3RUN)
    // (round REACH-T3GOALS, D-146: the nodes THPS3's goal layer makes - careerScripts.goalLayerCreates)
    creates: GoalLayerCreates = { names: new Set(), prefixes: [] },
): CareerQb {
    const report: string[] = [];
    const goals: LevelGoals = { skate: null, tape: null, flags: [...flagGoals] };
    const own = new Map<number, string>();
    const key = (text: string): qb.Name => {
        const v = qb.checksum(text);
        own.set(v, text);
        return new qb.Name(v);
    };
    const made: qb.Struct[] = [];
    const models = new Set<string>();
    const letters = new Map<string, qb.Struct>();
    let tape: qb.Struct | null = null;
    const statNodes = new Map<number, qb.Struct>(); // (rule.statPoints' index -> its node)
    let deckNode: qb.Struct | null = null;
    const prefix = rule.letterPrefix.toLowerCase();
    for (const node of Array.isArray(nodeArray) ? nodeArray : []) {
        if (!(node instanceof qb.Struct)) continue;
        const n = node.get("Name");
        const model = node.get("model");
        if (!(n instanceof qb.Name) || typeof model !== "string") continue;
        const name = names.get(n.value) ?? "";
        const letter = /^letter_([skate])$/i.exec(model)?.[1]?.toUpperCase();
        if (letter !== undefined && name.toLowerCase().startsWith(prefix)) letters.set(letter, node);
        if (n.value === qb.checksum(rule.tape)) tape = node;
        const stat = rule.statPoints.findIndex((p) => qb.checksum(p) === n.value);
        if (stat >= 0) statNodes.set(stat, node);
        if (rule.deck !== undefined && n.value === qb.checksum(rule.deck)) deckNode = node;
    }
    // (round REACH-T3GOALS, port decision D-146) THPS3's goal layer runs in the career: every GameObject node it makes
    // (`creates` - its Create name= / prefix= statements) is a career node, THPS3's own: its name (in place of the
    // level's node of that name - PortedCareer_AddNodes), its model (THPS3_Goals), its Type, its CreatedAtStart, its
    // TriggerScript (the career copy's - Goal_SKATE_Letter_S, Goal_Stat_Point, Goal_Deck_Icon, Goal_Secret_Tape...: they
    // set the pick-ups' exceptions, THPS3's Got_ scripts count them). Every set - the letters of each SKATE_LINE, the
    // stat points of each STAT_SET, each DECK_ICON - as THPS3's level has them; SetUpSkaterDefaults picks the skater's.
    const ownNode = (node: qb.Struct): string => {
        const thps3Name = names.get((node.get("Name") as qb.Name).value)!;
        const model = node.get("model");
        const type = node.get("Type");
        const script = node.get("TriggerScript");
        if (typeof model === "string") models.add(model);
        made.push(
            new qb.Struct([
                [key("Position"), node.get("Position")!],
                [key("Angles"), node.get("Angles") ?? new qb.Vector("vector", [0.0, 0.0, 0.0])],
                [key("Name"), key(thps3Name)],
                [key("Class"), key("GameObject")],
                ...(type instanceof qb.Name ? ([[key("Type"), key(names.get(type.value)!)]] as qb.Entry[]) : []),
                ...(typeof model === "string" ? ([[key("Model"), goalModelPath(model)]] as qb.Entry[]) : []),
                ...(node.hasFlag("CreatedAtStart") ? ([[null, key("CreatedAtStart")]] as qb.Entry[]) : []),
                [null, key("AbsentInNetGames")],
                ...(script instanceof qb.Name && names.has(script.value)
                    ? ([[key("TriggerScript"), key(names.get(script.value)!)]] as qb.Entry[])
                    : []),
            ]),
        );
        return thps3Name;
    };
    const careerNode = (node: qb.Struct): string => names.get((node.get("Name") as qb.Name).value)!;
    for (const node of Array.isArray(nodeArray) ? nodeArray : []) {
        if (!(node instanceof qb.Struct)) continue;
        const n = node.get("Name");
        const cls = node.get("Class");
        if (!(n instanceof qb.Name) || !(cls instanceof qb.Name) || cls.value !== qb.checksum("GameObject")) continue;
        if (goalLayerMakes(creates, n.value, names.get(n.value) ?? "")) ownNode(node);
    }
    if (level.competition === null) {
        if ([..."SKATE"].every((l) => letters.has(l))) {
            goals.skate = [..."SKATE"].map((l) => careerNode(letters.get(l)!));
        } else if (letters.size || level.texts.has("Goal_SKATE_Text")) {
            report.push(`career: S-K-A-T-E left out - ${rule.letterPrefix}_* has ${letters.size} of the 5 letters`);
        }
        if (tape !== null) goals.tape = careerNode(tape);
        else report.push(`career: the secret tape left out - no ${rule.tape} node`);
    }
    // The custom skater's stat points (every career level's, the competitions' too: CreateTrickPoints2 runs in every
    // career level's run) and deck icon (CreateDeckIcon, not in the competitions): the level's screen counts the flags
    // THPS3's Got_STAT_POINT / Got_Deck_Icon set (their GOAL_STAT_POINT<n> / GOAL_DECK - the career's flags statPointFlag
    // / deckFlag, careerRewrites' levelFlags)
    if (statNodes.size === rule.statPoints.length) {
        goals.statPoints = rule.statPoints.map((_, i) => careerNode(statNodes.get(i)!));
    } else if (statNodes.size) {
        report.push(`career: stat points left out - ${statNodes.size} of the ${rule.statPoints.length} nodes`);
    }
    if (deckNode !== null && level.competition === null) {
        goals.deck = careerNode(deckNode);
    } else if (rule.deck !== undefined && level.competition === null) {
        report.push(`career: the deck icon left out - no ${rule.deck} node`);
    }
    const lines = [goalsScript(level, `${thug2Level}_career_goals`, goals, cameras)];
    const kinds: GoalCameraKind[] = [
        ...level.scores.map((sc) => sc.kind),
        ...(goals.skate !== null ? (["Skate"] as const) : []),
        ...(goals.tape !== null ? (["SecretTape"] as const) : []),
        ...goals.flags,
    ];
    const usedCameras = kinds.flatMap((kind) => {
        const cameraName = goalCameraName(level, kind);
        const camera = cameraName === null ? undefined : cameras.get(cameraName.toLowerCase());
        return camera === undefined ? [] : [camera.name];
    });
    // (round COMPS: the competition's sequences and the cameras their parameters name)
    const compCameras = compStepStrings(level).flatMap((s) => {
        const camera = cameras.get(s.toLowerCase());
        return camera === undefined ? [] : [camera.name];
    });
    usedCameras.push(...compCameras);
    // (round REACH-T3GOALS2) and every other camera its goal parameters name (DefaultGoalParams under the level's: THPS3's
    // own GameStart / EndGame play them - CameraLevelEnd, the goals' Camera...Complete): before, only the records' goal
    // cameras were loaded and EndGame's others played nothing
    for (const value of level.texts.values()) {
        const camera = cameras.get(value.toLowerCase());
        if (camera !== undefined && !usedCameras.includes(camera.name)) usedCameras.push(camera.name);
    }
    if (level.competition !== null)
        lines.push(compStepsNs(level, thug2Level, names, new Set(compCameras.map((n) => n.toLowerCase()))));
    if (made.length || extraNodes.length) {
        lines.push(`${thug2Level}_career_nodes = [`);
        for (const s of made) lines.push(`    ${qb.toNs(s, own, 1)}`);
        for (const s of extraNodes) lines.push(`    ${s}`);
        lines.push("]", "");
    }
    if (extra) lines.push(extra);
    return { text: lines.join("\n"), goals, nodes: made.length + extraNodes.length, models, usedCameras, report };
}

// The career's LoadCameras (NeverScript; "" for none): each camera by its path in the overlay and its name (desc=, as
// THUG2's own levels' LoadCameras - a bare name is not the asset's name).
export function loadCamerasScript(thug2Level: string, cameras: readonly CareerCamera[]): string {
    if (!cameras.length) return "";
    const lines = cameras.map((c) => `    LoadAsset "levels\\\\${thug2Level}\\\\${c.name}.ska" desc=${c.name}`);
    return `script LoadCameras {\n${lines.join("\n")}\n}\n`;
}

export type Unlock =
    | { kind: "start" }
    | { kind: "goals"; goals: number; from: string[] }
    | { kind: "all"; of: { kind: "goals"; goals: number; from: string[] }[] };

// The career declaration (careers/thps3.json); `ported`: THPS3's load script (lower case) -> the converted level (a
// level not converted is not listed).
export function careerJson(
    career: Career,
    ported: ReadonlyMap<string, PortedLevel>,
    stats?: CareerStats,
    exceptions: readonly string[] = [],
): Record<string, unknown> {
    const listed = career.levels.filter((l) => ported.has(l.loadScript.toLowerCase()));
    const of = (l: CareerLevel): PortedLevel => ported.get(l.loadScript.toLowerCase())!;
    const goalLevels = listed.filter((l) => l.competition === null).map((l) => of(l).level);
    const compLevels = listed.filter((l) => l.competition !== null).map((l) => of(l).level);
    const leftOut: { what: string; reason: string; source: string }[] = [];
    const levels = listed.map((l) => {
        const p = of(l);
        const thresholds = l.unlockFlag === null ? [] : career.unlocks.get(l.unlockFlag);
        let unlock: Unlock | { kind: "none"; reason: string } = { kind: "start" };
        if (thresholds === undefined) {
            unlock = { kind: "none", reason: `no UnlockNormalLvl sets ${l.unlockFlag}` };
        } else if (thresholds.length) {
            // (nested conditions: all of them - of each kind the largest decides; "greater than n" is n + 1)
            const parts = (["goals", "medals"] as const).flatMap((what) => {
                const counts = thresholds.filter((t) => t.what === what).map((t) => t.greaterThan);
                if (!counts.length) return [];
                return [
                    {
                        kind: "goals" as const,
                        goals: Math.max(...counts) + 1,
                        from: what === "goals" ? goalLevels : compLevels,
                    },
                ];
            });
            unlock = parts.length === 1 ? parts[0]! : { kind: "all", of: parts };
        }
        return {
            level: p.level,
            load_script: p.loadScript,
            title: l.title,
            goals_script: `${p.level}_career_goals`,
            goals: goalIds(l, p.level, p.goals),
            // (the career's own .qb: the goals script, its pick-up nodes and scripts - careerLevelQb)
            ...(p.goals !== undefined ? { career_qb: `levels\\${p.level}\\${p.level}_career.qb` } : {}),
            ...((p.nodes ?? (p.goals?.skate || p.goals?.tape ? 1 : 0)) > 0
                ? { career_nodes: `${p.level}_career_nodes` }
                : {}),
            // (THPS3's StartRunScript starts a competition level's competition with the run: CompIntroSequence)
            ...(l.competition !== null ? { start_goal: `${p.level}_classic_goal_Competition` } : {}),
            // (and IsCompetition, THPS3.exe 0x00420690, is true there: the pause menu's Restart Comp / End Competition)
            ...(l.competition !== null ? { competition: true } : {}),
            // (round REACH-T3GOALS, port decision D-146: THPS3's run - its level's once_on_startup at the first run and
            // after each finished one, GameFlow_StartRun's career block every run, once_on_exit at the run's end; the
            // career's copies - thps3_career_scripts.ts RUN_SCRIPTS. A competition's run is its sequences' - COMPS)
            ...(l.competition === null && p.goals !== undefined
                ? { start_run_script: START_RUN_SCRIPT, run_script: RUN_START_SCRIPT, end_run_script: END_RUN_SCRIPT }
                : {}),
            // (round CAREERUI: its level screen's stat points and deck - the flags its pick-ups set)
            ...(p.goals?.statPoints?.length
                ? { stat_points: p.goals.statPoints.map((_, i) => statPointFlag(p.level, i + 1)) }
                : {}),
            ...(p.goals?.deck !== undefined ? { deck_flag: deckFlag(p.level) } : {}),
            unlock,
            source: `scripts/goal_scripts.qb StartRunScript (CareerLevelIs ${l.levelNum})`,
        };
    });
    for (const l of career.levels)
        if (!ported.has(l.loadScript.toLowerCase()))
            leftOut.push({
                what: `level ${l.title}`,
                reason: "not converted",
                source: "scripts/levels.qb master_level_list",
            });
    leftOut.push(...LEFT_OUT);
    return {
        format: 1,
        id: "thps3",
        title: "THPS3 CAREER",
        game: "THPS3",
        // (THPS3's career is classic's shape: two-minute runs with every goal of the level live - career-framework R3)
        flow: "classic",
        points: { kind: "none" },
        // (round T3COMP: its levels opened by goals are announced by THPS3's own script, at the run's end - UNLOCK_SCRIPT)
        unlock_script: UNLOCK_SCRIPT,
        // (round T3CAS5: its secrets given at the run's end - THPS3's EndGame runs Goal_UnlockingSecrets once the level's
        // goals are all got; the script's own test - every gold and more than 53 goals - holds only then too)
        ...(career.secrets.length ? { secrets_script: SECRETS_SCRIPT } : {}),
        // (the career's own stats and stat points, put on the skater while it runs - readCareerStats)
        ...(stats !== undefined ? { stats } : {}),
        // (round CAREERPHYSICS: THPS3's skater physics - its physics.qb, staged beside the career as PHYSICS_FILE)
        // (round PHYS17: and its skater's exception list - readExceptionOrder)
        physics: {
            qb: PHYSICS_FILE,
            source: "THPS3 Data\\Scripts\\physics.qb",
            engine: PHYSICS_ENGINE,
            ...(exceptions.length ? { exceptions } : {}),
        },
        levels,
        left_out: leftOut,
    };
}

// THPS3's career pieces this port doesn't carry yet (round CAREER3's record has the evidence).
export const LEFT_OUT: readonly { what: string; reason: string; source: string }[] = [
    {
        what: "the stat points' bob",
        reason: "the pick-ups spin as THPS3's (Obj_RotX 90, Obj_RotZ 250) without the Obj_MoveToRelPos bob",
        source: "scripts/goal_scripts.qb Goal_STAT_POINT",
    },
    {
        what: "pro videos and movies (Goal_CheckProVideoUnlock)",
        reason: "THPS3's unlockables outside the level list - the secrets (Goal_UnlockingSecrets: skaters, levels, cheats) are ported (round T3CAS5)",
        source: "scripts/goal_scripts.qb Goal_CheckProVideoUnlock",
    },
];
