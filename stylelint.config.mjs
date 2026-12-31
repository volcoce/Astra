/** Syntax-level gate. tests/css-architecture.test.mjs and tests/css-ownership.test.mjs hold the design rules. */
export default {
  ignoreFiles:['**/astra.bundle.css'],
  rules:{
    'color-no-invalid-hex':true,
    'block-no-empty':true,
    'no-invalid-double-slash-comments':true,
    'declaration-block-no-duplicate-custom-properties':true,
  }
};
