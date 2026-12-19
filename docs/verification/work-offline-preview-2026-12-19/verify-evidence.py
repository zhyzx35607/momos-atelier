from datetime import datetime
import hashlib
import itertools
import json
from pathlib import Path
import re
import subprocess

from PIL import Image
import yaml


evidence = Path(__file__).resolve().parent
root = evidence.parents[2]
source_commit = "e8e9c85f0b8a03ac3874648c54ec97bc30d9fc66"
parent_commit = "e80e9547c7776c2b78ae0689b4e6596666c88a5e"
manifest = json.loads((evidence / "workflow-results.json").read_text())
workflow_path = root / ".github/workflows/ci.yml"
workflow = yaml.safe_load(workflow_path.read_bytes())


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def resolve(value, matrix):
    resolved = value.replace("${{ runner.temp }}", ".tmp/review-ci-artifacts")
    for name, setting in matrix.items():
        resolved = resolved.replace("${{ matrix." + name + " }}", str(setting))
    for dependency, status in manifest["jobResults"].items():
        resolved = resolved.replace("${{ needs." + dependency + ".result }}", status)
    assert "${{" not in resolved
    return resolved


assert manifest["sourceCommit"] == source_commit
assert manifest["status"] == "passed"
assert manifest["workflowSha256"] == digest(workflow_path)
assert set(manifest["jobResults"]) == set(workflow["jobs"])
assert set(manifest["jobResults"].values()) == {"success"}
expected_steps = {}
for job_name, job in workflow["jobs"].items():
    matrix_values = job.get("strategy", {}).get("matrix", {})
    for values in itertools.product(*matrix_values.values()):
        matrix = dict(zip(matrix_values, values))
        suffix = "-" + "-".join(str(value) for value in values) if values else ""
        for step_number, step in enumerate(job["steps"], 1):
            if "run" not in step:
                continue
            identifier = f"{job_name}{suffix}/{step_number}"
            expected_steps[identifier] = {
                "command": resolve(step["run"], matrix),
                "env": {name: resolve(str(value), matrix) for name, value in step.get("env", {}).items()},
            }
latest = {}
for entry in manifest["steps"]:
    assert entry["logSha256"] == digest(evidence / entry["log"]), entry["id"]
    assert entry["command"] == expected_steps[entry["id"]]["command"], entry["id"]
    assert entry["env"] == expected_steps[entry["id"]]["env"], entry["id"]
    latest[entry["id"]] = entry
assert len(latest) == len(expected_steps) == 64
assert set(latest) == set(expected_steps)
assert all(entry["exitCode"] == 0 for entry in latest.values())
print(f"PASS exact workflow coverage: {len(latest)} shell steps, {len(manifest['steps'])} attempts, 11 successful jobs")
print("PASS every retained attempt log matches its recorded SHA-256")

patch = evidence / "implementation.patch"
expected_patch = subprocess.check_output([
    "git", "diff", "--binary", "--full-index", "--no-ext-diff", parent_commit, source_commit,
], cwd=root)
assert patch.read_bytes() == expected_patch
subprocess.run([
    "git", "diff", "--exit-code", source_commit, "--",
    ".github/workflows", "package.json", "package-lock.json", "src", "scripts", "e2e",
], cwd=root, check=True)
print(f"PASS full implementation patch: {digest(patch)}")
print("PASS product, workflows, dependencies and tests remain identical to the implementation commit")

unit_log = (evidence / latest["quality/6"]["log"]).read_text()
assert re.search(r"Test Files\s+37 passed", unit_log)
assert re.search(r"Tests\s+362 passed", unit_log)
end_to_end_passed = 0
end_to_end_skipped = 0
for shard in range(1, 7):
    text = (evidence / latest[f"end-to-end-{shard}/5"]["log"]).read_text()
    passed = re.findall(r"(\d+) passed", text)
    skipped = re.findall(r"(\d+) skipped", text)
    assert passed
    end_to_end_passed += int(passed[-1])
    end_to_end_skipped += int(skipped[-1]) if skipped else 0
print(f"PASS tests: 37 unit files / 362 tests; E2E {end_to_end_passed} passed / {end_to_end_skipped} skipped")

