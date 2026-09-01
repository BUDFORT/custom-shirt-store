const PROJECT_HOST_SUFFIX = ".c-5.us-east-2.aws.neon.tech";

const approved = {
  development: "ep-sweet-sea-ays510iw",
  test: "ep-little-feather-ay6453tn",
} as const;

type Target = keyof typeof approved;

function endpoint(url: URL) {
  return url.hostname.replace(/-pooler(?=\.)/, "");
}

export function isApprovedNeonTarget(connectionString: string, target: Target) {
  try {
    const url = new URL(connectionString);
    return (
      url.protocol === "postgresql:" &&
      url.hostname.endsWith(PROJECT_HOST_SUFFIX) &&
      endpoint(url) === `${approved[target]}${PROJECT_HOST_SUFFIX}`
    );
  } catch {
    return false;
  }
}

export function requireApprovedNeonTarget(
  connectionString: string | undefined,
  target: Target,
  operation: string,
) {
  if (!connectionString || !isApprovedNeonTarget(connectionString, target))
    throw new Error(
      `${operation} is restricted to the approved Neon ${target} branch.`,
    );
  return connectionString;
}

export function requireApprovedNeonTestDatabase(
  connectionString: string | undefined,
  developmentConnectionString: string | undefined,
  operation: string,
) {
  const value = requireApprovedNeonTarget(connectionString, "test", operation);
  if (value === developmentConnectionString)
    throw new Error(`${operation} requires a distinct Neon test branch.`);
  return value;
}
