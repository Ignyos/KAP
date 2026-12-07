# What's New Promotion Workflow

Working branch: feature/whats-new-promotion
Production deployment date: Pending deployment

## Purpose
Make notice creation part of working-branch promotion and review notices before production release.

## Requirements
- Offer an optional notice when promoting a working branch to dev.
- Let the user enter a title and message, review the notice, and approve its commit on the working branch before the promotion conflict check and PR.
- Validate notice data and warn about invalid data or IDs that may be suppressed. Let the user decide whether to continue after committing.
- Review notices separately before production release, with an explicit decision to continue.
- Allow promotions and releases without a new notice. Keep release notes separate from banner content.

## Implementation and Validation
- Promotion offers a notice on the working branch, with a separate commit approval and warning override before the conflict check.
- Release reviews the notice file after release-note preparation. Validation warnings can be overridden after the release commit and before tagging or publishing.
- Focused notice, promotion, and release tests passed (19 tests). An earlier run of the related suites passed 49 of 50 tests; the existing PM Workflow choice-label mismatch failed.
- Published-ID comparisons cannot account for removed notices or individual browser dismissal histories.
- The two temporary test notices were removed on this working branch.
- No production release or deployment was performed.
