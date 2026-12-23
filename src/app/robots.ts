import type { MetadataRoute } from "next";

// Beta: ask every search engine not to crawl the site. Pages also send noindex.
export default function robots(): MetadataRoute.Robots {
  return { rules: { userAgent: "*", disallow: "/" } };
}
