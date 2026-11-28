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
            const channel = await service.withLock(async () => {
                let board = await service.loadShrineBoard(guildId);
                if (!board) {
                    board = service.createShrineBoard(channelId);
                    await service.saveShrineBoard(guildId, board);
                }
                try {
                    await service.publishShrine(client, guildId, board, true);
                } catch (error) {
                    // Ancien salon supprimé : on installe les panneaux ici.
                    if (error.code !== service.UNKNOWN_CHANNEL || board.channel === channelId) throw error;
                    board.channel = channelId;
                    for (const slot of Object.values(board.slots)) Object.assign(slot, { message: null, dirty: true });
                    await service.saveShrineBoard(guildId, board);
                    await service.publishShrine(client, guildId, board);
                }
                return board.channel;
            });
            await interaction.editReply(`Tu peux épingler les deux panneaux dans <#${channel}>.`);
        } catch (error) {
            logger.error(`[blackshrine] installation impossible : ${error.stack ?? error.message}`);
            await interaction.editReply("❌ Installation impossible. Vérifie les permissions du bot dans le salon (voir, envoyer des messages, joindre des fichiers).");
        }
    },
};
