# Release v2026-12-07-20-42

## Overview
This release improves item editing and price tracking across pantry, grocery, and recipe workflows, and adds in-app feature announcements.

## New Features
- **Shared Item Prices**: Adds optional prices and expandable price history to the item editor, with confirmation before changing a price shared across lists.
- **What's New Banner**: Shows returning visitors the latest pending feature announcement in a dismissible banner.

## Improvements
- **Item Editing**: Adds quantity and unit editing for pantry and grocery items, including fractions.
- **Adding Items**: Uses item search followed by a consistent editor for pantry, grocery, and recipe additions.
- **Price History Backup**: Includes price history in exports and restores it with replace imports; merge imports warn that price history will be skipped.
- **Project Management Workflow**: Adds guided task management, review, promotion, and release actions, including a Release candidate status and notice review.

## Bug Fixes
- **Fractional Quantities**: Preserves fractional quantities when adjusting pantry and grocery items or adding pantry items to a grocery list.

## Installation
Open https://kap.ignyos.com in a web browser.

## Requirements
- A modern browser with JavaScript and IndexedDB support.

## Documentation
- Release history: https://github.com/Ignyos/KAP/releases
- Project management and release workflow: `PM/README.md`.
