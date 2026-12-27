# Evaluates FFmpeg's own tests/Makefile with stubbed configuration and writes
# one file per FATE test holding its fully expanded variables. Nothing is built
# or run: SHELL is /bin/true, so every recipe in FFmpeg's makefiles is a no-op.
#
#   make -f fate_eval.mk FFSRC=<ffmpeg source> OUT=<dir> [ON="A B"] [OFF="A B"] dump|list
#
# ON  if given, only these components exist (names as in ALLYES: H264_DECODER ...).
# OFF components removed. Toggling one component tells which tests need it.
MAKEFLAGS += -rR --no-print-directory
SHELL := /bin/true
.SUFFIXES:
.DEFAULT_GOAL := list

SRC_PATH := $(FFSRC)
SAMPLES := @SAMPLES@
TARGET_SAMPLES := @SAMPLES@
TARGET_PATH := @WORK@
M := @
Q := @

have = $(if $(filter $(OFF),$(1)),,$(if $(ON),$(filter $(ON),$(1)),yes))
missing = $(strip $(foreach c,$(1),$(if $(call have,$(c)),,$(c))))
override ALLYES = $(eval SEEN += $(1))$(if $(call missing,$(1)),,yes)

# DIRECT: components the .mak files name as $(CONFIG_X), found by the caller.
$(foreach c,$(DIRECT),$(eval CONFIG_$(c) := $(if $(call have,$(c)),yes)))
CONFIG_CHECKASM :=
CONFIG_SMALL :=
CONFIG_UNSTABLE :=
CONFIG_LARGE_TESTS := yes
HAVE_THREADS := yes
HAVE_PTHREADS := yes
HAVE_INT128 := yes
CONFIG_FFMPEG := yes
CONFIG_FFPROBE := yes

include $(FFSRC)/tests/Makefile

define DUMP
name=$@
cmd=$(CMD)
cmp=$(CMP)
ref=$(REF)
fuzz=$(FUZZ)
threads=$(THREADS)
thread_type=$(THREAD_TYPE)
cpuflags=$(CPUFLAGS)
cmp_shift=$(CMP_SHIFT)
cmp_target=$(CMP_TARGET)
size_tolerance=$(SIZE_TOLERANCE)
cmp_unit=$(CMP_UNIT)
prereqs=$(filter-out tests/base64 tests/tiny_psnr tests/tiny_ssim tests/audiomatch ffmpeg ffprobe,$^)
endef

$(sort $(FATE)): ; $(file >$(OUT)/$@,$(DUMP))

list: ; $(file >$(OUT)/list,$(sort $(FATE)))$(file >$(OUT)/seen,$(sort $(SEEN)))
dump: $(sort $(FATE)) list

# Host generators behind FFmpeg's pattern rules.
tests/amrgen tests/apnggen tests/audiogen tests/videogen tests/rotozoom: ;

$(SAMPLES)/%:: ;

# Anything FFmpeg's rules depend on that does not exist here counts as present.
%: ;
.PHONY: list dump $(FATE)
