// Logique pure des préinscriptions Black Shrine (portée de planning.py).
// Les identifiants Discord sont toujours manipulés comme des chaînes : un
// snowflake dépasse la précision d'un nombre JavaScript.

const MODES = {
    hard: "Difficile · 395 AP mini",
    normal: "Normal · 330 AP mini",
};

const GROUP_SIZE = 5;

// Erreur dont le message peut être montré tel quel au joueur.
class PlanningError extends Error {}

function addDays(isoDate, days) {
    const date = new Date(`${isoDate}T00:00:00Z`);
    date.setUTCDate(date.getUTCDate() + days);
    return date.toISOString().slice(0, 10);
}

function formatDayMonth(isoDate) {
    const [, month, day] = isoDate.split("-");
    return `${day}/${month}`;
}

function pad(value) {
    return String(value).padStart(2, "0");
}

function weeksFrom(week) {
    return [week, addDays(week, 7)];
}

// Le dimanche (UTC) qui ouvre la semaine en cours.
function currentWeek(now = new Date()) {
    return addDays(now.toISOString().slice(0, 10), -now.getUTCDay());
}

function sundaySlot(week, value) {
    const match = /^\s*(\d{1,2})(?:\s*[:hH]\s*(\d{2})?)?\s*$/.exec(value ?? "");
    if (!match) throw new PlanningError("Indique une heure de Paris, par exemple 21 h 30.");
    const hour = Number(match[1]);
    const minute = Number(match[2] ?? 0);
    if (hour > 23 || minute > 59) throw new PlanningError("Choisis une heure entre 00 h 00 et 23 h 59.");
    return `Dimanche ${formatDayMonth(week)} à ${pad(hour)} h ${pad(minute)}`;
}

function newWeek(week) {
    return { week, page: 0, groups: [], nextId: 1, done: [], waiting: [] };
}

function groupOf(state, player) {
    return state.groups.find((group) => group.members.includes(player)) ?? null;
}

function discard(items, value) {
    const index = items.indexOf(value);
    if (index !== -1) items.splice(index, 1);
}

// Applique une action d'un joueur sur l'état d'une semaine et renvoie le
// message de confirmation. Lève PlanningError si l'action est refusée.
function change(state, player, action, value = null, mode = null) {
    let group = groupOf(state, player);
    const { done, waiting } = state;

    if (action === "create" || action === "join") {
        if (group) throw new PlanningError("Tu as déjà un groupe. Libère ta place avant de changer.");
        if (action === "create") {
            if (!MODES[mode]) throw new PlanningError("Choisis la difficulté du groupe.");
            const title = sundaySlot(state.week, value);
            group = { id: state.nextId, title, mode, members: [] };
            state.nextId += 1;
            state.groups.push(group);
            state.page = Math.floor((state.groups.length - 1) / 3);
        } else {
            group = state.groups.find((candidate) => String(candidate.id) === String(value));
            if (!group) throw new PlanningError("Ce groupe a été retiré.");
            if (group.members.length >= GROUP_SIZE) throw new PlanningError("La dernière place vient d’être prise.");
        }
        group.members.push(player);
        discard(waiting, player);
        return "Ta place est réservée.";
    }

    if (action === "leave") {
        if (!group) throw new PlanningError("Tu n’es inscrit dans aucun groupe.");
        discard(group.members, player);
        if (!group.members.length) discard(state.groups, group);
        return "Ta place est libérée.";
    }

    if (action === "done") {
        if (!done.includes(player)) done.push(player);
        discard(waiting, player);
        return "Ta semaine est marquée comme faite.";
    }

    if (action === "todo") {
        discard(done, player);
        if (!group && !waiting.includes(player)) waiting.push(player);
        return group ? "Tu apparais en « À faire »." : "Tu apparais en recherche de groupe.";
    }

    if (action === "withdraw") {
        discard(waiting, player);
        return "Tu es retiré de la liste de recherche.";
    }

    throw new PlanningError("Action inconnue.");
}

module.exports = {
    MODES,
    GROUP_SIZE,
    PlanningError,
    addDays,
    formatDayMonth,
    weeksFrom,
    currentWeek,
    sundaySlot,
    newWeek,
    groupOf,
    change,
};
