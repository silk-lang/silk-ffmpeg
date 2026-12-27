# silk-ffmpeg

A port of [FFmpeg](https://ffmpeg.org) 9.1 to the [Silk](https://github.com/silk-lang/silk) programming language, built as separate modules that run natively and in WebAssembly.

**Status: just started.** There is no working code here yet.

## Goals

- Read and write the same formats as FFmpeg. Modern formats come first and legacy ones last.
- Let a program include only the formats and codecs it uses.
- Run natively and in WebAssembly from the same source.
- Check every ported component against the output of the original FFmpeg.

## License

This is a derivative work of FFmpeg and is licensed under the [GNU Lesser General Public License, version 2.1](COPYING.LGPLv2.1) or later. FFmpeg components under the GPL will be kept in separate packages. This project is not affiliated with or endorsed by the FFmpeg project.
