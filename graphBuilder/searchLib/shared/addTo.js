'use strict';

// Adds an item to the list that a Map has for an ID, and begins the list if there is none.
const addTo = (listById, id, item) => {
	if (!listById.has(id)) {
		listById.set(id, []);
	}
	listById.get(id).push(item);
};

module.exports = { addTo };
