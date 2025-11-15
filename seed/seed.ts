import { PrismaClient } from "@prisma/client";
import { seedQuestions } from "./seed-questions";

const prisma = new PrismaClient({
  datasources: {
    db: {
      url: process.env.DATABASE_URI,
    },
  },
});

async function main() {
  console.info("🌱 Seeding obituary database...");

  // Seed questions
  console.info("📝 Seeding questions...");
  let questionCount = 0;

  for (const question of seedQuestions) {
    await prisma.question
      .upsert({
        where: {
          // Use text as unique identifier for seeds
          id: question.text, // This won't work for MongoDB, so we'll just create
        },
        update: {},
        create: question as any,
      })
      .catch(async () => {
        // If upsert fails (no unique text), just create if it doesn't exist
        const existing = await prisma.question.findFirst({
          where: { text: question.text },
        });

        if (!existing) {
          await prisma.question.create({
            data: question as any,
          });
          questionCount++;
        }
      });
  }

  console.info(`✅ Seeded ${questionCount} questions`);
  console.info("✨ Seed completed!");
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
