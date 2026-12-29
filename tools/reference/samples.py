#!/usr/bin/env python3
"""samples.py REFERENCE_FFMPEG DIRECTORY

Writes small WAV files, ordinary ones and odd ones, and what the reference FFmpeg makes of them: NAME.decoded and NAME.copied are the
framecrc text without and with "-c copy", and "index" has a line with NAME and the exit codes of both. "written" has lines with NAME, an
encoder and the MD5 sum of the WAV file that comes out. "commands" has lines with the MD5 sum of the output and a command line that needs no
file. The files are the same on every run. The tests in tests/conformance and apps/web read them, so nobody needs FFmpeg or Python to run a test.
"""

import hashlib, math, os, random, struct, subprocess, sys

reference, out = sys.argv[1:]
os.makedirs(out, exist_ok=True)
R = random.Random(7)


def chunk(t, b, size=None, big=False, pad=True):
    n = len(b) if size is None else size
    return t + struct.pack(">I" if big else "<I", n) + b + (b"\0" if pad and len(b) & 1 else b"")


def fmt(tag, ch, rate, bits, extra=None, ba=None, br=None, big=False):
    ba = ba if ba is not None else (bits + 7) // 8 * ch
    br = br if br is not None else rate * ba
    e = ">" if big else "<"
    b = struct.pack(e + "HHIIHH", tag, ch, rate, br, ba, bits)
    if extra is not None:
        b += struct.pack(e + "H", len(extra)) + extra
    return b


G = bytes.fromhex("000010008000 00aa00389b71".replace(" ", ""))


def ext(tag, mask, bits, guid=G):
    return struct.pack("<HII", bits, mask, tag) + guid


def riff(*cs, head=b"RIFF", size=None, big=False):
    b = b"WAVE" + b"".join(cs)
    return head + struct.pack(">I" if big else "<I", len(b) if size is None else size) + b


rnd = lambda n: bytes(R.getrandbits(8) for _ in range(n))
files = {}


def data(n=2400):
    return rnd(n)


