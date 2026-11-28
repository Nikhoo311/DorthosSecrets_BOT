const { InteractionContextType, SlashCommandBuilder, MessageFlags } = require("discord.js");
const { hasOfficierRole } = require("../modules/stuff/players.js");
const { getGuildConfiguration } = require("../modules/configuration/configuration.js");
const service = require("../modules/blackshrine/service.js");
const logger = require("../functions/utils/Logger.js");

module.exports = {
    name: "bluebattlefield",
    active: true,
    data: new SlashCommandBuilder()
        .setName("bluebattlefield")
        .setDescription("Installer les inscriptions navales quotidiennes dans ce salon")
        .setContexts(InteractionContextType.Guild),
    async execute(interaction) {
        const configuration = await getGuildConfiguration(interaction.guildId);
        if (!hasOfficierRole(interaction.member, configuration.officerRoleIds)) {
            await interaction.reply({
                content: "❌ Seuls les officiers peuvent installer le panneau Blue Battlefield.",
                flags: MessageFlags.Ephemeral,
            });
            return;
        }

        await interaction.deferReply({ flags: MessageFlags.Ephemeral });
        const { guildId, channelId, client } = interaction;
        try {
            const channel = await service.withLock(async () => {
                const board = (await service.loadSeaBoard(guildId)) ?? service.createSeaBoard(channelId);
                board.dirty = true;
                await service.saveSeaBoard(guildId, board);
                try {
                    await service.publishSea(client, guildId, board);
                } catch (error) {
                    if (error.code !== service.UNKNOWN_CHANNEL || board.channel === channelId) throw error;
                    Object.assign(board, { channel: channelId, message: null });
                    await service.saveSeaBoard(guildId, board);
                    await service.publishSea(client, guildId, board);
                }
                return board.channel;
            });
            await interaction.editReply(`Les inscriptions Blue Battlefield sont prêtes dans <#${channel}>.`);
        } catch (error) {
            logger.error(`[bluebattlefield] installation impossible : ${error.stack ?? error.message}`);
            await interaction.editReply("❌ Installation impossible. Vérifie les permissions du bot dans le salon (voir, envoyer des messages, joindre des fichiers).");
        }
    },
};
