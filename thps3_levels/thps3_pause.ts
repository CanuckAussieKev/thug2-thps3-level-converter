// NOT ORIGINAL - a THPS3 level's own pause menu in free skate (round T3TUT2; core level_port/level_pause.ts).
//
// THPS3's pause menu is game.qb's RefreshGameMenu: AddLine parent=game_menu id=<item> text="..." [target="<script>"
// kill_menu | link=<menu>] puts an item at the end of the menu, DestroyElement id=<item> takes one away, under tests of
// the game's state. In free skate (not a career, not a network or split-screen game, not a competition; a retail build:
// `CD` true) it is Continue, Retry, Edit Tricks, Sound Options, Cheats (once CHEAT_UNLOCKED_1 is got), End Run - and in
// a level of its own, `if CareerLevelIs LevelNum_<level>`, it changes: the tutorials add "Tutorials Menu" (target
// EndCurrentTutorial, kill_menu) while GetFlag TUTORIAL_RUNNING and take away Edit Tricks, Cheats, Retry, End Run and the
// debug items - Continue, Sound Options, Tutorials Menu.
// (round T3TUT3) End Run (do_backend_end_run: THPS3.exe's EndRun) ends the run and the game shows its end-of-run menu,
// game.qb's Refresh_EndofRunMenu (parent=end_run_menu): in free skate Retry, Change Level (change_level_menu), Edit
// stats, Edit Tricks, Save game, Cheats (CHEAT_UNLOCKED_1), Quit (quitgame_yesno_menu: the game left for its main menu);
// Watch Replay is always taken away again (`DestroyElement id=backend_watchreplay` after its tests), View Goal Movies is
// the career's.
//
// levelPause evaluates both for a level in free skate: the tests above decided, a flag test kept as the test of the
// items it adds (the career's flag of the name / level bit - the free-skate flags are THPS3's career's,
// thps3_career_scripts.ts freeSkateFlagRewrites). Every THPS3 level gets its list (round T3TUT3 - before, only a level
// with a branch of its own, the tutorials; the others had THUG2's free-skate pause menu). An item every ported pause
// menu has is named by the content pipeline's item (SHARED_ITEMS); one with a target script of the level is the level's
// own item, made by a script written into the level's .qb; one the port has no system for in free skate is not made
// (UNMAPPED - the record names them). Our own items (core OUR_ITEMS: YOUR OPTIONS and the tools, which every free-skate
// pause menu has) go before the list's way out (its End Run / Quit), as the careers' lists carry YOUR OPTIONS.

import * as levelPauseMenu from "thug2-level-converter-core/level_port/level_pause.ts";
import { checksum } from "thug2-level-converter-core/level_port/qb.ts";
import type * as scriptPort from "thug2-level-converter-core/level_port/script_port.ts";
import { buttonText, FLAG_CAREER } from "./thps3_career_scripts.ts";

const c = checksum;

export const PAUSE_SCRIPT = "RefreshGameMenu";
export const PAUSE_SOURCE = "game.qb";
const MENU = c("game_menu");

