import { getDb } from "../src/db";
import { seed } from "../src/db/seed";

const project = await seed(getDb());
console.log(`seeded project ${project.slug}`);
process.exit(0);
