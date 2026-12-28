package canvasgraph

import "math"

// AppendResults 只接收服务端从已验证的任务构造的数据。它不属于外部可调用的 Agent 操作。
func (g *Graph) AppendResults(results []map[string]any) []Change {
	// 1. 组内成员使用绝对坐标，避免遮住用户在画布边缘摆放的节点。
	origin := Point{}
	if len(g.Nodes) > 0 {
		origin = Point{X: math.Inf(-1), Y: math.Inf(1)}
		for _, existing := range g.Nodes {
			box := g.absRect(existing)
			origin.X = math.Max(origin.X, box.x+box.w+defaultGapX)
			origin.Y = math.Min(origin.Y, box.y)
		}
	}
	// 2. 每份成品独立成一个可编辑节点，批量发送时保持选择顺序。
	changes := make([]Change, 0, len(results))
	for _, data := range results {
		id := Options{}.newID("n_")
		node := Node{"id": id, "type": "canvas", "data": data}
		node.SetPosition(origin)
		g.Nodes = append(g.Nodes, node)
		changes = append(changes, Change{Kind: "node", Op: ChangeCreate, ID: id, After: flatten(node)})
		width, _ := nodeSize(node)
		origin.X += width + 40
	}
	return changes
}
