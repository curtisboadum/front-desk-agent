# Security

## Reporting

Report a security issue through a private security advisory on the repository host. Do not open a public issue for a vulnerability.

## Scope

The project runs locally. The design keeps conversation and appointment records in a local database. It ships no credentials, customer data or live transcripts.

## Handling data

- Keep secrets in environment variables, never in the repository.
- Use the simulated inbox and test calendar for development.
- Redact personal data from logs and evidence files.

## Supported versions

The main branch receives fixes.
