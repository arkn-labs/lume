import type { MetadataRoute } from "next";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: [
        "/api/",
        "/app/",
        "/client/",
        "/sign",
        "/verify",
        "/invite/",
        "/messages/claim/",
        "/sign-in",
        "/sign-up",
        "/recover-password",
        "/reset-password",
      ],
    },
    sitemap: "https://justisia.com.br/sitemap.xml",
  };
}
