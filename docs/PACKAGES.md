# Packages

All 152 packages, written by `tools/scaffold/scaffold.py`. `python3 -I tools/scaffold/scaffold.py --status` lists those that have
code. The numbers of lines are those of the C source that belongs to a package, and `docs/inventory/work.json` lists its files.
"Legacy" is the number of components of tier 4 in a package of an earlier tier: leave them for the end.

| Package | Directory | Tier | Licence | C lines | Work items | Legacy |
| - | - | - | - | -: | - | -: |
| av_bsf | packages/bsf | 1 | LGPL | 7668 | bsf-annexb-extradata, bsf-other | 1 |
| av_cbs_av1_vpx | packages/cbs/av1_vpx | 1 | LGPL | 5660 | cbs-av1-vpx |  |
| av_cbs_h264 | packages/cbs/h264 | 1 | LGPL | 2794 | cbs-h264 |  |
| av_cbs_h265 | packages/cbs/h265 | 1 | LGPL | 3557 | cbs-h265 |  |
| av_cbs_h266 | packages/cbs/h266 | 1 | LGPL | 4619 | cbs-h266 |  |
| av_lavfi | packages/cli/lavfi | 1 | LGPL | 726 | dev-core |  |
| av_aac | packages/codecs/aac | 1 | LGPL | 18444 | aac-sbr-ps, aac-dec-core, aac-usac |  |
| av_aac_enc | packages/codecs/aac_enc | 1 | LGPL | 5450 | aac-enc |  |
| av_av1 | packages/codecs/av1 | 1 | BSD-2-Clause |  | av1-dec-frontend |  |
| av_current_codecs | packages/codecs/current_codecs | 1 | LGPL | 2887 | current-codecs | 1 |
| av_dca | packages/codecs/dca | 1 | LGPL | 17864 | dca-xll-lbr, dca-core |  |
| av_flac_alac_tta | packages/codecs/flac_alac_tta | 1 | LGPL | 4507 | flac-alac-tta |  |
| av_h264 | packages/codecs/h264 | 1 | LGPL | 17847 | h264-dsp, h264-parse, h264-entropy-mb, h264-dec |  |
| av_hevc | packages/codecs/hevc | 1 | LGPL | 13389 | hevc-dsp, hevc-parse, hevc-entropy-mv, hevc-dec |  |
| av_mjpeg | packages/codecs/mjpeg | 1 | LGPL | 4180 | mjpeg | 5 |
| av_mjpeg_enc | packages/codecs/mjpeg_enc | 1 | LGPL | 1789 | mjpeg-enc | 1 |
| av_mpegaudio | packages/codecs/mpegaudio | 1 | LGPL | 3822 | mpegaudio | 1 |
| av_opus | packages/codecs/opus | 1 | LGPL | 6320 | opus |  |
| av_pcm | packages/codecs/pcm | 1 | LGPL | 2333 | pcm | 6 |
| av_png_gif | packages/codecs/png_gif | 1 | LGPL | 4148 | png-gif |  |
| av_pnm_dpx_bmp_raw | packages/codecs/pnm_dpx_bmp_raw | 1 | LGPL | 4655 | pnm-dpx-bmp-raw | 1 |
| av_text_subtitles | packages/codecs/text_subtitles | 1 | LGPL | 4087 | text-subtitles | 6 |
| av_vorbis | packages/codecs/vorbis | 1 | LGPL | 5387 | vorbis |  |
| av_vp8_webp | packages/codecs/vp8_webp | 1 | LGPL | 5985 | vp8-webp | 1 |
| av_vp9 | packages/codecs/vp9 | 1 | LGPL | 9796 | vp9-dsp, vp9-dec |  |
| av_vvc | packages/codecs/vvc | 1 | LGPL | 20402 | vvc-ctu-cabac, vvc-intra-itx, vvc-ps, vvc-inter-filter, vvc-dec |  |
| av_core | packages/core/base | 1 | LGPL | 33466 | util-mem-sync, util-math-bits, util-text, util-pixfmt-image, util-options, util-frame-metadata, codec-descriptors |  |
| av_bits | packages/core/bits | 1 | LGPL | 4737 | codec-bitio |  |
| av_cbs | packages/core/cbs | 1 | LGPL | 3352 | cbs-core |  |
| av_codec | packages/core/codec | 1 | LGPL | 10956 | codec-core, codec-parse-bsf-framework, codec-threading |  |
| av_demux | packages/core/demux | 1 | LGPL | 12902 | format-io-core, format-context, format-demux-core | 2 |
| av_draw | packages/core/draw | 1 | LGPL | 2103 | filter-draw |  |
| av_dsp | packages/core/dsp | 1 | LGPL | 11248 | codec-audio-dsp, codec-idct-dsp, codec-mc-dsp |  |
| av_graph | packages/core/graph | 1 | LGPL | 7509 | filter-core, filter-buffers-sync |  |
| av_hash | packages/core/hash | 1 | LGPL | 5058 | util-hash-crypto |  |
| av_headers | packages/core/headers | 1 | LGPL | 13915 | codec-headers-audio, codec-image-metadata, codec-headers-video |  |
| av_mux | packages/core/mux | 1 | LGPL | 2427 | format-mux-core | 2 |
| av_mux_headers | packages/core/mux_headers | 1 | LGPL |  | a part of format-codec-helpers |  |
| av_protocols | packages/core/protocols | 1 | LGPL | 2579 | format-local-protocols |  |
| av_resample | packages/core/resample | 1 | LGPL | 3699 | swresample |  |
| av_riff | packages/core/riff | 1 | LGPL |  | riff*.c, a part of format-tags and format-mux-core |  |
| av_scale | packages/core/scale | 1 | LGPL | 20757 | sws-core, sws-input, sws-unscaled, sws-output, sws-graph-color |  |
| av_scale_ops | packages/core/scale_ops | 1 | LGPL | 6768 | sws-ops, sws-uops |  |
| av_tags | packages/core/tags | 1 | LGPL | 10424 | format-codec-helpers, format-tags |  |
| av_tx | packages/core/tx | 1 | LGPL | 2845 | util-tx |  |
| av_filters_audio | packages/filters/audio | 1 | LGPL | 6412 | filter-essential-audio-1, filter-essential-audio-2 |  |
| av_filters_movie | packages/filters/movie | 1 | LGPL | 616 | src_movie.c, a part of filter-essential-video-1. It reads and decodes files, which the other filters do not |  |
| av_filters_video | packages/filters/video | 1 | LGPL | 13824 | filter-essential-video-1, filter-essential-video-2, filter-essential-video-3 | 4 |
| av_aiff_caf | packages/formats/aiff_caf | 1 | LGPL | 3878 | wav-aiff-caf | 2 |
| av_audio_es_formats | packages/formats/audio_es_formats | 1 | LGPL | 5228 | audio-es-formats | 1 |
| av_current_formats | packages/formats/current_formats | 1 | LGPL | 3121 | current-formats |  |
| av_framehash | packages/formats/framehash | 1 | LGPL |  | framecrcenc.c, framehash.c, hashenc.c and uncodedframecrcenc.c |  |
| av_matroska_demux | packages/formats/matroska_demux | 1 | LGPL | 4570 | matroska-demux |  |
| av_matroska_mux | packages/formats/matroska_mux | 1 | LGPL | 3784 | matroska-mux |  |
| av_mp4_demux | packages/formats/mp4_demux | 1 | LGPL | 10850 | mov-demux-1, mov-demux-2 |  |
| av_mp4_mux | packages/formats/mp4_mux | 1 | LGPL | 9618 | mov-mux-1, mov-mux-2 |  |
| av_mpegts | packages/formats/mpegts | 1 | LGPL | 5626 | mpegts |  |
| av_ogg | packages/formats/ogg | 1 | LGPL | 3415 | ogg |  |
| av_raw_image_formats | packages/formats/raw_image_formats | 1 | LGPL | 5795 | raw-image-formats | 10 |
| av_subtitle_formats | packages/formats/subtitle_formats | 1 | LGPL | 4508 | subtitle-formats |  |
| av_wav | packages/formats/wav | 1 | LGPL |  | WAV and Wave64, a part of wav-aiff-caf |  |
| av_media | packages/media | 1 | LGPL |  | find a format, decode, transcode |  |
| av_native | packages/native | 1 | LGPL |  | files and threads of an operating system |  |
| av_net_http | packages/net/http | 1 | LGPL | 4092 | net-http |  |
| av_rtp | packages/net/rtp | 1 | LGPL | 15974 | net-rtp-depacket, net-rtp-core, net-rtp-mux, net-rtsp |  |
| av_tool | packages/tool | 1 | LGPL | 21451 | tool-common, tool-ffmpeg-sched, tool-ffmpeg-core, tool-ffmpeg-demux-mux, tool-ffmpeg-filter-mux |  |
| av_wasm | packages/wasm | 1 | LGPL |  | memory and files of a page |  |
| av_cbs_other | packages/cbs/other | 2 | LGPL | 4435 | cbs-other |  |
| av_ffprobe | packages/cli/ffprobe | 2 | LGPL | 5608 | tool-ffprobe-text |  |
| av_text_format | packages/cli/text_format | 2 | LGPL | 3400 | tool-ffprobe-text |  |
| av_ac3_eac3_dec | packages/codecs/ac3_eac3_dec | 2 | LGPL | 4041 | ac3-eac3-dec |  |
| av_ac3_eac3_enc | packages/codecs/ac3_eac3_enc | 2 | LGPL | 2755 | ac3-eac3-enc |  |
| av_bitmap_subtitles | packages/codecs/bitmap_subtitles | 2 | LGPL | 1545 | bitmap-subtitles |  |
| av_bluetooth_dolbye | packages/codecs/bluetooth_dolbye | 2 | LGPL | 4388 | bluetooth-dolbye |  |
| av_cfhd_apv | packages/codecs/cfhd_apv | 2 | LGPL | 3712 | cfhd-apv |  |
| av_dnxhd | packages/codecs/dnxhd | 2 | LGPL | 3016 | dnxhd |  |
| av_dv_video | packages/codecs/dv_video | 2 | LGPL | 5131 | dv-video |  |
| av_dxv_notchlc_vbn | packages/codecs/dxv_notchlc_vbn | 2 | LGPL | 2336 | dxv-notchlc-vbn | 4 |
| av_exr | packages/codecs/exr | 2 | LGPL | 2382 | exr |  |
| av_ffv1 | packages/codecs/ffv1 | 2 | LGPL | 4083 | ffv1 |  |
| av_huffyuv_family | packages/codecs/huffyuv_family | 2 | LGPL | 5611 | huffyuv-family | 1 |
| av_jpeg2000 | packages/codecs/jpeg2000 | 2 | LGPL | 5364 | jpeg2000 |  |
| av_jpeg2000_enc | packages/codecs/jpeg2000_enc | 2 | LGPL | 1584 | jpeg2000-enc |  |
| av_mlp_truehd | packages/codecs/mlp_truehd | 2 | LGPL | 3182 | mlp-truehd |  |
| av_mpegvideo | packages/codecs/mpegvideo | 2 | LGPL | 11342 | mpegvideo-me-rc, mpegvideo-enc, mpegvideo-common |  |
| av_packed_canopus_speedhq | packages/codecs/packed_canopus_speedhq | 2 | LGPL | 13303 | packed-canopus-speedhq | 2 |
| av_prores | packages/codecs/prores | 2 | LGPL | 3705 | prores |  |
| av_texture_codecs | packages/codecs/texture_codecs | 2 | LGPL | 2111 | texture-codecs |  |
| av_tiff | packages/codecs/tiff | 2 | LGPL | 5157 | tiff |  |
| av_wavpack | packages/codecs/wavpack | 2 | LGPL | 4788 | wavpack |  |
| av_filters_audio_dynamics | packages/filters/audio_dynamics | 2 | LGPL | 6448 | filter-audio-dynamics-1, filter-audio-dynamics-2 |  |
| av_filters_audio_equalisation | packages/filters/audio_equalisation | 2 | LGPL | 7318 | filter-audio-equalisation-1, filter-audio-equalisation-2 | 1 |
| av_filters_audio_measure | packages/filters/audio_measure | 2 | LGPL | 4056 | filter-audio-measure |  |
| av_filters_audio_mix_time | packages/filters/audio_mix_time | 2 | LGPL | 1799 | filter-audio-mix-time |  |
| av_filters_audio_restore_spatial | packages/filters/audio_restore_spatial | 2 | LGPL | 7603 | filter-audio-restore-spatial-1, filter-audio-restore-spatial-2 |  |
| av_filters_audio_visual | packages/filters/audio_visual | 2 | LGPL | 5542 | filter-audio-visual-1, filter-audio-visual-2 |  |
| av_filters_blur_denoise | packages/filters/blur_denoise | 2 | LGPL | 6512 | filter-blur-denoise-1, filter-blur-denoise-2 |  |
| av_filters_colour | packages/filters/colour | 2 | LGPL | 16242 | filter-colour-1, filter-colour-2, filter-colour-3 |  |
| av_filters_compositing | packages/filters/compositing | 2 | LGPL | 6651 | filter-compositing-2, filter-compositing-1 |  |
| av_filters_deinterlace_motion | packages/filters/deinterlace_motion | 2 | LGPL | 7763 | filter-deinterlace-motion-1, filter-deinterlace-motion-2 |  |
| av_filters_geometry | packages/filters/geometry | 2 | LGPL | 7386 | filter-geometry-2, filter-geometry-1 |  |
| av_filters_sources | packages/filters/sources | 2 | LGPL | 1340 | filter-sources |  |
| av_filters_timing_select | packages/filters/timing_select | 2 | LGPL | 2744 | filter-timing-select |  |
| av_filters_video_measure | packages/filters/video_measure | 2 | LGPL | 9484 | filter-video-measure-2, filter-video-measure-1 |  |
| av_dash_smooth_mux | packages/formats/dash_smooth_mux | 2 | LGPL | 4113 | dash-smooth-mux |  |
| av_hls_dash_demux | packages/formats/hls_dash_demux | 2 | LGPL | 5301 | hls-dash-demux |  |
| av_iamf | packages/formats/iamf | 2 | LGPL | 3159 | iamf |  |
| av_mpegps_vob_dv | packages/formats/mpegps_vob_dv | 2 | LGPL | 3024 | mpegps-vob-dv |  |
| av_mxf | packages/formats/mxf | 2 | LGPL | 5339 | mxf |  |
| av_mxf_mux | packages/formats/mxf_mux | 2 | LGPL | 3010 | mxf-mux |  |
| av_nut_gxf | packages/formats/nut_gxf | 2 | LGPL | 3987 | nut-gxf |  |
| av_segment_mux | packages/formats/segment_mux | 2 | LGPL | 3920 | segment-mux |  |
| av_gpl_filters | packages/gpl/filters | 2 | GPL | 13408 | gplfilter-1, gplfilter-2, gplfilter-3 | 8 |
| av_net_misc | packages/net/misc | 2 | LGPL | 2231 | net-misc | 4 |
| av_net_rtmp_mms | packages/net/rtmp_mms | 2 | LGPL | 5074 | net-rtmp-mms |  |
| av_adpcm | packages/codecs/adpcm | 3 | LGPL | 4734 | adpcm | 69 |
| av_amr_speech | packages/codecs/amr_speech | 3 | LGPL | 6073 | amr-speech |  |
| av_atrac | packages/codecs/atrac | 3 | LGPL | 6806 | atrac |  |
| av_dirac_vc2 | packages/codecs/dirac_vc2 | 3 | LGPL | 4873 | dirac-vc2 |  |
| av_h263_h261 | packages/codecs/h263_h261 | 3 | LGPL | 4272 | h263-h261 |  |
| av_indeo | packages/codecs/indeo | 3 | LGPL | 5093 | indeo | 1 |
| av_lossless_audio_other | packages/codecs/lossless_audio_other | 3 | LGPL | 6666 | lossless-audio-other |  |
| av_mpeg12_video | packages/codecs/mpeg12_video | 3 | LGPL | 3799 | mpeg12-video | 1 |
| av_mpeg4_video | packages/codecs/mpeg4_video | 3 | LGPL | 5300 | mpeg4-video |  |
| av_msmpeg4_wmv12 | packages/codecs/msmpeg4_wmv12 | 3 | LGPL | 5811 | msmpeg4-wmv12 |  |
| av_mss_codecs | packages/codecs/mss_codecs | 3 | LGPL | 3017 | mss-codecs | 2 |
| av_older_audio | packages/codecs/older_audio | 3 | LGPL | 3892 | older-audio-codecs |  |
| av_older_video | packages/codecs/older_video | 3 | LGPL | 15748 | older-video-codecs-3, older-video-codecs-1, older-video-codecs-2 | 2 |
| av_qdm_ralf | packages/codecs/qdm_ralf | 3 | LGPL | 12851 | qdm-ralf |  |
| av_realaudio_qdm | packages/codecs/realaudio_qdm | 3 | LGPL | 4973 | realaudio-qdm |  |
| av_rv10_rv40 | packages/codecs/rv10_rv40 | 3 | LGPL | 8738 | rv10-rv40 |  |
| av_rv60 | packages/codecs/rv60 | 3 | LGPL | 4627 | rv60 |  |
| av_snow | packages/codecs/snow | 3 | LGPL | 3523 | snow |  |
| av_speech_speex_evrc_qcelp | packages/codecs/speech_speex_evrc_qcelp | 3 | LGPL | 5220 | speech-speex-evrc-qcelp | 1 |
| av_svq | packages/codecs/svq | 3 | LGPL | 4312 | svq |  |
| av_telephony_speech | packages/codecs/telephony_speech | 3 | LGPL | 6173 | telephony-speech | 1 |
| av_vc1 | packages/codecs/vc1 | 3 | LGPL | 11052 | vc1-block, vc1-dec |  |
| av_vp3_theora | packages/codecs/vp3_theora | 3 | LGPL | 4691 | vp3-theora | 1 |
| av_vp5_vp6 | packages/codecs/vp5_vp6 | 3 | LGPL | 2536 | vp5-vp6 |  |
| av_wma | packages/codecs/wma | 3 | LGPL | 10372 | wma | 2 |
| av_filters_audio_special | packages/filters/audio_special | 3 | LGPL | 10775 | filter-special-audio-1, filter-special-audio-2 | 14 |
| av_filters_video_special | packages/filters/video_special | 3 | LGPL | 19533 | filter-special-video-3, filter-special-video-1, filter-special-video-2, filter-special-video-4 | 19 |
| av_asf | packages/formats/asf | 3 | LGPL | 2440 | asf |  |
| av_avi | packages/formats/avi | 3 | LGPL | 2538 | avi |  |
| av_flv_swf | packages/formats/flv_swf | 3 | LGPL | 4188 | flv-swf | 2 |
| av_older_formats | packages/formats/older | 3 | LGPL | 10092 | older-formats-1, older-formats-2 | 4 |
| av_realmedia_wtv | packages/formats/realmedia_wtv | 3 | LGPL | 3324 | realmedia-wtv |  |
| av_legacy_audio | packages/codecs/legacy_audio | 4 | LGPL | 11599 | legacy-audio-codecs-1, legacy-audio-codecs-2 |  |
| av_legacy_video | packages/codecs/legacy_video | 4 | LGPL | 51889 | legacy-video-codecs-10, legacy-video-codecs-1, legacy-video-codecs-5, legacy-video-codecs-7, legacy-video-codecs-2, legacy-video-codecs-8, legacy-video-codecs-3, legacy-video-codecs-9, legacy-video-codecs-4, legacy-video-codecs-6 |  |
| av_smush_codecs | packages/codecs/smush_codecs | 4 | LGPL | 2513 | smush-codecs |  |
| av_twinvq_metasound | packages/codecs/twinvq_metasound | 4 | LGPL | 26092 | twinvq-metasound |  |
| av_legacy_formats | packages/formats/legacy | 4 | LGPL | 23899 | legacy-formats-1, legacy-formats-2, legacy-formats-3, legacy-formats-4, legacy-formats-5 |  |
