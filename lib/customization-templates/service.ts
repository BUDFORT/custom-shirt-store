import "server-only";
import type { PrismaClient } from "../generated/prisma/client.ts";
import { DesignError } from "../designs/errors.ts";

/** Existing versions are append-only once any Design references them. */
export async function assertTemplateVersionMutable(database:PrismaClient,templateId:string){const references=await database.design.count({where:{customizationTemplateId:templateId}});if(references)throw new DesignError("DESIGN_UNAVAILABLE","Referenced customization templates are immutable; create a new version.",409);}
