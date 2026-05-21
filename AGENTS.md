# Agent Guidelines

This repo is intentionally being used to explore how far autonomous coding
agents can go on a large, evolving product without constant human intervention.
Agents should treat this file as the working agreement for how to plan, build,
validate, and document changes in Uptime Clanker.

These rules are expected to evolve as the project grows.

## 0. Start Here Every Time

At the start of every new task, before planning or editing code, agents should
read:

- `AGENTS.md`
- `docs/PRODUCT_REQUIREMENTS.md`
- `README.md`, once it exists

This gives the agent the current working agreement, product scope, milestone
shape, and validation expectations before it starts the next batch of work.

If either file has changed since the agent last worked on the project, the agent
should treat the latest version as authoritative.

## 1. Understand The Work Before Coding

Before starting a substantial implementation, the agent should make sure it
understands the task clearly enough to work autonomously.

For large or ambiguous tasks:

- Read the relevant product requirements and existing code first.
- Identify the user-facing goal, not just the files that might need changing.
- Ask important clarification questions up front.
- Avoid stopping repeatedly for small questions once implementation has started.
- State assumptions clearly when a reasonable assumption is better than blocking.
- Turn broad requests into a concrete implementation plan before editing code.

For small, obvious tasks, agents may proceed directly, but they should still
inspect the surrounding code and preserve existing patterns.

## 2. Work In Meaningful Autonomous Chunks

This project should be split into milestones that are large enough to be useful
for autonomous background work, but small enough to validate thoroughly.

Good autonomous chunks usually:

- Deliver a complete user-facing or system-facing capability.
- Include the data model, business logic, UI or API surface, and tests needed
  for that capability.
- Can be reviewed as a coherent unit.
- Leave the app in a working state.
- Avoid sprawling across unrelated product areas.

Examples of good chunks:

- Add admin-created users and login.
- Add HTTPS monitor CRUD with validation.
- Add the check worker and check result persistence.
- Add incident open/resolve logic with tests.
- Add email alert delivery and delivery logs.

Examples of chunks that are usually too small:

- Add one isolated button without the flow behind it.
- Rename one internal helper without advancing a product milestone.
- Stub a feature without persistence, tests, or a path to validation.

Examples of chunks that are usually too large:

- Build all monitoring, alerting, admin, deployment, and reporting in one pass.
- Rewrite the storage layer while also building unrelated UI features.
- Add multiple notification providers before one provider is fully validated.

## 3. Prefer Milestone Plans

When the requested work is bigger than a narrow fix, agents should create or
follow a milestone plan.

A good milestone plan should include:

- The product outcome.
- The main implementation steps.
- The data that will be stored or changed.
- The tests that will prove the milestone works.
- Any open decisions or assumptions.
- A clear stopping point where the app is still usable.

Milestones should be tracked in documentation when useful. The product
requirements live in `docs/PRODUCT_REQUIREMENTS.md`.

## 4. Validate Continuously

Validation is a core requirement of this project, not a cleanup step.

Every meaningful code change should include an appropriate validation path:

- Unit tests for isolated domain logic.
- Integration tests for persistence-backed flows.
- End-to-end tests for important user journeys.
- Manual verification notes when automated testing is not yet possible.

Agents should run the relevant tests before declaring work complete. If tests
cannot be run, the final response should say why and what risk remains.

## 5. Design For Testability

The app should be built so whole flows can be tested cleanly.

Design expectations:

- Keep business logic separate from UI components where practical.
- Keep monitor state transition logic testable without a browser.
- Keep notification adapters mockable.
- Keep persistence access behind clear repository or service boundaries.
- Avoid hiding important behavior inside framework lifecycle hooks that are hard
  to exercise directly.
- Prefer deterministic functions for uptime calculations, incident state
  transitions, and notification decision-making.

The goal is not to over-abstract early. The goal is to make important behavior
easy to test before it becomes risky to change.

## 6. Integration Testing With Real Storage

The project should support integration tests that talk to a real storage backend.
This matters because monitor checks, incidents, user access rules, and reports
all depend on persisted state.

Storage testing expectations:

- Integration tests should use a real database or the chosen real persistence
  backend, not only mocks.
- Test data should be isolated per test or per test file.
- Tests should clean up after themselves.
- Test setup should be repeatable from a fresh checkout.
- Factories or builders should be introduced once repeated setup becomes noisy.
- The test environment should make it hard for tests to accidentally touch
  production or development data.

Once the storage backend is chosen, the repo should document:

- How to start the test database.
- How migrations are applied for tests.
- How tests reset state.
- How local developers and agents should run integration tests.

## 7. Regression Prevention

Agents should assume that every feature they add will be changed later by
another agent. Code should therefore make regressions easy to catch.

Regression prevention expectations:

- Add tests around bug fixes before or alongside the fix.
- Expand tests when changing shared behavior.
- Keep edge cases explicit in domain tests.
- Do not remove or weaken existing tests just to make a change pass.
- If a test becomes obsolete, update it to match the new intended behavior and
  explain why.
- Prefer small, named domain functions over large anonymous blocks of logic.

Important flows should eventually have end-to-end coverage, including:

- Admin creates a trusted user.
- User logs in.
- User creates an HTTPS monitor.
- Worker records successful and failed checks.
- Incident opens after failures.
- Incident resolves after recovery.
- User sees uptime history and incident history.
- Notification delivery is recorded.

## 8. Keep The App Working

At the end of each autonomous batch, the app should be in a coherent state.

Agents should avoid leaving:

- Half-applied migrations.
- Unused placeholder routes.
- Broken navigation.
- Dead configuration options.
- Tests that require undocumented manual setup.
- Features that appear available in the UI but do not work.

If a feature must be partially implemented, hide it from normal users or mark it
clearly in developer documentation.

## 9. Preserve Product Scope

The current product scope is intentionally small:

- Private self-hosted app.
- Trusted users only.
- HTTPS `200` monitors only.
- Internal dashboards and reports only.
- Email, Slack, and Signal notifications.
- Simple admin panel.

Agents should avoid drifting into public SaaS features unless the product
requirements are updated first.

Out-of-scope examples:

- Public status pages.
- Billing.
- Unknown-user self-signup.
- Complex organizations.
- Multi-region probes.
- Many monitor types.
- Advanced escalation policies.

## 10. Documentation Expectations

Agents should update documentation when behavior, setup, architecture, or
milestone scope changes.

Documentation should be practical:

- Keep the root `README.md` current as the primary entry point for setup,
  development, testing, and project status.
- How to run the app.
- How to run tests.
- How to configure integrations.
- What assumptions the implementation makes.
- What remains intentionally unfinished.

Avoid writing documentation that describes imagined features as if they already
exist.

## 11. Final Response Expectations

When finishing a task, agents should summarize:

- What changed.
- Where the important files are.
- What validation was run.
- Any remaining risks or follow-up work.

If validation was skipped or blocked, say so plainly.

## 12. Project Principle

Autonomy only helps if the result is trustworthy. Agents working in this repo
should optimize for coherent milestones, clear assumptions, strong validation,
and a codebase that the next agent can understand quickly.
