// Pull in api keys from crownworks and adds them to this database.
import crypto from "crypto";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient({
  datasources: {
    db: {
      url: process.env.DATABASE_URI,
    },
  },
});

const CROWNWORKS_API_URL =
  process.env.CROWNWORKS_API_URL ||
  "https://crownworks.thehereafter.tech/api/v1/services/content-service";

const SERVICE_APP_URL =
  process.env.SERVICE_APP_URL || "https://api.welcometotheafterlife.app";

const SERVICE_KEY = process.env.CROWNWORKS_SERVICE_KEY;

async function main() {
  console.info("Starting Crownworks service setup...");
  const SERVICE_SECRET =
    process.env.CROWNWORKS_SERVICE_SECRET ||
    crypto.randomBytes(32).toString("hex");

  if (!SERVICE_KEY) {
    throw new Error("CROWNWORKS_SERVICE_KEY is not set in environment");
  }

  console.info("Setting up service in Crownworks...");
  const response = await fetch(`${CROWNWORKS_API_URL}/setup`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      healthCheckUrl: `${SERVICE_APP_URL}/health`,
      serviceUrl: SERVICE_APP_URL,
      serviceSecret: SERVICE_SECRET,
      serviceKey: SERVICE_KEY,
      scopes: ["obituary:read", "obituary:write"],
    }),
  });

  const data = await response.json();

  if (!response.ok) {
    console.error("Error setting up service in Crownworks:", data);
    throw new Error(
      `Failed to set up service in Crownworks: ${response.statusText}`,
    );
  }

  console.info("Seeding Crownworks API key into database...");
  const apiKeys = data.apiKeys;
  for await (const apiKey of apiKeys) {
    await prisma.serviceApiKey.upsert({
      where: { hash: apiKey.token },
      update: {
        environment: process.env.NODE_ENV || "development",
        productId: apiKey.productId,
        prefix: apiKey.prefix,
        hash: apiKey.token,
      },
      create: {
        environment: process.env.NODE_ENV || "development",
        hash: apiKey.token,
        productId: apiKey.productId,
        prefix: apiKey.token.substring(0, 8),
      },
    });
  }

  console.info(
    "✅ Seeding complete. API keys added to database. You can now connect to this service",
  );
}

main()
  .catch((e) => {
    console.error("❌ Error seeding database:");
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
