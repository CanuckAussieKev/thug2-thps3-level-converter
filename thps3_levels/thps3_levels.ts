// NOT ORIGINAL - converts Tony Hawk's Pro Skater 3 (PC) levels to THUG2's formats so that THUG2 can load and play
// them (see README.md). Nothing of either game is stored in the repo: the files are made from the user's own copies.
//
//   node thps3_levels/thps3_levels.ts selfcheck [--thug2 C:\Games\THUG2] [--thps3 C:\Games\THPS3]
//   node thps3_levels/thps3_levels.ts convert [levels...] [--thug2 ...] [--thps3 ...] [--out <folder>]
//   then: node tools/pipeline/menu_level/make_menu_level.ts   (installs them into the data overlay, with level select signs)
//
// convert writes <thug2>\thug2-decomp-thps3\ (not read by the game): levels\<level>\<level>.scn.xbx (levelName) /
// .tex.xbx / .col.xbx / .qb (the node array), the skies (scene and textures) and levels.json (what
// make_menu_level.ts adds to Levels.qb and the level select: thug2-level-converter-core/level_port/ported_levels.ts).
//
// THPS3's own formats (RenderWare worlds, texture dictionaries, Neversoft's plugin data) are read by thps3.ts; the
// THUG2 writers, the geometry conversion, the node arrays and the installing are shared with thug2-thps4-level-converter/thps4_levels and
// thug2-thug1-level-converter/thug1_levels (thug2-level-converter-core/level_port).

import * as fs from "node:fs";
import * as path from "node:path";
import { fileURLToPath } from "node:url";
import { archiveExists } from "thug2-level-converter-core/level_port/archive_files.ts";
import { FormatError } from "thug2-level-converter-core/level_port/binio.ts";
import * as careerSave from "thug2-level-converter-core/level_port/career_save.ts";
import * as careerSource from "thug2-level-converter-core/level_port/career_source.ts";
import * as common from "thug2-level-converter-core/level_port/common.ts";
import { recordDrop, setDropScope } from "thug2-level-converter-core/level_port/drop_audit.ts";
import * as geometry from "thug2-level-converter-core/level_port/geometry.ts";
import * as menuScreens from "thug2-level-converter-core/level_port/menu_screens.ts";
import { mipDown } from "thug2-level-converter-core/level_port/mips.ts";
import * as modeLayers from "thug2-level-converter-core/level_port/mode_layers.ts";
import * as movers from "thug2-level-converter-core/level_port/movers.ts";
import * as nodes from "thug2-level-converter-core/level_port/nodes.ts";
import * as overlayBias from "thug2-level-converter-core/level_port/overlay_bias.ts";
import { ownParticleTexture } from "thug2-level-converter-core/level_port/particle_textures.ts";
import * as pathSpawns from "thug2-level-converter-core/level_port/path_spawns.ts";
import * as pedRigs from "thug2-level-converter-core/level_port/ped_rigs.ts";
import * as pedsCars from "thug2-level-converter-core/level_port/peds_cars.ts";
import * as portedLevels from "thug2-level-converter-core/level_port/ported_levels.ts";
import * as proximHide from "thug2-level-converter-core/level_port/proxim_hide.ts";
import * as prx from "thug2-level-converter-core/level_port/prx.ts";
import * as qb from "thug2-level-converter-core/level_port/qb.ts";
import {
    Name,
    type QbFile,
    type QbValue,
    type Statement,
    Struct,
    Vector,
} from "thug2-level-converter-core/level_port/qb.ts";
import * as scriptEffects from "thug2-level-converter-core/level_port/script_effects.ts";
import * as scriptPort from "thug2-level-converter-core/level_port/script_port.ts";
import * as careerTricks from "thug2-level-converter-core/level_port/skater_profile.ts";
import { rewriteSources } from "thug2-level-converter-core/level_port/source_rewrites.ts";
import * as staging from "thug2-level-converter-core/level_port/staging.ts";
import * as streamPack from "thug2-level-converter-core/level_port/stream_pack.ts";
import * as tex from "thug2-level-converter-core/level_port/tex.ts";
import * as thug2Col from "thug2-level-converter-core/level_port/thug2_col.ts";
import * as thug2Scene from "thug2-level-converter-core/level_port/thug2_scene.ts";
import { trisToStrip } from "thug2-level-converter-core/level_port/tri_strip.ts";
import * as trickClips from "thug2-level-converter-core/level_port/trick_clips.ts";
import { exitWith, isMain, print, runMain } from "thug2-level-converter-core/lib/cli.ts";
import { resolveInstall } from "thug2-level-converter-core/lib/install.ts";
import { truthy } from "thug2-level-converter-core/lib/json.ts";
import { requireNs } from "thug2-level-converter-core/lib/neverscript.ts";
import { Float, floorMod, maxOf, minOf, roundHalfEven, roundTo } from "thug2-level-converter-core/lib/numbers.ts";
import { StructError, unpackNumbers } from "thug2-level-converter-core/lib/struct.ts";
import { compareStr, decodeLatin1, hex8, valueText } from "thug2-level-converter-core/lib/text.ts";
import * as editEffects from "thug2-thugpro-compat/edit_effects.ts";
import * as handEdits from "thug2-thugpro-compat/hand_edits.ts";
import * as compat from "thug2-thugpro-compat/profile.ts";
import * as thugproGoals from "thug2-thugpro-compat/thugpro_goals.ts";
import * as thugproKills from "thug2-thugpro-compat/thugpro_kills.ts";
import * as collfix from "./collfix.ts";
import * as gameFlowStart from "./game_flow_start.ts";
import { installPath } from "./install_path.ts";
import * as soundClash from "./sound_clash.ts";
import * as thps3 from "./thps3.ts";
import * as thps3Cameras from "./thps3_cameras.ts";
import * as thps3Career from "./thps3_career.ts";
import * as careerScripts from "./thps3_career_scripts.ts";
import * as thps3Links from "./thps3_links.ts";
import * as thps3Menus from "./thps3_menus.ts";
import * as thps3Movies from "./thps3_movies.ts";
import * as thps3Music from "./thps3_music.ts";
import * as thps3Particles from "./thps3_particles.ts";
import { Thps3Peds } from "./thps3_peds.ts";
import * as thps3Prefixes from "./thps3_prefixes.ts";
import { ROTATION_REWRITES } from "./thps3_rotation.ts";
import * as thps3Save from "./thps3_save.ts";
import * as thps3Sounds from "./thps3_sounds.ts";
import * as thps3Vehicles from "./thps3_vehicles.ts";
import * as thugproNew from "./thugpro_new.ts";

export { mipDown, trisToStrip }; // (level_port since the split)

export const STAGING = "thug2-decomp-thps3";

// The THPS3 levels: folder under Data\Levels, sign text, real-world place, THUG2 sign texture to use as an icon
// (the level select's own table in thug2-content-pipeline/menu_level/level_select.ts takes precedence), level select number (each its
// own; no career records - the info panel skips them), converted by default.
export type LevelRow = [string, string, string, string, number, boolean];
export const LEVELS: readonly LevelRow[] = [
    ["Foun", "FOUNDRY", "Foundry (no city named)", "sign_philly", 60, true],
    ["Can", "CANADA", "British Columbia, Canada", "sign_canada", 61, true],
    ["Rio", "RIO", "Rio de Janeiro, Brazil", "sign_barcelona", 62, true],
    ["Sub", "SUBURBIA", "Suburbia, USA", "sign_neworleans", 63, true],
    ["Ap", "AIRPORT", "Airport", "sign_airport", 64, true],
    ["SI", "SKATER ISLAND", "Skater Island (no place named)", "sign_australia", 65, true],
    ["LA", "LOS ANGELES", "Los Angeles, USA", "sign_la", 66, true],
    ["Tok", "TOKYO", "Tokyo, Japan", "sign_airport", 67, true],
    ["Shp", "CRUISE SHIP", "Cruise ship", "sign_jam", 68, true],
    ["Ware", "WAREHOUSE", "Warehouse, Woodland Hills, California", "sign_training", 69, true],
    ["Burn", "BURNSIDE", "Burnside, Portland, Oregon", "sign_skatopia", 70, true],
    ["Ros", "ROSWELL", "Roswell, New Mexico", "sign_airport", 71, true],
    ["Tut", "TUTORIALS", "Tutorials (no place)", "sign_training", 72, true],
    ["SkateShop", "SKATE SHOP", "THPS3's skate shop (no place)", "sign_training", 73, true],
    ["Sk3Ed_Bch", "PARK BEACH", "Park editor: beach", "sign_training", 74, false],
    ["Sk3Ed_Indr", "PARK INDOOR", "Park editor: indoor", "sign_training", 75, false],
    ["Sk3Ed_Schl", "PARK SCHOOL", "Park editor: school", "sign_training", 76, false],
];

type Names = Map<number, string>;

// --- level names ---------------------------------------------------------------------------------------------------

// A level's name in THUG2 (its folder under levels\, its files, Load_<name>, Level_<name>, <name>_NodeArray). Online
// a level is known only by its load script's checksum (change level 0x46, start info 0x33): THPS3's network levels keep THPS3's own names (levels.qb's master_level_list: Load_Foun -> "foun"),
// the names THUGPRO's ports of them use too, so the same level loads on both sides. A checksum is case-blind
// (Load_Foun = load_foun); the folders are written in lower case. Kept as thps3_<folder>:
// - the levels THPS3 doesn't offer in network games (no regular_level in its master_level_list: the tutorials, the
//   skate shop; the park editor's sets have no entry) - nothing to agree on, and "skateshop" is a level of the other
//   ported games too;
// - a name THUG2 already has (its own Load_<name> / Level_<name> in Levels.qb: Load_AP, Load_LA - THUG2's classic
//   Airport and Los Angeles, THPS3's levels remade, which THUGPRO plays for those two and for Canada).
// `legacy`: every level thps3_<folder>, as before 2026-10-20 (--legacy-names).
// (round T3CAS5) The career translation's part for THPS3's secrets (translated apart: careerScripts.SECRETS_SCRIPT).
const SECRETS_PART = "career secrets";

// (round T3CAS5) The career copy's renames of THPS3's level unlock flags: a career level's unlock_flag
// (LEVEL_UNLOCKED_WAREHOUSE...) is its open flag in the career (core's career_save.openFlag - what the level list tests,
// as the save import maps it: thps3_save.ts), so THPS3's own scripts that set it - UnlockNormalLvl, the secrets'
// UnlockSecretLvl - open the converted level. `nameOf`: a level's THUG2 name from its THPS3 load script (null: not a
// level this converter makes).
export function careerFlagRenames(
    career: thps3Career.Career,
    nameOf: (loadScript: string) => string | null,
): Record<string, string> {
    const out: Record<string, string> = {};
    for (const l of career.levels) {
        if (l.unlockFlag === null) continue;
        const name = nameOf(l.loadScript);
        if (name !== null) out[l.unlockFlag] = careerSave.openFlag(name);
    }
    return out;
}

// (round T3CHEATS4) A level's lock in THPS3's own level select, for the manifest's `source_lock` (the front end's level
// select with respect_locks=1 - thug2-content-pipeline level_select.ts, the engine's new_frontend_data.cpp): THPS3's
// levelmenu.qb add_level_menu_item outside a career lists a master_level_list entry with an unlock_flag open when its
// flag is set for the current skater or any other (CheckForAnyPro_Unlock: GetGlobalFlag ... AnyPro); while it isn't, a
// secret_level is not listed, a special_flag level is listed (locked) only once its special_flag is set, any other is
// listed locked (static). The flag is the career's - THPS3's scripts set it in the career (UnlockNormalLvl,
// UnlockSecretLvl, the cheats), so the lock is the ported career's flag of that name (`renames`: a career level's
// unlock flag is its open flag there - careerFlagRenames). Null: no unlock_flag - always open.
export interface SourceLock {
    career: string;
    flag: string;
    special_flag?: string;
    secret?: true;
}
export function sourceLock(
    entry: Struct | null,
    names: ReadonlyMap<number, string>,
    renames: Readonly<Record<string, string>>,
): SourceLock | null {
    const flag = entry?.get("unlock_flag");
    if (!(flag instanceof Name)) return null;
    const flagName = names.get(flag.value);
    if (flagName === undefined) exitWith(`levels.qb: master_level_list's unlock_flag #${flag.value} has no name`);
    const lock: SourceLock = { career: "thps3", flag: renames[flagName] ?? flagName };
    const special = entry?.get("special_flag");
    if (special instanceof Name) {
        const specialName = names.get(special.value);
        if (specialName === undefined) exitWith(`levels.qb: a special_flag #${special.value} has no name`);
        lock.special_flag = renames[specialName] ?? specialName;
    }
    if (entry?.hasFlag("secret_level")) lock.secret = true;
    return lock;
}

export function legacyName(base: string): string {
    return `thps3_${base.toLowerCase()}`;
}

// The checksums of THUG2's own level scripts and structures (its Levels.qb's scripts and globals: Load_AP,
// Level_AP...), from the THUG2 install's Data\pre\qb_scripts.prx.
export function thug2LevelNames(thug2: string): Set<number> {
    const archive = installPath(thug2, "Data", "pre", "qb_scripts.prx");
    const data = archiveExists(archive) ? prx.find(archive, "scripts\\game\\levels.qb") : null;
    if (data === null) exitWith(`${archive}: no scripts\\game\\levels.qb (THUG2's own level names are needed)`);
    const q = new qb.QbFile(data, "Levels.qb", true);
    return new Set([...q.scripts.keys(), ...q.globals.map(([k]) => k.value)]);
}

// THPS3's master_level_list entries (levels.qb) by their load script's checksum.
export function masterLevels(levelsQ: QbFile): Map<number, Struct> {
    const master = new Map<number, Struct>();
    const list = levelsQ.get("master_level_list");
    for (const value of Array.isArray(list) ? list : []) {
        if (value instanceof Struct) {
            const load = value.get("load_script");
            if (load instanceof Name) master.set(load.value, value);
        }
    }
    return master;
}

export function levelName(base: string, entry: Struct | null, thug2Names: ReadonlySet<number>, legacy = false): string {
    const bare = base.toLowerCase();
    if (legacy || entry === null || !entry.hasFlag("regular_level")) return legacyName(base);
    if (thug2Names.has(qb.checksum(`Load_${bare}`)) || thug2Names.has(qb.checksum(`Level_${bare}`)))
        return legacyName(base);
    return bare;
}

// Every LEVELS row's name ({folder in lower case: name}), from THPS3's levels.qb and THUG2's Levels.qb.
export function levelNames(thps3Dir: string, thug2: string, legacy = false): Map<string, string> {
    const levelsQ = new qb.QbFile(
        read(installPath(resolveInstall(thps3Dir, "thps3"), "Data", "Scripts", "levels.qb")),
        "levels.qb",
    );
    const master = masterLevels(levelsQ);
    const thug2Names = thug2LevelNames(thug2);
    return new Map(
        LEVELS.map(([base]) => [
            base.toLowerCase(),
            levelName(base, master.get(qb.checksum(`Load_${base}`)) ?? null, thug2Names, legacy),
        ]),
    );
}

// --- files ---------------------------------------------------------------------------------------------------------

export function findFolder(levelsDir: string, name: string): string | null {
    for (const entry of fs.readdirSync(levelsDir)) {
        if (entry.toLowerCase() === name.toLowerCase()) return path.join(levelsDir, entry);
    }
    return null;
}

export function levelFiles(folder: string, base: string): Map<string, string> {
    // <base>.bsp / .dff / .tdx / .qb, any case.
    const found = new Map<string, string>();
    for (const entry of fs.readdirSync(folder)) {
        if (entry.startsWith(".")) continue; // (glob's "*" skips them)
        const name = entry.toLowerCase();
        for (const kind of ["bsp", "dff", "tdx", "qb"]) {
            if (name === `${base}.${kind}`.toLowerCase()) found.set(kind, path.join(folder, entry));
        }
    }
    return found;
}

const read = (file: string): Buffer => fs.readFileSync(file);

// --- materials and textures ----------------------------------------------------------------------------------------

const invisible = (m: thps3.RwMaterial): boolean => m.ns !== null && (m.ns.flags & thps3.MAT_INVISIBLE) !== 0;

export function drawnSectors(world: thps3.World): Set<number> {
    // The atomic sectors the scene will have a sector for (sceneSectors: at least one triangle of a material that
    // isn't invisible) - the others are collision-only.
    const out = new Set<number>();
    for (const sec of world.sectors) {
        for (const [material] of sec.triangles) {
            const m = world.materials[material + sec.materialBase];
            if (m === undefined) throw new RangeError("list index out of range");
            if (!invisible(m)) {
                out.add(sec.checksum);
                break;
            }
        }
    }
    return out;
}

export function usableNormals(sec: thps3.Sector): number[][] | null {
    // The sector's normals, or null: THPS3's PC files leave them (near) zero on almost every sector (Foundry: 533 of
    // 534) - lit by zero normals in THUG2, a sector drew black (Foundry's halfpipe). Without normals THUG2 draws a
    // sector by its vertex colours (THPS3's prelighting), as the rest of the level.
    const normals = sec.normals;
    if (!normals?.length || normals.some((n) => n[0]! * n[0]! + n[1]! * n[1]! + n[2]! * n[2]! < 0.25)) return null;
    return normals;
}

// THPS3's own blend codes (round LEFTOUT34B): THPS3.exe sets a material pass's blend by the low byte of its blend word
// (0x004F4420, a switch on 0..16 - D3D's BLENDOP / SRCBLEND / DESTBLEND), before the PS2 reading below applies. The
// codes whose D3D blend is one of THUG2's modes: 0 ONE / ZERO (opaque), 3 SRCALPHA / INVSRCALPHA with a fixed alpha
// (without one: as 4), 4 ONE / INVSRCALPHA (the texture's alpha over the destination: Canada's clouds, snowballs,
// Sub's candelabra - read as the PS2's (Cs - Cd) * As + Cs, they were drawn opaque, hard-edged), 6 REVSUBTRACT SRCALPHA /
// ONE (Cd - Cs As), 7 and 12 SRCALPHA / INVSRCALPHA (12 with the fixed alpha 0x1E, 0x23 or 0x50: SRCALPHA / SRCALPHA), 9 SRCALPHA / ONE (Cs As + Cd), 13 ZERO / SRCALPHA (Cd As). The
// others (1 INVSRCALPHA / SRCALPHA, 2 INVSRCALPHA / ZERO, 5 and 14 nothing drawn, 8 SUBTRACT ZERO / INVSRCALPHA, 10
// DESTCOLOR / SRCALPHA, 11, 15, 16) have no THUG2 mode - and codes above 16 THPS3.exe leaves to the state before:
// both read as the PS2's register.
const PC_BLENDS: ReadonlyMap<number, (fixedAlpha: number) => [number, boolean] | null> = new Map<
    number,
    (fixedAlpha: number) => [number, boolean] | null
>([
    [0, () => [0, false]],
    [3, () => [5, false]],
    [4, () => [5, false]],
    [6, () => [3, false]],
    [7, () => [5, false]],
    [9, () => [1, false]],
    [12, (f) => ([0x50, 0x23, 0x1e].includes(f) ? null : [5, false])],
    [13, () => [7, false]],
]);

export function blendMode(code: number, fixedAlpha = 0): [number, boolean] {
    const pc = PC_BLENDS.get(code & 0xff)?.(fixedAlpha);
    if (pc) return pc;
    // THPS3's blend: the PS2's alpha register, (A - B) * C + D, two bits each from the bottom (A, B, D: 0 source
    // colour, 1 destination colour, 2 zero; C: 0 source alpha, 1 destination alpha, 2 the fixed alpha) - the
    // formulas THUG2's blend modes are named after: [mode, uses the fixed alpha].
    const a = code & 3;
    const b = (code >> 2) & 3;
    const c = (code >> 4) & 3;
    const d = (code >> 6) & 3;
    const fixed = c === 2;
    const abd = `${a}${b}${d}`;
    if (a === b) return d === 0 ? [0, false] : [5, false]; // just D: source (opaque) - or the rare others as blend
    if (abd === "011") return [fixed ? 6 : 5, fixed]; // blend
    if (abd === "021") return [fixed ? 2 : 1, fixed]; // add
    if (abd === "020") {
        // Cs * C with nothing of the destination: THPS3 uses it for its reflection / light overlays
        // (Foun_CG_QP_Reflect_01 on the quarter / half pipes, Lamp_02_reflect, the vats' ripples) - as opaque (the
        // fallback below) a dark gradient covered Foundry's halfpipe black. Added, as the overlays look.
        return [fixed ? 2 : 1, fixed];
    }
    if (abd === "201") return [fixed ? 4 : 3, fixed]; // subtract
    if (abd === "122") return [fixed ? 8 : 7, fixed]; // modulate
    if (abd === "121") return [fixed ? 10 : 9, fixed]; // brighten
    return d === 0 ? [0, false] : [5, false];
}

export function textureChecksum(name: string): number {
    return name ? qb.checksum(name) : 0;
}

// (round T3CAS4) A skin's texture (the skater's Create-a-Skater parts, the peds) under the key THUG2's skins keep theirs:
// a script replaces a skin's texture by its name (ReplaceSkinTexture in THPS3, a part's replace= / with= in THUG2), and
// THUG2 finds it in the model's dictionary as the CRC of the name's .png times one of 2, 3, 4, 6, 12, 8, 24
// (TextureSet::find_texture, 0x0049F660 - the multipliers at 0x0067E520; THUG2's own skins' textures carry 12 or 24:
// models\skater_male\shirt_tshirt's CS_NSN_TShirt01 is 12 x its _auto32m0 name's, Hair_M_W_Afro's 24 x its own). Under
// the name's CRC alone (what a world's textures keep) no replacement ever found one - Tony Hawk's shirt, shorts, shoes
// and board and every swapped option stayed the base model's. The materials name the texture by the same key.
export const SKIN_TEXTURE_MULTIPLIER = 24;
export function skinTextureChecksum(name: string): number {
    if (!name) return 0;
    return Math.imul(SKIN_TEXTURE_MULTIPLIER, qb.checksum(/\.png$/i.test(name) ? name : `${name}.png`)) >>> 0;
}

export function address(mode: number): number {
    // RenderWare's addressing (1 wrap, 2 mirror, 3 clamp, 4 border) as THUG2's (0 wrap, 1 clamp).
    return mode === 3 || mode === 4 ? 1 : 0;
}

// (round T3LOOK) A THPS3 uv wibble in THUG2's terms. THPS3's eight floats (thps3.ts readNeversoftMaterial) are u / v
// velocity, amplitude, phase, frequency - its wibble (THPS3.exe 0x004FEC00, the material's pass +0x30..+0x4C): an axis'
// offset = velocity x t + amplitude x sin((phase + t) x 360 x frequency degrees), t in seconds (the game clock's
// milliseconds x 0.001): a frequency in cycles a second, a phase in seconds. THUG2's (UvOscillator, surface_material.h:
// velocity, frequency, amplitude, phase; render_pc wibble_offset) = velocity x t + amplitude x sin(frequency x t + phase)
// in radians. Read as THUG2's, THPS3's amplitudes were taken as frequencies and its frequencies as phases: every
// swaying wibble (Airport's palms, Los Angeles' water, the skate shop's TV interference...) stood still, its amplitude
// read as 0.
export function thug2UvWibble(w: readonly number[]): number[] {
    const [uVel, vVel, uAmp, vAmp, uPhase, vPhase, uFreq, vFreq] = w as [
        number,
        number,
        number,
        number,
        number,
        number,
        number,
        number,
    ];
    const turn = 2 * Math.PI;
    return [uVel, vVel, turn * uFreq, turn * vFreq, uAmp, vAmp, turn * uFreq * uPhase, turn * vFreq * vPhase];
}

const DEFAULT_NS: thps3.NsMaterial = {
    id: 0,
    passCount: 0,
    flags: 0,
    terrain: 0,
    colors: [[128, 128, 128, 255]],
    blend: 0,
    fixedAlpha: 0,
    texture: null,
    uvFlags: 0,
};

export function toThug2Material(
    checksum: number,
    m: thps3.RwMaterial,
    textures: ReadonlySet<number>,
    atomic = false,
    key: (name: string) => number = textureChecksum,
): thug2Scene.Material {
    // A THPS3 material (thps3.readMaterial) as THUG2's: one pass.
    // (round T3CAS3) `atomic`: a material of a clump's atomic (a skin - the skater's CAS parts, the peds -, a vehicle, a
    // goal model, a level's game object), not of the world's sectors. The material flags MAT_TRANSPARENT and MAT_DECAL
    // are the world sectors' own: THPS3's sector instance callback (THPS3.exe 0x004F4B00, installed by 0x004F49D0 as the
    // RW world-sector pipeline's) files each sector mesh by its material, and the world's draw (0x004F9AA0 ->
    // 0x004F4840) draws the materials without 0x08 first, then those with it, z-write off for a 0x10 one. Atomics don't
    // go through those lists (RenderWare's atomic pipeline draws them, depth written), so an atomic's pass is
    // transparent by its blend alone and never a decal - Hawk's face (CS_NH_hawk_face: flags 0x18, blend 0, opaque
    // texels) was drawn with the transparent meshes without depth.
    const ns0 = m.ns ?? DEFAULT_NS;
    const ns = atomic ? { ...ns0, flags: ns0.flags & ~(thps3.MAT_TRANSPARENT | thps3.MAT_DECAL) } : ns0;
    const texInfo = ns.texture ?? m.texture;
    let texture = texInfo ? key(texInfo.name) : 0;
    if (texture && !textures.has(texture)) texture = 0;
    const [mode] = blendMode(ns.blend, ns.fixedAlpha & 0xff);
    let flags = thug2Scene.PASS_SMOOTH;
    if (texture) flags |= thug2Scene.PASS_TEXTURED;
    if (mode === 0) flags |= thug2Scene.PASS_IGNORE_VERTEX_ALPHA;
    else flags |= thug2Scene.PASS_TRANSPARENT;
    if (ns.flags & thps3.MAT_DECAL) flags |= thug2Scene.PASS_DECAL;
    const [r, g, b] = ns.colors[0]! as [number, number, number, number];
    const neutral = [r, g, b].every((x) => 0x7e <= x && x <= 0x81);
    const p: thug2Scene.Pass = {
        texture,
        flags,
        blendMode: mode,
        fixedAlpha: ns.fixedAlpha & 0xff,
        uAddress: texInfo ? address(texInfo.uAddress) : 0,
        vAddress: texInfo ? address(texInfo.vAddress) : 0,
        envmapTiling: [3.0, 3.0],
        filtering: 0x10004,
        mip: [1, 4, -8.0, -8.0],
        hasColor: neutral ? 0 : 1,
        color: neutral ? [0.5, 0.5, 0.5] : [r / 256.0, g / 256.0, b / 256.0],
    };
    // An environment-mapped pass (uv flag 0x80: Foundry's quarter pipe / lamp / cannister / window reflections, the
    // *_reflect textures - the only ones with it) as THUG2's: its uvs from the view (THUG2's own env passes: tiling 3 x 3,
    // no uv wibble). THPS3 gives them the uv wibble flag too, with "1 0 1 1 0 0 1 1" (or "2 0 0 ..."): taken as a uv
    // scroll of a texture a second over the mesh's own uvs, the reflections crawled over the ramps all the time - the
    // shimmer. Not a wibble here (THUG2's renderer passes over the wibble of an env pass
    // anyway - 0x004D1F00 - unless env mapping is off).
    // (Python's any(): NaN is true, 0.0 and -0.0 false)
    // (round T3LOOK) A uv wibble only on a world's material: THPS3 moves the uvs only when it instances a world sector -
    // 0x00401090, for each mesh of each sector (0x004010F0), gives the sector pipeline's node
    // nodeD3D8WorldSectorAllInOne.csl the instance callback 0x004011C0 when the mesh's material has a wibble (flags
    // 0x20 / 0x40), and that callback alone runs the wibble (0x004FED60 -> 0x004FEC00); no atomic pipeline does (the
    // skins, the levels' objects). The 28 Create-a-Skater part materials with the flag (skater_f's clothes and hair,
    // skater_m's pant_cargoshorts - Tony Hawk's shorts) hold "1 1 1 1 25 0 1 1" (as 51 parts' materials without
    // the flag do): drawn with them, the texture slid over the shorts all the time.
    if (ns.uvFlags & thps3.UV_ENVIRONMENT) {
        p.flags |= thug2Scene.PASS_ENVIRONMENT;
    } else if (!atomic && ns.uvFlags & thps3.UV_WIBBLE && ns.uvWibble?.some((x) => x !== 0)) {
        p.flags |= thug2Scene.PASS_UV_WIBBLE;
        p.uvWibble = thug2UvWibble(ns.uvWibble!);
    }
    const transparent = mode !== 0 || (ns.flags & (thps3.MAT_TRANSPARENT | thps3.MAT_DECAL)) !== 0;
    return {
        checksum,
        nameChecksum: checksum,
        alphaCutoff: 1,
        sorted: 0,
        drawOrder: transparent ? 1500.0 : 0.0,
        singleSided: 0,
        noBackfaceCulling: 0,
        zBias: 0,
        grassify: 0,
        specularPower: 0.0,
        passes: [p],
    };
}

export function convertTextures(
    tdx: readonly thps3.TdxTexture[],
    mips = true,
    key: (name: string) => number = textureChecksum,
): tex.TexFile {
    // THPS3's 32-bit textures (BGRA, as Direct3D's A8R8G8B8) in THUG2's dictionary, checksum = the name's; mip levels
    // made down to the level whose shorter side is 4, as THUG2's own (THPS3's have one level: without them distant
    // textures shimmer; a chain stopped early - it was 4 levels, down to 8 x 8 - still does on tiled floors and ramps).
    const out: tex.Texture[] = [];
    const seen = new Set<number>();
    for (const t of tdx) {
        const checksum = key(t.name);
        if (seen.has(checksum)) continue;
        seen.add(checksum);
        const first = t.levels[0];
        if (first === undefined) throw new RangeError("list index out of range");
        const levels = [first];
        let w = t.width;
        let h = t.height;
        while (mips && Math.min(w, h) > 4) {
            levels.push(mipDown(levels[levels.length - 1]!, w, h));
            w = Math.max(1, Math.floor(w / 2));
            h = Math.max(1, Math.floor(h / 2));
        }
        out.push({
            checksum,
            width: t.width,
            height: t.height,
            texelDepth: 32,
            paletteDepth: 32,
            dxt: 0,
            palette: Buffer.alloc(0),
            levels,
        });
    }
    return { version: 1, textures: out };
}

// A THPS3 pick-up model (Data\Models\<model>: the letters, the secret tape) as a THUG2 model of the career's nodes,
// models\THPS3_Goals\<model>\<model>.mdl.xbx / .tex.xbx: the clump as one sector in its own space (movingSector, as
// the LevelObjects' sectors), its textures; no collision (a pick-up is picked up by its radius, not touched).
export function writeGoalModel(port: Port, model: string, out: string, mips: boolean): string {
    const found = port.model(model);
    if (found === null) throw new FormatError(`THPS3's DataModels\${model} not found`);
    const [clump, tdx] = found;
    const stem = model.toLowerCase();
    const moved = movingSector(clump, `thps3_goal_${stem}`, 0);
    if (moved === null) throw new FormatError(`THPS3's ${model} model has no geometry`);
    const [sector, mats] = moved;
    const textures = convertTextures(tdx, mips);
    const known = new Set(textures.textures.map((t) => t.checksum));
    const raw = mats.map(([, m]) => m);
    const checksums = mats.map(([c]) => c);
    const materials = raw.map((m, i) => toThug2Material(checksums[i]!, m, known, true));
    const warnings: string[] = [];
    const sceneIn = { sectors: sceneSectors([sector], raw, checksums, new Set()) };
    const used = new Set(sceneIn.sectors.flatMap((s) => s.meshes.map((mesh) => mesh.material)));
    const scene = geometry.convertScene(
        sceneIn,
        warnings,
        materials.filter((m) => used.has(m.checksum)),
    );
    const dir = path.join(out, "models", thps3Career.GOAL_MODELS_FOLDER, stem);
    fs.mkdirSync(dir, { recursive: true });
    let data = thug2Scene.writeScene(scene);
    thug2Scene.readScene(data, stem);
    fs.writeFileSync(path.join(dir, `${stem}.mdl.xbx`), data);
    tex.checkLoadable(textures, stem);
    data = tex.writeTex(textures);
    tex.readTex(data, stem);
    fs.writeFileSync(path.join(dir, `${stem}.tex.xbx`), data);
    return (
        `career model ${thps3Career.goalModelPath(model)}: ${scene.sectors.length} sector(s), ` +
        `${textures.textures.length} texture(s)${warnings.length ? `; ${[...new Set(warnings)].join("; ")}` : ""}`
    );
}

// (round T3CARS) A THPS3 vehicle model (Data\Models\<model>) as a THUG2 car model on THPS3's car skeleton -
// models\thps3\<model>\thps3_<model>.mdl.xbx / .tex.xbx / .qb (thps3_vehicles.ts): one sector per bone, its
// atomics' geometry in the bone's space (the root's: the body; a wheel frame's: the wheel), the hierarchy putting the
// bones where THPS3's frames are; no collision (THPS3's vehicles have none: the skater meets its box). The .qb is the
// model's node array, empty (the node array component loads it).
export function writeVehicleModel(port: Port, model: string, out: string, ns: string, mips: boolean): string {
    const found = port.model(model);
    if (found === null) throw new FormatError(`THPS3's Data\\Models\\${model} not found`);
    const [clump, tdx] = found;
    const lower = model.toLowerCase();
    const stem = `${thps3Vehicles.STEM_PREFIX}${lower}`;
    const slots = thps3Vehicles.boneSlots(clump, model);
    const sectors: thps3.Sector[] = [];
    const bones: number[] = [];
    const mats: ObjectMaterial[] = [];
    for (const slot of [...new Set(slots.values())].sort((a, b) => a - b)) {
        const made = movingSector(clump, stem, mats.length, {
            only: (a) => slots.get(a.frame) === slot,
            checksum: qb.checksum(`${stem}_${thps3Vehicles.BONES[slot]!}`),
        });
        if (made === null) continue;
        sectors.push(made[0]);
        bones.push(slot);
        mats.push(...made[1]);
    }
    if (!sectors.length) throw new FormatError(`THPS3's ${model} model has no geometry`);
    const textures = convertTextures(tdx, mips);
    const known = new Set(textures.textures.map((t) => t.checksum));
    const raw = mats.map(([, m]) => m);
    const checksums = mats.map(([c]) => c);
    const materials = raw.map((m, i) => toThug2Material(checksums[i]!, m, known, true));
    const warnings: string[] = [];
    const sceneIn = { sectors: sceneSectors(sectors, raw, checksums, new Set()) };
    const used = new Set(sceneIn.sectors.flatMap((s) => s.meshes.map((mesh) => mesh.material)));
    const scene = geometry.convertScene(
        sceneIn,
        warnings,
        materials.filter((m) => used.has(m.checksum)),
    );
    const boneOf = new Map(sectors.map((s, i) => [s.checksum, bones[i]!]));
    for (const s of scene.sectors) s.bone = boneOf.get(s.checksum)!;
    scene.hierarchyCount = thps3Vehicles.BONES.length;
    scene.tail = thps3Vehicles.hierarchy(clump, slots);
    const dir = path.join(out, "models", thps3Vehicles.MODELS_FOLDER, lower);
    fs.mkdirSync(dir, { recursive: true });
    let data = thug2Scene.writeScene(scene);
    thug2Scene.readScene(data, stem);
    fs.writeFileSync(path.join(dir, `${stem}.mdl.xbx`), data);
    tex.checkLoadable(textures, stem);
    data = tex.writeTex(textures);
    tex.readTex(data, stem);
    fs.writeFileSync(path.join(dir, `${stem}.tex.xbx`), data);
    // The .qb THUG2 loads with every Vehicle's model (preload_node_model; its <stem>_NodeArray is the model's rails):
    // a THPS3 car has none, so the file defines no node array - an empty one would still take one of the node
    // manager's 20 node array slots (the level's, its sky's, ...), and Burnside's 24 car models ran past them.
    common.nsCompile(ns, "// (no nodes of its own)\n", path.join(dir, `${stem}.qb`));
    const wheels = [...slots.values()].filter((s) => s >= 2).length;
    return (
        `vehicle model ${thps3Vehicles.thug2Model(model)}: ${scene.sectors.length} sector(s), ${wheels} wheel bone(s), ` +
        `${textures.textures.length} texture(s)${warnings.length ? `; ${[...new Set(warnings)].join("; ")}` : ""}`
    );
}

// --- scene and collision -------------------------------------------------------------------------------------------

export const SECTOR_FLAGS = (0x80002000 | thug2Scene.SEC_TEXCOORDS | thug2Scene.SEC_COLORS) >>> 0; // (as thug2-thps4-level-converter/thps4_levels' sectors)

export function sceneSectors(
    sectors: readonly thps3.Sector[],
    materials: readonly thps3.RwMaterial[],
    checksums: readonly number[],
    skip: ReadonlySet<number>,
): geometry.SourceSector[] {
    // THPS3's atomic sectors as the shared scene converter takes them (thug2-level-converter-core/level_port/geometry.convertScene):
    // per material a strip (the bin mesh's, or its triangle list joined), invisible materials left out, colours
    // made THUG2's (BGRA, 128 = full).
    const out: geometry.SourceSector[] = [];
    for (const sec of sectors) {
        if (skip.has(sec.checksum)) continue;
        const meshes: geometry.SourceSector["meshes"] = [];
        const byMaterial = new Map<number, number[][]>();
        for (const [material, a, b, c] of sec.triangles) {
            const key = material + sec.materialBase;
            let list = byMaterial.get(key);
            if (list === undefined) {
                list = [];
                byMaterial.set(key, list);
            }
            list.push([a, b, c]);
        }
        const bm = sec.binmesh;
        let parts: [number, number[]][];
        if (bm?.strips) {
            parts = bm.meshes.map((mesh) => [mesh.material, [...mesh.indices]]);
        } else {
            parts = [...byMaterial.entries()]
                .sort((x, y) => x[0] - y[0])
                .map(([material, tris]) => [material, trisToStrip(tris)]);
        }
        for (const [material, strip] of parts) {
            const m = materials[material];
            if (m === undefined) throw new RangeError("list index out of range");
            if (invisible(m)) continue;
            if (strip.length < 3) continue;
            meshes.push({ flags: 0, material: checksums[material]!, strip });
        }
        if (!meshes.length) continue;
        const positions = sec.positions;
        const colors = sec.colors?.length ? sec.colors : positions.map(() => [255, 255, 255, 255]);
        const normals = usableNormals(sec);
        const flags = (SECTOR_FLAGS | (normals ? thug2Scene.SEC_NORMALS : 0)) >>> 0;
        const [lo, hi, center, radius] = geometry.bounds(positions);
        const uvs = sec.uvs.map((uv) => uv.slice(0, 2));
        const s: geometry.SourceSector = {
            checksum: sec.checksum,
            bone: -1,
            flags,
            bbox: [...lo, ...hi],
            sphere: [center[0]!, center[1]!, center[2]!, radius],
            positions,
            colors: colors.map(([r, g, b, a]) => [b! >> 1, g! >> 1, r! >> 1, a! >> 1]),
            // (the first uv set only: THPS3's second one is never written - uninitialised memory, NaNs)
            uvSets: 1,
            uvs: uvs.length ? uvs : positions.map(() => [0.0, 0.0]),
            meshes,
        };
        if (normals) s.normals = normals;
        out.push(s);
    }
    return out;
}

type Transform = (p: readonly number[]) => number[];

export function frameTransform(frames: readonly thps3.Frame[], index: number): Transform {
    // A clump frame's matrix with its parents' as (rotation rows right / up / at, position): a point p maps to
    // p.x * right + p.y * up + p.z * at + position.
    const apply = (frame: thps3.Frame, p: readonly number[]): number[] => {
        const r = frame.rotation;
        return [0, 1, 2].map((k) => p[0]! * r[k]! + p[1]! * r[3 + k]! + p[2]! * r[6 + k]! + frame.position[k]!);
    };
    const chain: thps3.Frame[] = [];
    let i = index;
    while (i >= 0 && i < frames.length && chain.length <= frames.length) {
        chain.push(frames[i]!);
        i = frames[i]!.parent;
    }
    return (point) => {
        let p = [...point];
        for (const frame of chain) p = apply(frame, p);
        return p;
    };
}

// [checksum, THPS3 material] of the game objects' geometry.
export type ObjectMaterial = [number, thps3.RwMaterial];

export function movingSector(
    clump: thps3.Clump,
    level: string,
    firstMaterial: number,
    // (round T3CARS: a vehicle model's bone - thps3_vehicles.ts) only the atomics `only` takes, their geometry as it
    // is (in its frame's space: the bone's), the sector named `checksum`
    bone?: { only: (atomic: thps3.Atomic) => boolean; checksum: number },
): [thps3.Sector, ObjectMaterial[]] | null {
    // A game object's clump as one sector in the object's own space (THUG2's LevelObject: the model component clones
    // the sector of the node's name and draws it at the object's position and orientation - THUG2's own LevelObject
    // sectors are centred on their origin), its atomics' geometry through their frames (a Z-up model turned Y-up:
    // (x, z, -y)) put together. Returns [sector as thps3.readBsp makes them, materials as objectSectors's] or null.
    const positions: number[][] = [];
    const colors: number[][] = [];
    const uvs: number[][] = [];
    const triangles: thps3.Triangle[] = [];
    const strips: thps3.BinMesh["meshes"] = [];
    const materials: ObjectMaterial[] = [];
    let allStrips = true;
    clump.atomics.forEach((atomic, n) => {
        if (!(atomic.geometry >= 0 && atomic.geometry < clump.geometries.length)) return;
        if (bone !== undefined && !bone.only(atomic)) return;
        const g = clump.geometries[atomic.geometry]!;
        if (!g.positions.length || !g.triangles.length) return;
        const toObject =
            bone !== undefined ? (p: readonly number[]) => [...p] : frameTransform(clump.frames, atomic.frame);
        const baseVertex = positions.length;
        const base = firstMaterial + materials.length;
        g.materials.forEach((m, i) => {
            materials.push([qb.checksum(`${level}_object_${hex8(clump.checksum)}_${n}_${i}`), m]);
        });
        for (const p of g.positions) positions.push(toObject(p));
        colors.push(...(g.colors.length ? g.colors : g.positions.map(() => [255, 255, 255, 255])));
        uvs.push(...(g.uvs.length ? g.uvs : g.positions.map(() => [0.0, 0.0])));
        for (const [m, a, b, c] of g.triangles)
            triangles.push([base + m, a + baseVertex, b + baseVertex, c + baseVertex]);
        if (g.binmesh?.strips) {
            for (const mesh of g.binmesh.meshes) {
                strips.push({ material: base + mesh.material, indices: mesh.indices.map((v) => v + baseVertex) });
            }
        } else {
            allStrips = false;
        }
    });
    if (!triangles.length) return null;
    const sec: thps3.Sector = {
        checksum: bone?.checksum ?? clump.checksum,
        materialBase: 0,
        positions,
        colors,
        uvs: uvs.map((uv) => uv.slice(0, 2)),
        uvSets: 1,
        triangles,
        binmesh: null,
    };
    if (allStrips && strips.length) sec.binmesh = { strips: true, meshes: strips };
    return [sec, materials];
}

export function objectSectors(
    clumps: readonly thps3.Clump[],
    nodeArray: QbValue | undefined,
    names: ReadonlyMap<number, string>,
    level: string,
    firstMaterial: number,
    moving: ReadonlySet<number> = new Set(),
): [thps3.Sector[], ObjectMaterial[]] {
    // The game objects there at the start (CreatedAtStart GameObjects / BouncyObjects without a model= of their own:
    // Foundry's fans, Tokyo's lamps, Skater Island's cannons...) as static scene sectors, no collision: each clump's
    // geometry through its frames (a Z-up model turned Y-up: (x, z, -y)), turned by the node's heading and moved to
    // its Position (z negated, as the world's geometry). The clumps of the nodes in `moving` (THUG2 LevelObjects:
    // moved by their scripts) are one sector each in their own space instead (movingSector), there at the start or
    // not. Returns [sectors as thps3.readBsp makes them, their materials as [checksum, THPS3 material], numbered from
    // firstMaterial].
    const byName = new Map<number, Struct>();
    if (!Array.isArray(nodeArray)) throw new TypeError("NodeArray is not a list");
    for (const node of nodeArray) {
        if (node instanceof Struct) {
            const name = node.get("Name");
            if (name instanceof Name) byName.set(name.value, node);
        }
    }
    const sectors: thps3.Sector[] = [];
    const materials: ObjectMaterial[] = [];
    for (const clump of clumps) {
        if (moving.has(clump.checksum)) {
            const made = movingSector(clump, level, firstMaterial + materials.length);
            if (made) {
                sectors.push(made[0]);
                materials.push(...made[1]);
            }
            continue;
        }
        const node = byName.get(clump.checksum);
        if (
            node === undefined ||
            !node.hasFlag("CreatedAtStart") ||
            node.get("model") !== undefined ||
            !["gameobject", "bouncyobject"].includes(nodes.classOf(node, names))
        ) {
            continue;
        }
        const position = node.get("Position");
        const angles = node.get("Angles");
        if (!(position instanceof Vector && position.kind === "vector")) continue;
        const [px, py, pz] = position.values as [number, number, number];
        const heading = angles instanceof Vector && angles.kind === "vector" ? angles.values[1]! : 0.0;
        const cos = Math.cos(heading);
        const sin = Math.sin(heading);
        clump.atomics.forEach((atomic, n) => {
            if (!(atomic.geometry >= 0 && atomic.geometry < clump.geometries.length)) return;
            const g = clump.geometries[atomic.geometry]!;
            if (!g.positions.length || !g.triangles.length) return;
            const toObject = frameTransform(clump.frames, atomic.frame);
            const positions = g.positions.map((p) => {
                const [x, y, z] = toObject(p) as [number, number, number];
                return [x * cos + z * sin + px, y + py, -x * sin + z * cos - pz];
            });
            const base = firstMaterial + materials.length;
            g.materials.forEach((m, i) => {
                materials.push([qb.checksum(`${level}_object_${hex8(clump.checksum)}_${n}_${i}`), m]);
            });
            const sec: thps3.Sector = {
                checksum: qb.checksum(`${level}_object_${hex8(clump.checksum)}_${n}`),
                materialBase: 0,
                positions,
                colors: g.colors.length ? g.colors : null,
                uvs: g.uvs,
                uvSets: g.uvSets,
                triangles: g.triangles.map(([m, a, b, c]) => [base + m, a, b, c]),
                binmesh: null,
            };
            if (g.binmesh?.strips) {
                sec.binmesh = {
                    strips: true,
                    meshes: g.binmesh.meshes.map((mesh) => ({ material: base + mesh.material, indices: mesh.indices })),
                };
            }
            sectors.push(sec);
        });
    }
    return [sectors, materials];
}

// THPS3's face flags have THUG2's meanings up to 0x1000 but 0x80, which means the reverse (as THPS4's): THPS3 sets it
// where the camera collides - the solid world, 225,343 of its levels' 577,634 faces (buildings, floors, walls, ramps),
// not props, decals, triggers or non-collidable faces - while THUG2's 0x80 is "the camera passes through" (its camera
// feelers 0x004E4425 / 0x004FB380 ignore 0x90; its own levels set it on lamps, poles, trees, fences, triggers):
// inverted. 0x2000 / 0x4000 / 0x8000 are on a few hundred of THPS3's 580,016 faces
// each, with every other bit about half the time (stray values; THPS3 has no tagging): dropped - THUG2's 0x2000 is
// "not taggable", 0x4000 / 0x8000 do nothing in THUG2 (the graffiti feelers ignore 0x3000 at 0x0051DF71 / 0x0051E74B;
// no code tests 0x4000 / 0x8000 of a face).
export const FACE_CAMERA = 0x0080;
export const FACE_KEEP = 0x1fff;

export function faceFlags(flags: number): number {
    return (flags ^ FACE_CAMERA) & FACE_KEEP;
}

// TP-60: THUGPRO's THPS3 collision file (thug2-thugpro-compat/thugpro/thps3_levels.json `collision_format`, measured
// on all 9 shared levels): exact float vertices and large faces only (no fixed-point grid, no small faces), and its own
// translation of the face flags - each THPS3 flag bit makes the bits listed (`bits`: THPS3's 0x2 -> THUG2's 0x6,
// its 0x10 non-collidable -> 0x2550: no shadow, not taggable, a trigger), every other bit (the camera's 0x80, the
// shadow bits, 0x2000...) left out; the result is final (the trigger bit is not taken off by keepTriggers).
// Empty (as before TP-60): setCollisionFormat with --compat none.
// TP-63 (`terrain_off_flags`): a face of a material with one of these Neversoft-material flag bits (THPS3's 0x2: the
// collision-only materials, CR_Collision) has terrain 0, as THUGPRO's.
export const COLLISION: {
    format: geometry.ColFormat;
    bits: [number, number][];
    terrainOff: number;
    edits: Record<string, unknown>; // TP-37 / 38 / 39: hand_edits by level (hand_edits.levelColEdits)
    goalObjects: boolean; // TP-69: goal pick-ups kept as nodes without a model
    ungrounded: Map<string, Set<string>>; // TP-68: network spawns kept whatever is under them, by level
} = {
    format: {},
    bits: [],
    terrainOff: 0,
    edits: {},
    goalObjects: false,
    ungrounded: new Map(),
};

export function setCollisionFormat(profile: compat.Profile): void {
    const data = profile.file("thps3_levels").collision_format as
        | { fixed_point?: boolean; small_faces?: boolean; bits?: Record<string, number>; terrain_off_flags?: number }
        | undefined;
    // (round TWINTH9) THPS3's own vertices, as its BSP has them (floats): THUG2's fixed-point grid (sixteenths of a
    // unit) moved them - Foun's courtyard floor (y 131.99928) to 132.0 exactly, the skater's ground check a hit
    // 0.0007 higher than THPS3's from its first frame (the twin's K 1). A profile's collision_format still decides.
    COLLISION.format = { fixedPoint: false };
    COLLISION.bits = [];
    COLLISION.terrainOff = data?.terrain_off_flags ?? 0;
    COLLISION.edits = profile.section("thps3_levels", "hand_edits");
    COLLISION.goalObjects =
        (profile.file("thps3_levels").goal_objects as { kept?: boolean } | undefined)?.kept === true;
    COLLISION.ungrounded = new Map(
        Object.entries(profile.section("thps3_levels", "ungrounded_spawns")).map(([level, list]) => [
            level.toLowerCase(),
            new Set(list as string[]),
        ]),
    );
    if (data === undefined) return;
    COLLISION.format = { fixedPoint: data.fixed_point !== false, smallFaces: data.small_faces !== false };
    COLLISION.bits = Object.entries(data.bits ?? {}).map(([bit, made]) => [Number(bit), made]);
    if (COLLISION.bits.length) COLLISION.format.flagsFinal = true;
}

// A THPS3 face's flags in THUG2's meaning: faceFlags, or TP-60's bit table when the profile has one.
export function collisionFlags(flags: number): number {
    if (!COLLISION.bits.length) return faceFlags(flags);
    let out = 0;
    for (const [bit, made] of COLLISION.bits) if (flags & bit) out |= made;
    return out;
}

// Whether a face's corners are `corners` in the same turning order (any first corner) - TP-19's faces are THPS3's own
// vertices, so equal but for the JSON round trip.
function sameCorners(sec: thps3.Sector, face: readonly number[], corners: readonly (readonly number[])[]): boolean {
    const at = face.map((i) => sec.positions[i]!);
    const near = (a: readonly number[], b: readonly number[]): boolean =>
        a.every((x, k) => Math.abs(x - b[k]!) <= 0.001);
    return [0, 1, 2].some((r) => [0, 1, 2].every((k) => near(at[k]!, corners[(k + r) % 3]!)));
}

// A sector's faces as a THUG2 collision object (only its vertices and faces are real; flags in THUG2's meaning): what
// hand_edits.ts's backFacesKept reads.
function asColObject(sec: thps3.Sector, faces: readonly thug2Col.Face[]): thug2Col.ColObject {
    return {
        checksum: sec.checksum,
        flags: 0,
        smallFaces: 0,
        fixedVerts: 0,
        bbox: [0, 0, 0, 1, 0, 0, 0, 1],
        verts: sec.positions,
        intensities: Buffer.alloc(0),
        faces: faces.map(([f, t, a, b, c]) => [collisionFlags(f), t, a, b, c]),
        reach: Buffer.alloc(0),
        bsp: { kind: "leaf", faces: [], low: 3 },
    };
}

export function collisionObjects(
    sectors: readonly thps3.Sector[],
    materials: readonly thps3.RwMaterial[],
    skip: ReadonlySet<number>,
    edits: ReadonlyMap<number, CollisionEditCompat> = new Map(),
    counts: { dropped: number; faces: number; missing: number; backs?: number } = { dropped: 0, faces: 0, missing: 0 },
): { objects: geometry.SourceColObject[] } {
    // Each atomic sector one collision object (its name the sector's): every face, its flags and its material's
    // terrain. `edits`: TP-19 (THUGPRO's collision edits, by the sector's checksum) - an object's collision left out,
    // or some of its faces (`counts` says how many; a face not found is counted as missing). A face TP-19 removes that
    // is one side of a two-sided surface - its reverse twin stays, no copy of it stays - is kept, in every mode: THPS3's
    // skater is stopped from both sides there, and THUGPRO's removal of one side is not followed (the rule of TP-38,
    // thug2-thugpro-compat hand_edits.ts backFacesKept - round ONESIDED; `counts.backs` says how many).
    const out: geometry.SourceColObject[] = [];
    for (const sec of sectors) {
        if (skip.has(sec.checksum) || !sec.triangles.length) continue;
        const edit = edits.get(sec.checksum);
        if (edit?.drop) {
            counts.dropped += 1;
            continue;
        }
        const all: thug2Col.Face[] = [];
        const flagList = sec.faceFlags ?? [];
        const count = Math.min(sec.triangles.length, flagList.length); // (zip)
        const removing = [...(edit?.remove ?? [])];
        const asked = new Set<number>();
        for (let i = 0; i < count; i++) {
            const [material, a, b, c] = sec.triangles[i]!;
            const m = materials[material + sec.materialBase];
            if (m === undefined) throw new RangeError("list index out of range");
            const terrain = m.ns && !(m.ns.flags & COLLISION.terrainOff) ? m.ns.terrain : 0; // (TP-63)
            const gone = removing.findIndex((corners) => sameCorners(sec, [a, b, c], corners));
            if (gone >= 0) {
                removing.splice(gone, 1);
                asked.add(i);
            }
            all.push([flagList[i]!, terrain, a, b, c]);
        }
        counts.missing += removing.length;
        // (the backs of two-sided surfaces stay - judged on the faces' flags in THUG2's meaning, as TP-38's)
        const backs = asked.size ? handEdits.backFacesKept(asColObject(sec, all), asked) : new Set<number>();
        counts.faces += asked.size - backs.size;
        counts.backs = (counts.backs ?? 0) + backs.size;
        const faces = all.filter((_, i) => !asked.has(i) || backs.has(i));
        const colors = sec.colors?.length ? sec.colors : sec.positions.map(() => [255, 255, 255, 255]);
        const lo = [0, 1, 2].map((k) => minOf(sec.positions.map((v) => v[k]!)));
        const hi = [0, 1, 2].map((k) => maxOf(sec.positions.map((v) => v[k]!)));
        out.push({
            checksum: sec.checksum,
            flags: 0,
            verts: sec.positions,
            intensities: Buffer.from(colors.map(([r, g, b]) => Math.max(r!, g!, b!) >> 1)),
            faces,
            bbox: [lo[0]!, lo[1]!, lo[2]!, 1.0, hi[0]!, hi[1]!, hi[2]!, 1.0],
        });
    }
    return { objects: out };
}

// (round PHYS9) The collision trees of THPS3's world sectors (thps3.ts CollTree) for the engine's THPS3 career
// physics, beside the level's collision: <level>.rwtree.xbx. THPS3's line tests didn't try every triangle of a sector
// the line's box meets: they walked its tree (THPS3.exe 0x0051ED40) and tried the triangles of the leaves the line
// reaches, in that order - a line lying exactly on a split value goes one side only, and the faces of the other are
// never tried. The file: u32 version (1), u32 objects; per object u32 its checksum, u32 its faces in the collision (the
// tree is the object's only while that holds), u32 nodes, u32 leaves, u32 faces in the leaves; the nodes (u16 axis
// offset, u8 left kind, u8 right kind, u16 left, u16 right, f left value, f right value - thps3.ts), the leaves (u16
// start, u16 count), the faces (u16: the collision object's face at that place). A triangle is the object's face with
// the same three vertex indices (the converted collision keeps the sector's vertices and their order; an edit that
// took a face out takes it out of its leaf).
export const COLLISION_TREES_SUFFIX = ".rwtree.xbx";

export function collisionTrees(
    sectors: readonly thps3.Sector[],
    col: thug2Col.ColFile,
): { data: Buffer; objects: number; unmatched: number } {
    const byChecksum = new Map(col.objects.map((o) => [o.checksum, o]));
    const parts: Buffer[] = [];
    let objects = 0;
    let unmatched = 0;
    for (const sec of sectors) {
        const tree = sec.collTree;
        const object = byChecksum.get(sec.checksum);
        if (tree === undefined || object === undefined || !object.faces.length) continue;
        // (a face by its corners; several alike: the first not yet taken)
        const faceAt = new Map<string, number[]>();
        object.faces.forEach(([, , a, b, c], i) => {
            const key = `${a},${b},${c}`;
            faceAt.set(key, [...(faceAt.get(key) ?? []), i]);
        });
        const faces: number[] = [];
        const leaves: { start: number; count: number }[] = [];
        for (const leaf of tree.leaves) {
            const start = faces.length;
            for (let k = 0; k < leaf.count; k++) {
                const triangle = sec.triangles[tree.triangles[leaf.start + k]!];
                const list =
                    triangle === undefined ? undefined : faceAt.get(`${triangle[1]},${triangle[2]},${triangle[3]}`);
                const face = list?.shift();
                if (face === undefined) unmatched += 1;
                else faces.push(face);
            }
            leaves.push({ start, count: faces.length - start });
        }
        const head = Buffer.alloc(20);
        head.writeUInt32LE(sec.checksum >>> 0, 0);
        head.writeUInt32LE(object.faces.length, 4);
        head.writeUInt32LE(tree.nodes.length, 8);
        head.writeUInt32LE(leaves.length, 12);
        head.writeUInt32LE(faces.length, 16);
        const nodes = Buffer.alloc(16 * tree.nodes.length);
        tree.nodes.forEach((n, i) => {
            nodes.writeUInt16LE(n.axis, 16 * i);
            nodes.writeUInt8(n.leftKind, 16 * i + 2);
            nodes.writeUInt8(n.rightKind, 16 * i + 3);
            nodes.writeUInt16LE(n.left, 16 * i + 4);
            nodes.writeUInt16LE(n.right, 16 * i + 6);
            nodes.writeFloatLE(n.leftValue, 16 * i + 8);
            nodes.writeFloatLE(n.rightValue, 16 * i + 12);
        });
        const leafData = Buffer.alloc(4 * leaves.length);
        leaves.forEach((l, i) => {
            leafData.writeUInt16LE(l.start, 4 * i);
            leafData.writeUInt16LE(l.count, 4 * i + 2);
        });
        const faceData = Buffer.alloc(2 * faces.length);
        for (const [i, f] of faces.entries()) faceData.writeUInt16LE(f, 2 * i);
        parts.push(head, nodes, leafData, faceData);
        objects += 1;
    }
    const top = Buffer.alloc(8);
    top.writeUInt32LE(1, 0);
    top.writeUInt32LE(objects, 4);
    return { data: Buffer.concat([top, ...parts]), objects, unmatched };
}

export interface ConvertWorldOptions {
    withCol?: boolean;
    keepTriggers?: (checksum: number) => boolean;
    skip?: ReadonlySet<number>;
    mips?: boolean;
    // objectSectors' [sectors, materials] - drawn, not collided with.
    objects?: [thps3.Sector[], ObjectMaterial[]] | null;
    // the prefix of the materials' checksums (<tag>_material_<n>; default the level's name)
    tag?: string;
    // TP-19: THUGPRO's collision edits by the sector's checksum (collisionObjects)
    colEdits?: ReadonlyMap<number, CollisionEditCompat>;
    // TPN-THPS3: THUGPRO's new sectors, textures and collision objects (thugpro_new.ts applyGeometry)
    thugproNew?: thugproNew.LevelNew;
    // the moving sectors (objects) that get collision of their own - in their own space, as drawn - for their
    // LevelObject's CollisionMode=Geometry: THPS3's vehicles (round T3LA) and PC-THPS3-15's props (THPS3's shape:
    // THUGPRO's collision of the name is left out)
    solid?: ReadonlySet<number>;
}

// The collision of the solid moving sectors (PC-THPS3-15): every face collidable (THPS3's clumps have no face flags:
// 0, as THPS3's plain world faces), the terrain of its material. `materials`: the world's, then the objects'.
export function solidCollision(
    sectors: readonly thps3.Sector[],
    materials: readonly thps3.RwMaterial[],
    solid: ReadonlySet<number>,
    skip: ReadonlySet<number>,
): geometry.SourceColObject[] {
    const chosen = sectors
        .filter((s) => solid.has(s.checksum) && !skip.has(s.checksum))
        .map((s) => ({ ...s, faceFlags: s.faceFlags ?? new Array<number>(s.triangles.length).fill(0) }));
    return collisionObjects(chosen, materials, new Set()).objects;
}

export function convertWorld(
    world: thps3.World,
    tdx: readonly thps3.TdxTexture[],
    name: string,
    outDir: string,
    report: string[],
    options: ConvertWorldOptions = {},
): void {
    const withCol = options.withCol ?? true;
    const keepTriggers = options.keepTriggers ?? (() => false);
    const skip = options.skip ?? new Set<number>();
    const objects = options.objects ?? null;
    const warnings: string[] = [];
    const textures = convertTextures(tdx, options.mips ?? true);
    const known = new Set(textures.textures.map((t) => t.checksum));
    const raw = [...world.materials];
    const checksums = raw.map((_, i) => qb.checksum(`${options.tag ?? name}_material_${i}`));
    let objectList: thps3.Sector[] = [];
    if (objects) {
        objectList = objects[0];
        raw.push(...objects[1].map(([, m]) => m));
        checksums.push(...objects[1].map(([c]) => c));
    }
    // (the game objects' materials, after the world's: atomics - toThug2Material)
    const materials = raw.map((m, i) => toThug2Material(checksums[i]!, m, known, i >= world.materials.length));
    for (const m of raw) {
        const info = m.ns?.texture ?? m.texture;
        if (info && !known.has(textureChecksum(info.name)))
            warnings.push(`texture ${info.name} not in the dictionary - untextured`);
    }
    const sceneIn = { sectors: sceneSectors([...world.sectors, ...objectList], raw, checksums, skip) };
    const used = new Set(sceneIn.sectors.flatMap((s) => s.meshes.map((mesh) => mesh.material)));
    const scene = geometry.convertScene(
        sceneIn,
        warnings,
        materials.filter((m) => used.has(m.checksum)),
    );
    let col: thug2Col.ColFile | null = null;
    const counts = { dropped: 0, faces: 0, missing: 0, backs: 0 };
    if (withCol) {
        const source = collisionObjects(world.sectors, world.materials, skip, options.colEdits, counts);
        if (options.solid?.size) {
            // (PC-THPS3-15; cmdConvert leaves THUGPRO's collision of the name out - should one remain, it wins)
            const theirs = new Set((options.thugproNew?.collision ?? []).map((o) => o.checksum));
            const ours = solidCollision(objectList, raw, options.solid, skip).filter((o) => !theirs.has(o.checksum));
            source.objects.push(...ours);
            report.push(
                `  solid moving objects (vehicles, PC-THPS3-15): ${ours.length} collision objects made from their drawn geometry`,
            );
        }
        col = geometry.convertCol(source, keepTriggers, warnings, collisionFlags, COLLISION.format);
    }
    const tpNew = options.thugproNew;
    const newLine =
        tpNew !== undefined && (tpNew.sectors.length || tpNew.collision.length)
            ? thugproNew.applyGeometry(scene, textures, col, tpNew, warnings)
            : null;
    // (after thugproNew: its objects are among the ones the edits name)
    const colEdits = col === null ? undefined : handEdits.levelColEdits(COLLISION.edits, name);
    if (col !== null && colEdits !== undefined) {
        // (TP-37 / TP-38 / TP-39: THUGPRO's per-face edits of this level's collision, hand_edits.ts)
        const [edited, lines] = handEdits.applyColEdits(col, colEdits, name);
        col = edited;
        report.push(...lines);
    }
    // (THPS3's materials have no z bias: the layers on other surfaces get one, or they shimmer - level_port/overlay_bias.ts)
    const biased = overlayBias.biasOverlays(scene);
    if (biased) report.push(`  ${biased} layer materials given a z bias over the surfaces under them`);
    common.writeLevel(outDir, name, scene, textures, col);
    if (col !== null) {
        // (round PHYS9) THPS3's own collision trees beside the collision: what its line tests walk (collisionTrees)
        const trees = collisionTrees(world.sectors, col);
        if (trees.objects) {
            fs.writeFileSync(path.join(outDir, `${name}${COLLISION_TREES_SUFFIX}`), trees.data);
            const lost = trees.unmatched ? `, ${trees.unmatched} of their triangles not in the collision` : "";
            report.push(`  RenderWare's collision trees: ${trees.objects} objects${lost}`);
        }
    }
    common.reportLevel(report, name, scene, textures, col, [...new Set(warnings)].sort(compareStr));
    if (newLine !== null) report.push(newLine);
    if (options.colEdits?.size) {
        const missing = counts.missing ? `, ${counts.missing} faces not found` : "";
        report.push(
            `  TP-19 THUGPRO's collision edits: ${counts.dropped} objects without collision, ${counts.faces} faces left out${missing}` +
                (counts.backs
                    ? `; ${counts.backs} faces kept: the backs of two-sided faces (THUGPRO's removal is not followed)`
                    : ""),
        );
    }
}

// --- nodes ---------------------------------------------------------------------------------------------------------

// (round T3CHEATS3) Every .qb file of the staging folder's levels (levels\<level>\*.qb), read.
function stagedLevelCode(out: string): Buffer[] {
    const levels = path.join(out, "levels");
    if (!fs.existsSync(levels)) return [];
    return fs
        .readdirSync(levels, { withFileTypes: true })
        .filter((e) => e.isDirectory())
        .map((e) => e.name)
        .sort(compareStr)
        .flatMap((level) => sortedGlobQb(path.join(levels, level)).map((f) => fs.readFileSync(f)));
}

function sortedGlobQb(dir: string): string[] {
    // sorted(glob(<dir>\*.qb)): Windows' glob matches the extension in any case, skips names starting with "."
    if (!fs.existsSync(dir)) return [];
    return fs
        .readdirSync(dir, { withFileTypes: true })
        .filter((e) => !e.name.startsWith(".") && e.name.toLowerCase().endsWith(".qb"))
        .map((e) => path.join(dir, e.name))
        .sort(compareStr);
}

export function scriptNames(thps3Dir: string, edit: (data: Buffer) => Buffer = (d) => d): QbFile[] {
    // The game's global scripts (Data\Scripts\*.qb): the level scripts that kill the skater are among them. `edit`:
    // TP-41's editScripts.
    const out: QbFile[] = [];
    for (const file of sortedGlobQb(installPath(resolveInstall(thps3Dir, "thps3"), "Data", "Scripts"))) {
        try {
            out.push(new qb.QbFile(edit(read(file)), file));
        } catch (e) {
            if (!(e instanceof FormatError)) throw e;
        }
    }
    return out;
}

export function nameValue(payload: Buffer): number {
    if (payload.length !== 4) throw new StructError("unpack requires a buffer of 4 bytes");
    return unpackNumbers("<I", payload)[0]!;
}

// Our own changes to THPS3's data (the register's port_changes, read by compat.portChanges whatever the profile): an
// entry applies when on - every entry, or with --no-port-changes (enabled false) the `required` ones - and to the
// levels its target.levels names (a list of folder names, or "*").
export class PortChanges {
    readonly entries: readonly compat.Entry[];
    readonly enabled: boolean;

    constructor(entries: readonly compat.Entry[], enabled = true) {
        this.entries = entries;
        this.enabled = enabled;
    }

    // The entry when it applies to `level` (lower case), else null; an id the register hasn't is an error.
    get(id: string, level?: string): compat.Entry | null {
        const e = this.entries.find((x) => x.id === id);
        if (e === undefined) throw new RangeError(`port_changes: no entry ${id}`);
        if (!this.enabled && e.required !== true) return null;
        const levels = e.target.levels;
        if (level !== undefined && Array.isArray(levels) && !levels.some((l) => String(l).toLowerCase() === level))
            return null;
        return e;
    }

    on(id: string, level?: string): boolean {
        return this.get(id, level) !== null;
    }
}

export const thps3PortChanges = (enabled = true): PortChanges =>
    new PortChanges(compat.portChanges("thps3_levels"), enabled);

// PC-THPS3-1 (port_changes, thug2-thugpro-compat/thugpro/thps3_levels.json: `prefixes` per level): sector name prefixes left out.
// Warehouse: its lights flicker in THPS3 (JKU_Ware_RoomFlicker toggles SkWare_Light_* / SkWare_Dark_*, the same
// surfaces lit and dark); without that script both sets were drawn - z-fighting. Kept lit, as THPS3's observer mode
// (JKU_Ware_IsObserver kills SkWare_Dark).
export function leftOutPrefixes(pc: PortChanges, base: string): readonly string[] {
    return (pc.get("PC-THPS3-1", base.toLowerCase())?.prefixes as string[] | undefined) ?? [];
}

// PC-THPS3-1's `shown`: the copy kept in place of the left-out one (Warehouse's SkWare_Light) - the scripts' Invisible /
// Kill prefix= of it are left out (script_port TranslatorOptions.shownPrefixes). JKU_Ware_RoomFlicker hides the lit set
// for 10-120 frames at a time to show the dark one; without the dark set that left the room and the floor black.
export function shownPrefixes(pc: PortChanges, base: string): readonly string[] {
    return (pc.get("PC-THPS3-1", base.toLowerCase())?.shown as string[] | undefined) ?? [];
}

// PC-THPS3-16: what an `if` in a start script is in offline free skate (null: unknown, both branches followed). Free
// skate is neither career, nor a goal, nor a multiplayer / network / split-screen game: those conditions are false
// (their `not` true). Anything else - a flag, a second condition (and / or) - is not decided here. `career`: the
// career's start (round SUBHOUSES - careerStartNodes) - no goal won and no flag set yet: GetFlag and the objects'
// flags (Obj_FlagSet, QueryFlag) false too, and IsCareerMode true (round TWINTH8: the career copy asks it at run
// time - careerScripts.careerRewrites -, so it is decided here for the career's start).
export function startCondition(
    cond: readonly [number, Buffer][],
    c: (name: string) => number,
    career = false,
): boolean | null {
    let i = 0;
    let negate = false;
    if (cond.length && cond[0]![0] === 0x39) {
        negate = true;
        i = 1;
    }
    if (i >= cond.length || cond[i]![0] !== 0x16) return null;
    const command = nameValue(cond[i]![1]);
    // (TP-41: a condition editScripts decided)
    if (command === c(scriptPort.ALWAYS)) return !negate;
    if (command === c(scriptPort.NEVER)) return negate;
    for (const [t] of cond.slice(i)) if (![0x16, 0x07, 0x17, 0x18, 0x1a, 0x1b, 0x1c].includes(t)) return null;
    const offline = ["IsCareerMode", "GetGoal", "InMultiPlayerGame", "InNetGame", "InSplitScreenGame"].map(c);
    if (career && command === c("IsCareerMode")) return !negate;
    if (career) offline.push(...["GetFlag", "Obj_FlagSet", "QueryFlag"].map(c));
    return offline.includes(command) ? negate : null;
}

// (round T3TUT) The restart THPS3 starts the skater at: 0x004374c0 takes 0x00498500("Player1", 0) - the first Restart
// node whose restart_types lists Player1 (0x00498430 reads restart_types, never Type) - and, without one ("WARNING - no
// Player1 restart point, trying Generic"), the first restart of any kind. The tutorials' TRG_MainRestart is the only
// one of its sixteen with restart_types; the others are the chapters' places, reached by Obj_MoveToNode. THUG2 finds its
// start the same way (Skate::warp_to_restart 0x00566100) and runs that node's TriggerScript on the skater when it
// puts it there (ResetSkaters at every run's start: Rider::jump_to_spawn).
export function startRestart(array: readonly QbValue[], names: ReadonlyMap<number, string>): Struct | null {
    const player1 = qb.checksum("Player1");
    const restarts = array.filter((n): n is Struct => n instanceof Struct && nodes.classOf(n, names) === "restart");
    const typed = restarts.find((n) => {
        const types = n.get("restart_types");
        return Array.isArray(types) && types.some((t) => t instanceof Name && t.value === player1);
    });
    return typed ?? restarts[0] ?? null;
}

export function createdAtStart(
    q: QbFile,
    globalQbs: readonly QbFile[],
    namesAll: ReadonlyMap<number, string>,
    base: string,
    startScripts: readonly number[],
    pc: PortChanges = thps3PortChanges(),
    career = false, // (startCondition's career start)
): [Set<number>, string[]] {
    // What THPS3's scripts create when a level starts (Create name= / prefix=), followed statically from its start
    // scripts through the scripts they call or spawn (both branches of every if): Load_<base> (its <base>_Startup),
    // the level's once_on_startup, the Player1 restart's trigger script, and the start scripts of the goal /
    // competition parameters StartRunScript gives this level (Goal_Start_Script... - not the goal complete ones).
    // Airport's areas, the tutorials' rooms and the like are made there; a press's other position, an open door or
    // LA's earthquake rubble are not.
    const scripts = new Map<number, Statement[]>();
    const structs = new Map<number, Struct>();
    for (const g of [...globalQbs, q]) {
        for (const [k, v] of g.scripts) scripts.set(k, v);
        for (const [key, value] of g.globals) if (value instanceof Struct) structs.set(key.value, value);
    }
    const c = qb.checksum;
    const entries: (number | null)[] = [...startScripts, c(`Load_${base}`)];
    // StartRunScript's branch for this level: `if CareerLevelIs LevelNum_X` ... GameStart / CompIntroSequence <params>
    let levelNum: number | null = null;
    for (const [command, args] of statementsOf(scripts.get(c(`Load_${base}`)) ?? [])) {
        if (command === c("CareerStartLevel") && args.has(c("level"))) levelNum = args.get(c("level"))!;
    }
    let inBranch = false;
    for (const line of scripts.get(c("StartRunScript")) ?? []) {
        if (line.some(([t, p]) => t === 0x16 && nameValue(p) === c("CareerLevelIs"))) {
            inBranch = line.some(([t, p]) => t === 0x16 && nameValue(p) === levelNum);
            continue;
        }
        if (inBranch) {
            for (const [t, p] of line) {
                if (t === 0x16 && structs.has(nameValue(p))) {
                    for (const [key, value] of structs.get(nameValue(p))!.entries) {
                        const text = key !== null ? (namesAll.get(key.value) ?? "") : "";
                        const low = text.toLowerCase();
                        if (
                            value instanceof Name &&
                            low.includes("start_script") &&
                            !low.includes("complete") &&
                            !low.includes("scripted")
                        ) {
                            entries.push(value.value);
                        }
                    }
                }
            }
        }
    }
    const names = new Set<number>();
    const prefixes: string[] = [];
    const seen = new Set<number>();
    const todo = entries.filter((e): e is number => e !== null);
    while (todo.length) {
        const script = todo.pop()!;
        if (seen.has(script) || !scripts.has(script)) continue;
        seen.add(script);
        // PC-THPS3-16: only the branches offline free skate runs (see startCondition)
        const frames: { value: boolean | null; inElse: boolean }[] = [];
        for (const line of scripts.get(script)!) {
            const head = line.length ? line[0]![0] : -1;
            if (head === 0x25) {
                frames.push({
                    value: pc.on("PC-THPS3-16") ? startCondition(line.slice(1), c, career) : null,
                    inElse: false,
                });
                continue;
            }
            if (head === 0x26) {
                if (frames.length) frames[frames.length - 1]!.inElse = true;
                continue;
            }
            if (head === 0x28) {
                frames.pop();
                continue;
            }
            if (frames.some((f) => f.value !== null && f.value === f.inElse)) continue;
            if (!line.length || line[0]![0] !== 0x16) continue;
            const command = nameValue(line[0]![1]);
            if (scripts.has(command)) todo.push(command);
            if (
                (command === c("SpawnScript") || command === c("RunScriptOnObject")) &&
                line.length > 1 &&
                line[1]![0] === 0x16
            ) {
                todo.push(nameValue(line[1]![1]));
            }
            if (command === c("Create")) {
                for (let i = 1; i < line.length - 2; i++) {
                    if (line[i]![0] === 0x16 && line[i + 1]![0] === 0x07) {
                        const key = nameValue(line[i]![1]);
                        const [vt, vp] = line[i + 2]!;
                        if (key === c("Name") && vt === 0x16) names.add(nameValue(vp));
                        else if (key === c("prefix") && (vt === 0x1b || vt === 0x1c))
                            prefixes.push(decodeLatin1(qb.rstripNul(vp)).toLowerCase());
                    }
                }
            }
        }
    }
    return [names, prefixes];
}

export function statementsOf(lines: readonly Statement[]): [number, Map<number, number>][] {
    const out: [number, Map<number, number>][] = [];
    for (const line of lines) {
        if (!line.length || line[0]![0] !== 0x16) continue;
        const args = new Map<number, number>();
        for (let i = 1; i < line.length - 2; i++) {
            if (line[i]![0] === 0x16 && line[i + 1]![0] === 0x07 && line[i + 2]![0] === 0x16) {
                args.set(nameValue(line[i]![1]), nameValue(line[i + 2]![1]));
            }
        }
        out.push([nameValue(line[0]![1]), args]);
    }
    return out;
}

// A rigid model of Data\Models: its first clump and its textures.
type Model = [thps3.Clump, thps3.TdxTexture[]];

export class Port {
    // What bringing a level's scripts along needs: THUG2's commands (scriptPort.Thug2), THPS3's script files
    // (scriptPort.Source), levels.qb (the levels' load scripts), and per level its own .qb (Source) and the names of
    // its .dff's clumps.
    readonly thug2: scriptPort.Thug2;
    readonly sources: scriptPort.Source[];
    readonly levelsQ: QbFile;
    readonly modelsDir: string;
    level: scriptPort.Source | null = null;
    clumps = new Set<number>();
    clumpOf = new Map<number, thps3.Clump>(); // (round TWINTH27) the level's clumps by name (the bouncy objects' boxes)
    moving = new Set<number>();
    vehicles = new Map<number, string>(); // node name -> model name (the level's vehicles made LevelObjects of their models)
    carModels = new Map<string, string>(); // (round T3CARS) lower-case model name -> THPS3 name: the vehicles made Vehicles (thps3_vehicles.ts writes their models)
    drawn = new Set<number>(); // the level's atomic sectors with a scene sector (drawnSectors)
    sectors = new Set<number>(); // all its atomic sectors (each a collision object)
    solid = new Set<number>(); // moving LevelObjects made solid (PC-THPS3-15): their sectors get collision
    copies = new Map<number, number>(); // node name -> clump checksum (game objects drawn with another clump of the level: model=)
    // THPS3's career (thps3_career_scripts.ts): the script files with the career's decided conditions, the level's
    // (null: not a career level), its career goal ids; what portScripts made of them - the scripts the career's .qb
    // replaces or adds, the globals they use, a report line
    careerSources: scriptPort.Source[] = [];
    // (this level's translator sources with THPS3's Links statements made to name the links - thps3_links.ts; null:
    // [...sources, level] / [...careerSources, careerLevel])
    levelSources: scriptPort.Source[] | null = null;
    careerLevelSources: scriptPort.Source[] | null = null;
    careerAllSources: scriptPort.Source[] = []; // (CareerLevelIs undecided)
    careerLevelFiles: string[] = []; // (the THPS3 script files naming CareerLevelIs)
    careerLevel: scriptPort.Source | null = null;
    careerGoals = new Set<string>();
    careerGoalScripts: number[] = []; // (the scripts its goal parameters run around the goals' cameras - thps3Career.goalScriptNames)
    // (round REACH-T3GOALS, D-146: THPS3's run scripts the career runs on this level - careerScripts.START_RUN_SCRIPT...;
    // none for a competition level, whose sequences run at the competition goal's points - round COMPS)
    careerRunScripts: number[] = [];
    // (round REACH-T3GOALS: the nodes THPS3's goal layer makes - careerScripts.goalLayerCreates - and the trigger scripts
    // of this level's, the career's roots: run by the pick-up when its Create makes it)
    careerCreates: careerScripts.GoalLayerCreates = { names: new Set(), prefixes: [] };
    careerPickupRoots: number[] = [];
    // (the pick-up nodes themselves: in the career's node array - thps3Career.careerLevelQb ownNode - though free skate
    // leaves them out, GOAL_MODELS; the career's scripts' `Create name=<one>` names a node of the level)
    careerPickupNodes: number[] = [];
    // (round COMPS: a competition level's sequences - thps3Career.COMP_FLOW - and the level scripts their parameters name,
    // run by the skater: the career's comp steps spawn them on it)
    careerCompRoots: number[] = [];
    careerScripts = new Map<number, Buffer>();
    careerGlobals = "";
    careerReport = "";
    careerStylesNs = ""; // (THPS3's message styles the career's messages use - careerScripts.MessageStyles; GOALFLOW)
    careerMessageNames = new Map<number, string>(); // (the names THPS3's ported messages add - MessageStyles; GOALFLOW)
    // (round CAREER3c: the peds that keep their own THPS3 scripts in the career - careerScripts.goalPeds - with the
    // animations those scripts play; careerPedNodes: their career copies as NeverScript, careerPedReport a line;
    // linkGapReport: the link gaps' start nodes, their Links kept - round CAREER3e)
    careerPeds: { name: number; script: number; anims: Set<number> }[] = [];
    careerPedNodes: string[] = [];
    careerPedAnims = "";
    careerPedReport = "";
    linkGapReport = "";
    // (round SUBHOUSES: the career's start state of the nodes - careerStartNodes. careerQbs: THPS3's script files and
    // careerQ the level's, as the career reads them (careerScripts.careerEdit; null: not a career level);
    // careerStartNodes: the career copies as NeverScript, careerStartReport a line)
    careerQbs: QbFile[] = [];
    careerQ: QbFile | null = null;
    careerStartNodes: string[] = [];
    careerStartReport = "";
    // (round T3INTRO: the level's intro scripts brought for free skate - {once_on_startup / once_on_exit: script} - and
    // a report line; portScripts)
    levelIntro: Record<string, string> = {};
    levelIntroReport = "";
    careerTrickNames: string[] = []; // (THUG2's tricks' names - careerScripts.thug2TrickNames, the gap trick watch's)
    // (round T3CAS5: a career level's unlock flag -> its open flag in the career copy's names - careerFlagRenames; and
    // THPS3's SecretScripts, the secrets the career copy's Goal_UnlockingSecrets gives)
    careerRenames: Record<string, string> = {};
    careerSecrets: string[] = [];
    careerCameras = new Set<string>(); // (the cameras the career copy's cut scenes play - careerScripts.cameraRewrites)
    levelCameras = new Set<string>(); // (round LEFTOUT34B: the cameras free skate's scripts play - the level's LoadCameras)
    levelStylesNs = ""; // (round LEFTOUT34B: THPS3's message styles free skate's messages use)
    levelMessageNames = new Map<number, string>(); // (round T3COMP: the names free skate's ported messages add)
    streams = new Set<number>(); // (round NODROP: the streams the levels' scripts play - thps3Music.writeStreams)
    sounds = new thps3Sounds.SoundSet(); // (round T3GLASS: the sounds the scripts' LoadSound statements name - thps3Sounds.writeSounds)
    // (round LEFTOUT34: the level's particle systems by their name's checksum - thps3.bspParticleSystems; the texture
    // stems the made particle objects use, and the texture names they came from - thps3_particles.ts)
    particles = new Map<number, thps3.ParticleSystem>();
    particleTextures = new Map<string, string>();
    private readonly models = new Map<string, Model | null>();
    readonly assets: pedsCars.Thug2Assets;
    // THPS3's own people (thps3_peds.ts); null: THUG2's people on THPS3's peds' places, as before (--thug2-peds)
    readonly peds: Thps3Peds | null;

    constructor(
        thug2: scriptPort.Thug2,
        sources: scriptPort.Source[],
        levelsQ: QbFile,
        thps3Dir: string,
        ownPeds = true,
    ) {
        this.thug2 = thug2;
        this.sources = sources;
        this.levelsQ = levelsQ;
        this.modelsDir = installPath(resolveInstall(thps3Dir, "thps3"), "Data", "Models");
        this.assets = new pedsCars.Thug2Assets(thug2.root);
        this.peds = ownPeds
            ? new Thps3Peds(resolveInstall(thps3Dir, "thps3"), { thug2: thug2.root, thug2Anims: thug2.anims })
            : null;
    }

    model(name: string): Model | null {
        // THPS3's Data\Models\<name>\<name>.dff (a rigid clump: cars, trains, planes) and its .tdx, or null (skinned
        // models - .skn: peds, birds - aren't converted).
        const key = name.toLowerCase();
        if (!this.models.has(key)) {
            let found: Model | null = null;
            const isDir = fs.existsSync(this.modelsDir) && fs.statSync(this.modelsDir).isDirectory();
            const folder = isDir ? findFolder(this.modelsDir, name) : null;
            const files = folder ? levelFiles(folder, name) : new Map<string, string>();
            const dff = files.get("dff");
            const tdx = files.get("tdx");
            if (dff !== undefined && tdx !== undefined) {
                let clumps: thps3.Clump[] | null;
                try {
                    clumps = thps3.readDff(read(dff), dff);
                } catch (e) {
                    // (Barrier.dff: a chunk the reader doesn't take - left out)
                    if (!(e instanceof FormatError)) throw e;
                    clumps = null;
                }
                if (clumps?.length) found = [clumps[0]!, thps3.readTdx(read(tdx), tdx)];
            }
            this.models.set(key, found);
        }
        return this.models.get(key)!;
    }
}

function key(names: Names, text: string): Name {
    const value = qb.checksum(text);
    if (!names.has(value)) names.set(value, text);
    return new Name(value);
}

const nameOf = (node: Struct): number => (node.get("Name") as Name).value;

function rewriteParticleSwitches(sources: readonly scriptPort.Source[]): [scriptPort.Source[], number] {
    const [out, counts] = rewriteSources(sources, thps3Particles.PARTICLE_REWRITES);
    return [out, [...counts.values()].reduce((a, b) => a + b, 0)];
}
const isNumberValue = (v: QbValue | undefined): v is number | Float => typeof v === "number" || v instanceof Float;

// THPS3's commands the translator leaves out (script_port LEFT_OUT) that THUG2 has with THPS3's meaning (round
// LEFTOUT34), kept in every translation:
// - Vibrate Actuator= Percent= [Duration=] / Off: the skater's member (THPS3.exe 0x004B1885 in the skater's member
//   function 0x004AEAE0: the pad's motor at the percentage, stopped after the duration x 1000 ms; Off stops it) - THUG2's
//   vibration component's vibrate (engine/objects/vibration_component.cpp, 0x0043D6F0), the same parameters; the
//   translator keeps it only where the skater runs it (a member).
// - DoFlash duration= start_r..a end_r..a [texture= z= skater=]: THPS3.exe 0x0041ECA0 - the screen flash of the running
//   skater's viewport, the colours sharing one integer as THUG2's 0x005A0680 reads them (THUG2 draws no texture; THPS3
//   ignores a flash with 0xDF6436D2 - no level script passes it); kept where the skater runs it
//   (script_port ON_RUNNING_SKATER).
// - SetMusicVolume [n (100)]: THPS3.exe 0x00417510 - the music's volume, as THUG2's 0x0044D460.
// - MakeSkaterGoto <state> [Params=] [skater=]: THPS3.exe 0x0041E180 - the running skater (or skater n) goes to the state
//   script with the parameters, as THUG2's; kept by core's rule (script_port skaterGotoRewrite: where THUG2's skater
//   has the state) - round LEFTOUT34B.
// - KillSkater / SK3_KillSkater / SK3_KillSkater_Water (round WATERKILL): THPS3's skater member and sk3_scripts.qb's kill
//   scripts - the same parameters as THUG2's of the names (DeathSound, message1-4, Bail, r/g/b; SK3_Killskater_Finish
//   then the member KillSkater: the skater back at a restart). Core's kill zones already write THPS3's kills as these
//   commands (nodes.ts THUG2_KILLS); left out of a script, a kill it makes away from a kill zone - Canada's
//   river, LA's barriers reached through a level script - did nothing. THPS3 passes no nodename (its
//   SK3_Killskater_Finish calls KillSkater bare). SK3_KillSkater_Pungee was never left out.
export const SAME_AS_THUG2: readonly string[] = [
    "Vibrate",
    "DoFlash",
    "SetMusicVolume",
    "MakeSkaterGoto",
    "KillSkater",
    "SK3_KillSkater",
    "SK3_KillSkater_Water",
];

// MakeSkaterGoto in THPS3's scripts: core's rule (script_port skaterGotoRewrite - a literal state kept where THUG2's
// skater has it, THPS3's holding states left out of its restarts' scripts) and a state given by a parameter (round
// T3COMP): THPS3's competition sequences' `MakeSkaterGoto <CompSkaterWaitStart>` (comp_scripts.qb lines 141 and 275, the
// only two in THPS3's scripts) go to the caller's script, brought with the step's parameters (thps3_career.ts
// compStepScripts) - kept as THPS3 runs it, outside a restart's script. Core's rule reads a literal state only and left
// them out: the skater wasn't held at the start while a heat waited for X - he skated, and the X that began the heat
// put him back at the start.
export function skaterGotoRewrite(
    holds: ReadonlySet<number>,
    restarts: ReadonlySet<number>,
    current: () => number | null,
): (toks: scriptPort.Tok[]) => scriptPort.Tok[] | null {
    const literal = scriptPort.skaterGotoRewrite(holds, restarts, current);
    return (toks) => {
        if (toks[1]?.t !== 0x2d || toks[2]?.t !== 0x16) return literal(toks);
        const script = current();
        return script !== null && restarts.has(script) ? null : toks;
    };
}

// THPS3's PauseSkaters / UnPauseSkaters (THPS3.exe 0x0041E5D0 / 0x0041E6E0) pause and resume the run clock as well as the
// skaters (the skate module's byte +0x70, 0x0044A150 - what its PauseClock / UnpauseClock set): THUG2's with the engine's
// `clock` flag (src/game/commands/world_cfuncs.cpp, NOT ORIGINAL; round LEFTOUT34B). PauseClock / UnpauseClock
// themselves are the engine's commands (core thug2_cfuncs.ts ENGINE_CFUNC_NAMES).
export const PAUSE_REWRITES: ReadonlyMap<number, (toks: scriptPort.Tok[]) => scriptPort.Tok[]> = new Map(
    ["PauseSkaters", "UnPauseSkaters"].map((m) => [qb.checksum(m), scriptPort.withBareFlag("clock")]),
);

// The commands free skate keeps as the career does (round LEFTOUT34B - free skate is full gameplay: a statement THPS3 runs
// in free skate runs in ours): THUG2's with THPS3's meaning (SAME_AS_THUG2), the cut scenes' cameras, the skaters'
// pause and the messages (careerScripts.CAREER_KEPT: the cameras written beside the level and loaded by its
// LoadCameras, the messages in THPS3's styles - freeSkateExtras).
export const FREE_SKATE_KEPT: readonly string[] = [...SAME_AS_THUG2, ...careerScripts.CAREER_KEPT];

// The made peds' trigger scripts (THUG2's ped AI), in every level's .qb.
export const PED_WALK = "thps3_ped_walk";
export const PED_STAND = "thps3_ped_stand";
export const PED_SCRIPTS = `script ${PED_WALK} {\n    Ped_InitAI \n}\nscript ${PED_STAND} {\n    Ped_InitAI stand \n}\n`;

// `Create name=<object>` as THPS3 means it: the object made when it isn't there. The level's start scripts run more
// often in THUG2 than in THPS3 - the setup script runs the Player1 restart's script once (THPS3's start), and THUG2
// runs a restart's TriggerScript again each time it puts the skater there (Rider reset: classic's start and every
// run's) - and THUG2's Create makes another object of a node whose object is alive: Foundry's bucket, its controller
// and the bucket director three times at a career's start, one bucket left hanging (round SUBHOUSES). A Create of a
// pedestrian / game object / level object / vehicle node by name runs CREATE_ONCE (IsAlive first); prefix= creates
// and other classes (geometry, rails: switched, not made) are as they were.
export const CREATE_ONCE = careerScripts.CREATE_ONCE_NAME;
export const CREATE_ONCE_SCRIPT = `script ${CREATE_ONCE} {\n    if ! IsAlive name=<name> {\n        Create name=<name> \n    } \n}\n`;
const OBJECT_CLASSES = new Set(["pedestrian", "gameobject", "levelobject", "vehicle"]);
export function objectNodeNames(converted: readonly Struct[], names: Names): Set<number> {
    const out = new Set<number>();
    for (const n of converted) {
        if (n.get("Name") instanceof Name && OBJECT_CLASSES.has(nodes.classOf(n, names))) out.add(nameOf(n));
    }
    return out;
}
export function createOnceRewrite(
    objects: ReadonlySet<number>,
): Map<number, (toks: scriptPort.Tok[]) => scriptPort.Tok[] | null> {
    const name = qb.checksum("name");
    return new Map([
        [
            qb.checksum("Create"),
            (toks: scriptPort.Tok[]) => {
                const args = toks.slice(1);
                const value = args[2];
                if (args.length !== 3 || args[0]!.name() !== name || args[1]!.t !== 0x07 || value?.t !== 0x16)
                    return toks;
                if (!objects.has(value.name()!)) return toks;
                return [scriptPort.nameTok(qb.checksum(CREATE_ONCE), toks[0]!.i), ...args];
            },
        ],
    ]);
}
export const FEMALE = "random_female_profile";
// (round T3CARS: THPS3's traffic runs THPS3's own Car_Generic01 - under thps3Vehicles.OWN_PREFIX's name, THUG2 has a
// script of the name - as THPS3 called it: playing THPS3's car loop where the level loads it (Burnside's, Los Angeles'
// startup scripts; thps3_sounds.ts brings it). Before, every call was given NoSound: a silent car.)
// The port's stand-ins: THUG2's ped AI in place of THPS3's walkers (pedestrian()) - their scripts. (THPS3's vehicles
// are THPS3's own since round T3CARS: its models, its scripts - vehicle().)
export const STAND_IN_SCRIPTS: readonly string[] = [PED_WALK, PED_STAND];
// THPS3's goal models (career pickups): left out.
export const GOAL_MODELS = ["letter_", "stat_point", "deck_icon", "secret_tape"];

// [node name, script, context] of a made node's trigger script.
type Trigger = [number, number, scriptPort.Context];

export class PortedNodes {
    // THPS3's game objects and waypoints made THUG2's nodes (kept whole by nodes.convertNodes):
    //   a GameObject with a clump of its name in the .dff (fans, presses, valve wheels, buckets): a LevelObject - the
    //       clump is a sector of that name in the scene (movingSector), moved by the object's scripts;
    //   a GameObject with neither a clump nor a model (a script's controller: Foundry's Obj_Bucket_Controller): a
    //       ghost (THUG2's Type=Ghost model="none" game objects) running its script;
    //   a GameObject with a model (goal letters, stat points, tapes: THPS3's goal models): left out;
    //   a Waypoint: THUG2's, its Links to waypoints kept (Obj_MoveToNode / Obj_FollowPathLinked targets).
    // Their trigger scripts are added once known to be brought along (portScripts).
    readonly names: Names;
    readonly array: readonly QbValue[];
    readonly port: Port | null;
    // the waypoints the peds walk (from their Links): THUG2's ped AI waypoints too
    readonly pedPaths = new Set<number>();
    readonly ids = new Set<Struct>();
    readonly triggers: Trigger[] = [];
    readonly scripts = new Set<number>();
    readonly moving = new Set<number>(); // the LevelObjects' names (their clumps become sectors in their own space)
    // (round T3LA) THPS3's vehicles made LevelObjects: solid - since round T3CARS only those kept LevelObjects
    // (levelObjectVehicles)
    readonly vehicles = new Set<number>();
    // THPS3's own people and animals: animation set -> its models the level has
    readonly ownSets = new Map<string, Set<string>>();
    readonly ownProfiles = new Set<number>();
    // (round CASSETTE3, port decision D-95e) THPS3's own people running their own THPS3 TriggerScript (pedestrian()):
    // node name -> [its script, its animation set]; and the animations those scripts play, per set (portScripts:
    // careerScripts.pedAnims over the translated scripts - the level's set scripts load them, Thps3Peds.careerSetScript)
    readonly ownScriptPeds = new Map<number, { script: number; set: string }>();
    readonly ownSetAnims = new Map<string, Set<number>>();
    readonly proxims: [number, number][] = []; // [node name, THPS3 script] - their TriggerScript set by portScripts
    readonly counts = new Map<string, number>();
    private index: Map<QbValue, number> | null = null;

    // (round T3CARS) the Vehicle nodes kept LevelObjects (vehicle()); the number made Vehicles of THPS3's models
    readonly levelObjectVehicles: ReadonlySet<number>;
    madeVehicles = 0;

    constructor(
        names: Names,
        array: readonly QbValue[],
        port: Port | null = null,
        levelObjectVehicles: ReadonlySet<number> = new Set(),
    ) {
        this.names = names;
        this.array = array;
        this.port = port;
        this.levelObjectVehicles = levelObjectVehicles;
        for (const node of array) {
            if (node instanceof Struct && nodes.classOf(node, names) === "pedestrian") {
                for (const link of this.linksToWaypoints(node) ?? []) {
                    for (const i of pedsCars.follow(array, link, names)) this.pedPaths.add(i);
                }
            }
        }
    }

    private count(what: string): void {
        this.counts.set(what, (this.counts.get(what) ?? 0) + 1);
    }

    private linksToWaypoints(node: Struct): number[] | null {
        const links = node.get("Links");
        if (!Array.isArray(links)) return null;
        const out = links.filter(
            (v): v is number =>
                typeof v === "number" &&
                Number.isInteger(v) &&
                v >= 0 &&
                v < this.array.length &&
                this.array[v] instanceof Struct &&
                nodes.classOf(this.array[v] as Struct, this.names) === "waypoint",
        );
        const unique = [...new Set(out)];
        return unique.length ? unique : null;
    }

    private base(node: Struct, cls: string): qb.Entry[] {
        const n = this.names;
        return [
            [key(n, "Position"), node.get("Position")!],
            [key(n, "Angles"), node.get("Angles") ?? new Vector("vector", [0.0, 0.0, 0.0])],
            [key(n, "Name"), node.get("Name")!],
            [key(n, "Class"), key(n, cls)],
        ];
    }

    private made(entries: qb.Entry[], node: Struct, context: scriptPort.Context): Struct {
        const s = new Struct(entries);
        this.ids.add(s);
        const script = node.get("TriggerScript");
        const name = node.get("Name");
        if (script instanceof Name && name instanceof Name) {
            this.triggers.push([name.value, script.value, context]);
            this.scripts.add(script.value);
        }
        return s;
    }

    private flags(node: Struct): qb.Entry[] {
        return ["CreatedAtStart", "AbsentInNetGames"]
            .filter((f) => node.hasFlag(f))
            .map((f): qb.Entry => [null, key(this.names, f)]);
    }

    private levelObject(node: Struct, what: string, bouncy = false, drawn = true): Struct {
        // A LevelObject (moved by its scripts; drawn with the sector of its name - movingSector). `bouncy`: THPS3's
        // BouncyObject class - THPS3 knocks it about when the skater hits it (Suburbia's bins, the fence's and the
        // pumpkins' pieces, Cruise Ship's chunks): THUG2's Bouncy flag, which makes a LevelObject a rigid body
        // (create_node_object 0x00468EC0 - as the THPS4 converter's bouncy props; round THPS3GOALS. Before, a static
        // LevelObject: a bin made by `Create Links` stood still).
        // (round TWINTH27) With THPS3's own parameters (SourceBouncy - sourceBouncy) the engine makes THPS3's bouncy
        // object (game/world/bouncy_object.h) in the rigid body's place: THPS3's knock, flight and bounces.
        // (round TWINTH28) `drawn` false: an object THPS3 makes with nothing to draw (modelless) - model "none", no
        // sector of its name moved.
        const n = this.names;
        if (drawn) this.moving.add(nameOf(node));
        this.count(bouncy ? `${what}, bouncy (THPS3's bouncy objects)` : what);
        const links = this.linksToWaypoints(node);
        return this.made(
            [
                ...this.base(node, "LevelObject"),
                ...(bouncy
                    ? ([
                          [null, key(n, "Bouncy")],
                          [key(n, "SourceBouncy"), this.sourceBouncy(node)],
                      ] as qb.Entry[])
                    : []),
                [key(n, "Type"), key(n, "Normal")],
                ...this.flags(node),
                ...(drawn ? [] : ([[key(n, "Model"), "none"]] as qb.Entry[])),
                [key(n, "SuspendDistance"), 0],
                [key(n, "lod_dist1"), 10000],
                [key(n, "lod_dist2"), 10001],
                ...(links ? [[key(n, "Links"), links] as qb.Entry] : []),
            ],
            node,
            bouncy ? scriptPort.BOUNCY : scriptPort.OBJECT,
        );
    }

    // (round TWINTH27) A bouncy object's THPS3 parameters as its node has them (THPS3.exe 0x00483320 reads them: its
    // integers - ConstRot, BounceRot, RestOrientationType... - only as integers, so each value is kept with its own
    // type, not made a float), and the box of what draws it (its clump of the level or its model of Data\Models, as
    // THPS3's 0x004FB390 measures it - thps3Vehicles.contactBox).
    private sourceBouncy(node: Struct): Struct {
        const n = this.names;
        const fields = [
            "BounceMult",
            "MinBounceVel",
            "ConstRot",
            "BounceRot",
            "RestOrientationType",
            "Gravity",
            "Bounciness",
            "BounceSound",
            "HitSound",
            "UpMagnitude",
            "MinInitialVel",
        ];
        const own = new Set(fields.map((f) => qb.checksum(f)));
        // (two parameters with no name in THPS3's scripts: the bounce's turn spread and the flag that keeps it)
        own.add(0x767f323f);
        own.add(0x65ba5a75);
        const entries: qb.Entry[] = node.entries.filter(([k, v]) =>
            k === null ? v instanceof Name && own.has(v.value) : own.has(k.value),
        );
        const clump = this.drawnClump(node);
        if (clump !== null) {
            const [lo, hi] = thps3Vehicles.contactBox(clump);
            entries.push([key(n, "ContactBoxMin"), new Vector("vector", lo)]);
            entries.push([key(n, "ContactBoxMax"), new Vector("vector", hi)]);
        }
        return new Struct(entries);
    }

    // The clump that draws a LevelObject: its copy's (model=<clump>), its own (a clump of its name) or its model's.
    private drawnClump(node: Struct): thps3.Clump | null {
        const port = this.port;
        if (port === null) return null;
        const name = nameOf(node);
        const copy = port.copies.get(name);
        const own = port.clumpOf.get(copy ?? name);
        if (own !== undefined) return own;
        const model = port.vehicles.get(name);
        const found = model !== undefined ? port.model(model) : null;
        return found !== null ? found[0] : null;
    }

    private goalObject(node: Struct): Struct {
        // A goal pick-up (letter, stat point, deck icon, tape) THUG2 has no model of: the node stays, model "none", with
        // its type, flags and trigger script (TP-69).
        return this.modelless(node, "goal objects kept without a model (model none)");
    }

    private modelless(node: Struct, what: string, bouncy = false): Struct {
        // An object made without a model: the node stays, model "none", with its type, flags and trigger script.
        // (round TWINTH28) A BouncyObject so is THPS3's bouncy object all the same (0x004847A0 -> 0x00483320: its box
        // measured only when it has a model, 0x0048F1C0 / 0x004FB390 - else none, a radius of 0 - and its knock,
        // flight and bounces as any other's): the bouncy LevelObject with nothing to draw. Before, a GameObject: LA's
        // TRG_BO_Cone12 (model=<BO_Tall_Cone>, a parameter reference) never flew.
        if (bouncy) return this.levelObject(node, what, true, false);
        const n = this.names;
        this.count(what);
        const type = node.get("Type");
        return this.made(
            [
                ...this.base(node, "GameObject"),
                ...(type instanceof Name ? ([[key(n, "Type"), type]] as qb.Entry[]) : []),
                ...this.flags(node),
                [key(n, "Model"), "none"],
            ],
            node,
            scriptPort.OBJECT,
        );
    }

    private leftOut(what: string): Struct {
        this.count(what);
        recordDrop("free skate nodes", what); // (round NODROP: the drop audit)
        return new Struct([[key(this.names, "Class"), key(this.names, "LeftOut")]]);
    }

    private modelObject(node: Struct, clumps: ReadonlySet<number>, what: string, bouncy: boolean): Struct {
        // A game / bouncy object drawn with a model: a clump of the level's .dff (model=<name>: Cruise Ship's
        // sailboats, deck chairs...) or a rigid model of Data\Models (model="police_car") - a LevelObject with a copy
        // of the geometry; THPS3's goal models (letters, stat points, tapes, deck icons) are left out. Else: no model.
        const model = node.get("model");
        const name = nameOf(node);
        if (model instanceof Name && clumps.has(model.value) && this.port !== null) {
            this.port.copies.set(name, model.value);
            return this.levelObject(node, what, bouncy);
        }
        // (round REACH6) A model= that is no text and no model of the level's scene (a checksum the scene hasn't, or LA's
        // TRG_BO_Cone12's `model=<BO_Tall_Cone>`, a parameter reference): THPS3 makes the object all the same, with no
        // model - its object setup loads a text model from Data\Models, looks a checksum up among the scene's models
        // (0x004FB640 -> 0x004C3AE0) and gets none (BouncyObject 0x004847a0, GameObject 0x00489470)
        if (typeof model !== "string")
            return this.modelless(node, "objects whose model THPS3 finds none of (made without one)", bouncy);
        if (typeof model === "string") {
            if (GOAL_MODELS.some((g) => model.toLowerCase().startsWith(g))) {
                // (TP-69: THUGPRO's ports keep the goal pick-ups as nodes without a model, with their trigger scripts)
                if (COLLISION.goalObjects) return this.goalObject(node);
                return this.leftOut(`goal objects left out (${GOAL_MODELS.join("/")}...)`);
            }
            if (this.port?.model(model)) {
                this.port.vehicles.set(name, model);
                return this.levelObject(node, what, bouncy);
            }
        }
        return this.leftOut("objects whose model isn't converted left out");
    }

    // (round LEFTOUT34) THPS3's particle system of the node's name (an EnvironmentObject without geometry): THUG2's
    // ParticleObject (thps3_particles.ts), its texture brought from the level's dictionary (cmdConvert). THPS3 makes
    // every one at load (0x0042E590), whatever the node's flags: CreatedAtStart.
    private particle(node: Struct, system: thps3.ParticleSystem): Struct {
        let texture: string | null = null;
        if (system.texture !== null) {
            // (round REACH-T4NODES2, D-151: THPS3's own texture under THPS3's own name - core particle_textures.ts)
            texture = ownParticleTexture("thps3", thps3Particles.textureStem(system.texture.name));
            this.port!.particleTextures.set(texture, system.texture.name);
        }
        this.count("particle systems");
        return this.made(
            [
                ...thps3Particles.particleNode(
                    system,
                    node.get("Name") as Name,
                    this.names,
                    texture,
                    blendMode(system.blend),
                ).entries,
            ],
            node,
            scriptPort.OBJECT,
        );
    }

    convert(node: Struct, clumps: ReadonlySet<number>): Struct | null {
        const n = this.names;
        const cls = nodes.classOf(node, n);
        const name = node.get("Name");
        if (!(name instanceof Name) || !(node.get("Position") instanceof Vector)) return null;
        const system = cls === "environmentobject" ? this.port?.particles.get(name.value) : undefined;
        if (system !== undefined) return this.particle(node, system);
        if (cls === "gameobject" || cls === "bouncyobject") {
            const bouncy = cls === "bouncyobject";
            if (node.get("model") !== undefined)
                return this.modelObject(node, clumps, "moving objects (models)", bouncy);
            if (clumps.has(name.value)) return this.levelObject(node, "moving objects", bouncy);
            // (no geometry: THPS3 makes the bouncy object all the same - 0x00418810's BouncyObject branch,
            // 0x004847a0 - with nothing to draw; round REACH6: made so, not left out)
            if (cls === "bouncyobject")
                return this.modelless(node, "bouncy objects with nothing to draw (made without a model)", true);
            const links = this.linksToWaypoints(node);
            const tail: qb.Entry[] = links ? [[key(n, "Links"), links]] : [];
            this.count("script objects");
            return this.made(
                [
                    ...this.base(node, "GameObject"),
                    [key(n, "Type"), key(n, "Ghost")],
                    ...this.flags(node),
                    [null, key(n, "NeverSuspend")],
                    [key(n, "model"), "none"],
                    [key(n, "lod_dist1"), 400],
                    [key(n, "lod_dist2"), 401],
                    ...tail,
                ],
                node,
                scriptPort.OBJECT,
            );
        }
        if (cls === "vehicle") {
            const model = node.get("model");
            if (!(typeof model === "string" && this.port?.model(model)))
                return this.leftOut("vehicles without a rigid model left out");
            // (THUGPRO's Vehicle sets - TPN-THPS3-3, its model on the node - and PC-THPS3-15's solid movers - the user's
            // decision 2026-10-21: our LevelObjects - stay LevelObjects of THPS3's model, as before round T3CARS)
            if (this.levelObjectVehicles.has(name.value)) {
                this.port.vehicles.set(name.value, model);
                this.vehicles.add(name.value);
                return this.levelObject(node, "vehicles kept LevelObjects (TPN-THPS3-3 / PC-THPS3-15)");
            }
            return this.vehicle(node, model);
        }
        if (cls === "animatingobject") return this.animating(node);
        if (cls === "proximnode") return this.proxim(node);
        if (cls === "waypoint") {
            const links = this.linksToWaypoints(node);
            // (THPS3's AbsentInNetGames kept with CreatedAtStart, as THUGPRO's waypoints have them - Rio's 106 car
            // path points, Suburbia's ped look-at points; THUGPRO's own removals - Tokyo's car paths - are the
            // register's node flags, applied to THPS3's array before - round TPGEO3)
            const flags = this.flags(node);
            this.count("waypoints");
            let ped: qb.Entry[] = [];
            const index = this.indexOf(node);
            if (index !== undefined && this.pedPaths.has(index)) {
                // (as THUG2's LA's ped paths; THPS3's objects moved along the same waypoints don't mind)
                ped = [
                    [key(n, "Type"), key(n, "PedAI")],
                    [null, key(n, "Continue")],
                    [key(n, "PedType"), key(n, "Walk")],
                    [key(n, "Priority"), key(n, "Normal")],
                    [key(n, "ContinueWeight"), new Float(1.0)],
                ];
            }
            // (SpawnObjScript / params: the script an object arriving at the node runs - THPS3's as THUG2's,
            // KinematicsModule::arrive_at_node; core path_spawns.ts, round SHPPED: before, every THPS3 waypoint lost
            // them - Cruise Ship's flying ped's splash, the rolling propeller's breakage. portScripts takes them off the
            // waypoints no object can run them for.)
            const s = new Struct([
                ...this.base(node, "Waypoint"),
                ...flags,
                ...ped,
                ...pathSpawns.spawnEntries(node),
                ...(links ? [[key(n, "Links"), links] as qb.Entry] : []),
            ]);
            this.ids.add(s);
            return s;
        }
        if (cls === "pedestrian" || cls === "pedestrian_pro") return this.pedestrian(node);
        return null;
    }

    indexOf(node: Struct): number | undefined {
        if (this.index === null) {
            this.index = new Map();
            this.array.forEach((x, k) => {
                this.index!.set(x, k);
            });
        }
        return this.index.get(node);
    }

    profile(model: QbValue | undefined): string {
        // A THUG2 ped profile like THPS3's model: its pro, a worker, a guard, a woman, else any man.
        const assets = this.port !== null ? this.port.assets : null;
        const text = typeof model === "string" ? model.toLowerCase() : "";
        if (text.startsWith("pedpro_") && assets && typeof model === "string") {
            for (const candidate of [`PedPro_${model.slice(7)}`, `PedPro_${model.slice(7)}_skateboard`]) {
                if (assets.profileExists(candidate)) return candidate;
            }
        }
        for (const [part, profile] of [
            ["constr", "Ped_Construction_Worker_01"],
            ["welder", "Ped_Construction_Worker_01"],
            ["security", "Ped_Security_Guard_01"],
            ["fem", FEMALE],
            ["girl", FEMALE],
            ["steamer", FEMALE],
        ] as const) {
            if (text.includes(part) && (assets === null || assets.profileExists(profile))) return profile;
        }
        return "random_male_profile";
    }

    pedestrian(
        node: Struct,
        model: string | null = null,
        script: string | null = null,
        what: string | null = null,
    ): Struct {
        // THPS3's peds (skinned models, animations and scripts THUG2 can't run) as THUG2's own ped AI at the same
        // place: walking the waypoints they link to (THPS3's walkers), else standing (the workers at their posts,
        // the photographers, the crowds...). There at the start as in THPS3; the others when a script creates them.
        // Women as THUG2's levels write them (Ped_F_From_Profile, the Ped_Female skeleton and animations).
        const n = this.names;
        const links = script === null ? this.linksToWaypoints(node) : null;
        const walking = Boolean(links);
        // (Python's `model or node.get("model") or node.get("Model")`)
        let chosen: QbValue | undefined = model ?? undefined;
        if (!truthy(chosen)) chosen = node.get("model");
        if (!truthy(chosen)) chosen = node.get("Model");
        // THPS3's own person of that model (thps3_peds.ts: not the crowds - model given - nor the pros), else THUG2's
        const own =
            model === null && typeof chosen === "string" && this.port?.peds ? this.port.peds.resolve(chosen) : null;
        const profile = own?.profile ?? this.profile(chosen);
        const female = own === null ? profile === FEMALE : own.rig.type === pedRigs.FEMALE.type;
        const rig = own?.rig ?? (female ? pedRigs.FEMALE : pedRigs.MALE);
        if (own !== null) {
            const models = this.ownSets.get(own.set) ?? new Set<string>();
            models.add(own.model);
            this.ownSets.set(own.set, models);
            this.ownProfiles.add(qb.checksum(own.profile));
            this.count("peds as THPS3's own people");
        }
        // (round CASSETTE3, port decision D-95e - ports drop nothing) THPS3's own person keeps its own TriggerScript, as
        // THPS3 runs it: translated as run by a ped (scriptPort.PED - portScripts, with the animations of its set, which
        // the level's set script loads under THPS3's names), its waypoint links, no THUG2 ped logic (its script moves it
        // - as the career's goal peds since round T3PEDS). Before, every ped ran THUG2's ped AI (PED_WALK / PED_STAND)
        // in place of its own script: the skate shop's rasta stood still where THPS3's JKU_SkateShop_Ped01 walked him
        // round the shop. THUG2's stand-ins stay for the people THPS3 gave no script and those that aren't THPS3's own
        // (a model not found - they can't play THPS3's animations; the crowds and the pros are THPS3's own since round
        // T3PEDS, D-95f).
        const trigger = node.get("TriggerScript");
        const name = node.get("Name");
        if (script === null && own !== null && trigger instanceof Name && name instanceof Name) {
            this.ownScriptPeds.set(name.value, { script: trigger.value, set: own.set });
            this.count("peds running their own THPS3 scripts");
            return this.made(
                [
                    ...this.base(node, "Pedestrian"),
                    [key(n, "Type"), key(n, rig.type)],
                    ...this.flags(node),
                    [null, key(n, "NoPedLogic")],
                    [key(n, "skeletonName"), key(n, rig.skeleton)],
                    [key(n, "AnimName"), key(n, rig.anims)],
                    ...(rig.reference ? [[key(n, "ReferenceChecksum"), key(n, rig.reference)] as qb.Entry] : []),
                    [key(n, "profile"), key(n, profile)],
                    [key(n, "SuspendDistance"), 0],
                    [key(n, "lod_dist1"), 200],
                    [key(n, "lod_dist2"), 201],
                    ...(links ? [[key(n, "Links"), links] as qb.Entry] : []),
                ],
                node,
                scriptPort.PED,
            );
        }
        if (trigger instanceof Name)
            this.count("peds with a THPS3 script of their own run as THUG2's stand-ins (not THPS3's own people)");
        const entries: qb.Entry[] = [
            ...this.base(node, "Pedestrian"),
            [key(n, "Type"), key(n, rig.type)],
            ...this.flags(node),
            [key(n, "PedAI_Type"), key(n, "Stand")],
            [key(n, "skeletonName"), key(n, rig.skeleton)],
            [key(n, "AnimName"), key(n, rig.anims)],
            ...(rig.reference ? [[key(n, "ReferenceChecksum"), key(n, rig.reference)] as qb.Entry] : []),
            [key(n, "profile"), key(n, profile)],
            [key(n, "SuspendDistance"), 0],
            [key(n, "lod_dist1"), 200],
            [key(n, "lod_dist2"), 201],
            [key(n, "TriggerScript"), key(n, script || (walking ? PED_WALK : PED_STAND))],
        ];
        if (links) entries.push([key(n, "Links"), links]);
        this.count(what || (walking ? "walking peds" : "standing peds"));
        const s = new Struct(entries);
        this.ids.add(s);
        return s;
    }

    vehicle(node: Struct, model: string): Struct {
        // (round T3CARS) A THPS3 vehicle as THUG2's Vehicle with THPS3's own model on THPS3's car skeleton
        // (thps3_vehicles.ts: its wheels turned by THUG2's car physics as THPS3 turned them), running its own trigger
        // script along its own waypoints, made when THPS3 makes it (CreatedAtStart, else a script's Create), THPS3's
        // Type; no collision, rails or skitching (THPS3's models have none) - the skater meets THPS3's box
        // (ContactBoxMin / ContactBoxMax: the engine's car contact, CarPlant / CarBail / FlailLeft as THPS3.exe
        // 0x004AA4E0). Before the round: THUG2 look-alike car models running THUG2's Car_Generic01 for the cars THPS3
        // made at the start (the 45 it made later left out), LevelObjects for the rest.
        const n = this.names;
        const [clump] = this.port!.model(model)!;
        this.port!.carModels.set(model.toLowerCase(), model);
        this.madeVehicles += 1;
        const [lo, hi] = thps3Vehicles.contactBox(clump);
        const type = node.get("Type");
        const links = this.linksToWaypoints(node);
        this.count("vehicles (THPS3's models, Vehicles)");
        if (!node.hasFlag("CreatedAtStart")) this.count("vehicles made by THPS3's scripts");
        return this.made(
            [
                ...this.base(node, "Vehicle"),
                [key(n, "Type"), type instanceof Name ? type : key(n, "Car")],
                ...this.flags(node),
                [null, key(n, "NoCollision")],
                [null, key(n, "NoRail")],
                [null, key(n, "NoSkitch")],
                // (round BATCH12: its wheels turn by THPS3's rules - the engine's AutomobileDynamicsModule, THPS3.exe
                // 0x00484DB0: whole-degree spin, the arc step's steering, no body tilt)
                [null, key(n, "THPS3Wheels")],
                [key(n, "model"), thps3Vehicles.thug2Model(model)],
                [key(n, "skeletonName"), key(n, thps3Vehicles.SKELETON)],
                // (THPS3's vehicles move wherever the camera is: never suspended; THPS3's LOD models not used - every
                // object is drawn at full detail)
                [null, key(n, "NeverSuspend")],
                [key(n, "ContactBoxMin"), new Vector("vector", lo)],
                [key(n, "ContactBoxMax"), new Vector("vector", hi)],
                ...(links ? [[key(n, "Links"), links] as qb.Entry] : []),
            ],
            node,
            scriptPort.VEHICLE,
        );
    }

    animating(node: Struct): Struct {
        // THPS3's AnimatingObjects (skinned, animated by its own scripts): its crowds and its animals, each made as THPS3's
        // own (pedestrian()): its own model on its set's skeleton, running its own TriggerScript.
        // (round T3PEDS, port decision D-95f) An AnimatingObject whose model is one of THPS3's own sets brought (its
        // animload_ script is or runs one - Thps3Peds.isOwn: the crowds' Crowd_A..D / Crowd_Judge_A / B,
        // animload_crowd_a) is made so. Before, the crowds were THUG2's standing peds - a man or a woman by the name's
        // checksum.
        // (round T3ANIMALS, port decision D-105) The animals likewise (animload_Bird_A: the resting birds, the flying
        // birds the resting ones' scripts make, the geese, the parrot, the sharks). Before, the resting birds were THUG2's
        // pigeons / seagulls and the sharks THUG2's sharks running scripts of THUG2's levels (AU_Pigeon, SE2_Shark), and
        // the flying birds were left out.
        const n = this.names;
        const kind = nodes.typeOf(node, n);
        const own = node.get("model") ?? node.get("Model");
        if (typeof own === "string" && this.port?.peds?.isOwn(own)) return this.pedestrian(node);
        if (kind.startsWith("crowd")) {
            // (--thug2-peds: THPS3's own people not brought)
            const model =
                !kind.startsWith("crowd_judge") && qb.checksum(n.get(nameOf(node)) ?? "") & 1 ? "pedfem" : "crowd";
            return this.pedestrian(node, model, PED_STAND, "crowds as standing peds");
        }
        // (--thug2-peds, or a model whose set isn't brought - thps3_peds failures)
        return this.leftOut(`animated objects left out (THPS3's own models not brought: ${kind})`);
    }

    proxim(node: Struct): Struct {
        // A THPS3 proximity node (a sphere round the node: its script runs when the camera comes within `radius`, and
        // when it leaves - Airport's escalators swap static and moving steps, Canada's chimneys smoke): THUG2's own
        // ProximNode, as THPS3 has it (Type - Camera when THPS3 gives none -, radius in the level's units, flags). THUG2
        // runs its script on the way in and out with its Inside command telling which, so THPS3's `if inside` - in the
        // script or one it calls - is THUG2's own (the translator's proximInside), as in THUGPRO's THPS3 levels. Its
        // TriggerScript is set by portScripts once the script is known to be brought along.
        const n = this.names;
        const script = node.get("TriggerScript");
        const radius = node.get("radius");
        if (!(script instanceof Name) || !isNumberValue(radius))
            return this.leftOut("proximity nodes without a script / radius left out");
        this.proxims.push([nameOf(node), script.value]);
        this.scripts.add(script.value);
        this.count("proximity nodes");
        const type = node.get("Type");
        const s = new Struct([
            ...this.base(node, "ProximNode"),
            [key(n, "Type"), type instanceof Name ? type : key(n, "Camera")],
            ...this.flags(node),
            [key(n, "radius"), radius],
            // (round SCHCRASH) with THPS3's lifecycle - ProximAlwaysLive (the engine's proximity.h always_live): THPS3's
            // nodes start with the camera counted inside and run no script as they are made, and Kill / Create don't
            // switch them (THPS3.exe 0x004952D0 add, 0x00495440 switch - a byte its update 0x004954E0 never reads)
            [null, key(n, "ProximAlwaysLive")],
        ]);
        this.ids.add(s);
        return s;
    }
}

export function loadAnimsNs(own: readonly [string, string][] = [], loads: readonly string[] = []): string {
    // THUG2's load_level runs the level's load_level_anims (every THUG2 level has one): the peds' animations
    // (THPS6_human, Ped_Female) and THPS3's own people's and animals' (own: [script name, its NeverScript] -
    // thps3_peds.setScript: their skeletons and animations), and (round T3TUT3) `loads`, load scripts the overlay has
    // (the THPS3 skater clips the level's tricks play - core trick_clips.ts).
    const all = ["THPS6_human", "ped_female"].map((a) => `animload_${a}`);
    all.push(...own.map(([name]) => name), ...loads);
    const scripts = own.map(([, text]) => text).join("");
    return `${scripts}script load_level_anims {\n${all.map((a) => `    ${a} \n`).join("")}}\n`;
}

// The waypoints' SpawnObjScript plan (core path_spawns.ts planSpawns; round SHPPED). A path walked by one of the port's
// THUG2 stand-ins - THUG2's ped AI in place of THPS3's walkers, which runs THUG2's scripts, not THPS3's:
// STAND_IN_SCRIPTS - keeps its SpawnObjScript off, as before the round: whether THPS3's path scripts run on the
// stand-ins is the user's decision, not this round's. `standIn`: how many of `drop` are such waypoints.
export function planWaypointSpawns(
    converted: readonly Struct[],
    names: Names,
    usable: (script: number, context: scriptPort.Context) => boolean,
): pathSpawns.SpawnPlan & { standIn: number } {
    const standIns = new Set(STAND_IN_SCRIPTS.map(qb.checksum));
    // (round T3CARS: THPS3's vehicles drive with THPS3's own scripts and models - their paths' spawn scripts run. Before,
    // a THUG2 look-alike car running THUG2's Car_Generic01 was a stand-in: its paths' 119 spawn scripts were off)
    const isStandIn = (node: Struct): boolean => {
        const script = node.get("TriggerScript");
        return script instanceof Name && standIns.has(script.value);
    };
    const empty = new Struct([]);
    const ownWalkers = pathSpawns.pathContexts(
        converted.map((n) => (isStandIn(n) ? empty : n)),
        names,
    );
    // (the other walkers out; the waypoints stay - the walk goes through them)
    const standInWalked = pathSpawns.pathContexts(
        converted.map((n) => (isStandIn(n) || pathSpawns.walkerContext(n, names) === null ? n : empty)),
        names,
    );
    const walkedByStandIn = (n: Struct): boolean => {
        const name = n.get("Name");
        return name instanceof Name && standInWalked.has(name.value);
    };
    const plan = pathSpawns.planSpawns(
        converted.filter((n) => !walkedByStandIn(n)),
        names,
        usable,
        ownWalkers,
    );
    let standIn = 0;
    for (const n of converted) {
        if (!walkedByStandIn(n) || pathSpawns.pathScript(n) === null) continue;
        plan.drop.add(n);
        standIn += 1;
    }
    return { ...plan, standIn };
}

// (round T3INTRO) A level's intro scripts: the fields of its levels.qb master_level_list entry that THPS3's game flow
// spawns with SpawnLevelScript target=<field> (gameflow.qb: GameFlow_Startup's once_on_startup, GameFlow_End's
// once_on_exit - THPS3.exe 0x00422620 reads the entry's field), [field, script] for each the entry has.
export const INTRO_FIELDS = ["once_on_startup", "once_on_exit"] as const;
export function introScripts(entry: Struct | null): [string, number][] {
    const out: [string, number][] = [];
    for (const field of INTRO_FIELDS) {
        const script = entry?.get(field);
        if (script instanceof Name) out.push([field, script.value]);
    }
    return out;
}

// The THPS3 script files whose menus (CreateAndAttachMenu) are a level's own, besides its own .qb and levelOwnFiles: the
// level designers' shared files (THPS3's Data\Scripts <initials>_scripts.qb, sk3_scripts.qb, skutils.qb). (Round PORTGAP:
// what a level's scripts bring is every file's - core gameScriptFile; this list was core's DEFAULT_SOURCES.)
export const LEVEL_MENU_FILES: readonly string[] = [
    "cjr_scripts.qb",
    "jku_scripts.qb",
    "ajc_scripts.qb",
    "alf_scripts.qb",
    "bdj_scripts.qb",
    "cpf_scripts.qb",
    "js_scripts.qb",
    "sk3_scripts.qb",
    "skutils.qb",
];

// (round T3TUT) The THPS3 script files that are a level's own besides the level designers' (LEVEL_MENU_FILES): a file
// whose scripts the master_level_list entries name - a load script's calls, an entry's once_on_startup / once_on_exit -
// for this level's entry alone. The tutorials' tutorials.qb is one (Load_Tut's Tut_Startup, the entry's
// CPF_Tut_LoadingScript): its game - the chapters, their texts, the menu - runs in that level only, from its nodes'
// trigger scripts. A file serving several levels is not (lights.qb: every level's SetUp<level>Lights; game.qb's
// StartRunScript), nor levels.qb itself (the load scripts are THUG2's own there).
export function levelOwnFiles(levelsQ: QbFile, sources: readonly scriptPort.Source[], base: string): string[] {
    const c = qb.checksum;
    const byLevel = new Map<number, Set<number>>(); // load script -> the scripts its entry names
    const list = levelsQ.get("master_level_list");
    for (const v of Array.isArray(list) ? list : []) {
        if (!(v instanceof Struct)) continue;
        const load = v.get("load_script");
        if (!(load instanceof Name)) continue;
        const named = byLevel.get(load.value) ?? new Set<number>();
        for (const [command] of statements(levelsQ, load.value)) named.add(command);
        for (const key of ["once_on_startup", "once_on_exit"]) {
            const s = v.get(key);
            if (s instanceof Name) named.add(s.value);
        }
        byLevel.set(load.value, named);
    }
    // each file -> the levels whose entries name a script of it
    const served = new Map<string, Set<number>>();
    for (const [load, named] of byLevel) {
        for (const script of named) {
            const file = sources.find((s) => s.scripts.has(script));
            if (file === undefined || file.label === "levels.qb") continue;
            const levels = served.get(file.label) ?? new Set<number>();
            levels.add(load);
            served.set(file.label, levels);
        }
    }
    const mine = c(`Load_${base}`);
    return [...served]
        .filter(([, levels]) => levels.size === 1 && levels.has(mine))
        .map(([file]) => file)
        .sort(compareStr);
}

export function portScripts(
    port: Port,
    converted: Struct[],
    array: readonly QbValue[],
    kills: ReadonlyMap<number, string>,
    names: Names,
    level: string,
    base: string,
    player1: Struct | null,
    made: PortedNodes,
    extra: ExtraScripts = { provided: [], roots: [], replacing: new Map() },
    shown: readonly string[] = [],
    // (round T3INTRO: the level's intro scripts - its master_level_list entry's once_on_startup / once_on_exit: [field,
    // script])
    intro: readonly (readonly [string, number])[] = [],
): [Map<number, Buffer>, string | null, string, string, string[]] {
    // The level's scripts brought along (thug2-level-converter-core/level_port/script_port.ts) from its nodes' trigger scripts - the
    // sectors' and rails' (run by the skater), the made objects' (run by them) - and its start scripts: the scripts
    // THPS3's Load_<base> calls (Foun_Startup...) and the Player1 restart's trigger script (THPS3 runs it when the
    // skater starts: Foundry's sets the press up, makes the bucket). Those run from a setup script THUG2's load_level
    // calls (the level structure's setup_script). Trigger scripts that aren't brought along are taken off their nodes
    // (THUG2 runs a TriggerScript without checking it exists). Returns [{name: bytes}, the setup script as
    // NeverScript text or null, the THPS3 globals the scripts use as NeverScript text, a report line, (round T3TUT3) the
    // THPS3 skater clips its brought tricks play - core trick_clips.ts].
    if (port.level === null) throw new TypeError("no level source");
    const sources = port.levelSources ?? [...port.sources, port.level];
    const ownFiles = levelOwnFiles(port.levelsQ, port.sources, base);
    // (round T3TUT: the menus the level's scripts make - THPS3's menu system as THUG2 menus, thps3_menus.ts: the level's
    // own files' and the level designers' - LEVEL_MENU_FILES; round PORTGAP: what the scripts bring is no longer chosen by
    // file - core gameScriptFile)
    const menuFiles = new Set([...LEVEL_MENU_FILES, "level", ...ownFiles]);
    const menuNames = new Map<number, string>(names);
    for (const s of sources) for (const [k, v] of s.names) if (!menuNames.has(k)) menuNames.set(k, v);
    const menus = thps3Menus.menusOf(sources, (label) => menuFiles.has(label));
    const allNames = new Set<number>();
    for (const n of array) if (n instanceof Struct && n.get("Name") instanceof Name) allNames.add(nameOf(n));
    const nodeNames = new Set<number>();
    for (const n of converted) if (n.get("Name") instanceof Name) nodeNames.add(nameOf(n));
    // (the kill scripts and LoadTerrain are the node array text's own - nodes.nodeArrayNs)
    const provided = new Set<number>([
        ...kills.keys(),
        ...["LoadTerrain", PED_WALK, PED_STAND, CREATE_ONCE].map(qb.checksum),
        ...extra.provided, // (TPN-THPS3: THUGPRO's new scripts, added to the file after)
        qb.checksum(careerScripts.PLAY_CAM), // (free skate's PlaySkaterCamAnim - careerScripts.playCamNs, in the level text)
        qb.checksum(careerScripts.PANEL_MESSAGE), // (round T3COMP: free skate's messages - with its styles, in the level text)
        // (round REACH-T3GOALS2: free skate's KillMessages / ChangeLocalMessage - with the styles, in the level text)
        qb.checksum(careerScripts.KILL_MESSAGES_SCRIPT),
        qb.checksum(careerScripts.CHANGE_MESSAGE_SCRIPT),
        // (round T3TUT: THPS3's message commands themselves - every one rewritten to those scripts (freeSkateRewrites),
        // and the translator checks a rewritten statement under the source's name: skutils.qb's LaunchLocalMessage, a
        // THPS3 script of the name, was brought along, empty, by the tutorials' messages, and nothing ran it)
        ...careerScripts.MESSAGE_COMMANDS.map((m) => qb.checksum(m)),
        ...thps3Menus.providedScripts(menus, menuNames), // (round T3TUT: the menus' scripts, in the level text)
        // (round T3TUT2: TogglePanel - rewritten to THUG2's HUD scripts, careerScripts.panelRewrites; the translator
        // checks it under its own name)
        qb.checksum(careerScripts.TOGGLE_PANEL),
        // (round T3INTRO2: THPS3's score-goal commands - rewritten to the engine's (careerScripts
        // freeSkateCareerStateRewrites) - and SwitchToMenu, rewritten to the new front end's lists or a level menu
        // (thps3Menus.menuRewrites); the translator checks them under their own names)
        ...careerScripts.FREE_SKATE_STATE_COMMANDS.map((m) => qb.checksum(m)),
        qb.checksum("SwitchToMenu"),
    ]);
    // (round T1STATS) THPS3's menu commands as the port shows them (thps3Menus.menuRewrites: SwitchToMenu of the pause /
    // end-of-run / stats / save menus -> core switchToMenuRewrite with thps3_pause.ts SWITCHED_MENUS; the level's own
    // menus), in every translation of the level's scripts - free skate's and the career copy's: `provided` above, which
    // both take, keeps SwitchToMenu in either. Before, only free skate's had the rewrite: the career copy
    // (<level>_career.qb) kept THPS3's raw `SwitchToMenu menu=end_run_menu` - a command THUG2 hasn't, so nothing ran -
    // in StartRunScript (`if GotParam From_menu`, back from View Goal Movies) and EndGameGoalsComplete (`From_movies`) of
    // the 6 career levels that have them (can foun shp sub thps3_ap thps3_la).
    const menuCommandRewrites = thps3Menus.menuRewrites(menus, menuNames);
    const createOnce = createOnceRewrite(objectNodeNames(converted, names));
    // (round LEFTOUT34B: free skate's messages in THPS3's styles and its cut scenes' cameras, as the career's)
    const freeStyleGlobals = new Map<number, qb.QbValue>();
    for (const source of port.careerAllSources) for (const [k, v] of source.globals) freeStyleGlobals.set(k, v);
    port.levelMessageNames = new Map();
    const freeStyles = new careerScripts.MessageStyles(
        freeStyleGlobals,
        (v) => names.get(v) ?? `#${hex8(v)}`,
        port.levelMessageNames,
    );
    port.levelCameras = new Set();
    // (round LEFTOUT34B: MakeSkaterGoto by core's rule - script_port skaterGotoRewrite: kept where THUG2's skater has the
    // state; THPS3's holding states left out of its restarts' scripts)
    const holds = scriptPort.holdingStates(sources);
    const restarts = scriptPort.restartScripts(array);
    const skaterGoto = (current: () => number | null): ((toks: scriptPort.Tok[]) => scriptPort.Tok[] | null) =>
        skaterGotoRewrite(holds, restarts, current);
    // (round CASSETTE3, D-95e: THPS3's people running their own scripts - PortedNodes.ownScriptPeds - bring THPS3's
    // people's behaviours they call (sk3_pedscripts.qb, bdj_pedscripts.qb) and keep THPS3's animation commands that name an
    // animation of their sets, as the career's goal peds - careerScripts.animRewrites / PED_ANIM_COMMANDS)
    const ownPedAnims =
        made.ownScriptPeds.size && port.peds
            ? new Set(
                  [...new Set([...made.ownScriptPeds.values()].map((p) => p.set))].flatMap((set) => [
                      ...port.peds!.setAnimNames(set),
                  ]),
              )
            : null;
    // (round FSMENUS2, D-189) the level's calls of a helper of THUG2's pause menu that THPS3 defines - a panel, a fade,
    // chosen_leave_server... (core menu_screens.ts: no screen) - run THPS3's, under its own name thps3_src_<name> (the
    // content pipeline's level layer brings it); THUG2's pause menu keeps THUG2's
    const helperRenames = menuScreens.ownHelperRenames(
        "thps3",
        menuScreens.thug2MenuDefinitions(port.thug2.root),
        (n) => port.sources.some((s) => s.scripts.has(n)),
    );
    const freeTranslator = (): scriptPort.Translator => {
        const running: { tr: scriptPort.Translator | null } = { tr: null };
        running.tr = new scriptPort.Translator(
            sources,
            port.thug2,
            // (round PORTGAP: from every THPS3 script file but the skater's - core gameScriptFile; before, the level's own
            // files and the designers' - DEFAULT_SOURCES -, the intro's files for its translation and the peds' files for
            // the own-script peds)
            scriptPort.gameScriptFile,
            nodeNames,
            allNames,
            names,
            // (THPS3's rotation deceleration in THUG2's terms - thps3_rotation.ts)
            // (THPS3's ProximNodes are THUG2's: their scripts' `if inside` is THUG2's Inside command - proximInside; a
            // script called without arguments gets none, as THPS3 and THUGPRO call them - no inherited parameters since
            // round TPGOALS)
            {
                // (round CAREERGLOBALS: a global of THUG2's name is THPS3's own copy; round PORTGAP 4: every global it
                // brings - and the game's state, a global of THPS3's own files its scripts change, once for every level:
                // core levelLabels, the manifest's state_globals)
                scopeGlobals: "thps3",
                levelLabels: ["level"],
                // (round T3TUT3: THPS3's button glyphs as THUG2's button tags - careerScripts.buttonText)
                text: careerScripts.buttonText,
                // (round T3TUT3: a THPS3 trick handed on by name - the tutorials' Remap_Trickslot - is THPS3's, playing THPS3's
                // skater clips retargeted onto THUG2's skater by the content pipeline: core trick_clips.ts)
                trickClip: (clip) => trickClips.trickClipName("thps3", clip),
                // (round T4GOALS5: THPS3's exception commands are its objects' members, THPS3.exe 0x0048D9C0 - core
                // OBJECT_EXCEPTION_RENAMES)
                objectExceptions: true,
                provided,
                renames: helperRenames,
                proximInside: true,
                rewrites: careerScripts.freeSkateRewrites(
                    new Map([
                        ...ROTATION_REWRITES,
                        ...createOnce,
                        ...PAUSE_REWRITES,
                        ...(ownPedAnims !== null ? careerScripts.animRewrites(ownPedAnims) : []),
                        [qb.checksum("MakeSkaterGoto"), skaterGoto(() => running.tr?.translating ?? null)],
                        ...menuCommandRewrites,
                    ]),
                    freeStyles,
                    port.levelCameras,
                    // (round T3TUT2: the flags are the THPS3 career's - careerScripts.freeSkateFlagRewrites; the level's
                    // stat point and deck bits by the career's names, as its career copy's)
                    new Map(thps3Save.levelFlagConstants(level, true, true).map(([k, f]) => [qb.checksum(k), f])),
                ),
                shownPrefixes: shown,
                auditPart: "free skate",
                keptIn: [
                    ...FREE_SKATE_KEPT,
                    ...(ownPedAnims !== null ? careerScripts.PED_ANIM_COMMANDS : []),
                    ...careerScripts.FREE_SKATE_FLAG_COMMANDS, // (round T3TUT2: rewritten to the career's flags)
                ],
                // (round NODROP: a game object's stream commands kept - writeLevelQb's nodes.supportStreams gives the objects
                // that run them the component)
                components: { [scriptPort.OBJECT]: ["stream"] },
            },
        );
        return running.tr;
    };
    const tr = freeTranslator();
    const roots: [number, scriptPort.Context][] = [];
    for (const node of converted) {
        const script = node.get("TriggerScript");
        if (
            script instanceof Name &&
            !kills.has(script.value) &&
            ["levelgeometry", "railnode", "restart"].includes(nodes.classOf(node, names))
        ) {
            roots.push([script.value, scriptPort.SKATER]);
        }
    }
    for (const [, script, context] of made.triggers) roots.push([script, context]);
    for (const [, script] of made.proxims) roots.push([script, scriptPort.SKATER]); // (THUG2 runs it on the skater)
    const starts: number[] = [];
    for (const [command] of statements(port.levelsQ, qb.checksum(`Load_${base}`))) {
        if (tr.canBring(command)) starts.push(command);
    }
    const p1Script = player1?.get("TriggerScript");
    if (p1Script instanceof Name) starts.push(p1Script.value);
    for (const s of starts) roots.push([s, scriptPort.NONE]);
    // (round T3TUT: the scripts the level's menus run - its items' targets, the show handlers -, run as THPS3's menu
    // runs them: by no object)
    for (const s of thps3Menus.menuRoots(menus)) if (tr.canBring(s)) roots.push([s, scriptPort.NONE]);
    // (round FSMENUS, D-189: no pause list of the level's own in free skate - THUG2's pause menu; the T3TUT2 / T3TUT3
    // lists' item scripts are no roots)
    // (TPN-THPS3: the THPS3 scripts THUGPRO's new nodes and scripts use)
    for (const [s, context] of extra.roots) if (tr.canBring(s)) roots.push([s, context]);
    // The waypoints' SpawnObjScript (round SHPPED, as THAW's - core path_spawns.ts): kept for the scripts that can run
    // for the objects walking the path - THUG2's own or brought along here (free skate and the career copy: `roots`) -
    // and taken off the others
    const spawnUsable = (script: number, context: scriptPort.Context): boolean =>
        tr.scriptAvailable(script) && (!port.thug2.scripts.has(script) || tr.thug2ScriptOk(script, [context]));
    const spawns = planWaypointSpawns(converted, names, spawnUsable);
    roots.push(...spawns.roots);
    made.counts.set("waypoint scripts kept (SpawnObjScript)", spawns.kept);
    made.counts.set("waypoint scripts on THUG2 stand-ins' paths (taken off)", spawns.standIn);
    made.counts.set("waypoint scripts nothing can run (taken off)", pathSpawns.dropSpawns(spawns) - spawns.standIn);
    // (round TRIGGERONLY: every script of the level's TriggerScripts list, run or not - THPS3's engine only unloads the
    // scripts by the list, 0x0042C720; the ones no kept node runs are THPS3's leftovers, brought all the same with the
    // list: core keptRoots)
    const triggerContexts = new Map(made.triggers.map(([, script, context]) => [script, context] as const));
    const out = tr.run(roots, tr.keptRoots(scriptPort.TRIGGER_SCRIPTS, triggerContexts));
    // (round T3INTRO) The level's intro scripts - its levels.qb master_level_list entry's once_on_startup / once_on_exit,
    // which THPS3's game flow spawns on the skater (gameflow.qb GameFlow_Startup / GameFlow_End: SpawnLevelScript,
    // THPS3.exe 0x00422620) and steps until they end (IntroScriptFinished): brought - the career levels' StartRunScript /
    // EndRunScript are goal_scripts.qb's, which reach comp_scripts.qb's CompIntroSequence / CompEndSequence - in a
    // translation of their own roots, merged into free skate's. The level structure names the ones brought (port.levelIntro -> levels.json -> core ported_levels.ts),
    // the engine runs them (src/game/skate/level_intro_script.h).
    port.levelIntro = {};
    port.levelIntroReport = "";
    if (intro.length) {
        const introTr = freeTranslator();
        const introRoots = intro
            .filter(([, s]) => introTr.canBring(s))
            .map(([, s]): [number, scriptPort.Context] => [s, scriptPort.SKATER]);
        const introOut = introTr.run(introRoots);
        let conflicts = 0;
        for (const [k, code] of introOut) {
            const there = out.get(k);
            if (there !== undefined && !there.equals(code)) conflicts += 1;
            else out.set(k, code);
        }
        for (const g of introTr.usedGlobals) tr.usedGlobals.add(g);
        for (const [k, v] of introTr.trickClips) if (!tr.trickClips.has(k)) tr.trickClips.set(k, v);
        for (const [k, v] of introTr.leftOut) tr.leftOut.set(k, (tr.leftOut.get(k) ?? 0) + v);
        const named: string[] = [];
        for (const [field, s] of intro) {
            const text = qb.nameText(s, menuNames);
            if (out.has(s)) {
                port.levelIntro[field] = text;
                named.push(`${field}=${text}`);
            } else named.push(`${field}=${text} (not brought)`);
        }
        port.levelIntroReport = `intro scripts: ${named.join(", ")} (${introOut.size} scripts${conflicts ? `, ${conflicts} translated otherwise kept as the level's` : ""}; left out ${[
            ...introTr.leftOut.values(),
        ].reduce((a, b) => a + b, 0)}${
            introTr.leftOut.size
                ? `: ${[...introTr.leftOut]
                      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
                      .map(([k, v]) => `${k} x${v}`)
                      .join(", ")}`
                : ""
        })`;
    }
    // (round CASSETTE3) the animations the own-script peds' scripts play, per set: the level's set scripts load them
    // (round ANIMAUDIT: and the scripts the waypoints of their paths run on them - Cruise Ship's loungers lie down to
    // sunbathe at one)
    const onPath = new Map<number, number[]>();
    for (const [object, script] of pathSpawns.pathRunners(array, names))
        onPath.set(object, [...(onPath.get(object) ?? []), script]);
    made.ownSetAnims.clear();
    for (const [name, p] of made.ownScriptPeds) {
        const set = made.ownSetAnims.get(p.set) ?? new Set<number>();
        for (const a of careerScripts.pedAnims(out, [p.script, ...(onPath.get(name) ?? [])], tr.globals, port.thug2))
            set.add(a);
        made.ownSetAnims.set(p.set, set);
    }
    // (round LEFTOUT34B: free skate's message styles - a THPS3 global of a THUG2 script's name is never brought, as the
    // career's below)
    for (const g of [...tr.usedGlobals]) if (port.thug2.scripts.has(g)) tr.usedGlobals.delete(g);
    port.levelStylesNs = freeStyles.stylesNs();
    // THPS3's career: the same roots through the career's copy of the scripts (thps3_career_scripts.ts) - the scripts
    // that come out different or new go into the career's .qb only (cmdConvert), the level's stay as they are
    port.careerScripts = new Map();
    port.careerGlobals = "";
    port.careerReport = "";
    port.careerStylesNs = "";
    port.careerMessageNames = new Map();
    port.careerPeds = [];
    port.careerPedReport = "";
    port.linkGapReport = "";
    let careerAll = new Map<number, Buffer>(); // (the career copy's scripts, when the level has one)
    port.careerCameras = new Set();
    // (round WATERKILL) The kill zones' trigger scripts: free skate writes each as one THUG2 kill command line (core
    // nodes.killCommands: the script read for free skate, or THUGPRO's TP-76 kill zone) and the career used it as it
    // was. In a ported career the source game's scripts decide (THUGPRO's kill zones are its levels' net games'): the
    // career translates every one THPS3 defines again from THPS3's body - its copy of the level's career scripts
    // (careerEdit's decided conditions), run on the skater as a trigger - and its copy replaces the level's in the
    // career only. One THUGPRO added (no THPS3 body: canBring false) stays the level's.
    const killZoneSet = new Set<number>();
    for (const node of converted) {
        const script = node.get("TriggerScript");
        if (script instanceof Name && kills.has(script.value)) killZoneSet.add(script.value);
    }
    const killZoneRoots: [number, scriptPort.Context][] = [...killZoneSet]
        .sort((a, b) => a - b)
        .map((s) => [s, scriptPort.SKATER]);
    if (port.careerLevel !== null) {
        const careerLevel = port.careerLevel;
        const careerNames = new Map(names);
        // (round REACH-T3GOALS: the career's node array - free skate's and the goal layer's pick-ups, Port's
        // careerPickupNodes: before, every `Create name=<pick-up>` of CreateTrickPoints2 / CreateDeckIcon /
        // CreateSecretTape was left out as a node the level hasn't)
        const careerNodeNames = new Set([...nodeNames, ...port.careerPickupNodes]);
        // (round GOALFLOW: THPS3's message styles, as THUG2 scripts - careerScripts.MessageStyles)
        const styleGlobals = new Map<number, qb.QbValue>();
        for (const source of port.careerSources) for (const [k, v] of source.globals) styleGlobals.set(k, v);
        const styles = new careerScripts.MessageStyles(
            styleGlobals,
            (v) => careerNames.get(v) ?? `#${hex8(v)}`,
            port.careerMessageNames,
        );
        const translator = (
            names: Names,
            ped: ReadonlySet<number> | null = null,
            part = "career",
        ): scriptPort.Translator => {
            const running: { tr: scriptPort.Translator | null } = { tr: null };
            running.tr = new scriptPort.Translator(
                port.careerLevelSources ?? [...port.careerSources, careerLevel],
                port.thug2,
                // (round PORTGAP: from every THPS3 script file but the skater's - core gameScriptFile; before, free skate's
                // files, the goal layer's - GOAL_SOURCES, D-146 -, the run's career block, the peds' files for a goal ped's
                // own scripts, the competitions' for a competition level and each part's own file)
                scriptPort.gameScriptFile,
                careerNodeNames,
                allNames,
                names,
                {
                    scopeGlobals: "thps3", // (round CAREERGLOBALS)
                    levelLabels: ["level"], // (round PORTGAP 4: the game's state once - core levelLabels)
                    text: careerScripts.buttonText, // (round T3TUT3: THPS3's button glyphs - buttonText)
                    objectExceptions: true, // (round T4GOALS5: core OBJECT_EXCEPTION_RENAMES)
                    // (round PUSHPED, D-108: THPS3's skater states - Ped_FallForSkater's SkaterPushPed - are the career's
                    // skater layer's, by name - core skaterGotoRewrite's comment)
                    skaterLayer: true,
                    // (round WATERKILL: not the kill zones' trigger scripts - THPS3's own in the career, killZoneRoots)
                    provided: [...provided]
                        .filter((s) => !killZoneSet.has(s))
                        .concat(careerScripts.CAREER_PROVIDED)
                        // (round T3CAS5: the secrets' script, translated apart - secretsOut - and called by the
                        // competitions' gold sequences)
                        .concat(part === SECRETS_PART ? [] : [qb.checksum(careerScripts.SECRETS_SCRIPT)]),
                    renames: port.careerRenames,
                    proximInside: true,
                    rewrites: careerScripts.careerRewrites(
                        level,
                        port.careerGoals,
                        new Map([
                            ...ROTATION_REWRITES,
                            ...createOnce,
                            ...PAUSE_REWRITES,
                            ...(ped !== null ? careerScripts.animRewrites(ped) : []),
                            ...careerScripts.cameraRewrites(port.careerCameras),
                            [qb.checksum("MakeSkaterGoto"), skaterGoto(() => running.tr?.translating ?? null)],
                            ...menuCommandRewrites, // (round T1STATS: as free skate's)
                        ]),
                        styles,
                        port.careerTrickNames,
                        // (round T3CHEATS2: the level bits the career keeps as its flags - every career level's stat
                        // point and deck bits: a bit of a pick-up the level lacks reads clear, as THPS3's)
                        new Map(thps3Save.levelFlagConstants(level, true, true).map(([k, f]) => [qb.checksum(k), f])),
                    ),
                    shownPrefixes: shown,
                    // (the cut scenes' and messages' commands - careerScripts.CAREER_KEPT; the peds' own scripts:
                    // THPS3's animation commands too - careerScripts.PED_ANIM_COMMANDS)
                    keptIn: [
                        ...SAME_AS_THUG2,
                        ...careerScripts.CAREER_KEPT,
                        ...(port.careerCompRoots.length ? careerScripts.COMP_KEPT : []),
                        ...(ped !== null ? careerScripts.PED_ANIM_COMMANDS : []),
                        // (round T3CAS5: THPS3's global flags, rewritten to the career's - careerScripts.FLAG_COMMANDS;
                        // the translator tests the statement's own name against LEFT_OUT, so they're kept in)
                        ...[...careerScripts.FLAG_COMMANDS.keys()].map((n) => n.toLowerCase()),
                    ],
                    // (the drop audit's part: the career peds' first run is replaced by their second)
                    auditPart: part,
                    components: { [scriptPort.OBJECT]: ["stream"] }, // (round NODROP: as free skate's)
                },
            );
            return running.tr;
        };
        // (round COMPS: the scripts a competition's sequences hand to the skater - careerScripts.skaterHandOffs - are
        // the skater's roots too: COMP_KEPT keeps those statements, and nothing else would bring their scripts)
        if (port.careerCompRoots.length) {
            const bodies = new Map<number, scriptPort.Tok[]>();
            for (const src of port.careerSources)
                for (const [k, v] of src.scripts) if (!bodies.has(k)) bodies.set(k, v);
            port.careerCompRoots = careerScripts.skaterHandOffs(port.careerCompRoots, bodies);
        }
        const careerTr = translator(careerNames);
        // (round WATERKILL: and the kill zones' trigger scripts - killZoneRoots)
        const killRoots = killZoneRoots.filter(([s]) => careerTr.canBring(s));
        // (and the scripts THPS3's GameStart / EndGame run around the goals' cameras - thps3Career.goalScriptNames: the
        // goals script names them, the classic intro runs them)
        const goalScriptRoots: [number, scriptPort.Context][] = [
            ...port.careerGoalScripts.map((s): [number, scriptPort.Context] => [s, scriptPort.NONE]),
            ...port.careerCompRoots.map((s): [number, scriptPort.Context] => [s, scriptPort.SKATER]),
            // (round TWINTH29: the level's once_on_exit, EndRunScript, runs on the skater - THPS3's game flow spawns it with
            // SpawnLevelScript, 0x00422620, which makes the script with the current skater as its object (0x00427440's
            // third argument, 0x004384D0), as the engine's SpawnLevelScript does (level_intro_script.cpp). Its EndGame and
            // CPF_NewTrickspotStuff call the skater's own commands - SparksOn / SparksOff, SwitchOnBoard, DoFlash,
            // Obj_MoveToNode - which a translation with no object left out. StartRunScript and the run start's block keep
            // no object: the career's host runs them in a spawned script, ported_careers.ts ported_career_own_run_start)
            ...port.careerRunScripts.map((s): [number, scriptPort.Context] => [
                s,
                s === qb.checksum(careerScripts.END_RUN_SCRIPT) ? scriptPort.SKATER : scriptPort.NONE,
            ]),
            ...port.careerPickupRoots.map((s): [number, scriptPort.Context] => [s, scriptPort.OBJECT]),
        ];
        // (round CASSETTE3, ANIMAUDIT: what a person runs - its own script, a waypoint's on its path - is the career
        // peds', pedTr below, which keeps their animations; this copy leaves them out)
        const pedRoots = roots.filter(([, context]) => context === scriptPort.PED);
        const careerOut = careerTr.run([
            ...roots.filter(([, context]) => context !== scriptPort.PED),
            ...killRoots,
            ...goalScriptRoots.filter(([s]) => careerTr.canBring(s)),
        ]);
        // (round T3CHEATS2: THPS3's Reset Level Goals - careerScripts.RESET_GOALS_SCRIPT, from its game.qb - in every
        // career level's copy, its CareerLevelIs branches decided for this level; the pause menu's item runs it)
        const resetTr = translator(careerNames, null, "career reset goals");
        const resetRoot = qb.checksum(careerScripts.RESET_GOALS_SCRIPT);
        if (port.thug2.scripts.has(resetRoot))
            throw new FormatError(`${careerScripts.RESET_GOALS_SCRIPT}: THUG2 has a script of that name`);
        if (!resetTr.canBring(resetRoot))
            throw new FormatError(`${base}: ${careerScripts.RESET_GOALS_SCRIPT} not found in THPS3's scripts`);
        for (const [k, code] of resetTr.run([[resetRoot, scriptPort.NONE]]))
            if (!careerOut.has(k)) careerOut.set(k, code);
        for (const g of resetTr.usedGlobals) careerTr.usedGlobals.add(g);
        const lostGoalScripts = goalScriptRoots.filter(([s]) => !careerTr.canBring(s)).length;
        if (lostGoalScripts) throw new FormatError(`${base}: ${lostGoalScripts} goal parameter script(s) not found`);
        // (round CAREER3c: THPS3's peds whose own scripts reach a goal's Got_ script keep them in the career -
        // careerScripts.goalPeds. Their scripts are translated apart, as run by a ped (scriptPort.PED), keeping THPS3's
        // animation commands that name an animation of THPS3's people's sets; a first run with every converted ped's
        // THPS3 TriggerScript finds them, the second translates theirs)
        const pedScripts = new Map<number, number>();
        const objectScripts = new Map<number, number>(); // (every object node's: the ones a ped's script may start)
        const pedSets = new Map<number, string>(); // ped -> its THPS3 animation set (THPS3's own people only)
        for (const n of array) {
            if (!(n instanceof Struct) || !(n.get("Name") instanceof Name) || !nodeNames.has(nameOf(n))) continue;
            const s = n.get("TriggerScript");
            // (round T3PEDS: THPS3's people - its Pedestrian / Pedestrian_Pro nodes and the AnimatingObjects made its own
            // people, PortedNodes.animating: the crowds)
            const cls = nodes.classOf(n, names);
            const person = cls === "pedestrian" || cls === "pedestrian_pro" || made.ownScriptPeds.has(nameOf(n));
            if ((person || OBJECT_CLASSES.has(cls)) && s instanceof Name) objectScripts.set(nameOf(n), s.value);
            if (!person || !(s instanceof Name)) continue;
            pedScripts.set(nameOf(n), s.value);
            const model = n.get("model") ?? n.get("Model");
            const own = typeof model === "string" && port.peds ? port.peds.resolve(model) : null;
            if (own !== null) pedSets.set(nameOf(n), own.set);
        }
        const animsOf = (sets: Iterable<string>): Set<number> =>
            new Set([...new Set(sets)].flatMap((set) => [...(port.peds?.setAnimNames(set) ?? [])]));
        const pedRoot = (s: number): [number, scriptPort.Context] => [s, scriptPort.PED];
        const probe = translator(new Map(names), animsOf(pedSets.values()), "career peds").run(
            [...pedScripts.values()].map(pedRoot),
        );
        // (round CASSETTE3, D-95e: and every ped the level runs with its own script - PortedNodes.ownScriptPeds -, in the
        // career's copy of its scripts too)
        const goalPeds = [
            ...new Set([
                ...careerScripts.goalPeds(new Map([...careerOut, ...probe]), pedScripts, objectScripts),
                ...[...made.ownScriptPeds.keys()].filter((p) => pedScripts.has(p)),
            ]),
        ];
        const pedTr = translator(
            careerNames,
            animsOf(goalPeds.flatMap((p) => (pedSets.has(p) ? [pedSets.get(p)!] : []))),
            "career peds",
        );
        const pedOut = pedTr.run([
            ...goalPeds.map((p) => pedRoot(pedScripts.get(p)!)),
            ...pedRoots.filter(([s]) => pedTr.canBring(s)),
        ]);
        let pedConflicts = 0;
        for (const [k, code] of pedOut) {
            const there = careerOut.get(k);
            if (there !== undefined && !there.equals(code)) pedConflicts += 1;
            else careerOut.set(k, code);
        }
        // (round T3COMP) THPS3's level unlock - the career's unlock_script (thps3Career.UNLOCK_SCRIPT), which the pipeline
        // runs at the run's end with the opened level's name: translated on its own (roots of its own) into the career's .qb
        const unlockOut = translator(careerNames, null, "career unlock").run([
            [qb.checksum(thps3Career.UNLOCK_SCRIPT), scriptPort.NONE],
        ]);
        if (!unlockOut.has(qb.checksum(thps3Career.UNLOCK_SCRIPT)))
            throw new FormatError(`${base}: THPS3's ${thps3Career.UNLOCK_SCRIPT} not translated`);
        for (const [k, code] of unlockOut) {
            const there = careerOut.get(k);
            if (there !== undefined && !there.equals(code)) pedConflicts += 1;
            else careerOut.set(k, code);
        }
        // (round T3CAS5) THPS3's secrets - Goal_UnlockingSecrets and the scripts SecretScripts names (UnlockNextSecret runs
        // them: careerScripts.UNLOCK_NEXT_SECRET) - translated on their own, into the career's
        // .qb: the competitions' gold sequences call it, and the run's end (the career's secrets_script)
        if (port.careerSecrets.length) {
            const secretsOut = translator(careerNames, null, SECRETS_PART).run([
                [qb.checksum(careerScripts.SECRETS_SCRIPT), scriptPort.NONE],
                ...port.careerSecrets.map((n): [number, scriptPort.Context] => [qb.checksum(n), scriptPort.NONE]),
            ]);
            if (!secretsOut.has(qb.checksum(careerScripts.SECRETS_SCRIPT)))
                throw new FormatError(`${base}: THPS3's ${careerScripts.SECRETS_SCRIPT} not translated`);
            for (const [k, code] of secretsOut) {
                const there = careerOut.get(k);
                if (there !== undefined && !there.equals(code)) pedConflicts += 1;
                else careerOut.set(k, code);
            }
        }
        port.careerPeds = goalPeds.map((p) => ({
            name: p,
            script: pedScripts.get(p)!,
            anims: careerScripts.pedAnims(
                careerOut,
                [pedScripts.get(p)!, ...(onPath.get(p) ?? [])],
                pedTr.globals,
                port.thug2,
            ),
        }));
        // Their career copies (the career's .qb's node array - PortedCareer_AddNodes, career-framework R7: a node of a
        // level node's name replaces it): the level's ped node with THPS3's TriggerScript in place of THUG2's ped AI and
        // THPS3's links (by name), and each set's animations under THPS3's names those scripts play
        // (Thps3Peds.careerSetScript, in place of the level's animload_ script of the set).
        port.careerPedNodes = [];
        port.careerPedAnims = "";
        const thps3ByName = new Map<number, Struct>();
        for (const n of array) if (n instanceof Struct && n.get("Name") instanceof Name) thps3ByName.set(nameOf(n), n);
        const convertedByName = new Map<number, Struct>();
        for (const n of converted) if (n.get("Name") instanceof Name) convertedByName.set(nameOf(n), n);
        const setAnims = new Map<string, Set<number>>();
        const pedLines: string[] = [];
        for (const p of port.careerPeds) {
            const node = convertedByName.get(p.name);
            const thps3Node = thps3ByName.get(p.name)!;
            const text = qb.nameText(p.name, names);
            if (node === undefined || node.get("Class") === undefined) {
                pedLines.push(`${text}: not converted`);
                continue;
            }
            const model = thps3Node.get("model") ?? thps3Node.get("Model");
            const own = typeof model === "string" && port.peds ? port.peds.resolve(model) : null;
            if (own === null) {
                pedLines.push(
                    `${text}: not THPS3's own person (THUG2's stand-in can't play THPS3's animations) - left out`,
                );
                continue;
            }
            const set = setAnims.get(own.set) ?? new Set<number>();
            for (const a of p.anims) set.add(a);
            setAnims.set(own.set, set);
            const links = thps3Node.get("Links");
            const linked = Array.isArray(links)
                ? links.flatMap((v) => {
                      const to = typeof v === "number" ? array[v] : undefined;
                      return to instanceof Struct && to.get("Name") instanceof Name && nodeNames.has(nameOf(to))
                          ? [to.get("Name") as Name]
                          : [];
                  })
                : [];
            // (round T3PEDS: no THUG2 ped logic - its script moves it. THUG2's ped_add_components makes the ped-logic
            // component unless NoPedLogic, and that component owns the ped's position: the level node's
            // `PedAI_Type=Stand` held Airport's pickpockets where they stood while their THPS3 scripts ran
            // Obj_FollowPathLinked / Obj_StartAlongPath - they played GunRun on the spot. THPS4's peds running their
            // own scripts are made so - thps4_scripts.ts scriptedPed.)
            const entries: qb.Entry[] = node.entries.filter(
                ([k, v]) =>
                    (k === null && !(v instanceof Name && v.value === qb.checksum("NoPedLogic"))) ||
                    (k !== null &&
                        k.value !== qb.checksum("TriggerScript") &&
                        k.value !== qb.checksum("Links") &&
                        k.value !== qb.checksum("PedAI_Type")),
            );
            entries.push([null, key(names, "NoPedLogic")]);
            entries.push([key(names, "TriggerScript"), new Name(p.script)]);
            if (linked.length) entries.push([key(names, "Links"), linked]);
            port.careerPedNodes.push(qb.toNs(new Struct(entries), names, 1));
            pedLines.push(`${text}: ${qb.nameText(p.script, names)}`);
        }
        const anims: string[] = [];
        for (const [set, wanted] of [...setAnims].sort((a, b) => compareStr(a[0], b[0]))) {
            const [, script, added, missing] = port.peds!.careerSetScript(set, wanted, names);
            port.careerPedAnims += script;
            anims.push(
                `${set} +${added.length}` +
                    (missing.length
                        ? `; as its idle (not the set's): ${missing.map((m) => qb.nameText(m, names)).join(", ")})`
                        : ""),
            );
        }
        careerAll = careerOut;
        port.careerPedReport =
            `career peds (their own THPS3 scripts - every one the level runs, and those reaching a goal): ${pedLines.join(", ") || "none"}` +
            (pedConflicts ? `; ${pedConflicts} scripts run by the skater too (theirs kept)` : "") +
            (anims.length ? `; animations: ${anims.join(", ")}` : "");
        // (a script THUGPRO's version replaces in network games - TPN-THPS3-5, netSplit - is THPS3's in the career: its
        // career copy where the career's differs from the level's)
        for (const [k, code] of careerOut) if (!out.get(k)?.equals(code)) port.careerScripts.set(k, code);
        // (the goal peds' scripts are the career's too - their translator's globals go into the career's .qb with the
        // rest: before round THPS3GOALS part 3 they were dropped, and a call naming one - sk3_pedscripts'
        // `ImpressPed_Startup GrommetParams` - ran without its parameters: `Obj_PlayAnim Anim=<Idle2toIdle>` played no
        // animation, which THUG2 times by its set's own header - a range the timeline can't wrap)
        const pedGlobals = [...pedTr.usedGlobals].filter((g) => !careerTr.usedGlobals.has(g));
        for (const g of pedGlobals) careerTr.usedGlobals.add(g);
        // (a THPS3 global of a THUG2 script's name is never brought - THPS3's message styles are structures, THUG2's
        // scripts of the same names - panel_message_goal - that messageRewrite's create_panel_message runs: the rule
        // for every name the game's start-up files define, core Translator.globalsNs / Thug2.startUpDefines)
        port.careerPedReport += `; the peds' own globals: ${pedGlobals.length}${
            pedGlobals.length ? ` (${pedGlobals.map((g) => qb.nameText(g, names)).join(", ")})` : ""
        }`;
        port.careerGlobals = careerTr.globalsNs();
        port.careerStylesNs = styles.stylesNs();
        const leftOut = new Map(careerTr.leftOut);
        for (const [k, v] of pedTr.leftOut) leftOut.set(k, (leftOut.get(k) ?? 0) + v);
        const careerLeft = [...leftOut].sort((a, b) => b[1] - a[1] || compareStr(a[0], b[0]));
        port.careerReport =
            `career copy: ${port.careerScripts.size} scripts the career's .qb replaces or adds (left out: ` +
            `${careerLeft.map(([k, v]) => `${k} x${v}`).join(", ")}); kill zones run as THPS3's: ${killRoots.length}`;
    }
    // (the gaps that end by their start node's link - careerScripts.linkGapEnds: their start nodes, and whether the
    // converted node kept THPS3's Links - convertNodeArray keeps the sector nodes' since round CAREER3e)
    const nodeByName = new Map<number, Struct>();
    for (const n of converted) if (n.get("Name") instanceof Name) nodeByName.set(nameOf(n), n);
    const gapEnds = careerScripts.linkGapEnds(new Map([...out, ...careerAll]));
    let gapStarts = 0;
    const gapLost: string[] = [];
    for (const n of array) {
        if (!(n instanceof Struct) || !(n.get("Name") instanceof Name)) continue;
        const node = nodeByName.get(nameOf(n));
        const links = n.get("Links");
        if (node === undefined || !Array.isArray(links)) continue;
        const ends = links.some((v) => {
            const to = typeof v === "number" ? array[v] : undefined;
            if (!(to instanceof Struct) || !(to.get("Name") instanceof Name)) return false;
            const script = nodeByName.get(nameOf(to))?.get("TriggerScript");
            return script instanceof Name && gapEnds.has(script.value);
        });
        if (!ends) continue;
        gapStarts += 1;
        if (node.get("Links") === undefined) gapLost.push(qb.nameText(nameOf(n), names));
    }
    port.linkGapReport =
        `link gap starts (their links end a gap): ${gapStarts}` +
        (gapLost.length ? `; without their Links: ${gapLost.join(", ")}` : "; all keep their Links");
    // (TPN-THPS3 `set` scripts: THUGPRO's versions of THPS3 scripts ours brings, in network games only - THPS3's
    // elsewhere (thugproNew.netSplit); a script ours hasn't is reported)
    const missing: string[] = [];
    // (round PORTGAP 4: THUGPRO's scripts name THPS3's globals by the names the level declares them - scopedScript)
    if (extra.tp !== undefined) extra.tp.scope = (code) => tr.scopeCompiled(code);
    for (const [s, code] of extra.replacing) {
        const ours = out.get(s);
        if (ours === undefined) missing.push(qb.nameText(s, names));
        else
            for (const [k, v] of thugproNew.netSplit(
                s,
                ours,
                thugproNew.scopedScript(code, extra.tp?.scope ?? null),
                names,
            )) {
                out.set(k, v);
                // (the names the level's file writes for its checksums: THUGPRO's are taken from here)
                const text = names.get(k);
                if (text !== undefined) extra.tp?.names.set(k, text);
            }
    }

    const available = (script: number): boolean =>
        out.has(script) || port.thug2.scripts.has(script) || provided.has(script);

    const trigger = qb.checksum("TriggerScript");
    let dropped = 0;
    for (const node of converted) {
        const script = node.get("TriggerScript");
        if (script instanceof Name && !available(script.value)) {
            node.remove("TriggerScript");
            dropped += 1;
        }
    }
    const byName = new Map<number, Struct>();
    for (const n of converted) if (n.get("Name") instanceof Name) byName.set(nameOf(n), n);
    for (const [nodeName, script] of made.triggers) {
        const node = byName.get(nodeName);
        if (node !== undefined && available(script)) node.entries.push([new Name(trigger), new Name(script)]);
    }
    // the proximity nodes: their script when it's brought along and does something; without one, left out (a
    // placeholder keeps the Links)
    let proxims = 0;
    // (what they hide: thug2-level-converter-core proxim_hide.ts, on the written level - noHideFolder)
    for (const [nodeName, script] of made.proxims) {
        const node = byName.get(nodeName);
        if (node === undefined) continue;
        const code = out.get(script);
        if (code !== undefined && scriptPort.doesSomething(code)) {
            node.entries.push([new Name(trigger), new Name(script)]);
            proxims += 1;
        } else {
            node.entries.splice(0, node.entries.length, [key(names, "Class"), key(names, "LeftOut")]);
        }
    }
    let setup: string | null = null;
    // (round T3TUT) Not the start restart's own TriggerScript when THUG2 starts the skater on that node: THUG2 runs it on
    // the skater there itself (ResetSkaters at every run's start - Rider::jump_to_spawn), as THPS3 does at its start -
    // run from the setup too it ran twice (the tutorials' menu made twice). THUG2's start: the first restart whose
    // restart_types lists Player1 (Skate::warp_to_restart 0x00566100).
    const thug2Start = converted.find((n) => {
        const types = n.get("restart_types");
        return (
            nodes.classOf(n, names) === "restart" &&
            Array.isArray(types) &&
            types.some((t) => t instanceof Name && t.value === qb.checksum("Player1"))
        );
    });
    const startsThere =
        thug2Start !== undefined &&
        player1 !== null &&
        thug2Start.get("Name") instanceof Name &&
        player1.get("Name") instanceof Name &&
        nameOf(thug2Start) === nameOf(player1);
    const run = starts.filter((s) => out.has(s) && !(startsThere && p1Script instanceof Name && s === p1Script.value));
    if (run.length) {
        setup = `script ${level}_setup {\n${run.map((s) => `    SpawnScript ${qb.nameText(s, names)} \n`).join("")}}\n`;
    }
    const worst = [...tr.leftOut].sort((a, b) => b[1] - a[1]);
    let bytes = 0;
    for (const code of out.values()) bytes += code.length;
    let leftOutCount = 0;
    for (const v of tr.leftOut.values()) leftOutCount += v;
    const report =
        (missing.length ? `TPN-THPS3: set on scripts ours hasn't (not added): ${missing.join(", ")}\n  ` : "") +
        `scripts: ${out.size} brought along (${bytes} bytes), ${dropped} trigger scripts not; ${proxims} proximity ` +
        "nodes watching; " +
        `made ${valueText(made.counts)}; ` +
        `left out ${leftOutCount} statements: ` +
        worst
            .slice(0, 12)
            .map(([k, v]) => `${k} x${v}`)
            .join(", ") +
        (port.levelIntroReport ? `; ${port.levelIntroReport}` : "");
    // (TPN-THPS3: the globals THUGPRO's scripts name - THPS3's brought along, THUGPRO's own written; THUG2's kept)
    let tpGlobals = "";
    if (extra.tp !== undefined) {
        // (round STARTNAMES: and never a name the game's start-up files define - core Thug2.startUpDefines)
        for (const k of extra.tp.thps3Globals) if (!port.thug2.startUpDefines(k)) tr.usedGlobals.add(k);
        tpGlobals = thugproNew.globalsNs(extra.tp, names, { has: (k) => port.thug2.startUpDefines(k) });
    }
    // (round T3TUT: the level's menus - thps3_menus.ts; an item runs its script where it was brought, or THUG2 has it)
    // (round FSMENUS2: an item's target that is a helper of THUG2's pause menu by THPS3's own name - helperRenames)
    const menusText = thps3Menus.menusNs(
        menus,
        menuNames,
        (s) => out.has(s) || port.thug2.scripts.has(s),
        new Map(Object.entries(helperRenames).map(([from, to]) => [qb.checksum(from), to])),
    );
    tr.scopeNodes(converted); // (round PORTGAP 4: the nodes name THPS3's globals by their declared names)
    const globalsText = tr.globalsNs(); // (before trickClips is read: the globals' definitions name the clips)
    return [
        out,
        setup,
        globalsText + port.levelStylesNs + menusText + tpGlobals,
        report,
        [...tr.trickClips.keys()].sort(),
    ];
}

// (round T3INTRO2) The career level number the level's load script starts - levels.qb Load_<base>'s
// `CareerStartLevel level=LevelNum_<x>` (THPS3.exe 0x004205E0, run in every mode), LevelNum_<x>'s value in levels.qb -
// or null (no such statement, or the constant isn't a number there).
export function sourceCareerLevel(levelsQ: QbFile, base: string): number | null {
    for (const [command, args] of statementsOf(levelsQ.scripts.get(qb.checksum(`Load_${base}`)) ?? [])) {
        if (command !== qb.checksum("CareerStartLevel") || !args.has(qb.checksum("level"))) continue;
        const constant = args.get(qb.checksum("level"))!;
        const value = levelsQ.globals.find(([k]) => k.value === constant)?.[1];
        return typeof value === "number" && Number.isInteger(value) ? value : null;
    }
    return null;
}

// TPN-THPS3: what portScripts takes from THUGPRO's new content - the script names it adds to the file (a trigger script
// naming one stays), the THPS3 scripts they use (brought along: [name, how it runs]), and THUGPRO's versions of THPS3
// scripts ours brings ({name: THUG2 bytes}, replacing ours).
export interface ExtraScripts {
    provided: number[];
    roots: [number, scriptPort.Context][];
    replacing: Map<number, Buffer>;
    tp?: thugproNew.LevelNew; // (the globals its scripts name: thugproNew.resolveGlobals)
}

// --- capture the flag ----------------------------------------------------------------------------------------------

// THPS3's capture the flag, as THUG2's. THPS3 (2 teams): each team's flag base is a GenericNode of Type CTF_1 / CTF_2
// (gamemode.qb's flag1_info / flag2_info: {name="blue flag" ... node_type_checksum=ctf_1}, {name="red flag" ...
// ctf_2}), and the team's players start at its restarts of type CTF_1 / CTF_2 (four per level). THUG2 (net\ctf.qb,
// SK4_Scripts' Create_Team_Flags / Team_Flag) looks the game objects up by name: TRG_CTF_<Colour> (the flag, its
// trigger script calling Team_Flag <colour>) and TRG_CTF_<Colour>_Base, and its skater code (0x00566100) puts a team
// at TRG_CTF_Restart_<Colour> (team 0 Red, 1 Blue, 2 Green, 3 Yellow). Made from THPS3's nodes in THUG2's own levels'
// form (its Airport's: Type Flag_<Colour> / Flag_<Colour>_Base, NeverSuspend, THUG2's gameobjects\flags\ models,
// lod_dist 800 / 801; the restart Type CTF, restart_types [CTF MultiPlayer Horse], "Team: CTF <Colour>"): the flag and
// its base at THPS3's base node, the team's restart at THPS3's restart of the team's type nearest to its base. THPS3
// has no Green / Yellow team and no lobby team flags (TRG_Flag_*) or team restart (TRG_Team_Restart): none is made.
export const CTF_COLOURS = ["Red", "Blue", "Green", "Yellow"]; // THUG2's teams 0-3 (net\ctf.qb relocate_flag)

export interface FlagTeam {
    colour: string; // THUG2's: "Blue"
    type: number; // THPS3's node type: checksum of CTF_1
}

// The teams of THPS3's gamemode.qb (flag<n>_info): [{colour, node type}].
export function flagTeams(globalQbs: readonly QbFile[]): FlagTeam[] {
    const teams: FlagTeam[] = [];
    for (const q of globalQbs) {
        for (const [key, value] of q.globals) {
            const text = q.names.get(key.value) ?? "";
            if (!/^flag\d+_info$/i.test(text) || !(value instanceof Struct)) continue;
            const label = value.get("name");
            const type = value.get("node_type_checksum");
            const m = typeof label === "string" ? /^(\w+) flag$/i.exec(label) : null;
            if (!m || !(type instanceof Name)) continue;
            const colour = CTF_COLOURS.find((c) => c.toLowerCase() === m[1]!.toLowerCase());
            if (colour !== undefined && !teams.some((t) => t.type === type.value))
                teams.push({ colour, type: type.value });
        }
    }
    return teams;
}

const vectorOf = (node: Struct, key: string): readonly number[] | null => {
    const v = node.get(key);
    return v instanceof Vector && v.kind === "vector" ? v.values : null;
};

// A node's place as THUGPRO's compatibility data gives it (thug2-thugpro-compat/thugpro/thps3_levels.json): THUG2's world (Pos).
export interface CompatPlacement {
    pos: number[];
    angles: number[];
}

// One level's compatibility data (compat profile thugpro; {} with --compat none): TP-10 `flags` - the Red / Blue flags
// and bases where THUGPRO has them (TRG_CTF_Red...); TP-11 `extra` - the team nodes THPS3 has no counterpart for
// (TRG_CTF_Green / _Yellow (+ _Base), the lobby's TRG_Flag_<colour> (+ _Base), TRG_Team_Restart); TP-12 `spawns` -
// the network restarts as THUGPRO has them (applySpawns).
export interface LevelCompat {
    flags: Record<string, CompatPlacement>;
    extra: Record<string, CompatPlacement>;
    spawns?: SpawnCompat;
    edits?: NodeEditsCompat; // TP-13 .. TP-18
    collision?: Record<string, CollisionEditCompat>; // TP-19
    freeSkate?: FreeSkateCompat; // TP-41
}

// TP-41: THUGPRO's own edits of THPS3's level scripts that change its offline free skate's world (doors, boarded
// houses, panels), in THPS3's terms (editScripts): per script, the `if` commands decided ({command: true / false} -
// every `if` of that command in the script) and statements left out (`drop`: "<command> Name=<node>" or
// "<command> prefix=<text>" - the life THUGPRO's edit takes away and ours keeps).
export interface ScriptEdit {
    conditions: Record<string, boolean>;
    drop: string[];
}

export interface FreeSkateCompat {
    scripts: Record<string, ScriptEdit>;
}

// TP-41: every level's script edits (the free_skate section), by script checksum - the scripts are THPS3's global and
// level files, edited once for all levels (a script two levels edit differently is an error in the data).
export function freeSkateEdits(profile: compat.Profile): Map<number, ScriptEdit> {
    const out = new Map<number, ScriptEdit>();
    for (const [level, entry] of Object.entries(profile.section("thps3_levels", "free_skate"))) {
        if (level.startsWith("_")) continue;
        const scripts = (entry as { scripts?: Record<string, Partial<ScriptEdit>> }).scripts ?? {};
        for (const [script, edit] of Object.entries(scripts)) {
            const k = qb.checksum(script);
            if (out.has(k)) throw new RangeError(`TP-41: ${script} edited twice (${level})`);
            out.set(k, { conditions: edit.conditions ?? {}, drop: edit.drop ?? [] });
        }
    }
    return out;
}

// TP-41: THPS3 script file bytes with the edits written in (same length: each changed token keeps its size): an `if`
// whose command (after any `not`) is in `conditions` gets script_port's ALWAYS / NEVER marker for its command, a
// statement matching `drop` gets the DROPPED marker for its command - the translator and createdAtStart then take the
// branch decided and leave the statement out.
export function editScripts(data: Buffer, edits: ReadonlyMap<number, ScriptEdit>): Buffer {
    if (!edits.size) return data;
    const out = Buffer.from(data);
    const c = qb.checksum;
    let toks: qb.Token[];
    try {
        toks = [...qb.tokens(data)];
    } catch {
        return data; // (a file the tokenizer can't take has no scripts to edit - scriptNames skips it too)
    }
    let edit: ScriptEdit | null = null;
    let conditions = new Map<number, boolean>();
    let drops: { command: number; name: number | null; prefix: string | null }[] = [];
    let line: qb.Token[] = [];
    const write = (tok: qb.Token, marker: string): void => {
        out.writeUInt32LE(c(marker), tok[0] + 1);
    };
    const flush = (): void => {
        if (edit === null || !line.length) return;
        const [, head] = line[0]!;
        if (head === 0x25) {
            let k = 1;
            while (k < line.length && line[k]![1] === 0x39) k++;
            const tok = line[k];
            if (tok !== undefined && tok[1] === 0x16) {
                const value = conditions.get(tok[2].readUInt32LE(0));
                if (value !== undefined) write(tok, value ? scriptPort.ALWAYS : scriptPort.NEVER);
            }
        } else if (head === 0x16) {
            const command = line[0]![2].readUInt32LE(0);
            for (const d of drops) {
                if (d.command !== command) continue;
                for (let k = 1; k + 2 < line.length; k++) {
                    if (line[k]![1] !== 0x16 || line[k + 1]![1] !== 0x07) continue;
                    const key = line[k]![2].readUInt32LE(0);
                    const [, vt, vp] = line[k + 2]!;
                    const hit =
                        (d.name !== null && key === c("Name") && vt === 0x16 && vp.readUInt32LE(0) === d.name) ||
                        (d.prefix !== null &&
                            key === c("prefix") &&
                            (vt === 0x1b || vt === 0x1c) &&
                            decodeLatin1(qb.rstripNul(vp)).toLowerCase() === d.prefix);
                    if (hit) write(line[0]!, scriptPort.DROPPED);
                }
            }
        }
    };
    for (let i = 0; i < toks.length; i++) {
        const tok = toks[i]!;
        if (tok[1] === 0x23 && toks[i + 1]?.[1] === 0x16) {
            edit = edits.get(toks[i + 1]![2].readUInt32LE(0)) ?? null;
            conditions = new Map(Object.entries(edit?.conditions ?? {}).map(([k, v]) => [c(k), v]));
            drops = (edit?.drop ?? []).map((d) => {
                const m = /^(\S+)\s+(name|prefix)=(\S+)$/i.exec(d.trim());
                if (m === null)
                    throw new RangeError(`TP-41: drop "${d}" is not "<command> Name=<node>" / "prefix=<text>"`);
                const isName = m[2]!.toLowerCase() === "name";
                return {
                    command: c(m[1]!),
                    name: isName ? c(m[3]!) : null,
                    prefix: isName ? null : m[3]!.replace(/^"|"$/g, "").toLowerCase(),
                };
            });
            line = [];
            i += 1;
            continue;
        }
        if (tok[1] === 0x24) {
            flush();
            edit = null;
            line = [];
            continue;
        }
        if (tok[1] === 0x01 || tok[1] === 0x02) {
            flush();
            line = [];
            continue;
        }
        line.push(tok);
    }
    return out;
}

// THUGPRO's hand edits of a level's nodes (thps3_levels/thugpro_compare.ts nodeEdits, the user's decision
// 2026-10-20: everything THUGPRO changed, as data under the compatibility profile): TP-13 `moved` - {name: place in
// THUG2's world, angles}; TP-14 `flags` - {name: flags added / removed}; TP-15 `terrain` - {name: TerrainType};
// TP-16 `removed` - names; TP-17 `renamed` - {THPS3's name: THUGPRO's}; TP-18 `rails` - added rail nodes.
export interface NodeEditsCompat {
    moved: Record<string, CompatPlacement>;
    flags: Record<string, { add: string[]; remove: string[] }>;
    terrain: Record<string, string>;
    removed: string[];
    renamed: Record<string, string>;
    rails: CompatRail[];
    restartsOnly?: boolean; // (profile "free-skate": the edits to Restart nodes only - round NETSCOPE)
}

export interface CompatRail extends CompatPlacement {
    name: string;
    terrain: string | null;
    flags: string[];
    cluster: string | null;
    links: string[]; // by name
}

// TP-19: a collision object's collision left out (`drop`), or some of its faces (`remove`: each face's three corners
// in THPS3's order, THPS3's own vertices).
export interface CollisionEditCompat {
    drop?: boolean;
    remove?: number[][][];
}

// TP-12: a spawn as THUGPRO has it (place in THUG2's world, angles, Type, restart_types, RestartName, CreatedAtStart).
export interface SpawnPlacement extends CompatPlacement {
    type: string | null;
    restart_types: string[];
    restart_name: string | null;
    created: boolean;
}

export interface SpawnCompat {
    changed: Record<string, SpawnPlacement>; // by node name
    removed: string[]; // THPS3's network spawns THUGPRO doesn't have
    // every network spawn's name in THUGPRO's node-array order: THUG2 starts player n at the n-th Multiplayer restart of
    // the array and respawns at one of the first 8 (Skate 0x00566100 -> GetRestartNode 0x0046B790;
    // CSkater::MoveToRandomRestart 0x00580830: Rnd(8)) - the order decides who starts where
    order?: string[];
}

// TP-12 (approved by the user 2026-10-20: both sides should spawn players alike): the converted node array's network
// restarts made as THUGPRO's - a restart THUGPRO changed gets its place (Pos), angles, Type, restart_types, RestartName
// and CreatedAtStart; one THUGPRO added is appended in our restart form; one THUGPRO hasn't stops being a network spawn
// (Type / restart_types Generic: kept for the kills and scripts that name it). In place; returns a report line or "".
export function applySpawns(converted: Struct[], names: Names, spawns: SpawnCompat | undefined): string {
    if (spawns === undefined) return "";
    const n = (text: string): Name => {
        const c = text.startsWith("#") ? Number.parseInt(text.slice(1), 16) >>> 0 : qb.checksum(text);
        if (!text.startsWith("#") && !names.has(c)) names.set(c, text);
        return new Name(c);
    };
    const byName = new Map<number, Struct>();
    for (const node of converted) {
        const nm = node.get("Name");
        if (nm instanceof Name && nodes.classOf(node, names) === "restart") byName.set(nm.value, node);
    }
    let moved = 0;
    let added = 0;
    let removed = 0;
    for (const [name, s] of Object.entries(spawns.changed)) {
        const entries: qb.Entry[] = [
            [n("Pos"), new Vector("vector", [...s.pos])],
            [n("Angles"), new Vector("vector", [...s.angles])],
            [n("Name"), n(name)],
            [n("Class"), n("Restart")],
            ...(s.type !== null ? ([[n("Type"), n(s.type)]] as qb.Entry[]) : []),
            ...(s.created ? ([[null, n("CreatedAtStart")]] as qb.Entry[]) : []),
            ...(s.restart_name !== null ? ([[n("RestartName"), s.restart_name]] as qb.Entry[]) : []),
            [n("restart_types"), s.restart_types.map(n)],
        ];
        const mine = byName.get(qb.checksum(name));
        if (mine === undefined) {
            converted.push(new Struct(entries));
            added += 1;
            continue;
        }
        // (the node's other entries - TriggerScript, Links... - kept, after ours)
        const replaced = new Set([
            "pos",
            "position",
            "angles",
            "name",
            "class",
            "type",
            "restartname",
            "restart_types",
        ]);
        const rest = mine.entries.filter(([k, v]) =>
            k === null
                ? !(v instanceof Name && v.value === qb.checksum("CreatedAtStart"))
                : ![...replaced].some((r) => qb.checksum(r) === k.value),
        );
        mine.entries = [...entries, ...rest];
        moved += 1;
    }
    for (const name of spawns.removed) {
        const mine = byName.get(qb.checksum(name));
        if (mine === undefined) continue;
        mine.set("Type", n("Generic"));
        mine.set("restart_types", [n("Generic")]);
        removed += 1;
    }
    let ordered = "";
    if (spawns.order !== undefined) {
        // (the spawns' slots in the array, refilled in THUGPRO's order; every node's Links follow - as
        // thug2-thug1-level-converter/thug1_levels' TP-31)
        const isNetSpawn = (node: Struct): boolean => {
            const types = node.get("restart_types");
            return (
                nodes.classOf(node, names) === "restart" &&
                Array.isArray(types) &&
                types.some(
                    (x) => x instanceof Name && nodes.NET_RESTART_TYPES.has((names.get(x.value) ?? "").toLowerCase()),
                )
            );
        };
        const slots = converted.flatMap((node, i) => (isNetSpawn(node) ? [i] : []));
        const index = new Map<number, number>();
        converted.forEach((node, i) => {
            const nm = node.get("Name");
            if (nm instanceof Name && !index.has(nm.value)) index.set(nm.value, i);
        });
        const wanted = spawns.order.map((name) => index.get(qb.checksum(name)) ?? -1);
        if ([...wanted].sort((a, b) => a - b).join() !== slots.join())
            throw new FormatError("TP-12's spawn order names other restarts than the level's spawns");
        const moveTo = new Map(wanted.map((from, k) => [from, slots[k]!] as const)); // old index -> new
        const before = [...converted];
        for (const [from, to] of moveTo) converted[to] = before[from]!;
        const links = qb.checksum("Links");
        for (const node of converted) {
            node.entries = node.entries.map(([k, v]) => [
                k,
                k !== null && k.value === links && Array.isArray(v)
                    ? v.map((x) => (typeof x === "number" && moveTo.has(x) ? moveTo.get(x)! : x))
                    : v,
            ]);
        }
        if (wanted.some((from, k) => from !== slots[k])) ordered = `, ${slots.length} spawns in THUGPRO's order`;
    }
    return `TP-12 spawns as THUGPRO's: ${moved} changed, ${added} added, ${removed} no longer network spawns${ordered}`;
}

export const NO_COMPAT: LevelCompat = { flags: {}, extra: {} };
// TP-11's one restart among the team nodes (the others are the teams' flags).
const TEAM_RESTART = "TRG_Team_Restart";

// THPS3's Position (z negated in the game) or THUG2's Pos, in THUG2's world.
function gamePosition(node: Struct): readonly number[] | null {
    const pos = vectorOf(node, "Pos");
    if (pos !== null) return pos;
    const p = vectorOf(node, "Position");
    return p === null ? null : [p[0]!, p[1]!, -p[2]!];
}

// The THUG2 game-mode nodes for THPS3's flag bases (appended to the node array: no Links move) and their trigger
// scripts (NeverScript text). `array`: THPS3's node array; `names` gets the new names. `compat`: the level's THUGPRO
// compatibility data (TP-10 / TP-11, approved by the user 2026-10-20): only places and colours come from it - the
// nodes' form stays THUG2's own (as above); the team restarts are THPS3's restarts here (TP-12's applySpawns then
// places them as THUGPRO's).
export function ctfNodes(
    array: readonly QbValue[],
    names: Names,
    teams: readonly FlagTeam[],
    compat: LevelCompat = NO_COMPAT,
): [Struct[], string, string] {
    const out: Struct[] = [];
    const scripts: string[] = [];
    const made: string[] = [];
    const n = (text: string): Name => {
        const c = qb.checksum(text);
        if (!names.has(c)) names.set(c, text);
        return new Name(c);
    };
    const nodesOf = (test: (s: Struct) => boolean): Struct[] =>
        array.filter((x): x is Struct => x instanceof Struct && test(x));
    const restartNodes = nodesOf((s) => nodes.classOf(s, names) === "restart");
    const textOf = (node: Struct): string => names.get(nameOf(node)) ?? hex8(nameOf(node));
    const placed = (where: qb.Entry[], name: string, type: string, model: string, script: string | null): Struct =>
        new Struct([
            ...where,
            [n("Name"), n(name)],
            [n("Class"), n("GameObject")],
            [n("Type"), n(type)],
            [null, n("NeverSuspend")],
            [n("Model"), `gameobjects\\flags\\${model}\\${model}.mdl`],
            [n("lod_dist1"), 800],
            [n("lod_dist2"), 801],
            ...(script !== null ? ([[n("TriggerScript"), n(script)]] as qb.Entry[]) : []),
        ]);
    const at = (key: string, values: readonly number[]): qb.Entry => [n(key), new Vector("vector", [...values])];
    const fromCompat = (p: CompatPlacement): qb.Entry[] => [at("Pos", p.pos), at("Angles", p.angles)];
    const teamRestart = (c: string, r: Struct): Struct =>
        new Struct([
            [n("Position"), new Vector("vector", [...vectorOf(r, "Position")!])],
            [n("Angles"), new Vector("vector", [...(vectorOf(r, "Angles") ?? [0, 0, 0])])],
            [n("Name"), n(`TRG_CTF_Restart_${c}`)],
            [n("Class"), n("Restart")],
            [n("Type"), n("CTF")],
            [null, n("CreatedAtStart")],
            [n("RestartName"), `Team: CTF ${c}`],
            [n("restart_types"), [n("CTF"), n("MultiPlayer"), n("Horse")]],
        ]);
    // THPS3's restart nearest to `p` (THUG2's world) whose restart_types has one of `types`, not in `used` (the first
    // of equals)
    const used = new Set<Struct>();
    const nearest = (p: readonly number[], types: ReadonlySet<number>): Struct | null => {
        let best: [number, Struct] | null = null;
        for (const r of restartNodes) {
            const kinds = r.get("restart_types");
            const q = gamePosition(r);
            if (used.has(r) || !Array.isArray(kinds) || q === null) continue;
            if (!kinds.some((t) => t instanceof Name && types.has(t.value))) continue;
            const [dx, dy, dz] = [q[0]! - p[0]!, q[1]! - p[1]!, q[2]! - p[2]!];
            const d = dx * dx + dy * dy + dz * dz;
            if (best === null || d < best[0]) best = [d, r];
        }
        if (best !== null) used.add(best[1]);
        return best === null ? null : best[1];
    };
    const teamTypes = new Set(teams.map((t) => t.type));
    for (const team of teams) {
        const base = nodesOf(
            (s) =>
                nodes.classOf(s, names) === "genericnode" &&
                s.get("Type") instanceof Name &&
                (s.get("Type") as Name).value === team.type,
        )[0];
        const c = team.colour;
        const lower = c.toLowerCase();
        const theirs = compat.flags[`TRG_CTF_${c}`];
        const theirBase = compat.flags[`TRG_CTF_${c}_Base`] ?? theirs;
        if (theirs !== undefined && theirBase !== undefined) {
            // TP-10: the flag and its base where THUGPRO has them; the team's restart THPS3's team restart (either
            // team's type) nearest to that flag
            out.push(placed(fromCompat(theirs), `TRG_CTF_${c}`, `Flag_${c}`, `flag_${lower}`, `TRG_CTF_${c}Script`));
            out.push(placed(fromCompat(theirBase), `TRG_CTF_${c}_Base`, `Flag_${c}_Base`, `flag_${lower}_base`, null));
            scripts.push(`script TRG_CTF_${c}Script {\n    Team_Flag ${lower} \n}\n`);
            const r = nearest(theirs.pos, teamTypes);
            if (r !== null) out.push(teamRestart(c, r));
            made.push(`${c} (THUGPRO's place - TP-10, restart at ${r ? textOf(r) : "none"})`);
            continue;
        }
        const where = base ? vectorOf(base, "Position") : null;
        if (!base || where === null) continue;
        const angles = vectorOf(base, "Angles") ?? [0, 0, 0];
        const position: qb.Entry[] = [at("Position", where), at("Angles", angles)];
        out.push(placed(position, `TRG_CTF_${c}`, `Flag_${c}`, `flag_${lower}`, `TRG_CTF_${c}Script`));
        out.push(placed(position, `TRG_CTF_${c}_Base`, `Flag_${c}_Base`, `flag_${lower}_base`, null));
        scripts.push(`script TRG_CTF_${c}Script {\n    Team_Flag ${lower} \n}\n`);
        // the team's restart: THPS3's restart of the team's type nearest to the base (the first of equals)
        let best: [number, Struct] | null = null;
        for (const r of restartNodes) {
            const types = r.get("restart_types");
            const p = vectorOf(r, "Position");
            if (!Array.isArray(types) || p === null || !types.some((t) => t instanceof Name && t.value === team.type))
                continue;
            const [dx, dy, dz] = [p[0]! - where[0]!, p[1]! - where[1]!, p[2]! - where[2]!];
            const d = dx * dx + dy * dy + dz * dz;
            if (best === null || d < best[0]) best = [d, r];
        }
        let restartNote = "no restart of its type";
        if (best !== null) {
            used.add(best[1]);
            out.push(teamRestart(c, best[1]));
            restartNote = `restart at ${textOf(best[1])}`;
        }
        made.push(`${c} (base ${textOf(base)}, ${restartNote})`);
    }
    // TP-11: the teams THPS3 doesn't have (their restarts THPS3's multiplayer restarts nearest to their flags), the
    // lobby's team flags and the team restart, where THUGPRO has them
    const multiplayer = new Set([qb.checksum("MultiPlayer")]);
    const extraMade: string[] = [];
    for (const c of CTF_COLOURS) {
        const flag = compat.extra[`TRG_CTF_${c}`];
        if (flag === undefined || teams.some((t) => t.colour === c)) continue;
        const lower = c.toLowerCase();
        const base = compat.extra[`TRG_CTF_${c}_Base`] ?? flag;
        out.push(placed(fromCompat(flag), `TRG_CTF_${c}`, `Flag_${c}`, `flag_${lower}`, `TRG_CTF_${c}Script`));
        out.push(placed(fromCompat(base), `TRG_CTF_${c}_Base`, `Flag_${c}_Base`, `flag_${lower}_base`, null));
        scripts.push(`script TRG_CTF_${c}Script {\n    Team_Flag ${lower} \n}\n`);
        const r = nearest(flag.pos, multiplayer);
        if (r !== null) out.push(teamRestart(c, r));
        extraMade.push(c);
    }
    for (const c of CTF_COLOURS) {
        const lower = c.toLowerCase();
        const flag = compat.extra[`TRG_Flag_${c}`];
        if (flag !== undefined) {
            out.push(placed(fromCompat(flag), `TRG_Flag_${c}`, `Flag_${c}`, `flag_${lower}`, `TRG_Flag_${c}Script`));
            scripts.push(`script TRG_Flag_${c}Script {\n    Team_Flag ${lower} \n}\n`);
            extraMade.push(`TRG_Flag_${c}`);
        }
        const flagBase = compat.extra[`TRG_Flag_${c}_Base`];
        if (flagBase !== undefined) {
            out.push(placed(fromCompat(flagBase), `TRG_Flag_${c}_Base`, `Flag_${c}_Base`, `flag_${lower}_base`, null));
            extraMade.push(`TRG_Flag_${c}_Base`);
        }
    }
    const team = compat.extra[TEAM_RESTART];
    if (team !== undefined) {
        out.push(
            new Struct([
                ...fromCompat(team),
                [n("Name"), n(TEAM_RESTART)],
                [n("Class"), n("Restart")],
                [n("Type"), n("Team")],
                [n("RestartName"), "Team: Restart"],
                [n("restart_types"), [n("Team")]],
            ]),
        );
        extraMade.push(TEAM_RESTART);
    }
    if (extraMade.length) made.push(`TP-11: ${extraMade.join(" ")}`);
    const report = made.length ? `capture the flag: ${made.join(", ")}` : "capture the flag: no THPS3 flag bases";
    return [out, scripts.join(""), report];
}

// The level's compatibility data from the profile (thug2-thugpro-compat/profile.ts; TP-10 ctf_flags, TP-11 team_nodes,
// TP-12 spawns).
// TPN-THPS3-3 (THUGPRO's Vehicle sets: its model, class, skeleton on a THPS3 object) is THUGPRO's network-game form -
// the user's decision 2026-12-14: outside network games the object is THPS3's own (PortedNodes.vehicle: THPS3's model,
// THPS3's box contact). A set whose node no network game makes - AbsentInNetGames, THPS3's or TP-14's flags (Tokyo's
// cars, planes and bullet trains, Suburbia's truck and plane) - has nothing to change there: left out, the node THPS3's
// own everywhere. A set whose node a network game makes is kept (both modes - one node can't be two objects) and
// reported for the user. Changes tpNew.sets; returns the report lines.
export function netOnlySets(
    tpNew: thugproNew.LevelNew,
    array: readonly QbValue[],
    flags: Record<string, { add?: string[]; remove?: string[] }> | undefined,
): string[] {
    const absent = qb.checksum("AbsentInNetGames");
    const edited = new Map<number, { add?: string[]; remove?: string[] }>();
    for (const [k, v] of Object.entries(flags ?? {})) edited.set(qb.checksum(k), v);
    const absentInNet = new Map<number, boolean>();
    for (const node of array) {
        if (!(node instanceof Struct) || !(node.get("Name") instanceof Name)) continue;
        const v = (node.get("Name") as Name).value;
        const edit = edited.get(v);
        const has = (list: string[] | undefined): boolean => (list ?? []).some((f) => qb.checksum(f) === absent);
        absentInNet.set(
            v,
            (node.entries.some(([k, f]) => k === null && f instanceof Name && f.value === absent) || has(edit?.add)) &&
                !has(edit?.remove),
        );
    }
    const left: string[] = [];
    const kept: string[] = [];
    tpNew.sets = tpNew.sets.filter((s) => {
        if (s.entry.id !== "TPN-THPS3-3") return true;
        if (absentInNet.get(s.name) === true) {
            left.push(s.entry.target.name);
            return false;
        }
        kept.push(s.entry.target.name);
        return true;
    });
    const out: string[] = [];
    if (left.length)
        out.push(
            `  TPN-THPS3-3: ${left.length} Vehicle sets left out - no network game makes the node, THPS3's own outside (${left.join(", ")})`,
        );
    if (kept.length)
        out.push(
            `  TPN-THPS3-3: ${kept.length} Vehicle sets kept - a network game makes the node; THUGPRO's in every mode (a question for the user): ${kept.join(", ")}`,
        );
    return out;
}

export function levelCompat(profile: compat.Profile, level: string): LevelCompat {
    const get = (key: string): Record<string, CompatPlacement> =>
        (profile.section("thps3_levels", key)[level] ?? {}) as Record<string, CompatPlacement>;
    const spawns = profile.section("thps3_levels", "spawns")[level] as SpawnCompat | undefined;
    // (free skate - profile "free-skate", round NETSCOPE: of the team nodes the restart, of the node edits the restarts')
    const restartsOnly = compat.restartsOnly(profile);
    const out: LevelCompat = {
        flags: get("ctf_flags"),
        extra: Object.fromEntries(
            Object.entries(get("team_nodes")).filter(([name]) => !restartsOnly || name === TEAM_RESTART),
        ),
        ...(spawns !== undefined ? { spawns } : {}),
    };
    // TP-13 .. TP-18 (each section {level: data}; a level without any keeps out.edits undefined)
    const of = <T>(key: string, empty: T): T => (profile.section("thps3_levels", key)[level] as T | undefined) ?? empty;
    const edits: NodeEditsCompat = {
        moved: of("moved", {}),
        flags: of("flags", {}),
        terrain: of("terrain", {}),
        removed: of("removed", []),
        renamed: of("renamed", {}),
        rails: of("rails", []),
    };
    if (Object.values(edits).some((v) => (Array.isArray(v) ? v.length : Object.keys(v).length)))
        out.edits = restartsOnly ? { ...edits, restartsOnly } : edits;
    const collision = profile.section("thps3_levels", "collision")[level] as
        | Record<string, CollisionEditCompat>
        | undefined;
    if (collision !== undefined) out.collision = collision;
    // TP-41 (the user's decision 2026-10-21: free skate's world as THUGPRO's offline free skate, documented as
    // differing from THPS3's own)
    const freeSkate = profile.section("thps3_levels", "free_skate")[level] as
        | { scripts?: Record<string, Partial<ScriptEdit>> }
        | undefined;
    if (freeSkate?.scripts && Object.keys(freeSkate.scripts).length) {
        out.freeSkate = {
            scripts: Object.fromEntries(
                Object.entries(freeSkate.scripts).map(([k, v]) => [
                    k,
                    { conditions: v.conditions ?? {}, drop: v.drop ?? [] },
                ]),
            ),
        };
    }
    return out;
}

// A name as the compatibility data writes it ("#1234ABCD" for a checksum without a name) -> its checksum; a new name
// goes into `names`.
function compatName(text: string, names: Names): Name {
    const c = text.startsWith("#") ? Number.parseInt(text.slice(1), 16) >>> 0 : qb.checksum(text);
    if (!text.startsWith("#") && !names.has(c)) names.set(c, text);
    return new Name(c);
}

// TP-13 .. TP-17 (the user's decision 2026-10-20): THUGPRO's hand edits applied to THPS3's own node array, in place
// (each changed node replaced by an edited copy), before anything is made of it - the converter then treats the
// nodes as if THPS3 had them so (a node made CreatedAtStart is there at the start, game objects are drawn where they
// were moved to...). Moved nodes keep THPS3's Position (z negated from THUG2's world). An edit that changes nothing
// physical is left out - THPS3's original kept in every mode (thug2-thugpro-compat's edit_effects, round BATCH10:
// terrains, and CreatedAtStart / places / names / removals of particle systems, drawn-only geometry and nodes whose
// start script only shows, hides or sounds things - `facts`). Returns [report, the names of the removed nodes (TP-16:
// left out as the converter leaves out its hidden ones, sectors and nodes)].
export function applyNodeEdits(
    array: QbValue[],
    names: Names,
    edits: NodeEditsCompat | undefined,
    facts: editEffects.NodeFacts = editEffects.nodeOnlyFacts(array, names),
): [string, Set<number>] {
    const removed = new Set<number>();
    if (edits === undefined) return ["", removed];
    const counts = { moved: 0, flags: 0, terrain: 0, renamed: 0 };
    const leftOut = new editEffects.LeftOut();
    const byName = new Map<number, number>();
    array.forEach((n, i) => {
        if (n instanceof Struct && n.get("Name") instanceof Name && !byName.has(nameOf(n))) byName.set(nameOf(n), i);
    });
    const before = [...array]; // (THPS3's nodes: what an edit changes is judged on them)
    const original = (name: string): Struct | undefined => {
        const i = byName.get(compatName(name, names).value);
        return i === undefined ? undefined : (before[i] as Struct);
    };
    // (round ROCKETARM) A node a network game never has - AbsentInNetGames, as THPS3 has it or TP-14 leaves it: an edit
    // to it changes no network game, only free skate and the career, where THPS3's original stays (THUGPRO is a source
    // for network games only - the THPS4 converter's rule since round CAREERSHOP3, THUG1's since THUG1ALL). Burnside's
    // and Foundry's peds THUGPRO moved, Tokyo's judges and crowd it took CreatedAtStart off.
    const netAbsent = (name: string): boolean => {
        const node = original(name);
        if (node === undefined) return false;
        const f = edits.flags[name];
        const has = (list: string[] | undefined) => (list ?? []).some((x) => x.toLowerCase() === "absentinnetgames");
        return has(f?.add) || (node.hasFlag("AbsentInNetGames") && !has(f?.remove));
    };
    const inScope = (node: Struct): boolean => !edits.restartsOnly || editEffects.restartNode(node);
    const physical = (name: string): boolean => {
        const node = original(name);
        if (node !== undefined && !inScope(node)) return false;
        return node === undefined || (editEffects.physicalNode(node, names, facts) && !netAbsent(name));
    };
    for (const name of edits.removed) {
        if (physical(name)) removed.add(compatName(name, names).value);
        else leftOut.add("removed");
    }
    const edit = (name: string, change: (node: Struct) => void): boolean => {
        const i = byName.get(compatName(name, names).value);
        if (i === undefined) return false;
        const node = new Struct([...(array[i] as Struct).entries]);
        change(node);
        array[i] = node;
        return true;
    };
    for (const [old, now] of Object.entries(edits.renamed)) {
        if (!physical(old)) leftOut.add("renamed");
        else if (edit(old, (node) => node.set("Name", compatName(now, names)))) counts.renamed += 1;
    }
    for (const [name, p] of Object.entries(edits.moved)) {
        if (!physical(name)) {
            leftOut.add("moved");
            continue;
        }
        const done = edit(name, (node) => {
            if (node.get("Pos") instanceof Vector) node.set("Pos", new Vector("vector", [...p.pos]));
            else node.set("Position", new Vector("vector", [p.pos[0]!, p.pos[1]!, -p.pos[2]!]));
            node.set("Angles", new Vector("vector", [...p.angles]));
        });
        if (done) counts.moved += 1;
    }
    for (const [name, f] of Object.entries(edits.flags)) {
        const node = original(name);
        const applies = (flag: string): boolean =>
            node === undefined ||
            (inScope(node) &&
                editEffects.flagEditApplies(flag, node, names, facts) &&
                (editEffects.NET_ONLY_FLAGS.has(flag.toLowerCase()) || !netAbsent(name)));
        for (const flag of [...f.remove, ...f.add]) if (!applies(flag)) leftOut.add("flags");
        const remove = f.remove.filter(applies);
        const add = f.add.filter(applies);
        if (!remove.length && !add.length) continue;
        const done = edit(name, (n) => {
            for (const flag of remove) n.removeFlag(flag);
            for (const flag of add) if (!n.hasFlag(flag)) n.entries.push([null, compatName(flag, names)]);
        });
        if (done) counts.flags += 1;
    }
    // (TP-15: a terrain is a grind's sound and sparks - never physical: THPS3's own kept; fixTerrains still checks it)
    leftOut.add("terrains", Object.keys(edits.terrain).length);
    if (!names.has(qb.checksum("TerrainType"))) names.set(qb.checksum("TerrainType"), "TerrainType");
    const parts = [
        `${counts.moved} moved (TP-13)`,
        `${counts.flags} flags changed (TP-14)`,
        `${counts.terrain} terrains (TP-15)`,
        `${removed.size} removed (TP-16)`,
        `${counts.renamed} renamed (TP-17)`,
    ];
    const lo = leftOut.line();
    return [`THUGPRO's node edits: ${parts.join(", ")}${lo ? `; ${lo}` : ""}`, removed];
}

// TP-18: the rails THUGPRO added, as rail nodes of ours appended to the converted node array (Pos, Angles, Name,
// Class, TerrainType, flags, Cluster, Links). A Cluster naming no node of the level (Foundry's wires: THUGPRO's own
// foun_wire mesh, not ours) is left out with the TrickObject flag (a trick object's cluster has to exist). Returns a
// report line or "".
// (round PHYS6) The rails are THUGPRO's network-game edit: THPS3 had none of them, so as per the original they are
// there in network games only - not CreatedAtStart (a rail node without it isn't grindable: GrindRailHub's
// append_vertex), made by the level's setup script in a network game (netRailsScript: Create name=<rail> - the rail
// on). Their names are put in `netOnly` when given.
// (round PHYS7) A rail's cluster THUGPRO added too (`added`: the nodes TPN-THPS3-2 appended - Foundry's foun_wire, the
// wires' own mesh, TPN-THPS3-1) goes with its rails, as per the original - THPS3 had no such object: not CreatedAtStart
// (an uncreated LevelGeometry node's sector is hidden and has no collision), made with them in a network game (its
// name in `netOnly` too). A cluster that is THPS3's own (Rio's QSilverBanner_01) stays as it is.
export function appendRails(
    converted: Struct[],
    names: Names,
    rails: readonly CompatRail[],
    netOnly: string[] = [],
    added: ReadonlySet<number> = new Set(),
): string {
    if (!rails.length) return "";
    const index = new Map<number, number>();
    const at = (node: Struct, i: number): void => {
        const nm = node.get("Name");
        if (nm instanceof Name && !index.has(nm.value)) index.set(nm.value, i);
    };
    converted.forEach(at);
    const start = converted.length;
    rails.forEach((r, k) => {
        index.set(compatName(r.name, names).value, start + k);
    });
    let unclustered = 0;
    for (const r of rails) {
        const cluster = r.cluster !== null ? compatName(r.cluster, names) : null;
        const keep = cluster !== null && index.has(cluster.value);
        if (cluster !== null && !keep) unclustered += 1;
        const flags = r.flags.filter(
            (f) => (keep || cluster === null || f !== "TrickObject") && f !== "CreatedAtStart",
        );
        if (r.flags.includes("CreatedAtStart")) netOnly.push(r.name);
        const links = r.links.map((l) => {
            const i = index.get(compatName(l, names).value);
            if (i === undefined) throw new FormatError(`TP-18: rail ${r.name} links to ${l}, not in the level`);
            return i;
        });
        converted.push(
            new Struct([
                [compatName("Pos", names), new Vector("vector", [...r.pos])],
                [compatName("Angles", names), new Vector("vector", [...r.angles])],
                [compatName("Name", names), compatName(r.name, names)],
                [compatName("Class", names), compatName("RailNode", names)],
                ...(r.terrain !== null
                    ? ([[compatName("TerrainType", names), compatName(r.terrain, names)]] as qb.Entry[])
                    : []),
                ...flags.map((f): qb.Entry => [null, compatName(f, names)]),
                ...(keep ? ([[compatName("Cluster", names), cluster]] as qb.Entry[]) : []),
                ...(links.length ? ([[compatName("Links", names), links]] as qb.Entry[]) : []),
            ]),
        );
    }
    // (round PHYS7: the clusters THUGPRO added, in network games only with their rails)
    const createdAtStart = compatName("CreatedAtStart", names).value;
    const clusters: string[] = [];
    for (const r of rails) {
        if (r.cluster === null || !r.flags.includes("CreatedAtStart")) continue;
        const c = compatName(r.cluster, names).value;
        const i = index.get(c);
        if (!added.has(c) || i === undefined || i >= start || clusters.includes(r.cluster)) continue;
        const node = converted[i]!;
        const kept = node.entries.filter(([k, v]) => !(k === null && v instanceof Name && v.value === createdAtStart));
        if (kept.length === node.entries.length) continue; // (not made at the start: nothing to move)
        converted[i] = new Struct(kept);
        clusters.push(r.cluster);
    }
    netOnly.push(...clusters);
    const note = unclustered ? ` (${unclustered} without their cluster: not in the level)` : "";
    const meshes = clusters.length
        ? `; ${clusters.length} cluster${clusters.length > 1 ? "s" : ""} THUGPRO added with them (${clusters.join(", ")})`
        : "";
    return `TP-18: ${rails.length} rails THUGPRO added${note}, in network games only (${netOnly.length} made there${meshes})`;
}

// (round PHYS6) TP-18's rails made in a network game: the script the level's setup script runs (`<level>_TP18_NetRails`)
// and the setup script with its call added (one made when the level had none). [script text, setup text].
export function netRailsScript(level: string, rails: readonly string[], setup: string | null): [string, string | null] {
    if (!rails.length) return ["", setup];
    const script = `${level}_TP18_NetRails`;
    const body = rails.map((r) => `        Create name=${r} \n`).join("");
    const text = `script ${script} {\n    if InNetGame {\n${body}    } \n}\n`;
    const call = `    ${script} \n`;
    if (setup === null) return [text, `script ${level}_setup {\n${call}}\n`];
    const end = setup.lastIndexOf("}");
    return [text, setup.slice(0, end) + call + setup.slice(end)];
}

// (round ZFSHOP2) The setup script with the game flow's start state added (game_flow_start.ts: what THPS3's
// InitializeGameFlow surely does to the level's nodes when it starts - the skate shop's TV pictures hidden but one),
// after the level's own start scripts (THPS3 ran it after the level's load script); one made when the level had none.
// [setup, report line or ""].
export function withGameFlowStart(
    level: string,
    base: string,
    gameQbs: readonly QbFile[],
    converted: readonly Struct[],
    names: Names,
    setup: string | null,
): [string | null, string] {
    const kept = new Set<number>();
    for (const n of converted) if (n.get("Name") instanceof Name) kept.add(nameOf(n));
    const changes = gameFlowStart
        .gameFlowStart(gameQbs, converted, names, qb.checksum(`Load_${base}`))
        .filter((ch) => kept.has(ch.name));
    if (!changes.length) return [setup, ""];
    const lines = gameFlowStart.flowStatementsNs(changes, names);
    const report =
        `game flow's start state (${gameFlowStart.LEVEL_START_FLOW}): ${changes.length} nodes - ` +
        [...new Set(changes.map((ch) => ch.by))].join(", ");
    if (setup === null) return [`script ${level}_setup {\n${lines}}\n`, report];
    const end = setup.lastIndexOf("}");
    return [setup.slice(0, end) + lines + setup.slice(end), report];
}

const startsWithAny = (text: string | undefined, prefixes: readonly string[]): boolean => {
    const low = (text ?? "").toLowerCase();
    return low !== "" && prefixes.some((p) => low.startsWith(p));
};

// The nodes a career's scripts name: `Name=<node>` and `prefix="<text>"` (lower case) of any command, in any script of
// `qbs` (the career's copies of THPS3's script files - Create / Kill / Visible / SendException...).
export function careerReferences(qbs: readonly QbFile[]): { names: Set<number>; prefixes: string[] } {
    const out = { names: new Set<number>(), prefixes: [] as string[] };
    const nameKey = qb.checksum("Name");
    const prefixKey = qb.checksum("prefix");
    for (const q of qbs) {
        for (const lines of q.scripts.values()) {
            for (const line of lines) {
                for (let i = 0; i + 2 < line.length; i++) {
                    if (line[i]![0] !== 0x16 || line[i + 1]![0] !== 0x07) continue;
                    const k = nameValue(line[i]![1]);
                    const [t, p] = line[i + 2]!;
                    if (k === nameKey && t === 0x16) out.names.add(nameValue(p));
                    else if (k === prefixKey && (t === 0x1b || t === 0x1c)) {
                        const text = decodeLatin1(qb.rstripNul(p)).toLowerCase();
                        if (text && !out.prefixes.includes(text)) out.prefixes.push(text);
                    }
                }
            }
        }
    }
    return out;
}

// The career's start state (round SUBHOUSES - THPS3's career on its own nodes where THUGPRO's free-skate edits change
// them): free skate's world is THUGPRO's - TP-14's flags (Suburbia's DISHSTART_ not CreatedAtStart) and TP-41's
// script edits, whose goal-done branches convertNodeArray follows at the start (Suburbia's houses: ALF_SUB_Status made
// UNBOARDED_ CreatedAtStart). THPS3's career starts from THPS3's own nodes, and its own scripts change them as its goals
// are won (the Thin Man's cut scene, ALF_SUB_ThinMan_Axe: Kill prefix=BOARDED_, Create prefix=UNBOARDED_). The rule: a
// node whose start state THUGPRO's edits change (a flag TP-14 added or removed; a sector made CreatedAtStart, or not,
// by the start scripts as TP-41 edits them against THPS3's own as the career reads them - `careerMade`) and that a
// career script names (`refs`: by Name= or prefix=) gets a career copy: the converted node with THPS3's start state,
// Links by name; PortedCareer_AddNodes (career-framework R7) puts it in place of the level's. A node no career script
// names keeps free skate's (listed in `unreferenced`). Free skate and network games never load the career's .qb.
export function careerStartNodes(
    thps3Nodes: readonly QbValue[],
    edited: readonly QbValue[],
    converted: readonly Struct[],
    names: Names,
    careerMade: (node: number) => boolean,
    refs: { names: ReadonlySet<number>; prefixes: readonly string[] },
    hidden: ReadonlySet<number> = new Set(),
): { nodes: Struct[]; changed: string[]; unreferenced: string[] } {
    const out = { nodes: [] as Struct[], changed: [] as string[], unreferenced: [] as string[] };
    const environment = qb.checksum("EnvironmentObject");
    const created = qb.checksum("CreatedAtStart");
    const byName = new Map<number, Struct>();
    for (const n of converted) if (n.get("Name") instanceof Name && !byName.has(nameOf(n))) byName.set(nameOf(n), n);
    const flagsOf = (n: Struct): Set<number> =>
        new Set(n.entries.flatMap(([k, v]) => (k === null && v instanceof Name ? [v.value] : [])));
    thps3Nodes.forEach((own, i) => {
        const now = edited[i];
        if (!(own instanceof Struct) || !(now instanceof Struct) || !(own.get("Name") instanceof Name)) return;
        const node = nameOf(own);
        const conv = byName.get(node);
        if (conv === undefined || hidden.has(node)) return;
        // (the start state is CreatedAtStart: TP-14's other flags - AbsentInNetGames, NetEnabled - mean nothing offline)
        const want = new Map<number, boolean>();
        const ownCreated = own.hasFlag("CreatedAtStart");
        if (ownCreated !== now.hasFlag("CreatedAtStart")) want.set(created, ownCreated);
        const cls = own.get("Class");
        // (a particle system's node: THPS3 makes every system at load - thps3_particles.ts, round LEFTOUT34)
        if (cls instanceof Name && cls.value === environment && nodes.classOf(conv, names) !== "particleobject")
            want.set(created, ownCreated || careerMade(node));
        const have = flagsOf(conv);
        const change = [...want].filter(([f, on]) => have.has(f) !== on);
        if (!change.length) return;
        const text = qb.nameText(node, names);
        if (!refs.names.has(node) && !startsWithAny(names.get(node), refs.prefixes)) {
            out.unreferenced.push(text);
            return;
        }
        const entries: qb.Entry[] = conv.entries.filter(
            ([k, v]) =>
                !(k === null && v instanceof Name && change.some(([f]) => f === v.value)) &&
                !(k !== null && k.value === qb.checksum("Links")),
        );
        for (const [f, on] of change) if (on) entries.push([null, new Name(f)]);
        // (Links by name in a career node - indices into the converted array here)
        const links = conv.get("Links");
        if (Array.isArray(links)) {
            const linked = links.flatMap((v) => {
                const to = typeof v === "number" ? converted[v] : undefined;
                return to !== undefined && to.get("Name") instanceof Name ? [to.get("Name") as Name] : [];
            });
            if (linked.length) entries.push([key(names, "Links"), linked]);
        }
        out.nodes.push(new Struct(entries));
        out.changed.push(`${text} ${change.map(([f, on]) => `${on ? "+" : "-"}${qb.nameText(f, names)}`).join(" ")}`);
    });
    return out;
}

// (round CAREERFE) The names a game's script files give by text (a string) or by name (their checksum tables), by checksum.
export function scriptTextNames(files: readonly Buffer[]): Map<number, string> {
    const out = new Map<number, string>();
    for (const data of files)
        for (const [, t, p] of qb.tokens(data)) {
            const text =
                t === 0x2b
                    ? p.subarray(4, p.length - 1).toString("latin1")
                    : t === 0x1b || t === 0x1c
                      ? qb.rstripNul(p).toString("latin1")
                      : undefined;
            // (a name is plain ASCII - a text's other characters are words on screen)
            if (text === undefined || !/^[\x21-\x7e]+$/.test(text)) continue;
            if (!out.has(qb.checksum(text))) out.set(qb.checksum(text), text);
        }
    return out;
}
// (round CAREERFE) The level's cameras (its .bsp's) its game's scripts name, by those names.
export function scriptCameraNames(bsp: Buffer, bspFile: string, named: ReadonlyMap<number, string>): string[] {
    return thps3Cameras
        .readCameras(bsp, bspFile)
        .flatMap((cam) => (cam.frames.length && named.has(cam.checksum) ? [named.get(cam.checksum)!] : []));
}

// The cameras of `names` the level's .bsp has (as the career's: its length in 60ths of a second), by name.
function levelCameraFiles(
    names: Iterable<string>,
    bsp: Buffer,
    bspFile: string,
): (thps3Career.CareerCamera & { camera: thps3Cameras.LevelCamera })[] {
    const bspCameras = thps3Cameras.readCameras(bsp, bspFile);
    const out: (thps3Career.CareerCamera & { camera: thps3Cameras.LevelCamera })[] = [];
    for (const name of [...new Set(names)].sort(compareStr)) {
        const camera = bspCameras.find((cam) => cam.checksum === qb.checksum(name));
        if (camera?.frames.length && !out.some((o) => o.name.toLowerCase() === name.toLowerCase()))
            out.push({ name, frames: Math.round(camera.frames.at(-1)!.time * 60), camera });
    }
    return out;
}

// The nodes of a level whose geometry has collision faces (a sector with a face THPS3 doesn't flag non-collidable,
// 0x10) or whose model the port gives collision - what THUGPRO's node edits are judged by (thug2-thugpro-compat's
// edit_effects, round BATCH10). The models: every THPS3 vehicle's (round T3LA: THPS3's vehicle object tests the
// skater against its box and lands or knocks him down - every one is solid; `nodeArray`'s Class=Vehicle nodes) and
// `solidModels`, the other props the port makes solid (PC-THPS3-15: Foundry's bucket, a GameObject - the user's
// decision 2026-10-21). Every other clump is drawn, not collided with (objectSectors).
export function levelCollides(
    world: { sectors: readonly thps3.Sector[] },
    nodeArray: readonly QbValue[],
    names: Names,
    solidModels: Iterable<number>,
): (node: number) => boolean {
    const solid = new Set<number>(solidModels);
    for (const node of nodeArray) {
        const name = node instanceof Struct ? node.get("Name") : undefined;
        if (node instanceof Struct && name instanceof Name && nodes.classOf(node, names) === "vehicle")
            solid.add(name.value);
    }
    for (const sec of world.sectors)
        if (!sec.faceFlags || sec.faceFlags.some((f) => (f & 0x10) === 0)) solid.add(sec.checksum);
    return (node) => solid.has(node);
}

// (round T3CARS) The scripts THPS3's vehicles run: their nodes' trigger scripts and the spawn scripts of the waypoints
// they drive along (each run on the vehicle).
export function vehicleScriptRoots(array: readonly QbValue[], names: Names): number[] {
    const out = new Set<number>();
    const todo: number[] = [];
    array.forEach((node, i) => {
        if (!(node instanceof Struct) || nodes.classOf(node, names) !== "vehicle") return;
        const script = node.get("TriggerScript");
        if (script instanceof Name) out.add(script.value);
        todo.push(i);
    });
    const seen = new Set<number>();
    while (todo.length) {
        const i = todo.pop()!;
        if (seen.has(i)) continue;
        seen.add(i);
        const node = array[i];
        if (!(node instanceof Struct)) continue;
        if (nodes.classOf(node, names) === "waypoint") {
            const spawn = pathSpawns.pathScript(node);
            if (spawn !== null) out.add(spawn.value);
        }
        const links = node.get("Links");
        if (Array.isArray(links))
            for (const l of links) {
                const j = typeof l === "number" ? l : null;
                if (j !== null && j >= 0 && j < array.length) {
                    const next = array[j];
                    if (next instanceof Struct && nodes.classOf(next, names) === "waypoint") todo.push(j);
                }
            }
    }
    return [...out];
}

// (round T3NODES) THPS3's GenericNodes, every Type, brought whole (Position, Angles, Type, CreatedAtStart, Zone_Multiplier)
// - core's convertNodes keeps only KOTH crowns of the class. THPS3's engine makes nothing of a GenericNode: its
// CreateFromNodeIndex (0x00418810) returns at once for the class, created at start or not; the network game modes look
// them up by Type when they start - gameflow.qb's StandardGameFlow runs SpawnCrown (0x00479E60, King of the Hill: Type
// Crown - crown_info), SpawnCTF (0x0046DE80, capture the flag: flag1_info / flag2_info, Types CTF_1 / CTF_2),
// SpawnZones (0x0047D8C0, Control Zone: key_info's ZONE_KEY, and the zone manager 0x0047C230 walks the NodeArray for
// zone_info's Type ZONE - Zone_Multiplier read per zone, 0x0047B8F0 - or Crown when the level has none) and
// SpawnBeachball (0x0046CC20, Keep-Away: ball_info, Type Crown). THUG2 has King of the Hill (its crowns: the same node)
// and capture the flag (THUG2's form made from the CTF_1 / CTF_2 bases - ctfNodes); Control Zone and Keep-Away it lacks,
// so their nodes are brought as THPS3 has them, data no THUG2 mode reads (THUG2's create_from_node makes nothing of
// the class either). The nodes have no Links or scripts.
// (round REACH6) The same holds for every class 0x00418810 has no branch for: it returns 0 and makes nothing, and no
// other code or data of THPS3.exe names such a class (Canada's snowmobile, Class Vehicle_Misc 0xF2C5D619 - CreatedAtStart,
// with a model, a TriggerScript and Links -; a Pedestrian_Pro). A node of one is brought whole, as THPS3 has it - data
// nothing makes, as GenericNode - unless THUG2's engine sets the class up itself (core KEEP_CLASSES: restarts, rails...)
// or the converter makes it (waypoints, objects: PortedNodes).
// (the classes 0x00418810 makes something of - its switch on Class: Pedestrian, Ped, BouncyObject, ProximNode, RailNode,
// Vehicle, AnimatingObject, EnvironmentObject, Trigger, GameObject and the two below, unnamed)
const THPS3_CREATED_CLASSES: ReadonlySet<number> = new Set([
    0xa0dfac98, // Pedestrian
    0x061a741e, // Ped
    0x395585fc, // BouncyObject
    0x08470f2e, // ProximNode
    0x0ae96a38,
    0x8daad03d,
    0x8e6b02ad, // RailNode
    0xe47f1b79, // Vehicle
    0xa71394a2, // AnimatingObject
    0xdabd3086, // EnvironmentObject
    0xe594f0a2, // Trigger
    0xef59c100, // GameObject
]);
const LEFT_OUT_MARK = qb.checksum("LeftOut"); // (the converter's own placeholder of a node it leaves out)

export function inertNodes(array: readonly QbValue[], names: Names): Struct[] {
    return array.filter((n): n is Struct => {
        if (!(n instanceof Struct)) return false;
        const cls = n.get("Class");
        if (!(cls instanceof Name) || cls.value === LEFT_OUT_MARK || THPS3_CREATED_CLASSES.has(cls.value)) return false;
        const text = nodes.classOf(n, names);
        return text === "genericnode" || !nodes.KEEP_CLASSES.has(text);
    });
}

export function convertNodeArray(
    q: QbFile,
    globalQbs: readonly QbFile[],
    name: string,
    base: string,
    startScripts: readonly number[],
    port: Port | null = null,
    teams: readonly FlagTeam[] = [],
    ctfCompat: LevelCompat = NO_COMPAT,
    tpNew: thugproNew.LevelNew = thugproNew.emptyNew(),
    pc: PortChanges = thps3PortChanges(),
    // (the nodes whose geometry or model has collision faces - levelCollides; THUGPRO's edits judged by it)
    collides: (node: number) => boolean = () => true,
    // (round T3INTRO: the level's intro scripts - portScripts' `intro`)
    intro: readonly (readonly [string, number])[] = [],
): [string, Set<number>, Set<number>, string, Map<number, Buffer>, boolean, string[]] {
    // port: a Port (the level's scripts brought along, its game objects, waypoints, peds...) or null (static: only
    // the geometry's nodes, restarts, rails and kill zones). Returns [NeverScript text, sectors left out, sectors
    // keeping their trigger faces, report, the brought scripts {name: THUG2 bytes}, whether there's a setup script,
    // (round T3TUT3) the THPS3 skater clips its brought tricks play].
    const later = new Set<number>();
    const array = q.get("NodeArray");
    if (!Array.isArray(array)) throw new FormatError(`${q.name}: no NodeArray`);
    const names: Names = new Map();
    for (const g of globalQbs) for (const [k, v] of g.names) names.set(k, v);
    for (const [k, v] of q.names) names.set(k, v);
    // (THPS3's own nodes, before THUGPRO's edits: the career's start state - careerStartNodes)
    const thps3Nodes = [...array];
    // TP-13 .. TP-17: THUGPRO's hand edits, into THPS3's array itself (q's: objectSectors places the game objects
    // from it too)
    const [editReport, removedNames] = applyNodeEdits(array, names, ctfCompat.edits, {
        collides,
        nonPhysicalScript: (() => {
            const visual = scriptEffects.nonPhysicalScripts([q, ...globalQbs]);
            return (script: number) => visual.has(script);
        })(),
    });
    // (THPS3's `<command> Links` statements made to name the running node's links - thps3_links.ts; the career's copy
    // too, from the same TriggerScripts)
    let linksReport = "";
    // (round T3CARS: the vehicles' own scripts THUG2 also has, under THPS3_ names - below)
    let ownRenames = new Map<number, string>();
    if (port !== null && port.level !== null) {
        const triggers = thps3Links.triggerScripts(array);
        if (port.careerLevel !== null)
            [port.careerLevelSources] = thps3Links.expandLinks(
                [...port.careerSources, port.careerLevel],
                array,
                names,
                triggers,
                false,
            );
        const [sources, r] = thps3Links.expandLinks([...port.sources, port.level], array, names, triggers);
        // (round TWINTH27: THPS3's BouncyObj_Go / BouncyObj_PlayerCollisionOff / On stay THPS3's - the engine's bouncy
        // object, game/world/bouncy_object.h, has them. Before, core bouncy_object.ts made them the rigid body's.)
        port.levelSources = sources;
        // (round LEFTOUT34: THPS3's SetParticleSysVisibility as THUG2's Visible / Invisible of the particle object -
        // thps3_particles.ts)
        let particleSwitches: number;
        [port.levelSources, particleSwitches] = rewriteParticleSwitches(port.levelSources);
        if (port.careerLevelSources !== null)
            [port.careerLevelSources] = rewriteParticleSwitches(port.careerLevelSources);
        // (round T3GLASS: every LoadSound of THPS3's scripts names THPS3's own sound file, brought as a .snd under
        // sounds\thps3 - thps3_sounds.ts)
        [port.levelSources] = rewriteSources(port.levelSources, thps3Sounds.soundRewrites(port.sounds));
        if (port.careerLevelSources !== null)
            [port.careerLevelSources] = rewriteSources(port.careerLevelSources, thps3Sounds.soundRewrites(port.sounds));
        // (round T3CARS: THPS3's vehicles run THPS3's own scripts - the ones THUG2 also has, Car_Generic01 and its
        // helpers, under THPS3_ names: thps3_vehicles.ts ownScriptRenames)
        ownRenames = thps3Vehicles.ownScriptRenames(
            port.levelSources,
            port.thug2.scripts,
            vehicleScriptRoots(array, names),
        );
        let ownRenamed: number;
        [port.levelSources, ownRenamed] = thps3Vehicles.renameScripts(port.levelSources, ownRenames);
        if (port.careerLevelSources !== null)
            [port.careerLevelSources] = thps3Vehicles.renameScripts(port.careerLevelSources, ownRenames);
        for (const v of ownRenames.values()) {
            port.level.names.set(qb.checksum(v), v);
            port.careerLevel?.names.set(qb.checksum(v), v);
        }
        // (the copies' names in the files' name tables - read from the level sources)
        for (const [k, v] of r.made) {
            port.level.names.set(k, v);
            port.careerLevel?.names.set(k, v);
        }
        linksReport =
            `${thps3Links.reportText(r)}; ` +
            `SetParticleSysVisibility: ${particleSwitches} made Visible / Invisible; vehicles' own scripts THUG2 also ` +
            `has: ${ownRenames.size} (${ownRenamed} references) under ${thps3Vehicles.OWN_PREFIX} names` +
            (ownRenames.size ? ` - ${[...ownRenames.values()].sort(compareStr).join(", ")}` : "");
    }
    const environment = qb.checksum("EnvironmentObject");
    const isEnvironment = (n: QbValue): n is Struct => {
        if (!(n instanceof Struct)) return false;
        const cls = n.get("Class");
        return cls instanceof Name && cls.value === environment;
    };
    // Environment objects not there at the start and not made by the level's start scripts (a press's other
    // position, a door open, LA's earthquake rubble: made by goal scripts THUG2 doesn't have) are left out, sectors
    // and nodes.
    const player1 = startRestart(array, names);
    const starts = [...startScripts];
    const p1Script = player1?.get("TriggerScript");
    if (p1Script instanceof Name) starts.push(p1Script.value);
    // The ProximNodes' trigger scripts too: THPS3 swaps level-of-detail with them - Airport's escalators: outside, the
    // static escalator (Create name=Escalator01, not CreatedAtStart); inside, moving game objects (the steps, not
    // converted). Left out, the static escalators were holes.
    const proxim = qb.checksum("ProximNode");
    for (const n of array) {
        if (!(n instanceof Struct)) continue;
        const cls = n.get("Class");
        const script = n.get("TriggerScript");
        if (cls instanceof Name && cls.value === proxim && script instanceof Name) starts.push(script.value);
    }
    // (TP-41: the scripts THUGPRO edited run at the start - an object's or a restart's - and what they make is kept)
    for (const s of Object.keys(ctfCompat.freeSkate?.scripts ?? {})) starts.push(qb.checksum(s));
    const [created, prefixes] = createdAtStart(q, globalQbs, names, base, starts, pc);
    const hidden = new Set<number>();
    // Sector sets a level's scripts keep switching between, left out (LEFT_OUT_PREFIXES): with both drawn they
    // fight over the same surfaces (flicker).
    const prefixesOut = leftOutPrefixes(pc, base); // (PC-THPS3-1)
    for (const node of array) {
        if (node instanceof Struct && node.get("Name") instanceof Name) {
            const text = (names.get(nameOf(node)) ?? "").toLowerCase();
            if (prefixesOut.some((p) => text.startsWith(p))) hidden.add(nameOf(node));
        }
    }
    for (const node of array) {
        if (isEnvironment(node) && node.get("Name") instanceof Name && !node.hasFlag("CreatedAtStart")) {
            const checksum = nameOf(node);
            const text = (names.get(checksum) ?? "").toLowerCase();
            if (created.has(checksum) || (text && prefixes.some((p) => text.startsWith(p)))) continue;
            if (port === null) hidden.add(checksum);
            // (kept, not there at the start: the level's scripts create them - a press's other position)
            else later.add(checksum);
        }
    }
    // (TP-16: the nodes THUGPRO took out, left out as the hidden ones)
    for (const r of removedNames) {
        hidden.add(r);
        later.delete(r);
    }
    // (every node keeps its place: the Links are indices into the array - nodes.convertNodes renumbers them; one
    // left out here is a placeholder of a class it drops)
    const kept: QbValue[] = [];
    // (round T3CARS: THUGPRO's Vehicle sets and PC-THPS3-15's solid movers stay LevelObjects - PortedNodes.vehicle)
    const levelObjectVehicles = new Set([
        ...tpNew.sets.map((s) => s.name),
        ...movers.moversFor(pc.get("PC-THPS3-15", base.toLowerCase())?.objects, name).map((m) => qb.checksum(m.name)),
    ]);
    const made = port !== null ? new PortedNodes(names, array, port, levelObjectVehicles) : null;
    for (let node of array) {
        if (!(node instanceof Struct) || (node.get("Name") instanceof Name && hidden.has(nameOf(node)))) {
            kept.push(new Struct([[new Name(qb.checksum("Class")), new Name(qb.checksum("LeftOut"))]]));
            continue;
        }
        if (made !== null) {
            const made1 = made.convert(node, port!.clumps);
            if (made1 !== null) {
                kept.push(made1);
                continue;
            }
        }
        if (isEnvironment(node)) {
            // (THPS3's sector nodes: THUG2's LevelGeometry)
            node = new Struct([...node.entries]);
            node.set("Class", new Name(qb.checksum("LevelGeometry")));
            if (!names.has(qb.checksum("LevelGeometry"))) names.set(qb.checksum("LevelGeometry"), "LevelGeometry");
            if (!node.hasFlag("CreatedAtStart") && !later.has(nameOf(node))) {
                // (made by the level's start scripts)
                node.entries.push([null, new Name(qb.checksum("CreatedAtStart"))]);
                if (!names.has(qb.checksum("CreatedAtStart")))
                    names.set(qb.checksum("CreatedAtStart"), "CreatedAtStart");
            }
        }
        let links = node.get("Links");
        // (the sector nodes keep THPS3's Links, as THUGPRO's ports do - every one of its LevelGeometry nodes has
        // THPS3's links, round CAREER3e; THUG2's own LevelGeometry nodes have Links too: a gap whose EndGap names no
        // GapID ends only at a node its start node LINKS to - RiderGapTracker::end_gap 0x00512770 - so without them
        // Foundry's trick spot rail and the other link gaps never ended. The kill zones' sectors link their restarts:
        // nodes.addKillRestarts leaves KillSkater to pick the linked one, as THUGPRO's. Other classes still lose theirs.)
        const sector = nodes.classOf(node, names);
        if (links !== undefined && sector !== "railnode" && sector !== "levelgeometry") {
            node = new Struct([...node.entries]);
            node.remove("Links");
            links = undefined;
        }
        if (Array.isArray(links) && new Set(links).size !== links.length) {
            // (Foundry's TRG_117 has Links=[70, 70]: once is enough)
            node = new Struct([...node.entries]);
            node.set("Links", [...new Set(links)]);
        }
        kept.push(node);
    }
    // (the nodes a kill may name: any kept one - addKillRestarts drops a name the converted level hasn't; round TPRULES)
    const targets = new Set<number>();
    for (const n of kept) if (n instanceof Struct && n.get("Name") instanceof Name) targets.add(nameOf(n));
    let kills = nodes.killCommands([q, ...globalQbs], targets, names);
    const wanted = new Set<number>();
    if (made !== null) {
        // the trigger scripts of the sectors and rails (run by the skater), of the restarts (THUG2 runs one on the
        // skater put there - Suburbia's TRG_Restart15 sends it into its FlailingFall, the restarts' MakeSkaterGoto
        // StartSkating1 / DropIn; THUGPRO's ports keep them - round TPRULES) and of the made nodes
        for (const node of kept) {
            if (!(node instanceof Struct)) continue;
            const script = node.get("TriggerScript");
            if (
                script instanceof Name &&
                !kills.has(script.value) &&
                ["levelgeometry", "railnode", "restart"].includes(nodes.classOf(node, names))
            ) {
                wanted.add(script.value);
            }
        }
        for (const s of made.scripts) wanted.add(s);
    }
    // (TP-12: the restarts keep THPS3's order - no Player1-first swap, 0x00566100 finds restarts by type - and the
    // spawns are then put in THUGPRO's order by applySpawns)
    const [converted, stats] = nodes.convertNodes(
        kept,
        names,
        kills,
        [],
        [...(made ? made.ids : []), ...inertNodes(kept, names).filter((n) => !(made?.ids.has(n) ?? false))],
        wanted,
        ctfCompat.spawns === undefined && pc.on("PC-THPS3-9"),
        // (round T3TUT: THPS3's start - startRestart - put first, where THUG2 starts the skater)
        (n) => player1 !== null && n.get("Name") instanceof Name && nameOf(n) === nameOf(player1),
    );
    // (the kill zones' restarts from THPS3's own links - the converted sector nodes keep them since round CAREER3e)
    kills = nodes.addKillRestarts(converted, kills, names, array);
    // (round T3CARS: the nodes' scripts among the vehicles' own ones renamed - a waypoint's SpawnObjScript Car_Decel01 is
    // THPS3's, THPS3_Car_Decel01)
    for (const n of thps3Vehicles.renameNodeScripts(converted, ownRenames)) names.set(qb.checksum(n), n);
    // TPN-THPS3: THUGPRO's new nodes appended (their Links by name) and its `set` fields written into ours - before the
    // scripts are brought along (their trigger scripts count) and before TP-18's rails (Foundry's wires find their
    // foun_wire cluster)
    const beforeNew = converted.length;
    const newReport = tpNew.nodes.length || tpNew.sets.length ? thugproNew.applyNodes(converted, names, tpNew) : [];
    // (round PHYS7: the nodes THUGPRO added, by name - TP-18's rails take a cluster among them with them)
    const addedNodes = new Set<number>();
    for (const node of converted.slice(beforeNew)) {
        const nm = node.get("Name");
        if (nm instanceof Name) addedNodes.add(nm.value);
    }
    // TP-76: the kill zones as THUGPRO's (thug2-thugpro-compat/thugpro_kills.ts; its install set by cmdConvert)
    // (TP-12's spawns, added below, count as our restarts)
    const laterRestarts = Object.keys(ctfCompat.spawns?.changed ?? {}).map((s) =>
        s.startsWith("#") ? Number.parseInt(s.slice(1), 16) >>> 0 : qb.checksum(s),
    );
    kills = thugproKills.killZones(name, kills, converted, names, newReport, laterRestarts);
    // PC-THPS3-15: plain moving props (Foundry's bucket, Tokyo's bullet trains) solid as THUG2 builds them: our
    // LevelObjects with CollisionMode=Geometry - their collision made in convertWorld (Port.solid) from THPS3's drawn
    // model; THUGPRO's Vehicle `set` and its collision of the name (TPN-THPS3-1: the bucket's) are left out for them
    // (cmdConvert)
    // (round T3LA) THPS3's vehicles are solid to the skater: every frame THPS3's vehicle object (its update 0x00484DB0 ->
    // 0x00484C00) tests each skater's move against the object's bounding box (0x0048AB90) and calls the skater's
    // collision handler (vtable slot +0x20, 0x004AA4E0: he lands on it - CarPlant - or is knocked down - CarBail). The
    // vehicles we make LevelObjects (THPS3's model drawn, its scripts moving it) get CollisionMode=Geometry and their
    // drawn model's collision (convertWorld, Port.solid) - as PC-THPS3-15's props. Before, only the register's three
    // were solid: Los Angeles' police cars and looters' van, the other levels' trucks, boats and planes had none.
    // Since round T3CARS THPS3's vehicles are THUG2 Vehicles meeting the skater as THPS3's did (its box: the engine's
    // car contact - PortedNodes.vehicle); only the ones kept LevelObjects (levelObjectVehicles) are made solid here.
    if (port !== null && made?.vehicles.size) {
        const dropped = new Set(tpNew.sets.filter((s) => s.dropSector).map((s) => s.name));
        const listed = [...made.vehicles]
            .filter((v) => !dropped.has(v))
            .map((v): movers.Mover => ({ level: name, name: names.get(v) ?? "" }))
            .filter((m) => m.name !== "");
        const [solid, solidReport] = movers.makeSolid(converted, names, listed, made.moving, "vehicles");
        for (const s of solid) port.solid.add(s);
        newReport.push(
            `  THPS3's vehicles solid (LevelObjects, CollisionMode=Geometry): ${solid.size} of ${made.vehicles.size}` +
                (made.vehicles.size > listed.length
                    ? ` (${made.vehicles.size - listed.length} THUGPRO's Vehicles - TPN-THPS3-3 sets, its model)`
                    : ""),
            ...solidReport.filter((l) => !l.includes("a solid LevelObject")),
        );
    }
    const moverChange = pc.get("PC-THPS3-15", base.toLowerCase());
    if (moverChange !== null && port !== null && made !== null) {
        const [solid, solidReport] = movers.makeSolid(
            converted,
            names,
            movers.moversFor(moverChange.objects, name),
            made.moving,
            "PC-THPS3-15",
        );
        for (const s of solid) port.solid.add(s);
        newReport.push(...solidReport);
    }
    if (port !== null) {
        // a ped profile THUG2 hasn't (THUGPRO's random_sk3_male_profile on its Rio ped, TPN-THPS3-2) crashes the game
        // when the ped is made (nodes.fixProfiles): THUG2's random one instead
        const fixed = nodes.fixProfiles(
            converted,
            names,
            (v) => port.assets.profiles.has(v) || made?.ownProfiles.has(v) === true,
        );
        if (fixed.length) newReport.push(`  ped profiles THUG2 hasn't, made THUG2's: ${fixed.join(", ")}`);
        // every human ped (THUGPRO's added ones too) on the skeleton its profile's model is rigged to - a woman's
        // on THPS6_human is twisted (thug2-level-converter-core/level_port/ped_rigs.ts; load_level_anims loads both: loadAnimsNs)
        const rigs = pedRigs.fixPedRigs(converted, names, (v) => port.assets.femaleRigs.has(v));
        if (rigs.changed.length) newReport.push(`  peds given their profile's skeleton: ${rigs.changed.join(", ")}`);
    }
    if (port === null) {
        // (static: no scripts - THUGPRO's nodes keep none either)
        const added = new Set(tpNew.nodes.map((n) => n.node));
        for (const n of converted) if (added.has(n)) n.remove("TriggerScript");
    }
    let scripts = new Map<number, Buffer>();
    let setup: string | null = null;
    let globalsText = "";
    let scriptReport = "";
    let clips: string[] = [];
    if (port !== null && made !== null) {
        port.moving = made.moving;
        // (round REACH6: a geometry node without a scene sector needs nothing here - the engine looks the sector up
        // checked, so Visible / Invisible / Create / Kill / Shatter of one are kept as THPS3 wrote them; PC-THPS3-17
        // retired: its Create / Kill were the half kept, now all are)
        [scripts, setup, globalsText, scriptReport, clips] = portScripts(
            port,
            converted,
            array,
            kills,
            names,
            name,
            base,
            player1,
            made,
            thugproNew.extraScripts(tpNew, names),
            shownPrefixes(pc, base), // (PC-THPS3-1)
            intro,
        );
    }
    // (after the scripts: their trigger scripts are THUG2's Team_Flag, not THPS3 scripts to bring along)
    // (PC-THPS3-8: our CTF from THPS3's bases - TP-10 .. TP-12 build on it, so it stays with their data)
    const tpCtf = Object.keys(ctfCompat.flags).length || Object.keys(ctfCompat.extra).length || ctfCompat.spawns;
    const [ctf, ctfScripts, ctfReport] =
        pc.on("PC-THPS3-8") || tpCtf
            ? ctfNodes(array, names, teams, ctfCompat)
            : [[] as Struct[], "", "capture the flag: not made (PC-THPS3-8 off)"];
    converted.push(...ctf);
    const netRails: string[] = [];
    const railReport = appendRails(converted, names, ctfCompat.edits?.rails ?? [], netRails, addedNodes); // (TP-18)
    let netRailsText = "";
    let flowReport = "";
    [setup, flowReport] = withGameFlowStart(name, base, globalQbs, converted, names, setup); // (round ZFSHOP2)
    [netRailsText, setup] = netRailsScript(name, netRails, setup); // (TP-18: network games only - round PHYS6)
    const spawnReport = applySpawns(converted, names, ctfCompat.spawns); // (TP-12)
    const triggers = nodes.killTriggerNames(converted, kills);
    if (port !== null) {
        // (the sectors whose trigger script runs keep their trigger faces)
        for (const n of converted) {
            if (
                n.get("TriggerScript") instanceof Name &&
                n.get("Name") instanceof Name &&
                nodes.classOf(n, names) === "levelgeometry"
            ) {
                triggers.add(nameOf(n));
            }
        }
    }
    if (port !== null) {
        // (round SUBHOUSES: the career's start state where THUGPRO's free-skate edits make it differ from THPS3's)
        port.careerStartNodes = [];
        port.careerStartReport = "";
        if (port.careerQ !== null) {
            const [careerMade, careerPrefixes] = createdAtStart(
                port.careerQ,
                port.careerQbs,
                names,
                base,
                starts,
                pc,
                true,
            );
            const start = careerStartNodes(
                thps3Nodes,
                array,
                converted,
                names,
                (n) => careerMade.has(n) || startsWithAny(names.get(n), careerPrefixes),
                careerReferences([port.careerQ, ...port.careerQbs]),
                hidden,
            );
            port.careerStartNodes = start.nodes.map((n) => qb.toNs(n, names, 1));
            port.careerStartReport =
                `career start state (THPS3's, where THUGPRO's edits differ): ${start.changed.join(", ") || "none"}` +
                (start.unreferenced.length
                    ? `; left as free skate's (no career script names them): ${start.unreferenced.join(", ")}`
                    : "");
        }
    }
    let text = nodes.nodeArrayNs(`${name}_NodeArray`, converted, names, kills, scripts.values()) + ctfScripts;
    // (round T3LA: the prefix= texts THPS3's scripts pass that THUG2's prefix rule misses - thps3_prefixes.ts)
    let prefixReport = "";
    if (port !== null) {
        const passed = thps3Prefixes.passedPrefixes(
            [q, ...globalQbs].flatMap((f) => [...f.scripts.values()]),
            names,
        );
        const thps3Names = thps3Nodes.flatMap((n) => {
            const v = n instanceof Struct ? n.get("Name") : undefined;
            return v instanceof Name ? [names.get(v.value) ?? ""] : [];
        });
        const listed = thps3Prefixes.stringPrefixes(passed, thps3Names);
        text += thps3Prefixes.stringPrefixesNs(`${name}_NodeArray`, listed);
        prefixReport =
            `string prefixes (THPS3 finds a node by them, THUG2's rule doesn't): ${listed.length}, ` +
            `${thps3Prefixes.missedNodes(listed, thps3Names)} nodes${listed.length ? ` - ${listed.join(", ")}` : ""}`;
    }
    if (port !== null && made !== null) {
        const own = port.peds
            ? [...made.ownSets]
                  .sort((a, b) => compareStr(a[0], b[0]))
                  .map(([set]): [string, string] => {
                      // (round CASSETTE3: with the animations its people's own scripts play, under THPS3's names)
                      const played = made.ownSetAnims.get(set);
                      if (played === undefined) return port.peds!.setScript(set);
                      const [script, text] = port.peds!.careerSetScript(set, played, names);
                      return [script, text];
                  })
            : [];
        // (round T3CARS: THPS3's vehicles' skeleton - thps3_vehicles.ts)
        if (made.madeVehicles) own.push(thps3Vehicles.skeletonScript());
        // (round T3TUT3: the THPS3 skater clips the level's brought tricks play - the content pipeline's load script)
        const clipLoads = clips.length ? [trickClips.trickClipLoad("thps3")] : [];
        text +=
            globalsText + (setup ?? "") + netRailsText + PED_SCRIPTS + CREATE_ONCE_SCRIPT + loadAnimsNs(own, clipLoads);
    } else if (setup !== null) {
        text += setup + netRailsText; // (a static level: its setup only TP-18's network-game rails)
    }
    let report =
        `nodes: ${converted.length} of ${array.length} kept ${valueText(stats)}; ${triggers.size} kill zones, ` +
        `${hidden.size + later.size} sectors not there at the start`;
    if (scriptReport) report += `\n  ${scriptReport}`;
    report += `\n  ${ctfReport}`;
    if (spawnReport) report += `\n  ${spawnReport}`;
    if (editReport) report += `\n  ${editReport}`;
    if (linksReport) report += `\n  ${linksReport}`;
    if (railReport) report += `\n  ${railReport}`;
    if (flowReport) report += `\n  ${flowReport}`;
    if (prefixReport) report += `\n  ${prefixReport}`;
    for (const line of newReport) report += `\n${line}`;
    return [text, hidden, triggers, report, scripts, setup !== null, clips];
}

export function writeLevelQb(
    ns: string,
    text: string,
    file: string,
    scripts: ReadonlyMap<number, Buffer>,
    port: Port | null,
    tpNew: thugproNew.LevelNew | null = null,
    report: string[] | null = null,
    netRestarts = true,
    share = true,
    moreNames: Names = new Map(), // (TP-73: the names of THUGPRO's goal scripts' checksums)
): void {
    // The node array's NeverScript text compiled, the brought scripts added (scriptPort.appendScripts); `tpNew`:
    // THUGPRO's new scripts too (TPN-THPS3: those whose name the file has already are left out and reported).
    // (network games: path followers, peds and cars kept out - no path manager or ped animations there -, restarts for the players)
    // (round NODROP: a stream component on every object whose scripts play streams on it - THPS3's objects could all
    // play them; the stream commands are kept since - nodes.supportStreams)
    const [streamText, streams] = nodes.supportStreams(text, scripts, port?.thug2.bodies ?? null);
    if (streams)
        print(`  ${path.win32.basename(file)}: ${streams} object(s) given a stream component (SupportStreams)`);
    const [netText, marked] = nodes.netGameNodes(streamText, scripts, netRestarts); // (PC-THPS3-4: netRestarts)
    if (marked) print(`  ${path.win32.basename(file)}: ${marked} node(s) changed for network games`);
    common.nsCompile(ns, netText, file);
    let all: ReadonlyMap<number, Buffer> = scripts;
    if (tpNew !== null && port !== null && tpNew.scripts.size) {
        const [added, clashes] = thugproNew.addedScripts(
            tpNew,
            new Set([...new qb.QbFile(read(file), file, true).scripts.keys(), ...scripts.keys()]),
        );
        all = new Map([...scripts, ...added]);
        if (report !== null) {
            report.push(`  TPN-THPS3 THUGPRO's new scripts: ${added.size} added`);
            if (clashes.length) report.push(`  TPN-THPS3: left out, the name ours uses already: ${clashes.join(", ")}`);
        }
    }
    if (all.size && port !== null) {
        const names: Names = new Map();
        for (const s of [...port.sources, port.level]) {
            if (s === null) throw new TypeError("no level source");
            for (const [k, v] of s.names) names.set(k, v);
        }
        if (tpNew !== null) for (const [k, v] of tpNew.names) if (!names.has(k)) names.set(k, v);
        for (const [k, v] of moreNames) if (!names.has(k)) names.set(k, v);
        for (const [k, v] of port.levelMessageNames) if (!names.has(k)) names.set(k, v);
        const data = scriptPort.appendScripts(read(file), all, names);
        fs.writeFileSync(file, data);
    }
    // PC-THPS3-18 (required): every node kind's common fields shared - the last step, after everything that reads the
    // nodes' own fields (netGameNodes here; the TrickObject strip and groundRestartsAt write the .qb again through
    // this): nodes.shareNodeFields
    if (share) {
        const level = path.win32.basename(file, ".qb");
        const shared = nodes.shareNodeFieldsIn(file, `${level}_NodeArray`, level);
        if (shared.includes) {
            print(`  ${level}.qb: node fields shared: ${shared.includes} structures, ${shared.nodes} nodes`);
        }
    }
}

// --- level structures ----------------------------------------------------------------------------------------------

// A statement's simple value: an int (plain number), a float (Float), a string.
export type SimpleValue = number | Float | string;

export function statements(q: QbFile, script: number): [number, Map<number, SimpleValue>][] {
    // A script's statements as [command name, {key: value}] with the simple values (numbers, strings, names).
    const out: [number, Map<number, SimpleValue>][] = [];
    for (const line of q.scripts.get(script) ?? []) {
        if (!line.length || line[0]![0] !== 0x16) continue;
        const command = nameValue(line[0]![1]);
        const args = new Map<number, SimpleValue>();
        let i = 1;
        while (i < line.length) {
            const [t, payload] = line[i]!;
            if (t === 0x16 && i + 2 < line.length && line[i + 1]![0] === 0x07) {
                const [vt, vp] = line[i + 2]!;
                const k = nameValue(payload);
                if (vt === 0x17 || vt === 0x18) args.set(k, unpackNumbers("<i", vp)[0]!);
                else if (vt === 0x1a) args.set(k, new Float(unpackNumbers("<f", vp)[0]!));
                else if (vt === 0x1b || vt === 0x1c) args.set(k, decodeLatin1(qb.rstripNul(vp)));
                else if (vt === 0x16) args.set(k, nameValue(vp));
                i += 3;
                continue;
            }
            i += 1;
        }
        out.push([command, args]);
    }
    return out;
}

function stripExtension(file: string): string {
    // os.path.splitext(name)[0] of a base name (leading dots aren't an extension)
    const dot = file.lastIndexOf(".");
    if (dot <= 0 || /^\.+$/.test(file.slice(0, dot + 1))) return file;
    return file.slice(0, dot);
}

export function loadScriptInfo(levelsQ: QbFile, base: string): [string | null, number | null] {
    // From THPS3's Load_<base> (levels.qb): the sky (the single-player branch's loadlevelgeometry Sky=) and the
    // lights script it calls (SetUp...Lights).
    let sky: string | null = null;
    let lights: number | null = null;
    const c = qb.checksum;
    for (const [command, args] of statements(levelsQ, c(`Load_${base}`))) {
        const text = (levelsQ.names.get(command) ?? "").toLowerCase();
        if (command === c("loadlevelgeometry")) {
            const value = args.get(c("Sky"));
            if (typeof value === "string" && value)
                sky = stripExtension(path.win32.basename(value.replaceAll("\\", "/")));
        } else if (text.startsWith("setup") && text.endsWith("lights")) {
            lights = command;
        }
    }
    return [sky, lights];
}

export function wrapDegrees(value: number): number {
    return floorMod(value + 180.0, 360.0) - 180.0;
}

// An int or a float of a statement's values (Python's isinstance(x, (int, float))), else undefined.
const numeric = (v: SimpleValue | undefined): number | undefined =>
    typeof v === "number" ? v : v instanceof Float ? v.value : undefined;

export function lighting(lightsQ: QbFile | null, script: number | null): Record<string, number | Float> {
    // THPS3's light set-up (SetDFFAmbientColor, SetDFFDirectColor / Rotation for lights 0 and 1,
    // SetDynamicLightModulationFactor) in THUG2's level structure keys. THPS3's pitch is down from the horizon
    // (90 = straight down); THUG2's the other way (THPS4's levels have -127 ...).
    const out: Record<string, number | Float> = {};
    if (!lightsQ || script === null) return out;
    const c = qb.checksum;
    for (const [command, args] of statements(lightsQ, script)) {
        const index = numeric(args.get(c("lightIndex")));
        const light = index === 0 || index === 1;
        if (command === c("SetDFFDirectColor") && light) {
            for (const [k, word] of [
                ["r", "red"],
                ["g", "green"],
                ["b", "blue"],
            ] as const) {
                const v = args.get(c(k));
                if (typeof v === "number") out[`${word}_${index}`] = v;
            }
        } else if (command === c("SetDFFDirectRotation") && light) {
            const pitch = numeric(args.get(c("pitch")));
            if (pitch !== undefined) out[`pitch_${index}`] = roundHalfEven(wrapDegrees(-pitch));
            const heading = numeric(args.get(c("heading")));
            if (heading !== undefined) out[`heading_${index}`] = roundHalfEven(wrapDegrees(heading));
        } else if (command === c("SetDynamicLightModulationFactor")) {
            const value = numeric(args.get(c("value")));
            if (value === undefined) continue;
            let k: string;
            if (args.has(c("directional"))) {
                const directional = numeric(args.get(c("directional")));
                if (directional !== 0 && directional !== 1) continue;
                k = `mod_factor_${directional}`;
            } else {
                k = "ambient_mod_factor";
            }
            out[`${k}_lo`] = new Float(roundTo(value, 4));
            out[`${k}_hi`] = new Float(roundTo(value, 4));
        }
    }
    // SetDFFAmbientColor's values are in a structure ({r= g= b=}): read from the statement's tokens.
    for (const line of lightsQ.scripts.get(script) ?? []) {
        if (line.length && line[0]![0] === 0x16 && nameValue(line[0]![1]) === c("SetDFFAmbientColor")) {
            const values = new Map<number, number>();
            for (let i = 0; i < line.length - 2; i++) {
                if (line[i]![0] === 0x16 && line[i + 1]![0] === 0x07 && line[i + 2]![0] === 0x17) {
                    values.set(nameValue(line[i]![1]), unpackNumbers("<i", line[i + 2]![1])[0]!);
                }
            }
            for (const [k, outKey] of [
                ["r", "ambient_red"],
                ["g", "ambient_green"],
                ["b", "ambient_blue"],
            ] as const) {
                const v = values.get(c(k));
                if (v !== undefined) out[outKey] = v;
            }
        }
    }
    return out;
}

// --- convert -------------------------------------------------------------------------------------------------------

export interface Args {
    command: "convert" | "selfcheck" | "music";
    levels: string[];
    thug2: string;
    thps3: string;
    out: string | null;
    ns: string;
    noObjects: boolean;
    noScripts: boolean;
    noMips: boolean;
    legacyNames: boolean;
    compat: string;
    extra: string[];
    thugpro: string; // TPN-THPS3: THUGPRO's install, read at convert time
    noThugproNew: boolean;
    noPortChanges: boolean; // PC-n: only the required ones
    noCollfix: boolean; // TPN-THPS3-1 / -2: THUGPRO's collision overlays left out (collfix.ts)
    thug2Peds?: boolean; // THUG2's people on THPS3's peds' places (as before thps3_peds.ts)
    collfixOnly?: string[] | null; // --no-collfix-only: just these overlays (their base names, e.g. SUB_TRamp06) left out
    // (port decision D-144: the career plays the levels as THPS3 had them - careerSource.careerFromSource; the
    // converter's arguments for the second conversion, and whether to make it)
    argv?: readonly string[];
    careerSource?: boolean;
    // (--one-view: the profile's conversion alone, no network variants - what core level_port/mode_layers.ts compares)
    oneView?: boolean;
}

function isDir(p: string): boolean {
    return fs.existsSync(p) && fs.statSync(p).isDirectory();
}

// str.title(): each run of letters starts upper case, the rest lower.
function title(text: string): string {
    let out = "";
    let previous = false;
    for (const ch of text) {
        const cased = ch.toLowerCase() !== ch.toUpperCase();
        out += cased ? (previous ? ch.toLowerCase() : ch.toUpperCase()) : ch;
        previous = cased;
    }
    return out;
}

export function cmdConvert(args: Args): void {
    const levelsDir = installPath(resolveInstall(args.thps3, "thps3"), "Data", "Levels");
    const out = args.out || path.join(args.thug2, STAGING);
    args.ns = requireNs(args.ns); // (--ns, NEVERSCRIPT, ... or `npx thug2-neverscript fetch` - lib/neverscript.ts)
    const table = new Map(LEVELS.map((row) => [row[0].toLowerCase(), row]));
    const wanted = args.levels.length ? args.levels : LEVELS.filter((row) => row[5]).map((row) => row[0]);
    const scriptsDir = installPath(resolveInstall(args.thps3, "thps3"), "Data", "Scripts");
    const levelsQ = new qb.QbFile(read(path.join(scriptsDir, "levels.qb")), "levels.qb");
    const lightsQ = new qb.QbFile(read(path.join(scriptsDir, "lights.qb")), "lights.qb");
    // the compatibility profile (thug2-level-converter-core/compat: thugpro - TP-10 / TP-11 - or none)
    const profile = compat.load(args.compat);
    setCollisionFormat(profile);
    const goalSettings = thugproGoals.goalSettings(profile.file("thps3_levels")); // (TP-73)
    // (TP-41: THUGPRO's edits of THPS3's scripts, written into them before anything reads them)
    const scriptEdits = freeSkateEdits(profile);
    const edit = (data: Buffer): Buffer => editScripts(data, scriptEdits);
    const globalQbs = scriptNames(args.thps3, edit);
    // (round CAREERFE) the names the game's scripts give anything by text or by name - a level's cameras among them are
    // ported (scriptCameraNames)
    const namedInScripts = scriptTextNames(sortedGlobQb(scriptsDir).map(read));
    // (round SHOPCAM4) the game's script files, which show and hide the levels' sectors too - for the z-fighting
    // resolver (core common.resolveZFight): the skate shop's TV pictures are THPS3's cassette menu's (mainmenu.qb)
    const gameScripts = sortedGlobQb(scriptsDir).map((p) => ({ file: path.win32.basename(p), data: edit(read(p)) }));
    let port: Port | null = null;
    if (!args.noScripts) {
        // (round NODROP: every script THPS3 defines, in any of its files - a script it defines nowhere is no drop)
        scriptPort.knowGameScriptsIn(installPath(resolveInstall(args.thps3, "thps3"), "Data"), "thps3");
        port = new Port(
            new scriptPort.Thug2(args.thug2),
            sortedGlobQb(scriptsDir).map(
                (p) => new scriptPort.Source(edit(read(p)), path.win32.basename(p).toLowerCase()),
            ),
            levelsQ,
            args.thps3,
            !args.thug2Peds,
        );
        // (round GLOBALSFX2: the sounds THUG2 loads at start-up - a sound of THPS3's with such a name is loaded under its own)
        const thug2 = port.thug2;
        port.sounds.reset(soundClash.startupNames((n) => thug2.scriptBody(n), thps3Sounds.THUG2_ENTRY));
    }
    // TP-73: THUGPRO's goal scripts, read from its install (none there: no goals_script, as before)
    const tpGoals = port !== null && goalSettings.enabled ? thugproGoals.openThugpro(args.thugpro) : null;
    // TP-76: THUGPRO's kill zones, read from its install (none there: ours as they are)
    // (the THUG2 sounds a kill's DeathSound may name - nodes.thug2Sound; round TPRULES)
    nodes.useThug2Sounds(args.thug2);
    // (round GLOBALSFX3: as per the original, a kill plays THPS3's own sound where THPS3 ships the file - GapSound,
    // FallPungee, LA_Skid; THUG2's only for a name THPS3 has no file for)
    const loadable =
        port === null ? new Map<number, thps3Sounds.PermSound>() : thps3Sounds.loadableSounds(port.sources);
    nodes.useSourceSounds(port === null ? null : thps3Sounds.shippedNames(args.thps3, loadable));
    thugproKills.useNs(args.ns); // (TP-76's carried scripts are decompiled with the converter's ns)
    thugproKills.useThug2(port?.thug2 ?? null); // (the scripts THUGPRO's kill-free trigger scripts call that THUG2 has)
    thugproKills.useInstall(
        thugproKills.killSettings(profile.file("thps3_levels")).enabled
            ? (tpGoals ?? thugproGoals.openThugpro(args.thugpro))
            : null,
    );
    const master = masterLevels(levelsQ);
    const thug2Names = thug2LevelNames(args.thug2);
    // (round STARTNAMES) the names the overlay's start-up Levels.qb defines for THPS3's levels - each one's entry in
    // the level list, Load_<name> / Level_<name> (core Thug2.startUpLevel): a level never brings THPS3's own
    // definition of one
    for (const [base] of LEVELS)
        port?.thug2.startUpLevel({
            level: levelName(base, master.get(qb.checksum(`Load_${base}`)) ?? null, thug2Names, args.legacyNames),
        });
    const teams = flagTeams(globalQbs);
    // our own changes to THPS3's data (PC-n: kept under --compat none; --no-port-changes keeps only the required ones)
    const pc = thps3PortChanges(!args.noPortChanges);
    staging.prepareStaging(out, !args.levels.length);
    fs.mkdirSync(out, { recursive: true });
    const manifest: { levels: Record<string, unknown>[] } = { levels: [] };
    const report: string[] = [];
    const skiesDone = new Set<string>();
    // THPS3's career (thps3_career.ts): each career level's goals script in its .qb, the career in careers/thps3.json
    const career = thps3Career.readCareer(globalQbs);
    const pickupRule = thps3Career.readPickupRule(globalQbs);
    const careerStats = thps3Career.readCareerStats(globalQbs);
    // (the career's renames of THPS3's level unlock flags: its scripts' and the level select's locks - sourceLock)
    const flagRenames = careerFlagRenames(career, (loadScript) => {
        const row = table.get(loadScript.replace(/^load_/i, "").toLowerCase());
        if (row === undefined) return null;
        return levelName(row[0], master.get(qb.checksum(`Load_${row[0]}`)) ?? null, thug2Names, args.legacyNames);
    });
    if (port !== null) {
        // (THPS3's own scripts, not TP-41's free-skate edits: those make THPS3's free skate THUGPRO's - goal-done
        // branches taken, e.g. Subway's ALF_SUB_Status `GetGoal Goal=GOAL_SCRIPTED1` decided true, which killed the
        // Thin Man's axe in the career - round CAREER3d)
        port.careerSources = sortedGlobQb(scriptsDir).map(
            (p) => new scriptPort.Source(careerScripts.careerEdit(read(p)), path.win32.basename(p).toLowerCase()),
        );
        // (the files whose copy depends on the career level - careerScripts.namesCareerLevel: remade per level below)
        port.careerLevelFiles = sortedGlobQb(scriptsDir).filter((p) => careerScripts.namesCareerLevel(read(p)));
        // (round REACH-T3GOALS: GameFlow_StartRun's career block as a script of its own - careerScripts.runStartSource)
        const gameflow = sortedGlobQb(scriptsDir).find(
            (p) => path.win32.basename(p).toLowerCase() === careerScripts.RUN_START_SOURCE,
        );
        if (gameflow === undefined) throw new FormatError(`${scriptsDir}: no ${careerScripts.RUN_START_SOURCE}`);
        port.careerSources.push(careerScripts.runStartSource(read(gameflow)));
        port.careerAllSources = port.careerSources;
        port.careerCreates = careerScripts.goalLayerCreates(port.careerSources);
        port.careerQbs = scriptNames(args.thps3, careerScripts.careerEdit);
        port.careerTrickNames = careerScripts.thug2TrickNames(
            [
                ...prx.entries(installPath(port.thug2.root, "Data", "pre", "qb_scripts.prx"), (n) =>
                    n.toLowerCase().endsWith(".qb"),
                ),
            ].map(([, data]) => data),
        );
        port.careerRenames = flagRenames;
        port.careerSecrets = career.secrets;
    }
    const careerLevels = new Map<string, thps3Career.PortedLevel>();
    const goalModels = new Set<string>();
    // (the game's script files' scripts that run in each level, by its folder's name in lower case - read once)
    let runsIn: Map<string, common.ScriptFile[]> | null = null;
    for (const folderName of wanted) {
        const row = table.get(folderName.toLowerCase());
        const folder = findFolder(levelsDir, folderName);
        if (!folder || !row) {
            report.push(`${folderName}: not a THPS3 level folder in ${levelsDir}`);
            continue;
        }
        const [base, sign, location, icon, levelNum] = row;
        setDropScope(`thps3/${base.toLowerCase()}`); // (round NODROP: the drop audit's level)
        const entryStruct = master.get(qb.checksum(`Load_${base}`)) ?? null;
        const name = levelName(base, entryStruct, thug2Names, args.legacyNames);
        // (the generated materials' and objects' checksums keep the old name: the scene and collision stay as they
        // were, and so do the sectors a saved level-editor layout names)
        const tag = legacyName(base);
        const files = levelFiles(folder, base);
        for (const kind of ["bsp", "tdx", "qb"]) {
            if (!files.has(kind)) throw new FormatError(`${folder}: no .${kind} file`);
        }
        const levelDir = staging.freshLevelFolder(out, name);
        fs.mkdirSync(levelDir, { recursive: true });

        // The node array first: the collision keeps the trigger faces of the kill zones it keeps, and the sectors
        // not there at the start are left out of both.
        const qbFile = files.get("qb")!;
        const q = new qb.QbFile(edit(read(qbFile)), qbFile);
        const once = entryStruct ? entryStruct.get("once_on_startup") : undefined;
        const dffFile = files.get("dff");
        const clumps = dffFile !== undefined && !args.noObjects ? thps3.readDff(read(dffFile), dffFile) : [];
        const bspFile = files.get("bsp")!;
        const world = thps3.readBsp(read(bspFile), bspFile);
        if (port !== null) {
            port.drawn = drawnSectors(world);
            port.particles = new Map(thps3.bspParticleSystems(read(bspFile), bspFile).map((sys) => [sys.name, sys]));
            port.particleTextures = new Map();
            port.sectors = new Set(world.sectors.map((sec) => sec.checksum));
            port.level = new scriptPort.Source(edit(read(qbFile)), "level");
            port.levelSources = null;
            port.careerLevelSources = null;
            port.clumps = new Set(clumps.map((c) => c.checksum));
            port.clumpOf = new Map(clumps.map((c) => [c.checksum, c]));
            port.moving = new Set();
            port.vehicles = new Map();
            port.copies = new Map();
            port.solid = new Set();
            // (THPS3's career: its copy of this level's scripts - thps3_career_scripts.ts)
            const careerOf = career.levels.find((l) => l.loadScript.toLowerCase() === `load_${base}`.toLowerCase());
            port.careerLevel = null;
            port.careerQ = null;
            port.careerGoals = new Set();
            port.careerGoalScripts = [];
            port.careerCompRoots = [];
            port.careerRunScripts = [];
            if (careerOf !== undefined) {
                // (CareerLevelIs decided for this level - careerScripts.careerEdit)
                const remade = new Map(
                    port.careerLevelFiles.map((p) => [
                        path.win32.basename(p).toLowerCase(),
                        new scriptPort.Source(
                            careerScripts.careerEdit(read(p), careerOf.levelNum),
                            path.win32.basename(p).toLowerCase(),
                        ),
                    ]),
                );
                port.careerSources = port.careerAllSources.map((s) => remade.get(s.label) ?? s);
                // (round REACH-T3GOALS: the goal parameters' cameras as THUG2's camera commands name them -
                // careerScripts.camerasAsNames)
                careerScripts.camerasAsNames(port.careerSources, careerScripts.cameraParams(port.careerSources));
                port.careerLevel = new scriptPort.Source(
                    careerScripts.careerEdit(read(qbFile), careerOf.levelNum),
                    "level",
                ); // (not TP-41's: as careerSources)
                port.careerQ = new qb.QbFile(careerScripts.careerEdit(read(qbFile), careerOf.levelNum), qbFile);
                port.careerGoalScripts = thps3Career.goalScriptNames(careerOf).map((n) => qb.checksum(n));
                if (careerOf.competition === null)
                    port.careerRunScripts = careerScripts.RUN_SCRIPTS.map((n) => qb.checksum(n));
                port.careerPickupRoots = [];
                port.careerPickupNodes = [];
                const careerNodes = port.careerQ.get("NodeArray");
                for (const node of Array.isArray(careerNodes) ? careerNodes : []) {
                    if (!(node instanceof Struct)) continue;
                    const n = node.get("Name");
                    const cls = node.get("Class");
                    const script = node.get("TriggerScript");
                    if (!(n instanceof Name) || !(cls instanceof Name) || !(script instanceof Name)) continue;
                    if (cls.value !== qb.checksum("GameObject")) continue;
                    if (
                        careerScripts.goalLayerMakes(port.careerCreates, n.value, port.careerQ.names.get(n.value) ?? "")
                    ) {
                        port.careerPickupRoots.push(script.value);
                        port.careerPickupNodes.push(n.value);
                    }
                }
                const steps = careerOf.competition?.steps ?? [];
                const isScript = (v: number): boolean => port.careerSources.some((src) => src.scripts.has(v));
                port.careerCompRoots = [
                    ...new Set([
                        ...steps.map((st) => qb.checksum(st.script)),
                        ...thps3Career.compStepScripts(steps, isScript),
                    ]),
                ];
                port.careerGoals = new Set(
                    thps3Career.goalIds(careerOf, name, {
                        skate: [],
                        tape: "",
                        flags: thps3Career.flagGoalsOf(careerOf),
                    }),
                );
            }
        }
        const compatData = levelCompat(profile, name);
        // TPN-THPS3: THUGPRO's own content, read from its install (--thugpro; --no-thugpro-new or --compat none: none)
        let newEntries = args.noThugproNew
            ? []
            : thugproNew.levelEntries(compat.thugproNew(profile, "thps3_levels"), name);
        // --no-collfix: THUGPRO's invisible collision overlays (`*_collfix` / `*_coll`: collision object and node) left
        // out, and the THPS3 node one replaced (TP-14 switched it off) kept as THPS3 has it - to try both (collfix.ts)
        if (args.noCollfix) {
            const all = newEntries;
            newEntries = collfix.withoutCollfix(all, args.collfixOnly ?? null);
            const flags = compatData.edits?.flags;
            const kept = flags
                ? collfix.replacedNodes(
                      all.filter((e) => !newEntries.includes(e)),
                      Object.keys(flags),
                  )
                : [];
            if (flags && kept.length) {
                compatData.edits!.flags = Object.fromEntries(Object.entries(flags).filter(([n]) => !kept.includes(n)));
            }
            if (all.length !== newEntries.length || kept.length) {
                report.push(
                    `  --no-collfix: ${all.length - newEntries.length} TPN-THPS3 overlay entries left out` +
                        (kept.length ? `; THPS3's ${kept.join(", ")} kept (TP-14 flags not applied)` : ""),
                );
            }
        }
        const tpNew = thugproNew.loadNew(newEntries, args.thugpro);
        if (compat.restartsOnly(profile) && newEntries.length)
            report.push(
                `  free skate: of TPN-THPS3 its restarts - ${thugproNew.restartsAlone(tpNew).join(", ") || "none"}`,
            );
        for (const line of thugproNew.resolveGlobals(tpNew, [q, ...globalQbs])) report.push(`  ${line}`);
        // (TPN-THPS3-3 only in network games - the user's decision 2026-12-14: outside them THPS3's own Vehicle)
        report.push(
            ...netOnlySets(tpNew, (q.get("NodeArray") as QbValue[] | undefined) ?? [], compatData.edits?.flags),
        );
        // (PC-THPS3-15: the plain moving props stay our solid LevelObjects - THUGPRO's Vehicle `set` left out for them)
        const solidMovers = movers.moversFor(pc.get("PC-THPS3-15", base.toLowerCase())?.objects, name);
        if (solidMovers.length && port !== null) {
            const listed = new Set(solidMovers.map((m) => qb.checksum(m.name)));
            const kept = tpNew.sets.filter((s) => !listed.has(s.name));
            if (kept.length !== tpNew.sets.length)
                report.push(`  PC-THPS3-15: ${tpNew.sets.length - kept.length} TPN-THPS3-3 Vehicle sets left out`);
            tpNew.sets = kept;
            // (their collision is THPS3's own shape, made from the drawn model in convertWorld - the user's decision
            // 2026-10-21: THUGPRO's smaller collision of the name (TPN-THPS3-1, the bucket's 134 faces) left out)
            const keptCol = tpNew.collision.filter((o) => !listed.has(o.checksum));
            if (keptCol.length !== tpNew.collision.length)
                report.push(
                    `  PC-THPS3-15: ${tpNew.collision.length - keptCol.length} TPN-THPS3-1 collision objects left out (THPS3's shape instead)`,
                );
            tpNew.collision = keptCol;
        }
        const [nodeText, hidden, triggers, nodeReport, scripts, hadSetup, clips] = convertNodeArray(
            q,
            globalQbs,
            name,
            base,
            once instanceof Name ? [once.value] : [],
            port,
            teams,
            compatData,
            tpNew,
            pc,
            levelCollides(
                world,
                (q.get("NodeArray") as QbValue[] | undefined) ?? [],
                new Map([...globalQbs.flatMap((g) => [...g.names]), ...q.names]),
                solidMovers.map((m) => qb.checksum(m.name)),
            ),
            introScripts(entryStruct),
        );
        let text = nodeText;
        let hasSetup = hadSetup; // (round GLOBALSFX2: a level without a setup script gets one for its sounds)
        // (round LEFTOUT34: the particle objects' textures, from the level's own folder - written below with the tdx)
        if (port !== null) text += thps3Particles.loadParticleTexturesNs(name, port.particleTextures.keys());
        // (the one camera animation free skate's cut scenes play - careerScripts.PLAY_CAM, as the career's)
        if (port !== null) text += `\n${careerScripts.playCamNs()}\n`;
        // (round LEFTOUT34B: the cameras free skate's scripts play - written beside the level, loaded by the level's
        // LoadCameras; the career's LoadCameras, which replaces it, loads them too)
        // (round CAREERFE: and every camera of the level's .bsp the game's scripts name - THPS3's front end played its skate
        // shop's (mainmenu.qb's Cam_MainMenu01..., frontendcamanims.qb's Cam_CASHead01_Anim...) from its global scripts,
        // which no level script reaches)
        const scriptCameras =
            port === null ? [] : scriptCameraNames(read(files.get("bsp")!), files.get("bsp")!, namedInScripts);
        const cameraNames = new Set([...(port?.levelCameras ?? []), ...scriptCameras]);
        const levelCameras = cameraNames.size
            ? levelCameraFiles(cameraNames, read(files.get("bsp")!), files.get("bsp")!)
            : [];
        for (const cam of levelCameras)
            fs.writeFileSync(
                path.join(levelDir, `${cam.name}.ska.xbx`),
                thps3Cameras.thug2CameraSka(cam.camera, `${files.get("bsp")!} ${cam.name}`),
            );
        if (levelCameras.length) {
            text += thps3Career.loadCamerasScript(name, levelCameras);
            report.push(
                `  free skate: cameras ${levelCameras.map((cam) => `${cam.name} (${cam.frames} frames)`).join(", ")}`,
            );
        }
        const careerLevel = career.levels.find((l) => l.loadScript.toLowerCase() === `load_${base}`.toLowerCase());
        const qbPath = path.join(levelDir, `${name}.qb`);
        const qbReport: string[] = [];
        writeLevelQb(args.ns, text, qbPath, scripts, port, tpNew, qbReport, pc.on("PC-THPS3-4"), pc.on("PC-THPS3-18"));
        // TP-73: THUGPRO's goal scripts - its goals_script, the level scripts it reaches that ours hasn't, THUGPRO's
        // global ones / values they need (thug2-thugpro-compat/thugpro_goals.ts); ours of the same names out
        let goals: thugproGoals.GoalScripts | null = null;
        if (tpGoals !== null && port !== null) {
            const compiled = new qb.QbFile(read(qbPath), qbPath, true);
            const nodeNames = new Set<number>();
            const array = compiled.get(`${name}_NodeArray`);
            if (Array.isArray(array))
                for (const n of array)
                    if (n instanceof Struct && n.get("Name") instanceof Name)
                        nodeNames.add((n.get("Name") as Name).value);
            goals = thugproGoals.goalScripts({
                thugpro: tpGoals,
                key: name,
                thug2: port.thug2,
                ours: { scripts: new Set(compiled.scripts.keys()), nodes: nodeNames },
                engineOnly: goalSettings.engineOnly,
            });
            if (goals !== null) {
                for (const [k, v] of goals.scripts) {
                    if (tpNew.scripts.has(k)) continue; // (TPN-THPS3 brings it already: THUGPRO's same script)
                    if (compiled.scripts.has(k) && !scripts.has(k))
                        throw new FormatError(
                            `${name}: TP-73's ${goals.names.get(k) ?? k} is in the node array's text`,
                        );
                    scripts.set(k, v);
                }
                text += goals.globalsNs;
                qbReport.push(...goals.report);
                writeLevelQb(
                    args.ns,
                    text,
                    qbPath,
                    scripts,
                    port,
                    tpNew,
                    null,
                    pc.on("PC-THPS3-4"),
                    pc.on("PC-THPS3-18"),
                    goals.names,
                );
            }
        }
        const goalNames: Names = goals?.names ?? new Map();
        const tdxFile = files.get("tdx")!;
        let tdx = thps3.readTdx(read(tdxFile), tdxFile);
        if (port?.particleTextures.size) {
            // (round LEFTOUT34: THPS3's particle textures as THUG2 pictures in the level's folder -
            // thps3_particles.ts particleImage; loaded by the level's LoadAllParticleTextures)
            const byName = new Map(tdx.map((t) => [t.name.toLowerCase(), t]));
            const missing: string[] = [];
            for (const [stem, texName] of [...port.particleTextures].sort((a, b) => compareStr(a[0], b[0]))) {
                const t =
                    byName.get(texName.toLowerCase()) ?? byName.get(thps3Particles.textureStem(texName).toLowerCase());
                if (t === undefined) {
                    missing.push(texName);
                    continue;
                }
                fs.writeFileSync(path.join(levelDir, `${stem}.img.xbx`), thps3Particles.particleImage(t));
            }
            report.push(
                `  particle textures: ${port.particleTextures.size - missing.length} from the level's dictionary` +
                    (missing.length ? `; not in it (THUG2's default texture): ${missing.join(", ")}` : ""),
            );
        }
        let objects: [thps3.Sector[], ObjectMaterial[]] | null = null;
        // (each vehicle its own copy of its model: a LevelObject draws the sector of its node's name)
        const vehicles: thps3.Clump[] = [];
        const modelsAdded = new Set<string>();
        // (TPN-THPS3 `set`: objects THUGPRO draws with its own model - ours's copy of THPS3's left out)
        const dropped = new Set(tpNew.sets.filter((s) => s.dropSector).map((s) => s.name));
        if (port !== null) {
            const byVehicle = [...port.vehicles].sort((a, b) => a[0] - b[0] || compareStr(a[1], b[1]));
            for (const [nodeName, model] of byVehicle) {
                const [clump, modelTdx] = port.model(model)!;
                vehicles.push({ ...clump, checksum: nodeName });
                if (!modelsAdded.has(model.toLowerCase())) {
                    modelsAdded.add(model.toLowerCase());
                    tdx = [...tdx, ...modelTdx];
                }
            }
            const byChecksum = new Map(clumps.map((c) => [c.checksum, c]));
            for (const [nodeName, source] of [...port.copies].sort((a, b) => a[0] - b[0] || a[1] - b[1])) {
                const clump = byChecksum.get(source);
                if (clump === undefined) throw new RangeError(`KeyError: ${source}`);
                vehicles.push({ ...clump, checksum: nodeName });
            }
        }
        if (clumps.length || vehicles.length) {
            const names: Names = new Map(q.names);
            for (const g of globalQbs) for (const [k, v] of g.names) names.set(k, v);
            objects = objectSectors(
                [...clumps, ...vehicles].filter((c) => !dropped.has(c.checksum)),
                q.get("NodeArray"),
                names,
                tag,
                world.materials.length,
                port !== null ? port.moving : new Set(),
            );
            report.push(
                `  game objects: ${objects[0].length} sectors (${port !== null ? port.moving.size : 0} moving; ${port !== null ? port.solid.size : 0} solid)`,
            );
        }
        convertWorld(world, tdx, name, levelDir, report, {
            keepTriggers: (checksum) => triggers.has(checksum),
            skip: hidden,
            mips: !args.noMips,
            objects,
            tag,
            colEdits: new Map(
                Object.entries(compatData.collision ?? {}).map(([k, v]) => [compatName(k, new Map()).value, v]),
            ),
            thugproNew: tpNew,
            solid: port !== null ? port.solid : new Set(),
        });
        // (THUG2 plays the sounds of the terrains a level's LoadTerrain loads: every terrain the written collision's
        // faces have - its hand edits applied - is loaded: nodes.withLoadTerrain, round TERRAINSOUND)
        const faceTerrains = nodes.terrainNames(
            nodes.colTerrains(
                thug2Col.readCol(fs.readFileSync(path.join(levelDir, `${name}.col.xbx`)), name, [thug2Col.VERSION], {
                    tree: false,
                }),
            ),
        );
        text = nodes.withLoadTerrain(text, faceTerrains);
        // (round GLOBALSFX2) THPS3's start-up sounds the level's scripts name (the career's too, in the career only),
        // loaded by the level's setup script - thps3_sounds.ts
        if (port !== null) {
            const sfx = port.sources.find((src) => src.label === "skater_sfx.qb");
            const startup = sfx === undefined ? [] : thps3Sounds.permSounds(sfx);
            // (round GLOBALSFX3) the sounds the level's kills play (DeathSound=<name> in its node array text) that are not
            // start-up ones are loaded by the level too: THPS3's LoadSound of them, named by the kill
            const killSounds = [...text.matchAll(/\bDeathSound\s*=\s*(\w+)/g)].map((m) => qb.checksum(m[1]!));
            const known = new Set(startup.map((x) => x.name));
            const extra = [...new Set(killSounds)].flatMap((n) => (known.has(n) ? [] : (loadable.get(n) ?? [])));
            const perm = [...startup, ...extra];
            const killWords: thps3Sounds.Word[] = killSounds.map((n) => {
                const p = Buffer.alloc(4);
                p.writeUInt32LE(n);
                return { t: 0x16, p };
            });
            const freeWords = [...scripts.values()].map(thps3Sounds.compiledWords);
            freeWords.push(killWords);
            const free = thps3Sounds.soundsNeeded(perm, freeWords);
            const freeNames = new Set(free.map((x) => x.name));
            const careerOnly = port.careerScripts.size
                ? thps3Sounds
                      .soundsNeeded(perm, [
                          ...freeWords,
                          ...[...port.careerScripts.values()].map(thps3Sounds.compiledWords),
                      ])
                      .filter((x) => !freeNames.has(x.name))
                : [];
            if (free.length || careerOnly.length) {
                const allNames = new Map<number, string>();
                for (const src of [...port.sources, port.level])
                    if (src !== null) for (const [k, v] of src.names) allNames.set(k, v);
                const loadsName = `${name}_ported_sounds`;
                let body = thps3Sounds.loadsNs(free, allNames, port.sounds);
                if (careerOnly.length)
                    body += `    if GameModeEquals is_ported_career {\n${thps3Sounds.loadsNs(careerOnly, allNames, port.sounds)}    }\n`;
                text += `script ${loadsName} {\n${body}}\n`;
                [text, hasSetup] = thps3Sounds.hookStart(text, `${name}_setup`, loadsName, hasSetup);
                report.push(
                    `  global sounds: ${free.length} loaded, ${careerOnly.length} more in the career (THPS3's ${startup.length} start-up sounds)`,
                );
            }
        }
        writeLevelQb(
            args.ns,
            text,
            qbPath,
            scripts,
            port,
            tpNew,
            null,
            pc.on("PC-THPS3-4"),
            pc.on("PC-THPS3-18"),
            goalNames,
        );
        // (TrickObject / Cluster stay on every node as THPS3 has them and THUGPRO keeps them: the graffiti code
        // tolerates one without a scene sector - PC-THPS3-6 retired, round TPPASS2-GEO)
        const withoutTricks = text;
        // (restarts over nothing or over a kill zone: no network spawns, no kill targets - nodes.groundRestarts)
        const [grounded, groundReport] = pc.on("PC-THPS3-7")
            ? nodes.groundRestartsAt(
                  withoutTricks,
                  levelDir,
                  name,
                  COLLISION.ungrounded.get(name.toLowerCase()) ?? new Set(),
              )
            : [withoutTricks, [] as string[]];
        text = grounded;
        if (groundReport.length)
            writeLevelQb(
                args.ns,
                text,
                qbPath,
                scripts,
                port,
                tpNew,
                null,
                pc.on("PC-THPS3-4"),
                pc.on("PC-THPS3-18"),
                goalNames,
            );
        report.push(...groundReport);
        report.push(`  ${nodeReport}`);
        if (port?.linkGapReport) report.push(`  ${port.linkGapReport}`);
        report.push(...qbReport);
        // (round NOHIDE: no proximity hiding - core proxim_hide.ts; it replaced CULL2's ShownSide)
        report.push(`  ${proximHide.noHideFolder(levelDir, name)}`);
        // (z-fighting: the scene's coplanar overlaps resolved, once its qb says what is drawn - zfight_resolve.ts)
        // (round ZFSHOP: only the game's scripts that run in the level - core common.levelGameScripts)
        runsIn ??= common.levelGameScripts(gameScripts, common.levelFolderScripts(levelsDir));
        common.resolveZFight(levelDir, name, report, runsIn.get(path.basename(folder).toLowerCase()) ?? []);
        // TPN-THPS3: THUGPRO's models (<staging>\models\..., installed into the overlay's models folder) and what of
        // THUGPRO's wasn't found or didn't match
        for (const [file, data] of tpNew.models) {
            const target = path.join(out, "models", file);
            fs.mkdirSync(path.dirname(target), { recursive: true });
            fs.writeFileSync(target, data);
        }
        if (newEntries.length) {
            const counts = Object.entries(tpNew.counts).map(([k, v]) => `${v} ${k}`);
            report.push(
                `  TPN-THPS3 THUGPRO's new content: ${counts.join(", ") || "nothing"} of ${newEntries.length} entries`,
            );
            for (const w of tpNew.warnings) report.push(`  TPN-THPS3 warning: ${w}`);
        }

        // The sky (scene and textures, no collision - as THUG2's own skies).
        const [skyBase, lightsScript] = loadScriptInfo(levelsQ, base);
        let sky: string | null = null;
        if (skyBase) {
            const skyFolder = findFolder(levelsDir, skyBase);
            const skyFiles = skyFolder ? levelFiles(skyFolder, skyBase) : new Map<string, string>();
            const skyBsp = skyFiles.get("bsp");
            const skyTdx = skyFiles.get("tdx");
            if (skyBsp !== undefined && skyTdx !== undefined) {
                // (named as its level: rio_sky with rio, thps3_sk3ed_bch_sky with thps3_ware)
                sky = name === tag ? legacyName(skyBase) : skyBase.toLowerCase();
                if (!skiesDone.has(sky)) {
                    convertWorld(
                        thps3.readBsp(read(skyBsp), skyBsp),
                        thps3.readTdx(read(skyTdx), skyTdx),
                        sky,
                        path.join(out, "levels", sky),
                        report,
                        { withCol: false, mips: !args.noMips, tag: legacyName(skyBase) },
                    );
                    skiesDone.add(sky);
                }
            }
        }
        const ownName = entryStruct?.get("level_name");
        const displayName = typeof ownName === "string" ? ownName : title(sign);
        const entry: Record<string, unknown> = {
            folder: base,
            level: name,
            sky,
            display: `THPS3 ${sign}`,
            name: displayName,
            game: "THPS3",
            location,
            icon,
            level_num: levelNum,
            default_stats: 6,
            lighting: lighting(lightsQ, lightsScript),
        };
        if (hasSetup) entry.setup_script = `${name}_setup`;
        // (round T3INTRO: its intro scripts as brought - the engine's SpawnLevelScript reads them off the level structure)
        for (const field of INTRO_FIELDS)
            if (port?.levelIntro[field] !== undefined) entry[field] = port.levelIntro[field];
        // (round T3INTRO2: the career level its load script starts - the engine's THPS3 CareerStartLevel as it loads,
        // which free skate's PortedCareer_CareerLevelIs answers by; core ported_levels.ts)
        const sourceLevelNum = sourceCareerLevel(levelsQ, base);
        if (sourceLevelNum !== null) entry.source_career_level = sourceLevelNum;
        if (goals !== null) entry.goals_script = goals.goalsScript; // (TP-73)
        const lock = sourceLock(entryStruct, levelsQ.names, flagRenames);
        if (lock !== null) entry.source_lock = lock;
        // (round FSMENUS, D-189: no main-menu item of a level's own - round T3TUT2's TUTORIALS; the tutorials stay in the
        // level select)
        // (round T3TUT3: the THPS3 skater clips its brought tricks play - the pipeline retargets them: trick_clips.ts)
        if (clips.length) entry[trickClips.TRICK_CLIPS_KEY] = clips;
        manifest.levels.push(entry);
        // (levels.json has no `load` for these: the load script is Load_<level>, ported_levels.loadOf)
        if (careerLevel !== undefined) {
            // The career's own .qb (career-framework, CAREER4b): loaded only in the ported career, after the level's
            // own - its goals script, pick-up nodes and scripts; free skate and network games never read it. (Without
            // a Port - --no-scripts - THPS3's pick-up models can't be read: no pick-ups.)
            const qbNames: Names = new Map();
            for (const g of globalQbs) for (const [k, v] of g.names) qbNames.set(k, v);
            for (const [k, v] of q.names) qbNames.set(k, v);
            for (const [k, v] of port?.careerMessageNames ?? []) if (!qbNames.has(k)) qbNames.set(k, v);
            // (the career copy's scripts: not those TP-73 / TPN-THPS3 put in place of ours - those stay the level's)
            const ownScripts = new Map<number, Buffer>();
            const replaced: string[] = [];
            for (const [k, code] of port?.careerScripts ?? []) {
                if (goals?.scripts.has(k) || tpNew.scripts.has(k)) replaced.push(qbNames.get(k) ?? `#${hex8(k)}`);
                else ownScripts.set(k, code);
            }
            const flags = port !== null ? thps3Career.flagGoalsOf(careerLevel) : [];
            // (the cameras THPS3 plays while it lists the goals at the run's start - in the level's .bsp; the classic
            // intro plays them as the goals' view_goals_cameras - round C3RUN)
            const bspCameras = thps3Cameras.readCameras(read(bspFile), bspFile);
            const cameras = new Map<string, thps3Career.CareerCamera & { camera: thps3Cameras.LevelCamera }>();
            // (round REACH-T3GOALS2: every string of its goal parameters the .bsp has as a camera - THPS3's own GameStart /
            // EndGame play CameraLevelEnd and the goals' Camera...Complete too, not only the goals' own cameras)
            for (const cameraName of careerLevel.texts.values()) {
                const camera = bspCameras.find((cam) => cam.checksum === qb.checksum(cameraName));
                if (camera?.frames.length && !cameras.has(cameraName.toLowerCase()))
                    cameras.set(cameraName.toLowerCase(), {
                        name: cameraName,
                        frames: Math.round(camera.frames.at(-1)!.time * 60),
                        camera,
                    });
            }
            // (round COMPS: the cameras the competition's sequences play - their parameters' strings the .bsp has)
            for (const cameraName of thps3Career.compStepStrings(careerLevel)) {
                const camera = bspCameras.find((cam) => cam.checksum === qb.checksum(cameraName));
                if (camera?.frames.length && !cameras.has(cameraName.toLowerCase()))
                    cameras.set(cameraName.toLowerCase(), {
                        name: cameraName,
                        frames: Math.round(camera.frames.at(-1)!.time * 60),
                        camera,
                    });
            }
            const c = thps3Career.careerLevelQb(
                careerLevel,
                name,
                port !== null ? q.get("NodeArray") : undefined,
                qbNames,
                pickupRule,
                flags,
                port !== null
                    ? careerScripts.careerScriptsNs(name, flags) +
                          (port.careerSecrets.length ? careerScripts.unlockNextSecretNs(port.careerSecrets) : "") +
                          port.careerStylesNs +
                          port.careerGlobals +
                          port.careerPedAnims
                    : "",
                port === null ? [] : [...port.careerPedNodes, ...port.careerStartNodes],
                cameras,
                port?.careerCreates,
            );
            // (the cameras its goals name: written beside the level, loaded by the career's LoadCameras - THUG2's
            // load_level runs it after the level's .qb files, outside network games; only the career .qb has it.
            // And those the career copy's cut scenes play - careerScripts.cameraRewrites, round SUBHOUSES)
            const usedCameras = [...new Set(c.usedCameras)].map((n) => cameras.get(n.toLowerCase())!);
            if (port !== null) {
                for (const name of [...new Set([...port.careerCameras, ...port.levelCameras])].sort(compareStr)) {
                    const camera = bspCameras.find((cam) => cam.checksum === qb.checksum(name));
                    if (!camera?.frames.length || usedCameras.some((u) => u.name.toLowerCase() === name.toLowerCase()))
                        continue;
                    usedCameras.push({ name, frames: Math.round(camera.frames.at(-1)!.time * 60), camera });
                }
            }
            for (const cam of usedCameras)
                fs.writeFileSync(
                    path.join(levelDir, `${cam.name}.ska.xbx`),
                    thps3Cameras.thug2CameraSka(cam.camera, `${bspFile} ${cam.name}`),
                );
            if (usedCameras.length)
                c.report.push(
                    `career: cameras ${usedCameras.map((cam) => `${cam.name} (${cam.frames} frames)`).join(", ")}`,
                );
            const careerPath = path.join(levelDir, `${name}_career.qb`);
            common.nsCompile(
                args.ns,
                `${c.text}
${thps3Career.loadCamerasScript(name, usedCameras)}`,
                careerPath,
            );
            if (ownScripts.size && port !== null) {
                const scriptNamesAll: Names = new Map(qbNames);
                for (const s of [...port.careerSources, port.careerLevel])
                    if (s !== null) for (const [k, v] of s.names) if (!scriptNamesAll.has(k)) scriptNamesAll.set(k, v);
                for (const id of port.careerGoals) scriptNamesAll.set(qb.checksum(id), id);
                for (const t of [
                    "GoalManager_HasWonGoal",
                    careerScripts.START_GAP_TRICK,
                    careerScripts.CREATE_PANEL_MESSAGE,
                    careerScripts.KILL_PANEL_MESSAGE,
                    careerScripts.PANEL_MESSAGE,
                    careerScripts.KILL_MESSAGES_SCRIPT,
                    careerScripts.CHANGE_MESSAGE_SCRIPT,
                    careerScripts.PLAY_CAM,
                    CREATE_ONCE,
                ])
                    scriptNamesAll.set(qb.checksum(t), t);
                fs.writeFileSync(careerPath, scriptPort.appendScripts(read(careerPath), ownScripts, scriptNamesAll));
            }
            // (round NOHIDE: the career's copies of the level's scripts - loaded after them - read as the career has
            // them, by the same rule as the level's)
            c.report.push(
                proximHide.noHideFolder(levelDir, `${name}_career`, { overrides: [path.basename(careerPath)] }),
            );
            if (port !== null) {
                if (port.careerStartReport) c.report.push(port.careerStartReport);
                const calls = careerScripts.gotCalls(ownScripts);
                if (port.careerPedReport) c.report.push(port.careerPedReport);
                c.report.push(
                    `${port.careerReport}; goals' calls: ${flags
                        .map(
                            (k) =>
                                `${k} ${
                                    calls
                                        .get(k)
                                        ?.map((n) => qbNames.get(n) ?? hex8(n))
                                        .join("/") ?? "NONE"
                                }`,
                        )
                        .join(", ")}` + (replaced.length ? `; kept THUGPRO's: ${replaced.join(", ")}` : ""),
                );
            }
            for (const m of c.models) goalModels.add(m);
            report.push(...c.report.map((l) => `  ${l}`));
            careerLevels.set(careerLevel.loadScript.toLowerCase(), {
                level: name,
                loadScript: `Load_${name}`,
                goals: c.goals,
                nodes: c.nodes,
            });
        }
    }
    // THPS3's pick-up models the careers' nodes draw (models\THPS3_Goals\...)
    if (port !== null)
        for (const m of [...goalModels].sort(compareStr)) report.push(writeGoalModel(port, m, out, !args.noMips));
    // (round T3CARS) THPS3's vehicle models the levels' Vehicles draw (models\thps3\...) and their skeleton
    if (port?.carModels.size) {
        for (const m of [...port.carModels.values()].sort(compareStr))
            report.push(writeVehicleModel(port, m, out, args.ns, !args.noMips));
        fs.mkdirSync(path.join(out, "skeletons"), { recursive: true });
        fs.writeFileSync(path.join(out, `${thps3Vehicles.SKELETON_FILE}.xbx`), thps3Vehicles.skeletonFile());
        report.push(`vehicles: ${port.carModels.size} THPS3 models, skeleton ${thps3Vehicles.SKELETON_FILE}`);
    }
    if (careerLevels.size) {
        fs.mkdirSync(path.join(out, "careers"), { recursive: true });
        const json = thps3Career.careerJson(
            career,
            careerLevels,
            careerStats,
            thps3Career.readExceptionOrder(globalQbs),
        );
        // (round SAVEIMPORT) THPS3's own save imported into the career: where it is, how its bits map (thps3_save.ts)
        const saveConstants = new careerSave.SaveConstants(globalQbs);
        const saveImport = thps3Save.saveImport(
            saveConstants,
            career,
            careerLevels,
            path.resolve(resolveInstall(args.thps3, "thps3"), ...thps3Save.SAVE_FILE),
        );
        json.save_import = saveImport;
        // (round T3LOAD) THPS3's saved created skaters (Load Skater, Save changes - thps3_save.ts casFiles)
        json.cas_files = thps3Save.casFiles(
            path.resolve(resolveInstall(args.thps3, "thps3"), ...thps3Save.CAS_FOLDER),
            saveConstants,
        );
        // (round PERSKATER) what THPS3 kept per skater: each skater its own career and stats (thps3_save.ts perSkater)
        json.per_skater = thps3Save.perSkater(
            saveImport,
            thps3Career.readSkaterStarts(globalQbs),
            thps3Save.flagsByParameter(globalQbs, saveConstants), // (round T3CHEATS2: CHEAT_ON_n, shared from 100 on)
        );
        // (round T3CHEATS2) the script THPS3's Reset Level Goals runs - in each career level's copy (convertLevel)
        json.reset_goals_script = careerScripts.RESET_GOALS_SCRIPT;
        // (round CAREERPHYSICS) THPS3's physics.qb beside the career (its `physics`)
        const physics = sortedGlobQb(scriptsDir).find((p) => path.win32.basename(p).toLowerCase() === "physics.qb");
        if (physics === undefined) exitWith(`${scriptsDir}: physics.qb not found`);
        fs.writeFileSync(path.join(out, "careers", thps3Career.PHYSICS_FILE), fs.readFileSync(physics));
        // (round CAREERMOVES) THPS3's scripts beside the career - the pipeline makes its trick set from them - and its
        // skaters' default key bindings, the career profile's (core skater_profile.ts)
        const staged = careerTricks.stageScripts(
            scriptsDir,
            path.join(out, "careers", careerTricks.SCRIPTS_FOLDER("thps3")),
        );
        json.trick_set = { scripts: careerTricks.SCRIPTS_FOLDER("thps3"), source: "THPS3 Data\\Scripts" };
        const read = careerTricks.readScripts(
            sortedGlobQb(scriptsDir).map((p) => ({ data: fs.readFileSync(p), label: path.win32.basename(p) })),
        );
        const profile = careerTricks.skaterProfile(
            read.files,
            "THPS3 Data\\Scripts\\skater_profile.qb master_skater_list (default_trick_mapping, specials)",
        );
        if (profile !== undefined) json.skater_profile = profile;
        report.push(
            `career: THPS3's tricks - ${staged} scripts staged (${read.unread.length ? `not read for the profile: ${read.unread.join(", ")}` : "all read"}); skater profile ${profile === undefined ? "NONE (no custom skater)" : `${Object.keys(profile.trick_mapping).length} keys, ${profile.specials.length} specials, ${Object.keys(profile.skaters).length} pros`}`,
        );
        // (round C4MUSIC) THPS3's soundtrack: its songs into streams\music, the career's playlist (thps3_music.ts)
        json.music = thps3Music.writeMusic(args.thps3, out, report);
        // (round T3CHEATS3, D-91) THPS3's movies: movies\bik\thps3_<name>.mpg (thps3_movies.ts)
        thps3Movies.writeMovies(args.thps3, out, report);
        fs.writeFileSync(path.join(out, "careers", "thps3.json"), `${JSON.stringify(json, null, 2)}\n`);
        report.push(`career: careers/thps3.json (${careerLevels.size} levels)`);
    }
    // (round NODROP) THPS3's streams the levels' scripts play: the stream pack. (round T3CHEATS3: read from every
    // level's finished .qb files in the staging folder - their scripts, node arrays and structures, so a stream named
    // by a random's choices or given to a parameter (the peds' node-given voices) is in it too: core streamsPlayed;
    // the levels of an earlier convert kept in the folder count as well)
    if (port !== null) for (const c of streamPack.streamsPlayed(stagedLevelCode(out))) port.streams.add(c);
    if (port?.streams.size)
        thps3Music.writeStreams(args.thps3, out, port.streams, streamPack.thug2Streams(args.thug2), report);
    // (round T3GLASS) THPS3's sounds the scripts load: .snd files under sounds\thps3
    if (port?.sounds.size) thps3Sounds.writeSounds(args.thps3, out, port.sounds, report);
    // (round GLOBALSFX2) the scripts' names of a sound that was loaded under a name of its own: the new name
    if (port?.sounds.renamed.size) {
        const thug2 = port.thug2;
        const done = soundClash.renameOutput(
            manifest.levels.map((l) => path.join(out, "levels", String(l.level))),
            port.sounds.renamed,
            [...thug2.bodies.keys()].map((k): [number, readonly soundClash.Word[]] => [k, thug2.scriptBody(k) ?? []]),
        );
        report.push(
            `sounds of THUG2's names (${port.sounds.renamed.size}) loaded under their own: ${done.refs} names in ${done.files} files rewritten`,
        );
    }
    // THPS3's own people the levels use: models, skeletons, animations, peds.json (thug2-level-converter-core/level_port/ped_models.ts)
    if (port?.peds) report.push(port.peds.write(out));
    // (round PORTGAP 4: THPS3's state its levels' scripts read and change, once for them all - core takeStateGlobals)
    portedLevels.addStateGlobals(manifest, scriptPort.takeStateGlobals());
    portedLevels.writeManifest(path.join(out, portedLevels.MANIFEST), manifest);
    // (round NETSCOPE: THUGPRO's edits in network games only - the same levels converted again as every other mode plays
    // them, --compat free-skate, their files the levels' own and those a network game has other its network variants -
    // core level_port/mode_layers.ts)
    if (args.compat === modeLayers.NETWORK_PROFILE && !args.oneView && args.argv !== undefined)
        modeLayers.networkLayer(fileURLToPath(import.meta.url), args.argv ?? [], out, report);
    // (port decision D-144, the user 2026-12-18: in the career every level exactly as THPS3's - none of the profile's
    // edits, whatever entry made them: the same levels converted again with --compat none and the difference made the
    // career's layer - its nodes, scripts and collision; core level_port/career_source.ts)
    if (
        args.careerSource === true &&
        args.argv !== undefined &&
        port !== null &&
        args.compat === modeLayers.NETWORK_PROFILE
    )
        careerSource.careerFromSource(fileURLToPath(import.meta.url), args.argv, out, report);
    print(report.join("\n"));
    print(`wrote ${out} (${manifest.levels.length} levels)`);
    for (const line of staging.finish(out)) print(line);
}

// (round C4MUSIC) `music`: only the soundtrack - the songs into an existing staging folder's streams\music and its
// careers/thps3.json's playlist (a full convert does the same).
export function cmdMusic(args: Args): number {
    const out = args.out || path.join(args.thug2, STAGING);
    const careerFile = path.join(out, "careers", "thps3.json");
    if (!fs.existsSync(careerFile)) exitWith(`${careerFile} not found: convert the career first`);
    const report: string[] = [];
    const json = JSON.parse(fs.readFileSync(careerFile, "utf-8")) as Record<string, unknown>;
    json.music = thps3Music.writeMusic(args.thps3, out, report);
    fs.writeFileSync(careerFile, `${JSON.stringify(json, null, 2)}\n`);
    print(report.join("\n"));
    return 0;
}

// --- self-check ----------------------------------------------------------------------------------------------------

function sortedGlobAll(dir: string): string[] {
    // sorted(glob(<dir>\*\*)) (names starting with "." skipped, as glob)
    const out: string[] = [];
    if (!isDir(dir)) return out;
    for (const a of fs.readdirSync(dir, { withFileTypes: true })) {
        if (a.name.startsWith(".") || !a.isDirectory()) continue;
        for (const b of fs.readdirSync(path.join(dir, a.name))) {
            if (!b.startsWith(".")) out.push(path.join(dir, a.name, b));
        }
    }
    return out.sort(compareStr);
}

export function cmdSelfcheck(args: Args): number {
    const pre = installPath(args.thug2, "Data", "pre");
    let [checked, failures] = common.thug2RoundTrips(pre, [
        "LAscn.prx",
        "LAcol.prx",
        "TestLevelscn.prx",
        "TestLevelcol.prx",
        ...args.extra,
    ]);
    const levelsDir = installPath(resolveInstall(args.thps3, "thps3"), "Data", "Levels");
    const paths = [
        ...sortedGlobAll(levelsDir),
        ...sortedGlobQb(installPath(resolveInstall(args.thps3, "thps3"), "Data", "Scripts")),
    ];
    for (const file of paths) {
        const low = file.toLowerCase();
        let what: string;
        try {
            if (low.endsWith(".bsp")) {
                const w = thps3.readBsp(read(file), file);
                what = `${w.materials.length} materials, ${w.sectors.length} sectors, ${w.triangles} triangles`;
            } else if (low.endsWith(".dff")) {
                what = `${thps3.readDff(read(file), file).length} clumps`;
            } else if (low.endsWith(".tdx")) {
                what = `${thps3.readTdx(read(file), file).length} textures`;
            } else if (low.endsWith(".qb")) {
                const q = new qb.QbFile(read(file), file);
                what = `${q.globals.length} globals, ${q.scripts.size} scripts`;
            } else {
                continue;
            }
        } catch (e) {
            // (Python: FormatError, ValueError, IndexError, struct.error)
            if (!(e instanceof FormatError || e instanceof StructError || e instanceof RangeError)) throw e;
            print(`FAIL ${file}: ${e.message}`);
            failures += 1;
            continue;
        }
        checked += 1;
        print(`ok   ${path.win32.relative(args.thps3, file)}: ${what}`);
    }
    // THPS3's people (thps3_peds.ts): every model and animation of the sets brought, posed as THPS3 poses them
    const thug2 = new scriptPort.Thug2(args.thug2);
    const peds = new Thps3Peds(resolveInstall(args.thps3, "thps3"), { thug2: thug2.root, thug2Anims: thug2.anims });
    const [pedLines, pedFailures] = peds.selfcheck();
    for (const line of pedLines) print(line);
    checked += pedLines.length;
    failures += pedFailures;
    print(`${checked} files checked, ${failures} failures`);
    return failures ? 1 : 0;
}

// --- the command line (argparse's) ---------------------------------------------------------------------------------

const USAGE =
    "usage: thps3_levels.ts [-h] [--thug2 THUG2] [--thps3 THPS3] [--out OUT] [--ns NS] [--no-objects] " +
    "[--no-scripts] [--no-mips] [--legacy-names] [--compat {thugpro,free-skate,identity,none}] [--thugpro THUGPRO] [--no-thugpro-new] [--no-port-changes] [--no-collfix] [--collfix] [--thug2-peds] [--no-career-source] [--extra [EXTRA ...]] {convert,selfcheck,music} [levels ...]";

const HELP = `${USAGE}

positional arguments:
  {convert,selfcheck,music}
  levels               THPS3 level folders (default: all but the park editor's)

options:
  -h, --help           show this help message and exit
  --thug2 THUG2
  --thps3 THPS3
  --out OUT            where convert writes (default: <thug2>\\${STAGING})
  --ns NS
  --no-objects         convert: the game objects (.dff) left out
  --no-scripts         convert: the level's scripts, moving objects and waypoints left out (static levels)
  --no-mips            convert: no mip levels made (faster)
  --legacy-names       convert: every level named thps3_<folder> (as before THUGPRO's names)
  --compat {thugpro,free-skate,identity,none}
                       convert: compatibility profile (thug2-level-converter-core/compat) - thugpro: CTF flags / team nodes,
                       spawns and hand edits as THUGPRO's (TP-10 .. TP-19; default), none: THPS3's own
  --thugpro THUGPRO    convert: THUGPRO's install, read for its new content (TPN-THPS3; default %LOCALAPPDATA%\\THUG Pro)
  --no-thugpro-new     convert: THUGPRO's new content left out, its hand edits kept
  --no-port-changes    convert: our own changes to THPS3's data left out (PC-n) but those the game needs
  --no-collfix         convert: THUGPRO's invisible collision overlays left out (Suburbia's *_collfix, Foundry's
                       *_coll - TPN-THPS3-1 / -2), Suburbia's Inviso_PicnicCollide01 kept as THPS3's (collfix.ts) -
                       the default since 2026-10-21
  --collfix            convert: THUGPRO's collision overlays kept
  --thug2-peds         convert: THUG2's people on THPS3's peds' places (stand-ins) instead of THPS3's own
  --no-career-source   convert: no second conversion for the career (D-144: without it the career gets the
                       profile's edits)
  --one-view           convert: the profile's levels alone, no second conversion for the modes outside network games
  --no-collfix-only NAMES
                       convert: only these overlays left out (comma-separated base names, e.g. SUB_TRamp06)
  --extra [EXTRA ...]  selfcheck: more THUG2 archives (Data\\pre\\*.prx)`;

const VALUE_OPTIONS = ["--thug2", "--thps3", "--out", "--ns", "--compat", "--thugpro", "--no-collfix-only"] as const;
const FLAG_OPTIONS = [
    "--no-objects",
    "--no-scripts",
    "--no-mips",
    "--legacy-names",
    "--no-thugpro-new",
    "--no-port-changes",
    "--no-collfix",
    "--collfix",
    "--thug2-peds",
    "--no-career-source",
    "--one-view",
] as const;
const ALL_OPTIONS = [...VALUE_OPTIONS, ...FLAG_OPTIONS, "--extra", "--help"];

function usageError(message: string): never {
    process.stderr.write(`${USAGE}\nthps3_levels.ts: error: ${message}\n`);
    exitWith(2);
}

export function parseCommandLine(argv: readonly string[]): Args {
    const values: Record<string, string> = {};
    const flags = new Set<string>();
    const extra: string[] = [];
    const positionals: string[] = [];
    let i = 0;
    const looksLikeOption = (a: string): boolean => a.startsWith("-") && a.length > 1 && !/^-\d/.test(a);
    while (i < argv.length) {
        const arg = argv[i]!;
        i += 1;
        if (arg === "--") {
            positionals.push(...argv.slice(i));
            break;
        }
        if (!looksLikeOption(arg)) {
            positionals.push(arg);
            continue;
        }
        if (arg === "-h") {
            print(HELP);
            exitWith(0);
        }
        const eq = arg.indexOf("=");
        const given = eq < 0 ? arg : arg.slice(0, eq);
        // (argparse takes a unique prefix of a long option)
        const matches = ALL_OPTIONS.filter((o) => o === given || (given.startsWith("--") && o.startsWith(given)));
        const option = matches.includes(given) ? given : matches.length === 1 ? matches[0]! : null;
        if (option === null) {
            if (matches.length > 1) usageError(`ambiguous option: ${given} could match ${matches.join(", ")}`);
            usageError(`unrecognized arguments: ${arg}`);
        }
        if (option === "--help") {
            print(HELP);
            exitWith(0);
        }
        if ((VALUE_OPTIONS as readonly string[]).includes(option)) {
            if (eq >= 0) values[option] = arg.slice(eq + 1);
            else if (i < argv.length && !looksLikeOption(argv[i]!)) values[option] = argv[i++]!;
            else usageError(`argument ${option}: expected one argument`);
        } else if (option === "--extra") {
            if (eq >= 0) extra.push(arg.slice(eq + 1));
            while (eq < 0 && i < argv.length && !looksLikeOption(argv[i]!)) extra.push(argv[i++]!);
        } else {
            if (eq >= 0) usageError(`argument ${option}: ignored explicit argument '${arg.slice(eq + 1)}'`);
            flags.add(option);
        }
    }
    const command = positionals[0];
    if (command === undefined) usageError("the following arguments are required: command");
    if (command !== "convert" && command !== "selfcheck" && command !== "music")
        usageError(`argument command: invalid choice: '${command}' (choose from convert, selfcheck, music)`);
    const profile = values["--compat"];
    if (profile !== undefined && !(compat.PROFILES as readonly string[]).includes(profile))
        usageError(`argument --compat: invalid choice: '${profile}' (choose from ${compat.PROFILES.join(", ")})`);
    return {
        command,
        levels: positionals.slice(1),
        thug2: values["--thug2"] ?? "C:\\Games\\THUG2\\Game",
        thps3: values["--thps3"] ?? "C:\\Games\\THPS3",
        out: values["--out"] ?? null,
        ns: values["--ns"] ?? "",
        noObjects: flags.has("--no-objects"),
        noScripts: flags.has("--no-scripts"),
        noMips: flags.has("--no-mips"),
        legacyNames: flags.has("--legacy-names"),
        compat: values["--compat"] ?? "thugpro",
        extra,
        thugpro: values["--thugpro"] ?? thugproNew.DEFAULT_THUGPRO,
        noThugproNew: flags.has("--no-thugpro-new"),
        noPortChanges: flags.has("--no-port-changes"),
        thug2Peds: flags.has("--thug2-peds"),
        argv: [...argv],
        careerSource: !flags.has("--no-career-source"),
        oneView: flags.has("--one-view"),
        // (the user's decision 2026-10-21, all 8 spots tried by hand: our own collision covers every overlay - left out by
        // default; --collfix keeps THUGPRO's, --no-collfix-only NAMES leaves out just those)
        noCollfix: !flags.has("--collfix") || flags.has("--no-collfix") || values["--no-collfix-only"] !== undefined,
        collfixOnly:
            values["--no-collfix-only"]
                ?.split(",")
                .map((n) => n.trim())
                .filter(Boolean) ?? null,
    };
}

export function main(argv: readonly string[] = process.argv.slice(2)): number {
    const args = parseCommandLine(argv);
    // (the install root or the game folder itself: C:\Games\THUG2 -> C:\Games\THUG2\Game - thug2-level-converter-core/lib/install.ts)
    args.thug2 = resolveInstall(args.thug2, "thug2");
    if (args.command === "selfcheck") return cmdSelfcheck(args);
    if (args.command === "music") return cmdMusic(args);
    cmdConvert(args);
    return 0;
}

if (isMain(import.meta.url)) await runMain(() => main());
