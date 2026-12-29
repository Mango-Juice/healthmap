import { parsePublicEnvironment } from "../../app/public-environment.ts"

export function validatePublicEnvironment(environment) {
  const required = ["NEXT_PUBLIC_NAVER_MAP_CLIENT_ID", "NEXT_PUBLIC_SITE_URL"]
  return {
    malformed: parsePublicEnvironment(environment).invalid,
    missing: required.filter((name) => !environment[name]?.trim()),
  }
}

export function formatValidationFailure(result) {
  const invalidNames = [...result.missing, ...result.malformed]
  return invalidNames.length === 0
    ? "Environment validation passed"
    : `Environment validation failed: ${invalidNames.join(", ")}`
}

if (process.argv[1] === new URL(import.meta.url).pathname) {
  const result = validatePublicEnvironment(process.env)
  const message = formatValidationFailure(result)
  const output =
    result.missing.length === 0 && result.malformed.length === 0 ? console.log : console.error
  output(message)
  process.exitCode = result.missing.length === 0 && result.malformed.length === 0 ? 0 : 1
}
