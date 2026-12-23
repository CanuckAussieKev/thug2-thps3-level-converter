// NOT ORIGINAL - a THPS3 level's own pause menu in free skate (round T3TUT2; core level_port/level_pause.ts).
//
// THPS3's pause menu is game.qb's RefreshGameMenu: AddLine parent=game_menu id=<item> text="..." [target="<script>"
// kill_menu | link=<menu>] puts an item at the end of the menu, DestroyElement id=<item> takes one away, under tests of
// the game's state. In free skate (not a career, not a network or split-screen game, not a competition; a retail build:
// `CD` true) it is Continue, Retry, Edit Tricks, Sound Options, Cheats (once CHEAT_UNLOCKED_1 is got), End Run - and in
// a level of its own, `if CareerLevelIs LevelNum_<level>`, it changes: the tutorials add "Tutorials Menu" (target
// EndCurrentTutorial, kill_menu) while GetFlag TUTORIAL_RUNNING and take away Edit Tricks, Cheats, Retry, End Run and the
// debug items - Continue, Sound Options, Tutorials Menu.
//
// levelPause evaluates RefreshGameMenu for a level in free skate: the tests above decided, a flag test kept as the
// test of the items it adds (the career's flag of the name / level bit - the free-skate flags are THPS3's career's,
// thps3_career_scripts.ts freeSkateFlagRewrites). A level whose RefreshGameMenu has no branch of its own gets no list
// (null): THUG2's free-skate pause menu stays there, as before. An item every ported pause menu has is named by the
// content pipeline's item (SHARED_ITEMS); one with a target script of the level is the level's own item, made by a script
// written into the level's .qb.

import * as levelPauseMenu from "thug2-level-converter-core/level_port/level_pause.ts";
import { checksum } from "thug2-level-converter-core/level_port/qb.ts";
import * as scriptPort from "thug2-level-converter-core/level_port/script_port.ts";
import { decodeLatin1 } from "thug2-level-converter-core/lib/text.ts";
import { FLAG_CAREER } from "./thps3_career_scripts.ts";

const c = checksum;

export const PAUSE_SCRIPT = "RefreshGameMenu";
export const PAUSE_SOURCE = "game.qb";
const MENU = c("game_menu");

// THPS3's item ids and the pipeline's items of the same meaning (career_pause.ts ITEMS). The debug items (Skip to
// Restart, the debug menu) are only `if ! CD`: decided out.
export const SHARED_ITEMS: ReadonlyMap<number, string> = new Map([
    [c("backend_continue"), "continue"],
    [c("backend_retry"), "retry"],
    [c("goto_trickset_menu"), "edit_tricks"],
    [c("ListAllGoals"), "view_goals_list"],
    [c("backend_resetgoals"), "reset_level_goals"],
    [c("backend_sound_options"), "sound_options"],
    [c("backend_cheat_menu"), "cheats"],
    [c("backend_end_run"), "end_run"],
    [c("end_comp"), "end_competition"],
]);

