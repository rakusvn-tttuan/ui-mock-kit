// Block props come from a static spec and never change after mount, so reading them
// once at init is intentional — silence the corresponding Svelte warning.
export default {
  compilerOptions: {
    warningFilter: (warning) => warning.code !== 'state_referenced_locally',
    // Short scoped class ("s-1hb0fq7" instead of "svelte-1hb0fq7"): it sits on every element of a block, and
    // src/lib/purge-css.ts drops the CSS of blocks whose class is absent from a static page.
    cssHash: ({ hash, css }) => `s-${hash(css)}`,
  },
};
