import test from "node:test";
import assert from "node:assert/strict";
import yaml from "../scripts/vendor/js-yaml.mjs";
import { YamlItemParser } from "../scripts/strictItemParsers/yamlItemParser.js";
import { buildItemFeaturePreview } from "../scripts/ui/itemFeatureAdapters.js";

// This file runs in its own Node worker. Exercise the same preview and build paths as the window.
globalThis.game = {
  settings: { get: () => false }, system: { id: "dnd5e", version: "6.1.2" },
  modules: new Map([["autoanimations", { active: true }]]),
  i18n: { localize: key => key, format: key => key }
};
globalThis.foundry = { utils: { deepClone: structuredClone, mergeObject: Object.assign } };
globalThis.CONFIG = { DND5E: {
  skills: { ath: {}, homebrew: {} }, abilities: { con: {} },
  traits: {
    saves: { configKey: "abilities" }, skills: {}, languages: {},
    dr: { configKey: "damageTypes", special: { configKey: "damageResistanceTypes" } },
    weapon: { configKey: "weaponProficiencies", subtypes: { ids: ["weaponIds"] } },
    tool: { configKey: "toolProficiencies", children: { vehicle: "vehicleTypes" } }
  },
  languages: { standard: { children: { elvish: "Elvish" } } },
  weaponProficiencies: { mar: "Martial" }, weaponIds: { longsword: "Item.1" },
  toolProficiencies: { vehicle: "Vehicle" }, vehicleTypes: { water: "Water" },
  damageTypes: { fire: {} }, damageResistanceTypes: { falling: {} }
} };

const feat = fields => yaml.dump({ SCHEMA_VERSION: 7, FEAT: { ITEM: { Name: "Test Breath" }, ...fields } });
const parse = fields => new YamlItemParser().parse(feat(fields));
const id = "stormheartAsi001";
const increase = { ABILITY_SCORE_IMPROVEMENT: { "Advancement ID": id, FIXED: { con: 1 } } };
const trait = { TRAIT: { "Advancement ID": id, Grants: ["skills:ath"] } };

test("a duplicate advancement ID rejects only the affected feat and names both entries", () => {
  const duplicate = { ADVANCEMENT: [increase, trait] };
  const single = parse(duplicate);
  const batch = new YamlItemParser().parseAll([duplicate, { ADVANCEMENT: [increase] }, { ADVANCEMENT: [trait] }]
    .map(feat).join("---\n"));
  for (const result of [single, batch[0]]) {
    assert.equal(result.success, false);
    assert.equal(result.item, null);
    const message = result.errors.join(" ");
    for (const part of [id, "ADVANCEMENT[0]", "ADVANCEMENT[1]"]) assert.ok(message.includes(part), message);
  }
  assert.deepEqual(batch.map(r => r.success), [false, true, true]);
});

test("generated IDs preserve both benefits and the builder rejects a collision even after parsing", async () => {
  const { item } = parse({ ADVANCEMENT: [increase, { TRAIT: { Grants: ["skills:ath"] } }] });
  await item.buildFoundryData();
  assert.deepEqual(Object.values(item.itemData.system.advancement).map(a => a.type), ["AbilityScoreImprovement", "Trait"]);
  item.advancement[1]._id = id;
  await assert.rejects(item.buildFoundryData(), /stormheartAsi001/);
});

test("unknown grant and choice keys warn without losing values or rejecting custom, nested or wildcard traits", () => {
  const grants = ["skills:ath", "skills:homebrew", "saves:con", "dr:falling", "languages:standard:elvish",
    "weapon:mar:longsword", "tool:vehicle:water", "languages:*", "dr:ALL", "skills:athletix"];
  const pool = ["weapon:mar:*", "skills:missing", "tool:vehicle:unknown"];
  const result = parse({ ADVANCEMENT: [{ TRAIT: { Grants: grants, CHOICES: [{ Count: 1, Pool: pool }] } }] });
  assert.ok(result.success, result.errors.join(" "));
  assert.equal(result.warnings.length, 3, result.warnings.join(" "));
  for (const key of ["skills:athletix", "skills:missing", "tool:vehicle:unknown"]) {
    assert.ok(result.warnings.some(w => w.includes(key)), key);
  }
  const config = result.item.advancement[0].configuration;
  assert.deepEqual(config.grants, grants);
  assert.deepEqual(config.choices[0].pool, pool);
});

