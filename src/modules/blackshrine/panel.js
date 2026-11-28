// Rendu Components V2 du panneau Black Shrine (porté de bot.py).
const {
    ActionRowBuilder,
    ButtonBuilder,
    ButtonStyle,
    ContainerBuilder,
    MediaGalleryBuilder,
    MediaGalleryItemBuilder,
    SectionBuilder,
    SeparatorBuilder,
    StringSelectMenuBuilder,
    TextDisplayBuilder,
} = require("discord.js");
const { MODES, GROUP_SIZE, formatDayMonth } = require("./planning.js");

const ACCENT_HARD = 0xb94738;
const ACCENT_NORMAL = 0xc8a86e;
const ACCENT_SUMMARY = 0x677799;
const GROUPS_PER_PAGE = 3;
const EXCERPT_SIZE = 6;
const ROSTER_PAGE_SIZE = 20;

const STATUS_OPTIONS = [
    { label: "Je cherche un groupe / À faire", value: "todo" },
    { label: "J’ai fait mes Black Shrine", value: "done" },
    { label: "Quitter mon groupe", value: "leave" },
    { label: "Retirer ma recherche", value: "withdraw" },
];

function text(content) {
    return new TextDisplayBuilder().setContent(content);
}

function button(week, label, action, style = ButtonStyle.Secondary, disabled = false) {
    return new ButtonBuilder()
        .setCustomId(`shrine:${week}:${action}`)
        .setLabel(label)
        .setStyle(style)
        .setDisabled(disabled);
}

// "<@id> · ⚔️312 🛡️410" : les stats viennent de la table `players` et sont
// simplement omises pour un joueur qui n'a pas encore renseigné son stuff.
function withStats(id, stats) {
    const player = stats?.get(id);
    return player ? `<@${id}> · ⚔️${player.ap} 🛡️${player.dp}` : `<@${id}>`;
}

function excerpt(ids, stats) {
    if (!ids.length) return "Personne pour le moment";
    const lines = ids.slice(0, EXCERPT_SIZE).map((id) => withStats(id, stats));
    if (ids.length > EXCERPT_SIZE) lines.push(`+${ids.length - EXCERPT_SIZE}`);
    return lines.join("\n");
}

function pageOf(state) {
    const pages = Math.max(1, Math.ceil(state.groups.length / GROUPS_PER_PAGE));
    return { pages, page: Math.min(state.page, pages - 1) };
}

// Joueurs dont le panneau affichera les stats : sert à les charger en une requête.
function visibleIds(state) {
    const { page } = pageOf(state);
    const shown = state.groups.slice(page * GROUPS_PER_PAGE, (page + 1) * GROUPS_PER_PAGE);
    return [
        ...shown.flatMap((group) => group.members),
        ...state.waiting.slice(0, EXCERPT_SIZE),
        ...state.done.slice(0, EXCERPT_SIZE),
    ];
}

