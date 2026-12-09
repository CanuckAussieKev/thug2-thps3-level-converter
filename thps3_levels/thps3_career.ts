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
}

export interface CareerLevel {
    title: string; // level_name
    loadScript: string; // THPS3's load script (load_foun)
    levelNum: string; // LevelNum_Foundry
    unlockFlag: string | null;
    scores: ScoreGoal[]; // a goals level's
    texts: Map<string, string>; // the goals' texts by THPS3's key (Goal_SKATE_Text...)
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

export function readCareer(qbs: readonly qb.QbFile[]): Career {
    const g = new Globals(qbs);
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
                };
            }
        }
        for (const s of level.scores) s.text = level.texts.get(`Goal_${s.kind}_Text`) ?? "";
        levels.push(level);
    }
    return { levels, unlocks: readUnlocks(g), requirements: readRequirements(g) };
}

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
            } else if (isName(first, "UnlockNormalLvl")) {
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

// A career level's goals script (NeverScript), `name`: the script's name.
export function goalsScript(level: CareerLevel, name: string): string {
    const lines = [`script ${name} {`];
    for (const s of level.scores) {
        const text = nsString(goalText(s.text));
        lines.push(
            `    AddGoal_${s.kind} unlimited_time classic_mode_goal score=${s.score} goal_text=${text} view_goals_text=${text}`,
        );
    }
    const c = level.competition;
    if (c !== null) {
        lines.push(
            `    GoalManager_CreateGoalName goal_type="Competition" classic_mode_goal`,
            `    GoalManager_AddGoal name=<goal_id> {`,
            `        params={Goal_Comp_GenericParams`,
            `            classic_mode_goal`,
            `            goal_text="Medal the Competition"`,
            `            view_goals_text="Medal the Competition"`,
            `            time=${COMPETITION_RUN_SECONDS}`,
            `            bronze=${nsNumber(c.bronze)} silver=${nsNumber(c.silver)} gold=${nsNumber(c.gold)}`,
            `            bronze_score=${c.bronzeScore} silver_score=${c.silverScore} gold_score=${c.goldScore}`,
            `            bail=${nsNumber(c.bail)}`,
            ...(c.restartNode !== null ? [`            restart_node=${c.restartNode}`] : []),
            `        }`,
            `    }`,
        );
    }
    lines.push("}", "");
    return lines.join("\n");
}

// The goal ids a goals script adds (GoalManager_CreateGoalName with classic_mode_goal: <level>_classic_goal_<type>).
export function goalIds(level: CareerLevel, thug2Level: string): string[] {
    const types = [...level.scores.map((s) => s.kind as string), ...(level.competition ? ["Competition"] : [])];
    return types.map((t) => `${thug2Level}_classic_goal_${t}`);
}

export interface PortedLevel {
    level: string; // THUG2's level name (levels.json)
    loadScript: string; // THUG2's load script (Load_<x>)
}

export type Unlock =
    | { kind: "start" }
    | { kind: "goals"; goals: number; from: string[] }
    | { kind: "all"; of: { kind: "goals"; goals: number; from: string[] }[] };

// The career declaration (careers/thps3.json); `ported`: THPS3's load script (lower case) -> the converted level (a
// level not converted is not listed).
export function careerJson(career: Career, ported: ReadonlyMap<string, PortedLevel>): Record<string, unknown> {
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
            goals: goalIds(l, p.level),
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
        points: { kind: "none" },
        levels,
        left_out: leftOut,
    };
}

// THPS3's career pieces this port doesn't carry yet (round CAREER3's record has the evidence).
export const LEFT_OUT: readonly { what: string; reason: string; source: string }[] = [
    {
        what: "S-K-A-T-E, secret tape, trick spot and the three scripted goals of each level",
        reason: "their completion is in the level scripts' calls to THPS3's Got_TrickSpot / Got_Scripted1-3 / letter and tape pick-ups, which the shared (free-skate) level scripts leave out; they need the career's own level scripts and THPS3's pick-up models",
        source: "scripts/goal_scripts.qb Got_TrickSpot, Got_Scripted1-3, GOAL_SKATE_Check2, Got_Secret_Tape2",
    },
    {
        what: "stat points (sets A-D by skater) and deck icons",
        reason: "THPS3's per-skater pick-up sets (SetUpSkaterDefaults) and its pick-up models are not ported",
        source: "scripts/goal_scripts.qb SetUpSkaterDefaults, Goal_STAT_POINT, Goal_Deck_Icon",
    },
    {
        what: "pro videos, movies, secret levels and secret skaters (golds in every competition, 54 goals)",
        reason: "THPS3's unlockables outside the level list",
        source: "scripts/goal_scripts.qb Goal_CheckProVideoUnlock, Goal_UnlockingSecrets",
    },
];
