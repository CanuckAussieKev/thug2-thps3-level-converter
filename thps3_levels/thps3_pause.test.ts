import assert from "node:assert/strict";
import { test } from "node:test";
import { checksum } from "thug2-level-converter-core/level_port/qb.ts";
import * as scriptPort from "thug2-level-converter-core/level_port/script_port.ts";
import * as pause from "./thps3_pause.ts";

// (a script's tokens from words: `name`, `=`, "string", `if` / `else` / `endif`, `;` a line end)
const NAMES = new Map<number, string>();
function toks(text: string): scriptPort.Tok[] {
    const out: scriptPort.Tok[] = [];
    const t = (k: number, p: Buffer = Buffer.alloc(0)): scriptPort.Tok => new scriptPort.Tok(k, p, out.length);
    for (const word of text.match(/"[^"]*"|\S+/g) ?? []) {
        if (word === ";") out.push(t(0x01));
        else if (word === "=") out.push(t(0x07));
        else if (word === "if") out.push(t(0x25));
        else if (word === "else") out.push(t(0x26));
        else if (word === "endif") out.push(t(0x28));
        else if (word === "!") out.push(t(0x39));
        else if (word.startsWith('"')) out.push(t(0x1b, Buffer.from(`${word.slice(1, -1)}\0`, "latin1")));
        else {
            NAMES.set(checksum(word), word);
            out.push(scriptPort.nameTok(checksum(word), out.length));
        }
    }
    return out;
}
const item = (parent: string, id: string, extra = ""): string => `AddLine parent = ${parent} id = ${id} ${extra} ; `;
const source = (scripts: Record<string, string>): scriptPort.Source =>
    Object.assign(Object.create(scriptPort.Source.prototype) as scriptPort.Source, {
        label: "game.qb",
        names: NAMES,
        scripts: new Map(Object.entries(scripts).map(([k, v]) => [checksum(k), toks(v)])),
        globals: new Map(),
    });
const nameText = (n: number): string => NAMES.get(n) ?? `#${n}`;

const GAME = source({
    RefreshGameMenu:
        item("game_menu", "backend_continue") +
        item("game_menu", "backend_retry") +
        item("game_menu", "goto_trickset_menu") +
        item("game_menu", "backend_sound_options") +
        "DestroyElement id = backend_cheat_menu ; if InNetGame ; else ; if GetGlobalFlag flag = CHEAT_UNLOCKED_1 ; " +
        item("game_menu", "backend_cheat_menu") +
        "endif ; endif ; " +
        item("game_menu", "backend_end_run") +
        "if CareerLevelIs LevelNum_Tutorials ; if GetFlag flag = TUTORIAL_RUNNING ; " +
        item("game_menu", "end_tutorial_item", 'text = "Tutorials Menu" target = "EndCurrentTutorial" kill_menu') +
        "endif ; DestroyElement id = goto_trickset_menu ; DestroyElement id = backend_retry ; " +
        "DestroyElement id = backend_cheat_menu ; DestroyElement id = backend_end_run ; endif ;",
    Refresh_EndofRunMenu:
        item("end_run_menu", "backend_retry2") +
        "if IsTrue ShouldDisableReplays ; DestroyElement id = backend_watchreplay ; endif ; " +
        "if IsCareerMode ; else ; " +
        item("end_run_menu", "backend_change_level") +
        "endif ; " +
        item("end_run_menu", "edit_stats") +
        item("end_run_menu", "goto_trickset_menu") +
        item("end_run_menu", "save_game") +
        item("end_run_menu", "main_menu"),
});
const numbers = (n: number): number | undefined =>
    n === checksum("TUTORIAL_RUNNING") ? 0 : n === checksum("ShouldDisableReplays") ? 0 : undefined;
const shared = (entries: readonly pause.Entry[]): string[] =>
    entries.map((e) => ("shared" in e ? e.shared : `own:${e.own.idText}`));

test("every THPS3 level's free-skate pause list, its End Run's list, our items before the way out (round T3TUT3)", () => {
    const got = pause.levelPause(GAME, checksum("LevelNum_Foundry"), numbers, nameText, numbers)!;
    assert.deepEqual(shared(got.entries), [
        "continue",
        "retry",
        "edit_tricks",
        "sound_options",
        "your_options",
        "tools",
        "level_end_run",
    ]);
    assert.deepEqual(shared(got.endRun!), [
        "retry",
        "change_level",
        "skater_stats",
        "edit_tricks",
        "your_options",
        "tools",
        "leave_game",
    ]);
    // (THPS3's cheats are its career's; the save has no memory card)
    assert.deepEqual(got.unmapped.sort(), ["backend_cheat_menu", "save_game"]);
    const ns = pause.levelPauseNs(got, () => true, nameText);
    assert.match(ns, /^script ported_level_pause_list \{\n {4}return items=\[ported_pause_continue /m);
    assert.match(
        ns,
        /script ported_level_end_run_list \{\n {4}return items=\[ported_pause_retry ported_pause_change_level /,
    );
});

test("the tutorials' list: Continue, Sound Options, Tutorials Menu while one runs; no End Run, no end-of-run list (round T3TUT2)", () => {
    const got = pause.levelPause(GAME, checksum("LevelNum_Tutorials"), numbers, nameText, numbers)!;
    assert.deepEqual(shared(got.entries), [
        "continue",
        "sound_options",
        "own:end_tutorial_item",
        "your_options",
        "tools",
    ]);
    assert.equal(got.endRun, null);
    const ns = pause.levelPauseNs(got, () => true, nameText);
    assert.match(
        ns,
        /if PortedCareer_GetLevelFlag flag=0 career=thps3 \{\n {8}ported_level_pause_item text="TUTORIALS MENU"/,
    );
    assert.ok(!ns.includes("ported_level_end_run_list"));
});
