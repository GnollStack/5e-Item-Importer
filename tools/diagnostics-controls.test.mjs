import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const root = fileURLToPath(new URL("../", import.meta.url));
const { id } = JSON.parse(await fs.readFile(path.join(root, "module.json"), "utf8"));

async function setup() {
    const gm = { id: "gm", isGM: true, active: true, name: "privateGM" };
    const player = { id: "owner", active: true, name: "privatePlayer" };
    const other = { id: "observer", active: true };
    const users = [gm, player, other];
    users.get = key => users.find(u => u.id === key);
    const messages = [], events = [], listeners = [];
    const socket = {
        on(channel, fn) { assert.equal(channel, "module." + id); listeners.push(fn); },
        emit(channel, data) { messages.push(data); }
    };
    const settings = { debug: true, enableMcpDiagnostics: true, presets: { key: "privatePreset" } };
    const game = {
        world: { id: "privateWorld" }, user: gm, users, socket, packs: [],
        settings: { get: (_, key) => settings[key] },
        modules: new Map(), version: "14.371", system: { id: "dnd5e", version: "6.1.2" }
    };
    let serial = 0;
    const state = { runs: 0, result: { success: true, tests: [{ name: "case", success: true }] } };
    const context = vm.createContext({
        game, canvas: { ready: true, scene: { name: "privateScene" } },
        foundry: { utils: { isNewerVersion: (a, b) => a.localeCompare(b, "en", { numeric: true }) > 0, randomID: () => "request" + ++serial } },
        console: { info: (...args) => events.push(args.join(" ")), warn() {}, error() {} },
        structuredClone, setTimeout, clearTimeout, window: { setTimeout, clearTimeout }
    });
    const cache = new Map();
    async function load(file) {
        if (!cache.has(file)) cache.set(file, fs.readFile(file, "utf8").then(source =>
            new vm.SourceTextModule(source, { context, identifier: file,
                async importModuleDynamically(specifier) {
                    assert.equal(specifier, "./diagnostics/runtimeSmokeTests.js");
                    const suite = new vm.SyntheticModule(["runRuntimeSmokeTests"], function () {
                        this.setExport("runRuntimeSmokeTests", async () => {
                            state.runs++;
                            if (state.error) throw state.error;
                            return state.result;
                        });
                    }, { context });
                    await suite.link(() => {});
                    await suite.evaluate();
                    return suite;
                }
            })));
        return cache.get(file);
    }
    const module = await load(path.join(root, "scripts/debugApi.js"));
    await module.link((specifier, parent) => load(path.resolve(path.dirname(parent.identifier), specifier)));
    await module.evaluate();
    const api = module.namespace.createDiagnosticsApi({});
    game.modules.set(id, { active: true, api: { diagnostics: api } });
    assert.equal(listeners.length, 1);
    return { api, context, load, game, settings, gm, player, other, events, state, messages, deliver: listeners[0] };
}

test("concurrent smoke IDs are per call and legacy smoke remains quiet", async () => {
    const { api, events } = await setup();
    const ids = ["one", "x-2_".repeat(20)];
    const runs = await Promise.all(ids.map(runId => api.runSmokeTests({ runId })));
    for (const [i, run] of runs.entries()) {
        assert.equal(run.success, true);
        assert.equal(run.runId, ids[i]);
    }
    assert.equal((await api.runSmokeTests()).success, true);
    assert.deepEqual(events.sort(), ids.map(key => id + " | runSmokeTests | " + key + " | passed").sort());
});

test("bad IDs and unknown suites cannot silently run the runtime suite", async () => {
    const { api, events, state } = await setup();
    for (const runId of [null, 5, "", "x\n", " ", ["id"], "x".repeat(81)]) {
        assert.equal((await api.runSmokeTests({ runId })).success, false);
    }
    assert.equal(events.length, 0);
    const result = await api.runSmokeTests({ suite: "missing", runId: "named" });
    assert.equal(result.success, false);
    assert.equal(result.runId, "named");
    assert.equal(state.runs, 0);
});

test("a thrown check, an empty suite and a failed check stay failed and correlated", async () => {
    const { api, state, events } = await setup();
    state.error = new Error("privateDetail");
    for (const key of ["throw", "empty", "fail"]) {
        if (key !== "throw") {
            state.error = null;
            state.result = { success: true, tests: key === "empty" ? [] : [{ success: false }] };
        }
        const result = await api.runSmokeTests({ runId: key });
        assert.equal(result.success, false);
        assert.equal(result.runId, key);
        assert.equal(events.shift(), id + " | runSmokeTests | " + key + " | failed");
    }
    assert.equal(events.length, 0);
});

