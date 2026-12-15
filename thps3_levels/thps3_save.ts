// NOT ORIGINAL (round SAVEIMPORT) - THPS3's career save imported into the ported career: the careers json's
// `save_import` (core's level_port/career_save.ts) made from THPS3's own scripts, and a command that shows what a save would import.
//
// THPS3's save (Data\Settings\OptionsAndPros\main.opt - THPS3.exe's path builder 0x004147E0, written by 0x00414D50,
// read by 0x00415710): the title "Options and Pros" as a C string, then one structure (core's level_port/save_buffer.ts) - the options,
// records and one structure per pro skater (0x004BC950: version_number, appearance, info, Career, DeckFlags), then
// CurrentSkater. Each skater's Career (0x004BB370) holds GoalFlags (16 levels x 2 words: bit <goal> of level <LevelNum>
// - SetGoal 0x004BAF60), LevelFlags (the same shape: SetFlag 0x004BB260 - GOAL_STAT_POINT<n>, the letters, the deck) and
// GlobalFlags (8 words - SetGlobalFlag 0x004BB1D0); the career is the current skater's, except global flags from
// FIRST_SHARED_GLOBAL_FLAG (100) on, which are the first skater's (0x00420FE0).
// What maps, from the scripts (no table here):
//   - a goal: GoalFlags bit GOAL_<kind> of the level's LevelNum_<level> -> the ported goal <level>_classic_goal_<Kind>
//     (thps3_career_scripts.ts GOAL_KINDS); a competition's GOAL_GOLD / SILVER / BRONZE bits -> its goal won with that
//     place (THPS3 sets the bits of the medal got: the best one first);
//   - a stat point: LevelFlags bit GOAL_STAT_POINT<n> -> the career's flag statPointFlag(level, n);
//   - (round T3LOAD2) a level's deck: LevelFlags bit GOAL_DECK (SetFlag 0x00420BF0) -> the career's flag deckFlag(level);
//   - a global flag: every integer constant the scripts pass to SetGlobalFlag / GetGlobalFlag as `flag=` - by its name,
//     except a ported level's unlock flag (LEVEL_UNLOCKED_<x>), which is the level's ported_career_open_<level>. A flag
//     the scripts also clear (UnSetGlobalFlag) is state, not progress - a notice waiting to be shown (JUST_UNLOCKED_LEVEL,
//     SKATESHOP_JUST_GOT_*), a cheat switched on, an option - and is not imported.

import * as fs from "node:fs";
import * as path from "node:path";
import {
    importSave,
    importText,
    openFlag,
    type SaveConstants,
    type SaveImport,
} from "thug2-level-converter-core/level_port/career_save.ts";
import * as qb from "thug2-level-converter-core/level_port/qb.ts";
import { exitWith, isMain, print, runMain } from "thug2-level-converter-core/lib/cli.ts";
import { type Career, deckFlag, goalIds, NO_GOALS, type PortedLevel, statPointFlag } from "./thps3_career.ts";
import { SECRET_FLAG_BASE, secretFlag } from "./thps3_career_scripts.ts";

export const SAVE_FILE = ["Data", "Settings", "OptionsAndPros", "main.opt"];
const KIND_CONSTANT: Readonly<Record<string, string>> = {
    HighScore: "GOAL_HIGHSCORE",
    ProScore: "GOAL_PROSCORE",
    SickScore: "GOAL_SICKSCORE",
    Skate: "GOAL_SKATE",
    SecretTape: "GOAL_TAPE",
    TrickSpot: "GOAL_TRICKSPOT",
    Scripted1: "GOAL_SCRIPTED1",
    Scripted2: "GOAL_SCRIPTED2",
    Scripted3: "GOAL_SCRIPTED3",
};
const MEDALS: readonly [string, number][] = [
    ["GOAL_GOLD", 1],
    ["GOAL_SILVER", 2],
    ["GOAL_BRONZE", 3],
];
const STAT_POINTS = 5; // GOAL_STAT_POINT1..5
const DECK_BIT = "GOAL_DECK"; // (round T3LOAD2) the LevelFlags bit SetFlag flag=GOAL_DECK sets (0x00420BF0)

