# Price History Import Merge

Working branch: Pending assignment
Production deployment date: Pending deployment

## Purpose
Define how import merging should handle item prices and price history in a future task.

## Current State
- Merge imports warn that price history will not be imported; replace imports restore price history.

## Open Questions
- How should price history records be merged?
- How should the current price, including a cleared price, be determined after a merge?
- How should imports without price information affect existing prices?
