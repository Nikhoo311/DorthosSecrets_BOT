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
            await service.withLock(async () => {
                const board = (await service.loadSeaBoard(guildId)) ?? service.createSeaBoard(channelId);
                // Relancée dans un autre salon : le panneau se déplace ici.
                const previous = board.channel !== channelId ? { channel: board.channel, message: board.message } : null;
                if (previous) Object.assign(board, { channel: channelId, message: null });
                board.dirty = true;
                await service.publishSea(client, guildId, board);
                if (previous) await service.deleteMessages(client, previous.channel, [previous.message]);
            });
            await interaction.editReply(`Les inscriptions Blue Battlefield sont prêtes dans <#${channelId}>.`);
        } catch (error) {
            logger.error(`[bluebattlefield] installation impossible : ${error.stack ?? error.message}`);
            await interaction.editReply("❌ Installation impossible. Vérifie les permissions du bot dans le salon (voir, envoyer des messages, joindre des fichiers).");
        }
    },
};
