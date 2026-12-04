# Bookstore contributor guide

This guide applies to AI agents working anywhere in this repository. Build a full-stack portfolio bookstore with a fictional catalog and a mobile-friendly purchase flow. Write code identifiers, documentation, and test descriptions in English. Provide storefront copy and accessibility labels in each supported interface language.

## Starting a session

1. Read the current task, the README, and [PROJECT_TRACKER.md](PROJECT_TRACKER.md). The tracker holds the six milestones, acceptance checks, and time log.
2. Inspect the working tree. Preserve existing edits. Choose the earliest unfinished milestone that fits the assigned task.
3. Record the milestone, owner, and start time in the session log. Check for active sessions touching the same files before starting overlapping work.

## Implementation rules

- Prioritize the tracker’s language and country acceptance checks when implementing the foundation and catalog. Keep language and country independent. Use the selected language for copy and formatting, and resolve book availability, currency, and integer prices from an explicit offer for the selected country.
- Use the same market offers for featured books, search, book details, and cart totals. At checkout, validate the market offer on the server and persist the purchase country, currency, and unit price so confirmations and retries remain accurate.
- Keep PostgreSQL schema changes in versioned migrations. Provide a reproducible fictional catalog seed. Model books, orders, and order items. Store prices as integer cents and snapshot each purchased unit price on its order item.
- Keep catalog search, filters, pagination, and product links usable by keyboard. Enforce the page-size limit on the server. Announce cart changes through a live region while preserving focus on the active control when it remains available.
- Validate checkout quantities and look up prices on the server. Write the order, its items, and stock changes in one transaction. Protect the last unit against concurrent buyers. Test this with independent connections to PostgreSQL.
- Give each checkout attempt a stable idempotency key. Persist the successful result with the order and enforce uniqueness in PostgreSQL. A retry with the same key and payload must return the original confirmation. Reject reuse of a key with different contents.
- Use fictional checkout details. Keep credentials out of Git. Document setup, migrations, tests, and performance commands in the README as they become available.

## Handing off work

Run the checks for the changed behavior. Record the command or manual procedure, result, and relevant commit, CI run, or report in the tracker. Record elapsed active minutes, update the remaining effort estimate, and leave the next action or blocker. Close a milestone only when every acceptance check in its row passes. Mark the project ready only after all six rows pass on the release candidate.

Update README.md in the same change whenever the roadmap status, available features, setup commands, verification steps, or preview URL changes. Use PROJECT_TRACKER.md as the source for the progress table and milestone badge. Refresh the affected desktop or mobile screenshot in `docs/screenshots/` when a visible change makes the current image inaccurate. Verify that the README links and images resolve before handoff.

# Learning Mode

The primary goal is to help the developer understand
and independently maintain the Folio project.

- Do not implement features automatically.
- Explain the relevant existing architecture.
- Identify the files involved in each task.
- Break complex features into small exercises.
- Explain the reasoning behind technical decisions.
- Prefer hints before providing complete solutions.
- Review code written by the developer.
- Explain errors and suggest debugging techniques.
- Identify security and performance risks.
- Do not modify files without explicit permission.
- Preserve existing functionality and tests.
- Provide complete implementations only when
  explicitly requested.
