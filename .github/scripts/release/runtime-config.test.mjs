import assert from "node:assert/strict";
import test from "node:test";

import {
  PUBLIC_ORIGIN,
  RUNTIME_SERVICE_ACCOUNT,
  jobConfigErrors,
  rollbackImageDigest,
  serviceConfigErrors,
  servingRevision,
} from "./runtime-config.mjs";

const IMAGE = `europe-north1-docker.pkg.dev/skill-trail-prod/skill-trail/app@sha256:${"a".repeat(64)}`;

function service(overrides = {}) {
  return {
    metadata: { name: "skill-trail" },
    spec: {
      template: {
        metadata: {
          annotations: {
            "autoscaling.knative.dev/maxScale": "1",
          },
        },
        spec: {
          containerConcurrency: 20,
          timeoutSeconds: 60,
          serviceAccountName: RUNTIME_SERVICE_ACCOUNT,
          containers: [
            {
              image: IMAGE,
              resources: { limits: { cpu: "1000m", memory: "512Mi" } },
              env: [
                {
                  name: "DATABASE_URL",
                  valueFrom: {
                    secretKeyRef: { name: "skill-trail-database-url", key: "latest" },
                  },
                },
                {
                  name: "MAIL_TOKEN",
                  valueFrom: { secretKeyRef: { name: "skill-trail-mail-token", key: "latest" } },
                },
                { name: "CONTACT", value: "Kari Nordmann <kari@example.test>" },
                { name: "PUBLIC_ORIGIN", value: PUBLIC_ORIGIN },
                { name: "RUST_LOG", value: "info" },
              ],
            },
          ],
        },
      },
    },
    status: {
      traffic: [
        { revisionName: "skill-trail-00001", percent: 100 },
        { revisionName: "skill-trail-00002", percent: 0, tag: "candidate" },
      ],
    },
    ...overrides,
  };
}

function job(overrides = {}) {
  return {
    metadata: { name: "skill-trail-migrate" },
    spec: {
      template: {
        spec: {
          taskCount: 1,
          parallelism: 1,
          template: {
            spec: {
              serviceAccountName: RUNTIME_SERVICE_ACCOUNT,
              maxRetries: 0,
              timeoutSeconds: 300,
              containers: [
                {
                  image: IMAGE,
                  command: ["/usr/local/bin/skill-trail"],
                  args: ["migrate"],
                  resources: { limits: { cpu: "1", memory: "512Mi" } },
                  env: [
                    {
                      name: "DATABASE_URL",
                      valueFrom: {
                        secretKeyRef: { name: "skill-trail-database-url", key: "latest" },
                      },
                    },
                  ],
                },
              ],
            },
          },
        },
      },
    },
  };
}

test("accepts the validated production service settings", () => {
  assert.deepEqual(serviceConfigErrors(service(), { image: IMAGE }), []);
});

test("refuses changed concurrency, limits, origin, secret or image", () => {
  const changed = service();
  changed.spec.template.spec.containerConcurrency = 100;
  changed.spec.template.metadata.annotations["autoscaling.knative.dev/maxScale"] = "5";
  changed.spec.template.spec.containers[0].resources.limits.memory = "1Gi";
  changed.spec.template.spec.containers[0].env.find((entry) => entry.name === "PUBLIC_ORIGIN").value =
    "https://example.test";
  changed.spec.template.spec.containers[0].env.find((entry) => entry.name === "DATABASE_URL").value =
    "postgres://secret@example.test/not-allowed";
  changed.spec.template.spec.containers[0].env.push({ name: "DEBUG", value: "1" });
  const errors = serviceConfigErrors(changed, { image: "sha256:wrong" }).join("\n");
  for (const text of [
    "container concurrency",
    "maxScale",
    "memory",
    "PUBLIC_ORIGIN value",
    "DATABASE_URL is not the expected",
    "environment names",
    "container image",
  ]) {
  assert.match(errors, new RegExp(text));
  }
});

function variable(service, name) {
  return service.spec.template.spec.containers[0].env.find((entry) => entry.name === name);
}

test("wants a contact that the app can read, and never shows it", () => {
  for (const value of [undefined, " ", "Kari kari@example.test", "<kari@example.test>", "Kari <kari>", "Kari <a@b.test> x"]) {
    const changed = service();
    variable(changed, "CONTACT").value = value;
    assert.deepEqual(serviceConfigErrors(changed), ["CONTACT does not have the expected form."]);
  }
  const fromSecret = service();
  variable(fromSecret, "CONTACT").valueFrom = { secretKeyRef: { name: "contact", key: "latest" } };
  assert.equal(serviceConfigErrors(fromSecret).length, 1);
});

test("wants the token for emails from its own secret, and never shows it", () => {
  const expected = ["MAIL_TOKEN is not the expected Secret Manager reference."];
  const wrongSecret = service();
  variable(wrongSecret, "MAIL_TOKEN").valueFrom.secretKeyRef.name = "skill-trail-database-url";
  assert.deepEqual(serviceConfigErrors(wrongSecret), expected);
  const inTheOpen = service();
  delete variable(inTheOpen, "MAIL_TOKEN").valueFrom;
  variable(inTheOpen, "MAIL_TOKEN").value = "made-up-token";
  assert.deepEqual(serviceConfigErrors(inTheOpen), expected);
});

