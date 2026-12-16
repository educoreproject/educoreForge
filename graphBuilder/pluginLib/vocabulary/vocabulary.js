'use strict';

// The words a plugin may use for roles and edges, and the edge from a root to a node of each role.

const wordLists = require('./vocabulary.json');

const rootEdgeTypeFor = ({ role }) => wordLists.rootEdgeTypeByRole[role];

module.exports = { ...wordLists, rootEdgeTypeFor };