browser = evidence / "browser"
result = json.loads((browser / "result.json").read_text())
events = [json.loads(line) for line in (browser / "events.jsonl").read_text().splitlines()]
browser_step = latest["gallery-export-smokes/7"]
times = [browser_step["startedAt"], result["startedAt"], result["completedAt"], browser_step["completedAt"]]
assert sorted(datetime.fromisoformat(value.replace("Z", "+00:00")) for value in times) == [
    datetime.fromisoformat(value.replace("Z", "+00:00")) for value in times
]
expected_checks = [
    "start-authoring-app",
    "create-and-save-chinese-artwork",
    "download-saved-work-through-details",
    "saved-work-and-original-remain-unchanged",
    "download-local-image-through-details",
    "stop-authoring-app-before-offline-open",
    "saved-work-renders-in-fresh-offline-context",
    "local-image-renders-in-fresh-offline-context",
    "browser-and-download-events-are-clean",
]
assert result["status"] == "passed"
assert result["checks"] == [{"name": name, "status": "passed"} for name in expected_checks]
console = (browser / "ci-console.log").read_bytes()
assert console == (evidence / latest["gallery-export-smokes/7"]["log"]).read_bytes()
assert console.decode().splitlines() == [f"PASS {name}" for name in expected_checks] + ["PASS work-offline-preview"]
assert [event["phase"] for event in events if event["event"] == "check-started"] == expected_checks
assert [event["phase"] for event in events if event["event"] == "check-completed"] == expected_checks
assert all(event.get("status") != "failed" for event in events)
assert [event["step"] for event in events if event["event"] == "ui-step"] == [
    "app-ready", "browser-launched", "home-loaded", "gallery-opened",
]
exit_position = next(index for index, event in enumerate(events) if event["event"] == "service-exit")
assert events[exit_position]["status"] == "completed"
offline_requests = [(index, event) for index, event in enumerate(events) if event["event"] == "offline-request"]
offline_documents = [event for _, event in offline_requests if event["type"] == "document"]
assert len(offline_documents) == 2
assert [event["context"] for event in offline_documents] == ["offline-preview", "offline-local-image"]
assert all(index > exit_position for index, event in offline_requests)
assert events[-1]["event"] == "script-completed" and events[-1]["status"] == "passed"
assert any(event["event"] == "temporary-files-removed" and event["status"] == "passed" for event in events)
for name in ["consoleErrors", "pageErrors", "failedRequests", "httpErrors", "offlineSeparateRequests"]:
    assert result["counts"][name] == 0
for name in ["downloadEvents", "downloadedFiles", "offlineDocumentRequests"]:
    assert result["counts"][name] == 2
assert result["counts"]["exclusionChecks"] == 16
print("PASS browser: 9 checks; stdout is byte-identical to the workflow step log")
print("PASS authoring service exited before both fresh offline file requests; 2 downloads; 0 errors / extra resource requests")

screenshots = ["saved-work.png", "original-after-export.png", "local-image.png", "offline-preview.png", "offline-local-image.png"]
assert result["screenshots"] == screenshots
for filename in screenshots:
    with Image.open(browser / filename) as image:
        image.load()
        assert image.format == "PNG"
        assert image.width > 0 and image.height > 0
        assert not image.info, (filename, image.info.keys())
        print(f"PASS screenshot decode / empty metadata: {filename} {image.width}x{image.height}")

private_probes = [
    "SMOKE_PRIVATE_CONFIG_MUST_STAY_IN_BROWSER",
    "SMOKE_SESSION_CREDENTIAL_MUST_STAY_IN_BROWSER",
    "work-copy-unrelated-private-sentinel",
    "SMOKE_UNRELATED_WORK_MUST_STAY_IN_BROWSER",
    "smoke-private-config", "smoke-session-credential",
    "momo-work-duplicates-v1", "momo-work-originals-v1",
]
browser_files = sorted(path for path in browser.rglob("*") if path.is_file())
assert {path.name for path in browser_files} == set(screenshots + ["ci-console.log", "events.jsonl", "result.json"])
for path in browser_files:
    content = path.read_bytes()
    assert all(probe.encode() not in content for probe in private_probes), path.name
print(f"PASS desensitization: 8 private probes absent from raw bytes of all {len(browser_files)} browser artifacts")
print("PASS evidence integrity")
