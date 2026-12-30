# Release packaging

Release 5e Item Importer and 5e Activity Importer together under the same version, including fixes that affect only one importer. Prepare the matching Importer LLM Pack and both changelogs. Build and verify both archives before publishing either one. The free module still builds and runs independently.

## Build both modules

From either repository:

```powershell
./tools/Build-PairedRelease.ps1 -CheckOnly
./tools/Build-PairedRelease.ps1
```

The companion defaults to its sibling directory. For a different checkout layout, pass `-CompanionPath C:/path/to/other-importer`. An optional `-OutputDirectory` selects an artifact directory; relative paths are resolved from the repository containing the script.

Before writing artifacts, the command checks:

- Both package versions match and use `major.minor.patch`.
- Both manifests declare matching Foundry and dnd5e support. The supported platforms are Foundry 14.367 through generation 14 (verified 14.371) and dnd5e 6.0.6 or later (verified 6.1.2).
- Activity Importer recommends Item Importer. The free manifest omits the premium recommendation. Each recommendation needs a compatible minimum, a tested version and the correct manifest URL.
- Neither module makes the companion a hard requirement or pins a maximum version.
- The shared release contract, paired entry point, and contract tests match across repositories.
- Release contract tests accept future patch versions and reject stale recommendations, unequal pairs, hard dependencies, and stale GitHub download tags.

The build invokes each module's existing archive builder and verifier. Output defaults to `dist/paired/V<version>/` with separate `5e-item-importer/` and `5e-activity-importer/` folders. Each contains only that module's ZIP and standalone `module.json`. A `release-pair.json` receipt records both versions, editions, paths, and SHA-256 hashes only after both archives pass. A failed rebuild removes the previous receipt; partial artifacts without a new receipt are not a completed pair.

The command builds local artifacts. Publish the free ZIP and manifest on GitHub and the premium ZIP through Foundry as one coordinated release. Never include premium files in the free release.

## Prepare the next version

1. Update `version` in both source manifests to the same next release number.
2. Record the companion's `compatibility.verified` after testing the pair. Keep the existing `minimum` when the older API remains compatible.
3. Update each version-pinned GitHub `download` tag to `V<version>`. Keep current manifest URLs and distribution settings.
4. Update release notes and run the Foundry verification matrix below, then build the pair from the source intended for release.

Update the shared authoring pack, both import windows and both sets of documentation with the pair. YAML and API schema versions change only when their contracts change. Keep compatible installations working when users update one module at a time. Record the actual tested platform versions separately from supported minimums.

## Foundry verification before publishing

The local packaging command does not claim to run Foundry or combat automation. Use the gated `runSmokeTests` diagnostics action for runtime and full source suites and validate served assets for both modules. Verify these configurations in a test world:

| Configuration | Required behavior |
|---|---|
| Free Item Importer alone | Parse and import all eight core Item types, export core YAML and warn when skipping attachments. |
| Premium Activity Importer alone | Import activities and effects onto an existing Item. |
| Both modules active | Parse and validate nested attachments, persist linked activities/effects, and export supported full Item YAML. |
| Compatible unequal versions | Core operations remain available; integration uses only detected public capabilities. |

Use the separately gated fixture automation when checking persistence and cleanup. Re-run affected checks after changes; do not report a packaging check as proof of live standalone behavior.

## Build or verify one module

Use the standalone commands for local development. For publication, use the paired build from the intended release commits and verify both artifacts against the same receipt.

```powershell
./tools/Build-Release.ps1 -CheckOnly
./tools/Test-PackageContents.ps1
./tools/Build-Release.ps1
./tools/Verify-Release.ps1 -ArchivePath ./dist/5e-item-importer.zip
./tools/Test-ReleaseContract.ps1
```

The standalone builder writes `dist/5e-item-importer.zip` and `dist/module.json`, validates its own release contract, and requires no sibling checkout. Production archives include the four customer guides and Markdown/YAML examples linked by the README and templates. They exclude listing HTML, historical verification captures, tests, tools, GitHub metadata, private LLM instructions, `dist/`, and the developer fixture loader `scripts/diagnostics/stormglassFixture.js`, which only reads files under `tests/`. The standalone `-CheckOnly` path returns the selected files without creating output; `Test-PackageContents.ps1` checks customer links and installed diagnostics assets. Verification also checks required runtime assets, safe ZIP paths, pinned GitHub download tags, matching standalone manifests, and the vetted js-yaml 4.3.2 bundle and MIT notice.

## MIDI catalog selections and parity

The same assemble/render/diff commands accept MIDI pages. Select layer:midi in the catalog query; --layer midi can project a complete all-layer snapshot offline. It cannot invent missing layers. Follow every nextCursor, retaining filters and catalog metadata.

The parity check now covers 31 shared files, including explicitYamlFields.js, activityEffectLinks.js, fieldCatalogMidi.js, fieldCatalogMidiRules.js, Test-MidiFieldCatalog.mjs, midiFieldCatalogTests.js, the template build tools (template-build.mjs, its test and Build-Templates.mjs) the import window's chatbot helper (scripts/ui/chatbotSupport.js and chatbot-support.test.mjs) and the reference fields (scripts/referenceLinking.js, scripts/ui/referencePicker.js, scripts/ui/referenceCompendiums.js and reference-linking.test.mjs). Provider-specific coverage stays independent. Run node --experimental-vm-modules tools/Test-MidiFieldCatalog.mjs alongside the native and report checks. See [the MIDI guide](../docs/midi-field-catalog.md).


## Template source and generated templates

The Item templates are generated. Edit `templates/source/`, run `node tools/Build-Templates.mjs`, and commit the source together with the regenerated templates. `node tools/Build-Templates.mjs --check` changes nothing and fails when a template differs from its source, when a source file is read by no page, or when a template is written by no page. `tools/template-build.test.mjs` tests the generator and runs the same check in the Node regression suite. [The source guide](../templates/source/README.md) describes the folders, the `@@` lines and the guide data. The source is tracked in git and left out of the release package.

## Template authoring checks

Run `node --experimental-vm-modules tools/Test-TemplateAuthoring.mjs` for marked example/file parity, source parser results, prerequisites and semantic assertions. Run `node --test tools/template-authoring.test.mjs` for negative documentation cases. The existing explicit YAML/completeness suites additionally check the declared MIDI template mappings. Keep native completeness, MIDI tests, full read-only smoke suites and shared-helper parity passing. These checks do not execute gameplay or establish independent LLM generation reliability.

## Current optional integration checks

D&D5e 6 uses the MIDI-QOL/DAE 14.6 release lines. Active integration checks for 14.3.0 used MIDI-QOL 14.6.8 and DAE 14.6.6; 14.4.0 used MIDI-QOL 14.6.11 and DAE 14.6.9 on dnd5e 6.0.6, because MIDI-QOL 14.6.11 does not load on dnd5e 6.1. From 14.5.0 the active checks use MIDI-QOL 14.7.0 and DAE 14.6.10 on dnd5e 6.1.0 in the shared test world (MIDI-QOL 14.7.0 requires dnd5e 6.1), and the dnd5e 6.0.6 data folder keeps the 14.6 line. Keep native checks and inactive-module behavior separate from active automation; do not update or activate integrations as an incidental packaging step. See the official [MIDI-QOL](https://foundryvtt.com/packages/midi-qol) and [DAE](https://foundryvtt.com/packages/dae) compatibility notices.
