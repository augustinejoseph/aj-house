"use client";
import { useState } from "react";
import { youtubeId } from "@/lib/model";
export default function VideoPreview({ link }: { link: string | undefined }) {
  const [failed, setFailed] = useState(false);
  const id = youtubeId(link || "");
  if (!id) return null;
  return (
    <a
      className="video-preview"
      href={`https://www.youtube.com/watch?v=${id}`}
      target="_blank"
      rel="noopener noreferrer"
      aria-label="Watch house video on YouTube"
    >
      {!failed && (
        <img
          src={`https://i.ytimg.com/vi/${id}/hqdefault.jpg`}
          alt="YouTube house video thumbnail"
          loading="lazy"
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
        />
      )}
      <span className="video-play" aria-hidden="true">
        ▶
      </span>
      <span>
        Watch house video <small>YouTube ↗ · Internet required</small>
      </span>
    </a>
  );
}
