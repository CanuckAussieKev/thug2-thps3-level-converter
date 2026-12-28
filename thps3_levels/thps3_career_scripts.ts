// THPS3's career goals in the level scripts (round CAREER3b): the career's own copy of a level's scripts, translated
// as the free-skate ones are but keeping what completes THPS3's trick spot and scripted goals. Written only into the
// career's .qb (thps3_career.ts careerLevelQb), which the ported career loads after the level's own .qb: a script of
// the same name there replaces the level's for that load. Free skate and network games never read it.
//
// What the career copy changes (THPS3's Data\Scripts, the level designers' files and the level's .qb):
// - `IsCareerMode` (THPS3.exe 0x00421540: the game mode's is_career) is the ported career's flag, `GameModeEquals
//   is_ported_career` (careerRewrites; THUG2's IsCareerMode is its story mode's is_career, false in the ported career):
//   THPS3's own career-only parts of the level scripts - goal_scripts.qb's Goal_SKATE_Letter_S `if IsCareerMode else
//   Die`, Foundry's valve counter, the levels' GameStart goal intro (the skater moved away, the goal cameras) - run in
//   the career. (round TWINTH8) It was decided true, as the career .qb was loaded only in the career; the THPS3 twin's
//   free skate plays the levels in their source form too (the engine's ported_career::plays_source_levels), where
//   THPS3's free skate runs none of them - GameStart played the goal cameras before the first run. THPS4's level
//   scripts and the THPS3 career's layer (the pipeline's LAYER_REWRITES) ask the same flag.
// - `ProfileEquals` is left to the engine (round TWINTH25, port decision D-29): the career's skater is the player's
//   THPS3 pro or custom skater, and the THPS3 career's engine fact profile_equals_as_source asks it as THPS3.exe did
//   (0x00421440: with no skater object, the current profile; 0x004AD590: is_pro, is_custom, trickstyle, is_named,
//   stance, body_type) - goal_scripts.qb's SetUpSkaterDefaults sets the pro's own SKATE_LINE / DECK_ICON / STAT_SET,
//   Got_STAT_POINT names its own points, StartRunScript's trick spot follows its trickstyle. (Before, the career copy
//   decided `is_custom` true, `is_named` false and `trickstyle = street` true: every skater took the custom set.)
// - `GetGoal Goal=GOAL_<x>` asks THUG2's goal manager about the career's goal of that kind (GoalManager_HasWonGoal
//   name=<level>_classic_goal_<kind>); a THPS3 goal the career hasn't (medals, deck, stat points) is false.
// - Got_TrickSpot / Got_Scripted1-3 (goal_scripts.qb: SetGoal of GOAL_TRICKSPOT / GOAL_SCRIPTED1-3) are kept as
//   calls of the career .qb's own scripts of those names, each setting its goal's flag (CAREER_SCRIPTS_NS).
// - StartGapTrick (THPS3.exe: the skater's member 0xFC4F2009, 0x004B1F0C - keeps the trick text and the gapscript;
//   CheckGapTricks, run by THPS3's land script, starts the gapscript when the landed combo's tricks have that text,
//   0x004AF677 / 0x00456140; a bail clears them) as thps3_career_start_gap_trick: THUG2's StartGapTrick is another
//   mechanism (a gap's trick, marked done by its EndGap - gap_entry.cpp start_gap_trick / note_gap_trick), so the
//   career's script watches the combo instead (GetNumberOfTrickOccurrences, the skater's score pot, IsInBail).
import { SOURCE_CAREER_LEVEL_IS } from "thug2-level-converter-core/level_port/ported_levels.ts";
import * as qb from "thug2-level-converter-core/level_port/qb.ts";
import * as scriptPort from "thug2-level-converter-core/level_port/script_port.ts";
import { Float } from "thug2-level-converter-core/lib/numbers.ts";
import type { FlagGoal } from "./thps3_career.ts";

const c = qb.checksum;
// (round TWINTH8) the ported career's game mode flag (the pipeline's mode_portedcareer)
export const IS_PORTED_CAREER = "is_ported_career";
const EOL = new Set([0x01, 0x02]);

// The THPS3 goal numbers' names (goal_scripts.qb GOAL_*) -> the career's goal type (goalIds).
export const GOAL_KINDS: ReadonlyMap<number, string> = new Map(
    [
        ["GOAL_HIGHSCORE", "HighScore"],
        ["GOAL_PROSCORE", "ProScore"],
        ["GOAL_SICKSCORE", "SickScore"],
        ["GOAL_SKATE", "Skate"],
        ["GOAL_TAPE", "SecretTape"],
        ["GOAL_TRICKSPOT", "TrickSpot"],
        ["GOAL_SCRIPTED1", "Scripted1"],
        ["GOAL_SCRIPTED2", "Scripted2"],
        ["GOAL_SCRIPTED3", "Scripted3"],
    ].map(([k, v]) => [c(k!), v!]),
);

// goal_scripts.qb's scripts the career keeps as calls (defined by the career's .qb) and their goal.
export const GOT_SCRIPTS: ReadonlyMap<string, FlagGoal> = new Map([
    ["Got_TrickSpot", "TrickSpot"],
    ["Got_Scripted1", "Scripted1"],
    ["Got_Scripted2", "Scripted2"],
    ["Got_Scripted3", "Scripted3"],
]);
export const START_GAP_TRICK = "thps3_career_start_gap_trick";
const GAP_TRICK = "thps3_career_gap_trick";

// (round COMPS) THPS3's game flow commands its competition sequences end with, as career scripts: THUG2 has no game
// flow to pause, so `Unpause_Game_Flow` (gameflow.qb unpause_game_flow - UnpauseGameFlow) fires the event the career's
// step waits on (thps3_career.ts compStepsNs, UNPAUSE_FLOW_EVENT); WaitForControllerPressedX (THPS3.exe: the run's
// "Press X to Continue") waits for X let go and pressed again - THUG2's ControllerPressed, the front end's held test.
export const UNPAUSE_FLOW = "Unpause_Game_Flow";
export const WAIT_FOR_X = "WaitForControllerPressedX";
// (round COMPS) THPS3's skater has one camera animation: PlaySkaterCamAnim (THPS3.exe 0x0041CBC0 -> 0x004BA6D0) puts the
// named one in its place, whatever played - held or not -, and SkaterCamAnimFinished (0x0041CDC0 -> 0x004BA7F0) asks
// whether that one has finished, reading no name. THUG2's keeps a list: a new animation goes in beside a held one, and
// a finished test without a name is true only once the list is empty, with a name only for that one. So the career's
// PlaySkaterCamAnim is thps3_play_skater_cam_anim - every animation dropped (KillSkaterCamAnim all), then THUG2's
// PlaySkaterCamAnim with the statement's parameters - and SkaterCamAnimFinished is asked without its name: the one
// animation there is. (The competition's end sequences ask for a camera their parameters don't name - Rio's
// <CameraCompRules_Crowd> - after the held judges' camera: with THUG2's list they waited for ever.)
export const PLAY_CAM = "thps3_play_skater_cam_anim";

// (round T3COMP) THPS3's message as THUG2 draws it - PANEL_MESSAGE's script (MessageStyles.stylesNs): its font loaded,
// the message of its id replaced, a text box of its style's dims.
export const PANEL_MESSAGE = "thps3_panel_message";
// (round REACH-T3GOALS2) THPS3's message commands besides the launches (THUG2 has both names, doing nothing):
// KillMessages (THPS3.exe 0x0045BD70) takes every message of the panel away (`all_panels`: of every player's - one
// here), and ChangeLocalMessage (0x0045BE20) gives the message of its `id` new properties - its key points from where
// it is now (0x00457760 with the current place, scale and alpha as key 0; a key's missing pos / scale / alpha the key
// before's): goal_scripts.qb KillGoalMessage `ChangeLocalMessage <...> {key_points=[{alpha=0 time=0}]}` (ClearEndMessages:
// the run's end messages gone), the competitions' judges' judge_pulse / judge_fade / judge_clear. Before, neither did
// anything: GameStart's "The FOUNDRY" title, taken away by its KillMessages, stayed for the whole run and the end of it.
export const KILL_MESSAGES = "KillMessages";
export const CHANGE_MESSAGE = "ChangeLocalMessage";
// (round REACH-T3GOALS2) THPS3's message's base_pos (0x00456E3C / 0x00457291: base_x / base_y; added to each key
// point's pos at 0x0045784E) - passed to PANEL_MESSAGE's script, which adds it to its style's places
export const BASE_POS = "base_pos";
// (a THPS3 message's tag: what it was made with - KillMessages takes the elements of THUG2's panel message layer that
// have it, ChangeLocalMessage makes one again from it)
export const MESSAGE_TAG = "thps3_message";
// (their scripts, a level's own - MessageStyles.killMessages / changeMessage of the prefix "thps3")
export const KILL_MESSAGES_SCRIPT = "thps3_kill_messages";
export const CHANGE_MESSAGE_SCRIPT = "thps3_change_message";
// The career's names the translator takes as the level's own (scriptPort TranslatorOptions.provided).
// (round T3CAS5) THPS3's global flags in the career copy: SetGlobalFlag / UnSetGlobalFlag / GetGlobalFlag flag=<F> are
// the career's flag F (PortedCareer_SetFlag... - its save, by the flag's name, as the save import keeps THPS3's global
// flags: thps3_save.ts) - so what THPS3 sets as progress is the career's progress: a competition's gold
// (comp_scripts.qb CompEndSequence_1st: GOT_GOLD_RIO...), a secret unlocked (goal_scripts.qb UnlockSecretChar's
// S_Flag: SKATER_UNLOCKED_MAUL...). A converted level's unlock flag (LEVEL_UNLOCKED_<x>) is that level's open flag:
// the translator's renames (careerFlagRenames).
export const FLAG_COMMANDS: ReadonlyMap<string, string> = new Map([
    ["SetGlobalFlag", "PortedCareer_SetFlag"],
    ["UnSetGlobalFlag", "PortedCareer_UnSetFlag"],
    ["GetGlobalFlag", "PortedCareer_GetFlag"],
]);
// (round T3CAS5) THPS3's goal counts (GoalsGreaterThan n, THPS3.exe 0x0041C760: the goals got in the levels that aren't
// competitions are more than n; MedalsGreaterThan n, 0x0041C8E0: the competition levels with a medal) - the engine's
// PortedCareer_GoalsWonMoreThan n [competitions] over the career's levels (a competition level's one goal is its medal).
export const GOAL_COUNT = "PortedCareer_GoalsWonMoreThan";
export const GOAL_COUNT_COMMANDS: ReadonlyMap<string, boolean> = new Map([
    ["GoalsGreaterThan", false],
    ["MedalsGreaterThan", true],
]);
// (round T3CAS5) THPS3's secrets (goal_scripts.qb Goal_UnlockingSecrets: all three golds and more than 53 goals - once per
// career (UNLOCKED_SECRET), and once more with the custom skater (SPECIAL_CAS_CAREER_DONE) - UnlockNextSecret then
// ExecuteNextSecret, which runs the THPS3_secretScript_<n> of the secret given: Darth Maul, Wolverine, the Warehouse...).
// UnlockNextSecret is THPS3.exe's (0x00420E70): the first of SecretScripts whose flag (global flag SECRET_UNLOCKED_01
// + its index) isn't set gets it set and its script run at once (spawned and updated: 0x00428510, 0x00427940). The
// career copy's UNLOCK_NEXT_SECRET does the same over the career's flags (unlockNextSecretNs).
export const SECRETS_SCRIPT = "Goal_UnlockingSecrets";
export const SECRETS_SOURCE = "goal_scripts.qb";
export const UNLOCK_NEXT_SECRET = "thps3_unlock_next_secret";
export const SECRETS_LIST = "SecretScripts";
export const SECRET_FLAG_BASE = "SECRET_UNLOCKED_01";
// The career's flag of secret i (0-based): THPS3 names the first (SECRET_UNLOCKED_01) and numbers the rest from it - the
// career names them by the first's pattern.
export function secretFlag(i: number, base = SECRET_FLAG_BASE): string {
    if (i === 0) return base;
    const m = /^(.*?)(\d+)$/.exec(base);
    return m ? `${m[1]}${String(Number(m[2]) + i).padStart(m[2]!.length, "0")}` : `${base}_${i}`;
}
export function unlockNextSecretNs(scripts: readonly string[], base = SECRET_FLAG_BASE): string {
    const lines = [`script ${UNLOCK_NEXT_SECRET} {`];
    scripts.forEach((script, i) => {
        const flag = secretFlag(i, base);
        lines.push(
            `    if ! PortedCareer_GetFlag flag=${flag} {`,
            `        PortedCareer_SetFlag flag=${flag}`,
            `        ${script}`,
            "        return",
            "    }",
        );
    });
    lines.push("}");
    return `${lines.join("\n")}\n`;
}
export function secretRewrites(): Map<number, (toks: scriptPort.Tok[]) => scriptPort.Tok[] | null> {
    const out = new Map<number, (toks: scriptPort.Tok[]) => scriptPort.Tok[] | null>();
    for (const [from, to] of FLAG_COMMANDS)
        out.set(c(from), (toks) => [scriptPort.nameTok(c(to), toks[0]!.i), ...toks.slice(1)]);
    for (const [from, competitions] of GOAL_COUNT_COMMANDS)
        out.set(c(from), (toks) => [
            scriptPort.nameTok(c(GOAL_COUNT), toks[0]!.i),
            ...toks.slice(1),
            ...(competitions ? [scriptPort.nameTok(c("competitions"), toks[0]!.i)] : []),
        ]);
    out.set(c("UnlockNextSecret"), (toks) => [scriptPort.nameTok(c(UNLOCK_NEXT_SECRET), toks[0]!.i), ...toks.slice(1)]);
    return out;
}
// (round T3CHEATS2: UnSetGoal's - careerRewrites)
export const UNSET_GOAL = "PortedCareer_UnSetGoal";
// (round REACH-T3GOALS, port decision D-146) THPS3's own goal layer runs in the career: goal_scripts.qb (StartRunScript,
// GameStart, the pick-ups' Goal_SKATE_Letter_* / Goal_STAT_POINT / Goal_Deck_Icon / Goal_Secret_Tape, their Got_
// scripts, StatCounter, MidGameCheckAllGoals...) is one of the career copy's script files, and its career commands are
// the career's records' (the engine's ported_career.h):
//   SetGoal / JustGotGoal goal=GOAL_<x>   -> PortedCareer_SetGoalWon / PortedCareer_JustGotGoal name=<level's goal>
//   SetScoreGoal Score=<n> GoalScript=<s> goal=GOAL_<x> -> PortedCareer_SetScoreGoal score=<n> GoalScript=<s> name=<goal>
//   ClearScoreGoals                       -> PortedCareer_ClearScoreGoals
//   SetFlag / UnSetFlag / GetFlag / JustGotFlag flag=<n> (THPS3's level flags) -> the career's level flags
//     (PortedCareer_SetLevelFlag... - kept per level with its file; the stat point and deck bits the career's named
//     flags, as before - careerRewrites' levelFlags). THUG2's commands of those names wrote THUG2's own career.
export const GOAL_SOURCES: readonly string[] = ["goal_scripts.qb"];
export const SET_GOAL_WON = "PortedCareer_SetGoalWon";
export const JUST_GOT_GOAL = "PortedCareer_JustGotGoal";
export const SET_SCORE_GOAL = "PortedCareer_SetScoreGoal";
export const CLEAR_SCORE_GOALS = "PortedCareer_ClearScoreGoals";
export const JUST_GOT_FLAG = "PortedCareer_JustGotFlag";
export const JUST_GOT_LEVEL_FLAG = "PortedCareer_JustGotLevelFlag";
// THPS3's run: its level's once_on_startup script (levels.qb master_level_list: StartRunScript - GameStart, its goals'
// cameras, its score goals) once per level load, at the first run after a load that changed level (gameflow.qb
// GameFlow_Startup's `if ShouldRunIntroScript` - THPS3.exe 0x00422AD0, a one-shot flag set only by that load,
// 0x00438BA0, and by ReinsertSkaters 0x00422880; CalculateFinalScores 0x00422790 doesn't write it, and a retry, which
// runs GameFlow_Startup again, finds it spent - round T3INTRO3: the pipeline's career asks the engine's
// ShouldRunIntroScript), then on every run
// gameflow.qb GameFlow_StartRun's `if IsCareerMode` block (KillTrickPoints, SetUpSkaterDefaults, CreateTrickPoints2,
// CreateSkateLines2, CreateDeckIcon, CreatePhotoGuy...); at a run's end its once_on_exit script (EndRunScript - EndGame).
// The career copy has the block as a script of its own (RUN_START_SCRIPT: runStartSource) and names the three in the
// career's level entries (start_run_script / run_script / end_run_script), which the career's classic host runs at the
// run's start and end (thug2-content-pipeline ported_careers.ts addToClassicMenu).
export const START_RUN_SCRIPT = "StartRunScript";
export const END_RUN_SCRIPT = "EndRunScript";
export const RUN_START_SCRIPT = "thps3_career_run_start";
export const RUN_START_SOURCE = "gameflow.qb";
export const RUN_START_LABEL = "career run start";
const RUN_START_FROM = "GameFlow_StartRun";
// (in the order the run runs them; the career's level entry's fields - thps3_career.ts)
export const RUN_SCRIPTS: readonly string[] = [START_RUN_SCRIPT, RUN_START_SCRIPT, END_RUN_SCRIPT];

