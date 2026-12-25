# Security and trust boundaries

Tersyl 0.1 is experimental. Only run code, dependency manifests and build artifacts you trust. The compiler emits JavaScript and WebAssembly. Programs run in the Node process and can exhaust CPU, stack or memory. Network flags are convenience controls and do not provide process isolation.

Inspect `tersyl.lock` before installation. Dependencies may refer to local files or remote URLs. Verify remote pins independently, review code and keep secrets out of URLs. Installing downloads or copies source and performs checks. There are no package lifecycle scripts. A digest detects changes relative to the pin. It does not authenticate a publisher.

Use a separate process with OS resource limits and appropriate network isolation when evaluating generated programs. Local `serve` is for development. Do not use it to host sensitive data.

Report vulnerabilities privately to the repository maintainer using GitHub private vulnerability reporting when enabled. Exclude credentials and personal data from reports.
