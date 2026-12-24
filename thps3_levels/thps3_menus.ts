// NOT ORIGINAL - THPS3's in-game menus as THUG2 menus (round T3TUT): the menus a level's own game makes while it is
// played - the tutorials' chapter list (tutorials.qb Tutorial_Menu_Creation) and its "Quit?" - brought as THUG2's
// themed sub-menus, which the decomp's new front end draws in its own look (its list restyle: a title, the items).
//
// THPS3's menu system (its front end's - the original front end is never shown in the port):
//   CreateAndAttachMenu {type=verticalmenu id=<menu> eventhandler={type=showeventhandler target="<script>"}
//       children=[{type=textmenuelement id=<item> | auto_id text="..." [target="<script>"] [kill_menu] [link=<menu>]
//                  [static] [drawer=title]} ...]}
//     makes the menu, hidden; SwitchToMenu menu=<menu> shows it (its show handler's script run). An item chosen runs
//     its target script, hides the menu first when kill_menu, or shows the menu its link names. A static item with the
//     title drawer is the menu's heading. SelectElement id=<item> / LaunchEvent type=select target=<item> select an item
//     (type=deselect takes the highlight off one - THUG2's menus keep one item highlighted, the one focused).
// What the port makes of them (all from the menus' own data, read here from the script files the level brings):
//   - each menu a script thps3_menu_<menu> that makes its THUG2 menu - make_new_themed_sub_menu with the heading as
//     its title, theme_menu_add_item per item (a static one not focusable) - its items choosing MENU_CHOOSE with the
//     item's own fields, then runs the show handler's script;
//   - SwitchToMenu menu=<menu> -> thps3_menu_<menu>; CreateAndAttachMenu -> MENU_ATTACH (the menu is made when it is
//     shown: THPS3's hidden copy has no THUG2 counterpart); SelectElement / LaunchEvent select -> MENU_SELECT,
//     LaunchEvent deselect -> FireEvent type=unfocus;
//   - the items' target scripts and the show handlers are the translator's roots (run with no object, as THPS3's menu
//     runs them) - Create_Chapter_<n> are reached only from the chapter list.
// THPS3's button hint bar (the show handlers' helper_* calls - its front end's helper.qb) is not brought: the new front
// end draws its own hints for every menu.

import { LEVEL_SWITCH_TO_MENU } from "thug2-level-converter-core/level_port/level_pause.ts";
import * as qb from "thug2-level-converter-core/level_port/qb.ts";
import * as scriptPort from "thug2-level-converter-core/level_port/script_port.ts";
import { decodeLatin1 } from "thug2-level-converter-core/lib/text.ts";
import { buttonText } from "./thps3_career_scripts.ts";
import { SWITCHED_MENUS } from "./thps3_pause.ts";

const c = qb.checksum;

export const MENU_PREFIX = "thps3_menu_";
export const MENU_ATTACH = "thps3_menu_attach";
export const MENU_CHOOSE = "thps3_menu_choose";
export const MENU_SELECT = "thps3_menu_select";
export const MENU_DESTROY = "thps3_menu_destroy";
const MENU_ADD_ITEM = "thps3_menu_add_item";
// (THUG2's themed sub-menu's own ids - make_new_themed_sub_menu's defaults)
const VMENU = "sub_vmenu";

// A parsed value of a menu's structure: a name's checksum, a string, a number, a structure (key -> value; a bare name
// is a flag, true) or an array.
export type MenuValue = number | string | boolean | MenuStruct | MenuValue[];
export interface MenuStruct {
    [key: number]: MenuValue;
}

export interface MenuItem {
    id: number | null;
    text: string;
    target: number | null; // (the script's checksum - THPS3 names it by a string)
    link: number | null;
    killMenu: boolean;
    static: boolean;
}

export interface Menu {
    id: number;
    title: string | null;
    items: MenuItem[];
    onShow: number | null;
}

const u32 = (b: Buffer): number => b.readUInt32LE(0);
const text = (t: scriptPort.Tok): string => decodeLatin1(qb.rstripNul(t.p));