files["u8_mono"] = riff(chunk(b"fmt ", fmt(1, 1, 2000, 8)), chunk(b"data", data(1001)))
files["s16_stereo"] = riff(chunk(b"fmt ", fmt(1, 2, 2000, 16)), chunk(b"data", data()))
files["s24_5.1_ext"] = riff(chunk(b"fmt ", fmt(0xFFFE, 6, 2000, 24, ext(1, 0x3F, 24))), chunk(b"data", data(3600)))
files["s32_3ch"] = riff(chunk(b"fmt ", fmt(1, 3, 2000, 32)), chunk(b"data", data()))
files["s20_ext"] = riff(chunk(b"fmt ", fmt(0xFFFE, 2, 2000, 24, ext(1, 3, 20))), chunk(b"data", data()))
files["s64"] = riff(chunk(b"fmt ", fmt(1, 1, 2000, 64)), chunk(b"data", data()))
fl = b"".join(struct.pack("<f", math.sin(i / 9) * 1.3) for i in range(600))
dl = b"".join(struct.pack("<d", math.sin(i / 9) * 1.1) for i in range(600))
files["f32"] = riff(chunk(b"fmt ", fmt(3, 2, 2000, 32, b"")), chunk(b"fact", struct.pack("<I", 300)), chunk(b"data", fl))
files["f64"] = riff(chunk(b"fmt ", fmt(3, 1, 2000, 64, b"")), chunk(b"data", dl))
files["f16_old"] = riff(
    chunk(b"fmt ", fmt(1, 1, 2000, 32, struct.pack("<H", 1))),
    chunk(b"data", b"".join(struct.pack("<f", i * 50.0 - 9000) for i in range(400))),
)
files["f24_old"] = riff(
    chunk(b"fmt ", fmt(1, 1, 2000, 24, ba=4)),
    chunk(b"data", b"".join(struct.pack("<f", i * 9000.0 - 900000) for i in range(400))),
)
files["alaw"] = riff(chunk(b"fmt ", fmt(6, 1, 2000, 8, b"")), chunk(b"data", data(1000)))
files["mulaw_stereo"] = riff(chunk(b"fmt ", fmt(7, 2, 2000, 8, b"")), chunk(b"data", data(1000)))
files["rifx"] = riff(
    chunk(b"fmt ", fmt(1, 2, 2000, 16, big=True), big=True), chunk(b"data", data(), big=True), head=b"RIFX", big=True
)
d = data(2000)
files["rf64"] = riff(
    chunk(b"ds64", struct.pack("<QQQI", 2100, len(d), 500, 0)),
    chunk(b"fmt ", fmt(1, 2, 2000, 16)),
    chunk(b"data", d, 0xFFFFFFFF),
    head=b"RF64",
    size=0xFFFFFFFF,
)
files["bw64"] = riff(
    chunk(b"ds64", struct.pack("<QQQI", 2100, len(d), 0, 0)),
    chunk(b"fmt ", fmt(1, 2, 2000, 16)),
    chunk(b"data", d, 0xFFFFFFFF),
    head=b"BW64",
    size=0xFFFFFFFF,
)
files["truncated"] = files["s16_stereo"][:1555]
files["size_0"] = riff(chunk(b"fmt ", fmt(1, 2, 2000, 16)), chunk(b"data", data(), 0))
files["size_max"] = riff(chunk(b"fmt ", fmt(1, 2, 2000, 16)), chunk(b"data", data(), 0xFFFFFFFF), size=0xFFFFFFFF)
files["list_and_two_data"] = riff(
    chunk(b"LIST", b"INFOISFT" + struct.pack("<I", 5) + b"port\0\0"),
    chunk(b"junk", b"abc"),
    chunk(b"fmt ", fmt(1, 1, 2000, 16)),
    chunk(b"data", data(801)),
    chunk(b"data", data(600)),
    chunk(b"LIST", b"INFO"),
)
files["id3"] = b"ID3\x04\0\0" + bytes([0, 0, 1, 5]) + bytes(133) + files["s16_stereo"]
files["last_block_short"] = riff(chunk(b"fmt ", fmt(1, 2, 2000, 24)), chunk(b"data", data(1204)))
files["size_too_big"] = riff(chunk(b"fmt ", fmt(1, 1, 2000, 16)), chunk(b"data", data(1500), 99999))
files["fmt14"] = riff(chunk(b"fmt ", fmt(1, 1, 2000, 8)[:14]), chunk(b"data", data(700)))
files["wrong_rate"] = riff(chunk(b"fmt ", fmt(1, 2, 2000, 16, br=123)), chunk(b"data", data(1200)))
files["mask_other_count"] = riff(chunk(b"fmt ", fmt(0xFFFE, 2, 2000, 16, ext(1, 0x3F, 16))), chunk(b"data", data(1200)))
files["mask_quad_side"] = riff(chunk(b"fmt ", fmt(0xFFFE, 4, 2000, 16, ext(1, 0x603, 16))), chunk(b"data", data(1200)))
files["block_align_0"] = riff(chunk(b"fmt ", fmt(1, 1, 2000, 16, ba=0)), chunk(b"data", data(1200)))
files["no_data"] = riff(chunk(b"fmt ", fmt(1, 1, 2000, 16)), chunk(b"junk", bytes(40)))
files["no_fmt"] = riff(chunk(b"junk", bytes(40)), chunk(b"data", data(100)))
files["fmt_late"] = riff(chunk(b"data", data(1000)), chunk(b"fmt ", fmt(1, 1, 2000, 16)))
files["bits_12"] = riff(chunk(b"fmt ", fmt(1, 1, 2000, 12)), chunk(b"data", data(1000)))
files["channels_0"] = riff(chunk(b"fmt ", fmt(1, 0, 2000, 16, ba=2)), chunk(b"data", data(1000)))
files["channels_70"] = riff(chunk(b"fmt ", fmt(1, 70, 2000, 16)), chunk(b"data", data(4200)))
files["rate_high"] = riff(chunk(b"fmt ", fmt(1, 1, 192000, 16)), chunk(b"data", data(40000)))
# The last packet is less than one sample of all channels, so it has no time.
files["last_packet_short"] = riff(chunk(b"fmt ", fmt(1, 8, 200, 24)), chunk(b"data", data(3 * 16 * 24 + 21)))
# FFmpeg converts no more than 64 channels, and it writes nothing when the first frame fails.
files["channels_65_u8"] = riff(chunk(b"fmt ", fmt(1, 65, 2000, 8)), chunk(b"data", data(6500)))
files["bext_short"] = riff(chunk(b"bext", bytes(400)), chunk(b"fmt ", fmt(1, 1, 2000, 16)), chunk(b"data", data(1000)))
files["cue_cut"] = riff(chunk(b"fmt ", fmt(1, 1, 2000, 16)), chunk(b"data", data(1000)), chunk(b"cue ", struct.pack("<I", 9) + bytes(30), 220))

