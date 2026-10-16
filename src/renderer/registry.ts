// Block name (catalog) → Svelte component (blocks). Grid is layout, handled by Node.svelte.
import type { Component } from 'svelte';
import type { BlockName } from '../catalog/index.ts';
import StatCards from '../blocks/StatCards.svelte';
import FilterBar from '../blocks/FilterBar.svelte';
import DataTable from '../blocks/DataTable.svelte';
import DetailPanel from '../blocks/DetailPanel.svelte';
import Form from '../blocks/Form.svelte';
import Callout from '../blocks/Callout.svelte';

// Props are already validated by the catalog, so `any` here is safe.
export const registry: Record<Exclude<BlockName, 'Grid'>, Component<any>> = {
  StatCards, FilterBar, DataTable, DetailPanel, Form, Callout,
};
