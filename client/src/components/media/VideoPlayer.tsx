import { ExternalLink } from "lucide-react";

const YOUTUBE = /(?:youtube(?:-nocookie)?\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/|live\/)|youtu\.be\/)([\w-]{11})/i;

/** A video link as staff paste it, turned into something the page can play. */
export function videoSource(link: string): { kind: "frame" | "file" | "link"; url: string } {
  const url = link.trim();
  const youtube = YOUTUBE.exec(url)?.[1];
  if (youtube) return { kind: "frame", url: `https://www.youtube.com/embed/${youtube}` };
  const vimeo = /vimeo\.com\/(?:video\/)?(\d+)/i.exec(url)?.[1];
  if (vimeo) return { kind: "frame", url: `https://player.vimeo.com/video/${vimeo}` };
  if (/\.(mp4|webm|mov|m4v|ogv)(\?|$)/i.test(url)) return { kind: "file", url };
  // Facebook plays a video on other sites only by its full address, not by a short "share" link.
  if (/facebook\.com\/(?:.+\/videos\/|watch\/?\?|reel\/)/i.test(url)) {
    return { kind: "frame", url: `https://www.facebook.com/plugins/video.php?href=${encodeURIComponent(url)}&show_text=false` };
  }
  return { kind: "link", url };
}

/** The picture shown before playing. A saved cover that is itself the video link is not a picture. */
export function videoPoster(cover: string | undefined, link: string | undefined, fallback: string): string {
  const isPicture = cover && cover !== link && !YOUTUBE.test(cover) && !/facebook\.com|vimeo\.com|\.(mp4|webm|mov|m4v|ogv)(\?|$)/i.test(cover);
  if (isPicture) return cover;
  const youtube = link && YOUTUBE.exec(link)?.[1];
  return youtube ? `https://img.youtube.com/vi/${youtube}/hqdefault.jpg` : fallback;
}

const siteName = (url: string) =>
  /facebook|fb\.watch/i.test(url) ? "Facebook" : /instagram/i.test(url) ? "Instagram" : "a new tab";

/** Fills the box it is put in. */
export function VideoPlayer({ link, title, poster }: { link: string; title: string; poster?: string }) {
  const video = videoSource(link);
  if (video.kind === "file") {
    return <video src={video.url} poster={poster} controls playsInline className="w-full h-full bg-black" aria-label={title} />;
  }
  if (video.kind === "frame") {
    return (
      <iframe
        src={video.url}
        title={title}
        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
        allowFullScreen
        className="w-full h-full border-0"
      />
    );
  }
  return (
    <div className="relative w-full h-full flex items-center justify-center bg-black">
      {poster && <img src={poster} alt="" className="absolute inset-0 w-full h-full object-cover opacity-50" />}
      <a
        href={video.url}
        target="_blank"
        rel="noopener noreferrer"
        className="relative inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-brand-orange hover:bg-orange-600 text-white text-sm font-bold transition"
      >
        <ExternalLink className="w-4 h-4" />
        Watch on {siteName(video.url)}
      </a>
    </div>
  );
}