FLAGS = "-flags +bitexact -fflags +bitexact".split()
with open(f"{out}/index", "w") as index:
    for name, b in files.items():
        path = f"{out}/{name}.wav"
        open(path, "wb").write(b)
        codes = []
        for kind, options in ("decoded", []), ("copied", ["-c", "copy"]):
            r = subprocess.run(
                [reference, "-nostdin", "-v", "error", *FLAGS, "-i", path, *FLAGS, *options, "-f", "framecrc", "-"],
                stdout=subprocess.PIPE,
                stderr=subprocess.DEVNULL,
            )
            open(f"{out}/{name}.{kind}", "wb").write(r.stdout)
            codes.append(r.returncode)
        index.write(f"{name} {codes[0]} {codes[1]}\n")
with open(f"{out}/written", "w") as written:
    for name in "u8_mono", "s24_5.1_ext", "rate_high":
        for codec in "copy", "pcm_s16le", "pcm_s24le", "pcm_f32le", "pcm_alaw", "pcm_u8":
            path = f"{out}/{name}.new.wav"
            subprocess.run(
                [reference, "-nostdin", "-v", "error", "-y", *FLAGS, "-i", f"{out}/{name}.wav", *FLAGS, "-c", codec, path],
                check=True,
            )
            written.write(f"{name} {codec} {hashlib.md5(open(path, 'rb').read()).hexdigest()}\n")
            os.remove(path)
