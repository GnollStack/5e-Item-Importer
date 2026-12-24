# Explicit Item YAML schema 7 and field coverage

Schema 7 adds the properties earlier templates could not express: `FOOD_PROPERTIES.Hydrating` and `Nutritious` on consumables (dnd5e 6.1 food properties) and `PROPERTIES.Unidentified Contents` on containers. Export also changed in two ways: a blank stored Uses Max (the normal state of an Item without limited uses) exports as `Uses Max: 0` instead of stopping the export, and a stored property without a named field leaves through `CUSTOM_PROPERTIES.Registered` instead of being dropped. Schema 6 added feature advancement (`FEAT.ADVANCEMENT`: ability score improvements, granted items, item choices, item changes, scale values and traits), container contents (`CONTAINER.CONTENTS` and `INVENTORY.Container`), and companion-free document references that resolve by UUID, name or identifier or through drag-and-drop before import. Schema 5 added the `FEAT` root for dnd5e Features (class features, feats, monster traits, species traits, background features) and the combat recovery periods `initiative`, `turnStart`, `turnEnd` and `turn`. Schema 4 added reviewed typed automation storage and recipe authoring; see [Automation storage in schema 4](automation-schema-4.md), which is a separate contract and is unchanged. Earlier supported YAML remains readable.