function buildShrinePanel(state, upcoming, stats) {
    const { week, groups, waiting, done } = state;
    const { pages, page } = pageOf(state);

    const header = new ContainerBuilder()
        .setAccentColor(ACCENT_HARD)
        .addMediaGalleryComponents(
            new MediaGalleryBuilder().addItems(
                new MediaGalleryItemBuilder()
                    .setURL("attachment://shrine.jpg")
                    .setDescription("Jigwi en flammes dans le Sanctuaire noir de Hwanghae · Pearl Abyss")
            )
        )
        .addTextDisplayComponents(
            text(
                `-# HWANGHAE  /  ${upcoming ? "PRÉINSCRIPTIONS" : "SUIVI DE LA SEMAINE"}\n` +
                `## Dimanche ${formatDayMonth(week)} · Black Shrine\n` +
                `${MODES.hard}   |   ${MODES.normal}\n-# Horaires de Paris`
            )
        )
        .addActionRowComponents(
            new ActionRowBuilder().addComponents(
                button(week, "Créer · Difficile", "create:hard", ButtonStyle.Primary),
                button(week, "Créer · Normal", "create:normal"),
                button(week, "Mon statut", "status"),
            )
        );

    const components = [header];

    for (const group of groups.slice(page * GROUPS_PER_PAGE, (page + 1) * GROUPS_PER_PAGE)) {
        const { members } = group;
        const full = members.length === GROUP_SIZE;
        const openSlots = GROUP_SIZE - members.length;
        const title = group.title.replace(`Dimanche ${formatDayMonth(week)} à `, "");
        const places = full ? "Complet" : `${openSlots} place${openSlots > 1 ? "s" : ""} libre${openSlots > 1 ? "s" : ""}`;
        const roster = members.map((id) => `${done.includes(id) ? "✅" : "◷"} ${withStats(id, stats)}`).join("\n");

        components.push(
            new ContainerBuilder()
                .setAccentColor(group.mode === "hard" ? ACCENT_HARD : ACCENT_NORMAL)
                .addSectionComponents(
                    new SectionBuilder()
                        .addTextDisplayComponents(
                            text(
                                `-# GROUPE ${group.id}   /   ${members.length} SUR ${GROUP_SIZE}\n` +
                                `### ${title} · ${MODES[group.mode]}\n` +
                                `${"●".repeat(members.length)}${"○".repeat(openSlots)}   ${places}`
                            )
                        )
                        .setButtonAccessory(
                            button(week, full ? "Complet" : "Rejoindre", `join:${group.id}`, ButtonStyle.Success, full)
                        )
                )
                .addSeparatorComponents(new SeparatorBuilder())
                .addTextDisplayComponents(text(roster))
        );
    }

    if (!groups.length) {
        components.push(text("Aucun créneau proposé. Crée le premier groupe ou signale que tu cherches une place."));
    }

    if (pages > 1) {
        components.push(
            new ActionRowBuilder().addComponents(
                button(week, "Précédent", `page:${page - 1}`, ButtonStyle.Secondary, page === 0),
                button(week, `${page + 1} / ${pages}`, "noop", ButtonStyle.Secondary, true),
                button(week, "Suivant", `page:${page + 1}`, ButtonStyle.Secondary, page === pages - 1),
            )
        );
    }

    let summaryText = `**Cherchent un groupe · ${waiting.length}**\n${excerpt(waiting, stats)}`;
    if (!upcoming) {
        summaryText += `\n\n**Semaine faite · ${done.length}**\n${excerpt(done, stats)}\n-# ◷ À faire   ·   ✅ Semaine faite`;
    }
    const summary = new ContainerBuilder().setAccentColor(ACCENT_SUMMARY).addTextDisplayComponents(text(summaryText));
    if (Math.max(waiting.length, done.length) > EXCERPT_SIZE) {
        summary.addActionRowComponents(
            new ActionRowBuilder().addComponents(button(week, "Voir tous les joueurs", "list"))
        );
    }
    components.push(summary);

    return components;
}

function rosterEntries(state) {
    return [
        ...state.waiting.map((id) => ({ id, label: "cherche un groupe", icon: "◷" })),
        ...state.done.map((id) => ({ id, label: "semaine faite", icon: "✅" })),
    ];
}

function rosterPageEntries(state, page) {
    const entries = rosterEntries(state);
    const pages = Math.max(1, Math.ceil(entries.length / ROSTER_PAGE_SIZE));
    const actual = Math.min(Math.max(0, page), pages - 1);
    return { pages, page: actual, entries: entries.slice(actual * ROSTER_PAGE_SIZE, (actual + 1) * ROSTER_PAGE_SIZE) };
}

// Message éphémère « Voir tous les joueurs » (liste paginée, 20 par page).
function buildRosterPage(state, messageId, page, stats) {
    const { pages, page: actual, entries } = rosterPageEntries(state, page);
    const lines = entries.map((entry) => `${entry.icon} ${withStats(entry.id, stats)} · ${entry.label}`);
    const row = new ActionRowBuilder().addComponents(
        [["Précédent", actual - 1], ["Suivant", actual + 1]].map(([label, target]) =>
            new ButtonBuilder()
                .setCustomId(`shrine:${state.week}:roster:${messageId}:${target}`)
                .setLabel(label)
                .setStyle(ButtonStyle.Secondary)
                .setDisabled(!(target >= 0 && target < pages))
        )
    );
    return { content: `**Suivi de la semaine · ${actual + 1}/${pages}**\n${lines.join("\n")}`, components: [row] };
}

function rosterIds(state, page) {
    return rosterPageEntries(state, page).entries.map((entry) => entry.id);
}

function buildStatusMenu(week, messageId, upcoming) {
    return new ActionRowBuilder().addComponents(
        new StringSelectMenuBuilder()
            .setCustomId(`shrine:${week}:pick:${messageId}`)
            .setPlaceholder("Mettre à jour mon statut")
            .addOptions(STATUS_OPTIONS.filter((option) => option.value !== "done" || !upcoming))
    );
}

module.exports = {
    STATUS_OPTIONS,
    visibleIds,
    buildShrinePanel,
    buildRosterPage,
    rosterIds,
    buildStatusMenu,
};
