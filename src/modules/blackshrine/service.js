// Chargement, publication et rafraîchissement des panneaux Black Shrine et
// Blue Battlefield. Toutes les fonctions qui lisent puis écrivent un panneau
// doivent être appelées à l'intérieur de `withLock` (voir store.js).
const path = require("path");
const { AttachmentBuilder, MessageFlags } = require("discord.js");
const logger = require("../../functions/utils/Logger.js");
const { getPlayersByIds } = require("../stuff/players.js");
const { KIND_SHRINE, KIND_SEA, loadBoardData, saveBoardData, listBoardData, withLock } = require("./store.js");
const { currentWeek, newWeek, weeksFrom } = require("./planning.js");
const { visibleIds, buildShrinePanel } = require("./panel.js");
const { advance, buildSeaPanel } = require("./battlefield.js");

const ASSETS_DIR = path.join(__dirname, "../../../assets/blackshrine");
const REFRESH_INTERVAL_MS = 45 * 1000;
const UNKNOWN_MESSAGE = 10008;
const UNKNOWN_CHANNEL = 10003;

// ---------- Black Shrine : état ----------

// Aligne les deux semaines suivies (en cours et suivante) sur la date du jour :
// la semaine terminée disparaît, son message est recyclé pour la nouvelle
// semaine à venir, et tout est marqué à republier.
function reconcile(board, week) {
    board.slots ??= {};
    const { slots } = board;
    const wanted = weeksFrom(week);
    const expired = Object.keys(slots)
        .filter((key) => !wanted.includes(key))
        .sort()
        .map((key) => {
            const slot = slots[key];
            delete slots[key];
            return slot;
        });
    for (const key of wanted) {
        if (!slots[key]) {
            slots[key] = { state: newWeek(key), message: expired.shift()?.message ?? null, dirty: true };
        }
    }
    if (board.current !== week || board.artwork !== "jigwi") {
        for (const slot of Object.values(slots)) slot.dirty = true;
        board.current = week;
        board.artwork = "jigwi";
    }
    return board;
}

async function loadShrineBoard(guildId) {
    const data = await loadBoardData(guildId, KIND_SHRINE);
    return data ? reconcile(data, currentWeek()) : null;
}

function saveShrineBoard(guildId, board) {
    return saveBoardData(guildId, KIND_SHRINE, board);
}

function createShrineBoard(channelId) {
    return reconcile({ channel: channelId, slots: {} }, currentWeek());
}

// ---------- Blue Battlefield : état ----------

async function loadSeaBoard(guildId) {
    const data = await loadBoardData(guildId, KIND_SEA);
    return data ? advance(data) : null;
}

function saveSeaBoard(guildId, board) {
    return saveBoardData(guildId, KIND_SEA, board);
}

function createSeaBoard(channelId) {
    return advance({ channel: channelId, message: null });
}

// ---------- Publication ----------

const V2 = MessageFlags.IsComponentsV2;

// Édite le message du panneau (en rejoignant l'image de couverture) ou le
// recrée s'il a été supprimé dans Discord. `holder.message` reçoit le nouvel id.
async function publishCard(client, channelId, holder, components, artwork) {
    const channel = await client.channels.fetch(channelId);
    const cover = () => new AttachmentBuilder(path.join(ASSETS_DIR, artwork), { name: artwork });

    if (holder.message) {
        try {
            await channel.messages.edit(holder.message, { components, files: [cover()], flags: V2 });
            return;
        } catch (error) {
            if (error.code !== UNKNOWN_MESSAGE) throw error;
        }
    }
    const sent = await channel.send({
        components,
        files: [cover()],
        flags: V2,
        allowedMentions: { parse: [] },
    });
    holder.message = sent.id;
}

// Les stats AP/DP sont un plus : si Supabase échoue, le panneau est publié sans.
async function loadStats(ids) {
    try {
        return await getPlayersByIds(ids);
    } catch (error) {
        logger.warn(`[blackshrine] stats AP/DP indisponibles : ${error.message}`);
        return new Map();
    }
}

