/** Which encoding of a pre-rendered clip this browser plays: H.264 MP4 (iOS Safari, Chrome) or VP9 WebM (open-source
 *  Chromium builds, some Firefox installs). Both ship in public/media and are precached for offline play. */
export function clipExt(v: HTMLVideoElement): 'mp4' | 'webm' {
  return v.canPlayType('video/mp4; codecs="avc1.4D401F"') ? 'mp4' : 'webm';
}