// The structure (or array) starting at toks[at] (0x03 / 0x05): [value, the index after it]. Line ends skipped.
export function parseValue(toks: readonly scriptPort.Tok[], at: number): [MenuValue, number] {
    const t = toks[at]!;
    if (t.t === 0x03 || t.t === 0x05) {
        const isStruct = t.t === 0x03;
        const close = isStruct ? 0x04 : 0x06;
        const s: MenuStruct = {};
        const list: MenuValue[] = [];
        let k = at + 1;
        while (k < toks.length && toks[k]!.t !== close) {
            const x = toks[k]!;
            if (scriptPort.EOL.includes(x.t) || x.t === 0x09) {
                k += 1;
                continue;
            }
            if (isStruct && x.t === 0x16 && toks[k + 1]?.t === 0x07) {
                const [v, next] = parseValue(toks, k + 2);
                s[u32(x.p)] = v;
                k = next;
                continue;
            }
            const [v, next] = parseValue(toks, k);
            if (isStruct && x.t === 0x16) s[u32(x.p)] = true;
            else list.push(v);
            k = next;
        }
        return [isStruct ? s : list, k + 1];
    }
    if (t.t === 0x16) return [u32(t.p), at + 1];
    if (t.t === 0x1b || t.t === 0x1c) return [text(t), at + 1];
    if (t.t === 0x17 || t.t === 0x18) return [t.p.readInt32LE(0), at + 1];
    if (t.t === 0x1a) return [t.p.readFloatLE(0), at + 1];
    return [true, at + 1];
}

const isStruct = (v: MenuValue | undefined): v is MenuStruct =>
    typeof v === "object" && v !== null && !Array.isArray(v);
const nameOf = (v: MenuValue | undefined): number | null => (typeof v === "number" ? v >>> 0 : null);
const stringOf = (v: MenuValue | undefined): string | null => (typeof v === "string" ? v : null);
// (THPS3 names a script by a string - target="Create_Chapter_1" - or a name)
const scriptOf = (v: MenuValue | undefined): number | null =>
    typeof v === "string" ? c(v) : typeof v === "number" ? v >>> 0 : null;

// A CreateAndAttachMenu statement's menu (null: not a vertical menu of text items).
export function menuOf(statement: readonly scriptPort.Tok[]): Menu | null {
    const at = statement.findIndex((t) => t.t === 0x03);
    if (at < 0) return null;
    const [value] = parseValue(statement, at);
    if (!isStruct(value)) return null;
    if (nameOf(value[c("type")]) !== c("verticalmenu")) return null;
    const id = nameOf(value[c("id")]);
    if (id === null) return null;
    const handler = value[c("eventhandler")];
    const onShow =
        isStruct(handler) && nameOf(handler[c("type")]) === c("showeventhandler")
            ? scriptOf(handler[c("target")])
            : null;
    const children = value[c("children")];
    let title: string | null = null;
    const items: MenuItem[] = [];
    for (const child of Array.isArray(children) ? children : []) {
        if (!isStruct(child) || nameOf(child[c("type")]) !== c("textmenuelement")) continue;
        const words = stringOf(child[c("text")]) ?? "";
        const isStatic = child[c("static")] === true;
        if (isStatic && nameOf(child[c("drawer")]) === c("title") && title === null) {
            title = words;
            continue;
        }
        items.push({
            id: nameOf(child[c("id")]),
            text: words,
            target: scriptOf(child[c("target")]),
            link: nameOf(child[c("link")]),
            killMenu: child[c("kill_menu")] === true,
            static: isStatic,
        });
    }
    return { id, title, items, onShow };
}

// Every menu the sources' scripts make (the first of an id), with the source files labelled `labels` only.
export function menusOf(sources: readonly scriptPort.Source[], labels: (label: string) => boolean): Map<number, Menu> {
    const out = new Map<number, Menu>();
    for (const source of sources) {
        if (!labels(source.label)) continue;
        for (const body of source.scripts.values()) {
            for (const statement of scriptPort.statements(body)) {
                const first = statement.find((t) => !scriptPort.EOL.includes(t.t));
                if (first?.name() !== c("CreateAndAttachMenu")) continue;
                const menu = menuOf(statement);
                if (menu !== null && !out.has(menu.id)) out.set(menu.id, menu);
            }
        }
    }
    return out;
}

export const menuScript = (menu: number, names: ReadonlyMap<number, string>): string =>
    `${MENU_PREFIX}${qb.nameText(menu, names)}`;

// The scripts the menus run that the translator must bring: the items' targets, the show handlers.
export function menuRoots(menus: ReadonlyMap<number, Menu>): number[] {
    const out = new Set<number>();
    for (const menu of menus.values()) {
        if (menu.onShow !== null) out.add(menu.onShow);
        for (const item of menu.items) if (item.target !== null) out.add(item.target);
    }
    return [...out];
}

