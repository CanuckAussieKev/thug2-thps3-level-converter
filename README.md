# THUG2 THPS3 Level Converter

> **Not affiliated with or endorsed by Activision, Neversoft or any other rights holder.** A non-commercial fan project
> for preservation, interoperability and education. No game files are included: the tools work only on copies of the
> games you own. Game names are trademarks of their owners. See LICENSE (MIT for the project's own work; no licence for material
> from the games); third-party parts (downloaded tools) are listed in THIRD_PARTY_NOTICES.md. Rights holders: open an
> issue and it will be dealt with promptly.

Converts the career, classic and park levels of your THPS3 install, with their scripts, people and cars from your own copy of Tony Hawk's Pro Skater 3 (PC) to the formats of Tony Hawk's Underground 2 (PC), for its level
select. Nothing of either game is in this repository: the files are made from your copies each time. How it works,
what is converted and what isn't: [thps3_levels/README.md](thps3_levels/README.md).

- `thps3_levels/` - the converter (`thps3_levels.ts`: `convert`, `selfcheck`, `list`), its readers of THPS3's RenderWare files, its people (`thps3_peds.ts`, `thps3_skin.ts`) and the THUGPRO comparisons.

## Dependencies

Each pinned to a tagged commit in package.json (`git+https://git@github.com/...#<commit>`; one copy of each: every repository that uses one pins the same commit):