// (round T3CHEATS2) A career level's THPS3 level-flag constants the career keeps as its own flags, each with its flag: the
// stat points (GOAL_STAT_POINT1..5) and the deck (GOAL_DECK). The save import's level_flag_bits and the career copy's
// SetFlag / UnSetFlag / GetFlag of them (thps3_career_scripts.ts careerRewrites) are this one rule.
export function levelFlagConstants(thug2Level: string, statPoints: boolean, deck: boolean): [string, string][] {
    const out: [string, string][] = [];
    if (statPoints)
        for (let n = 1; n <= STAT_POINTS; n++) out.push([`GOAL_STAT_POINT${n}`, statPointFlag(thug2Level, n)]);
    if (deck) out.push([DECK_BIT, deckFlag(thug2Level)]);
    return out;
}

export function saveImport(
    constants: SaveConstants,
    career: Career,
    ported: ReadonlyMap<string, PortedLevel>,
    savePath: string,
): SaveImport {
    const goalBits: NonNullable<SaveImport["goal_bits"]> = [];
    const levelBits: NonNullable<SaveImport["level_flag_bits"]> = [];
    const openBy = new Map<string, string>();
    for (const l of career.levels) {
        const p = ported.get(l.loadScript.toLowerCase());
        if (p === undefined) continue;
        if (l.unlockFlag !== null) openBy.set(l.unlockFlag, openFlag(p.level));
        const level = constants.int(l.levelNum);
        for (const goal of goalIds(l, p.level, p.goals ?? NO_GOALS)) {
            const kind = goal.slice(`${p.level}_classic_goal_`.length);
            if (kind === "Competition")
                for (const [medal, place] of MEDALS)
                    goalBits.push({ level, bit: constants.int(medal), goal, medal: place });
            else {
                const constant = KIND_CONSTANT[kind];
                if (constant === undefined) exitWith(`THPS3's save import: no goal bit for ${goal}`);
                goalBits.push({ level, bit: constants.int(constant!), goal });
            }
        }
        // (the level's stat points, and - round T3LOAD2 - its deck got: levelFlagConstants)
        for (const [constant, flag] of levelFlagConstants(
            p.level,
            (p.goals?.statPoints?.length ?? 0) > 0,
            p.goals?.deck !== undefined,
        ))
            levelBits.push({ level, bit: constants.int(constant), flag });
    }
    // (a level's own unlock flag too: the level list sets it through a variable - flag=<flag>)
    // (round T3CAS5: and the secrets given - THPS3.exe's UnlockNextSecret sets global flag SECRET_UNLOCKED_01 + i, which
    // no script names: the career's flags of those numbers, thps3_career_scripts.ts secretFlag)
    const secretBase = constants.int(SECRET_FLAG_BASE);
    const globalFlags = [
        ...[...new Set([...constants.globalFlags, ...openBy.keys()])]
            .filter((flag) => !constants.cleared.has(flag))
            .map((flag) => ({ bit: constants.int(flag), flag: openBy.get(flag) ?? flag })),
        ...career.secrets.map((_, i) => ({ bit: secretBase + i, flag: secretFlag(i) })),
    ]
        .filter((f, i, all) => all.findIndex((o) => o.bit === f.bit && o.flag === f.flag) === i)
        .sort((a, b) => a.bit - b.bit || a.flag.localeCompare(b.flag));
    return {
        game: "THPS3",
        path: savePath,
        container: "name_header",
        names: constants.shortNames,
        career: "skater",
        level_words: 2,
        shared_flags_from: constants.int("FIRST_SHARED_GLOBAL_FLAG"),
        global_flags: globalFlags,
        goal_bits: goalBits,
        level_flag_bits: levelBits,
        source: "THPS3.exe 0x00414D50 (the file), 0x004BC950 (a skater), 0x004BB370 (its Career), 0x00420FE0 (shared global flags); scripts/goal_scripts.qb, levels.qb, compress.qb",
    };
}

