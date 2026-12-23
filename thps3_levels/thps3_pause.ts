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
import * as scriptPort from "thug2-level-converter-core/level_port/script_port.ts";
import { decodeLatin1 } from "thug2-level-converter-core/lib/text.ts";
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

export interface LevelItem {
    id: number;
    idText: string;
    text: string;
    target: number;
    // the item's tests: NeverScript conditions, all to be true
    tests: string[];
}
export type Entry = { shared: string; tests: string[] } | { own: LevelItem };
export interface LevelPause {
    // the list, in order: a shared item's name or a level item's id
    entries: Entry[];
    // (round T3TUT3) the list at the end of a run (its End Run's), when the pause list has the End Run
    endRun: Entry[] | null;
    // (round T3TUT3) the source's items not made (UNMAPPED), by their ids' names
    unmapped: string[];
}

const statementsOf = (toks: readonly scriptPort.Tok[]): scriptPort.Tok[][] => {
    const out: scriptPort.Tok[][] = [];
    let line: scriptPort.Tok[] = [];
    for (const t of toks) {
        if (scriptPort.EOL.includes(t.t)) {
            if (line.length) out.push(line);
            line = [];
        } else line.push(t);
    }
    if (line.length) out.push(line);
    return out;
};

// `key = value` of a statement: the value token.
function arg(line: readonly scriptPort.Tok[], key: string): scriptPort.Tok | undefined {
    for (let k = 1; k + 2 < line.length; k++) {
        if (line[k]?.name() === c(key) && line[k + 1]?.t === 0x07) return line[k + 2];
    }
    return undefined;
}
const hasFlag = (line: readonly scriptPort.Tok[], key: string): boolean =>
    line.some((t, k) => k > 0 && t.name() === c(key) && line[k + 1]?.t !== 0x07 && line[k - 1]?.t !== 0x07);
const stringOf = (t: scriptPort.Tok | undefined): string | null =>
    t !== undefined && (t.t === 0x1b || t.t === 0x1c)
        ? decodeLatin1(t.p.subarray(0, t.p.indexOf(0) < 0 ? t.p.length : t.p.indexOf(0)))
        : null;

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
    // each open `if`: [this branch taken (undefined: undecided - a kept test), the kept test's text, in the else]
    const stack: { taken: boolean | undefined; test: string | null; inElse: boolean }[] = [];
    const live = (): boolean => stack.every((s) => s.taken === undefined || s.taken !== s.inElse);
    const tests = (): string[] =>
        stack.filter((s) => s.taken === undefined && s.test !== null).map((s) => (s.inElse ? `! ${s.test}` : s.test!));
    const entries: Entry[] = [];
    const ids: number[] = []; // (the entries' THPS3 ids, in step with `entries`)
    const unmapped = new Set<number>();
    const drop = (id: number | undefined): void => {
        const at = id === undefined ? -1 : ids.indexOf(id);
        if (at >= 0) {
            ids.splice(at, 1);
            entries.splice(at, 1);
        }
        if (id !== undefined) unmapped.delete(id);
    };
    for (const line of statementsOf(toks)) {
        const head = line[0]!;
        if (head.t === 0x25 || head.t === 0x47) {
            let k = 1;
            let not = false;
            if (line[k]?.t === 0x39) {
                not = true;
                k++;
            }
            const test = line[k]?.name() ?? null;
            let taken: boolean | undefined;
            let text: string | null = null;
            if (test !== null && DECIDED.has(test)) taken = DECIDED.get(test)!;
            else if (test === c("CareerLevelIs")) taken = line[k + 1]?.name() === levelNum;
            else if (test === c("GameModeEquals")) taken = line[k + 1]?.name() === FREE_SKATE_MODE;
            else if (test === c("IsTrue") && line[k + 1]?.t === 0x16) {
                // (round T3TUT3: a global's start value - Refresh_EndofRunMenu's ShouldDisableReplays, 0 but while the
                // trick menu is up, trickmenu.qb)
                const value = globalValue(line[k + 1]!.name()!);
                if (typeof value !== "number")
                    throw new Error(`${PAUSE_SOURCE} ${script}: IsTrue of a global with no number value`);
                taken = value !== 0;
            } else if (test !== null && FLAG_TESTS.has(test)) {
                const [command, byNumber] = FLAG_TESTS.get(test)!;
                const flag = arg(line, "flag")?.name() ?? undefined;
                if (flag === undefined) throw new Error(`${PAUSE_SOURCE} ${script}: a flag test without its flag`);
                const value = byNumber ? flagNumber(flag) : undefined;
                if (byNumber && value === undefined)
                    throw new Error(`${PAUSE_SOURCE} ${script}: level flag ${nameText(flag)} has no number`);
                text = `${command} flag=${byNumber ? String(value) : nameText(flag)} career=${FLAG_CAREER}`;
            } else throw new Error(`${PAUSE_SOURCE} ${script}: a test it can't decide (${nameText(test ?? 0)})`);
            if (not && taken !== undefined) taken = !taken;
            if (not && text !== null) text = `! ${text}`;
            stack.push({ taken, test: text, inElse: false });
            continue;
        }
        if (head.t === 0x26 || head.t === 0x48) {
            stack[stack.length - 1]!.inElse = true;
            continue;
        }
        if (head.t === 0x28) {
            stack.pop();
            continue;
        }
        if (!live()) continue;
        const command = head.name();
        if (command === c("AddLine") && arg(line, "parent")?.name() === menu) {
            const id = arg(line, "id")?.name() ?? undefined;
            if (id === undefined) continue;
            drop(id);
            if (UNMAPPED.has(id)) {
                unmapped.add(id);
                continue;
            }
            const shared = SHARED_ITEMS.get(id);
            if (shared !== undefined) {
                entries.push({ shared, tests: tests() });
                ids.push(id);
                continue;
            }
            const target = stringOf(arg(line, "target"));
            const text = stringOf(arg(line, "text"));
            if (target === null || text === null || !hasFlag(line, "kill_menu"))
                throw new Error(`${PAUSE_SOURCE} ${script}: item ${nameText(id)} isn't a shared item or a script's`);
            entries.push({ own: { id, idText: nameText(id), text, target: c(target), tests: tests() } });
            ids.push(id);
        } else if (command === c("DestroyElement")) drop(arg(line, "id")?.name() ?? undefined);
    }
    return { entries, unmapped: [...unmapped].map(nameText) };
}