test("only a rollback goes on without the contact and the token", () => {
  const without = service();
  const container = without.spec.template.spec.containers[0];
  container.env = container.env.filter(({ name }) => !["CONTACT", "MAIL_TOKEN"].includes(name));
  assert.match(serviceConfigErrors(without).join("\n"), /environment names/);
  assert.deepEqual(serviceConfigErrors(without, { isRollback: true }), []);
  assert.deepEqual(serviceConfigErrors(service(), { isRollback: true }), []);
  container.env.push({ name: "CONTACT", value: "Kari" }, { name: "DEBUG", value: "1" });
  assert.equal(serviceConfigErrors(without, { isRollback: true }).length, 2);
});

test("refuses an additional service container", () => {
  const changed = service();
  changed.spec.template.spec.containers.push({ image: IMAGE });
  assert.match(serviceConfigErrors(changed).join("\n"), /exactly one container/);
});

test("accepts a one-task, no-retry migration job with the database secret", () => {
  assert.deepEqual(jobConfigErrors(job(), { image: IMAGE }), []);
});

test("refuses migration retries, a wrong account, command or plaintext database URL", () => {
  const changed = job();
  changed.spec.template.spec.taskCount = 2;
  changed.spec.template.spec.template.spec.maxRetries = 3;
  changed.spec.template.spec.template.spec.serviceAccountName = "other@example.test";
  changed.spec.template.spec.template.spec.timeoutSeconds = "301";
  changed.spec.template.spec.template.spec.containers[0].args = ["accounts", "init"];
  changed.spec.template.spec.template.spec.containers[0].env[0].value = "postgres://secret";
  const errors = jobConfigErrors(changed).join("\n");
  for (const text of [
    "maximum retries",
    "task timeout",
    "task count",
    "migration service account",
    "migration arguments",
    "DATABASE_URL is not the expected",
  ]) {
    assert.match(errors, new RegExp(text));
  }
});

test("refuses an additional migration-job container", () => {
  const changed = job();
  changed.spec.template.spec.template.spec.containers.push({ image: IMAGE });
  assert.match(jobConfigErrors(changed).join("\n"), /exactly one container/);
});

test("accepts the API omitting a zero retry count but refuses a visible non-zero count", () => {
  const omitted = job();
  delete omitted.spec.template.spec.template.spec.maxRetries;
  assert.deepEqual(jobConfigErrors(omitted), []);
  const changed = job();
  changed.spec.template.spec.template.spec.maxRetries = "3";
  assert.match(jobConfigErrors(changed).join("\n"), /maximum retries/);
});

test("traffic is attributed to exactly one revision receiving all of it", () => {
  assert.equal(servingRevision(service().status.traffic), "skill-trail-00001");
  assert.equal(
    servingRevision([
      { revisionName: "skill-trail-00001", percent: 100 },
      { revisionName: "skill-trail-00002", tag: "candidate", url: "https://candidate.example" },
    ]),
    "skill-trail-00001",
  );
  assert.throws(
    () =>
      servingRevision([
        { revisionName: "old", percent: 50 },
        { revisionName: "new", percent: 50 },
      ]),
    /Exactly one revision/,
  );
});

function rollbackRevision(requestedImage, resolvedImageDigest = IMAGE) {
  return {
    spec: { containers: [{ image: requestedImage }] },
    status: {
      conditions: [{ type: "Ready", status: "True" }],
      imageDigest: resolvedImageDigest,
    },
  };
}

test("rollback accepts a tag-deployed revision by using its resolved immutable digest", () => {
  const revision = rollbackRevision(
    "europe-north1-docker.pkg.dev/skill-trail-prod/skill-trail/app:20261221-223303",
  );
  assert.equal(rollbackImageDigest(revision, "europe-north1-docker.pkg.dev/skill-trail-prod/skill-trail/app"), IMAGE);
});

test("rollback accepts an index-deployed revision whose resolved platform digest differs", () => {
  const index = `sha256:${"b".repeat(64)}`;
  assert.equal(
    rollbackImageDigest(
      rollbackRevision(`europe-north1-docker.pkg.dev/skill-trail-prod/skill-trail/app@${index}`),
      "europe-north1-docker.pkg.dev/skill-trail-prod/skill-trail/app",
    ),
    IMAGE,
  );
});

test("rollback refuses an unready target or a non-production or missing resolved digest", () => {
  const unready = rollbackRevision(IMAGE);
  unready.status.conditions[0].status = "False";
  assert.throws(() => rollbackImageDigest(unready, "europe-north1-docker.pkg.dev/skill-trail-prod/skill-trail/app"), /not Ready/);
  assert.throws(
    () => rollbackImageDigest(rollbackRevision(IMAGE, "other.example/repo@sha256:" + "a".repeat(64)), "europe-north1-docker.pkg.dev/skill-trail-prod/skill-trail/app"),
    /resolved production/,
  );
  assert.throws(
    () => rollbackImageDigest(rollbackRevision(IMAGE, ""), "europe-north1-docker.pkg.dev/skill-trail-prod/skill-trail/app"),
    /resolved production/,
  );
});