// The tests decided for free skate (true / false); CareerLevelIs is the level's.
const DECIDED: ReadonlyMap<number, boolean> = new Map([
    [c("InNetGame"), false],
    [c("InSplitScreenGame"), false],
    [c("IsCareerMode"), false],
    [c("IsCompetition"), false],
    [c("CD"), true],
]);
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
export interface LevelPause {
    // the list, in order: a shared item's name or a level item's id
    entries: ({ shared: string; tests: string[] } | { own: LevelItem })[];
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

// RefreshGameMenu evaluated for `levelNum` (the level's LevelNum_ checksum) in free skate. `flagNumber`: a level flag's
// number by its name (the source's startup define). Null: no branch of the level's own.
export function levelPause(
    source: scriptPort.Source,
    levelNum: number,
    flagNumber: (name: number) => number | undefined,
    nameText: (name: number) => string,
): LevelPause | null {
    const toks = source.scripts.get(c(PAUSE_SCRIPT));
    if (toks === undefined) return null;
    // each open `if`: [this branch taken (undefined: undecided - a kept test), the kept test's text, in the else]
    const stack: { taken: boolean | undefined; test: string | null; inElse: boolean }[] = [];
    let ownBranch = false;
    const live = (): boolean => stack.every((s) => s.taken === undefined || s.taken !== s.inElse);
    const tests = (): string[] =>
        stack.filter((s) => s.taken === undefined && s.test !== null).map((s) => (s.inElse ? `! ${s.test}` : s.test!));
    const entries: LevelPause["entries"] = [];
    const ids: number[] = []; // (the entries' THPS3 ids, in step with `entries`)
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
            else if (test === c("CareerLevelIs")) {
                taken = line[k + 1]?.name() === levelNum;
                if (taken && live()) ownBranch = true;
            } else if (test !== null && FLAG_TESTS.has(test)) {
                const [command, byNumber] = FLAG_TESTS.get(test)!;
                const flag = arg(line, "flag")?.name() ?? undefined;
                if (flag === undefined)
                    throw new Error(`${PAUSE_SOURCE} ${PAUSE_SCRIPT}: a flag test without its flag`);
                const value = byNumber ? flagNumber(flag) : undefined;
                if (byNumber && value === undefined)
                    throw new Error(`${PAUSE_SOURCE} ${PAUSE_SCRIPT}: level flag ${nameText(flag)} has no number`);
                text = `${command} flag=${byNumber ? String(value) : nameText(flag)} career=${FLAG_CAREER}`;
            } else throw new Error(`${PAUSE_SOURCE} ${PAUSE_SCRIPT}: a test it can't decide (${nameText(test ?? 0)})`);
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
        if (command === c("AddLine") && arg(line, "parent")?.name() === MENU) {
            const id = arg(line, "id")?.name() ?? undefined;
            if (id === undefined) continue;
            const at = ids.indexOf(id);
            if (at >= 0) {
                ids.splice(at, 1);
                entries.splice(at, 1);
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
                throw new Error(
                    `${PAUSE_SOURCE} ${PAUSE_SCRIPT}: item ${nameText(id)} isn't a shared item or a script's`,
                );
            entries.push({ own: { id, idText: nameText(id), text, target: c(target), tests: tests() } });
            ids.push(id);
        } else if (command === c("DestroyElement")) {
            const id = arg(line, "id")?.name() ?? undefined;
            const at = id === undefined ? -1 : ids.indexOf(id);
            if (at >= 0) {
                ids.splice(at, 1);
                entries.splice(at, 1);
            }
        }
    }
    return ownBranch ? { entries } : null;
}

// The level's own items' scripts and the list (NeverScript, for the level's .qb). `runs`: whether a target script is
// there (brought along): an item whose script isn't is not made.
export function levelPauseNs(
    pause: LevelPause,
    runs: (script: number) => boolean,
    nameText: (n: number) => string,
): string {
    const items: string[] = [];
    const scripts: string[] = [];
    const quote = (s: string): string => `"${s.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
    const wrap = (body: string, tests: readonly string[]): string => {
        let text = body;
        for (const test of [...tests].reverse()) text = `if ${test} {\n${indent(text)}\n}`;
        return text;
    };
    for (const entry of pause.entries) {
        if ("shared" in entry) {
            const script = levelPauseMenu.pauseItemScript(entry.shared);
            if (!entry.tests.length) {
                items.push(script);
                continue;
            }
            const own = `thps3_pause_${entry.shared}`;
            scripts.push(`script ${own} {\n${indent(wrap(script, entry.tests))}\n}`);
            items.push(own);
            continue;
        }
        const item = entry.own;
        if (!runs(item.target)) continue;
        const own = `thps3_pause_${item.idText}`;
        const add =
            `${levelPauseMenu.LEVEL_PAUSE_ITEM} text=${quote(item.text.toUpperCase())} id=${item.idText} ` +
            `target=${nameText(item.target)}`;
        scripts.push(`script ${own} {\n${indent(wrap(add, item.tests))}\n}`);
        items.push(own);
    }
    return `${scripts.map((s) => `${s}\n`).join("")}${levelPauseMenu.levelPauseListNs(items)}`;
}

const indent = (text: string): string =>
    text
        .split("\n")
        .map((l) => `    ${l}`)
        .join("\n");

// The level's own items' target scripts (the translator's roots: run by no object, as THPS3's menu ran them).
export function pauseRoots(pause: LevelPause | null): number[] {
    return pause === null ? [] : pause.entries.flatMap((e) => ("own" in e ? [e.own.target] : []));
}