// (round T3TUT3) A list with our own items (core OUR_ITEMS) before its way out - End Run, Quit - else at its end.
const WAYS_OUT: ReadonlySet<string> = new Set(["level_end_run", "leave_game"]);
function withOurItems(entries: readonly Entry[]): Entry[] {
    const out = [...entries];
    const at = out.findIndex((e) => "shared" in e && WAYS_OUT.has(e.shared));
    const ours = levelPauseMenu.OUR_ITEMS.map((shared) => ({ shared, tests: [] }));
    out.splice(at < 0 ? out.length : at, 0, ...ours);
    return out;
}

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
    const scripts: string[] = [];
    const made = new Set<string>();
    const quote = (s: string): string => `"${s.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
    const wrap = (body: string, tests: readonly string[]): string => {
        let text = body;
        for (const test of [...tests].reverse()) text = `if ${test} {\n${indent(text)}\n}`;
        return text;
    };
    const define = (name: string, body: string): void => {
        if (made.has(name)) return;
        made.add(name);
        scripts.push(`script ${name} {\n${indent(body)}\n}`);
    };
    const itemsOf = (entries: readonly Entry[]): string[] => {
        const items: string[] = [];
        for (const entry of entries) {
            if ("shared" in entry) {
                const script = levelPauseMenu.pauseItemScript(entry.shared);
                if (!entry.tests.length) {
                    items.push(script);
                    continue;
                }
                const own = `thps3_pause_${entry.shared}`;
                define(own, wrap(script, entry.tests));
                items.push(own);
                continue;
            }
            const item = entry.own;
            if (!runs(item.target)) continue;
            const own = `thps3_pause_${item.idText}`;
            const add =
                `${levelPauseMenu.LEVEL_PAUSE_ITEM} text=${quote(buttonText(item.text).toUpperCase())} id=${item.idText} ` +
                `target=${nameText(item.target)}`;
            define(own, wrap(add, item.tests));
            items.push(own);
        }
        return items;
    };
    const pauseItems = itemsOf(pause.entries);
    const endItems = pause.endRun === null ? null : itemsOf(pause.endRun);
    return (
        scripts.map((s) => `${s}\n`).join("") +
        levelPauseMenu.levelPauseListNs(pauseItems) +
        (endItems === null ? "" : levelPauseMenu.levelPauseListNs(endItems, levelPauseMenu.LEVEL_END_RUN_LIST))
    );
}

const indent = (text: string): string =>
    text
        .split("\n")
        .map((l) => `    ${l}`)
        .join("\n");

// The level's own items' target scripts (the translator's roots: run by no object, as THPS3's menu ran them).
export function pauseRoots(pause: LevelPause | null): number[] {
    if (pause === null) return [];
    return [...pause.entries, ...(pause.endRun ?? [])].flatMap((e) => ("own" in e ? [e.own.target] : []));
}
