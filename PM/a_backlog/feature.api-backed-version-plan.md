# API-Backed Version Plan

Working branch: Pending assignment
Production deployment date: Pending deployment

Status: Needs scoping

## Purpose
Design a plan for a future API-backed version of this application.

## Notes

- Global data is more focused on shared recipes than on grocery lists; this may be an important consideration in the future design.

### Record IDs for shared stores
- In the local browser version, all records have locally generated IDs. This could cause confusion in a global database.
- Not all records need to be stored in the global store. Candidates for global information: Items, Categories, and Units of Measure.
- Proposed approach: records of these kinds could use an ID that is a hash of the key components of the record. For example, in the items store that might be a hash of the item name after converting all characters to lower case.

## Open Questions
- Which stores are global vs. local-only (beyond the candidates above)?
- What are the key components used for hashing in each shared store?
- How are collisions, renames, and merges of hashed-ID records handled?