test("missing registries do not produce speculative warnings", () => {
  const result = parse({ ADVANCEMENT: [{ TRAIT: { Grants: ["ci:custom", "armor:hvy"] } }] });
  assert.ok(result.success);
  assert.deepEqual(result.warnings, []);
});

async function previewAndBuild(result, enabled = true) {
  assert.ok(result.success, result.errors.join(" "));
  const { item } = result;
  const { animation } = await buildItemFeaturePreview(item, { result, generateAnimations: enabled, includeIconCandidates: false });
  await item.buildFoundryData({ generateAnimations: enabled });
  const flags = item.itemData.flags;
  assert.deepEqual(animation.selected?.video, flags?.autoanimations?.primary?.video);
  return flags?.autoanimations;
}

const save = (shape, part) => parse({ Activities: [{ ACTIVITY_SAVE: {
  ACTIVITY: { Name: "Breath" }, TARGETS: { "Template Type": shape },
  SAVE_DAMAGE: { DAMAGE_PARTS: [part] }
} }] });
const damage = type => ({ DAMAGE_DATA: { "Dice Count": 2, "Die Denomination": 6, "Damage Types": [type] } });

for (const [shape, menu, types] of [
  ["sphere", "circle", ["cold", "fire", "force", "lightning", "necrotic", "poison", "psychic", "radiant", "thunder"]],
  ["cone", "cone", ["cold", "fire", "poison"]],
  ["line", "ray", ["acid", "fire", "lightning"]],
  ["cube", "square", ["cold", "necrotic", "poison", "psychic"]]
]) {
  test(`current and legacy damage select the same ${shape} animation`, async () => {
    for (const type of types) {
      const current = await previewAndBuild(save(shape, damage(type)));
      const legacy = await previewAndBuild(save(shape, { "Damage Formula": "2d6", "Damage Type": type }));
      assert.equal(current?.menu, "templatefx", type);
      assert.equal(current.primary.video.menuType, menu, type);
      assert.deepEqual(current.primary.video, legacy.primary.video, type);
    }
  });
}

test("no generated preview when disabled, below the selection threshold or missing a matching area video", async () => {
  assert.equal(await previewAndBuild(save("cone", damage("cold")), false), undefined);
  const tool = new YamlItemParser().parse("TOOL:\n  ITEM:\n    Name: Kit\n    Tool Type: art\n    Base Tool: alchemist");
  assert.equal(await previewAndBuild(tool), undefined);
  assert.equal(await previewAndBuild(save("cone", damage("force"))), undefined);
});

test("a non-area damage activity reads every explicit damage type", async () => {
  const part = damage("slashing");
  part.DAMAGE_DATA["Damage Types"].push("fire");
  const item = parse({ Activities: [{ ACTIVITY_DAMAGE: { DAMAGE: { DAMAGE_PARTS: [part] } } }] });
  assert.equal((await previewAndBuild(item))?.primary.video.animation, "firebolt");
});

test("the preview follows inactive modules, missing templates and automatic recognition", async () => {
  const cold = () => save("cone", damage("cold"));
  const module = game.modules.get("autoanimations");
  try {
    module.active = false;
    assert.equal(await previewAndBuild(cold()), undefined);
    module.active = true;
    globalThis.Sequencer = { Database: { getEntry: path => !path.includes(".coneofcold.") } };
    assert.equal(await previewAndBuild(cold()), undefined);
    delete globalThis.Sequencer;
    globalThis.AutomatedAnimations = { AutorecManager: { getAutorecEntries: () => ({
      templatefx: [{ label: "Test Breath", menu: "templatefx" }]
    }) } };
    assert.equal(await previewAndBuild(cold()), undefined);
  } finally {
    module.active = true;
    delete globalThis.Sequencer;
    delete globalThis.AutomatedAnimations;
  }
});

test("Midi check damage works in both the original and exported field layouts", async () => {
  for (const block of [
    { "MIDI DAMAGE_PARTS": [damage("lightning")] },
    { AUTOMATION: { "midi-qol": { fields: { damage: { parts: [{ types: ["lightning"] }] } } } } }
  ]) {
    const result = parse({ Activities: [{ ACTIVITY_CHECK: { TARGETS: { "Template Type": "line" }, ...block } }] });
    assert.equal((await previewAndBuild(result))?.primary.video.animation, "lightningbolt");
  }
});
