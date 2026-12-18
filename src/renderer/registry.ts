// Block name (catalog) → Svelte component (blocks). Must list every catalog block.
import type { Component } from 'svelte';
import type { BlockName } from '../catalog/index.ts';
import Grid from '../blocks/Grid.svelte';
import Section from '../blocks/Section.svelte';
import Ticket from '../blocks/Ticket.svelte';
import Part from '../blocks/Part.svelte';
import Card from '../blocks/Card.svelte';
import Prose from '../blocks/Prose.svelte';
import Callout from '../blocks/Callout.svelte';
import Dialogue from '../blocks/Dialogue.svelte';
import Cards from '../blocks/Cards.svelte';
import Table from '../blocks/Table.svelte';
import Code from '../blocks/Code.svelte';
import List from '../blocks/List.svelte';
import Gallery from '../blocks/Gallery.svelte';
import Questions from '../blocks/Questions.svelte';
import Facts from '../blocks/Facts.svelte';
import Checklist from '../blocks/Checklist.svelte';
import Diagram from '../blocks/Diagram.svelte';
import Mermaid from '../blocks/Mermaid.svelte';
import Matrix from '../blocks/Matrix.svelte';
import Steps from '../blocks/Steps.svelte';
import Terminal from '../blocks/Terminal.svelte';
import Quiz from '../blocks/Quiz.svelte';
import Bisect from '../blocks/Bisect.svelte';
import Reduce from '../blocks/Reduce.svelte';
import Shell from '../blocks/Shell.svelte';
import Threads from '../blocks/Threads.svelte';
import DebugTrace from '../blocks/DebugTrace.svelte';
import AlgoTrace from '../blocks/AlgoTrace.svelte';
import LineChart from '../blocks/LineChart.svelte';
import UiMock from '../blocks/UiMock.svelte';
import StatCards from '../blocks/StatCards.svelte';
import FilterBar from '../blocks/FilterBar.svelte';
import DataTable from '../blocks/DataTable.svelte';
import DataChart from '../blocks/DataChart.svelte';
import Flow from '../blocks/Flow.svelte';
import DetailPanel from '../blocks/DetailPanel.svelte';
import Form from '../blocks/Form.svelte';
import Embed from '../blocks/Embed.svelte';
import Widget from '../blocks/Widget.svelte';

// Props are already validated by the catalog, so `any` here is safe.
export const registry: Record<BlockName, Component<any>> = {
  Grid, Section, Ticket, Part, Card,
  Prose, Callout, Dialogue, Cards, Table, Code, List, Gallery, Questions, Facts, Checklist, Diagram, Mermaid, Matrix,
  Steps, Terminal, Quiz, Bisect, Reduce, Shell, Threads, DebugTrace, AlgoTrace, LineChart, UiMock,
  StatCards, FilterBar, DataTable, DataChart, Flow, DetailPanel, Form, Embed, Widget,
};
