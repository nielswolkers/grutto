type YouTubeLogoProps = { className?: string };

export default function YouTubeLogo({ className = "" }: YouTubeLogoProps) {
  return (
    <img
      src="https://thumb.wikimedia.org/wikipedia/commons/thumb/0/09/YouTube_full-color_icon_%282017%29.svg/3840px-YouTube_full-color_icon_%282017%29.svg.png?utm_source=commons.wikimedia.org&utm_campaign=index&utm_content=thumbnail"
      alt="YouTube"
      className={`shrink-0 object-contain ${className}`}
    />
  );
}
