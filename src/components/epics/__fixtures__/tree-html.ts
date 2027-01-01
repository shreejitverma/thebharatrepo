/** A tree page's tree and the file of its drawing, which the browser puts together, as one piece of HTML for the tests. */

import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { staticMarkup } from '@/components/StaticMarkup';
import type { PageI18n } from '@/i18n/server';
import type { LocalizedGraph } from '@/lib/content/translations';
import type { TreeModel } from '@/lib/epics/tree';
import TreeDrawing from '../TreeDrawing';
import TreeView from '../TreeView';

export interface TreeProps {
  model: TreeModel;
  g: LocalizedGraph;
  i18n: PageI18n;
  houseName: (house: string) => string;
}

export const pageHtml = (props: TreeProps) => renderToStaticMarkup(createElement(TreeView, { ...props, id: 'tree', drawing: '/drawing.svg' }));
export const drawingHtml = ({ model, g, i18n }: TreeProps) => staticMarkup(createElement(TreeDrawing, { model, g, i18n, id: 'tree', style: '' }));
export const treeHtml = (props: TreeProps) => pageHtml(props) + drawingHtml(props);