// The source of RUN_START_SCRIPT: `gameflow` (THPS3's gameflow.qb) with one script, RUN_START_SCRIPT, whose body is what
// GameFlow_StartRun runs for a career run that isn't a competition: its `if IsCompetition` block's else branch (round
// REACH-T3GOALS2: `PlaySkaterCamAnim skater = 0 stop` - the end camera GameStart / EndGame leave held,
// `PlaySkaterCamAnim name = <CameraLevelEnd> play_hold`, let go: it held the whole run once DefaultGoalParams named it)
// then its `if IsCareerMode` block's statements (both blocks the first of their kind outside any other). A career
// block with an `else`, or a file without the blocks, is refused.
export function runStartSource(gameflow: Uint8Array): scriptPort.Source {
    const source = new scriptPort.Source(gameflow, RUN_START_LABEL);
    const body = source.scripts.get(c(RUN_START_FROM));
    if (body === undefined) throw new RangeError(`${RUN_START_SOURCE}: no ${RUN_START_FROM}`);
    const notCompetition = topBlock(body, "IsCompetition", "else");
    const career = topBlock(body, "IsCareerMode", "then");
    if (notCompetition === null)
        throw new RangeError(`${RUN_START_SOURCE}: ${RUN_START_FROM} has no IsCompetition block`);
    if (career === null) throw new RangeError(`${RUN_START_SOURCE}: ${RUN_START_FROM} has no IsCareerMode block`);
    if (career.else) throw new RangeError(`${RUN_START_SOURCE}: ${RUN_START_FROM}'s IsCareerMode block has an else`);
    source.scripts.clear();
    source.scripts.set(c(RUN_START_SCRIPT), [...notCompetition.toks, ...career.toks]);
    source.names.set(c(RUN_START_SCRIPT), RUN_START_SCRIPT);
    source.globals.clear();
    return source;
}

// The statements of the first `if <condition>` block outside any other in `body`: its then branch or its else branch
// (empty when it has none); `else`: whether it has one. Null: no such block.
function topBlock(
    body: readonly scriptPort.Tok[],
    condition: string,
    branch: "then" | "else",
): { toks: scriptPort.Tok[]; else: boolean } | null {
    let depth = 0;
    for (let k = 0; k < body.length; k++) {
        const t = body[k]!;
        if (t.t === 0x25 && depth === 0 && body[k + 1]?.name() === c(condition)) {
            let d = 1;
            let inElse = false;
            let hasElse = false;
            const out: scriptPort.Tok[] = [];
            for (let j = k + 2; j < body.length; j++) {
                const u = body[j]!;
                if (u.t === 0x25) d++;
                else if (u.t === 0x28 && --d === 0) break;
                else if (u.t === 0x26 && d === 1) {
                    inElse = true;
                    hasElse = true;
                    continue;
                }
                if (inElse === (branch === "else")) out.push(u);
            }
            return { toks: out, else: hasElse };
        }
        if (t.t === 0x25) depth++;
        else if (t.t === 0x28) depth--;
    }
    return null;
}

// The level nodes THPS3's goal layer makes (GOAL_SOURCES' scripts' `Create name=<node>` / `Create prefix="<text>"`:
// CreateSkateLines2's letters, CreateTrickPoints2's stat points, CreateDeckIcon's decks, CreateSecretTape's tape,
// CreatePhotoGuy's photographers) - the career's pick-ups, THPS3's own nodes (thps3_career.ts careerLevelQb).
export interface GoalLayerCreates {
    names: Set<number>;
    prefixes: string[];
}
export function goalLayerCreates(sources: readonly scriptPort.Source[]): GoalLayerCreates {
    const out: GoalLayerCreates = { names: new Set(), prefixes: [] };
    for (const source of sources) {
        if (!GOAL_SOURCES.includes(source.label)) continue;
        for (const body of source.scripts.values()) {
            let line: scriptPort.Tok[] = [];
            const flush = (): void => {
                const k = line.findIndex((t) => t.t === 0x16);
                if (k >= 0 && line[k]!.name() === c("Create")) {
                    line.forEach((t, j) => {
                        const v = line[j + 2];
                        if (line[j + 1]?.t !== 0x07 || v === undefined) return;
                        if (t.name() === c("name") && v.t === 0x16) out.names.add(v.name()!);
                        if (t.name() === c("prefix") && (v.t === 0x1b || v.t === 0x1c)) {
                            const text = v.p.toString("latin1").replace(/\0.*$/s, "");
                            if (text && !out.prefixes.includes(text)) out.prefixes.push(text);
                        }
                    });
                }
                line = [];
            };
            for (const t of body) {
                if (EOL.has(t.t)) flush();
                else line.push(t);
            }
            flush();
        }
    }
    return out;
}

// Whether the goal layer makes the node `name` (its text `text`): by name, or by a prefix it starts with (any case -
// THPS3's prefix= finds every node whose name starts with the text: thps3_prefixes.ts).
export function goalLayerMakes(creates: GoalLayerCreates, name: number, text: string): boolean {
    const lower = text.toLowerCase();
    return creates.names.has(name) || creates.prefixes.some((p) => lower.startsWith(p.toLowerCase()));
}

// THPS3's camera commands take the camera's name as a string (PlaySkaterCamAnim 0x0041CBC0: `name = "Cam_Goals"`), THUG2's
// as a name (movie_cfuncs.cpp: the name read as a checksum - a string reads as none). The goal layer passes them its goal
// parameters' members (GameStart / EndGame: `PlaySkaterCamAnim name = $CameraStart`, FoundryGoalParams' CameraStart =
// "Cam_Goals"): cameraParams lists the members a camera command's name= reads (CAMERA_COMMANDS' `name = $<member>` in
// the goal layer's scripts), camerasAsNames makes those members' strings names in the sources' globals (every structure,
// at any depth) - the camera of that name. Returns how many it made.
export function cameraParams(sources: readonly scriptPort.Source[]): Set<number> {
    const commands = new Set(CAMERA_COMMANDS.map(c));
    const out = new Set<number>();
    for (const source of sources) {
        if (!GOAL_SOURCES.includes(source.label)) continue;
        for (const body of source.scripts.values()) {
            let line: scriptPort.Tok[] = [];
            const flush = (): void => {
                const first = line.find((t) => t.t === 0x16);
                if (first !== undefined && commands.has(first.name()!))
                    line.forEach((t, j) => {
                        const v = line[j + 3];
                        if (
                            t.name() === c("name") &&
                            line[j + 1]?.t === 0x07 &&
                            line[j + 2]?.t === 0x2d &&
                            v?.t === 0x16
                        )
                            out.add(v.name()!);
                    });
                line = [];
            };
            for (const t of body) {
                if (EOL.has(t.t)) flush();
                else line.push(t);
            }
            flush();
        }
    }
    return out;
}
export function camerasAsNames(sources: readonly scriptPort.Source[], params: ReadonlySet<number>): number {
    let made = 0;
    const visit = (value: qb.QbValue, source: scriptPort.Source): void => {
        if (Array.isArray(value)) for (const v of value) visit(v, source);
        if (!(value instanceof qb.Struct)) return;
        value.entries.forEach((entry, k) => {
            const [key, v] = entry;
            if (key !== null && params.has(key.value) && typeof v === "string" && v !== "") {
                source.names.set(c(v), v);
                value.entries[k] = [key, new qb.Name(c(v))];
                made++;
            } else visit(v, source);
        });
    };
    for (const source of sources) for (const v of source.globals.values()) visit(v, source);
    return made;
}

// (the engine's commands the rewrites name)
export const CAREER_COMMANDS: readonly string[] = [
    ...FLAG_COMMANDS.values(),
    GOAL_COUNT,
    UNSET_GOAL,
    SET_GOAL_WON,
    JUST_GOT_GOAL,
    SET_SCORE_GOAL,
    CLEAR_SCORE_GOALS,
    JUST_GOT_FLAG,
    JUST_GOT_LEVEL_FLAG,
    "PortedCareer_SetLevelFlag",
    "PortedCareer_UnSetLevelFlag",
    "PortedCareer_GetLevelFlag",
];
// (THPS3's commands those rewrites replace that THUG2 hasn't: the translator checks a statement by its own name, so
// they're given as provided - what runs is the rewrite's)
export const REWRITTEN_COMMANDS: readonly string[] = [
    "UnlockNextSecret",
    "UnSetGoal",
    ...GOAL_COUNT_COMMANDS.keys(),
    "SetScoreGoal",
    "ClearScoreGoals",
];

// (round REACH-T3GOALS: the Got_ scripts are THPS3's own now - goal_scripts.qb, GOAL_SOURCES - not the career's stand-ins)
export const CAREER_PROVIDED: readonly number[] = [
    START_GAP_TRICK,
    UNPAUSE_FLOW,
    WAIT_FOR_X,
    PLAY_CAM,
    PANEL_MESSAGE, // (round T3COMP: the messages' script - MessageStyles.stylesNs, in the career's text)
    KILL_MESSAGES_SCRIPT, // (round REACH-T3GOALS2: KillMessages' and ChangeLocalMessage's - MessageStyles.stylesNs)
    CHANGE_MESSAGE_SCRIPT,
    UNLOCK_NEXT_SECRET, // (round T3CAS5)
    ...CAREER_COMMANDS,
    ...REWRITTEN_COMMANDS,
].map(c);

