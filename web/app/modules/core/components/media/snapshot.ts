// Safari refuses canvases over 4096².
const MAX_SIDE = 4096;

// The capture stretches a video frame over the box, ignoring object-fit, so a
// still of the current frame stands in for the video until the clone is taken.
export function mediaSnapshot(node: string) {
  const video = document
    .getElementById(node)
    ?.querySelector<HTMLVideoElement>("video.element-media");

  if (!video?.videoWidth) return;

  const canvas = document.createElement("canvas");
  const k = Math.min(
    1,
    MAX_SIDE / Math.max(video.videoWidth, video.videoHeight),
  );

  canvas.width = Math.round(video.videoWidth * k);
  canvas.height = Math.round(video.videoHeight * k);
  canvas.getContext("2d")!.drawImage(video, 0, 0, canvas.width, canvas.height);

  const still = document.createElement("img");

  for (const { name, value } of video.attributes)
    if (name === "class" || name === "style" || name.startsWith("data-v-"))
      still.setAttribute(name, value);

  // PNG, not JPEG: a .webm or .mov can carry alpha.
  still.src = canvas.toDataURL("image/png");

  video.setAttribute("data-snapshot-ignore", "");
  video.after(still);

  return () => {
    still.remove();
    video.removeAttribute("data-snapshot-ignore");
  };
}
