# thps3_levels - Tony Hawk's Pro Skater 3 levels in THUG2

Converts the levels of your own THPS3 (PC) install to THUG2's formats and puts them in THUG2's level select (its
THPS3 section: Up / Down in the level select switches games; signs and globe stars from
thug2-content-pipeline/menu_level/level_select.ts's `THPS3_LEVELS`). Nothing of either game is in the repo: the files are made from
your copies each time.

## Running it

Needs Node 24+ (`npm install` once), NeverScript's ns (`npx thug2-neverscript fetch`, or the decomp's `tools\build_neverscript.ps1`) and, to install the levels, thug2-content-pipeline/menu_level/make_menu_level.ts.

    node thps3_levels/thps3_levels.ts convert [--thps3 C:\Games\THPS3] [--thug2 C:\Games\THUG2]
    node tools/pipeline/menu_level/make_menu_level.ts

`convert` reads `<thps3>\Data\Levels\<Lvl>\` (`<lvl>.bsp`, `.tdx`, `.qb`) and `<thps3>\Data\Scripts\` (levels.qb,
lights.qb and the global scripts, for the level structures and kill zones) and writes `<thug2>\thug2-decomp-thps3\`
(not read by the game): `levels\<level>\<level>.scn.xbx / .tex.xbx / .col.xbx / .qb`, the skies (`<level>_sky`:
scene and textures, no collision - as THUG2's own skies) and `levels.json`. A level is named as in THPS3 (`foun`:
Load_foun, Level_foun - "Names" below; `--legacy-names`: every level `thps3_<lvl>`, as before 2026-10-20). Name levels to convert
only some (`convert Foun Can`). The default is the career's nine (Foun, Can, Rio, Sub, Ap, SI, LA, Tok, Shp), the
classics (Ware, Burn, Ros), Tut and SkateShop; the park editor's sets (Sk3Ed_Bch, Sk3Ed_Indr, Sk3Ed_Schl) convert
when named. `--no-mips` skips making mip levels (faster). The table `LEVELS` in `thps3_levels.ts` is the list (folder,
sign text, place, a THUG2 sign texture, level select number 60-76, default or not).

`make_menu_level.ts` (which makes the data overlay `<thug2>\thug2-decomp-data` from scratch on each run) then copies
the converted levels of every staging folder (thug2-decomp-thps4, -thug1, -thps3) into the overlay and adds them to
`Levels.qb` and the level select. Run it again after every `convert`. Delete `thug2-decomp-thps3` and run it again to
take the levels out.

    node thps3_levels/thps3_reach.ts --staging <thug2>\thug2-decomp-thps3 [--thug2 <THUG2>] [--source <THPS3>]
        [--engine <the decomp's tools\pipeline\menu_level\engine_started_scripts.json>] [--tsv <f>] [--leftovers <f>]
        [--gate] [--write-allow] [level ...]

is the reachability audit (core `level_port/reach.ts`): each converted level walked from THPS3's entry points (its
levels.qb master_level_list entry - StartRunScript only in the level's own `if CareerLevelIs` branches -, nodes created
at start, restarts and rails, prefixes by THPS3's rule - a name's start) against the convert's output (free skate and
career): what THPS3 reaches and the port doesn't, by mechanism, and the original's leftovers apart. `--gate` holds the
counts to `thps3_reach_allow.json`; `thps3_reach.test.ts` runs it when THPS3_REACH_STAGING, _THUG2, _THPS3 (and
_ENGINE, with which the counts were taken) are set.

    node thps3_levels/thps3_levels.ts selfcheck

reads THUG2's LA and TestLevel scene / collision / textures (and any `--extra Data\pre` archives) and writes them
back - they must come out byte-identical - and parses every THPS3 level file (worlds, clumps, texture dictionaries,
node arrays) and every script file: 323 files.

## THPS3's formats

RenderWare 3.1 binary streams (chunks: u32 type, u32 size, u32 version 0x310) with Neversoft's plugin chunks
(0x0294AF01...) - `thps3.ts` has the layouts:

- `.bsp` - an RpWorld: the material list, then the plane-section tree whose leaves (atomic sectors) are Neversoft's
  objects: each has its vertices (positions, prelit colours 255 = full, two uv sets), triangles (u16 material, 3 x u16
  vertex), a bin mesh (strips or lists per material) and Neversoft's extension: a u16 face flag per triangle (THUG2's
  collision flag meanings: 0x10 non-collidable, 0x40 trigger...; but 0x80 is the reverse of THUG2's - camera collides,
  where THUG2's is camera passes through: inverted) and the object's checksum
  name - the EnvironmentObject node of the same name. The same triangles are drawn and collided with.
- Materials: RW's material and texture (name, addressing), and Neversoft's extension: flags (0x02 invisible - the
  collision-only and trigger planes, 0x08 transparent, 0x10 decal), the terrain type (THUG2's numbering), the
  colour (0x80 = neutral), the blend as the PS2's alpha register ((A - B) * C + D, which THUG2's blend modes are named
  after), the fixed alpha, the uv flags (0x01 the uv wibble; 0x80 environment-mapped - the *_reflect textures:
  THUG2's env pass, their "wibble" numbers not used as a scroll).
- `.tdx` - a texture dictionary of D3D8 texture natives: every texture THPS3 PC ships is 32-bit BGRA with one level
  (THUG2's 32-bit textures exactly; mip levels are made by the converter).
- `.dff` - clumps (the GameObjects: fans, doors, rubble, pumpkins...): only the ones there at the start are converted
  (static scene sectors, no collision; `--no-objects` leaves them out) - almost all are made by goal scripts. Each clump's declared size leaves out 12 bytes of its Neversoft extension.
- `.qb` - THPS4's token format (thug2-level-converter-core/level_port/qb.ts; Cruise Ship's node array has a `<...>`). Nodes use
  `Position`, z negated from the geometry's - as THPS4's, which THUG2 reads the same way: the geometry is kept as is.

## Names

Online a level is known only by its load script's checksum, so a level is named after THPS3's own load script
(levels.qb: Load_Foun -> `foun`: Level_foun, `levels\foun\`, foun_NodeArray) - the names THUGPRO's ports of these
levels use too, so the same level loads for both. Kept as `thps3_<lvl>`: the levels THPS3 doesn't offer in network
games (no `regular_level` in its master_level_list: Tut, SkateShop; the park editor's sets) and names THUG2 already
has (its own Load_AP / Load_LA: THUG2's classic Airport and Los Angeles, which THUGPRO plays instead of THPS3's). The
made objects' and materials' checksums keep the old prefix: the scenes, textures and collision are byte for byte as
before. Saved level-editor layouts under the old names: `node thps3_levels/migrate_layouts.ts --game <folder>`.
Comparison with THUGPRO's own ports (read only): `node thps3_levels/thugpro_compare.ts --thug2 <folder>
[--details] [--start-state]`; `--start-state` lists, node by node, what each side has at the
start of offline free skate (start_state.ts: node flags, then the start scripts followed).

## What's converted

- Scene: a THUG2 sector per atomic sector with its meshes per material (the bin mesh's strips; triangle lists joined
  into strips), invisible materials left out, vertex colours halved (THUG2's 128 = full), the first uv set (RenderWare stores the sets one after
  another; THPS3's second is never written).
- Textures: 32-bit as they are, with mip levels (each 2 x 2 averaged) down to the one whose shorter side is 4, as
  THUG2's own (before 2026-10-21: at most 4 levels, down to 8 x 8 - distant tiled floors and ramps shimmered).
- Materials: no z bias in THPS3; the layers lying on other surfaces (decals, dirt and light layers, vents on ramps) get
  one from the geometry (thug2-level-converter-core/level_port/overlay_bias.ts), or they fight the surface under them for the depth buffer.
- Collision: a THUG2 object per atomic sector, every face with its flags and its material's terrain; THUG2's BSP
  trees, fixed-point vertices and reaches made (thug2-level-converter-core/level_port/geometry.convertCol).
- Nodes: EnvironmentObjects become LevelGeometry (their Links, to restarts for THPS3's scripts, dropped); restarts, rails, KOTH crowns kept.
- Capture the flag: THPS3's two flag bases (GenericNode Type CTF_1 / CTF_2 - gamemode.qb: CTF_1 is the blue flag,
  CTF_2 the red) become THUG2's TRG_CTF_Blue / TRG_CTF_Red flags and their _Base objects (THUG2's own flag models, a
  trigger script calling THUG2's Team_Flag), and each team gets TRG_CTF_Restart_<colour> at THPS3's restart of its
  team's type (CTF_1 / CTF_2) nearest to its base - the names THUG2's net\ctf.qb, SK4_Scripts and skater code look
  for. THPS3 has two teams: no Green / Yellow flags, no lobby team flags (TRG_Flag_*), no TRG_Team_Restart.
  With the compatibility profile `thugpro` (the default, `--compat none` leaves it out - thug2-thugpro-compat/thugpro, approved
  by the user): TP-10 puts the Red / Blue flags and bases where THUGPRO has them in Rio, Sub, SI, Tok, Shp and Ware
  (the team restart then THPS3's CTF restart nearest to the flag), and TP-11 adds THUGPRO's Green / Yellow flags (their
  restarts THPS3's multiplayer restarts nearest to them), the lobby's TRG_Flag_* and TRG_Team_Restart in the 9 levels
  THUGPRO shares; TP-12 then makes every network spawn (multiplayer, horse, team, CTF restarts) as THUGPRO has it -
  place, angles, types and their order in the node array (THUG2 starts player n at the n-th Multiplayer restart);
  added ones appended, ones THUGPRO dropped no longer spawns. Only places, angles, types and
  colours come from the data; the nodes are ours as above. THUGPRO's other hand edits that are data (the user's
  decision, 2026-10-20: everything THUGPRO changed, under the flag): TP-13 nodes it moved (peds, waypoints, particles,
  objects), TP-14 flags (CreatedAtStart, AbsentInNetGames, NetEnabled, TrickObject), TP-15 terrains, TP-16 nodes it
  took out (left out as hidden), TP-17 renames, TP-18 the rails it added (from node data; a cluster we don't have is
  left out), TP-19 collision edits (duplicate faces it took out, three decals without collision; a face it took out
  that is one side of a two-sided surface is kept, as TP-38's rule - the skater is stopped from both sides) - applied to THPS3's
  node array before conversion and to the collision; `thugpro_inventory.ts` lists all THUGPRO's edits and `--applied`
  checks these in our output. The data is read from
  THUGPRO's install by `thugpro_compare.ts --extract-thugpro thug2-thugpro-compat/thugpro/thps3_levels.json`.
- Scripts, peds, vehicles, objects (`--no-scripts` leaves them out): the level's scripts translated to THUG2's
  (thug2-level-converter-core/level_port/script_port.ts) and run from a setup script; peds as THPS3's own people (models, skeletons and
  animations: thps3_skin.ts, thps3_peds.ts; `--thug2-peds`: THUG2's people)
  running their own THPS3 scripts (those THPS3 gave none: THUG2's ped AI) - the crowds (animload_crowd_a) and the
  pros (PedPro_* on the skater's 29 bones, playing the skater's clips) too, and the animals - resting and flying birds,
  geese, the parrot, sharks: THPS3's own models of animload_Bird_A running their own scripts; every vehicle (traffic, police cars, karts, boats, planes) as a THUG2 Vehicle with its
  THPS3 model on a skeleton of its own - wheels steered and spun - running THPS3's own scripts (Car_Generic01 and the
  other names THUG2 also has under THPS3_ names; their car loop where the level loads it), made when THPS3 makes it, meeting the skater by its box as
  THPS3's did - Carplant / CarBail / FlailLeft (thps3_vehicles.ts; the engine's car contact) -, THUGPRO's Vehicle sets
  (TPN-THPS3-3) and PC-THPS3-15's props as LevelObjects (solid: their drawn model's collision), moving game objects as
  LevelObjects of their THPS3 models, proximity nodes as THUG2's own ProximNodes (their `if inside` THUG2's Inside) - what's brought and what's
  left out per level. Obj_RotX / Y / Z with `deceleration` (a drag in THPS3, "slow
  down to `speed`" in THUG2 - as is, the turn runs away) are rewritten to what THPS3 does: thps3_rotation.ts. Kill zones: trigger scripts that call SK3_KillSkater(_Water) or a
  level script that does (CJR_Foun_Kill_Skater_Molten...) become THUG2's SK3_KillSkater(_Water) with the call's
  messages and colour and a restart (thug2-level-converter-core/level_port/nodes.ts).
  THPS3's `prefix="X"` finds every node whose name starts with X; the texts THUG2's prefix rule misses are the level's
  `<level>_NodeArray_string_prefixes` (thps3_prefixes.ts) - LA's earthquake checker, for one.
  Waypoints keep THPS3's SpawnObjScript (core path_spawns.ts), except on the paths THUG2's ped AI or THUG2-driven cars
  walk. The career's goal peds are the peds a goal's scripts reach or start (Create, SendFlag, SendException).
- Sounds: every sound a THPS3 script loads is THPS3's own file (thps3_sounds.ts): the LoadSound path becomes
  `thps3\<path>` and the wav is written as a THUG2 .snd (4-bit IMA ADPCM) into `sounds\thps3\`.
- Objects not there at the start: an EnvironmentObject without CreatedAtStart is kept only when the level's start
  scripts create it (Create name= / prefix=, followed from Load_<lvl>, its once_on_startup, the Player1 restart's
  trigger script and the goal parameters' Goal_Start_Script - Airport's areas are made that way); the others (a
  press's other position, open doors, LA's earthquake rubble, the tutorials' lesson pieces) are left out with their
  sectors.
- Level structure: THPS3's name, sky (Load_<lvl>'s loadlevelgeometry Sky=) and lighting (its SetUp...Lights: ambient,
  lights 0 and 1, modulation factors); no music, no goals.

The THUG2 writers, the geometry conversion, the node arrays and the installing are shared with thug2-thps4-level-converter/thps4_levels and
thug2-thug1-level-converter/thug1_levels (thug2-level-converter-core/level_port).

Format reference: thps-formats (Morten1337, MIT - see the decomp's THIRD_PARTY_NOTICES.md) has the start of a RenderWare reader
for THPS3 (`thps_formats/experimental/chunky.py`); the layouts here were worked out from the files themselves.

## The career's save import (round SAVEIMPORT)

`careers/thps3.json` carries `save_import` (thps3_save.ts): where THPS3's own save is
(`Data\Settings\OptionsAndPros\main.opt` in the install converted from) and how its bits map onto the career - each
goal bit of each level, the competitions' medal bits, the stat points' level flags, and the global flags the scripts use
(a level's unlock flag as the level's open flag). The game's IMPORT THPS3 SAVE item reads it. `node
thps3_levels/thps3_save.ts <main.opt> <careers/thps3.json>` shows what a save would import (read only). The format and
the mapping: the decomp's docs/careers/save-import.md. The save's format and the import mapping are
the converter core's (level_port/save_buffer.ts, career_save.ts), shared with the THPS4 converter.
