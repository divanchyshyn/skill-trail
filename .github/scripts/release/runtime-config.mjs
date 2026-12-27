import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

export const PROJECT = "skill-trail-prod";
export const REGION = "europe-north1";
export const SERVICE = "skill-trail";
export const MIGRATION_JOB = "skill-trail-migrate";
export const RUNTIME_SERVICE_ACCOUNT =
  "skill-trail-run@skill-trail-prod.iam.gserviceaccount.com";
export const DATABASE_SECRET = "skill-trail-database-url";
export const MAIL_SECRET = "skill-trail-mail-token";
/** `Name <address>`, as `Contact::parse` in api/src/config.rs reads it: the app does not start with anything else. */
const CONTACT_SHAPE = /^[^<>]*[^<>\s][^<>]*<\s*[^<>\s@]+@[^<>\s@]+\s*>$/;
export const PUBLIC_ORIGIN = "https://skilltrail.divanchyshyn.com";

export class ConfigError extends Error {}

function mismatch(errors, label, actual, expected) {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    errors.push(`${label} is ${JSON.stringify(actual)}, expected ${JSON.stringify(expected)}.`);
  }
}

function integer(errors, label, actual, expected) {
  const value = typeof actual === "string" && /^[0-9]+$/.test(actual) ? Number(actual) : actual;
  if (value !== expected) {
    errors.push(`${label} is ${JSON.stringify(actual)}, expected ${expected}.`);
  }
}

function checkContainer(errors, container, { image, env }) {
  if (!container || typeof container !== "object") {
    errors.push("The template has no container.");
    return;
  }
  if (image !== undefined) {
    mismatch(errors, "container image", container.image, image);
  }
  const limits = container.resources?.limits ?? {};
  if (![1, "1", "1000m"].includes(limits.cpu)) {
    errors.push(`CPU is ${JSON.stringify(limits.cpu)}, expected 1.`);
  }
  mismatch(errors, "memory", limits.memory, "512Mi");

  const variables = Array.isArray(container.env) ? container.env : [];
  const names = variables.map((variable) => variable.name).sort();
  const expected = Object.keys(env).filter((name) => names.includes(name) || !env[name].mayBeMissing);
  mismatch(errors, "environment names", names, expected.sort());
  for (const name of Object.keys(env)) {
    const variable = variables.find((candidate) => candidate.name === name);
    if (!variable) {
      continue;
    }
    if (env[name].secret) {
      const reference = variable.valueFrom?.secretKeyRef;
      if (
        variable.value !== undefined ||
        reference?.name !== env[name].secret.name ||
        !["latest", undefined].includes(reference?.key)
      ) {
        errors.push(`${name} is not the expected Secret Manager reference.`);
      }
    } else if (env[name].shape) {
      // The logs of this check are public, so it never shows the value.
      if (!env[name].shape.test(variable.value?.trim() ?? "") || variable.valueFrom !== undefined) {
        errors.push(`${name} does not have the expected form.`);
      }
    } else {
      mismatch(errors, `${name} value`, variable.value, env[name].value);
      if (variable.valueFrom !== undefined) {
        errors.push(`${name} unexpectedly comes from a value source.`);
      }
    }
  }
}

function checkAnnotation(errors, annotations, key, expected) {
  const actual = annotations?.[key];
  if (!expected.includes(actual)) {
    errors.push(`${key} is ${JSON.stringify(actual)}, expected one of ${JSON.stringify(expected)}.`);
  }
}

/** Going back must be possible also before the email service and the contact have been set up. */
export function serviceConfigErrors(service, { image, isRollback = false } = {}) {
  const errors = [];
  mismatch(errors, "service name", service?.metadata?.name, SERVICE);
  const template = service?.spec?.template;
  const spec = template?.spec;
  if (!spec) {
    return [...errors, "The service has no template spec."];
  }
  integer(errors, "container concurrency", spec.containerConcurrency, 20);
  integer(errors, "request timeout", spec.timeoutSeconds, 60);
  mismatch(errors, "runtime service account", spec.serviceAccountName, RUNTIME_SERVICE_ACCOUNT);
  checkAnnotation(errors, template.metadata?.annotations, "autoscaling.knative.dev/maxScale", ["1"]);
  checkAnnotation(errors, template.metadata?.annotations, "autoscaling.knative.dev/minScale", [
    undefined,
    "0",
  ]);
  if ((spec.containers?.length ?? 0) !== 1) {
    errors.push("The service must have exactly one container.");
  }
  checkContainer(errors, spec.containers?.[0], {
    image,
    env: {
      CONTACT: { shape: CONTACT_SHAPE, mayBeMissing: isRollback },
      DATABASE_URL: { secret: { name: DATABASE_SECRET } },
      MAIL_TOKEN: { secret: { name: MAIL_SECRET }, mayBeMissing: isRollback },
      PUBLIC_ORIGIN: { value: PUBLIC_ORIGIN },
      RUST_LOG: { value: "info" },
    },
  });
  return errors;
}

