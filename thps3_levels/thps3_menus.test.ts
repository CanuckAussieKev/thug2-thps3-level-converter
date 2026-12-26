// NOT ORIGINAL - unit tests of THPS3's in-game menus as THUG2 menus (round T3TUT; no game data needed).

import assert from "node:assert/strict";
import { test } from "node:test";
import * as qb from "thug2-level-converter-core/level_port/qb.ts";
import * as scriptPort from "thug2-level-converter-core/level_port/script_port.ts";
import * as menus from "./thps3_menus.ts";

const T = (t: number, p: Buffer = Buffer.alloc(0)): scriptPort.Tok => new scriptPort.Tok(t, p, 0);
const word = (text: string): scriptPort.Tok => scriptPort.nameTok(qb.checksum(text), 0);
const str = (text: string): scriptPort.Tok => T(0x1b, Buffer.from(`${text}\0`, "latin1"));
const eq = (): scriptPort.Tok => T(0x07);
const open = (): scriptPort.Tok => T(0x03);
const close = (): scriptPort.Tok => T(0x04);
const set = (key: string, value: scriptPort.Tok): scriptPort.Tok[] => [word(key), eq(), value];

// THPS3's tutorials.qb Tutorial_Menu_Creation, cut down: a title, a chapter, a link to the "Quit?" menu
function chapterMenu(): scriptPort.Tok[] {
    return [
        word("CreateAndAttachMenu"),
        open(),
        ...set("type", word("verticalmenu")),
        ...set("id", word("tutorial_menu")),
        word("eventhandler"),
        eq(),
        open(),
        ...set("type", word("showeventhandler")),
        ...set("target", str("EndofRun_helper")),
        close(),
        word("children"),
        eq(),
        T(0x05),
        open(),
        ...set("type", word("textmenuelement")),
        word("auto_id"),
        ...set("text", str("Tutorial Menu")),
        word("static"),
        ...set("drawer", word("title")),
        close(),
        open(),
        ...set("type", word("textmenuelement")),
        ...set("id", word("tut_chpt_1")),
        ...set("text", str("Moving / Camera")),
        ...set("target", str("Create_Chapter_1")),
        word("kill_menu"),
        close(),
        open(),
        ...set("type", word("textmenuelement")),
        ...set("id", word("return_to_main")),
        ...set("text", str("Return to Main Menu")),
        ...set("link", word("quittutorials_yesno_menu")),
        close(),
        T(0x06),
        close(),
        T(0x01),
    ];
}

test("THPS3's menu: the title item as the title, the items' targets, links and kill_menu", () => {
    const menu = menus.menuOf(chapterMenu());
    assert.ok(menu !== null);
    assert.equal(menu.id, qb.checksum("tutorial_menu"));
    assert.equal(menu.title, "Tutorial Menu");
    assert.equal(menu.onShow, qb.checksum("EndofRun_helper"));
    assert.deepEqual(
        menu.items.map((i) => [i.text, i.target, i.link, i.killMenu]),
        [
            ["Moving / Camera", qb.checksum("Create_Chapter_1"), null, true],
            ["Return to Main Menu", null, qb.checksum("quittutorials_yesno_menu"), false],
        ],
    );
    assert.deepEqual(
        menus.menuRoots(new Map([[menu.id, menu]])).sort(),
        [qb.checksum("EndofRun_helper"), qb.checksum("Create_Chapter_1")].sort(),
    );
});

test("THPS3's menu commands rewritten: shown by the menu's script, selection as THUG2's focus", () => {
    const menu = menus.menuOf(chapterMenu())!;
    const names = new Map([[menu.id, "tutorial_menu"]]);
    const rewrites = menus.menuRewrites(new Map([[menu.id, menu]]), names);
    const head = (toks: scriptPort.Tok[] | null): number | null => toks?.[0]?.name() ?? null;
    assert.equal(
        head(rewrites.get(qb.checksum("SwitchToMenu"))!([word("SwitchToMenu"), ...set("menu", word("tutorial_menu"))])),
        qb.checksum("thps3_menu_tutorial_menu"),
    );
    // (a menu the level's scripts don't make: left out)
    assert.equal(
        rewrites.get(qb.checksum("SwitchToMenu"))!([word("SwitchToMenu"), ...set("menu", word("other"))]),
        null,
    );
    assert.equal(
        head(rewrites.get(qb.checksum("CreateAndAttachMenu"))!(chapterMenu())),
        qb.checksum(menus.MENU_ATTACH),
    );
    const select = rewrites.get(qb.checksum("LaunchEvent"))!([
        word("launchevent"),
        ...set("type", word("select")),
        ...set("target", word("return_to_main")),
    ]);
    assert.deepEqual(
        select?.map((t) => t.name()),
        [qb.checksum(menus.MENU_SELECT), qb.checksum("id"), null, qb.checksum("return_to_main")],
    );
    const deselect = rewrites.get(qb.checksum("LaunchEvent"))!([
        word("launchevent"),
        ...set("type", word("deselect")),
        ...set("target", word("tut_chpt_1")),
    ]);
    assert.equal(head(deselect), qb.checksum("FireEvent"));
    // (no menus: only SwitchToMenu - the pause lists' menus -, nothing provided)
    assert.deepEqual([...menus.menuRewrites(new Map(), names).keys()], [qb.checksum("SwitchToMenu")]);
    assert.deepEqual(menus.providedScripts(new Map(), names), []);
});

