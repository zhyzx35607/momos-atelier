import argparse
import hashlib
import itertools
import json
import os
from pathlib import Path
import platform
import subprocess
import sys
from datetime import datetime, timezone

import yaml


root = Path(__file__).resolve().parents[3]
evidence = Path(__file__).resolve().parent
workflow_path = root / ".github/workflows/ci.yml"
workflow_bytes = workflow_path.read_bytes()
workflow = yaml.safe_load(workflow_bytes)
workflow_hash = hashlib.sha256(workflow_bytes).hexdigest()
manifest_path = evidence / "workflow-results.json"
parser = argparse.ArgumentParser()
parser.add_argument("--resume", action="store_true")
arguments = parser.parse_args()


def timestamp():
    return datetime.now(timezone.utc).isoformat(timespec="milliseconds")


def output(command):
    return subprocess.check_output(command, cwd=root, text=True).strip()


if arguments.resume and manifest_path.exists():
    manifest = json.loads(manifest_path.read_text())
    if manifest["workflowSha256"] != workflow_hash:
        raise SystemExit("Workflow changed; refusing to reuse earlier results")
else:
    if manifest_path.exists():
        raise SystemExit("Evidence exists; use --resume to retain all attempts")
    manifest = {
        "sourceCommit": output(["git", "rev-parse", "HEAD"]),
        "workflow": str(workflow_path.relative_to(root)),
        "workflowSha256": workflow_hash,
        "startedAt": timestamp(),
        "environment": {
            "node": output(["node", "--version"]),
            "npm": output(["npm", "--version"]),
            "platform": platform.platform(),
            "CI": "true",
            "NPM_CONFIG_INCLUDE": "optional",
            "NPM_CONFIG_CACHE": ".tmp/review-npm-cache",
        },
        "scope": "Local shell steps only; GitHub Actions and Pages deployment are not executed",
        "steps": [],
        "jobResults": {},
    }


def save():
    manifest_path.write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n")


def resolve_expression(value, matrix):
    resolved = value.replace("${{ runner.temp }}", str(root / ".tmp/review-ci-artifacts"))
    for name, setting in matrix.items():
        resolved = resolved.replace("${{ matrix." + name + " }}", str(setting))
    for dependency, status in manifest["jobResults"].items():
        resolved = resolved.replace("${{ needs." + dependency + ".result }}", status)
    if "${{" in resolved:
        raise SystemExit("Unresolved workflow expression: " + resolved)
    return resolved


base_environment = os.environ.copy()
base_environment.update({
    "CI": "true",
    "NPM_CONFIG_INCLUDE": "optional",
    "NPM_CONFIG_CACHE": str(root / ".tmp/review-npm-cache"),
})
(evidence / "ci-logs").mkdir(parents=True, exist_ok=True)
save()

for job_name, job in workflow["jobs"].items():
    matrix_values = job.get("strategy", {}).get("matrix", {})
    matrices = [dict(zip(matrix_values, values)) for values in itertools.product(*matrix_values.values())]
    for matrix in matrices:
        suffix = "-" + "-".join(str(value) for value in matrix.values()) if matrix else ""
        job_instance = job_name + suffix
        for step_number, step in enumerate(job["steps"], 1):
            if "run" not in step:
                continue
            identifier = f"{job_instance}/{step_number}"
            command = resolve_expression(step["run"], matrix)
            prior = [entry for entry in manifest["steps"] if entry["id"] == identifier]
            if prior and prior[-1]["exitCode"] == 0:
                if prior[-1]["command"] != command:
                    raise SystemExit("Command changed: " + identifier)
                print("REUSE passed " + identifier, flush=True)
                continue
            environment = base_environment.copy()
            step_environment = {
                name: resolve_expression(str(value), matrix)
                for name, value in step.get("env", {}).items()
            }
            environment.update(step_environment)
            attempt = len(prior) + 1
            log_path = evidence / "ci-logs" / f"{job_instance}-{step_number:02d}-attempt-{attempt}.txt"
            entry = {
                "id": identifier,
                "job": job_name,
                "matrix": matrix,
                "attempt": attempt,
                "command": command,
                "env": {
                    name: value.replace(str(root) + "/", "")
                    for name, value in step_environment.items()
                },
                "runtimeEnv": {
                    name: environment[name]
                    for name in ["NODE_OPTIONS", "PLAYWRIGHT_BROWSERS_PATH", "CHROMIUM_PATH", "PLAYWRIGHT_TEST_PORT"]
                    if name in environment
                },
                "log": str(log_path.relative_to(evidence)),
                "startedAt": timestamp(),
                "exitCode": None,
            }
            manifest["steps"].append(entry)
            save()
            print(f"\nRUN {identifier} attempt {attempt}\n{command}", flush=True)
            with log_path.open("wb") as log:
                process = subprocess.Popen(
                    ["bash", "--noprofile", "--norc", "-e", "-o", "pipefail", "-c", command],
                    cwd=root, env=environment, stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
                )
                for chunk in iter(process.stdout.read1, b""):
                    log.write(chunk)
                    log.flush()
                    sys.stdout.buffer.write(chunk)
                    sys.stdout.buffer.flush()
                entry["exitCode"] = process.wait()
            entry["completedAt"] = timestamp()
            entry["logSha256"] = hashlib.sha256(log_path.read_bytes()).hexdigest()
            save()
            print(f"EXIT {entry['exitCode']} {identifier}", flush=True)
            if entry["exitCode"] != 0:
                manifest["jobResults"][job_name] = "failure"
                save()
                raise SystemExit(entry["exitCode"])
    manifest["jobResults"][job_name] = "success"
    save()

manifest["completedAt"] = timestamp()
manifest["status"] = "passed"
save()
print("PASS all workflow shell commands", flush=True)