// THPS3's item ids and the pipeline's items of the same meaning in free skate (career_pause.ts ITEMS). The debug items
// (Skip to Restart, the debug menu, Change Test Level) are only `if ! CD`: decided out.
export const SHARED_ITEMS: ReadonlyMap<number, string> = new Map([
    [c("backend_continue"), "continue"],
    [c("backend_retry"), "retry"],
    [c("backend_retry2"), "retry"], // (the end-of-run menu's Retry)
    [c("goto_trickset_menu"), "edit_tricks"],
    [c("ListAllGoals"), "view_goals_list"],
    [c("backend_resetgoals"), "reset_level_goals"],
    [c("backend_sound_options"), "sound_options"],
    // (round T3TUT3: End Run in free skate - the pipeline's level_end_run: the list at the end of the run, levelEndRun)
    [c("backend_end_run"), "level_end_run"],
    [c("end_comp"), "end_competition"],
    // (round T3TUT3: the end-of-run menu's - Change Level the level select, Edit stats the skater's stats screen, Quit
    // the game left for the main menu, as THPS3's chosen_leave_server)
    [c("backend_change_level"), "change_level"],
    [c("edit_stats"), "skater_stats"],
    [c("main_menu"), "leave_game"],
]);
// (round T3TUT3) THPS3's free-skate items the port has no system for, and why: not made.
export const UNMAPPED: ReadonlyMap<number, string> = new Map([
    [
        c("backend_cheat_menu"),
        "Cheats: THPS3's cheats are its career's (the pipeline's career_cheats.ts), run only while the career runs",
    ],
    [
        c("endrun_cheat_menu"),
        "Cheats (end of run): THPS3's cheats are its career's (the pipeline's career_cheats.ts), run only while the career runs",
    ],
    [c("save_game"), "Save game: there is no memory card; free skate has nothing of its own to save"],
]);
// The menus evaluated: the pause menu and (round T3TUT3) the end of a run's.
export const END_RUN_SCRIPT = "Refresh_EndofRunMenu";
const END_RUN_MENU = c("end_run_menu");
// (round T3INTRO2) THPS3's `SwitchToMenu menu=<menu>` of the menus these lists are (THPS3.exe 0x00421A40: the menu made
// the root, the front end opened, the game paused): the port's way to show the list - core LEVEL_SWITCH_TO_MENU with
// these flags (end_run: the end-of-run list). goal_scripts.qb's StartRunScript (`if GotParam From_menu` - game.qb
// View_Goal_movies), EndGameGoalsComplete and MidLevel_GoalCheck call them.
// (round T3CEND) And gameflow.qb GameFlow_End's in the career: stats_menu (a stat point got this run - `stats`: the career's
// stats screen, the game flow held until it is done) and savegame_yesno_menu (a goal got this run, PROMPT_FOR_SAVE -
// `save`: the career saved, then the end-of-run list, where its Yes and No both went) - the content pipeline's
// career_pause.ts flowEndScripts.
export const SWITCHED_MENUS: ReadonlyMap<number, readonly string[]> = new Map([
    [MENU, []],
    [END_RUN_MENU, ["end_run"]],
    [c("stats_menu"), ["stats"]],
    [c("savegame_yesno_menu"), ["save", "end_run"]],
]);

// The tests decided for free skate (true / false); CareerLevelIs is the level's.
const DECIDED: ReadonlyMap<number, boolean> = new Map([
    [c("InNetGame"), false],
    [c("InSplitScreenGame"), false],
    [c("IsCareerMode"), false],
    [c("IsCompetition"), false],
    [c("CD"), true],
    [c("IsCustomPark"), false], // (round T3TUT3: Refresh_EndofRunMenu's; a ported level is no park)
]);
// (round T3TUT3) GameModeEquals <mode>: free skate's mode - THPS3's is_freeskate (none of these menus tests it; their
// is_singlesession is false).
const FREE_SKATE_MODE = c("is_freeskate");
// The flag tests kept (THPS3's command -> the career's, and whether it takes the level's bit by number).
const FLAG_TESTS: ReadonlyMap<number, [string, boolean]> = new Map([
    [c("GetGlobalFlag"), ["PortedCareer_GetFlag", false]],
    [c("GetFlag"), ["PortedCareer_GetLevelFlag", true]],
]);

// (round FSPAUSE: the evaluation is core level_pause.ts evaluateMenu - one for every game's list -, these its THPS3 rules)
export type LevelItem = levelPauseMenu.LevelItem;
export type Entry = levelPauseMenu.Entry;
export type LevelPause = levelPauseMenu.LevelPause;