test("inactive, player and closed debug gates deny before action work", async () => {
    const { api, gm, player, game, state, settings, events } = await setup();
    for (const user of [player, { ...gm, active: false }, { ...gm, active: undefined }, gm]) {
        game.user = user;
        if (user === gm) settings.debug = false;
        assert.equal((await api.runSmokeTests({ runId: "off" })).available, false);
        assert.equal((await api.collectClientDiagnostics({ includeSelf: false })).available, false);
    }
    assert.equal(state.runs, 0);
    assert.equal(events.length, 0);
});

test("only authenticated GM requests receive a compact broadcast with no private state", async () => {
    const { game, player, gm, settings, messages, deliver } = await setup();
    game.user = player;
    const req = { moduleId: id, type: "diagnostics.collect.request", requestId: "r", requesterId: gm.id };
    for (const sender of [undefined, player.id, "unknown"]) await deliver(req, sender);
    gm.active = false;
    await deliver(req, gm.id);
    gm.active = true;
    settings.enableMcpDiagnostics = false;
    await deliver(req, gm.id);
    settings.enableMcpDiagnostics = true;
    await deliver({ ...req, requestId: {} }, gm.id);
    assert.equal(messages.length, 0);
    await deliver(req, gm.id);
    assert.equal(messages.length, 1);
    assert.doesNotMatch(JSON.stringify(messages), /private|presets|controlledTokens/i);
    assert.equal(messages[0].snapshot.user.id, player.id);
    assert.equal(messages[0].snapshot.scene.ready, true);
});

test("self cannot replace a missing peer, and only a first matching reply counts", async () => {
    const { api, game, player, gm, other, messages, deliver } = await setup();
    const collection = api.collectClientDiagnostics({ timeoutMs: 500 });
    const request = messages.shift();
    const answer = async user => {
        game.user = user;
        await deliver(request, gm.id);
        game.user = gm;
        return messages.shift();
    };
    const a = await answer(player), b = await answer(other);
    await deliver({ ...b, snapshot: a.snapshot }, other.id);
    await deliver(b, player.id);
    await deliver({ ...b, snapshot: { ...b.snapshot, requestId: "old" } }, other.id);
    await deliver(a, player.id);
    await new Promise(resolve => setTimeout(resolve, 5));
    await deliver({ ...a, snapshot: { ...a.snapshot, extra: "privateExtra" } }, player.id);
    await deliver(b, other.id);
    const result = await collection;
    assert.equal(result.success, true);
    assert.equal(result.responded, 3);
    assert.equal(result.missingActiveUsers.length, 0);
    assert.doesNotMatch(JSON.stringify(result), /privateExtra/);
});

test("exclusion of self is intentional and missing client evidence never passes", async () => {
    const { api, game, player, other } = await setup();
    other.active = false;
    const partial = await api.collectClientDiagnostics({ includeSelf: false, timeoutMs: 500 });
    assert.equal(partial.success, false);
    assert.deepEqual(Array.from(partial.missingActiveUsers, u => u.id), [player.id]);
    player.active = false;
    const none = await api.collectClientDiagnostics({ includeSelf: false });
    assert.equal(none.success, false);
    assert.equal(none.responded, 0);
    assert.equal(none.missingActiveUsers.length, 0);
    assert.equal((await api.collectClientDiagnostics()).responded, 1);
});

test("asset diagnostics detect declaration drift on an otherwise valid manifest", async () => {
    const { api, context } = await setup();
    const manifest = JSON.parse(await fs.readFile(path.join(root, "module.json"), "utf8"));
    context.fetch = async (url, options) => {
        assert.equal(url, "modules/" + id + "/module.json#foundry-mcp-asset-check");
        assert.equal(options.cache, "no-store");
        return { ok: true, status: 200, json: async () => manifest };
    };
    const check = () => api.validateAssets({ maxChecks: 1 });
    assert.equal((await check()).success, true);
    manifest.compatibility.verified = "14.370";
    manifest.relationships.systems.find(x => x.id === "dnd5e").compatibility.verified = "6.1.1";
    const broken = await check();
    assert.deepEqual(Array.from(broken.errors, e => e.code), ["manifest-foundry-compatibility", "manifest-dnd5e-compatibility"]);
});