// The rewrites of THPS3's menu commands (above). SwitchToMenu to a menu not among `menus` and none of the pause lists'
// stays as it was (left out: THUG2 hasn't the command).
export function menuRewrites(
    menus: ReadonlyMap<number, Menu>,
    names: ReadonlyMap<number, string>,
): Map<number, (toks: scriptPort.Tok[]) => scriptPort.Tok[] | null> {
    const out = new Map<number, (toks: scriptPort.Tok[]) => scriptPort.Tok[] | null>();
    // (round T3INTRO2) SwitchToMenu to a menu the level's pause lists are (thps3_pause.ts SWITCHED_MENUS - its pause menu,
    // its end of a run's): shown by the new front end through core's LEVEL_SWITCH_TO_MENU, in every level. A statement with
    // THPS3's other flags (DoNotPause, DoNotMakeRoot...) - none in THPS3's scripts - is left out (the record names it).
    const switched = (toks: readonly scriptPort.Tok[]): scriptPort.Tok[] | null => {
        const words = toks.filter((t) => !scriptPort.EOL.includes(t.t));
        const at = words.findIndex((t, k) => t.t === 0x16 && t.name() === c("menu") && words[k + 1]?.t === 0x07);
        const menu = at < 0 ? undefined : words[at + 2];
        const flags = menu?.t === 0x16 ? SWITCHED_MENUS.get(menu.name()!) : undefined;
        if (flags === undefined || words.length !== 4) return null;
        const i = toks[0]!.i;
        return [
            scriptPort.nameTok(c(LEVEL_SWITCH_TO_MENU), i),
            ...flags.map((f) => scriptPort.nameTok(c(f), i)),
            ...toks.filter((t) => scriptPort.EOL.includes(t.t)),
        ];
    };
    out.set(c("SwitchToMenu"), switched);
    if (!menus.size) return out;
    const argOf = (toks: readonly scriptPort.Tok[], key: string): scriptPort.Tok | undefined => {
        const at = toks.findIndex((t, k) => t.t === 0x16 && t.name() === c(key) && toks[k + 1]?.t === 0x07);
        return at < 0 ? undefined : toks[at + 2];
    };
    const eols = (toks: readonly scriptPort.Tok[]): scriptPort.Tok[] =>
        toks.filter((t) => scriptPort.EOL.includes(t.t));
    const call = (toks: readonly scriptPort.Tok[], script: string, id?: scriptPort.Tok): scriptPort.Tok[] => {
        const i = toks[0]!.i;
        const head = [scriptPort.nameTok(c(script), i)];
        if (id !== undefined)
            head.push(scriptPort.nameTok(c("id"), i), new scriptPort.Tok(0x07, Buffer.alloc(0), i), id);
        return [...head, ...eols(toks)];
    };
    out.set(c("SwitchToMenu"), (toks) => {
        const menu = argOf(toks, "menu");
        if (menu?.t !== 0x16 || !menus.has(menu.name()!)) return switched(toks);
        return call(toks, menuScript(menu.name()!, names));
    });
    out.set(c("CreateAndAttachMenu"), (toks) => {
        const menu = menuOf(toks);
        return menu !== null && menus.has(menu.id) ? call(toks, MENU_ATTACH) : null;
    });
    out.set(c("SelectElement"), (toks) => {
        const id = argOf(toks, "id");
        return id?.t === 0x16 ? call(toks, MENU_SELECT, id) : null;
    });
    out.set(c("LaunchEvent"), (toks) => {
        const type = argOf(toks, "type");
        const target = argOf(toks, "target");
        if (type?.t !== 0x16 || target?.t !== 0x16) return null;
        if (type.name() === c("select")) return call(toks, MENU_SELECT, target);
        if (type.name() !== c("deselect")) return null;
        const i = toks[0]!.i;
        const eq = (): scriptPort.Tok => new scriptPort.Tok(0x07, Buffer.alloc(0), i);
        return [
            scriptPort.nameTok(c("FireEvent"), i),
            scriptPort.nameTok(c("type"), i),
            eq(),
            scriptPort.nameTok(c("unfocus"), i),
            scriptPort.nameTok(c("target"), i),
            eq(),
            target,
            ...eols(toks),
        ];
    });
    return out;
}

// The rewritten menu commands, as provided: the translator checks a rewritten statement under the source command's name
// (script_port: a converter's rewrite is its own call), and these scripts are in the level text (menusNs).
export const MENU_COMMANDS: readonly string[] = ["SwitchToMenu", "CreateAndAttachMenu", "SelectElement", "LaunchEvent"];
export function providedScripts(menus: ReadonlyMap<number, Menu>, names: ReadonlyMap<number, string>): number[] {
    if (!menus.size) return [];
    return [...MENU_COMMANDS, MENU_ATTACH, MENU_SELECT, ...[...menus.keys()].map((m) => menuScript(m, names))].map(c);
}