// One of THPS3's menu scripts (`script`, its items' parent `menu`) evaluated for `levelNum` (the level's LevelNum_
// checksum) in free skate. `flagNumber`: a level flag's number by its name (the source's startup define); `globalValue`:
// a global's start value (IsTrue's test). Its entries in order, and the ids of those not made (UNMAPPED).
function evaluate(
    toks: readonly scriptPort.Tok[],
    script: string,
    menu: number,
    levelNum: number,
    flagNumber: (name: number) => number | undefined,
    globalValue: (name: number) => unknown,
    nameText: (name: number) => string,
): { entries: Entry[]; unmapped: string[] } {
    const test = (line: readonly scriptPort.Tok[], k: number): levelPauseMenu.TestAnswer => {
        const name = line[k]?.name() ?? null;
        if (name !== null && DECIDED.has(name)) return DECIDED.get(name)!;
        if (name === c("CareerLevelIs")) return line[k + 1]?.name() === levelNum;
        if (name === c("GameModeEquals")) return line[k + 1]?.name() === FREE_SKATE_MODE;
        if (name === c("IsTrue") && line[k + 1]?.t === 0x16) {
            // (round T3TUT3: a global's start value - Refresh_EndofRunMenu's ShouldDisableReplays, 0 but while the
            // trick menu is up, trickmenu.qb)
            const value = globalValue(line[k + 1]!.name()!);
            if (typeof value !== "number")
                throw new Error(`${PAUSE_SOURCE} ${script}: IsTrue of a global with no number value`);
            return value !== 0;
        }
        if (name !== null && FLAG_TESTS.has(name)) {
            const [command, byNumber] = FLAG_TESTS.get(name)!;
            const flag = levelPauseMenu.arg(line, "flag")?.name() ?? undefined;
            if (flag === undefined) throw new Error(`${PAUSE_SOURCE} ${script}: a flag test without its flag`);
            const value = byNumber ? flagNumber(flag) : undefined;
            if (byNumber && value === undefined)
                throw new Error(`${PAUSE_SOURCE} ${script}: level flag ${nameText(flag)} has no number`);
            return `${command} flag=${byNumber ? String(value) : nameText(flag)} career=${FLAG_CAREER}`;
        }
        throw new Error(`${PAUSE_SOURCE} ${script}: a test it can't decide (${nameText(name ?? 0)})`);
    };
    return levelPauseMenu.evaluateMenu(
        toks,
        script,
        {
            source: PAUSE_SOURCE,
            itemId: levelPauseMenu.itemOf(new Set([c("AddLine")]), menu),
            removedId: (line) =>
                line[0]?.name() === c("DestroyElement")
                    ? (levelPauseMenu.arg(line, "id")?.name() ?? undefined)
                    : undefined,
            shared: SHARED_ITEMS,
            unmapped: UNMAPPED,
            // (an item with a target script that closes the menu: the level's own)
            own: (line) => {
                const target = levelPauseMenu.stringOf(levelPauseMenu.arg(line, "target"));
                const text = levelPauseMenu.stringOf(levelPauseMenu.arg(line, "text"));
                return target === null || text === null || !levelPauseMenu.hasFlag(line, "kill_menu")
                    ? null
                    : { text, target: c(target) };
            },
            test,
        },
        nameText,
    );
}

// (round T3TUT3) A list with our own items (core OUR_ITEMS) before its way out - End Run, Quit - else at its end.
const WAYS_OUT: ReadonlySet<string> = new Set(["level_end_run", "leave_game"]);
const withOurItems = (entries: readonly Entry[]): Entry[] => levelPauseMenu.withOurItems(entries, WAYS_OUT);

// RefreshGameMenu evaluated for `levelNum` (the level's LevelNum_ checksum, 0 for a level with none) in free skate, and
// (round T3TUT3) Refresh_EndofRunMenu when the list has End Run. Null: game.qb has no RefreshGameMenu.
export function levelPause(
    source: scriptPort.Source,
    levelNum: number,
    flagNumber: (name: number) => number | undefined,
    nameText: (name: number) => string,
    globalValue: (name: number) => unknown = () => undefined,
): LevelPause | null {
    const toks = source.scripts.get(c(PAUSE_SCRIPT));
    if (toks === undefined) return null;
    const pause = evaluate(toks, PAUSE_SCRIPT, MENU, levelNum, flagNumber, globalValue, nameText);
    const endsRun = pause.entries.some((e) => "shared" in e && e.shared === "level_end_run");
    const endToks = source.scripts.get(c(END_RUN_SCRIPT));
    if (endsRun && endToks === undefined) throw new Error(`${PAUSE_SOURCE}: End Run without ${END_RUN_SCRIPT}`);
    const end =
        endsRun && endToks !== undefined
            ? evaluate(endToks, END_RUN_SCRIPT, END_RUN_MENU, levelNum, flagNumber, globalValue, nameText)
            : null;
    return {
        entries: withOurItems(pause.entries),
        endRun: end === null ? null : withOurItems(end.entries),
        unmapped: [...new Set([...pause.unmapped, ...(end?.unmapped ?? [])])],
    };
}

// The level's own items' scripts and the lists (NeverScript, for the level's .qb). `runs`: whether a target script is
// there (brought along): an item whose script isn't is not made.
export function levelPauseNs(
    pause: LevelPause,
    runs: (script: number) => boolean,
    nameText: (n: number) => string,
): string {
    return levelPauseMenu.levelPauseNs(pause, "thps3_pause_", runs, nameText, (t) => buttonText(t).toUpperCase());
}

// The level's own items' target scripts (the translator's roots: run by no object, as THPS3's menu ran them).
export const pauseRoots = levelPauseMenu.pauseRoots;