// THPS3 script file bytes with the career's decided conditions written in (same length: the command's checksum
// replaced by script_port's ALWAYS / NEVER marker, as TP-41's editScripts does). `levelNum`: the career level the copy
// is for (its levels.qb LevelNum_ name - thps3_career.ts CareerLevel.levelNum): `if CareerLevelIs <LevelNum_X>` is
// decided too, true for that level only - THPS3 compares its career's level number with the constant; THUG2's
// CareerLevelIs is its story mode's, never a ported career's (round THPS3GOALS: Canada's grommets'
// ImpressPed_Praise sends the goal counter TRG_Grommet_Counter its exception only `if CareerLevelIs LevelNum_Canada`).
export function careerEdit(data: Buffer, levelNum: string | null = null): Buffer {
    let toks: qb.Token[];
    try {
        toks = [...qb.tokens(data)];
    } catch {
        return data; // (a file the tokenizer can't take has no scripts - scriptNames skips it too)
    }
    const out = Buffer.from(data);
    let line: qb.Token[] = [];
    const flush = (): void => {
        if (line.length && line[0]![1] === 0x25) {
            let k = 1;
            while (k < line.length && line[k]![1] === 0x39) k++;
            const tok = line[k];
            const word = (j: number): number | null => {
                const t = line[j];
                return t !== undefined && t[1] === 0x16 ? t[2].readUInt32LE(0) : null;
            };
            let marker: string | null = null;
            if (levelNum !== null && word(k) === c("CareerLevelIs") && word(k + 1) !== null)
                marker = word(k + 1) === c(levelNum) ? scriptPort.ALWAYS : scriptPort.NEVER;
            // (ProfileEquals is not decided here: round TWINTH25, port decision D-29 - the file's header)
            if (marker !== null && tok !== undefined) out.writeUInt32LE(c(marker), tok[0] + 1);
        }
        line = [];
    };
    for (const tok of toks) {
        if (EOL.has(tok[1])) flush();
        else line.push(tok);
    }
    flush();
    return out;
}

// Whether a file's bytes name CareerLevelIs (its career copy depends on the level: careerEdit's levelNum).
export function namesCareerLevel(data: Buffer): boolean {
    const want = Buffer.alloc(4);
    want.writeUInt32LE(c("CareerLevelIs"));
    return data.includes(want);
}

// THPS3's on-screen messages in the career copy (round SUBHOUSES): `LaunchPanelMessage "<text>" properties=<style>`
// and `LaunchLocalMessage [id=<id>] "<text>" <style>` - a counting goal's progress ("3 of 5 Valves Un-Jammed",
// Foundry's CJR_Foun_Valve_Counter_Hit), a pick-up's, a goal's lines. THUG2's LaunchPanelMessage does nothing and it
// has no LaunchLocalMessage, so they never showed: each becomes THUG2's create_panel_message with the text (and the
// id) in THPS3's own style (round GOALFLOW: MessageStyles - before, THUG2's panel-message script of the style's name
// or THUG2's goal title, panel_message_goal, which stays on screen: THPS3's counters' "2 of 5" and "3 of 5" were
// drawn over each other). A message rewritten to null is left out (the translator drops a statement its rewrite
// refuses).
export const MESSAGE_COMMANDS = [
    "LaunchPanelMessage",
    "LaunchLocalMessage",
    "KillMessages",
    "ChangeLocalMessage",
] as const;
// (round T3TUT3) THPS3's button glyphs in THUG2's writing. THPS3 draws a text's byte as its font's glyph of that byte
// (the font's own map - Data\fonts\small.fnt / large.fnt: count, height, base, then a (width, character) pair a glyph,
// read by the font loader the panel text uses, THPS3.exe 0x004AB3A0; no code of THPS3.exe compares a text byte with
// 0xA1-0xAC), and its small font draws twelve of them as the pad's buttons - helper.qb's line of every button glyph
// "\xa1...\xac", and what its texts say each one is: 0xA1-0xA8 the d-pad's eight directions clockwise from up (the
// tutorials' "left (\xa7) or right (\xa3)", "Hold Down (\xa5)", "up-down (\xa1\xa5)"; the glyphs are arrows that way
// round), 0xA9 the flip button ("the flip trick button plus left (\xa9+\xa7)"; its glyph an F), 0xAA the grind button
// ("the grind button (\xaa)"), 0xAB the grab button ("the grab trick button plus left (\xab+\xa7)"; a G), 0xAC the
// ollie / accept button ("the ollie button (\xac)", "Press \xac to Continue"; an O); and five more - 0xBC the X
// button's cross (the park editor's "\xbc Change Piece"), 0xBD R1, 0xBE R2, 0xBF L1, 0xBA L2 (pictures of their names;
// the park editor's "\xbd/\xbe/\xbf/\xba Scale Gap"). THPS3 wrote the PlayStation's buttons: X ollie, square flip,
// circle grab, triangle grind. THUG2's text names the same buttons by their place, drawn in the player's own layout
// (src/engine/gfx/glyphs.h: the glyph style's pad, or the key bound to it): "\b0" grind, "\b1" flip, "\b2" grab,
// "\b3" ollie, "\b7" up, "\b5" right, "\b4" down, "\b6" left, "\bd" up-right, "\ba" down-right, "\bc" down-left,
// "\bb" up-left (THUG2's own texts: "No Comply (\b7 + \b3)", "TAP DOWN (\b4)", goal_tetris.qb's Air_SquareUL
// "\bb + \b1"), "\be" L2, "\bf" R2, "\bg" L1, "\bh" R1 (the buttons 14-17); and its accept button "\m0" ("Press \m0
// to continue" - every meta map gives it the ollie's button). One rule for every THPS3 string the port writes, free
// skate's and the career's (core TranslatorOptions.text). Before, only 0xAC in a message statement was written (as
// "\m0"); the others - in the tutorials' TutorialText lines, given to the message as a parameter - drew THUG2's font's
// accented letters of those bytes.
export const BUTTON_GLYPHS: Readonly<Record<string, string>> = {
    "\xa1": "\\b7",
    "\xa2": "\\bd",
    "\xa3": "\\b5",
    "\xa4": "\\ba",
    "\xa5": "\\b4",
    "\xa6": "\\bc",
    "\xa7": "\\b6",
    "\xa8": "\\bb",
    "\xa9": "\\b1",
    "\xaa": "\\b0",
    "\xab": "\\b2",
    "\xac": "\\m0",
    "\xbc": "\\b3",
    "\xbd": "\\bh",
    "\xbe": "\\bf",
    "\xbf": "\\bg",
    "\xba": "\\be",
};
const BUTTON_BYTES = new RegExp(`[${Object.keys(BUTTON_GLYPHS).join("")}]`, "g");
export function buttonText(text: string): string {
    return text.replace(BUTTON_BYTES, (b) => BUTTON_GLYPHS[b]!);
}

// (round COMPS) THPS3's message text in THUG2's writing: its button glyphs (buttonText - round COMPS wrote only 0xAC,
// "Press \xac to Continue", as "\m0") and its line break: "|" ("Average Of Top 2 Runs Is | Your Final Score",
// "Congratulations! | You Won The GOLD Medal!"), THUG2's "\n" (its texts' "...\nSony Computer Entertainment Inc.").
// (round CAREERSKATER2) And its colour codes: "&c<digit>" (THPS3.exe 0x004C85D0, either case of c) draws what
// follows in the message's colour of that index (its style's `colors`, the index taken modulo their count; 0 the
// first - the message's own), THUG2's "\c<digit>" in its font's colour table's (0 the text's own): the table is the
// style's colours (PortedStyle.table, given to LoadFont by PANEL_MESSAGE's script - colourCodes).
export const colourCodes = (text: Buffer): boolean => /&c[0-9]/i.test(text.toString("latin1"));
export function messageText(text: Buffer): Buffer {
    const was = text.toString("latin1");
    const now = buttonText(was)
        .replaceAll("|", "\\n")
        .replace(/&c([0-9])/gi, "\\c$1");
    return now === was ? text : Buffer.from(now, "latin1");
}
export const DEFAULT_STYLE = "message_prop_default";
export const CREATE_PANEL_MESSAGE = "create_panel_message";
export const KILL_PANEL_MESSAGE = "kill_panel_message_if_it_exists";
// (round T3COMP) Where THPS3 puts a message, its slot: THPS3 keeps one message a slot and a new one replaces the one
// there. LaunchPanelMessage (THPS3.exe 0x0045B790 -> 0x004594D0) keys its messages by their style - it walks its list
// for the `properties` checksum and kills the one it finds (0x004593E0) before making the new one; LaunchLocalMessage
// (skutils.qb -> LaunchLocalPanelMessage, 0x0045BBB0 -> 0x00459610) by their `id`, 0 when none is given - every
// id-less local message shares one slot. A blank text ("" or " ") fills the slot with nothing: the message there goes
// (the competition sequences' `LaunchPanelMessage "" properties=Panel_Message_CompRule` after each rule line,
// comp_scripts.qb). THUG2's panel messages are kept apart by their id only (create_panel_message: one without an id is
// never replaced), so the slot becomes the id: the message's own id, else its style's (styleSlot) or the local slot
// (LOCAL_SLOT). Before this the id-less messages had none and the blank ones were left out: the competitions' rule
// lines, results and "Congratulations!" were drawn over each other.
export const LOCAL_SLOT = "thps3_local_message";
export const styleSlot = (style: string): string => `thps3_message_${style.toLowerCase()}`;
export function messageRewrite(styles: MessageStyles): (toks: scriptPort.Tok[]) => scriptPort.Tok[] | null {
    return (toks) => {
        const i = toks[0]!.i;
        const command = toks[0]!.name();
        if (command === c(KILL_MESSAGES)) return [scriptPort.nameTok(styles.named(styles.useKill()), i)];
        if (command === c(CHANGE_MESSAGE)) return changeRewrite(styles, toks);
        // (the text: a string, or a parameter the script was given - `<S_Name>`, UnlockNormalLvl's level name - not a
        // parameter given as a key's value: `id = <id>`, `base_pos = <pos>`, goal_scripts.qb's DisplayTodoGoal)
        const text = toks.find((t, k) => k > 0 && (t.t === 0x1b || t.t === 0x1c) && toks[k - 1]?.t !== 0x07);
        const textParam = toks.findIndex(
            (t, k) => k > 0 && t.t === 0x2d && toks[k + 1]?.t === 0x16 && toks[k - 1]?.t !== 0x07,
        );
        // (round REACH-T3GOALS2: `id` and `base_pos` a value or a parameter - THPS3's side list, DisplayTodoGoal's
        // `id = <id> ... base_pos = <pos>`: its id was not read, every line went to the one local slot, drawn over
        // each other, and the parameter `<id>` taken for the text)
        let id: scriptPort.Tok[] | null = null;
        let basePos: scriptPort.Tok[] | null = null;
        let style: number | null = null;
        for (let k = 1; k < toks.length; k++) {
            const t = toks[k]!;
            if (t.t !== 0x16 || toks[k - 1]?.t === 0x2d) continue;
            if (toks[k + 1]?.t === 0x07) {
                const value = valueToks(toks, k + 2);
                if (t.name() === c("id") && value !== null && value[0]!.t !== 0x1f) id = value;
                if (t.name() === c(BASE_POS) && value !== null && value[0]!.t !== 0x16) basePos = value;
                if (t.name() === c("properties") && toks[k + 2]?.t === 0x16) style = toks[k + 2]!.name();
                k += 1 + (value?.length ?? 1);
            } else if (style === null) style = t.name(); // (LaunchLocalMessage's bare style name)
        }
        const eq = (): scriptPort.Tok => new scriptPort.Tok(0x07, Buffer.alloc(0), i);
        // (no style named: THPS3's default, message_prop_default - LaunchPanelMessage's, THPS3.exe 0x0045B790, and
        // skutils.qb's LaunchLocalMessage's)
        const styleName = style ?? c(DEFAULT_STYLE);
        const local = command === c("LaunchLocalMessage");
        const slot = id ?? [
            scriptPort.nameTok(styles.named(local ? LOCAL_SLOT : styleSlot(styles.text(styleName))), i),
        ];
        const raw = text === undefined ? null : text.p.toString("latin1").replace(/\0+$/, "");
        // (a blank text takes the slot's message away - kill_panel_message_if_it_exists id=<slot>)
        if (raw !== null && raw.trim() === "")
            return [scriptPort.nameTok(c(KILL_PANEL_MESSAGE), i), scriptPort.nameTok(c("id"), i), eq(), ...slot];
        // (a text with no letter or digit is one of THPS3's font's icons - "@" the axe, "`" the tickets - shown with
        // panel_message_PickUp while the skater carries it, PickUpVoided / PickUpDropped when it goes: kept, the
        // fonts have both glyphs. Round GOALSWEEP: they were left out, so carrying them showed nothing)
        if (raw === null && textParam < 0) return null;
        const textToks =
            text !== undefined
                ? [new scriptPort.Tok(text.t, messageText(text.p), i)]
                : [toks[textParam]!, toks[textParam + 1]!];
        const ported = styles.use(styleName);
        if (ported === null) {
            // (a style THPS3 doesn't define: THUG2's goal message - none of the career's)
            const out = [scriptPort.nameTok(c(CREATE_PANEL_MESSAGE), i)];
            out.push(scriptPort.nameTok(c("id"), i), eq(), ...slot);
            out.push(scriptPort.nameTok(c("text"), i), eq(), ...textToks);
            out.push(scriptPort.nameTok(c("style"), i), eq(), scriptPort.nameTok(c("panel_message_goal"), i));
            return out;
        }
        const tok = (t: number): scriptPort.Tok => new scriptPort.Tok(t, Buffer.alloc(0), i);
        const int = (v: number): scriptPort.Tok => {
            const b = Buffer.alloc(4);
            b.writeInt32LE(v);
            return new scriptPort.Tok(0x17, b, i);
        };
        const pair = (x: number, y: number): scriptPort.Tok => {
            const b = Buffer.alloc(8);
            b.writeFloatLE(x, 0);
            b.writeFloatLE(y, 4);
            return new scriptPort.Tok(0x1f, b, i);
        };
        const named = (text: string): scriptPort.Tok => scriptPort.nameTok(styles.named(text), i);
        const out = [named(styles.panelMessage)];
        out.push(scriptPort.nameTok(c("id"), i), eq(), ...slot);
        out.push(scriptPort.nameTok(c("text"), i), eq(), ...textToks);
        out.push(named("font_face"), eq(), named(ported.font));
        out.push(named("font_file"), eq(), new scriptPort.Tok(0x1b, Buffer.from(`${ported.font}\0`, "latin1"), i));
        out.push(named("dims"), eq(), pair(ported.dims[0], ported.dims[1]));
        out.push(named("rgba"), eq(), tok(0x05), ...ported.rgba.map(int), tok(0x06));
        // (round CAREERSKATER2: a text with THPS3's colour codes - its style's colours as the font's table, messageText)
        if (text !== undefined && colourCodes(text.p)) {
            out.push(named("color_tab"), eq(), tok(0x05));
            for (const entry of ported.table) out.push(tok(0x05), ...entry.map(int), tok(0x06));
            out.push(tok(0x06));
        }
        if (basePos !== null) out.push(named(BASE_POS), eq(), ...basePos);
        out.push(scriptPort.nameTok(c("style"), i), eq(), named(ported.script));
        return out;
    };
}

