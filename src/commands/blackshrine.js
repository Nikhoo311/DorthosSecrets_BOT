const { InteractionContextType, SlashCommandBuilder, MessageFlags } = require("discord.js");
const { hasOfficierRole } = require("../modules/stuff/players.js");
const { getGuildConfiguration } = require("../modules/configuration/configuration.js");
const service = require("../modules/blackshrine/service.js");
const logger = require("../functions/utils/Logger.js");

module.exports = {
    name: "blackshrine",
    active: true,
    data: new SlashCommandBuilder()
        .setName("blackshrine")
        .setDescription("Installer ou actualiser les panneaux Black Shrine dans ce salon")
        .setContexts(InteractionContextType.Guild),
    async execute(interaction) {
        const configuration = await getGuildConfiguration(interaction.guildId);
        if (!hasOfficierRole(interaction.member, configuration.officerRoleIds)) {
            await interaction.reply({
                content: "❌ Seuls les officiers peuvent installer le panneau Black Shrine.",
                flags: MessageFlags.Ephemeral,
            });
            return;
        }

        await interaction.deferReply({ flags: MessageFlags.Ephemeral });
        const { guildId, channelId, client } = interaction;
        try {
            await service.withLock(async () => {
                let board = await service.loadShrineBoard(guildId);
                if (!board) {
                    board = service.createShrineBoard(channelId);
                    await service.saveShrineBoard(guildId, board);
                }
                // Relancée dans un autre salon : les panneaux se déplacent ici.
                // Rien n'est enregistré avant la réussite de la publication.
                const previous = board.channel !== channelId
                    ? { channel: board.channel, messages: Object.values(board.slots).map((slot) => slot.message) }
                    : null;
                if (previous) {
                    board.channel = channelId;
                    for (const slot of Object.values(board.slots)) Object.assign(slot, { message: null, dirty: true });
                }
                await service.publishShrine(client, guildId, board, true);
                if (previous) await service.deleteMessages(client, previous.channel, previous.messages);
            });
            await interaction.editReply(`Tu peux épingler les deux panneaux dans <#${channelId}>.`);
        } catch (error) {
            logger.error(`[blackshrine] installation impossible : ${error.stack ?? error.message}`);
            await interaction.editReply("❌ Installation impossible. Vérifie les permissions du bot dans le salon (voir, envoyer des messages, joindre des fichiers).");
        }
    },
};
