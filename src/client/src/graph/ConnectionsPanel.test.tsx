import { afterEach, describe, expect, it, mock } from 'bun:test';
import {
  EdgeIdSchema,
  type GraphEdge,
  type GraphNode,
  type NodeId,
  NodeIdSchema,
  type Sheet,
  SheetIdSchema,
} from '@conversensus/shared';

const { render, screen, fireEvent, cleanup, within } = await import(
  '@testing-library/react'
);
const { ConnectionsPanel } = await import('./ConnectionsPanel');
const { ja } = await import('../i18n/ja');

const onReveal = mock((_id: NodeId) => {});
const onClose = mock(() => {});

afterEach(() => {
  cleanup();
  onReveal.mockClear();
  onClose.mockClear();
});

function node(content: string, label?: string): GraphNode {
  return {
    id: NodeIdSchema.parse(crypto.randomUUID()),
    content,
    ...(label === undefined ? {} : { label }),
  };
}

function edge(source: GraphNode, target: GraphNode, label?: string): GraphEdge {
  return {
    id: EdgeIdSchema.parse(crypto.randomUUID()),
    source: source.id,
    target: target.id,
    ...(label === undefined ? {} : { label }),
  };
}

// A -支える-> B -> C、D -> A
const a = node('A の本文', '主張');
const b = node('B の本文');
const c = node('C の本文');
const d = node('');
const sheet: Sheet = {
  id: SheetIdSchema.parse(crypto.randomUUID()),
  name: 'シート',
  nodes: [a, b, c, d],
  edges: [edge(a, b, '支える'), edge(b, c), edge(d, a)],
};

function show(nodeId: NodeId = a.id) {
  render(
    <ConnectionsPanel
      sheet={sheet}
      nodeId={nodeId}
      onReveal={onReveal}
      onClose={onClose}
    />,
  );
  return screen.getByRole('region', { name: ja.graph.connectionsRegion });
}

const rowTexts = (region: HTMLElement) =>
  within(region)
    .queryAllByRole('listitem')
    .map((li) => li.textContent);

describe('ConnectionsPanel (#441)', () => {
  it('見出しに基点の label と本文の先頭、行に向き・edge の label・相手を出す (既定は 1 段)', () => {
    const region = show();
    expect(region.textContent).toContain('[主張] A の本文');
    expect(rowTexts(region)).toEqual([
      '→ 支える → B の本文',
      `← ${ja.graph.connectionsEmptyContent}`,
    ]);
  });

  it('段数を上げると、次の段を字下げして木の順に出す', () => {
    const region = show();
    fireEvent.change(within(region).getByRole('combobox'), {
      target: { value: '2' },
    });
    expect(rowTexts(region)).toEqual([
      '→ 支える → B の本文',
      '→ C の本文',
      `← ${ja.graph.connectionsEmptyContent}`,
    ]);
    const [first, second] = within(region).getAllByRole('button', {
      name: /の本文/,
    });
    expect(
      Number.parseInt(second?.style.paddingLeft ?? '', 10),
    ).toBeGreaterThan(Number.parseInt(first?.style.paddingLeft ?? '', 10));
  });

  it('行を押すとその node を寄せ、ダイアログは閉じない', () => {
    const region = show();
    fireEvent.click(within(region).getByRole('button', { name: /B の本文/ }));
    expect(onReveal).toHaveBeenCalledWith(b.id);
    expect(onClose).not.toHaveBeenCalled();
  });

  it('閉じるボタンと Esc で閉じる', () => {
    const region = show();
    fireEvent.click(
      within(region).getByRole('button', { name: ja.graph.connectionsClose }),
    );
    fireEvent.keyDown(region, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it('つながる node が無ければそう言う', () => {
    const lonely = node('ひとり');
    render(
      <ConnectionsPanel
        sheet={{ ...sheet, nodes: [...sheet.nodes, lonely] }}
        nodeId={lonely.id}
        onReveal={onReveal}
        onClose={onClose}
      />,
    );
    expect(screen.getByText(ja.graph.connectionsNone)).toBeTruthy();
  });
});