test("THPS3's SwitchToMenu of its pause / end-of-run menu: the new front end's lists (round T3INTRO2)", () => {
    for (const level of [new Map(), new Map([[menus.menuOf(chapterMenu())!.id, menus.menuOf(chapterMenu())!]])]) {
        const rewrite = menus.menuRewrites(level, new Map()).get(qb.checksum("SwitchToMenu"))!;
        const names = (toks: scriptPort.Tok[] | null): (number | null)[] | null => toks?.map((t) => t.name()) ?? null;
        assert.deepEqual(names(rewrite([word("SwitchToMenu"), ...set("menu", word("end_run_menu"))])), [
            qb.checksum("ported_level_switch_to_menu"),
            qb.checksum("end_run"),
        ]);
        assert.deepEqual(names(rewrite([word("SwitchToMenu"), ...set("menu", word("game_menu"))])), [
            qb.checksum("ported_level_switch_to_menu"),
        ]);
        // (round T3CEND: GameFlow_End's stats and save menus)
        assert.deepEqual(names(rewrite([word("SwitchToMenu"), ...set("menu", word("stats_menu"))])), [
            qb.checksum("ported_level_switch_to_menu"),
            qb.checksum("stats"),
        ]);
        assert.deepEqual(names(rewrite([word("SwitchToMenu"), ...set("menu", word("savegame_yesno_menu"))])), [
            qb.checksum("ported_level_switch_to_menu"),
            qb.checksum("save"),
            qb.checksum("end_run"),
        ]);
        // (another of THPS3's menus, or THPS3's other flags: left out)
        assert.equal(rewrite([word("SwitchToMenu"), ...set("menu", word("other"))]), null);
        assert.equal(rewrite([word("SwitchToMenu"), ...set("menu", word("game_menu")), word("DoNotPause")]), null);
    }
});

test("THPS3's menu as a THUG2 themed menu: items choose the shared script, a target nothing runs is dropped", () => {
    const menu = menus.menuOf(chapterMenu())!;
    const names = new Map([
        [menu.id, "tutorial_menu"],
        [qb.checksum("tut_chpt_1"), "tut_chpt_1"],
        [qb.checksum("return_to_main"), "return_to_main"],
        [qb.checksum("Create_Chapter_1"), "Create_Chapter_1"],
        [qb.checksum("EndofRun_helper"), "EndofRun_helper"],
    ]);
    const text = menus.menusNs(new Map([[menu.id, menu]]), names, (s) => s === qb.checksum("Create_Chapter_1"));
    assert.match(text, /script thps3_menu_tutorial_menu \{/);
    assert.match(text, /make_new_themed_sub_menu title="Tutorial Menu"/);
    assert.match(text, /text="Moving \/ Camera" id=tut_chpt_1 pad_choose_params=\{kill_menu target=Create_Chapter_1\}/);
    // (the link's menu isn't among them: the item chooses nothing)
    assert.match(text, /text="Return to Main Menu" id=return_to_main pad_choose_params=\{\}/);
    assert.doesNotMatch(text, /EndofRun_helper/);
});

test("(round FSMENUS2, D-189) an item's target that is a helper of THUG2's pause menu: THPS3's by its own name", () => {
    const menu = menus.menuOf(chapterMenu())!;
    const names = new Map([
        [menu.id, "tutorial_menu"],
        [qb.checksum("tut_chpt_1"), "tut_chpt_1"],
        [qb.checksum("Create_Chapter_1"), "Create_Chapter_1"],
    ]);
    const text = menus.menusNs(
        new Map([[menu.id, menu]]),
        names,
        (s) => s === qb.checksum("Create_Chapter_1"),
        new Map([[qb.checksum("Create_Chapter_1"), "thps3_src_Create_Chapter_1"]]),
    );
    assert.match(text, /pad_choose_params=\{kill_menu target=thps3_src_Create_Chapter_1\}/);
});
