# Non-Recipe List Item Improvements Requirements

Working branch: feature/non-recipe-list-item-improvements
Production deployment date: Pending deployment

## Purpose
Capture the initial scope for improving non-recipe list items. Details remain open for discussion.

## Confirmed Current State
- Pantry item editing uses an Edit Item modal with name, category, and notes fields.
- Recipe ingredient editing supports editing a unit of measure.

## Confirmed Goals
- Make editing items in pantry and grocery lists similar to editing a recipe item, including editing the unit of measure in the same way.
- Match recipe item quantity editing, including fractional quantities.
- Existing quantity increment/decrement controls must preserve fractional quantities.
- Add a dollar value at the item level and allow it to be edited in the item edit screen.
- The item's current price is shared across lists.
- The item edit menu includes a separate price section with a way to view price history.
- Price history expands within the item editor.
- Price is optional; existing items without a price remain supported.
- The price editing flow makes clear that changing the price affects the item across lists.
- Use one Save button for the item editor. If a price-change confirmation is declined, return to the editor.
- Adding a pantry, grocery, or recipe item begins with item search or new-item entry, then opens the same item editor.
- Selecting an existing item loads its shared price and history; a new item starts without price history.
- Recipe ingredient entry includes the recipe-specific Optional control.

## Price Requirements
- Store price history separately so it can be viewed.
- Record the dollar value together with the quantity and unit of measure it applies to.
- Record when the price or its quantity/unit basis changes; ordinary item edits do not create price history entries.
- Confirm when setting or changing the price or its quantity/unit basis, but not when they are unchanged.
- The price-change confirmation explains that the price is shared across lists.
- Accept nonnegative dollar amounts with up to two decimal places and require a positive price-basis quantity when a price is entered.
- Clearing the current price retains its history and records when the price was cleared.
- Include price history in import/export.
- Imported items without a price default to `null`; prices are not required.
- When merging an import containing price history, warn that the price history will not be imported. Replace imports restore price history.

## Open Questions
- What other recipe item editing behavior should the pantry and grocery item editors match?

## Out of Scope for Now
- Additional currency functionality.
- Displaying an estimated price in the item editor.
- Price calculations and estimated totals for recipes and grocery lists; see [Price Calculation Requirements](../../requirements/price-calculation-requirements.md).
- Changes to import merging, including merging price histories; see [Price History Import Merge Requirements](../../requirements/price-history-import-merge-requirements.md).

## Implementation Approach
1. Design the pantry and grocery item editors using the recipe quantity and unit controls. Add a separate price section with expandable history and one Save button.
2. Add shared price history, including dated price changes and clearing events. Keep price optional and save the item and price change together after confirmation.
3. Update quantity handling and import/export while preserving existing items and fractional quantities.
4. Validate both list types, confirmation cancellation, price history, older imports, and database upgrades.
5. Use search followed by the shared editor for pantry, grocery, and recipe additions, with the Optional control for recipes.

The database upgrade must account for devices that previously reached version 10. Import/export shares logic with import merging, which remains out of scope and needs care to avoid unintended changes.

## Current Implementation
- Pantry and grocery item editors use the shared editor.
- Pantry, grocery, and recipe additions use search followed by the shared editor; recipe additions include the Optional control.
- Price history is stored separately, with dollar amounts stored in cents. Database version 11 upgrades databases through version 10.
- Replace imports restore price history; merge imports warn that it will be skipped.

## Initial UI Sketch (For Discussion)
```text
Edit Item

Item name        [ Eggs                 ]
Quantity         [ 2        ] [ dozen  ]
Category         [                      ]
Notes            [                      ]

Price
Price            [ $4.45    ] per [ 1 ] [ dozen ]
> Price history

                         [ Cancel ] [ Save ]
```

The list quantity and price-basis quantity are separate. The layout and wording above are proposed, not final.
