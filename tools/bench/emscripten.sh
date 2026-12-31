#!/bin/sh
# FFmpeg 9.1 itself as a WebAssembly module for node, to compare the port's module with: C with vectors of 128 bits, by the compiler and by
# FFmpeg's own code for wasm (HEVC).
#
#   emscripten.sh FFMPEG_SOURCE ZLIB_SOURCE DAV1D_SOURCE DIR
#   python3 -I tools/bench/run.py --inputs INPUTS "C=node -r DIR/node.cjs DIR/ffmpeg_g.js -nostdin" "port=node apps/web/cli.mjs apps/web/out/av.wasm"
#
# Written for Ubuntu 24.04 with its packages emscripten (3.1.6), clang-18, lld-18, llvm-18, meson and pkg-config. AV1 is dav1d without assembly, as
# FFmpeg has no decoder of its own. The program cannot write to a pipe. The FFmpeg source must not be configured in its own directory.
set -eu
source=$(cd "$1" && pwd)
zlib=$(cd "$2" && pwd)
dav1d=$(cd "$3" && pwd)
mkdir -p "$4/llvm" "$4/z"
out=$(cd "$4" && pwd)

# The clang-15 that this Emscripten comes with refuses FFmpeg's code for HEVC.
for tool in clang clang++ llvm-ar llvm-nm llvm-ranlib llvm-objcopy llvm-dwarfdump wasm-ld llc llvm-link opt; do
  ln -sf "/usr/lib/llvm-18/bin/$tool" "$out/llvm/$tool"
  ln -sf "/usr/lib/llvm-18/bin/$tool" "$out/llvm/$tool-15"
done
export EM_LLVM_ROOT="$out/llvm"

cp "$zlib"/*.c "$zlib"/*.h "$out/z"
(cd "$out/z" && for file in adler32 compress crc32 deflate infback inffast inflate inftrees trees uncompr zutil; do emcc -O3 -msimd128 -pthread -w -c $file.c; done && emar rcs libz.a ./*.o)

cat > "$out/cross.txt" << 'END'
[binaries]
c = 'emcc'
ar = 'emar'
[built-in options]
c_args = ['-pthread', '-msimd128']
c_link_args = ['-pthread']
[host_machine]
system = 'emscripten'
cpu_family = 'wasm32'
cpu = 'wasm32'
endian = 'little'
END
meson setup "$out/dav1d" "$dav1d" --cross-file "$out/cross.txt" --prefix "$out/av1" --libdir lib --buildtype release -Ddefault_library=static \
  -Denable_asm=false -Denable_tools=false -Denable_tests=false
meson install -C "$out/dav1d"

cd "$out"
export PKG_CONFIG_PATH="$out/av1/lib/pkgconfig"
memory="-sINITIAL_MEMORY=2000MB -sTOTAL_STACK=8MB -sDEFAULT_PTHREAD_STACK_SIZE=8MB"
"$source/configure" --enable-cross-compile --target-os=none --arch=wasm32 --cpu=generic --cc=emcc --cxx=em++ --ar=emar --ranlib=emranlib --nm=emnm \
  --objcc=emcc --dep-cc=emcc --disable-stripping --disable-autodetect --enable-zlib --enable-libdav1d --pkg-config=pkg-config --disable-doc --disable-ffplay --disable-debug --disable-network \
  --enable-pthreads --optflags=-O3 --extra-cflags="-pthread -msimd128 -I$out/z" \
  --extra-ldflags="-pthread -L$out/z -msimd128 -sNODERAWFS=1 -sPROXY_TO_PTHREAD=1 -sEXIT_RUNTIME=1 $memory -sENVIRONMENT=node,worker"

# This clang calls main something else than this Emscripten does.
cat > main.c << 'END'
int ffmpeg_main(int, char **);
int plain_main(int, char **) __asm__("main");
int plain_main(int argc, char **argv) { return ffmpeg_main(argc, argv); }
END
emcc -O3 -pthread -c main.c -o main.o
make CFLAGS-ffmpeg="-Dmain=ffmpeg_main -Wno-missing-prototypes" fftools/ffmpeg.o
make -j "$(nproc)" ffmpeg_g EXTRALIBS-ffmpeg="-O3 $out/main.o"
mv ffmpeg_g ffmpeg_g.js
# With `fetch`, which node has had since, this Emscripten looks for the module on the network.
echo 'delete globalThis.fetch' > node.cjs
