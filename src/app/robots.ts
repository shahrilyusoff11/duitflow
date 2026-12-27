import type { MetadataRoute } from "next";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: ["/", "/demo"],
      disallow: ["/admin", "/dashboard", "/transactions", "/categories", "/budgets", "/bills", "/wallets", "/planning", "/settings", "/sign-in", "/api/"],
    },
  };
}
