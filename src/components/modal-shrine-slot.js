const { onShrineSlotModal } = require("../modules/blackshrine/handlers.js");

module.exports = {
    data: { name: "shrine-slot", type: "modal" },
    execute: onShrineSlotModal,
};
