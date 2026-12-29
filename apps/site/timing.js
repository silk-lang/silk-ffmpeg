// Trims are positions in the source file. Placement, fades and overlaps
// use seconds on the project timeline, even when a clip changes speed.
export const clipDuration = (clip) => (clip.end - clip.start) / clip.speed
export const sourceTime = (clip, timelineTime) => clip.start + (timelineTime - clip.at) * clip.speed
