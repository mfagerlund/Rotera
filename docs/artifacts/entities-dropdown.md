# Entities dropdown in the top toolbar

![Open dropdown](entities-dropdown.png)

"Entities" sits next to File. Each row opens the same list as the bottom bar, and the counts update live. The rows come
from the registry in `src/components/entities/entity-kinds.tsx`, see [parity-report.md](parity-report.md).

Opening the menu refreshes the inferred coordinates behind "fully constrained", because editing a line does not.
Planes have no row, since the app does not show planes to the user.
