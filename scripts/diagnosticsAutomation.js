/**
 * Mutating MCP diagnostics for dedicated test worlds.
 *
 * Fixture cleanup requires a prefixed source name and module-owned flag.
 * Exact-run recovery also accepts the canonical prefixed name in that flag.
 */

import { MODULE_NAME } from "./itemConfig.js";
import { ItemUtils } from "./itemUtils.js";
import { parseItemText } from "./parserRouting.js";

export const FIXTURE_PREFIX = "5E-ITEM-IMPORTER-MCP-FIXTURE";
export const FIXTURE_FLAG = "mcpAutomationFixture";

const FIXTURE_ITEM_TEXT = [
    "name: MCP Fixture Longsword",
    "type: weapon",
    "rarity: common",
    "weaponType: martialM",
    "baseWeapon: longsword",
    "damage: 1d8 slashing",
    "properties: versatile",
    "versatileFormula: 1d10",
    "price: 1 gp",
    "weight: 3 lb",
    "description: Temporary MCP diagnostics fixture."
].join("\n");

const FIXTURE_EFFECT_DATA = {
    name: "MCP Fixture World Item Effect",
    img: "icons/svg/aura.svg",
    disabled: false,
    transfer: true,
    changes: []
};

const FIXTURE_INLINE_ATTACHMENTS = [
    {
        key: "ACTIVITY_FORWARD",
        name: "MCP Fixture Forward",
        rawData: {
            ACTIVITY_FORWARD: {
                ACTIVITY: { Name: "MCP Fixture Forward", Icon: "n/a" },
                FORWARD_TARGET: { Activity: "MCP Fixture Planner Target" }
            }
        }
    },
    {
        key: "ACTIVITY_UTILITY",
        name: "MCP Fixture Planner Target",
        rawData: {
            ACTIVITY_UTILITY: {
                ACTIVITY: { Name: "MCP Fixture Planner Target", Icon: "n/a" },
                UTILITY_ROLL: {
                    "Roll Label": "MCP Planner Roll",
                    "Roll Formula": "1d20",
                    "Visible to All": false
                }
            }
        }
    },
    {
        key: "EFFECT",
        name: "MCP Fixture Inline Effect",
        rawData: {
            EFFECT: {
                DETAILS: {
                    Name: "MCP Fixture Inline Effect",
                    "Effect Suspended": false,
                    "Apply Effect to Actor": false
                },
                CHANGES: []
            }
        }
    }
];

export function getFixtureCounts(runId = null) {
    const fixtures = findFixtureItems(runId);
    return {
        total: fixtures.length,
        itemIds: fixtures.map(item => item.id),
        names: fixtures.map(item => item.name)
    };
}

const activeRuns = new Set();
const validRunId = value => typeof value === "string" && /^[A-Za-z0-9_-]{1,80}$/.test(value);

function itemsForRun(runId) {
    return collectionValues(game.items).filter(item => getFixtureMarker(item)?.runId === runId);
}

function refuse(message) {
    return { success: false, errors: [message] };
}

export async function runItemImporterAutomation(args = {}) {
    if (args.confirmMutation !== true) return refuse("confirmMutation: true is required.");
    if (args.suite !== undefined && !["explicit", "stormglass", "view"].includes(args.suite)) return refuse("Unknown automation suite.");
    const runId = args.runId === undefined ? ItemUtils.randomID() : args.runId;
    if (!validRunId(runId)) return refuse("Invalid fixture runId.");
    if (activeRuns.has(runId) || itemsForRun(runId).length) return refuse("This runId is in use. Inspect the earlier run before cleanup.");
    activeRuns.add(runId);
    try {
        return await runFixtures(args, runId);
    } finally {
        activeRuns.delete(runId);
    }
}

