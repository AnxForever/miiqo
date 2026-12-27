import { useContext, useState } from "react";
import { useReactFlow } from "@xyflow/react";
import { OptionSelect } from "@/components/option-select";
import type { CanvasNode, CanvasNodeData, FlowNode } from "@/types";
import { findSlotsBeside } from "@/utils/canvas/duplicate";
import { useCanvasReadOnly } from "@/utils/canvas/read-only";
import { OpenScriptDocument, type ScriptDocumentBinding } from "@/utils/drama/script-document";

export function ScriptDocumentSections({
  id,
  data,
  binding,
}: {
  id: string;
  data: CanvasNodeData;
  binding: ScriptDocumentBinding;
}) {
  const [choice, setChoice] = useState("");
  const { getNode, getNodes, setNodes } = useReactFlow<FlowNode>();
  const open = useContext(OpenScriptDocument);
  const readOnly = useCanvasReadOnly();
  const sections = binding.sections ?? [];
  const section = sections.find((s) => s.key === choice) ?? sections[0];
  if (!section || !open) return null;
  const scene = {
    ...binding,
    key: "scene_" + section.key,
    sections: undefined,
    scene: section.key,
  };
  const pin = () => {
    const parent = getNode(id) as CanvasNode | undefined;
    if (!parent) return;
    const nodeId = "script_" + scene.key;
    const [position] = findSlotsBeside(parent, getNodes(), 1);
    const node: CanvasNode = {
      type: "canvas",
      id: nodeId,
      position,
      selected: true,
      data: {
        kind: "script",
        label: section.label,
        text: data.text?.split("\n").slice(section.start, section.end).join("\n").trim(),
        drama: { episodes: [binding.episode], scriptDocument: scene },
      },
    };
    setNodes((nodes) =>
      nodes.some((n) => n.id === nodeId)
        ? nodes.map((n) => ({ ...n, selected: n.id === nodeId }))
        : [...nodes.map((n) => ({ ...n, selected: false })), node],
    );
  };
  return (
    <div className="nodrag nopan border-border flex items-center gap-2 border-t px-3 py-2 text-xs">
      <OptionSelect
        aria-label="场次"
        size="sm"
        className="w-auto flex-1 text-xs"
        value={section.key}
        onValueChange={setChoice}
        options={sections.map((s) => ({ value: s.key, label: s.label }))}
      />
      <button type="button" onClick={() => open(scene)}>
        查看本场
      </button>
      {!readOnly && (
        <button type="button" onClick={pin}>
          展开为节点
        </button>
      )}
    </div>
  );
}
