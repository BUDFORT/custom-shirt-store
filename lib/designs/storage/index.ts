import "server-only";import { customDesignConfig } from "../config.ts";import { localDesignAssetStorage } from "./local.ts";
export function designAssetStorage(){const config=customDesignConfig();if(!config.enabled)throw new Error("Custom designs disabled");return localDesignAssetStorage(config.localRoot);}
