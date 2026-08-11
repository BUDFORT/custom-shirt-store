import { pathToFileURL } from "node:url";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "../..");

export async function resolve(specifier, context, nextResolve) {
  if (specifier.startsWith("@/")) {
    return nextResolve(pathToFileURL(path.join(root, `${specifier.slice(2)}.ts`)).href, context);
  }
  return nextResolve(specifier, context);
}
