import type { EditorLayer } from "@/lib/customizer/types";

type Action = "forward" | "backward" | "front" | "back" | "duplicate" | "delete" | "toggleVisibility" | "toggleLock";
type Props = { view: string; layers: readonly EditorLayer[]; selectedId?: string; onSelect: (id: string) => void; onAction: (id: string, action: Action) => void };

export function LayerSummary({ view, layers, selectedId, onSelect, onAction }: Props) {
  return <section className="customizer-panel" aria-labelledby="layers-heading">
    <p className="customizer-step">04</p><div><h2 id="layers-heading">Layers</h2>
      {layers.length ? <ul className="customizer-layer-list">{layers.map((layer, index) => <li key={layer.id} data-layer-id={layer.id} aria-current={selectedId === layer.id ? "true" : undefined}>
        <button className="customizer-layer-select" type="button" aria-pressed={selectedId === layer.id} onClick={() => onSelect(layer.id)}>{index + 1}. {layer.name}</button>
        <small>{view} · {layer.type} · {layer.visible ? "visible" : "hidden"} · {layer.locked ? "locked" : "editable"}</small>
        <span className="customizer-layer-actions"><button aria-label={layer.visible ? `Hide ${layer.name}` : `Show ${layer.name}`} title={layer.visible ? "Hide layer" : "Show layer"} type="button" onClick={() => onAction(layer.id, "toggleVisibility")}>{layer.visible ? "◉" : "○"}</button><button aria-label={layer.locked ? `Unlock ${layer.name}` : `Lock ${layer.name}`} title={layer.locked ? "Unlock layer" : "Lock layer"} type="button" onClick={() => onAction(layer.id, "toggleLock")}>{layer.locked ? "🔒" : "🔓"}</button><button aria-label={`Move ${layer.name} backward`} title="Move backward" type="button" onClick={() => onAction(layer.id, "backward")}>↓</button><button aria-label={`Move ${layer.name} forward`} title="Move forward" type="button" onClick={() => onAction(layer.id, "forward")}>↑</button><button aria-label={`Duplicate ${layer.name}`} title="Duplicate layer" type="button" onClick={() => onAction(layer.id, "duplicate")}>＋</button><button className="layer-delete" aria-label={`Delete ${layer.name}`} title="Delete layer" type="button" onClick={() => onAction(layer.id, "delete")}>×</button></span>
      </li>)}</ul> : <p>No layers in this print area.</p>}
      <p className="customizer-future-note">Layer order follows the render stack.</p>
    </div>
  </section>;
}