// The tokens of the value at `at` (a single token, a parameter `<name>`, a structure / array to its close), or null.
function valueToks(toks: readonly scriptPort.Tok[], at: number): scriptPort.Tok[] | null {
    const first = toks[at];
    if (first === undefined) return null;
    if (first.t === 0x2d) return toks[at + 1]?.t === 0x16 ? [first, toks[at + 1]!] : null;
    if (first.t === 0x03 || first.t === 0x05) {
        let depth = 0;
        for (let k = at; k < toks.length; k++) {
            const t = toks[k]!.t;
            if (t === 0x03 || t === 0x05) depth++;
            else if (t === 0x04 || t === 0x06) depth--;
            if (depth === 0) return toks.slice(at, k + 1);
        }
        return null;
    }
    return [first];
}

function changeRewrite(styles: MessageStyles, toks: scriptPort.Tok[]): scriptPort.Tok[] | null {
    const i = toks[0]!.i;
    const eq = (): scriptPort.Tok => new scriptPort.Tok(0x07, Buffer.alloc(0), i);
    const out = [scriptPort.nameTok(styles.named(styles.changeMessage), i)];
    let keys: qb.QbValue[] | null = null;
    let basePos: scriptPort.Tok[] | null = null;
    for (let k = 1; k < toks.length; k++) {
        const t = toks[k]!;
        if (t.t === 0x2c) {
            out.push(t); // (<...>: the caller's id)
        } else if (t.t === 0x16 && toks[k + 1]?.t === 0x07) {
            const value = valueToks(toks, k + 2);
            if (value === null) return null;
            if (t.name() === c("id")) out.push(scriptPort.nameTok(c("id"), i), eq(), ...value);
            else if (t.name() === c(BASE_POS)) basePos = value;
            k += 1 + value.length;
        } else if (t.t === 0x16 && toks[k - 1]?.t !== 0x2d) {
            // (a style by name: its key points)
            const style = styles.globalStruct(t.name()!);
            keys = (style === undefined ? null : styles.keyPoints(style)) ?? keys;
        } else if (t.t === 0x03) {
            // (a structure of its own: its key points)
            const value = valueToks(toks, k);
            if (value === null) return null;
            const struct = structOf(value);
            keys = (struct === null ? null : styles.keyPoints(struct)) ?? keys;
            k += value.length - 1;
        }
    }
    if (keys === null) return null;
    if (basePos !== null) out.push(scriptPort.nameTok(styles.named(BASE_POS), i), eq(), ...basePos);
    out.push(scriptPort.nameTok(c("style"), i), eq(), scriptPort.nameTok(styles.named(styles.useChange(keys)), i));
    return out;
}

// A structure's tokens (`{ ... }`) read as a QB value (THPS3's .qb encoding), or null.
function structOf(toks: readonly scriptPort.Tok[]): qb.Struct | null {
    const parts: Buffer[] = [Buffer.from([0x16, 0, 0, 0, 0, 0x07])];
    for (const t of toks) {
        if (t.t === 0x1b || t.t === 0x1c) {
            const length = Buffer.alloc(4);
            length.writeUInt32LE(t.p.length);
            parts.push(Buffer.from([t.t]), length, t.p);
        } else parts.push(Buffer.from([t.t]), t.p);
    }
    parts.push(Buffer.from([0x00]));
    try {
        const value = new qb.QbFile(Buffer.concat(parts), "ChangeLocalMessage").globals[0]?.[1];
        return value instanceof qb.Struct ? value : null;
    } catch {
        return null;
    }
}

// THPS3's message styles (round GOALFLOW): a style is a global structure (goal_scripts.qb's panel_message_goal...) -
// its font, colours and key_points: the message's place, scale and alpha at times from its start. THPS3.exe reads
// them at 0x004571D0 / 0x00457760: a key's missing pos, scale or alpha is the key before's (the first's: the base -
// 0, 1, 128); `time` (seconds from the start, times 1000) is the time the key is reached; each frame the message moves
// on to the next key once its time has come (one key a frame: a key whose time has passed is reached on the next
// frame), in between it is interpolated linearly (0x004574C0); after the last key the message is gone. A key
// time of 100000 s and more is THPS3's "until taken away" (panel_message_XtoContinue's 1000000000, the pick-ups'
// 1200: kept - its message has an id that a later message or script replaces). Each style a message names becomes a
// THUG2 screen-element script, thps3_style_<name>: DoMorph to each key, then Die. Its font is THPS3's own (fontName),
// its colour THPS3's first colour and its box THPS3's `dims`, given to PANEL_MESSAGE.
export interface PortedStyle {
    script: string;
    font: string;
    rgba: readonly number[];
    dims: readonly [number, number];
    // (round CAREERSKATER2) its colours as THUG2's font colour table (16 entries, r g b a): entry n THPS3's colour n
    // modulo their count, as its colour codes pick them (messageText)
    table: readonly (readonly number[])[];
}
// (round T3COMP) THPS3's fonts (Data\Fonts\<name>.fnt) as the messages' own: the pipeline converts every one into the
// data overlay as fonts\thps3_font_<name>.fnt.xbx (ported_career_hud.ts writeGameFonts) and PANEL_MESSAGE's script
// loads it before its message. Names of their own, not the career HUD's thps3_small / thps3_trick: THUG2's LoadFont of
// a loaded font sets its spacing and colour table again (font.cpp load_font) - the messages' plain load would undo the
// HUD's. Before, THUG2's fonts stood in for them (title and large -> testtitle, whose L is a slanted script L: "GOZD",
// "UNZOCKED"; font2 -> dialog; trick -> newtrickfont...).
export const fontName = (file: string): string => `thps3_font_${file.replace(/\.fnt$/i, "").toLowerCase()}`;
const UNTIL_TAKEN_AWAY = 100000; // (seconds)
export class MessageStyles {
    private readonly globals: ReadonlyMap<number, qb.QbValue>;
    readonly text: (n: number) => string;
    private readonly used = new Map<number, { style: PortedStyle; lines: string[] }>();
    private readonly names: Map<number, string> | null;
    readonly fonts = new Set<string>(); // (the THPS3 fonts the styles used draw with - fontName)
    // (round CAREERSKATER2) the scripts' names: PANEL_MESSAGE and thps3_style_<name> for a level's own text; the data
    // overlay's skater layer (the pipeline's career_tricks.ts) names its own copies `<prefix>_panel_message` /
    // `<prefix>_style_<name>` - a level's scripts of the overlay's names would take the overlay's away at its unload.
    readonly panelMessage: string;
    // (round REACH-T3GOALS2) KillMessages' and ChangeLocalMessage's scripts (`<prefix>_kill_messages`,
    // `<prefix>_change_message`) and the change styles made from key points (`<prefix>_change_<hash>`)
    readonly killMessages: string;
    readonly changeMessage: string;
    private killUsed = false;
    private readonly changes = new Map<string, string[]>();
    private readonly prefix: string;
    // (`names`: the career's name table - the names the rewritten messages add are put in it)
    constructor(
        globals: ReadonlyMap<number, qb.QbValue>,
        text: (n: number) => string,
        names: Map<number, string> | null = null,
        prefix = "thps3",
    ) {
        this.globals = globals;
        this.text = text;
        this.names = names;
        this.prefix = prefix;
        this.panelMessage = prefix === "thps3" ? PANEL_MESSAGE : `${prefix}_panel_message`;
        this.killMessages = `${prefix}_kill_messages`;
        this.changeMessage = `${prefix}_change_message`;
    }

    // (round REACH-T3GOALS2) KillMessages' script, written with the styles' (stylesNs).
    useKill(): string {
        this.killUsed = true;
        return this.killMessages;
    }

    // (round REACH-T3GOALS2) A change's style - key points run from where the message is (changeLines) -, written with
    // the styles' (stylesNs); its script's name.
    useChange(keys: readonly qb.QbValue[]): string {
        const body = changeLines("", keys).slice(1).join("\n");
        const script = `${this.prefix}_change_${c(body).toString(16).padStart(8, "0")}`;
        if (!this.changes.has(script)) this.changes.set(script, changeLines(script, keys));
        return script;
    }

    // A THPS3 global that is a structure (a style), or undefined.
    globalStruct(name: number): qb.Struct | undefined {
        const value = this.globals.get(name);
        return value instanceof qb.Struct ? value : undefined;
    }

    // A style's key points (its own or its bases' - field), or null.
    keyPoints(style: qb.Struct): qb.QbValue[] | null {
        const keys = this.field(style, "key_points");
        return Array.isArray(keys) ? keys : null;
    }

    // The checksum of `text`, a name the rewritten messages write (put in the career's name table).
    named(text: string): number {
        this.names?.set(c(text), text);
        return c(text);
    }

    // The ported style of THPS3's style `name` (null: THPS3 defines none).
    use(name: number): PortedStyle | null {
        const done = this.used.get(name);
        if (done !== undefined) return done.style;
        const value = this.globals.get(name);
        if (!(value instanceof qb.Struct)) return null;
        // (a field the style and its bases don't give: THPS3's default style's - message_prop_default, panel.qb)
        const fallback = this.globals.get(c(DEFAULT_STYLE));
        const field = (key: string): qb.QbValue | undefined =>
            this.field(value, key) ?? (fallback instanceof qb.Struct ? this.field(fallback, key) : undefined);
        const fontFile = field("font");
        const dimsValue = field("dims");
        const dims: [number, number] =
            dimsValue instanceof qb.Vector ? [dimsValue.values[0] ?? 0, dimsValue.values[1] ?? 0] : [320, 112];
        const colours = this.field(value, "colors");
        const rgbaOf = (entry: qb.QbValue | undefined): number[] => {
            let rgba = [128, 128, 128, 128];
            if (entry instanceof qb.Struct) {
                const colour = entry.entries.find(([k, v]) => k === null && v instanceof qb.Vector)?.[1] as
                    | qb.Vector
                    | undefined;
                const alpha = numberOf(entry.get("alpha"));
                if (colour !== undefined) rgba = [...colour.values.slice(0, 3).map(Math.round), 128];
                if (alpha !== null) rgba[3] = Math.round(alpha);
            }
            return rgba;
        };
        const list = Array.isArray(colours) && colours.length ? colours : [undefined];
        const rgba = rgbaOf(list[0]);
        const table = Array.from({ length: 16 }, (_, n) => rgbaOf(list[n % list.length]));
        const script = `${this.prefix}_style_${this.text(name).toLowerCase()}`;
        const font = fontName(typeof fontFile === "string" ? fontFile : "small.fnt");
        this.fonts.add(font);
        const style: PortedStyle = { script, font, rgba, dims, table };
        const keys = this.field(value, "key_points");
        this.used.set(name, { style, lines: styleLines(script, Array.isArray(keys) ? keys : []) });
        return style;
    }

    // A style's field: its own, else its base styles' (a style naming another global structure as an unnamed entry -
    // skutils.qb's blue_box_props = { default_box_props ... } - has that one's fields under its own; the last named
    // base first).
    private field(style: qb.Struct, key: string, depth = 0): qb.QbValue | undefined {
        const own = style.get(key);
        if (own !== undefined || depth > 8) return own;
        for (const [k, v] of [...style.entries].reverse()) {
            const base = k === null && v instanceof qb.Name ? this.globals.get(v.value) : undefined;
            const found = base instanceof qb.Struct ? this.field(base, key, depth + 1) : undefined;
            if (found !== undefined) return found;
        }
        return undefined;
    }

