// Called inside the importer's existing active GM, debug and world gates.
const validId = value => typeof value === "string" && /^[A-Za-z0-9_-]{1,80}$/.test(value);

export async function runIdentifiedSmoke(moduleId, args, runSuite) {
    const runId = args?.runId;
    if (runId !== undefined && !validId(runId)) {
        return { available: true, success: false, errors: ["Invalid smoke runId."] };
    }
    const suite = args?.suite === undefined ? "runtime" : args.suite;
    let result;
    try {
        result = ["runtime", "catalog", "native", "full"].includes(suite)
            ? await runSuite(suite)
            : { available: true, success: false, errors: ["Unknown smoke suite."] };
    } catch (error) {
        result = { available: true, success: false, suite, errors: ["Smoke suite threw an exception."],
            detail: String(error?.message ?? error).slice(0, 500) };
    }
    if (runId === undefined) return result;
    const outcome = result.success === true ? "passed" : "failed";
    console.info(moduleId + " | runSmokeTests | " + runId + " | " + outcome);
    return { ...result, runId };
}

export function checksPassed(result) {
    const checks = result?.tests ?? result?.results;
    return result?.success === true && Array.isArray(checks) && checks.length > 0
        && checks.every(check => (check?.pass ?? check?.success ?? check?.passed) === true);
}

// A module socket broadcasts to all connected clients. Build a separate payload
// from primitives instead of sending local settings, scene data or presets.
export function createClientCollector({ moduleId, getSetting, getAvailability, summarizeUser, createClientSnapshot }) {
    const channel = "module." + moduleId;
    const request = "diagnostics.collect.request";
    const response = "diagnostics.collect.response";
    const pending = new Map();
    let currentSocket;

    function receive(payload, senderId) {
        if (payload?.moduleId !== moduleId || !validId(payload.requestId) || !senderId) return;
        const sender = game.users?.get(senderId);
        if (sender?.active !== true || game.user?.active !== true || game.user.id === senderId) return;
        if (getSetting("enableMcpDiagnostics", false) !== true) return;
        const { requestId, requesterId } = payload;
        if (payload.type === request) {
            if (!sender.isGM || senderId !== requesterId) return;
            currentSocket.emit(channel, {
                moduleId, type: response, requestId, requesterId, responderId: game.user.id,
                snapshot: {
                    requestId, user: { id: game.user.id }, scene: { ready: canvas?.ready === true },
                    moduleState: { active: game.modules.get(moduleId)?.active === true },
                    settings: { debugLogging: getSetting("debug", false) === true, enableMcpDiagnostics: true }
                }
            });
            return;
        }
        if (payload.type !== response || requesterId !== game.user.id || payload.responderId !== senderId) return;
        const call = pending.get(requestId);
        if (call?.requesterId !== requesterId || !call.remaining.has(senderId) || !getAvailability().available) return;
        const snapshot = payload.snapshot;
        if (snapshot?.requestId !== requestId || snapshot?.user?.id !== senderId
            || typeof snapshot.scene?.ready !== "boolean" || typeof snapshot.moduleState?.active !== "boolean"
            || typeof snapshot.settings?.debugLogging !== "boolean" || snapshot.settings.enableMcpDiagnostics !== true) return;
        call.responses.set(senderId, {
            requestId, user: summarizeUser(sender), scene: { ready: snapshot.scene.ready },
            settings: { debugLogging: snapshot.settings.debugLogging, enableMcpDiagnostics: true },
            moduleState: { active: snapshot.moduleState.active }
        });
        call.remaining.delete(senderId);
        if (!call.remaining.size) call.resolve();
    }

    function register(socket) {
        if (!socket?.on) return false;
        if (socket !== currentSocket) {
            currentSocket?.off?.(channel, receive);
            socket.on(channel, receive);
            currentSocket = socket;
        }
        return true;
    }

    async function collect({ includeSelf = true, timeoutMs = 3000 } = {}) {
        includeSelf = includeSelf !== false;
        const value = Number(timeoutMs);
        timeoutMs = Number.isFinite(value) ? Math.max(500, Math.min(Math.floor(value), 10000)) : 3000;
        const requesterId = game.user.id;
        const requestId = foundry.utils.randomID();
        const active = Array.from(game.users.values()).filter(user => user.active === true);
        const remaining = new Set(active.map(user => user.id).filter(id => id !== requesterId));
        const responses = new Map();
        if (includeSelf) responses.set(requesterId, createClientSnapshot({ requestId }));
        if (remaining.size && register(game.socket)) {
            if (pending.has(requestId)) throw new Error("Duplicate diagnostics collection ID.");
            let timer;
            try {
                const done = new Promise(resolve => {
                    pending.set(requestId, { requesterId, remaining, responses, resolve });
                    timer = setTimeout(resolve, timeoutMs);
                });
                currentSocket.emit(channel, { moduleId, type: request, requestId, requesterId });
                await done;
            } finally {
                clearTimeout(timer);
                pending.delete(requestId);
            }
        }
        if (!getAvailability().available || game.user.id !== requesterId) {
            return { available: false, success: false, reason: "Diagnostics access changed during collection." };
        }
        const success = !remaining.size && responses.size > 0;
        return {
            success, available: true, status: success ? "passed" : "inconclusive",
            requestId, timeoutMs, includeSelf, responded: responses.size, clients: Array.from(responses.values()),
            activeUsers: active.map(summarizeUser),
            missingActiveUsers: active.filter(u => remaining.has(u.id)).map(summarizeUser)
        };
    }

    return { register, collect, get registered() { return Boolean(currentSocket); } };
}