export function jobConfigErrors(job, { image } = {}) {
  const errors = [];
  mismatch(errors, "job name", job?.metadata?.name, MIGRATION_JOB);
  const task = job?.spec?.template?.spec;
  if (!task) {
    return [...errors, "The migration job has no task spec."];
  }
  integer(errors, "task count", task.taskCount, 1);
  integer(errors, "parallelism", task.parallelism, 1);
  const pod = task.template?.spec;
  if (!pod) {
    return [...errors, "The migration job has no task template."];
  }
  if (pod.maxRetries !== undefined) {
    // The API may omit a zero-valued integer. The workflow explicitly deploys with
    // --max-retries=0 immediately before checking this, so only a visible non-zero value fails.
    integer(errors, "maximum retries", pod.maxRetries, 0);
  }
  integer(errors, "task timeout", pod.timeoutSeconds, 300);
  mismatch(errors, "migration service account", pod.serviceAccountName, RUNTIME_SERVICE_ACCOUNT);
  if ((pod.containers?.length ?? 0) !== 1) {
    errors.push("The migration job must have exactly one container.");
  }
  const container = pod.containers?.[0];
  mismatch(errors, "migration command", JSON.stringify(container?.command), JSON.stringify([
    "/usr/local/bin/skill-trail",
  ]));
  mismatch(errors, "migration arguments", JSON.stringify(container?.args), JSON.stringify(["migrate"]));
  checkContainer(errors, container, {
    image,
    env: { DATABASE_URL: { secret: { name: DATABASE_SECRET } } },
  });
  return errors;
}

export function rollbackImageDigest(revision, repository) {
  const ready = revision?.status?.conditions?.find((condition) => condition.type === "Ready");
  if (ready?.status !== "True") {
    throw new ConfigError("The rollback target revision is not Ready.");
  }
  const prefix = `${repository}@sha256:`;
  const imageDigest = revision?.status?.imageDigest;
  if (
    typeof imageDigest !== "string" ||
    !imageDigest.startsWith(prefix) ||
    !/^[0-9a-f]{64}$/.test(imageDigest.slice(prefix.length))
  ) {
    throw new ConfigError(
      "Cloud Run did not report a resolved production Artifact Registry digest.",
    );
  }
  return imageDigest;
}

export function servingRevision(traffic) {
  if (!Array.isArray(traffic)) {
    throw new ConfigError("The service has no traffic report.");
  }
  const totals = new Map();
  for (const entry of traffic) {
    const percent = entry.percent === undefined && entry.tag ? 0 : entry.percent;
    if (percent === 0) {
      continue;
    }
    if (!entry.revisionName || !Number.isInteger(percent)) {
      throw new ConfigError("The service's traffic report cannot be attributed to revisions.");
    }
    totals.set(entry.revisionName, (totals.get(entry.revisionName) ?? 0) + percent);
  }
  if (totals.size !== 1 || [...totals.values()][0] !== 100) {
    throw new ConfigError("Exactly one revision must currently receive 100% of traffic.");
  }
  return [...totals.keys()][0];
}

function failOn(errors) {
  if (errors.length > 0) {
    throw new ConfigError(errors.join("\n"));
  }
}

function main() {
  const [mode, file, extra] = process.argv.slice(2);
  if (!["service", "job", "traffic", "rollback-service", "rollback-target"].includes(mode) || !file) {
    throw new ConfigError(
      "Usage: runtime-config.mjs service|job|traffic|rollback-service FILE [IMAGE] or rollback-target FILE REPOSITORY",
    );
  }
  const value = JSON.parse(readFileSync(file, "utf8"));
  if (mode === "traffic") {
    console.log(servingRevision(value.status?.traffic));
  } else if (mode === "service") {
    failOn(serviceConfigErrors(value, { image: extra }));
  } else if (mode === "rollback-service") {
    failOn(serviceConfigErrors(value, { isRollback: true }));
  } else if (mode === "rollback-target") {
    if (!extra) {
      throw new ConfigError("rollback-target requires the production image repository.");
    }
    console.log(rollbackImageDigest(value, extra));
  } else {
    failOn(jobConfigErrors(value, { image: extra }));
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    main();
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