- [thug2-level-converter-core](https://github.com/CanuckAussieKev/thug2-level-converter-core): THUG2's formats (scenes, collision, textures, archives, scripts), the level port's common steps. THPS3's own formats are read here; THUG2's skeletons and animations, which its people are made into, are core's (`level_port/thug2_skeleton.ts`).
- [thug2-thugpro-compat](https://github.com/CanuckAussieKev/thug2-thugpro-compat): the THUGPRO compatibility profile (`--compat`): the register's THPS3 data - spawns, CTF flags, node and collision edits, THUGPRO's own content by reference - and its port changes; `thps3_levels/thugpro_compare.ts --extract-thugpro` rewrites it (in a clone of that repository). It acts in network games only: a level's files that differ there are written beside its own as `<name>_network.<...>` (core `level_port/mode_layers.ts`); every other mode plays the source game's level, with the profile's restarts and kill zones. `--one-view`: one set of files, as network games have them.

## Public API

`thps3_levels/thps3_pause.ts` - `SWITCHED_MENUS`: THPS3's menus a `SwitchToMenu` shows (game_menu, end_run_menu, stats_menu, savegame_yesno_menu) and the flags of core's LEVEL_SWITCH_TO_MENU for each, which the content pipeline's THPS3 career layers rewrite with (round FSMENUS: no free-skate pause list of a level's own any more). `thps3_levels/thps3_skin.ts` - THPS3's skinned models (.SKN: the bones, their bind pose, the skins) and animations (.ska) read, and THUG2's skeleton / animation formats and quaternion maths (core's, re-exported). The content pipeline's career animations read THPS3's skater rig and clips with it (round CAREERANIMS). `thps3_levels/thps3_career_scripts.ts` - the career copy's script rewrites; the content pipeline's career skater layer (round CAREERSKATER2) writes THPS3's on-screen messages with its `MessageStyles` and `messageRewrite` (and `MESSAGE_COMMANDS`), as the levels' are. `thps3_levels/thps3_peds.ts` - THPS3's people as THUG2 skins; round T3CAS: `convertCasModel` makes a Create-a-Skater part (.SKN) a one-sector skin and its removal data (THPS3's per-triangle masks and the part's flags, `thps3.Removal`) THUG2's .cas strip breaks, for the content pipeline's THPS3 CAS set. Nothing else is exported; the converter is otherwise used through its commands.

Commands (package.json's `commands`: the tools with a command line - importing a module never runs one): `thps3_levels/clash_audit.ts` (the sounds of the port that have the name of one THUG2 loads at start-up - loaded or played under that name: 0 expected, `sound_clash.ts` is the rule), `thps3_levels/sound_audit.ts` (the global sounds - THPS3's start-up LoadSounds - that a level's converted scripts name without loading: 0 expected), `thps3_levels/collfix.ts`, `thps3_levels/migrate_layouts.ts`, `thps3_levels/port_diff.ts` (every change the career made to the THPS3 scripts its levels and goals run, statement by statement and grouped by kind; `thps3_levels/port_diff_expected.json` holds each reviewed kind with why it is THPS3's behaviour - or `NOT THE SAME` and what is lost -, `--report <file.md>` lists them with examples), `thps3_levels/thps3_levels.ts`, `thps3_levels/thps3_save.ts`, `thps3_levels/thugpro_compare.ts`, `thps3_levels/thugpro_inventory.ts`.

## Usage

Needs Node 24 and NeverScript's `ns` (the QB script compiler): `npx thug2-neverscript fetch` downloads it for your
system (Windows, Linux, macOS - from [our NeverScript fork](https://github.com/CanuckAussieKev/NeverScript)'s release,
SHA-256 checked) and the converter finds it there; or pass `--ns <ns>` / set `NEVERSCRIPT=<ns>`. Inside the
[THUG2 decompilation](https://github.com/CanuckAussieKev/thug2-decomp) its own build is used
(`tools\build_neverscript.ps1`). The converter needs only THUG2's data files, not its exe.

    git clone https://github.com/CanuckAussieKev/thug2-thps3-level-converter
    cd thug2-thps3-level-converter
    npm ci
    npx thug2-neverscript fetch
    node thps3_levels/thps3_levels.ts convert Ware --thps3 "C:\Games\THPS3" --thug2 C:\Games\THUG2
    node thps3_levels/thps3_levels.ts selfcheck --thug2 C:\Games\THUG2

`convert` writes `<thug2>\thug2-decomp-thps3\` (not read by the game) - or `--out <folder>`, which must be new, empty or an earlier output (any other folder is refused,
nothing in it touched); naming levels converts only those and keeps the others; without level names it converts the default
set (thps3_levels/README.md). The [THUG2 content pipeline](https://github.com/CanuckAussieKev/thug2-content-pipeline)'s
`menu_level/make_menu_level.ts` then installs every converted game's levels into the game's data overlay and level
select. In the decomp, where the pipeline installs this converter, the same commands are

    node tools/pipeline/run.ts thps3_levels/thps3_levels.ts convert --thug2 C:\Games\THUG2
    node tools/pipeline/menu_level/make_menu_level.ts --game C:\Games\THUG2

Checks: `npm run typecheck`, `npm run lint`, `npm test` (the tests that need a game install skip without it;
`package.test.ts` checks package.json's exports, commands and pins). GitHub Actions runs them on every push
(`.github/workflows/ci.yml`).

## Versions

Releases are tagged `v<major>.<minor>.<patch>`; this is `v1.4.3` (core v5.2.1 / compat v1.0.7 (a partial convert keeps the other levels' people in peds.json); behaviour unchanged); `v1.4.2` (core v5.2.0 (goal-only kills left out); output unchanged); `v1.4.1` (imports from core v5.0.0's numbers.ts / text.ts / json.ts / cli.ts (its py.ts split, names for what they do); behaviour unchanged); `v1.4.0` (paths written with / (path.join) instead of pyJoin and \-strings; core v4.0.0); `v1.3.0` (core v3.1.0: runs on Linux and macOS with the same output as on Windows; CI on all three; unused imports in thps3_skin.ts); `v1.2.0` (ns found or fetched without the decomp, safe output folders, partial converts keep the other levels; core v3.0.0); `v1.1.0` (THUGPRO's profile from thug2-thugpro-compat; core v2.0.0). The repositories that use it pin the tagged commit.
