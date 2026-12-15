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
        if (p.goals?.statPoints?.length)
            for (let n = 1; n <= STAT_POINTS; n++)
                levelBits.push({ level, bit: constants.int(`GOAL_STAT_POINT${n}`), flag: statPointFlag(p.level, n) });
        // (round T3LOAD2) the level's deck got (its deck icon's flag)
        if (p.goals?.deck !== undefined)
            levelBits.push({ level, bit: constants.int(DECK_BIT), flag: deckFlag(p.level) });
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
// skater (`shared_flags`: the save import's global flags with those bits - the secret levels, skaters, cheats, movies).
export interface PerSkater {
    progress: boolean;
    stats: boolean;
    points_to_all: boolean;
    shared_flags: string[];
    start: Record<string, Record<string, number>>;
    source: string;
}
export function perSkater(spec: SaveImport, start: Record<string, Record<string, number>>): PerSkater {
    const from = spec.shared_flags_from ?? Number.MAX_SAFE_INTEGER;
    return {
        progress: true,
        stats: true,
        points_to_all: false,
        shared_flags: [...new Set(spec.global_flags.filter((f) => f.bit >= from).map((f) => f.flag))].sort(),
        start,
        source: "THPS3.exe 0x004BC950 (a skater), 0x004BB370 (its Career), 0x00420FE0 (shared global flags); scripts/skater_profile.qb master_skater_list",
    };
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
