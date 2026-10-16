// Block props come from a static spec and never change after mount, so reading them
// once at init is intentional — silence the corresponding Svelte warning.
export default {
  compilerOptions: {
    warningFilter: (warning) => warning.code !== 'state_referenced_locally',
  },
};
