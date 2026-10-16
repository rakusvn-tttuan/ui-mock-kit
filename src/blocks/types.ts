// Container blocks receive their already-rendered children as a Svelte snippet
// (BlockNode renders the child nodes), so blocks never depend on the renderer.
import type { Snippet } from 'svelte';
import type { BlockName, PropsOf } from '../catalog/index.ts';

export type ContainerProps<N extends BlockName> = Omit<PropsOf<N>, 'children'> & { children: Snippet };
