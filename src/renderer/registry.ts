// Block name (catalog) → Svelte component (blocks). Must list every catalog block.
import type { Component } from 'svelte';
import type { BlockName } from '../catalog/index.ts';
import Grid from '../blocks/Grid.svelte';
import Section from '../blocks/Section.svelte';
import Ticket from '../blocks/Ticket.svelte';
import Part from '../blocks/Part.svelte';
import Prose from '../blocks/Prose.svelte';
import Callout from '../blocks/Callout.svelte';
import Cards from '../blocks/Cards.svelte';
import Table from '../blocks/Table.svelte';
import Code from '../blocks/Code.svelte';
import List from '../blocks/List.svelte';
import Gallery from '../blocks/Gallery.svelte';
import Questions from '../blocks/Questions.svelte';
import Diagram from '../blocks/Diagram.svelte';
import Matrix from '../blocks/Matrix.svelte';
import StatCards from '../blocks/StatCards.svelte';
import FilterBar from '../blocks/FilterBar.svelte';
import DataTable from '../blocks/DataTable.svelte';
import DetailPanel from '../blocks/DetailPanel.svelte';
import Form from '../blocks/Form.svelte';

// Props are already validated by the catalog, so `any` here is safe.
export const registry: Record<BlockName, Component<any>> = {
  Grid, Section, Ticket, Part,
  Prose, Callout, Cards, Table, Code, List, Gallery, Questions, Diagram, Matrix,
  StatCards, FilterBar, DataTable, DetailPanel, Form,
};