Item exports now use `SCHEMA_VERSION: 7`. Versions 0 (including a missing version), 1, 2, 3, 4, 5 and 6 are accepted and handled in memory (5 to 6 and 6 to 7 need no migration); saved worlds are not migrated. Legacy Activity/Effect descriptor payloads 1, 2, 3, 4 and 5 remain readable alongside version 6 (which adds an enchantment effect's own rider lists and the antimagic area behavior, both dnd5e 6.1). The active companion must advertise schema 6 for both strict Activity and Effect support before attachment import, builder, or full-export UI integration is enabled. Older or unknown companion contracts block the complete attachment batch with an update message; core Item operations remain available. The separate feature-envelope version remains 2.

The eight supported roots are WEAPON, EQUIPMENT, CONSUMABLE, TOOL, LOOT, CONTAINER, SPELL and FEAT. Core import/export works without Activity Importer. Existing attachment, MIDI-QOL and DAE integration behavior is retained.

### Feature (FEAT) root

`FEAT` maps dnd5e `FeatData`: `ITEM.Feature Type` / `Feature Subtype` (`system.type`), `ITEM.Requirements`, `PREREQUISITES` (level, item identifiers, repeatable), `PROPERTIES.Magical` / `Passive Trait` (`mgc` / `trait`), `ENCHANTMENT` limits, `VEHICLE_PROPERTIES.Cover` / `Crewed`, shared `USAGE` / `RECOVERY`, descriptions and source. Like Spells, Features have no physical or identifiable fields: `ITEM.Rarities`, `INVENTORY`, `COST_AND_WEIGHT`, `UNIDENTIFIED_DESCRIPTION` and `ATTUNEMENT` are reported as unsupported FeatData sections and ignored. Unknown feature types and subtypes are stored with a warning because dnd5e stores them as-is. `ADVANCEMENT` authors the six feat-valid advancement types (`ABILITY_SCORE_IMPROVEMENT`, `GRANT_ITEMS`, `CHOOSE_ITEMS`, `MODIFY_ITEMS`, `SCALE_VALUE`, `TRAIT`) as a list of one-root entries stored under `system.advancement`; referenced Items and effects are matched by UUID, name or identifier and must resolve before import (see the Advancement rows below). Features accept activities and passive effects through the companion.

### Native fields retained from schema 3 and 4

Physical Items use `ITEM.Rarities: [rare]` for `system.rarities`. Omitted rarity defaults to common; `Rarities: []` is explicitly mundane. Legacy `ITEM.Rarity` remains accepted, but populated canonical and legacy values must agree. Spell and Feature Items do not have physical rarities.

`DAMAGE.DAMAGE_DATA.Modifiers` and `VERSATILE_DAMAGE.DAMAGE_DATA.Modifiers` preserve dice modifier lists. Spells add nullable `DURATION.Expiry`. The seven earlier Item roots gain only `INVENTORY.Container` (and `CONTENTS` on containers) in schema 6; other native Item types and the class-only advancement types remain catalog-only. Companion activity/effect fields use descriptor schema 6; the generic feature envelope remains version 2. Paired full export preserves a shared local effect as one Item-level `effects` definition and per-Activity `Effect ID` references, including distinct APPLICATION settings. External `Effect UUID` references remain external: an activity that applies another document's effect (for example a `dnd5e.effects` compendium entry) exports that reference and no embedded effect. Older/custom serializers without reference support fail instead of duplicating shared effects.

## Value rules

The verification targets are D&D5e **6.0.6**, **6.1.0** and **6.1.1** on Foundry **14.370**, and D&D5e **6.1.2** on Foundry **14.371**. No stored field of the eight supported Item types differs between these system versions; dnd5e 6.1 adds the food properties and the `lineage` species feature subtype as new values. Installed `dnd5e-compiled.mjs` and its source map, its shared field classes, and `templates/items/details/`, `templates/activity/`, and effect forms are the reference. This is a fixed field contract, not a general document-path import API.

Missing keys use the existing parser/native defaults. Within the mapped fields, preserve explicit false, zero, empty collections and native nullable values according to each field's parser contract. Use YAML `null` only where nullable storage is supported; `n/a` is an empty/default compatibility marker, not a universal replacement for false, zero, null, or an empty list. An inactive native setting does not enable its controlling checkbox. Formula fields remain strings and are validated through the existing Foundry model validation path. Numeric fields accept exact finite numbers; integer fields reject fractions and expressions. Native units use their stored keys, not translated display labels.

### Formula and conditional-field limits

| Field family | Current accepted YAML values and conditions |
|---|---|
| `USAGE.Uses Spent` | Nonnegative integer already consumed. Must not exceed a literal maximum. |
| `USAGE.Uses Max` | Nonnegative integer or quoted deterministic formula such as `"1 + @prof"`. A formula is one line, at most 200 characters, contains an `@` reference or arithmetic syntax, and contains no dice terms or semicolons. Bare decimal maximum values are rejected. Native formula storage does not mean every formula is accepted by this parser. |
| `RECOVERY[]` | Imported only with a positive literal Uses Max or a formula maximum. `Type: formula` requires Formula; `Period: recharge` requires a threshold from 2 through 6. Periods are `lr`, `sr`, `day`, `dawn`, `dusk`, `recharge`, `initiative`, `turnStart`, `turnEnd` and `turn`, matched case-insensitively and stored with their dnd5e spelling. Supplied recovery formulas remain with recoverAll/loseAll. Empty recovery is `[]`. |
| `PREREQUISITES.Items` | List of `identifier` or `type:identifier` strings for dnd5e `IdentifierField` with `allowType`. Quote `"type:identifier"` entries; an unquoted entry that YAML normalization turns into a one-key mapping is folded back into one identifier. Malformed entries are errors. |
| Magic Bonus | Deterministic formula or number; no dice. Canonical `ATTUNEMENT.Magic Bonus` applies to Weapon, Equipment and every Consumable subtype. A stored bonus does not enable explicitly false Magical. |
| Tool Bonus | Finite number or formula, including dice; single line, at most 200 characters, no semicolons. Keep the full expression instead of reducing it to an integer. |
| Spell range, duration, target count, area count/dimensions | Formula strings, including constants and `@` expressions, preserved even when units, target type or shape hide the controls. Activation Value remains an integer. |
| Weapon range/reach, physical price/weight, container weight/volume capacity, material cost/supply | Exact nonnegative decimals where supported. Weapon range/reach and container capacities may be null; material cost/supply use nonnegative numbers. `PROPERTIES.Reach` is a boolean, separate from numeric `RANGE.Reach`. |
| Siege/vehicle speed, crew capacity, HP; armor/dexterity/strength | Integer controls, with null permitted only where the native field allows it. Cover additionally accepts a decimal from 0 through 1. Equipment Armor Class and Vehicle Armor Class address one native field; populated non-null values must agree. |
| Inactive native controls | Keep supplied ammunition selections, versatile/custom/scaling damage, armor/siege/vehicle values, spell materials, and range/target settings without changing their controlling toggles. |
| Importer metadata and contextual aliases | `Attunement By` is metadata and is ignored when Attunement is none. Consumable subtype aliases address one shared value; they are not independent inactive controls. `Reload Amount` remains warning-producing metadata with no native automation. |

For ammo, the current parser still requires `AMMUNITION_PROPERTIES.Ammunition Type`; for poison it requires `POISON_PROPERTIES.Poison Type`. These contextual labels must agree with canonical `ITEM.Consumable Subtype`. Ammo aliases map bolt -> crossbowBolt, needle -> blowgunNeedle, bullet -> firearmBullet, slingbullet -> slingBullet and energycell -> energyCell; arrow and poison IDs are unchanged. Omit inactive subtype aliases. The old `AMMUNITION_PROPERTIES.Magic Bonus` is accepted for ammo compatibility; do not populate it alongside canonical `ATTUNEMENT.Magic Bonus`.

### Explicit damage

Use `DAMAGE_DATA` at each damage/healing location listed below. The mapping stores both structured dice and a custom formula, including a custom formula whose toggle is false.

| YAML key | Native path within a damage value | Type / omitted default |
|---|---|---|
| Dice Count | `number` | Nullable non-negative integer; null |
| Die Denomination | `denomination` | Nullable non-negative integer; null |
| Bonus | `bonus` | Formula string; empty |
| Damage Types | `types` | List of registered damage/healing IDs; empty list |
| Modifiers | `modifiers` | List of dice modifier strings; empty list |
| Custom Enabled | `custom.enabled` | Boolean; false |
| Custom Formula | `custom.formula` | Formula string; empty, preserved when disabled |
| Scaling Mode | `scaling.mode` | `none` (native empty string), `whole`, `half`; none |
| Scaling Dice Count | `scaling.number` | Nullable non-negative integer; 1 when omitted |
| Scaling Formula | `scaling.formula` | Formula string; empty, preserved when scaling is off |

```yaml
DAMAGE_DATA:
  Dice Count: 2
  Die Denomination: 6
  Bonus: "@mod"
  Damage Types: [fire, cold]
  Modifiers: []
  Custom Enabled: false
  Custom Formula: "3 + @mod"
  Scaling Mode: half
  Scaling Dice Count: 0
  Scaling Formula: "@prof"
```

Legacy formula shorthand remains valid when `DAMAGE_DATA` is absent. Populated shorthand and explicit damage in the same damage value are an error; the importer never guesses which representation wins. Canonical exports use all ten explicit fields.


## Coverage checklist

Every row identifies native stored leaves and the declared YAML mapping. Brace notation lists individual sibling leaves, not arbitrary accepted paths. All paths below begin at the Item unless noted. A mapped path does not prove all native values are accepted or preserved: the value limits above and explicit exclusions below remain part of the contract. The native field catalog records schema, sheet and YAML evidence separately.

Mapping owners:
- **I**: `scripts/strictItemParsers/yamlItemParser.js` universal/type extractor -> `scripts/itemData.js` type builder -> `scripts/itemYamlExporter.js` matching type exporter.
- **E**: `scripts/itemExplicitFields.js` fixed descriptors / property-state overlay -> final `applyExplicitSource` in ItemData -> `exportExplicitItemFields`.
- **D**: `scripts/explicitYamlFields.js` explicit damage parser/exporter.
- **A**: existing public Activity Importer APIs and ItemData attachment transaction.
- Preview/comparison uses the existing extractors plus `itemExplicitRows`. Live exports read `_source`, so prepared labels, totals and inherited values cannot replace stored data.

Tests:
- **Core**: `tests/unit/itemCoreFeatureTests.js` and the type cases in `tests/foundry/itemImporterTests.js`.
- **Explicit**: named preparation, identity/source/state, formula, inactive-control, damage/reload, nullable and rejection cases in `tests/unit/explicitYamlTests.js`.
- **Create**: all-eight-type persistence/export/reparse cases in `scripts/diagnostics/explicitImportFixtures.js`, invoked by existing gated `runAutomation({suite:"explicit", ...})`.
- **Attachments**: existing full-suite atomic attachment/optional-companion fixtures and paired controlled automation.
- **Templates**: `tools/Test-TemplateCompleteness.mjs` checks the first YAML block of each full template against declared mappings, with explicit exceptions for the adjacent recovery-list schema and fixed Container quantity. It also checks canonical compact attachment syntax. `tools/Test-ExplicitYaml.mjs` includes the existing offline parser/serializer cases and template checks; compact quick starts remain covered by Core. Structural presence alone does not verify every value or native round trip.

| Applies to | Native leaf or leaves | Explicit YAML location | Mapping | Condition / default | Test |
|---|---|---|---|---|---|
| All eight | `name` | ITEM.Name | I | Required item name | Core/Create |
| All eight | `img`, `sort`, `system.identifier` | ITEM.Icon, Sort, Identifier | E | Supplied icon wins over automatic selection; sort integer 0 | Explicit/Create |
| All eight | `system.source.{book,page,custom,license,rules,revision}` | SOURCE.Book, Page, Custom, License, Rules, Revision | E | Strings; revision is numeric, native default 1 | Explicit/Create |
| All eight | `system.description.{value,chat}` | DESCRIPTION.Description; CHAT_FLAVOR.Chat Description | I+E | HTML/text; native null retained | Core/Explicit |
| Physical six | `system.quantity`, `system.rarities[]` | INVENTORY.Quantity; ITEM.Rarities | I | Rarities list, omitted [common], [] mundane; legacy Rarity accepted. Quantity non-negative integer, default 1; Container fixes 1 and export omits Quantity | Core |
| Physical six | `system.weight.{value,units}`, `system.price.{value,denomination}` | COST_AND_WEIGHT.Weight Value, Weight Units, Price Value, Price Denomination | I | Non-negative decimal values; unit/currency IDs | Core/Create |
| Physical six | `system.identified`, `system.unidentified.{name,description}` | INVENTORY.Identified; UNIDENTIFIED_DESCRIPTION.Unidentified Name, Unidentified Description | I | Identified defaults true | Core/Create |
| Equippable five | `system.{attunement,attuned,equipped}` | ATTUNEMENT.Attunement, Attuned; INVENTORY.Equipped | I+E | Weapon, Equipment, Consumable, Tool, Container. Requirement none/required/optional is separate from current attuned state | Explicit/Create |
| Physical six | `system.container` | INVENTORY.Container; CONTAINER.CONTENTS[] | I | A same-batch container name binds at parse time; a container Item UUID (or a container dropped onto the reference) resolves against the destination collection; nested CONTENTS entries are placed without the key. Contents stay in the container's collection and folder, at most five containers deep; the builder never writes it from text and import fails closed when the container is missing or in another collection. Export nests world/Actor contents under CONTENTS and names same-batch containers | Explicit/Live |
| Physical six | `system.properties[mgc,gear]` | PROPERTIES.Magical, NPC Equipment | I+E | NPC Equipment is native `gear`, shown for NPC inventory; retained elsewhere. False stays false even with a stored magic bonus | Explicit |
| Feat | `system.type.{value,subtype}` | ITEM.Feature Type, Feature Subtype | I | dnd5e featureTypes identifiers; unknown values are stored with a warning and labeled as a generic Feature; blank allowed | Explicit/Create |
| Feat | `system.requirements` | ITEM.Requirements | E | Free text; `n/a` stores an empty string | Explicit/Create |
| Feat | `system.prerequisites.{level,items[],repeatable}` | PREREQUISITES.Level, Items, Repeatable | E | Nullable non-negative integer; `identifier` or `type:identifier` list; boolean default false | Explicit/Create |
| Feat | `system.properties[mgc,trait]` | PROPERTIES.Magical, Passive Trait | I+E | `gear` is not a valid feat property; false removes only that property | Explicit/Create |
| Feat | `system.enchant.{max,period}` | ENCHANTMENT.Max, Period | E | Deterministic formula; period `sr`, `lr`, `atwill` or blank (unknown values warn); shown only for infusion/rune subtypes, retained otherwise | Explicit/Create |
| Feat | `system.cover`, `system.crewed` | VEHICLE_PROPERTIES.Cover, Crewed | E | Cover labels or decimal 0..1, nullable; crewed boolean with no native sheet control; retained for every feature type | Explicit/Create |
| Feat | `system.advancement` | ADVANCEMENT[] | I | List of one-root entries keyed by `Advancement ID` at build time (allocated when omitted); common keys Level, Name, Hint, Icon, Class Restriction. Unknown or class-only types (HitPoints, Size, Subclass) fail parse; export of an unmapped native type fails with `ITEM_EXPORT_UNSUPPORTED_ADVANCEMENT` | Explicit/Create |
| Feat | AbilityScoreImprovement `configuration.{points,cap,max,locked[],fixed.{ability},recommendation}` | ADVANCEMENT[].ABILITY_SCORE_IMPROVEMENT.Points, Cap, Max, Locked, FIXED[].Ability/Value, RECOMMENDATION.UUID | I | Integers; FIXED also accepts a compact `{ str: 1 }` mapping; RECOMMENDATION is a feat Item reference | Explicit/Create |
| Feat | ItemGrant `configuration.{items[].uuid/optional/sort,optional,sorting,spell}` | ADVANCEMENT[].GRANT_ITEMS.ITEMS[].UUID/Optional/Sort, Optional, Sorting, SPELL.* | I | ITEMS entries are Item references (UUID, Name, Identifier, Type); SPELL.Ability/Method/Prepared/Uses Max/Uses Per/Require Slot map to the spell configuration | Explicit/Create |
| Feat | ItemChoice `configuration.{allowDrops,sorting,type,choices.{level},pool[],restriction,spell}` | ADVANCEMENT[].CHOOSE_ITEMS.Allow Drops, Sorting, Type, CHOICES[].Level/Count/Replacement, POOL[].UUID/Sort, RESTRICTION.Level/List/School/Type/Subtype, SPELL.* | I | CHOICES is a list keyed by Level (a level-keyed mapping is accepted); POOL entries are Item references | Explicit/Create |
| Feat | ModifyItem `configuration.changes[].{_id,uuid,identifiers[]}` | ADVANCEMENT[].MODIFY_ITEMS.CHANGES[].Effect ID, EFFECT.UUID, Identifiers | I | Effect ID names an enchantment effect on this feature; EFFECT is a standalone ActiveEffect reference; each change needs one of them | Explicit/Create |
| Feat | ScaleValue `configuration.{identifier,type,distance.units,scale.{level}}` | ADVANCEMENT[].SCALE_VALUE.Identifier, Type, Distance Units, SCALE[].Level/Value/Dice Count/Die Denomination/Modifiers/Period | I | SCALE is a list keyed by Level; dice entries use Dice Count/Die Denomination/Modifiers, usage entries Value/Period, other types Value | Explicit/Create |
| Feat | Trait `configuration.{mode,allowReplacements,grants[],choices[].count/pool[]}` | ADVANCEMENT[].TRAIT.Mode, Allow Replacements, Grants, CHOICES[].Count/Pool | I | Trait keys follow `<trait>:<category>[:<child>]`; spelled-out categories (weapon:martial) warn with the dnd5e identifier | Explicit/Create |
| Feat | advancement references | ITEMS[], POOL[], RECOMMENDATION, EFFECT `UUID`/`Name`/`Identifier`/`Type` | I | A UUID is validated as written (world or compendium, not embedded); a Name/Identifier match links automatically when it is the only world copy, the only match, or the dnd5e copy of the preferred rules; ambiguous or missing references get a search field and block import until resolved | Explicit/Live |
| Weapon | `system.type.{value,baseItem}` | ITEM.Weapon Type, Base Weapon | I | Existing subtype/base-weapon IDs | Core |
| Weapon | `system.properties[ada,amm,fin,fir,foc,hvy,lgt,lod,rch,rel,ret,sil,spc,thr,two,ver]` | PROPERTIES named weapon checkboxes | I | Existing full template lists every property; false defaults | Core |
| Weapon | `system.range.{value,long,reach,units}` | RANGE.Range Normal, Range Long, Reach, Range Units | I+E | Non-negative decimals; retain hidden reach/ranged values | Explicit/Create |
| Weapon | `system.ammunition.type`, `system.mastery`, `system.proficient` | AMMUNITION.Ammunition Type; MASTERY.Mastery; PROFICIENCY.Proficient | I+E | Ammo selection survives property off; proficiency automatic/null or 0/1 | Core/Explicit |
| Weapon | `system.damage.{base,versatile}` and their ten leaves | DAMAGE.DAMAGE_DATA; VERSATILE_DAMAGE.DAMAGE_DATA | D+E | Retain versatile data when Versatile is false | Explicit/Create |
| Weapon, Consumable | `system.magicalBonus` | ATTUNEMENT.Magic Bonus | I+E | Deterministic formula; does not enable explicitly false Magical | Core/Explicit |
| Weapon, Equipment | `system.armor.value`, `system.cover`, `system.crew.max` | SIEGE_PROPERTIES.Siege Armor Class / VEHICLE_PROPERTIES.Vehicle Armor Class; Cover; Crew Capacity | I+E | Native siege/vehicle controls, retained on other subtypes; crew non-negative integer, cover labels or decimal 0..1 | Core/Explicit/Create |
| Weapon, Equipment | `system.hp.{value,max,dt,conditions}` | SIEGE_PROPERTIES / VEHICLE_PROPERTIES: Hit Points Current, Hit Points Max, Hit Points Threshold, Health Conditions | I+E | Nullable non-negative integers and text; retain inactive controls | Core/Explicit |
| Weapon, Equipment | `system.speed.{value,units,conditions}` | SIEGE_PROPERTIES / VEHICLE_PROPERTIES: Speed, Speed Units, Speed Conditions | E | Non-negative integer speed, native unit ID; retain inactive controls | Explicit/Create |
| Equipment | `system.type.{value,baseItem}` | ITEM.Equipment Type, Base Equipment | I | Existing equipment/base IDs | Core |
| Equipment | `system.properties[ada,foc,stealthDisadvantage]` | PROPERTIES.Adamantine, Focus, Stealth Disadvantage | I | Boolean property membership | Core |
| Equipment | `system.armor.{value,dex,magicalBonus}`, `system.strength` | ARMOR.Armor Class, Max Dex Modifier; ATTUNEMENT.Magic Bonus; ARMOR.Strength Requirement | I+E | Integer AC/dex/strength, deterministic magic bonus; retained on non-armor types. Conflicting armor/vehicle AC is rejected | Core/Explicit |
| Equipment | `system.proficient` | PROFICIENCY.Proficient | I | Automatic/null or native 0/1 | Core |
| Consumable | `system.type.{value,subtype}` | ITEM.Consumable Type, Consumable Subtype | I+E | Ammo/poison aliases remain required for their active subtype and must agree with canonical Consumable Subtype; stored native subtype remains across type changes | Core/Explicit/Create |
| Consumable | `system.properties[ada,sil,ret]` | AMMUNITION_PROPERTIES.Adamantine, Silvered, Returning | I+E | Retained when consumable type is not ammo | Explicit |
| Consumable | `system.properties[concentration,somatic,vocal,ritual]` | SCROLL_PROPERTIES.Concentration, Somatic, Vocal, Ritual | I+E | Retained when type is not scroll; Verbal remains legacy Vocal alias, and a stored legacy `verbal` code exports as Vocal | Core/Explicit |
| Consumable | `system.properties[hydrating,nutritious]` | FOOD_PROPERTIES.Hydrating, Nutritious | I+E | dnd5e 6.1 or later uses them on Consumable Type food; the parser warns on other types and on earlier dnd5e, where the codes are stored and unused | Explicit |
| Consumable | `system.damage.base` ten leaves, `system.damage.replace` | DAMAGE.DAMAGE_DATA, Replace | D+E | Available to all consumable subtypes; ammunition damage labels remain input aliases | Explicit/Create |
| Tool | `system.type.{value,baseItem}` | ITEM.Tool Type, Base Tool | I | Existing tool IDs | Core |
| Tool | `system.{ability,proficient,bonus}` | ABILITY_CHECK.Ability, Proficient; PROPERTIES.Tool Bonus | I | YAML proficiency Automatic/null or 0, 0.5, 1, 1.5, 2; bonus formula | Core/Explicit/Create |
| Tool | `system.properties[foc]` | PROPERTIES.Focus | E | Boolean, false default | Explicit/Create |
| Loot | `system.type.{value,subtype}` | ITEM.Loot Type, Loot Subtype | I+E | Native subtype may be empty | Explicit/Create |
| Container | `system.properties[weightlessContents]` | PROPERTIES.Weightless Contents | I | Boolean | Core |
| Container | `system.properties[unidentifiedContents]` | PROPERTIES.Unidentified Contents | I+E | Boolean; players cannot see the contents while the container is unidentified | Explicit |
| All eight | any other stored `system.properties` code | CUSTOM_PROPERTIES.Registered | E | Export lists every stored property that has no named field. Import adds it back when dnd5e registers it for the Item type and warns otherwise | Explicit |
| Container | `system.capacity.count`, `system.capacity.weight.{value,units}`, `system.capacity.volume.{value,units}` | CAPACITY.Item Count, Weight Capacity Value/Units, Volume Capacity Value/Units | I | Nullable count integer; capacity decimals and unit IDs | Core |
| Container | `system.currency.{pp,gp,ep,sp,cp}` | CURRENCY_CONTENTS.Platinum, Gold, Electrum, Silver, Copper | I | Non-negative integers, zero default | Core |
| Spell | `system.{level,school,ability}` | ITEM.Level, School, Ability | I+E | Existing 0..9 spell choices; school/ability may be blank | Core/Explicit |
| Spell | `system.properties[vocal,somatic,material,ritual,concentration]` | COMPONENTS.Vocal, Somatic, Material, Ritual; DURATION.Concentration | I | Independent booleans | Core/Explicit |
| Spell | `system.materials.{value,consumed,cost,supply}` | MATERIALS.Value, Consumed, Cost, Supply | I+E | Text/bool/non-negative decimals; retained when Material is false | Explicit/Create |
| Spell | `system.{method,prepared,sourceItem}` | PREPARATION.Method, Prepared, Source Item | I+E | Prepared unprepared/prepared/always maps 0/1/2; accepts legacy booleans. Source Item is the native identifier | Explicit/Create |
| Spell | `system.activation.{type,value,condition}` | ACTIVATION.Type, Value, Condition | I | Cost non-negative integer; source value survives disabled/uncounted timing | Core/Explicit/Create |
| Spell | `system.range.{value,units,special}`, `system.duration.{value,units,special}` | RANGE / DURATION: Value, Units, Special | I+E | Values are formulas, including when a non-scalar unit hides the control | Explicit/Create |
| Spell | `system.duration.expiry` | DURATION.Expiry | E | Nullable native expiry ID | Explicit/Create |
| Spell | `system.target.affects.{type,count,choice,special}` | TARGETS.Type, Count, Choice, Special | I+E | Count formula; preserve other values when Type is empty | Explicit/Create |
| Spell | `system.target.template.{type,count,size,width,height,units,contiguous,stationary}` | AREA.Shape, Count, Size, Width, Height, Units, Contiguous, Stationary | I+E | Count/dimensions formulas; preserve inactive dimensions and empty-shape settings | Explicit/Create |
| Activity-capable six | `system.uses.{spent,max,recovery[].period,recovery[].type,recovery[].formula}` | USAGE.Uses Spent, Uses Max; RECOVERY[].Period, Type, Formula | I | Weapon, Equipment, Consumable, Tool, Spell, Feat. Spent integer, deterministic max/recovery formulas with limits above; Uses Current requires a literal maximum | Core |
| Consumable | `system.uses.autoDestroy` | USAGE.Destroy on Empty | I | Boolean | Core |
| Activity-capable six | `system.activities` | Activities[] with one ACTIVITY_* or EFFECT root per entry | A | Active companion requires both strict schema 6 capabilities; legacy descriptor payloads 1/2/3/4/5 remain readable | Attachments |
| All eight | `effects` | effects[]; activity APPLIED_EFFECTS[] | A | Loot/Container accept passive effects only; see Activity/Effect reference | Attachments |

## Explicit exclusions and metadata

| Field / relationship | Classification and reason |
|---|---|
| Item `_id`, `type` | Creation identity: Item ID is allocated by Foundry; type is selected by the eight YAML roots |
| `folder`, `ownership`, `_stats`, document pack/sheet configuration | Internal/document-management metadata, outside item mechanics/forms in this import contract |
| Compendium container contents in a single export | Pack contents load asynchronously; export packs as batches, where contained Items keep INVENTORY.Container UUID references |
| `system.crew.value[]` | Deferred actor crew assignments; capacity `crew.max` is covered |
| Additional Item types (class, subclass, race, background, facility) and their HitPoints, Size and Subclass advancement; the Order activity | Deferred YAML import support; the read-only native catalog may describe these without adding new item or activity roots. Feature advancement uses the six feat-valid types above |
| Container `system.quantity` editing | Current builder fixes quantity at 1; canonical export omits Quantity. Other native quantities are not preserved |
| Loot equipped/attunement state | Not native Loot fields; omitted from the Loot reference |
| Recovery with empty/zero maximum | Existing parser imports recovery only with a positive literal maximum or a formula maximum |
| Computed `system.damage.bonus`, `labels`, `range.scalar`, target dimensions/scalars, prepared totals, `uses.value`, proficiency multipliers | Derived, not source data; export reads stored source |
| Tool `system.chatFlavor` | Legacy storage without a current native tool-sheet control; current chat description uses `system.description.chat` |
| `flags.5e-item-importer.reloadAmount` | Compatibility metadata for RELOAD.Reload Amount. Warning required: dnd5e has no `system.reload` or native reload-amount automation |
| `flags.5e-item-importer.attunementRequirement` | Existing ATTUNEMENT.Attunement By text metadata; no matching core restriction field |
| CUSTOM_PROPERTIES / importer provenance / integration flags | Existing custom-property and provenance contracts remain. Reviewed integration flags use schema 4 AUTOMATION; arbitrary native paths and unreviewed flags are not supported |
| Additional third-party fields/relationships | Deferred; existing export behavior must not silently claim unsupported native coverage |

## Verification commands

```powershell
node --experimental-vm-modules tools/Test-ExplicitYaml.mjs
```

In a source checkout, the existing diagnostics action `runSmokeTests({suite:"full"})` runs read-only tests against live schemas and checks world counts. Controlled `runAutomation({suite:"explicit",runId:"yaml-v4",confirmMutation:true,cleanupBefore:true,cleanupAfter:true})` imports marked fixtures and cleans them in its existing finally block. Activity Importer must be active for paired attachment tests. No world upgrade/migration is part of these checks.

### Pre-release verification (candidate 14.3.0, renumbered to 14.2.0)

Verified on 2026-10-15 against Foundry 14.369 / D&D5e 6.0.6 with MIDI-QOL 14.6.0 and DAE 14.6.0. Paired read-only full smoke checks passed Activity 324/324 and Item 205/205; offline parser/serialization/template checks passed Activity 307/307 and Item 212/212. Native source round trips, standalone module profiles, disposable persistence/undo fixtures and selected native/MIDI/DAE behaviors were checked with cleanup. These results do not establish every possible macro, combat, region or calendar workflow. See [the automation reference](automation-schema-4.md) for supported fields and context requirements.

The dated sections below retain the earlier 5.3.3 baseline as historical evidence. Their old extension exclusions and counts do not describe the current schema 4 contract.

## Template completeness follow-up (2026-09-14)

At that date, the full references were updated to use canonical labels and documented parser value types, including deterministic Uses Max formulas, current Consumable Magic Bonus, typed inline effects and explicit damage. That guidance recorded the then-existing Container quantity and Tool proficiency limits. Schema 4 now accepts Tool proficiency 1.5; the Container quantity limit remains.

The source-only completeness check now covers all eight Item references (seven at that date); the companion check covers 24 Base/MIDI activity and effect references. These checks run inside the ordinary explicit YAML suite and fail missing canonical fields or ambiguous examples. Coverage is against declared importer mappings, with named structural alternatives, rather than a claim that every native field or combination is supported.

Checks at that date: Item offline 146/146 and live 187/187; Activity offline 108/108 and live 256/256. Live checks created no world documents. Source-only records: `docs/verification-template-completeness.json` and `tests/README.md`; these are excluded from the customer package.

## Historical YAML v2 verification (2026-09-13)

Verified on 2026-09-13 against Foundry 14.367 / D&D5e 5.3.3, with both importers, MIDI-QOL 14.0.9 and DAE 14.0.12 active.

- Live read-only suites: Item 185/185; Activity 256/256; no warnings or world document count changes.
- Offline regression/template suites: Item 137/137; Activity 84/84. These overlap the live suite coverage.
- Controlled persistence: all seven Item types, all eleven Activity types, all eight effect duration units, and paired inline typed effects / Save applications / Enchant riders passed. Explicit activity Sort is restored after native creation.
- Cleanup removed all ten marked parent/linked fixture Items across the two runs, including their embedded documents. Both modules reported zero remaining fixtures. Original actor/item/scene/token counts were retained.
- Existing quick starts, MIDI/DAE templates, optional-companion paths, descriptor compatibility, and comparison extraction passed their regression checks.

In that historical run, the Activity persistence diagnostic removed a fixed list of MIDI-added fields from its **test-only native snapshot**, recorded those exclusions, and verified the then-current serializer rejected the extended document. That run did not establish MIDI extension round trips. The schema 4 fixtures retain reviewed MIDI fields without that projection and test schema 4 storage separately.

Machine-readable evidence remains in source-only `docs/verification-yaml-v2.json`; it is excluded from the customer package.

## Historical Stormglass follow-up verification (2026-09-13)
The source-only corrected complex weapon YAML (`tests/fixtures/stormglass-requiem.yaml`) contains two activities and two linked effects. Its four supplied IDs each contain 16 alphanumeric characters. The earlier conversational copy accidentally added a character to each ID and correctly failed native preflight.
Damage comparison now derives expected and actual summaries consistently. An omitted versatile structure is hidden only when its entire stored value equals native defaults; unexpected inactive settings remain visible. Fresh weapon/tool imports remove an unchanged, captured native baseline only after all authored attachments and a matching primary replacement succeed.
Verified on 2026-09-13 with the same platform/integrations: Item live 187/187 and offline 139/139. The exact YAML through `createItem5e()` produced 2 activities, 2 correctly linked effects, 50 comparison matches, zero discrepancies and zero issues. Both marked test Items were cleaned up; zero fixtures remained. Counts stayed 20 actors / 30 Items / 2 scenes / 7 active-scene tokens. The user's earlier partial import was not modified.


## Authoring with this reference

Use [the template authoring guide](template-authoring.md) with the relevant full templates. Schema discovery does not authorize arbitrary YAML fields; required/optional/contextual guidance and support stages determine what to author. Concrete examples and their prerequisites are listed [here](examples/README.md).
