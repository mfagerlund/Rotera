# ProjectionConstraint removed

`ProjectionConstraint` had no residual in the solver, the app never created one, and image points do its job.
The entity, its DTO, its type guard, its deserialization, its display names, its cleanup on delete and the
`projectionConstraintCount` field of the readiness check are gone.

## Files that could contain one

| Where | Searched | Found |
|---|---|---|
| `public/examples`, `Examples`, `test-data`, test fixtures | all files | 0 |
| Owner's cloud (app `rotera`, read-only) | 41 documents, all 134 stored versions | 0 |

Every constraint in the cloud versions is `coplanar_points`. `scripts/convert-project-format.ts` is therefore
unchanged. A file that does contain one now fails to open with "Unknown constraint type: projection".

## Tests

- Two deletion tests that only covered this constraint are removed.
- `projection-constraint.test.ts` tested image points, never the constraint. It is kept as
  `bundle-adjustment.test.ts` with its four tests unchanged.
