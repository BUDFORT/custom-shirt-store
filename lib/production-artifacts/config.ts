export type ProductionArtifactMode="disabled"|"shadow"|"required";
export function productionArtifactMode(env:Readonly<Record<string,string|undefined>>=process.env):ProductionArtifactMode{const value=env.PRODUCTION_ARTIFACTS??"disabled";if(value!=="disabled"&&value!=="shadow"&&value!=="required")throw new Error("Production artifact configuration is unavailable.");return value;}