    // The scripts of the styles used, as NeverScript text.
    // (and PANEL_MESSAGE's, when a style is used)
    stylesNs(): string {
        const lines = [...this.used.values()]
            .sort((a, b) => (a.style.script < b.style.script ? -1 : a.style.script > b.style.script ? 1 : 0))
            .flatMap((u) => u.lines);
        // (round REACH-T3GOALS2: KillMessages' and ChangeLocalMessage's, when used; a change's styles)
        const changes = [...this.changes.keys()].sort().flatMap((k) => this.changes.get(k)!);
        return (
            (lines.length ? `${panelMessageNs(this.panelMessage)}${lines.join("\n")}\n` : "") +
            (this.killUsed ? killMessagesNs(this.killMessages) : "") +
            (changes.length ? `${changeMessageNs(this.changeMessage)}${changes.join("\n")}\n` : "")
        );
    }
}

// (round T3COMP) PANEL_MESSAGE: THPS3's message (0x00456C80) is a text box of its style's dims (0x004C80A0) - its
// "|" a line break -, drawn in its style's font and replacing the message of its slot (messageRewrite). THUG2's text
// box is a TextBlockElement (its "\n" a line break; create_panel_message's TextElement draws "\n" as "n": the
// "Congratulations! n You Won" of the competitions); the font is loaded first - LoadFont of a loaded font does nothing,
// and the overlay has THPS3's fonts wherever THPS3's levels are (fontName). Its place, scale and alpha are the
// style's script's (styleLines), run on it as create_panel_message runs a style. No shadow: THPS3's messages had none.
// (round REACH-T3GOALS2) Each message is placed at its base_pos (`base_pos`, added to its style's places - its style's
// script is given it) and keeps what it was made with in its tag MESSAGE_TAG: KillMessages takes the messages that
// have it, ChangeLocalMessage makes one again from it, where it is now.
// (round T3TUT2) The box lays its text out as THPS3's (0x004C8270): a "|" (here "\n") is only a place a line may end,
// and a line ends at one only once it has run past the box's width - nothing else wraps (soft_line_ends, the engine's
// TextBlockElement). The tutorials' (60, 112) box breaks at every "|"; a (320, 112) one only where the line passed 320.
// Before, every "|" ended a line and the box's width wrapped too: the tutorials' text came a few words a line.
export const panelMessageNs = (script: string): string => `script ${script} {
    if GotParam color_tab {
        LoadFont <font_file> color_tab=<color_tab>
    } else {
        LoadFont <font_file>
    }
    if ! GotParam ${BASE_POS} {
        ${BASE_POS} = (0.0, 0.0)
    }
    kill_panel_message_if_it_exists id=<id>
    create_panel_message_layer_if_needed
    SetScreenElementLock id=panel_message_layer off
    CreateScreenElement {
        type=TextBlockElement
        parent=panel_message_layer
        id=<id>
        font=<font_face>
        text=<text>
        dims=<dims>
        pos=((320.0, 224.0) + <${BASE_POS}>)
        just=[center center]
        internal_just=[center center]
        rgba=<rgba>
        scale=1
        z_priority=-5
        not_focusable
        allow_expansion
        soft_line_ends
    }
    <id>:SetTags ${MESSAGE_TAG}={font_face=<font_face> text=<text> dims=<dims> ${BASE_POS}=<${BASE_POS}>}
    RunScriptOnScreenElement id=<id> <style> params={${BASE_POS}=<${BASE_POS}>}
}
`;

// (round REACH-T3GOALS2) KillMessages: every THPS3 message gone - the panel message layer's elements with MESSAGE_TAG.
export const killMessagesNs = (script: string): string => `script ${script} {
    if ScreenElementExists id=panel_message_layer {
        if GetScreenElementChildren id=panel_message_layer {
            GetArraySize <children>
            i = 0
            while {
                child = (<children> [<i>])
                if <child>:GetSingleTag ${MESSAGE_TAG} {
                    DestroyScreenElement id=<child>
                }
                i = (<i> + 1)
            } <array_size>
        }
    }
}
`;

// (round REACH-T3GOALS2) ChangeLocalMessage: the message of `id` (if there) made again as it was made, where it is now
// (its place, scale, alpha and colour), and the change's style run on it - THUG2 can't stop the style's script running on
// an element, so the old one goes with the old element.
export const changeMessageNs = (script: string): string => `script ${script} {
    if ! ScreenElementExists id=<id> {
        return
    }
    <id>:GetSingleTag ${MESSAGE_TAG}
    if ! GotParam ${MESSAGE_TAG} {
        return
    }
    if ! GotParam ${BASE_POS} {
        ${BASE_POS} = (<thps3_message>.${BASE_POS})
    }
    GetScreenElementProps id=<id>
    DestroyScreenElement id=<id>
    SetScreenElementLock id=panel_message_layer off
    CreateScreenElement {
        type=TextBlockElement
        parent=panel_message_layer
        id=<id>
        font=(<thps3_message>.font_face)
        text=(<thps3_message>.text)
        dims=(<thps3_message>.dims)
        pos=<pos>
        just=[center center]
        internal_just=[center center]
        rgba=<rgba>
        scale=<scale>
        alpha=<alpha>
        z_priority=-5
        not_focusable
        allow_expansion
        soft_line_ends
    }
    <id>:SetTags ${MESSAGE_TAG}={font_face=(<thps3_message>.font_face) text=(<thps3_message>.text) dims=(<thps3_message>.dims) ${BASE_POS}=<${BASE_POS}>}
    RunScriptOnScreenElement id=<id> <style> params={${BASE_POS}=<${BASE_POS}>}
}
`;

// (round REACH-T3GOALS2) A change's style: its key points from where the message is - a key's missing pos, scale or
// alpha stays as it is (THPS3 0x00457760: key 0 the message's place, scale and alpha now, a missing value the key
// before's); after the last key the message goes, unless a key holds it (UNTIL_TAKEN_AWAY).
export function changeLines(script: string, keys: readonly qb.QbValue[]): string[] {
    const lines = [
        `script ${script} {`,
        `    if ! GotParam ${BASE_POS} {`,
        `        ${BASE_POS} = (0.0, 0.0)`,
        "    }",
    ];
    let before = 0;
    let held = false;
    for (const key of keys) {
        if (!(key instanceof qb.Struct)) continue;
        const time = numberOf(key.get("time")) ?? 0;
        if (time >= UNTIL_TAKEN_AWAY) {
            held = true;
            break;
        }
        const step = Math.max(0, time - before);
        before = Math.max(before, time);
        const at = key.get("pos");
        const scale = numberOf(key.get("scale"));
        const alpha = numberOf(key.get("alpha"));
        const parts = [
            at instanceof qb.Vector
                ? `pos=((${num(at.values[0] ?? 0)}, ${num(at.values[1] ?? 0)}) + <${BASE_POS}>)`
                : "",
            scale !== null ? `scale=${num(scale)}` : "",
            alpha !== null ? `alpha=${num(Math.min(alpha, 128) / 128)}` : "",
        ].filter((p) => p);
        if (parts.length) lines.push(`    DoMorph time=${num(step)} ${parts.join(" ")}`);
        else if (step > 0) lines.push(`    wait ${num(step)} seconds`);
    }
    if (!held) lines.push("    Die");
    lines.push("}");
    return lines;
}

function numberOf(value: qb.QbValue | undefined): number | null {
    if (typeof value === "number") return value;
    return value instanceof Float ? value.value : null;
}
const num = (v: number): string => (Number.isInteger(v) ? `${v}.0` : String(Math.round(v * 10000) / 10000));
// (round REACH-T3GOALS2: its places from the message's base_pos - THPS3 0x0045784E adds it to each key's pos)
export function styleLines(script: string, keys: readonly qb.QbValue[]): string[] {
    const lines = [
        `script ${script} {`,
        `    if ! GotParam ${BASE_POS} {`,
        `        ${BASE_POS} = (0.0, 0.0)`,
        "    }",
    ];
    let pos: readonly number[] = [0, 0];
    let scale = 1;
    let alpha = 128;
    let before = 0;
    let held = false;
    keys.forEach((key, k) => {
        if (!(key instanceof qb.Struct)) return;
        const at = key.get("pos");
        if (at instanceof qb.Vector) pos = at.values;
        scale = numberOf(key.get("scale")) ?? scale;
        alpha = numberOf(key.get("alpha")) ?? alpha;
        const time = numberOf(key.get("time")) ?? 0;
        if (time >= UNTIL_TAKEN_AWAY) {
            held = true;
            return;
        }
        if (held) return;
        const step = k === 0 ? 0 : Math.max(0, time - before);
        before = Math.max(before, time);
        lines.push(
            `    DoMorph time=${num(step)} pos=((${num(pos[0] ?? 0)}, ${num(pos[1] ?? 0)}) + <${BASE_POS}>) scale=${num(scale)} ` +
                `alpha=${num(Math.min(alpha, 128) / 128)}`,
        );
    });
    if (!held) lines.push("    Die");
    lines.push("}");
    return lines;
}

// The translator's rewrites for the career copy (scriptPort TranslatorOptions.rewrites): GetGoal, StartGapTrick and
// THPS3's messages (messageRewrite - `styles`: THPS3's message styles, MessageStyles).
// (round T3CHEATS2) THPS3's Reset Level Goals: the script its pause menu's line runs (game.qb RefreshGameMenu: `AddLine
// ... text="Reset Level Goals" target="ResetLevelGoals" kill_menu`) - brought into each career level's copy (its
// CareerLevelIs branches decided for the level - careerEdit) and named in the career's json (reset_goals_script).
export const RESET_GOALS_SCRIPT = "ResetLevelGoals";
export const RESET_GOALS_SOURCE = "game.qb";
// THPS3's level-flag commands and the career's of the same meaning
// (a named flag's - the stat point and deck bits -, and any other bit's: the career's level flag of that number)
const LEVEL_FLAG_COMMANDS: readonly [string, string, string][] = [
    ["SetFlag", "PortedCareer_SetFlag", "PortedCareer_SetLevelFlag"],
    ["UnSetFlag", "PortedCareer_UnSetFlag", "PortedCareer_UnSetLevelFlag"],
    ["GetFlag", "PortedCareer_GetFlag", "PortedCareer_GetLevelFlag"],
    ["JustGotFlag", JUST_GOT_FLAG, JUST_GOT_LEVEL_FLAG],
];

