# Third-party code and data

This repository (THUG2 THPS3 Level Converter, MIT - LICENSE) uses or downloads the following. Their licences
apply to those parts. The code it shares with the other converters is
[thug2-level-converter-core](https://github.com/CanuckAussieKev/thug2-level-converter-core) (its own
THIRD_PARTY_NOTICES.md).

| Component | Where | Licence |
|---|---|---|
| NeverScript (byxor; THUG2 fork by violetvandal) - https://github.com/violetvandal/NeverScript | **not in this repository**: the converter runs the `ns.exe` the THUG2 decomp builds (its `tools\build_neverscript.ps1` downloads it) | no licence; its author's permission - the decomp's THIRD_PARTY_NOTICES.md |
| MPEG-1 Layer III decoding tables (ISO/IEC 11172-3, Annex B and the layer III tables) | `thps3_levels/mp3_tables.ts` | the standard's values, written out for `mp3.ts`; checked against FFmpeg 7.1.5's copy of the same tables (`libavcodec`, LGPL 2.1 or later - https://ffmpeg.org/legal.html). No FFmpeg code is used |
