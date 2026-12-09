import "dotenv/config";
import { defineConfig } from "prisma/config";

// The CLI (migrate deploy/dev) needs a direct connection; Neon's pooled
// (PgBouncer) URL can break migrations. The app itself uses DATABASE_URL.
export default defineConfig({
  schema: "prisma/schema.prisma",
  datasource: {
    url: process.env.DIRECT_URL || process.env.DATABASE_URL,
  },
});