# What no case of FATE shows, one line for each. C must give the same on every run.
COMMANDS = [
    # `pad` in the memory of the picture in front of it: the bar covers the last row of a height that is odd.
    "-f lavfi -i testsrc2=s=64x48:d=0.1 -vf scale=61:45,pad=72:60:3:3 -bitexact -f framecrc -",
    # The encoder takes one place for chroma, so another one needs the scaler. The packets have `Quality stats`.
    "-f lavfi -i testsrc2=s=64x48:d=0.1,format=yuv420p,setparams=chroma_location=center -c:v mpeg4 -threads 1 -bitexact -f framecrc -",
    # A filter behind `xfade`, which has to hear that its output has ended.
    "-f lavfi -i testsrc2=s=64x48:r=5:d=1 -f lavfi -i testsrc=s=64x48:r=5:d=2 -filter_complex "
    "[0]format=yuv420p[a];[1]format=yuv420p[b];[a][b]xfade=duration=0.4:offset=0.4,pad=70:51:2:2 -f md5 -",
    # `deblock` smooths the last edge of a row with what the memory has behind it, and that shows in the dark.
    "-f lavfi -i color=black:s=65x49 -vf format=yuv422p,noise=alls=20,deblock -frames:v 1 -f md5 -",
    # `telecine` holds its pictures, so `fieldorder` copies the first ones and works in place on those that `copy` makes.
    "-f lavfi -i testsrc2=s=64x48:r=5:d=1 -vf "
    "format=yuv422p,noise=alls=40,telecine=pattern=32,fieldorder=bff,copy,setfield=bff,fieldorder=tff -f md5 -",
    # The time of the end: in the unit of the output behind a filter without `activate`, and otherwise as the filter says.
    "-f lavfi -i testsrc2=s=64x48:r=5:d=2 -vf decimate=cycle=2,tpad=stop=2,weave,tpad=stop=2,yadif,fps=7,tpad=stop=2 -bitexact -f framecrc -",
    "-f lavfi -i testsrc2=s=64x48:r=5:d=1 -vf untile=2x2,tpad=stop=2 -bitexact -f framecrc -",
    "-f lavfi -i testsrc2=s=64x48:r=5:d=1 -vf zoompan=z=1.5:d=2:s=32x24,tpad=stop=2 -bitexact -f framecrc -",
    # `framerate` leaves the last row of chroma out when the height is odd, and blends more than 8 bits with 15 bits.
    "-f lavfi -i testsrc2=s=64x48:r=5:d=1 -vf scale=61:45,framerate=30000/1001,format=yuv420p10,framerate=7 -bitexact -f framecrc -",
    # With odd sizes the second picture covers the last row or column of the first one.
    "-f lavfi -i testsrc2=s=64x48:r=5:d=1 -vf scale=61:45,split[a][b];[b]hflip[c];[a][c]framepack=tab,split[d][e];[d][e]framepack=sbs -f md5 -",
    # The frames go on as they came, without `metadata`.
    "-f lavfi -i sine=d=0.35 -af ebur128 -bitexact -f framecrc -",
    # The names and values of `showvolume`, and square pixels.
    "-f lavfi -i sine=d=0.3,aformat=channel_layouts=stereo,showvolume=w=80:h=9 -bitexact -f framecrc -",
    # `avectorscope` gives no picture for the end.
    "-f lavfi -i sine=d=0.3,aformat=channel_layouts=stereo,avectorscope=s=40x40:draw=line,tpad=stop=2 -bitexact -f framecrc -",
    # Formats that go through without a conversion, and the last picture of `yadif=deint=1`, which is not changed.
    "-f lavfi -i testsrc2=s=70x52:r=5:d=1 -vf "
    "format=yuv440p,unsharp,format=yuva422p10,noise=alls=20,format=gbrap12,tmix,format=yuv410p,yadif=deint=1,format=gray10,idet,field,format=ya16,separatefields,format=pal8,qp=qp+1,format=rgb565,freezedetect,format=ya8,alphaextract -bitexact -f framecrc -",
    "-f lavfi -i testsrc2=s=70x52:r=5:d=1 -vf "
    "format=yuv422p12,waveform=c=3:d=overlay:i=1,format=rgb565,datascope=s=99x99:mode=color2,format=monob,oscilloscope,mestimate -f md5 -",
    # Blocks of different size in `minterpolate`, with chroma as large as luma and with alpha.
    "-f lavfi -i testsrc2=s=64x48:r=5:d=1.2 -vf "
    "format=yuva444p,minterpolate=fps=12:mb_size=8:me=umh:mc_mode=aobmc:vsbmc=1:scd=none -bitexact -f framecrc -",
    # The unit of time of filters with several inputs is the one that both have in common.
    "-f lavfi -i testsrc2=s=64x48:r=5:d=1 -f lavfi -i testsrc=s=64x48:r=7:d=1.4 -filter_complex "
    "[1]format=yuv420p,split=3[b][c][d];[0][b]mix[e];[e][c][d]maskedmerge,tpad=stop=2 -bitexact -f framecrc -",
    # The inputs of `mergeplanes` share one format, here `gbrp10`, and it ends with the first of them.
    "-f lavfi -i testsrc2=s=64x48:r=5:d=1 -f lavfi -i testsrc=s=64x48:r=7:d=0.6 -filter_complex "
    "[0]format=yuv444p10[a];[a][1]mergeplanes=format=gbrp10:map1s=1:map2p=2,tpad=stop=2 -bitexact -f framecrc -",
    # What `astats`, `ssim` and `xpsnr` write into the metadata, as lines in a picture. In C these are drawn again and again on the same
    # memory, so the filter behind has to copy them.
    "-f lavfi -i sine=b=4:d=0.5:r=8000,aformat=sample_fmts=fltp,volume=0.7,astats=metadata=1:reset=1:length=0.03,"
    "adrawgraph=m1=lavfi.astats.1.Entropy:m2=lavfi.astats.Overall.RMS_trough:m3=lavfi.astats.1.Noise_floor:m4=lavfi.astats.1.Bit_depth4:"
    "min=-32:max=32:s=32x512:r=25,hflip -bitexact -f framecrc -",
    "-f lavfi -i testsrc2=s=64x48:r=10:d=0.5 -f lavfi -i testsrc=s=64x48:r=10:d=0.5 -filter_complex "
    "[0]format=yuv420p16,split[a][b];[1]format=yuv420p16,split[c][d];[a][c]ssim[e];[b][d]xpsnr[f];"
    "[e]drawgraph=m1=lavfi.ssim.Y:m2=lavfi.ssim.All:min=-0.1:max=0.1:s=32x400[g];"
    "[f]drawgraph=m1=lavfi.xpsnr.xpsnr.y:m2=lavfi.xpsnr.xpsnr.u:min=-10:max=10:s=32x400[h];[g][h]hstack -bitexact -f framecrc -",
]
with open(f"{out}/commands", "w") as commands:
    for c in COMMANDS:
        r = subprocess.run([reference, "-nostdin", "-v", "error", *c.split()], stdout=subprocess.PIPE, check=True)
        commands.write(f"{hashlib.md5(r.stdout).hexdigest()} {c}\n")
