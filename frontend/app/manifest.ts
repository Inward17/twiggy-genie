import type { MetadataRoute } from "next";

/** Lets phones add Twiggy to the home screen and open it without browser bars. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Twiggy", short_name: "Twiggy", description: "Food delivery with Genie, your ordering assistant.",
    start_url: "/", display: "standalone", background_color: "#ffffff", theme_color: "#ffffff",
    icons: [{ src: "/icon.svg", sizes: "any", type: "image/svg+xml" }, { src: "/apple-icon", sizes: "180x180", type: "image/png" }],
  };
}