const quote = (s: string): string => `"${s.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;

// The menus' scripts as NeverScript: one per menu, and the helpers. `runs`: whether a script is there to run (brought
// along, or THUG2's own - THPS3's chosen_leave_server, the way back to the main menu, is THUG2's too); an item whose
// target isn't is drawn and chooses nothing, a show handler that isn't is not run.
export function menusNs(
    menus: ReadonlyMap<number, Menu>,
    names: ReadonlyMap<number, string>,
    runs: (script: number) => boolean,
): string {
    if (!menus.size) return "";
    const lines: string[] = [];
    for (const menu of menus.values()) {
        lines.push(`script ${menuScript(menu.id, names)} {`);
        lines.push(`    ${MENU_DESTROY}`);
        // (round T3TUT3: the texts' button glyphs as THUG2's tags - buttonText, as every THPS3 string)
        lines.push(`    make_new_themed_sub_menu title=${quote(buttonText(menu.title ?? ""))}`);
        for (const item of menu.items) {
            const fields: string[] = [`text=${quote(buttonText(item.text))}`];
            if (item.id !== null) fields.push(`id=${qb.nameText(item.id, names)}`);
            if (item.static) fields.push("not_focusable");
            else {
                const choose: string[] = [];
                if (item.killMenu) choose.push("kill_menu");
                if (item.link !== null && menus.has(item.link)) choose.push(`link=${menuScript(item.link, names)}`);
                if (item.target !== null && runs(item.target)) choose.push(`target=${qb.nameText(item.target, names)}`);
                fields.push(`pad_choose_params={${choose.join(" ")}}`);
            }
            lines.push(`    ${MENU_ADD_ITEM} ${fields.join(" ")}`);
        }
        lines.push("    finish_themed_sub_menu");
        if (menu.onShow !== null && runs(menu.onShow)) lines.push(`    ${qb.nameText(menu.onShow, names)}`);
        lines.push("}");
    }
    lines.push(
        `script ${MENU_ADD_ITEM} {`,
        "    if GotParam not_focusable {",
        "        theme_menu_add_item text=<text> id=<id> not_focusable centered",
        "    } else {",
        `        theme_menu_add_item text=<text> id=<id> pad_choose_script=${MENU_CHOOSE} pad_choose_params=<pad_choose_params> centered`,
        "    }",
        "}",
        `script ${MENU_CHOOSE} {`,
        "    if GotParam kill_menu {",
        `        ${MENU_DESTROY}`,
        "    }",
        "    if GotParam link {",
        "        <link>",
        "    }",
        "    if GotParam target {",
        "        SpawnScript <target>",
        "    }",
        "}",
        // (make_new_themed_sub_menu takes the start button's pause away while its menu is up: given back with it)
        `script ${MENU_DESTROY} {`,
        "    if ObjectExists id=current_menu_anchor {",
        "        DestroyScreenElement id=current_menu_anchor",
        "        restore_start_key_binding",
        "    }",
        "}",
        "// (the menu is made when it is shown - THPS3 made it hidden here)",
        `script ${MENU_ATTACH} {`,
        "}",
        `script ${MENU_SELECT} {`,
        `    if ObjectExists id=${VMENU} {`,
        `        FireEvent type=focus target=${VMENU} data={child_id=<id>}`,
        "    }",
        "}",
    );
    return `${lines.join("\n")}\n`;
}

// (round T3TUT2) A level THPS3's main menu starts straight in free skate - mainmenu.qb's frontend_menu item "Tutorials"
// (target TutorialLaunch: SetGameType FreeSkate, SetCurrentGameType, LevelSelectStartGame level=Load_Tut - no skater
// or level select): the item's text and the texts of the items after it, in order (where the content pipeline's main
// menu puts it: before the first of them it has). Null: the main menu has no such item for the level.
export const MAIN_MENU = "frontend_menu";
export interface MainMenuEntry {
    text: string;
    later: string[];
}
export function mainMenuEntry(sources: readonly scriptPort.Source[], base: string): MainMenuEntry | null {
    const main = menusOf(sources, () => true).get(c(MAIN_MENU));
    if (main === undefined) return null;
    const scripts = new Map<number, scriptPort.Tok[]>();
    for (const s of sources) for (const [k, v] of s.scripts) if (!scripts.has(k)) scripts.set(k, v);
    const items = main.items.filter((i) => !i.static);
    for (const [k, item] of items.entries()) {
        const body = item.target === null ? undefined : scripts.get(item.target);
        if (body === undefined || item.link !== null) continue;
        let freeSkate = false;
        let level: number | null = null;
        for (const statement of scriptPort.statements(body)) {
            const toks = statement.filter((t) => !scriptPort.EOL.includes(t.t));
            const head = toks[0]?.name();
            if (head === c("SetGameType") && toks[1]?.name() === c("FreeSkate")) freeSkate = true;
            if (head === c("LevelSelectStartGame")) {
                const at = toks.findIndex((t, i) => t.name() === c("level") && toks[i + 1]?.t === 0x07);
                level = at < 0 ? null : (toks[at + 2]?.name() ?? null);
            }
        }
        if (freeSkate && level === c(`Load_${base}`))
            return { text: item.text, later: items.slice(k + 1).map((i) => i.text) };
    }
    return null;
}