export function careerRewrites(
    level: string,
    goals: ReadonlySet<string>,
    base: ReadonlyMap<number, (toks: scriptPort.Tok[]) => scriptPort.Tok[] | null> = new Map(),
    styles: MessageStyles | null = null,
    trickNames: readonly string[] = [],
    levelFlags: ReadonlyMap<number, string> = new Map(),
): Map<number, (toks: scriptPort.Tok[]) => scriptPort.Tok[] | null> {
    const out = new Map([...base, ...secretRewrites()]);
    // (round TWINTH8) IsCareerMode -> GameModeEquals is_ported_career (the header's list)
    out.set(c("IsCareerMode"), (toks) =>
        toks.length !== 1
            ? toks
            : [
                  scriptPort.nameTok(c("GameModeEquals"), toks[0]!.i),
                  scriptPort.nameTok(c(IS_PORTED_CAREER), toks[0]!.i),
              ],
    );
    // (round T3CHEATS2) UnSetGoal Goal=GOAL_<x> (THPS3's goal bit cleared - game.qb ResetLevelGoals) ->
    // PortedCareer_UnSetGoal name=<level>_classic_goal_<kind>: the goal unbeaten (the engine's ported_career.h); none
    // when the career has no such goal here (THPS3 cleared a bit no goal used)
    out.set(c("UnSetGoal"), (toks) => {
        const at = toks.findIndex((t, k) => t.name() === c("Goal") && toks[k + 1]?.t === 0x07);
        const value = at < 0 ? undefined : toks[at + 2];
        const kind = value?.t === 0x16 ? GOAL_KINDS.get(value.name()!) : undefined;
        const id = kind === undefined ? null : `${level}_classic_goal_${kind}`;
        if (id === null || !goals.has(id)) return null;
        const i = toks[0]!.i;
        return [
            scriptPort.nameTok(c(UNSET_GOAL), i),
            scriptPort.nameTok(c("name"), i),
            new scriptPort.Tok(0x07, Buffer.alloc(0), i),
            scriptPort.nameTok(c(id), i),
        ];
    });
    // (round T3CHEATS2) SetFlag / UnSetFlag / GetFlag flag=<a level bit the career keeps> - the level's stat points and
    // deck (`levelFlags`: the save import's level_flag_bits rule, thps3_save.ts levelFlagConstants) - are the career's
    // flag of that bit (PortedCareer_SetFlag...: its save), as the pick-ups set it; any other flag stays THUG2's
    // (round REACH-T3GOALS) and any other flag is the career's level flag of its number - PortedCareer_SetLevelFlag...
    // flag=<the statement's value>, the rest of the statement as it was (GetFlag's `clear` too)
    for (const [command, ported, byNumber] of LEVEL_FLAG_COMMANDS)
        out.set(c(command), (toks) => {
            const at = toks.findIndex((t, k) => t.name() === c("flag") && toks[k + 1]?.t === 0x07);
            const value = at < 0 ? undefined : toks[at + 2];
            const flag = value?.t === 0x16 ? levelFlags.get(value.name()!) : undefined;
            const i = toks[0]!.i;
            if (flag === undefined) return [scriptPort.nameTok(c(byNumber), i), ...toks.slice(1)];
            return [
                scriptPort.nameTok(c(ported), i),
                scriptPort.nameTok(c("flag"), i),
                new scriptPort.Tok(0x07, Buffer.alloc(0), i),
                scriptPort.nameTok(c(flag), i),
            ];
        });
    // (round REACH-T3GOALS) SetGoal / JustGotGoal goal=GOAL_<x> -> the career's goal of that kind here (none: left out /
    // false, as GetGoal's); SetScoreGoal ... goal=GOAL_<x> -> PortedCareer_SetScoreGoal with name=<the goal>
    const goalOf = (toks: scriptPort.Tok[]): { at: number; id: string } | null => {
        const at = toks.findIndex((t, k) => t.name() === c("Goal") && toks[k + 1]?.t === 0x07);
        const value = at < 0 ? undefined : toks[at + 2];
        const kind = value?.t === 0x16 ? GOAL_KINDS.get(value.name()!) : undefined;
        const id = kind === undefined ? null : `${level}_classic_goal_${kind}`;
        return id === null || !goals.has(id) ? null : { at, id };
    };
    const byGoal =
        (command: string) =>
        (toks: scriptPort.Tok[]): scriptPort.Tok[] | null => {
            const g = goalOf(toks);
            if (g === null) return null;
            const i = toks[0]!.i;
            const rest = toks.slice(1).filter((_, k) => k + 1 < g.at || k + 1 > g.at + 2);
            return [
                scriptPort.nameTok(c(command), i),
                ...rest,
                scriptPort.nameTok(c("name"), i),
                new scriptPort.Tok(0x07, Buffer.alloc(0), i),
                scriptPort.nameTok(c(g.id), i),
            ];
        };
    out.set(c("SetGoal"), byGoal(SET_GOAL_WON));
    out.set(c("JustGotGoal"), byGoal(JUST_GOT_GOAL));
    out.set(c("SetScoreGoal"), byGoal(SET_SCORE_GOAL));
    out.set(c("ClearScoreGoals"), (toks) => [scriptPort.nameTok(c(CLEAR_SCORE_GOALS), toks[0]!.i), ...toks.slice(1)]);
    // (round T3TUT2: THPS3's TogglePanel as THUG2's HUD scripts in the career too - Canada's log loader camera)
    for (const [k, v] of panelRewrites()) out.set(k, v);
    for (const [k, v] of slotTrickRewrites()) out.set(k, v); // (round T3TUT3)
    if (styles !== null) for (const m of MESSAGE_COMMANDS) out.set(c(m), messageRewrite(styles));
    out.set(c("GetGoal"), (toks) => {
        // GetGoal Goal=GOAL_<x> -> GoalManager_HasWonGoal name=<level>_classic_goal_<kind>; null (false) when the
        // career has no such goal here
        const at = toks.findIndex((t, k) => t.name() === c("Goal") && toks[k + 1]?.t === 0x07);
        const value = at < 0 ? undefined : toks[at + 2];
        const kind = value?.t === 0x16 ? GOAL_KINDS.get(value.name()!) : undefined;
        const id = kind === undefined ? null : `${level}_classic_goal_${kind}`;
        if (id === null || !goals.has(id)) return null;
        const i = toks[0]!.i;
        return [
            scriptPort.nameTok(c("GoalManager_HasWonGoal"), i),
            scriptPort.nameTok(c("name"), i),
            new scriptPort.Tok(0x07, Buffer.alloc(0), i),
            scriptPort.nameTok(c(id), i),
        ];
    });
    // StartGapTrick tricktext="x" gapscript=<script> -> thps3_career_start_gap_trick, the same parameters (gapscript
    // stays a script the skater runs: script_port's SCRIPT_KEYS brings it along) and tricktexts=[...]: the names of
    // THUG2's tricks that THPS3's test takes for the text (gapTrickNames)
    out.set(c("StartGapTrick"), (toks) => {
        const i = toks[0]!.i;
        const at = toks.findIndex((t, k) => t.name() === c("tricktext") && toks[k + 1]?.t === 0x07);
        const text = at < 0 ? undefined : toks[at + 2];
        const call = [scriptPort.nameTok(c(START_GAP_TRICK), i), ...toks.slice(1)];
        if (text === undefined || (text.t !== 0x1b && text.t !== 0x1c)) return call;
        const wanted = text.p.toString("latin1").replace(/\0+$/, "");
        const names = gapTrickNames(wanted, trickNames);
        call.push(scriptPort.nameTok(c("tricktexts"), i), new scriptPort.Tok(0x07, Buffer.alloc(0), i));
        call.push(new scriptPort.Tok(0x05, Buffer.alloc(0), i));
        for (const n of names) call.push(new scriptPort.Tok(0x1b, Buffer.from(`${n}\0`, "latin1"), i));
        call.push(new scriptPort.Tok(0x06, Buffer.alloc(0), i));
        return call;
    });
    return out;
}

// Free skate's rewrites (round LEFTOUT34B): `base`, THPS3's messages in its styles (messageRewrite) and the cut scenes'
// cameras by name (cameraRewrites - the names go into `cameras`), as the career's - not its goal commands (GetGoal,
// StartGapTrick: the career's goals).
export function freeSkateRewrites(
    base: ReadonlyMap<number, (toks: scriptPort.Tok[]) => scriptPort.Tok[] | null>,
    styles: MessageStyles,
    cameras: Set<string>,
    levelFlags: ReadonlyMap<number, string> = new Map(),
): Map<number, (toks: scriptPort.Tok[]) => scriptPort.Tok[] | null> {
    const out = new Map([
        ...base,
        ...cameraRewrites(cameras),
        ...freeSkateFlagRewrites(levelFlags),
        ...panelRewrites(),
        ...slotTrickRewrites(), // (round T3TUT3)
        ...freeSkateCareerStateRewrites(), // (round T3INTRO2)
    ]);
    for (const m of MESSAGE_COMMANDS) out.set(c(m), messageRewrite(styles));
    return out;
}

// (round T3INTRO2) THPS3's career-module commands that run in every mode, as free skate runs them - the engine keeps
// THPS3's state for each (NOT ORIGINAL commands, src/game/skate/career_cheats.h, ported_career.h):
//   CareerLevelIs <n>  (THPS3.exe 0x00420720) whether the career module's level (+0x138) is n. Every load script sets it
//                      (levels.qb Load_<x>: `CareerStartLevel level=LevelNum_<x>`, 0x004205E0), in every mode, so in
//                      free skate a level's own `if CareerLevelIs LevelNum_<x>` branch runs - StartRunScript's,
//                      GameStart's, CompIntroSequence's, the levels' own. -> PortedCareer_CareerLevelIs <n>: the level
//                      structure's source_career_level (the converter writes the load script's number), set as the level
//                      loads. Before, THUG2's CareerLevelIs answered by THUG2's story mode, never a THPS3 level.
//   SetScoreGoal Score=<n> GoalScript=<s> goal=<g> / ClearScoreGoals (0x00421630 / 0x004215C0) a slot of the skate
//                      module's score-goal table (+0x15C: 64 slots of score, script, goal, by goal number) written /
//                      every slot's score 0. Read only by the score test (0x0049A420), which returns at once outside
//                      the career (the game mode's is_career: free skate's is 0) - so in free skate the table is set
//                      and never tested, nothing shown. -> PortedCareer_SetScoreGoal / PortedCareer_ClearScoreGoals, the
//                      same parameters (THPS3's goal number - the engine keeps the slot by it outside a career).
// (round T3INTRO3: core's name - the THPS4 / THUG1 layers run their CareerLevelIs as it too)
export const CAREER_LEVEL_IS = SOURCE_CAREER_LEVEL_IS;
export function freeSkateCareerStateRewrites(): Map<number, (toks: scriptPort.Tok[]) => scriptPort.Tok[] | null> {
    const renamed =
        (to: string) =>
        (toks: scriptPort.Tok[]): scriptPort.Tok[] => [scriptPort.nameTok(c(to), toks[0]!.i), ...toks.slice(1)];
    return new Map([
        [c("CareerLevelIs"), renamed(CAREER_LEVEL_IS)],
        [c("SetScoreGoal"), renamed(SET_SCORE_GOAL)],
        [c("ClearScoreGoals"), renamed(CLEAR_SCORE_GOALS)],
    ]);
}
// (the THPS3 commands those rewrite that THUG2 hasn't - the translator checks a statement under the source's name)
// (round TWINTH29: and MedalsGreaterThan - freeSkateFlagRewrites)
export const FREE_SKATE_STATE_COMMANDS: readonly string[] = ["SetScoreGoal", "ClearScoreGoals", "MedalsGreaterThan"];

// (round T3TUT2) The career whose flags THPS3's levels' free skate changes and reads (thps3_career.ts careerJson's id).
export const FLAG_CAREER = "thps3";
// (round T3TUT2) THPS3's flags in free skate are its career's, as THPS3 kept them: SetGlobalFlag / UnSetGlobalFlag /
// GetGlobalFlag (THPS3.exe 0x00420FA0 / 0x00420E70's family) and SetFlag / UnSetFlag / GetFlag / JustGotFlag (0x00420BF0,
// 0x00420D30) take the current skater's Career (0x00438B10) whatever the game mode - its GlobalFlags and the current
// level's LevelFlags, the save's (thps3_save.ts). So in free skate they are the THPS3 career's flags: the commands the
// career copy has (FLAG_COMMANDS, LEVEL_FLAG_COMMANDS - the same names, the same level-flag keys) with career=thps3, the
// engine's flags of that career while it isn't the active one (ported_career.h: held, written into its file). The
// tutorials' SPECIAL_HAS_SEEN_TUTORIALS (the long welcome once) and TUTORIAL_RUNNING (the pause menu's Tutorials Menu),
// the Ship's SHIP_SECRET_UNLOCKED, the levels' own flags. Before, THUG2's GetGlobalFlag read THUG2's flag of the number,
// SetGlobalFlag was left out, and SetFlag / GetFlag were THUG2's career's level flags - saved in THUG2's own career.
export function freeSkateFlagRewrites(
    levelFlags: ReadonlyMap<number, string> = new Map(),
    career = FLAG_CAREER,
): Map<number, (toks: scriptPort.Tok[]) => scriptPort.Tok[] | null> {
    const careerArg = (i: number): scriptPort.Tok[] => [
        scriptPort.nameTok(c("career"), i),
        new scriptPort.Tok(0x07, Buffer.alloc(0), i),
        scriptPort.nameTok(c(career), i),
    ];
    const out = new Map<number, (toks: scriptPort.Tok[]) => scriptPort.Tok[] | null>();
    for (const [from, to] of FLAG_COMMANDS)
        out.set(c(from), (toks) => [scriptPort.nameTok(c(to), toks[0]!.i), ...toks.slice(1), ...careerArg(toks[0]!.i)]);
    for (const [command, ported, byNumber] of LEVEL_FLAG_COMMANDS)
        out.set(c(command), (toks) => {
            const at = toks.findIndex((t, k) => t.name() === c("flag") && toks[k + 1]?.t === 0x07);
            const value = at < 0 ? undefined : toks[at + 2];
            const flag = value?.t === 0x16 ? levelFlags.get(value.name()!) : undefined;
            const i = toks[0]!.i;
            if (flag === undefined) return [scriptPort.nameTok(c(byNumber), i), ...toks.slice(1), ...careerArg(i)];
            return [
                scriptPort.nameTok(c(ported), i),
                scriptPort.nameTok(c("flag"), i),
                new scriptPort.Tok(0x07, Buffer.alloc(0), i),
                scriptPort.nameTok(c(flag), i),
                ...careerArg(i),
            ];
        });
    // (round TWINTH29) MedalsGreaterThan n reads the same career (THPS3.exe 0x0041C8E0: 0x004BB0E0 on the current skater's
    // career, 0x00438B10, whatever the mode) - the engine's goal count of that career with career=<id> (its file's goals
    // won, ported_career.cpp cfunc_goals_won_more_than). Its free skate copy of EndRun_CheckForLevelsOpen /
    // Goal_CheckProVideoUnlock had it decided false (not in THUG2). GoalsGreaterThan stays THUG2's command of the name in
    // free skate, as before.
    out.set(c("MedalsGreaterThan"), (toks) => [
        scriptPort.nameTok(c(GOAL_COUNT), toks[0]!.i),
        ...toks.slice(1),
        scriptPort.nameTok(c("competitions"), toks[0]!.i),
        ...careerArg(toks[0]!.i),
    ]);
    return out;
}
// (the commands freeSkateFlagRewrites rewrites: the translator tests a statement's own name against LEFT_OUT -
// SetGlobalFlag... - so they are kept in)
export const FREE_SKATE_FLAG_COMMANDS: readonly string[] = [
    ...FLAG_COMMANDS.keys(),
    ...["SetFlag", "UnSetFlag", "GetFlag", "JustGotFlag"],
].map((n) => n.toLowerCase());