async function runFixtures(args, runId) {
    if (args.suite === "view") {
        const { runImportViewFixtures } = await import("./diagnostics/importViewFixtures.js");
        const { ItemWindow } = await import("./itemWindow.js");
        const Actions = await import("./ui/itemWindowActions.js");
        const Renderer = await import("./ui/itemWindowRenderer.js");
        return runImportViewFixtures({ Window: ItemWindow, Actions, moduleId: MODULE_NAME, prefix: "ii", text: FIXTURE_ITEM_TEXT, Renderer });
    }
    const cleanupBefore = args.cleanupBefore !== false;
    const cleanupAfter = args.cleanupAfter !== false;
    const steps = [];
    const countsBefore = getWorldDocumentCounts();
    const sourcesBefore = snapshotNonFixtureDocumentSources();

    if (cleanupBefore) {
        steps.push({ step: "cleanupBefore", success: true, runId, deleted: 0, deletedIds: [] });
    }

    const marker = createFixtureMarker(runId, "Item");
    let createdItem = null;
    let integration = null;
    let creationError = null;
    let cleanupAfterResult = null;
    try {
        const fixture = await createFixtureItem(marker);
        createdItem = fixture.item;
        integration = fixture.integration;
        steps.push({
            step: "createItemFixture",
            success: Boolean(createdItem),
            item: summarizeItem(createdItem)
        });
        steps.push({ step: "activityImporterIntegration", ...integration });
        if (args.suite === "stormglass") {
            const { createStormglassFixture } = await import("./diagnostics/stormglassFixture.js");
            steps.push(await createStormglassFixture(name => createFixtureMarker(runId, name)));
        }
        if (args.suite === "explicit") {
            const { createExplicitItemFixtures } = await import("./diagnostics/explicitImportFixtures.js");
            steps.push(...await createExplicitItemFixtures(name => createFixtureMarker(runId, name)));
        }
    } catch (error) {
        creationError = error?.message || String(error);
        steps.push({ step: "createItemFixture", success: false, error: creationError });
    } finally {
        if (cleanupAfter) {
            cleanupAfterResult = await cleanupFixturesInternal({ runId });
            steps.push({
                step: "cleanupAfter",
                ...cleanupAfterResult
            });
        }
    }

    const countsAfter = getWorldDocumentCounts();
    const remainingFixtures = getFixtureCounts(runId);
    const nonFixtureSourcesUnchanged = snapshotNonFixtureDocumentSources() === sourcesBefore;
    steps.push({step:"nonFixtureSourcesUnchanged",success:nonFixtureSourcesUnchanged});

    return {
        success: Boolean(createdItem)
            && !creationError
            && integration?.success === true
            && steps.every(step => step.success !== false)
            && (!cleanupAfter || remainingFixtures.total === 0),
        runId,
        cleanupBefore,
        cleanupAfter,
        counts: {
            before: countsBefore,
            after: countsAfter
        },
        created: summarizeItem(createdItem),
        integration,
        error: creationError,
        cleanupAfterResult,
        remainingFixtures,
        nonFixtureSourcesUnchanged,
        steps
    };
}

export async function cleanupItemImporterFixtures(args = {}) {
    if (args.confirmMutation !== true) return refuse("confirmMutation: true is required.");
    if (!validRunId(args.runId)) return refuse("An exact fixture runId is required.");
    if (activeRuns.has(args.runId)) return refuse("This runId is still active.");
    return cleanupFixturesInternal({ runId: args.runId });
}

async function cleanupFixturesInternal({ runId }) {
    const before = getFixtureCounts(runId);
    const fixtures = findFixtureItems(runId);
    const itemIds = fixtures.map(item => item.id).filter(Boolean);

    // Exact-run recovery may include a renamed fixture alongside an
    // unrelated document with a malformed or different-world marker.
    // Remove only verified IDs and report any unresolved claims below.
    if (!game.items || itemIds.length !== fixtures.length) {
        return refuse("Fixture identity unavailable for this runId. No documents removed.");
    }
    if (itemIds.length > 0) {
        await CONFIG.Item.documentClass.deleteDocuments(itemIds);
    }

    const deletedIds = itemIds.filter(id => !game.items.has(id));
    const after = getFixtureCounts(runId);
    const unresolved = itemsForRun(runId).length;
    const success = deletedIds.length === itemIds.length && unresolved === 0;

    return {
        success,
        unresolved,
        runId,
        fixturePrefix: FIXTURE_PREFIX,
        fixtureFlag: FIXTURE_FLAG,
        before,
        after,
        deleted: deletedIds.length,
        deletedIds,
        ...(success ? {} : {
            error: "Surviving or out-of-scope fixture markers require review."
        })
    };
}

async function createFixtureItem(marker) {
    const parsed = parseItemText(FIXTURE_ITEM_TEXT);
    if (!parsed?.success || !parsed.item) {
        throw new Error(`Fixture parse failed: ${(parsed?.errors ?? ["Unknown parser error"]).join("; ")}`);
    }

    await parsed.item.buildFoundryData({ deterministicIcons: true });
    const itemData = ItemUtils.deepClone(parsed.item.toJSON?.().foundryData ?? parsed.item.itemData ?? {});
    itemData.name = marker.fixtureName;
    itemData.flags = {
        ...(itemData.flags ?? {}),
        [MODULE_NAME]: {
            ...(itemData.flags?.[MODULE_NAME] ?? {}),
            [FIXTURE_FLAG]: marker
        }
    };

    const createdItem = await CONFIG.Item.documentClass.create(itemData);
    const createdEffects = await createdItem.createEmbeddedDocuments("ActiveEffect", [FIXTURE_EFFECT_DATA]);
    if (createdEffects.length !== 1) {
        throw new Error(`Fixture Active Effect creation returned ${createdEffects.length} documents instead of 1.`);
    }
    const integration = await applyActivityIntegrationFixture(parsed.item, createdItem);
    return { item: createdItem, integration };
}