// (round PERSKATER) What THPS3 kept per skater, as the career's per_skater (the engine's ported_career.h): each skater -
// every pro and the custom skater - its own Career (0x004BC950 -> 0x004BB370: GoalFlags, LevelFlags - goals won, medals,
// stat points picked up -, its global flags) and its own stats (`info`: each pro starting from its own, `start`); the
// global flags from FIRST_SHARED_GLOBAL_FLAG on are read from the first skater's Career (0x00420FE0) - shared by every
// skater (`shared_flags`: the save import's global flags with those bits - the secret levels, skaters, cheats, movies -
// and (round T3CHEATS2) the flags of those bits the scripts only switch, which no save imports - the pause menu's
// cheats switched on, CHEAT_ON_1-12 (185-196): THPS3 keeps every global flag from 100 on in the first skater's Career,
// whatever sets it, so a cheat switched on is on for every skater).
export interface PerSkater {
    progress: boolean;
    stats: boolean;
    points_to_all: boolean;
    shared_flags: string[];
    start: Record<string, Record<string, number>>;
    source: string;
}
export function perSkater(
    spec: SaveImport,
    start: Record<string, Record<string, number>>,
    switched: readonly { bit: number; flag: string }[] = [],
): PerSkater {
    const from = spec.shared_flags_from ?? Number.MAX_SAFE_INTEGER;
    return {
        progress: true,
        stats: true,
        points_to_all: false,
        shared_flags: [
            ...new Set([...spec.global_flags, ...switched].filter((f) => f.bit >= from).map((f) => f.flag)),
        ].sort(),
        start,
        source: "THPS3.exe 0x004BC950 (a skater), 0x004BB370 (its Career), 0x00420FE0 (shared global flags); scripts/skater_profile.qb master_skater_list",
    };
}

// (round T3CHEATS2) The global flags THPS3's scripts reach only through a parameter - a flag command given a local
// (`SetGlobalFlag flag=<cheat>`: cheats.qb ToggleCheatMenuLine, Cheat_menu_refresh_line, levelmenu.qb
// add_level_menu_item) and a constant passed under that local's name anywhere in the scripts or their globals
// (`Params={cheat=CHEAT_ON_1}`, `maybe=CHEAT_SNOWBOARD` through its alias CHEAT_SNOWBOARD = CHEAT_ON_1, a level list's
// `unlock_flag=LEVEL_UNLOCKED_CANADA`): each such constant with its number. SaveConstants sees only flag= constants.
export function flagsByParameter(
    files: readonly qb.QbFile[],
    constants: Pick<SaveConstants, "ints" | "names">,
): {
    bit: number;
    flag: string;
}[] {
    const FLAG_COMMANDS = new Set(["SetGlobalFlag", "GetGlobalFlag", "UnSetGlobalFlag"].map(qb.checksum));
    const FLAG = qb.checksum("flag");
    const locals = new Set<number>();
    for (const f of files)
        for (const lines of f.scripts.values())
            for (const line of lines) {
                const at = line.findIndex(([t, p]) => t === 0x16 && FLAG_COMMANDS.has(p.readUInt32LE(0)));
                if (at < 0) continue;
                for (let i = at + 1; i + 2 < line.length; i++) {
                    const [a, b, c] = [line[i]!, line[i + 1]!, line[i + 2]!];
                    // (THPS3's <name>: the token 0x2D, then the name)
                    const d = line[i + 3];
                    if (a[0] === 0x16 && a[1].readUInt32LE(0) === FLAG && b[0] === 0x07 && c[0] === 0x2d)
                        if (c[1].length >= 4) locals.add(c[1].readUInt32LE(0));
                        else if (d?.[0] === 0x16) locals.add(d[1].readUInt32LE(0));
                }
            }
    const aliases = new Map<number, number>();
    for (const f of files) for (const [k, v] of f.globals) if (v instanceof qb.Name) aliases.set(k.value, v.value);
    const out = new Map<string, number>();
    const take = (value: number): void => {
        let v = value;
        for (let hops = 0; hops < 4 && aliases.has(v); hops++) v = aliases.get(v)!;
        const name = constants.names.get(v);
        const bit = name === undefined ? undefined : constants.ints.get(name);
        if (name !== undefined && bit !== undefined) out.set(name, bit);
    };
    const walk = (v: qb.QbValue): void => {
        if (v instanceof qb.Struct) {
            for (const [k, e] of v.entries) {
                if (k !== null && locals.has(k.value) && e instanceof qb.Name) take(e.value);
                walk(e);
            }
        } else if (Array.isArray(v)) for (const e of v) walk(e);
    };
    for (const f of files) {
        for (const [, v] of f.globals) walk(v);
        for (const lines of f.scripts.values())
            for (const line of lines)
                for (let i = 0; i + 2 < line.length; i++) {
                    const [a, b, c] = [line[i]!, line[i + 1]!, line[i + 2]!];
                    if (a[0] === 0x16 && locals.has(a[1].readUInt32LE(0)) && b[0] === 0x07 && c[0] === 0x16)
                        take(c[1].readUInt32LE(0));
                }
    }
    return [...out].map(([flag, bit]) => ({ bit, flag })).sort((a, b) => a.bit - b.bit || a.flag.localeCompare(b.flag));
}