// (round T3TUT2) THPS3's TogglePanel <n> (THPS3.exe 0x004221C0 -> 0x0045AE80: the panel's shown flag, +0x54) hides the
// HUD while 0 - the panel draws only its messages then (0x0045ACA0: with +0x54 clear the score, trick text and meters'
// parts are put away and only the message list is updated; 0x0045ADB0) - and shows it again with 1: the tutorials hide
// it while a chapter's text is up (TutorialIntroSetup / TutorialOutroSetup: TogglePanel 0; TutorialIntroDone: 1).
// THUG2's HUD of the same meaning is player1_panel_container (score, trick text, special meter, balance - its
// messages are on panel_message_layer, apart): hide_panel_stuff / show_panel_stuff (panelstuff.qb) take it away and
// back. A TogglePanel whose value isn't a number THPS3's scripts never write: left as it is.
export const TOGGLE_PANEL = "TogglePanel";
export const HIDE_PANEL = "hide_panel_stuff";
export const SHOW_PANEL = "show_panel_stuff";
export function panelRewrites(): Map<number, (toks: scriptPort.Tok[]) => scriptPort.Tok[] | null> {
    return new Map([
        [
            c(TOGGLE_PANEL),
            (toks: scriptPort.Tok[]): scriptPort.Tok[] | null => {
                const value = toks[1];
                if (value?.t !== 0x17) return toks;
                return [scriptPort.nameTok(c(value.p.readInt32LE(0) === 0 ? HIDE_PANEL : SHOW_PANEL), toks[0]!.i)];
            },
        ],
    ]);
}
// (round T3TUT3) THPS3's SetSlotTrick Slot=<slot> Trick=<trick> (its skater member 0x004AEAE0, the case at 0x004B0D19)
// maps the slot to the trick structure named in the skater's trick mappings - protricks.qb's Remap_Trickslot: the
// tutorials' chapter 11 gives SpAir_L_R_Circle (Left Right Circle) Christ Air. THUG2's member of the name maps a slot to a
// created trick's index (a pair: game/rider/trick_member_functions.cpp), so THPS3's statement does nothing there; the
// engine's PortedSetSlotTrick is THPS3's member (the same file). The statement is checked as SetSlotTrick (THUG2 has it).
export const SET_SLOT_TRICK = "SetSlotTrick";
export const PORTED_SET_SLOT_TRICK = "PortedSetSlotTrick";
export function slotTrickRewrites(): Map<number, (toks: scriptPort.Tok[]) => scriptPort.Tok[] | null> {
    return new Map([
        [
            c(SET_SLOT_TRICK),
            (toks: scriptPort.Tok[]): scriptPort.Tok[] | null => [
                scriptPort.nameTok(c(PORTED_SET_SLOT_TRICK), toks[0]!.i),
                ...toks.slice(1),
            ],
        ],
    ]);
}

// PLAY_CAM's script (NeverScript). Free skate's cut scenes rewrite PlaySkaterCamAnim to it as the career's do
// (freeSkateRewrites -> cameraRewrites), so the level .qb has it too; the career .qb's copy, loaded after, is the same.
export function playCamNs(): string {
    return [`script ${PLAY_CAM} {`, "    KillSkaterCamAnim all", "    PlaySkaterCamAnim <...>", "}"].join("\n");
}

// The career .qb's own scripts (NeverScript): the Got_ scripts of the goals the level has, and the gap trick watch.
// (round REACH-T3GOALS: the Got_ scripts are THPS3's own - goal_scripts.qb, translated - no stand-ins)
export function careerScriptsNs(_level: string, _flags: readonly FlagGoal[]): string {
    const lines: string[] = [];
    lines.push(
        playCamNs(),
        `script ${UNPAUSE_FLOW} {`,
        "    FireEvent type=thps3_game_flow_unpaused",
        "}",
        `script ${WAIT_FOR_X} {`,
        "    while {",
        "        if ! ControllerPressed X {",
        "            break",
        "        }",
        "        wait 1 gameframe",
        "    } repeat",
        "    while {",
        "        if ControllerPressed X {",
        "            break",
        "        }",
        "        wait 1 gameframe",
        "    } repeat",
        "}",
        // (run by the skater, as THPS3's StartGapTrick: the watch spawned on it)
        `script ${START_GAP_TRICK} {`,
        `    Obj_SpawnScript ${GAP_TRICK} params={tricktexts=<tricktexts> gapscript=<gapscript>}`,
        "}",
        // (THPS3's CheckGapTricks: when the combo going on lands with the trick among its tricks, the gapscript runs on
        // the skater; a bail ends it without. The combo: the skater's score pot - one not started within two seconds
        // of the spot is none)
        `script ${GAP_TRICK} {`,
        "    got = 0",
        "    started = 0",
        "    waited = 0",
        // (NeverScript's loop is `while { } repeat` - a `begin` is compiled as a name: no loop, its break outside one)
        "    GetArraySize <tricktexts>",
        "    names = <array_size>",
        "    while {",
        "        index = 0",
        "        while {",
        "            if (<index> < <names>) {",
        "                GetNumberOfTrickOccurrences TrickText=(<tricktexts> [<index>])",
        "                if (<Number_Of_Occurrences> > 0) {",
        "                    got = 1",
        "                }",
        "            } else {",
        "                break",
        "            }",
        "            index = (<index> + 1)",
        "        } repeat",
        "        if CurrentScorePotGreaterThan 0 {",
        "            started = 1",
        "        } else {",
        "            if (<started> = 1) {",
        "                break",
        "            }",
        "            if (<waited> > 120) {",
        "                break",
        "            }",
        "        }",
        "        waited = (<waited> + 1)",
        "        wait 1 gameframe",
        "    } repeat",
        "    if (<got> = 1) {",
        "        if ! IsInBail {",
        "            Obj_SpawnScript <gapscript>",
        "        }",
        "    }",
        "}",
    );
    return `${lines.join("\n")}\n`;
}

// THPS3's gap trick test (CheckGapTricks 0x00456140): a trick of the combo counts when its name contains the text,
// letters' case aside (0x00410340) - "50-50" is BS 50-50 and FS 50-50, "Nosegrind" BS / FS Nosegrind and Hang Ten
// Nosegrind. THUG2's GetNumberOfTrickOccurrences counts one name exactly: the career's watch is given every name of
// THUG2's tricks (thug2TrickNames) that contains the text, and the text itself.
export function gapTrickNames(text: string, trickNames: readonly string[]): string[] {
    const needle = text.toLowerCase();
    const out = [text];
    for (const n of trickNames) if (n.toLowerCase().includes(needle) && !out.includes(n)) out.push(n);
    return out;
}

// The names of THUG2's tricks: every `Name="..."` / `Name=%"..."` in its scripts that isn't a file's (an animation's
// path).
export function thug2TrickNames(qbs: Iterable<Uint8Array>): string[] {
    const NAME = c("Name");
    const names = new Set<string>();
    for (const data of qbs) {
        const b = Buffer.from(data);
        for (let k = 0; k + 11 <= b.length; k++) {
            if (b[k] !== 0x16 || b.readUInt32LE(k + 1) !== NAME || b[k + 5] !== 0x07) continue;
            if (b[k + 6] !== 0x1b && b[k + 6] !== 0x1c) continue;
            const length = b.readUInt32LE(k + 7);
            if (length < 2 || length > 64 || k + 11 + length > b.length) continue;
            const text = b.subarray(k + 11, k + 11 + length - 1).toString("latin1");
            if (!text.includes("\\") && !text.includes(".")) names.add(text);
        }
    }
    return [...names].sort();
}

// The scripts that end a gap by its start node's link: a statement calling EndGap without a GapID. THUG2's EndGap
// without one (RiderGapTracker::end_gap 0x00512770) ends only a gap started at a node that LINKS to the script's node,
// as THPS3's does (Foundry's TC's rail: TRGP_Gap_TrickSpot_Rail01 StartRailGap, Links=[Rail02], whose EndGap's
// gapscript is the trick spot's).
export function linkGapEnds(scripts: ReadonlyMap<number, Uint8Array>): Set<number> {
    const out = new Set<number>();
    for (const [name, code] of scripts) {
        let line: number[] = [];
        const ends = (): boolean => line.includes(c("EndGap")) && !line.includes(c("GapID"));
        for (const [, t, p] of qb.tokens(code, true)) {
            if (t === 0x01 || t === 0x02 || t === 0x00) {
                if (ends()) out.add(name);
                line = [];
            } else if (t === 0x16) {
                line.push(p.readUInt32LE(0));
            }
        }
        if (ends()) out.add(name);
    }
    return out;
}

// Which Got_ scripts the career copy of a level's scripts calls (a goal whose Got_ script no kept statement calls
// can't be completed - the record's per-goal list).
export function gotCalls(scripts: ReadonlyMap<number, Uint8Array>): Map<FlagGoal, number[]> {
    const out = new Map<FlagGoal, number[]>();
    for (const [name, code] of scripts) {
        const used = new Set<number>();
        for (const [, t, p] of qb.tokens(code, true)) if (t === 0x16) used.add(p.readUInt32LE(0));
        for (const [script, kind] of GOT_SCRIPTS) {
            if (!used.has(c(script))) continue;
            const list = out.get(kind) ?? [];
            list.push(name);
            out.set(kind, list);
        }
    }
    return out;
}

// (THPS3's object variables - Obj_VarSet / Obj_VarInc / Obj_VarEQ / Obj_VarGT, the scripted goals' counters - were
// object tags here until round NODROP: the decomp's engine has them on every object now (core added_members.ts), so
// the career runs THPS3's statements as they are.)

// --- THPS3's peds with goals of their own (round CAREER3c) -------------------------------------------------------------

// Some of THPS3's scripted goals complete only in a ped's own script (Canada's bully: AJC_Can_Script_Snowball_Bully sets
// the exception handler AJC_Can_Script_Goal_Finished, which calls Got_Scripted1; Suburbia's TRG_Ped_ThinMan_Axe,
// Airport's family - ajc / alf / cpf_scripts.qb). The free-skate port makes THPS3's peds THUG2's ped AI (thps3_levels.ts
// pedestrian()), so those scripts never run there. The rule: in the career, a ped keeps its own THPS3 TriggerScript when
// that script - through what it runs (calls, gotos, spawned scripts, exception handlers: any script it names), the
// objects it creates and the objects it sends an exception or a flag to (their own scripts, which then run: peds, and since
// round THPS3GOALS any object node - Canada's grommets send EXCEPTION_GROMMET_IMPRESSED to the game object
// TRG_Grommet_Counter, whose handler counts them and wins the goal) - reaches a goal's Got_ script. Read over the
// career copy's translated scripts (what would run), not THPS3's.

// THPS3's script files of its people's behaviours (Data\Scripts\sk3_pedscripts.qb: SK3_ImpressMePed, the
// ImpressPed_* states, the generic ped reactions), which a goal ped's own script calls - Canada's grommets
// (AJC_Can_Script_Grommet: SK3_ImpressMePed, which praises the skater and sends the goal's counter its exception).
// The free-skate port leaves them out (THUG2's ped AI runs its peds - script_port.DEFAULT_SOURCES); a career ped that
// keeps its THPS3 script keeps these too (round THPS3GOALS).
// (round SHPPED: and bdj_pedscripts.qb, Cruise Ship's people's - BDJ_SHP_PowerGuy and its states, which the power box
// man's own script runs; he became a goal ped when the ferry goal's SendException to him was followed. THPS3's Scripts
// folder has no other people's-behaviour file.)
export const PED_SOURCES: readonly string[] = ["sk3_pedscripts.qb", "bdj_pedscripts.qb"];

// The statements' commands that start another ped's script running: Create name=<ped> (the ped made, its
// TriggerScript run) - also as the translation writes it, thps3_levels.ts CREATE_ONCE (IsAlive first: round SUBHOUSES;
// before round THPS3GOALS this list missed it, and every ped made by a Create lost its own script in the career:
// Suburbia's axe-carrying Thin Man) - and SendException <ex> name=<ped> (the handler its script set runs), and
// SendFlag name=<object> <flag> (the object's running script reads it - Obj_FlagSet: Airport's pickpockets flag
// TRG_GO_TerroristCounter, whose loop counts them and wins the goal; before round THPS3GOALS part 2 this list missed it,
// and the pickpockets were THUG2's walking peds in the career).
export const CREATE_ONCE_NAME = "thps3_create_once";
const STARTS_PED = new Set(["Create", CREATE_ONCE_NAME, "SendException", "SendFlag"].map(c));

// Per script: the scripts it names (any name that is a translated script) and the objects (`objects`: node name ->
// its TriggerScript) its Create / SendException statements name.
function scriptEdges(
    scripts: ReadonlyMap<number, Uint8Array>,
    peds: ReadonlyMap<number, number>,
): Map<number, { scripts: Set<number>; peds: Set<number>; names: Set<number> }> {
    const out = new Map<number, { scripts: Set<number>; peds: Set<number>; names: Set<number> }>();
    for (const [name, code] of scripts) {
        const e = { scripts: new Set<number>(), peds: new Set<number>(), names: new Set<number>() };
        let line: number[] = [];
        const flush = (): void => {
            // (the command: the statement's first name - after an `if` / `not` it is the first name too)
            if (line.length && STARTS_PED.has(line[0]!)) for (const v of line) if (peds.has(v)) e.peds.add(v);
            line = [];
        };
        for (const [, t, p] of qb.tokens(code, true)) {
            if (EOL.has(t)) {
                flush();
                continue;
            }
            if (t !== 0x16) continue;
            const v = p.readUInt32LE(0);
            line.push(v);
            e.names.add(v);
            if (scripts.has(v)) e.scripts.add(v);
        }
        flush();
        out.set(name, e);
    }
    return out;
}

