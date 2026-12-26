// NOT ORIGINAL - THPS3's SwitchToMenu in the port (round T3INTRO2; core level_port/level_pause.ts).
//
// (round FSMENUS, port decision D-189 - the user, 2026-12-26: all menus in free skate are THUG2's, unchanged; menu
// changes are only for the careers) THPS3's free-skate pause and end-of-run lists (game.qb RefreshGameMenu /
// Refresh_EndofRunMenu evaluated for each level, rounds T3TUT2 / T3TUT3 - its Continue, Retry, Edit Tricks, Sound
// Options, End Run..., the tutorials' Tutorials Menu, our YOUR OPTIONS and tools) are no longer made: a THPS3 level in
// free skate has THUG2's pause menu. The THPS3 career keeps THPS3's lists (the content pipeline's career_pause.ts
// PAUSE_LISTS).

import { checksum } from "thug2-level-converter-core/level_port/qb.ts";

const c = checksum;

// (round T3INTRO2) THPS3's `SwitchToMenu menu=<menu>` of the menus the port shows (THPS3.exe 0x00421A40: the menu made the
// root, the front end opened, the game paused): the port's way to show it - core LEVEL_SWITCH_TO_MENU with these flags
// (end_run: no way back into the run). goal_scripts.qb's StartRunScript (`if GotParam From_menu` - game.qb
// View_Goal_movies), EndGameGoalsComplete and MidLevel_GoalCheck call them; in the career the career's lists show, in
// free skate (round FSMENUS) THUG2's own pause menu - (round FSMENUS3) no menu: outside a career the content pipeline's
// script opens nothing (THUG2's own flow opens no menu at a run's end).
// (round T3CEND) And gameflow.qb GameFlow_End's in the career: stats_menu (a stat point got this run - `stats`: the career's
// stats screen, the game flow held until it is done) and savegame_yesno_menu (a goal got this run, PROMPT_FOR_SAVE -
// `save`: the career saved, then the end-of-run list, where its Yes and No both went) - the content pipeline's
// career_pause.ts flowEndScripts.
export const SWITCHED_MENUS: ReadonlyMap<number, readonly string[]> = new Map([
    [c("game_menu"), []],
    [c("end_run_menu"), ["end_run"]],
    [c("stats_menu"), ["stats"]],
    [c("savegame_yesno_menu"), ["save", "end_run"]],
]);