// (round T3LOAD) THPS3's saved created skaters - its Load Skater's and Create-a-Skater's Save changes' files: where they
// are (the path builder 0x004147E0 for the type 0xFFC529F4: Data\Settings\Cas\<name>.cas; the files menu lists
// /Cas/*.cas, 0x0044D930), written as main.opt is (0x00414D50: the name typed as a C string, then one structure - the
// save import's names) holding every skater that isn't a pro (0x004BE7B0: the custom skater) under its name, each as a
// skater of main.opt (0x004BC950: version_number 1, Appearance, info, Career, DeckFlags). Loading one (0x004BE840) makes
// the custom skater the current one and needs version_number 1; its Career's words: GoalFlags and LevelFlags 16 levels
// x 2 words, GlobalFlags 8 words (0x004BB370 / 0x004BB570).
export const CAS_FOLDER = ["Data", "Settings", "Cas"];
export interface CasFiles {
    path: string;
    pattern: string;
    skater: string;
    version: number;
    goal_words: number;
    level_flag_words: number;
    global_words: number;
    // (round T3LOAD2) a skater's DeckFlags: bit <level> a deck of its deck set got - `start` every skater's at first
    // (0x004460C0), the bit of a level whose LevelFlags bit `level_flag` is set (0x00420BF0 SetFlag flag=GOAL_DECK ->
    // 0x00446190: the current level's bit)
    deck_flags: { start: number; level_flag: number };
    // (round T3LOAD2) THPS3's skater select has no Load Skater (promenu.qb pro_menu_create: back, the skaters, choose) -
    // Load Skater is the career menu's and Create-a-Skater's
    select_load: boolean;
    source: string;
}
export function casFiles(folder: string, constants: Pick<SaveConstants, "int">): CasFiles {
    return {
        path: folder,
        pattern: "*.cas",
        skater: "custom",
        version: 1,
        goal_words: 32,
        level_flag_words: 32,
        global_words: 8,
        deck_flags: { start: 1, level_flag: constants.int(DECK_BIT) },
        select_load: false,
        source: "THPS3.exe 0x004147E0 (the path), 0x00414D50 (the file), 0x004BE7B0 / 0x004BC950 (the skaters written), 0x004BE840 (loading one), 0x004BB570 (its Career's words), 0x004460C0 / 0x00446190 / 0x00420BF0 (DeckFlags)",
    };
}

// node thps3_save.ts <save (main.opt)> <careers/thps3.json>: what the save would import into the career.
function main(): undefined {
    const [save, json] = process.argv.slice(2);
    if (save === undefined || json === undefined) exitWith("usage: thps3_save.ts <main.opt> <careers/thps3.json>");
    const career = JSON.parse(fs.readFileSync(json!, "utf8")) as {
        save_import?: SaveImport;
        levels: { goals: string[] }[];
        stats?: { names?: { name: string }[]; floor?: number };
        skater_profile?: { skaters?: Record<string, unknown> };
    };
    if (career.save_import === undefined) exitWith(`${json}: no save_import (convert again)`);
    const imported = importSave(career.save_import!, fs.readFileSync(save!), {
        goals: career.levels.flatMap((l) => l.goals),
        stat_names: career.stats?.names?.map((n) => n.name) ?? [],
        stat_floor: career.stats?.floor ?? 0,
        skaters: Object.keys(career.skater_profile?.skaters ?? {}),
    });
    print(`${path.basename(save!)}:\n${importText(imported)}`);
    return undefined;
}

if (isMain(import.meta.url)) runMain(main);
