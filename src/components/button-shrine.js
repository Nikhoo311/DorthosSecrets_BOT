const { onShrineComponent } = require("../modules/blackshrine/handlers.js");

module.exports = {
    data: { name: "shrine", type: "button" },
    execute: onShrineComponent,
};
