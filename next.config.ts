import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  images: {
    // Practice video thumbnails come from YouTube's own image host.
    remotePatterns: [new URL("https://i.ytimg.com/vi/**")],
  },
};

export default nextConfig;
