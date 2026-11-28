const { supabase } = require("../../functions/utils/supabase.js");

const TABLE = "bot_boards";
const KIND_SHRINE = "blackshrine";
const KIND_SEA = "bluebattlefield";

function unwrap(operation, { data, error }) {
    if (error) {
        const wrapped = new Error(`[bot_boards] ${operation} a échoué : ${error.message}`);
        wrapped.cause = error;
        throw wrapped;
    }
    return data;
}

async function loadBoardData(guildId, kind) {
    const row = unwrap(
        "loadBoardData",
        await supabase.from(TABLE).select("data").eq("guild_id", guildId).eq("kind", kind).maybeSingle()
    );
    return row?.data ?? null;
}

async function saveBoardData(guildId, kind, data) {
    unwrap(
        "saveBoardData",
        await supabase.from(TABLE).upsert(
            { guild_id: guildId, kind, data, updated_at: new Date().toISOString() },
            { onConflict: "guild_id,kind" }
        )
    );
}

async function listBoardData(kind) {
    const rows = unwrap("listBoardData", await supabase.from(TABLE).select("guild_id, data").eq("kind", kind));
    return (rows ?? []).map((row) => ({ guildId: row.guild_id, data: row.data }));
}

// Les panneaux sont lus, modifiés puis réécrits en entier : un verrou unique
// évite que deux interactions simultanées s'écrasent mutuellement.
let tail = Promise.resolve();
function withLock(task) {
    const run = tail.then(task);
    tail = run.catch(() => {});
    return run;
}

module.exports = { KIND_SHRINE, KIND_SEA, loadBoardData, saveBoardData, listBoardData, withLock };