async function fixtureSetup() {
    const h = await setup();
    const items = h.game.items = new Map();
    h.context.canvas.scene.id = "scene";
    const StubItem = { deleteDocuments: async ids => ids.forEach(key => items.delete(key)) };
    h.context.CONFIG = { Item: { documentClass: StubItem } };
    h.context.Item = StubItem;
    const prefix = id.toUpperCase() + "-MCP-FIXTURE";
    const add = (key, runId, changes = {}) => {
        const name = prefix + " " + runId + " Item";
        const marker = { runId, fixtureName: name, worldId: h.game.world.id, sceneId: "scene", ...changes };
        items.set(key, { id: key, name, _source: { name }, getFlag: () => marker });
    };
    return { ...h, items, add, StubItem, clean: runId => h.api.cleanupFixtures({ runId, confirmMutation: true }) };
}

test("invalid or unscoped cleanup never widens to every run", async () => {
    const { clean, add, items } = await fixtureSetup();
    add("mine", "a");
    add("peer", "b");
    for (const value of [undefined, "", null, " a ", ["a"], "bad.id", "x".repeat(81)]) {
        assert.equal((await clean(value)).success, false);
        assert.equal(items.size, 2);
    }
    assert.equal((await clean("a")).success, true);
    assert.deepEqual([...items.keys()], ["peer"]);
});

test("a malformed marker, changed world or survivor cannot yield a deletion receipt", async () => {
    const { clean, add, items, StubItem } = await fixtureSetup();
    add("bad", "b", { fixtureName: "invalid" });
    add("otherworld", "c", { worldId: "not-here" });
    add("alive", "a");
    StubItem.deleteDocuments = async () => {};
    const result = await clean("a");
    assert.equal(result.success, false);
    assert.equal(result.deletedIds.length, 0);
    assert.equal((await clean("b")).success, false);
    assert.equal((await clean("c")).success, false);
    assert.equal(items.size, 3);
});

test("automation refuses an occupied run, unrecognized suite or malformed ID before writing", async () => {
    const { api, add, items } = await fixtureSetup();
    add("held", "a");
    for (const input of [{ runId: "a" }, { runId: " a " }, { runId: ["a"] }, { suite: "unknown" }]) {
        const result = await api.runAutomation({ ...input, confirmMutation: true });
        assert.equal(result.success, false);
        assert.match(result.errors.join(" "), /runId|suite/);
        assert.equal(items.size, 1);
    }
});

test("a failed view and close restore absent options, stored preferences and singleton independently", async () => {
    const { game, context, load } = await setup();
    const prefix = id === "5e-item-importer" ? "ii" : "ai";
    const key = id + ".view.v1." + game.world.id + "." + game.user.id;
    const storage = new Map([[key, "original"], [id + ".other", "keep"]]);
    const original = [...storage].sort();
    context.localStorage = {
        getItem: k => storage.get(k) ?? null, setItem: (k, v) => storage.set(k, v),
        removeItem: k => storage.delete(k)
    };
    game.settings.storage = new Map([["client", context.localStorage]]);
    game.settings.get = (_, k) => JSON.parse(storage.get(id + "." + k) ?? "true");
    game.settings.set = async (_, k, v) => storage.set(id + "." + k, JSON.stringify(v));
    game.items = game.actors = game.scenes = { contents: [] };
    const fixture = await load(path.join(root, "scripts/diagnostics/importViewFixtures.js"));
    await fixture.link((specifier, parent) => load(path.resolve(path.dirname(parent.identifier), specifier)));
    await fixture.evaluate();
    class Window {
        static instance = "saved";
        constructor() { Window.instance = this; }
        async render() {
            await game.settings.set(id, "autoParse", false);
            storage.set(key, "changed");
            throw new Error("fixture render stopped");
        }
        async close() { throw new Error("fixture close stopped"); }
    }
    const result = await fixture.namespace.runImportViewFixtures({ Window, moduleId: id, prefix });
    assert.equal(result.success, false);
    assert.equal(result.checks.filter(c => !c.success).length, 2);
    assert.deepEqual([...storage].sort(), original);
    assert.equal(Window.instance, "saved");
});

test("revoking access during collection drops the partial result", async () => {
    const { api, settings } = await setup();
    const result = api.collectClientDiagnostics({ timeoutMs: 500 });
    settings.enableMcpDiagnostics = false;
    const after = await result;
    assert.equal(after.available, false);
    assert.equal(after.clients, undefined);
});
