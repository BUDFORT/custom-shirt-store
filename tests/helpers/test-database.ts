import { PrismaPg } from "@prisma/adapter-pg";import { PrismaClient } from "../../lib/generated/prisma/client.ts";
import { requireApprovedNeonTestDatabase } from "../../lib/database/neon-target.ts";
export function isolatedTestDatabaseUrl(){const testUrl=process.env.TEST_DATABASE_URL;if(!testUrl)return null;if(process.env.RUN_DATABASE_TESTS!=="1")throw new Error("Set RUN_DATABASE_TESTS=1 to authorize isolated database integration tests.");return requireApprovedNeonTestDatabase(testUrl,process.env.DATABASE_URL,"Database integration test");}
export function createTestPrisma(url:string){return new PrismaClient({adapter:new PrismaPg({connectionString:url})});}
