// Réactions aux boutons, menus et modals des panneaux (portées de bot.py).
const {
    LabelBuilder,
    MessageFlags,
    ModalBuilder,
    TextInputBuilder,
    TextInputStyle,
} = require("discord.js");
const logger = require("../../functions/utils/Logger.js");
const { MODES, PlanningError, change, formatDayMonth } = require("./planning.js");
const { STATUS_OPTIONS, buildRosterPage, rosterIds, buildStatusMenu } = require("./panel.js");
const { register, position } = require("./battlefield.js");
const service = require("./service.js");

const EPHEMERAL = MessageFlags.Ephemeral;
const NO_MENTIONS = { parse: [] };

function safeReply(interaction, content) {
    const payload = { content, allowedMentions: NO_MENTIONS };
    if (interaction.deferred || interaction.replied) return interaction.editReply(payload);
    return interaction.reply({ ...payload, flags: EPHEMERAL });
}

async function failSafely(interaction, label, error) {
    logger.error(`[${label}] ${error.stack ?? error.message}`);
    await safeReply(interaction, "❌ Une erreur est survenue, réessaie dans quelques secondes.").catch(() => {});
}

function checkSlot(board, week, messageId) {
    const slot = board?.slots[week];
    if (!slot || slot.message !== messageId) {
        throw new PlanningError("Ce créneau a expiré. Choisis le panneau du dimanche souhaité.");
    }
    return slot;
}

function buildSlotModal(week, messageId, mode) {
    const input = new TextInputBuilder()
        .setCustomId("slot")
        .setStyle(TextInputStyle.Short)
        .setPlaceholder("21 h 30")
        .setMaxLength(12)
        .setRequired(true);
    return new ModalBuilder()
        .setCustomId(`shrine-slot:${week}:${messageId}:${mode}`)
        .setTitle(`Dim. ${formatDayMonth(week)} · ${MODES[mode]}`.slice(0, 45))
        .addLabelComponents(
            new LabelBuilder().setLabel("Heure de départ (heure de Paris)").setTextInputComponent(input)
        );
}

// Applique l'action d'un joueur, republie le panneau et répond en privé.
async function applyChange(interaction, week, messageId, action, value, mode = null) {
    await interaction.deferReply({ flags: EPHEMERAL });
    const { guildId, user } = interaction;
    let reply;
    try {
        await service.withLock(async () => {
            const board = await service.loadShrineBoard(guildId);
            try {
                const slot = checkSlot(board, week, messageId);
                const { state } = slot;
                if (action === "page") {
                    const last = Math.floor((state.groups.length - 1) / 3);
                    state.page = Math.max(0, Math.min(Number.parseInt(value, 10) || 0, last));
                    reply = "Page actualisée.";
                } else {
                    if (action === "done" && week !== board.current) {
                        throw new PlanningError("Tu pourras marquer tes runs comme faits à partir de dimanche.");
                    }
                    reply = change(state, user.id, action, value, mode);
                }
                slot.dirty = true;
                await service.saveShrineBoard(guildId, board);
                try {
                    await service.publishShrine(interaction.client, guildId, board);
                } catch (error) {
                    logger.warn(`[blackshrine] publication différée : ${error.code ?? error.message}`);
                    reply += " L’affichage sera réessayé automatiquement.";
                }
            } catch (error) {
                if (!(error instanceof PlanningError)) throw error;
                reply = error.message;
            }
        });
        await safeReply(interaction, reply);
    } catch (error) {
        await failSafely(interaction, "blackshrine", error);
    }
}

// Boutons et menu `shrine:<semaine>:<action>[:args]` (le menu de statut est éphémère,
// il porte donc l'id du panneau dans son custom_id).
async function onShrineComponent(interaction) {
    try {
        const [, week, action, ...args] = interaction.customId.split(":");
        const messageId = action === "pick" || action === "roster" ? args[0] : interaction.message.id;

        const board = await service.loadShrineBoard(interaction.guildId);
        let slot;
        try {
            slot = checkSlot(board, week, messageId);
        } catch (error) {
            return interaction.reply({ content: error.message, flags: EPHEMERAL });
        }

        if (action === "create") {
            if (MODES[args[0]]) return interaction.showModal(buildSlotModal(week, messageId, args[0]));
            return interaction.reply({
                content: "Utilise Créer · Difficile ou Créer · Normal sur le panneau actualisé.",
                flags: EPHEMERAL,
            });
        }

        if (action === "list" || action === "roster") {
            const page = action === "roster" ? Number.parseInt(args[1], 10) || 0 : 0;
            const stats = await service.loadStats(rosterIds(slot.state, page));
            const payload = { ...buildRosterPage(slot.state, messageId, page, stats), allowedMentions: NO_MENTIONS };
            if (action === "roster") return interaction.update(payload);
            return interaction.reply({ ...payload, flags: EPHEMERAL });
        }

        if (action === "status") {
            return interaction.reply({
                content: `Ton statut pour le dimanche ${formatDayMonth(week)}`,
                components: [buildStatusMenu(week, messageId, week !== board.current)],
                flags: EPHEMERAL,
            });
        }

        let chosen = action;
        if (action === "pick") {
            chosen = interaction.values[0];
            if (!STATUS_OPTIONS.some((option) => option.value === chosen)) {
                return interaction.reply({ content: "Action inconnue.", flags: EPHEMERAL });
            }
        }
        return applyChange(interaction, week, messageId, chosen, args[0] ?? null);
    } catch (error) {
        return failSafely(interaction, "blackshrine", error);
    }
}

async function onShrineSlotModal(interaction) {
    const [, week, messageId, mode] = interaction.customId.split(":");
    return applyChange(interaction, week, messageId, "create", interaction.fields.getTextInputValue("slot"), mode);
}

// Menu de poste et boutons `blue:<jour>:<action>`.
async function onBlueComponent(interaction) {
    await interaction.deferReply({ flags: EPHEMERAL });
    const [, day, action] = interaction.customId.split(":");
    const { guildId, user } = interaction;
    let reply;
    try {
        await service.withLock(async () => {
            const board = await service.loadSeaBoard(guildId);
            if (!board || day !== board.day || board.message !== interaction.message.id) {
                reply = "Cette sortie est passée. Utilise la date affichée sur le panneau actuel.";
            } else if (action === "position") {
                reply = position(board, user.id);
            } else {
                const role = action === "role" ? interaction.values[0] : action;
                try {
                    reply = register(board, user.id, role);
                } catch (error) {
                    if (!(error instanceof PlanningError)) throw error;
                    reply = error.message;
                    return;
                }
                board.dirty = true;
                await service.saveSeaBoard(guildId, board);
                try {
                    await service.publishSea(interaction.client, guildId, board);
                } catch (error) {
                    logger.warn(`[bluebattlefield] publication différée : ${error.code ?? error.message}`);
                    reply += " Le panneau sera actualisé automatiquement.";
                }
            }
        });
        await safeReply(interaction, reply);
    } catch (error) {
        await failSafely(interaction, "bluebattlefield", error);
    }
}

module.exports = { onShrineComponent, onShrineSlotModal, onBlueComponent };
