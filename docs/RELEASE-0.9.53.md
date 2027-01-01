# Combat Turn Indicator 0.9.53

## Changes

- Track detached scene snapshots by ID and invalidate them across scene generations.
- Serialize active marker writes and discard superseded requests.
- Recheck the active turn before clearing it after token deletion.
- Guard the turn card against a pending show request after closing.
- Extract marker aspect-ratio calculation into a testable module.

## Validation

- Unit tests: 18 passed.
- TypeScript check passed.
- Vite production build passed in a temporary directory.
- The user confirmed the Owlbear manual test checklist passed.

## Release notes

The existing HP renderer changes remain part of the working tree. Review their inclusion before publishing. The hosted manifest URL becomes available for this version after deployment.