// The peds (THPS3 node names) whose own TriggerScript reaches a Got_ script (the rule above), and the peds a script
// that reaches one starts (Create / SendFlag / SendException - STARTS_PED: round SHPPED). `peds`: node name -> its
// THPS3 TriggerScript; `objects`: every object node's (peds' too) - the ones a script may start; `scripts`: the
// translated scripts of a run with those scripts among the roots.
export function goalPeds(
    scripts: ReadonlyMap<number, Uint8Array>,
    peds: ReadonlyMap<number, number>,
    objects: ReadonlyMap<number, number> = peds,
): number[] {
    const edges = scriptEdges(scripts, new Map([...objects, ...peds]));
    const started = new Map([...objects, ...peds]);
    const got = new Set([...GOT_SCRIPTS.keys()].map(c));
    const reaches = new Map<number, boolean>();
    const visit = (start: number): boolean => {
        // (a breadth-first walk from the script: scripts named, peds started)
        const seen = new Set<number>([start]);
        const todo = [start];
        while (todo.length) {
            const s = todo.pop()!;
            const e = edges.get(s);
            if (e === undefined) continue;
            for (const v of e.names) if (got.has(v)) return true;
            const next = [...e.scripts, ...[...e.peds].map((p) => started.get(p)!)];
            for (const n of next) {
                if (seen.has(n)) continue;
                seen.add(n);
                todo.push(n);
            }
        }
        return false;
    };
    const reachesGot = (script: number): boolean => {
        let r = reaches.get(script);
        if (r === undefined) {
            r = visit(script);
            reaches.set(script, r);
        }
        return r;
    };
    // (round SHPPED: and the peds a goal's own scripts start - Create / SendFlag / SendException them: a script that
    // reaches a Got_ script and starts a ped makes that ped's script part of the goal too, whatever the ped's own script
    // reaches. Cruise Ship's prop cut scene: BDJ_SHP_TriggerPropLogic2 - which ends in Got_Scripted2 - creates
    // TRG_FlyingPed and flags it BDJ_BOARDBROKEN; the ped's own script, which flies it along its path into the sea, names
    // no goal. Before, only the ped's own script was walked and the flying ped stood as THUG2's ped AI.)
    const startedByGoal = new Set<number>();
    for (const [script, e] of edges) {
        const started = [...e.peds].filter((p) => peds.has(p));
        if (started.length && reachesGot(script)) for (const p of started) startedByGoal.add(p);
    }
    const out: number[] = [];
    for (const [ped, script] of peds) if (startedByGoal.has(ped) || reachesGot(script)) out.push(ped);
    return out;
}

// (compiled code's tokens: a random's branches start at the offsets its payload gives - script_port.Source's reading;
// `weights`: THUG2's randoms carry a u16 weight per branch)
function rawChoices(toks: readonly qb.Token[], weights: boolean): (k: number) => number[] {
    const at = new Map<number, number>();
    toks.forEach(([offset], k) => {
        at.set(offset, k);
    });
    return (k) => {
        const [offset, , p] = toks[k]!;
        const n = p.readUInt32LE(0);
        const base = 4 + (weights ? 2 * n : 0);
        const out: number[] = [];
        for (let m = 0; m < n; m++) {
            const k2 = at.get(offset + 1 + base + 4 * m + 4 + p.readUInt32LE(base + 4 * m));
            if (k2 !== undefined) out.push(k2);
        }
        return out;
    };
}

// The animations (their names' checksums) the scripts a ped runs play: each `Anim =` value (core's
// script_port.animValue: the one value after `=`, bare flags after it are flags - round T3PEDS).
// `roots`: the peds' scripts.
// An animation named by a parameter (`Anim = <Idle2>` - sk3_pedscripts' people: ImpressPed_Waiting) is the parameter's
// value, not its name: every value the reached scripts give that key (`Idle2 = GrommetIdle` in a call) and every one a
// structure in `globals` they name gives it (`ImpressPed_Startup GrommetParams`: GrommetParams' Idle2 = GrommetIdle).
export function pedAnims(
    scripts: ReadonlyMap<number, Uint8Array>,
    roots: readonly number[],
    globals: ReadonlyMap<number, qb.QbValue> = new Map(),
    // (round ANIMAUDIT: THUG2's scripts of the names the port doesn't define - the shop clerk's Ped_Idle01)
    thug2: Pick<scriptPort.Thug2, "calledScripts"> | null = null,
): Set<number> {
    const anim = c("Anim");
    const out = new Set<number>();
    const seen = new Set<number>();
    const params = new Set<number>(); // the parameters an Anim names
    const given = new Map<number, Set<number>>(); // key -> the names the scripts' `key = name` give it
    const named = new Set<number>(); // the globals the scripts name
    const todo = [...roots];
    const bodies: scriptPort.AnimToken[][] = [];
    const read = (flat: readonly scriptPort.AnimToken[], choices: (k: number) => readonly number[]): void => {
        for (let i = 0; i < flat.length; i++) {
            const { t, p } = flat[i]!;
            if (t !== 0x16) continue;
            const v = p.readUInt32LE(0);
            if (scripts.has(v)) todo.push(v);
            if (globals.has(v)) named.add(v);
            if (flat[i + 1]?.t === 0x07 && flat[i + 2]?.t === 0x16 && flat[i - 1]?.t !== 0x2d) {
                const values = given.get(v) ?? new Set<number>();
                values.add(flat[i + 2]!.p.readUInt32LE(0));
                given.set(v, values);
            }
            if (v !== anim || flat[i + 1]?.t !== 0x07) continue;
            const value = scriptPort.animValue(flat, i + 2, choices);
            for (const n of value.names) out.add(n);
            for (const n of value.params) params.add(n);
        }
    };
    while (todo.length) {
        const s = todo.pop()!;
        if (seen.has(s)) continue;
        seen.add(s);
        const code = scripts.get(s);
        if (code === undefined) continue;
        const toks = [...qb.tokens(code, true)];
        const flat = toks.map(([, t, p]) => ({ t, p }));
        bodies.push(flat);
        read(flat, rawChoices(toks, true));
    }
    for (const body of thug2?.calledScripts(bodies, (n) => scripts.has(n)).values() ?? [])
        read(body, scriptPort.randomChoices(body));
    for (const key of params) for (const v of given.get(key) ?? []) out.add(v);
    for (const g of named) {
        const value = globals.get(g);
        if (!(value instanceof qb.Struct)) continue;
        for (const [k, v] of value.entries)
            if (k !== null && params.has(k.value) && v instanceof qb.Name) out.add(v.value);
    }
    return out;
}

// The cut scenes' commands the career copy keeps (round SUBHOUSES; core's script_port leaves them out of every level
// script - LEFT_OUT: free skate starts no cameras and never stops the skater): THPS3's goal sequences play a level
// camera with the skater paused - Foundry's foreman (CJR_Foun_Soaker_Chain_Move: PauseSkaters, PlaySkaterCamAnim
// Cam_Soaker_Crane then Cam_Soaker_Dive while the crane drops him into the tank). Their cameras are in the level's
// .bsp as the goals' are (thps3_cameras.ts), written and loaded by the career's LoadCameras; cameraRewrites makes the
// names THPS3 writes as strings THUG2's checksums. And THPS3's messages (MESSAGE_COMMANDS, messageRewrite).
export const CAMERA_COMMANDS: readonly string[] = [
    "PlaySkaterCamAnim",
    "SetSkaterCamAnimSkippable",
    "KillSkaterCamAnim",
    "SkaterCamAnimFinished",
    "SkaterCamAnimHeld",
];
export const CAREER_KEPT: readonly string[] = [
    ...CAMERA_COMMANDS,
    "PauseSkaters",
    "UnPauseSkaters",
    ...MESSAGE_COMMANDS,
    // (round REACH-T3GOALS, D-146: THPS3's goal layer's - SetGoal rewritten to the career's records (careerRewrites);
    // AwardStatPoint (Got_STAT_POINT), PauseGame / UnPauseGame (the trick spot's photo, MidLevel_GoalCheck): THUG2's
    // commands of the same meaning)
    "SetGoal",
    "AwardStatPoint",
    "PauseGame",
    "UnPauseGame",
];

// (round COMPS) The commands a competition level's career copy keeps besides (core's script_port leaves them out of
// level scripts - LEFT_OUT): THPS3's competition sequences (comp_scripts.qb) hold the skater for the rules' cameras and
// at the start of a heat (MakeSkaterGoto its wait script, DisablePlayerInput) and start the heat's wait on it
// (SpawnSkaterScript Comp_Wait_RunStart) - as THPS4's career keeps them for its goals (thps4_career.ts KEPT_IN). THUG2
// has each. The skater's state is THUG2's again after each step: the flow resets it (ResetSkaters), as THPS3's
// GameFlow_StartRun does after the heat's wait.
// (and their file: THPS3's competition sequences - comp_scripts.qb - are brought into a competition level's career copy)
export const COMP_SOURCES: readonly string[] = ["comp_scripts.qb"];
export const COMP_KEPT: readonly string[] = [
    "MakeSkaterGoto",
    "SpawnSkaterScript",
    "DisablePlayerInput",
    "EnablePlayerInput",
];

// The scripts `roots` reach, with those they hand to the skater (`MakeSkaterGoto <script>`, `SpawnSkaterScript
// <script>` - THPS3's Comp_Wait_RunStart_Setup's wait, CompEndRun's SkaterJudgedAnims_Idle...): every script named
// in the bodies of the scripts reached (`bodies`: THPS3's scripts by name), followed to the end. The roots first, the
// rest in the order reached.
const HAND_OFFS = new Set(["MakeSkaterGoto", "SpawnSkaterScript"].map(c));
export function skaterHandOffs(
    roots: readonly number[],
    bodies: ReadonlyMap<number, readonly scriptPort.Tok[]>,
): number[] {
    const out = [...new Set(roots)];
    const seen = new Set(out);
    const handed = new Set<number>();
    for (let i = 0; i < out.length; i++) {
        const body = bodies.get(out[i]!) ?? [];
        for (let k = 0; k < body.length; k++) {
            const tok = body[k]!;
            if (tok.t !== 0x16) continue;
            const name = tok.name()!;
            if (HAND_OFFS.has(name)) {
                const target = body[k + 1];
                if (target?.t === 0x16 && body[k + 2]?.t !== 0x07) handed.add(target.name()!);
                continue;
            }
            if (bodies.has(name) && !seen.has(name)) {
                seen.add(name);
                out.push(name);
            }
        }
    }
    // (only the roots and what is handed to the skater are returned: the translator brings the rest itself)
    return [...new Set([...roots, ...out.filter((n) => handed.has(n))])];
}

// `Name = "<camera>"` (THPS3's string) -> `Name = <camera>` (THUG2's PlaySkaterCamAnim and the others read a checksum);
// the names go into `cameras` (the ones the level's .bsp has are written and loaded - cmdConvert).
export function cameraRewrites(cameras: Set<string>): Map<number, (toks: scriptPort.Tok[]) => scriptPort.Tok[] | null> {
    const rewrite = (toks: scriptPort.Tok[]): scriptPort.Tok[] =>
        toks.map((t, k) => {
            const key = toks[k - 2];
            if (
                (t.t === 0x1b || t.t === 0x1c) &&
                toks[k - 1]?.t === 0x07 &&
                key?.t === 0x16 &&
                key.name() === c("Name")
            ) {
                const text = t.p.toString("latin1").replace(/\0+$/, "");
                cameras.add(text);
                return scriptPort.nameTok(c(text), t.i);
            }
            return t;
        });
    const out = new Map(CAMERA_COMMANDS.map((m) => [c(m), rewrite]));
    // (round COMPS: THPS3's one camera animation - PLAY_CAM)
    out.set(c("PlaySkaterCamAnim"), (toks) => {
        const rewritten = rewrite(toks);
        return [scriptPort.nameTok(c(PLAY_CAM), rewritten[0]!.i), ...rewritten.slice(1)];
    });
    out.set(c("SkaterCamAnimFinished"), (toks) => {
        const rewritten = rewrite(toks);
        const at = rewritten.findIndex((t, k) => t.name() === c("Name") && rewritten[k + 1]?.t === 0x07);
        return at < 0 ? rewritten : [...rewritten.slice(0, at), ...rewritten.slice(at + 3)];
    });
    return out;
}

// The animation commands a career ped's own script keeps (core's script_port leaves them out of every level script -
// LEFT_OUT: the free-skate peds are THUG2's ped AI, with THUG2's animations): run by THPS3's own people, whose sets'
// animations the career loads under THPS3's names (Thps3Peds.careerSetScript).
export const PED_ANIM_COMMANDS: readonly string[] = [
    "Obj_PlayAnim",
    "Obj_WaitAnimFinished",
    "Obj_CycleAnim",
    "Obj_SetAnimCycleMode",
];

// A statement naming an animation (`Anim = <name>`, every choice of a random - animValue) the career's peds' sets haven't is
// left out: THUG2 crashes playing an animation its object hasn't loaded (thps3_peds.ts, 0x00482BA0). `available`: the
// sets' animations (Thps3Peds.setAnimNames).
export function animRewrites(
    available: ReadonlySet<number>,
): Map<number, (toks: scriptPort.Tok[]) => scriptPort.Tok[] | null> {
    const anim = c("Anim");
    const check = (toks: scriptPort.Tok[]): scriptPort.Tok[] | null => {
        for (let i = 0; i < toks.length; i++) {
            if (toks[i]!.name() !== anim || toks[i + 1]?.t !== 0x07) continue;
            // (the value alone - animValue. A parameter - `Anim = <Disgust1>`, sk3_pedscripts' people - is kept: its
            // values are what the scripts and the structures they name give it, and pedAnims has the career load each
            // of them - the set's own clip, else its idle. Before, the parameter's own name was checked as if it were
            // the clip, and `<Rotate>`, `<Fidget1>`, `<Disgust1>`... were left out: Shipyard's and Canada's people stood
            // still in their last pose.)
            const value = scriptPort.animValue(toks, i + 2, scriptPort.randomChoices(toks));
            if (value.names.some((n) => !available.has(n))) return null;
        }
        return toks;
    };
    return new Map(["Obj_PlayAnim", "Obj_CycleAnim"].map((command) => [c(command), check]));
}
