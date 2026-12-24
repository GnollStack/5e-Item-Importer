import test from "node:test";
import assert from "node:assert/strict";
import { describeReferenceUuid } from "../scripts/itemReferenceResolver.js";

test("direct UUID lookups do not disclose hidden documents, parents, packs or denied name matches", async t => {
    const old = { game: globalThis.game, fromUuid: globalThis.fromUuid, fromUuidSync: globalThis.fromUuidSync };
    t.after(() => Object.assign(globalThis, old));
    const pack = { visible: false, title: "hidden compendium" };
    globalThis.game = { user: { id: "player" }, packs: new Map([["test.pack", pack]]) };
    const describe = uuid => describeReferenceUuid({ query: { embedded: true } }, uuid);
    const item = { uuid: "Item.example", documentName: "Item", type: "spell", name: "Test", visible: true };
    let document = item;
    globalThis.fromUuid = globalThis.fromUuidSync = () => document;
    assert.equal((await describe(item.uuid)).name, item.name);
    for (const restriction of [
        { visible: false }, { parent: { visible: false, name: "hidden parent" } },
        { testUserPermission: () => false }, { testUserPermission: () => { throw Error("not ready"); } },
        { pack: "test.pack" }
    ]) {
        document = { ...item, name: "hidden name", img: "hidden path", ...restriction };
        assert.equal(await describe(item.uuid), null);
    }
});