async function publishShrine(client, guildId, board, force = false) {
    for (const week of weeksFrom(board.current)) {
        const slot = board.slots[week];
        if (!slot.dirty && !force) continue;
        const stats = await loadStats(visibleIds(slot.state));
        const components = buildShrinePanel(slot.state, week !== board.current, stats);
        await publishCard(client, board.channel, slot, components, "shrine.jpg");
        slot.dirty = false;
        await saveShrineBoard(guildId, board);
    }
}

async function publishSea(client, guildId, board) {
    await publishCard(client, board.channel, board, buildSeaPanel(board), "sea.jpg");
    board.dirty = false;
    await saveSeaBoard(guildId, board);
}

// Supprime les anciens panneaux après un déplacement. Best effort : un message
// ou un salon déjà disparu, ou une permission manquante, n'empêche pas le déplacement.
async function deleteMessages(client, channelId, messageIds) {
    const ids = messageIds.filter(Boolean);
    if (!ids.length) return;
    try {
        const channel = await client.channels.fetch(channelId);
        for (const id of ids) {
            await channel.messages.delete(id).catch((error) => {
                if (error.code !== UNKNOWN_MESSAGE) {
                    logger.warn(`[blackshrine] ancien panneau non supprimé (${error.code ?? error.message})`);
                }
            });
        }
    } catch (error) {
        if (error.code !== UNKNOWN_CHANNEL) logger.warn(`[blackshrine] ancien salon inaccessible (${error.code ?? error.message})`);
    }
}

// ---------- Boucle de rafraîchissement ----------

async function refreshTick(client) {
    await withLock(async () => {
        for (const { guildId, data } of await listBoardData(KIND_SHRINE)) {
            const board = reconcile(data, currentWeek());
            if (!Object.values(board.slots).some((slot) => slot.dirty)) continue;
            try {
                await publishShrine(client, guildId, board);
            } catch (error) {
                logger.warn(`[blackshrine] actualisation du panneau impossible (${error.code ?? error.message})`);
            }
        }
        for (const { guildId, data } of await listBoardData(KIND_SEA)) {
            const board = advance(data);
            if (!board.dirty) continue;
            try {
                await publishSea(client, guildId, board);
            } catch (error) {
                logger.warn(`[bluebattlefield] actualisation du panneau impossible (${error.code ?? error.message})`);
            }
        }
    });
}

function startBoardsRefresh(client) {
    const run = async () => {
        try {
            await refreshTick(client);
        } catch (error) {
            logger.error(`[blackshrine] boucle de rafraîchissement : ${error.message}`);
        }
    };
    run();
    setInterval(run, REFRESH_INTERVAL_MS).unref();
}

// Après un /gs modifier : marque à republier les semaines où le joueur apparaît,
// pour que ses AP/DP affichés sur le panneau soient à jour.
async function markPlayerDirty(guildId, playerId) {
    await withLock(async () => {
        const board = await loadShrineBoard(guildId);
        if (!board) return;
        let touched = false;
        for (const slot of Object.values(board.slots)) {
            const { groups, waiting, done } = slot.state;
            const present = waiting.includes(playerId) || done.includes(playerId)
                || groups.some((group) => group.members.includes(playerId));
            if (present && !slot.dirty) {
                slot.dirty = true;
                touched = true;
            }
        }
        if (touched) await saveShrineBoard(guildId, board);
    });
}

module.exports = {
    withLock,
    loadStats,
    reconcile,
    loadShrineBoard,
    saveShrineBoard,
    createShrineBoard,
    loadSeaBoard,
    saveSeaBoard,
    createSeaBoard,
    publishShrine,
    publishSea,
    deleteMessages,
    startBoardsRefresh,
    markPlayerDirty,
};