async function applyActivityIntegrationFixture(parsedItem, createdItem) {
    const activityImporter = game.modules.get("5e-activity-importer");
    if (!activityImporter?.active) {
        return {
            success: true,
            skipped: true,
            reason: "5e-activity-importer is not active; standalone Item automation passed."
        };
    }

    parsedItem.pendingActivities = ItemUtils.deepClone(FIXTURE_INLINE_ATTACHMENTS);
    const result = await parsedItem.applyActivities(createdItem);
    const activities = collectionValues(createdItem.system?.activities);
    const effects = collectionValues(createdItem.effects);
    const target = activities.find(activity => activity?.name === "MCP Fixture Planner Target");
    const forward = activities.find(activity => activity?.name === "MCP Fixture Forward");
    const forwardSource = forward?.toObject?.() ?? forward ?? {};
    const targetId = target?.id ?? target?._id ?? null;
    const forwardId = forward?.id ?? forward?._id ?? null;
    const forwardTargetId = forwardSource.activity?.id ?? null;
    const inlineEffect = effects.find(effect => effect?.name === "MCP Fixture Inline Effect");
    const createdOrder = Array.isArray(result.createdActivityIds) ? result.createdActivityIds : [];
    const success = result.addedActivities === 2
        && result.addedEffects === 1
        && !!targetId
        && !!forwardId
        && forwardTargetId === targetId
        && createdOrder[0] === targetId
        && createdOrder[1] === forwardId
        && !!inlineEffect;

    return {
        success,
        skipped: false,
        plannerAvailable: typeof activityImporter.api?.plan === "function",
        result,
        targetId,
        forwardId,
        forwardTargetId,
        createdOrder,
        inlineEffectId: inlineEffect?.id ?? inlineEffect?._id ?? null
    };
}

function findFixtureItems(runId = null) {
    return collectionValues(game.items).filter(item => isFixtureItem(item, runId));
}

function isFixtureItem(item, runId = null) {
    const marker = getFixtureMarker(item);
    const name = String(item?._source?.name ?? item?.name ?? "");
    const markerName = String(marker?.fixtureName ?? "");
    const requestedRunId = runId;

    if (!marker || typeof marker !== "object") return false;
    const markerRunId = marker.runId;
    if (!validRunId(markerRunId) || !markerName.startsWith(`${FIXTURE_PREFIX} ${markerRunId} `)) return false;
    if (marker.worldId !== getWorldId()) return false;
    if (requestedRunId && marker.runId !== requestedRunId) return false;
    // Native unidentified preparation can replace the visible name; use the
    // stored name first. A renamed fixture is recoverable only for an exact,
    // explicitly requested run backed by its canonical module marker.
    if (!name.startsWith(FIXTURE_PREFIX) && !(requestedRunId && marker.runId === requestedRunId)) return false;

    return true;
}

function getFixtureMarker(document) {
    if (typeof document?.getFlag === "function") {
        return document.getFlag(MODULE_NAME, FIXTURE_FLAG) ?? null;
    }
    return document?.flags?.[MODULE_NAME]?.[FIXTURE_FLAG] ?? null;
}

function createFixtureMarker(runId, fixtureName) {
    const fullName = `${FIXTURE_PREFIX} ${runId} ${fixtureName}`;
    return {
        runId,
        fixtureName: fullName,
        worldId: getWorldId(),
        sceneId: canvas?.scene?.id ?? null,
        createdAt: new Date().toISOString()
    };
}

function getWorldId() {
    return game.world?.id ?? null;
}

function getWorldDocumentCounts() {
    return {
        actors: Number(game.actors?.size ?? game.actors?.length ?? 0),
        items: Number(game.items?.size ?? game.items?.length ?? 0),
        scenes: Number(game.scenes?.size ?? game.scenes?.length ?? 0),
        activeSceneTokens: Number(canvas?.scene?.tokens?.size ?? canvas?.scene?.tokens?.length ?? 0)
    };
}

// The MCP test bridge keeps its own world settings (a lastActivity heartbeat written while a run is
// in progress). They are not the importer's writes, and comparing them made the check fail at random.
const isTestBridgeSetting = (name, document) => name === "Setting" && String(document?.key ?? "").startsWith("foundry-mcp-bridge.");

function snapshotNonFixtureDocumentSources() {
    const collections = game.collections?.entries?.() ?? [["Item", game.items], ["Actor", game.actors], ["Scene", game.scenes]];
    return JSON.stringify(Array.from(collections, ([name, collection]) => [name, collectionValues(collection)
        .filter(document => name !== "Item" || !isFixtureItem(document, getFixtureMarker(document)?.runId))
        .filter(document => !isTestBridgeSetting(name, document))
        .map(document => document.toObject?.() ?? document._source ?? document)
        .sort((left, right) => String(left?._id ?? "").localeCompare(String(right?._id ?? "")))
    ]).sort(([left], [right]) => String(left).localeCompare(String(right))));
}

function collectionValues(collection) {
    if (!collection) return [];
    if (Array.isArray(collection)) return collection;
    if (typeof collection.values === "function") return Array.from(collection.values());
    if (Array.isArray(collection.contents)) return collection.contents;
    if (typeof collection === "object") return Object.values(collection);
    return [];
}

function summarizeItem(item) {
    if (!item) return null;
    return {
        id: item.id ?? null,
        uuid: item.uuid ?? null,
        name: item.name ?? null,
        type: item.type ?? null,
        img: item.img ?? null,
        effects: Number(item.effects?.size ?? item.effects?.length ?? 0)
    };
}
