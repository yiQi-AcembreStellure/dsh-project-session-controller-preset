# Security

Please do not open a public issue for a vulnerability that exposes credentials, allows unintended session creation or messaging, bypasses the risk gate, or otherwise creates a security impact. Use the repository's GitHub **Security > Report a vulnerability** private reporting flow instead.

Include the affected version, DSH version and profile type, reproduction steps with secrets and personal data removed, and the expected versus actual boundary behavior.

This project forwards model-generated text between sessions and can trigger extra model turns. Treat child output as untrusted data and review the privacy and cost limitations in the README before enabling it in a sensitive workspace.
