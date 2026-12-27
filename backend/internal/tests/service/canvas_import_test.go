package service_test

import (
	"context"
	"encoding/json"
	"errors"
	"testing"

	"gorm.io/datatypes"

	"video-canvas/internal/agent/canvasgraph"
	"video-canvas/internal/model"
	"video-canvas/internal/pkg/errcode"
	"video-canvas/internal/pkg/ws"
	"video-canvas/internal/repository"
	. "video-canvas/internal/service"
)

type importCanvasRepo struct {
	*fakeOpsCanvasRepo
	conflicts int
}

func (r *importCanvasRepo) Update(ctx context.Context, user, id, rev uint64, fields map[string]any) (*model.CanvasProject, error) {
	if r.conflicts > 0 {
		r.conflicts--
		r.cv.Revision++
		r.cv.PayloadJSON = datatypes.JSON(`{"nodes":[{"id":"g","type":"group","position":{"x":100,"y":-20},"width":400,"height":240}],"viewport":{"zoom":2},"custom":true}`)
		return nil, repository.ErrRevisionConflict
	}
	return r.fakeOpsCanvasRepo.Update(ctx, user, id, rev, fields)
}

func resultImportFixture() (*importCanvasRepo, *recordingBroadcaster, *CanvasProjectService) {
	repo := &importCanvasRepo{fakeOpsCanvasRepo: newOpsCanvasRepo(3, nil)}
	records := newConvRepo()
	records.records[7] = &model.ConversationRecord{BaseModel: model.BaseModel{ID: 7}, UserID: 9, Count: 3, TaskIDsJSON: datatypes.JSON(`[10,null,11]`), ModelKey: "studio", Prompt: "灯光穿过清晨的森林", InputJSON: datatypes.JSON(`{"prompt":"expanded","ratio":"1:1","images":[9]}`)}
	list := func(_ context.Context, user uint64, _ []uint64) ([]model.GenerationTask, error) {
		if user != 9 {
			return nil, repository.ErrNotFound
		}
		return []model.GenerationTask{
			{ID: 10, UserID: 9, Status: model.TaskSucceeded, Kind: "image", ModelKey: "studio", OutputJSON: datatypes.JSON(`[{"asset_id":81,"url":"/a","media_type":"image"},{"asset_id":82,"url":"/b","media_type":"image","width":1024,"height":1024}]`)},
			{ID: 11, UserID: 9, Status: model.TaskFailed},
		}, nil
	}
	bc := &recordingBroadcaster{}
	return repo, bc, NewCanvasProjectService(repo, WithCanvasBroadcaster(bc), WithCanvasImports(records.GetRecord, list))
}

func TestCanvasImportReplaysOnLatestGraph(t *testing.T) {
	repo, bc, svc := resultImportFixture()
	repo.conflicts = 1
	req := CanvasImportRequest{RecordID: 7, Items: []CanvasImportItem{{TaskID: 10, OutputIndex: 1}, {TaskID: 10}}}
	res, err := svc.ImportResults(t.Context(), 9, 5, req)
	if err != nil {
		t.Fatal(err)
	}
	if res.Revision != 5 || len(res.NodeIDs) != 2 || repo.updates != 1 || bc.count(ws.TypeCanvasPatch) != 1 {
		t.Fatalf("未原子追加: %+v", res)
	}
	g, err := canvasgraph.Parse(repo.cv.PayloadJSON)
	if err != nil || len(g.Nodes) != 3 || g.Nodes[0].ID() != "g" {
		t.Fatalf("并发修改丢失: %s", repo.cv.PayloadJSON)
	}
	if g.Nodes[1].Position() != (canvasgraph.Point{X: 620, Y: -20}) || g.Nodes[2].Position().X != 984 {
		t.Fatal("应在右侧留出 120px，节点相距 40px")
	}
	data := g.Nodes[1].Data()
	if g.Nodes[1].ID() != res.NodeIDs[0] || data["assetId"] != "82" || data["activeOutputId"] != "82" || data["src"] != "/b" || data["status"] != "done" || data["model"] != "studio" || data["prompt"] != "灯光穿过清晨的森林" {
		t.Fatalf("版本字段错误: %v", data)
	}
	params := data["params"].(map[string]any)
	if len(params) != 1 || params["ratio"] != "1:1" || len(data["outputs"].([]any)) != 1 {
		t.Fatalf("参数或版本错误: %v", data)
	}
	var saved map[string]any
	if json.Unmarshal(repo.cv.PayloadJSON, &saved) != nil || saved["custom"] != true || saved["viewport"].(map[string]any)["zoom"] != float64(2) {
		t.Fatal("画布视口丢失")
	}
	patch := bc.msgs[0].msg.Data.(map[string]any)
	first := patch["changes"].([]canvasgraph.Change)[0].After
	if first["data.kind"] != "image" || first["data.src"] != "/b" || first["data.assetId"] != "82" || first["data"] != nil {
		t.Fatal("实时补丁必须按路径展开字段，其他标签页才能直接显示成品")
	}
	if patch["kind"] != "import" || patch["revision_before"] != uint64(4) || patch["revision_after"] != uint64(5) || len(patch["changes"].([]canvasgraph.Change)) != 2 || patch["run_id"] != nil {
		t.Fatalf("推送错误: %+v", patch)
	}
}

func TestCanvasImportRejectsWholeBatch(t *testing.T) {
	good := CanvasImportItem{TaskID: 10}
	for _, items := range [][]CanvasImportItem{nil, make([]CanvasImportItem, 21), {good, good}, {good, {TaskID: 12}}, {good, {TaskID: 11}}, {good, {TaskID: 10, OutputIndex: -1}}, {good, {TaskID: 10, OutputIndex: 2}}} {
		repo, bc, svc := resultImportFixture()
		_, err := svc.ImportResults(t.Context(), 9, 5, CanvasImportRequest{RecordID: 7, Items: items})
		if err == nil || repo.updates != 0 || len(bc.msgs) > 0 {
			t.Fatalf("异常批次不得部分写入: %v, %v", items, err)
		}
	}
}

func TestCanvasImportOwnershipAndConcurrency(t *testing.T) {
	req := CanvasImportRequest{RecordID: 7, Items: []CanvasImportItem{{TaskID: 10}}}
	repo, bc, svc := resultImportFixture()
	check := func(user, id uint64, want error) {
		t.Helper()
		_, err := svc.ImportResults(t.Context(), user, id, req)
		if !errors.Is(err, want) {
			t.Fatalf("got %v, want %v", err, want)
		}
	}
	check(1, 5, errcode.ErrRecordNotFound)
	check(9, 2, errcode.ErrCanvasNotFound)
	repo.cv.CollaborationActive = true
	check(9, 5, errcode.ErrCanvasCollaborationActive)
	repo.cv.CollaborationActive = false
	repo.conflicts = 4
	check(9, 5, errcode.ErrCanvasImportBusy)
	if repo.conflicts != 1 || repo.updates != 0 || len(bc.msgs) > 0 {
		t.Fatal("冲突重试上限或广播错误")
	}
}
