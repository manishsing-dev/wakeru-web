// Approval tests exercise behavior offline using a system font.
module.exports = new Proxy({}, {
  get: () => '@font-face { font-family: "Test"; src: local("Arial"); }',
});
