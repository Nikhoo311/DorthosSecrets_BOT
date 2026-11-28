// Inscriptions Blue Battlefield (portées de battlefield.py).
const {
    ActionRowBuilder,
    ButtonBuilder,
    ButtonStyle,
    ContainerBuilder,
    MediaGalleryBuilder,
    MediaGalleryItemBuilder,
    SeparatorBuilder,
    StringSelectMenuBuilder,
    TextDisplayBuilder,
} = require("discord.js");
const { PlanningError, addDays, formatDayMonth } = require("./planning.js");

const CAPACITY = 20;
const ROLES = { galley: "Pilote de galère", carrack: "Pilote de caraque", crew: "Équipage" };
const DAYS = ["Dimanche", "Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi"];
const RESERVE_EXCERPT = 6;

const PARIS_FORMAT = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Paris",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    hourCycle: "h23",
});

function parisNow(now) {
    const parts = Object.fromEntries(PARIS_FORMAT.formatToParts(now).map((part) => [part.type, part.value]));
    return { date: `${parts.year}-${parts.month}-${parts.day}`, hour: Number(parts.hour) };
}

function weekdayOf(isoDate) {
    return new Date(`${isoDate}T00:00:00Z`).getUTCDay();
}

// Prochaine bataille (20 h-21 h, heure de Paris, dimanche au vendredi) et état
// des inscriptions : closes pendant le combat.
function calendar(now = new Date()) {
    const { date, hour } = parisNow(now);
    let day = date;
    if (hour >= 21) day = addDays(day, 1);
    if (weekdayOf(day) === 6) day = addDays(day, 1);
    return { day, closed: day === date && hour >= 20 };
}

function advance(board, now = new Date()) {
    const { day, closed } = calendar(now);
    if (board.artwork !== "galley") {
        board.artwork = "galley";
        board.dirty = true;
    }
    if (board.day !== day) {
        board.day = day;
        board.crew = [];
        board.dirty = true;
    }
    if (board.closed !== closed) {
        board.closed = closed;
        board.dirty = true;
    }
    return board;
}

function register(board, player, role) {
    if (board.closed) throw new PlanningError("La bataille a commencé. Les inscriptions sont closes.");
    const { crew } = board;
    let position = crew.findIndex((member) => member.id === player);
    if (position === -1) position = crew.length;

    if (role === "leave") {
        if (position === crew.length) return "Tu n’es pas inscrit pour cette bataille.";
        crew.splice(position, 1);
        return "Ton inscription est retirée.";
    }
    if (!ROLES[role]) throw new PlanningError("Choisis ton poste dans le menu.");
    if (position === crew.length) crew.push({ id: player, role });
    else crew[position].role = role;

    if (position >= CAPACITY) return `Réserve · position ${position - CAPACITY + 1}.`;
    return `Place confirmée · ${ROLES[role]}.`;
}

function position(board, player) {
    const index = board.crew.findIndex((member) => member.id === player);
    if (index === -1) return "Tu n’es pas inscrit pour cette bataille.";
    if (index < CAPACITY) return `Place confirmée · ${ROLES[board.crew[index].role]}.`;
    return `Réserve · position ${index - CAPACITY + 1}.`;
}

function text(content) {
    return new TextDisplayBuilder().setContent(content);
}

function plural(count, word) {
    return `${count} ${word}${count !== 1 ? "s" : ""}`;
}

function buildSeaPanel(board) {
    const prefix = `blue:${board.day}:`;
    const { closed, crew } = board;
    const confirmed = crew.slice(0, CAPACITY);
    const reserve = crew.slice(CAPACITY);
    const free = CAPACITY - confirmed.length;
    const status = closed ? "Bataille en cours" : "Inscriptions ouvertes";

    const header = new ContainerBuilder()
        .setAccentColor(0x58b7bc)
        .addMediaGalleryComponents(
            new MediaGalleryBuilder().addItems(
                new MediaGalleryItemBuilder()
                    .setURL("attachment://sea.jpg")
                    .setDescription("Galère de guilde à la voile, vue de profil en mer · Pearl Abyss")
            )
        )
        .addTextDisplayComponents(
            text(
                `-# BLUE BATTLEFIELD   /   ${status.toUpperCase()}\n` +
                `## ${DAYS[weekdayOf(board.day)]} ${formatDayMonth(board.day)} · 20 h à 21 h\n` +
                "**O’dyllita-1**   ·   Heure de Paris\n" +
                "-# Officiers · Candidature en jeu avant 19 h."
            )
        );

    const roster = Object.entries(ROLES).map(([key, label]) => {
        const users = confirmed.filter((member) => member.role === key).map((member) => `<@${member.id}>`);
        return `**${label} · ${users.length}**\n${users.join("  ·  ") || "—"}`;
    });

    const card = new ContainerBuilder()
        .setAccentColor(0xceb479)
        .addTextDisplayComponents(
            text(
                `### Équipage · ${confirmed.length}/${CAPACITY}\n` +
                (free ? `${plural(free, "place")} libre${free !== 1 ? "s" : ""}` : "Équipage complet")
            )
        )
        .addSeparatorComponents(new SeparatorBuilder())
        .addTextDisplayComponents(text(roster.join("\n\n")));

    if (reserve.length) {
        let reserveText = reserve.slice(0, RESERVE_EXCERPT).map((member) => `<@${member.id}>`).join("  ·  ");
        if (reserve.length > RESERVE_EXCERPT) reserveText += `  ·  +${reserve.length - RESERVE_EXCERPT}`;
        card.addSeparatorComponents(new SeparatorBuilder());
        card.addTextDisplayComponents(text(`**Réserve · ${reserve.length}**\n${reserveText}`));
    }

    card.addActionRowComponents(
        new ActionRowBuilder().addComponents(
            new StringSelectMenuBuilder()
                .setCustomId(`${prefix}role`)
                .setPlaceholder(closed ? "Inscriptions closes" : "Choisir mon poste")
                .setDisabled(closed)
                .addOptions(Object.entries(ROLES).map(([value, label]) => ({ label, value })))
        )
    );
    card.addActionRowComponents(
        new ActionRowBuilder().addComponents(
            new ButtonBuilder().setCustomId(`${prefix}leave`).setLabel("Me retirer").setStyle(ButtonStyle.Secondary).setDisabled(closed),
            new ButtonBuilder().setCustomId(`${prefix}position`).setLabel("Ma place").setStyle(ButtonStyle.Secondary),
        )
    );

    return [header, card];
}

module.exports = { CAPACITY, ROLES, calendar, advance, register, position, buildSeaPanel };
