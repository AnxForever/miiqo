package service

import (
	"context"
	"encoding/json"
	"errors"
	"slices"
	"strings"
	"time"

	"gorm.io/datatypes"

	"video-canvas/internal/agent/canvasgraph"
	"video-canvas/internal/model"
	"video-canvas/internal/pkg/errcode"
	"video-canvas/internal/pkg/idcodec"
	"video-canvas/internal/repository"
)

// CanvasImportItem 指定记录中的一份产物，下标从零开始。
type CanvasImportItem struct {
	TaskID      uint64 `json:"task_id" binding:"required"`
	OutputIndex int    `json:"output_index" binding:"min=0"`
}

// CanvasImportRequest 只接受记录和任务编号，素材地址、模型与参数均来自服务端。
type CanvasImportRequest struct {
	RecordID idcodec.ID         `json:"record_id" binding:"required"`
	Items    []CanvasImportItem `json:"items" binding:"required,min=1,max=20,dive"`
	Title    string             `json:"title" binding:"max=255"`
}

// CanvasImportResult 描述同一次写入产生的所有节点。
type CanvasImportResult struct {
	CanvasID idcodec.ID `json:"canvas_id"`
	Revision uint64     `json:"revision"`
	NodeIDs  []string   `json:"node_ids"`
}

type canvasImportSource struct {
	record func(context.Context, uint64, uint64) (*model.ConversationRecord, error)
	tasks  func(context.Context, uint64, []uint64) ([]model.GenerationTask, error)
}

// WithCanvasImports 注入按用户读取对话记录与正式任务的方法。
func WithCanvasImports(
	record func(context.Context, uint64, uint64) (*model.ConversationRecord, error),
	tasks func(context.Context, uint64, []uint64) ([]model.GenerationTask, error),
) CanvasProjectOption {
	return func(s *CanvasProjectService) { s.imports = canvasImportSource{record: record, tasks: tasks} }
}

// resolve 校验记录、任务和每个产物。任何一项不可用时，整批都不写入。
func (s canvasImportSource) resolve(ctx context.Context, userID uint64, req CanvasImportRequest) ([]map[string]any, error) {
	// 1. 来源记录归属当前用户，同一任务的不同产物可以同时选择。
	if req.RecordID == 0 || len(req.Items) == 0 || len(req.Items) > 20 {
		return nil, errcode.ErrInvalidParams
	}
	if s.record == nil || s.tasks == nil {
		return nil, errcode.ErrInternal
	}
	rec, err := s.record(ctx, userID, uint64(req.RecordID))
	if errors.Is(err, repository.ErrNotFound) {
		return nil, errcode.ErrRecordNotFound
	}
	if err != nil {
		return nil, err
	}
	ids, err := req.selectedTaskIDs(rec)
	if err != nil {
		return nil, err
	}
	// 2. 批量加载任务，仍按用户选择的顺序构造节点。
	tasks, err := s.tasks(ctx, userID, ids)
	if err != nil {
		return nil, err
	}
	byID := make(map[uint64]*model.GenerationTask, len(tasks))
	for i := range tasks {
		t := &tasks[i]
		if t.UserID == userID && !t.IsTest {
			byID[t.ID] = t
		}
	}
	var params map[string]any
	if len(rec.InputJSON) > 0 && json.Unmarshal(rec.InputJSON, &params) != nil {
		return nil, errcode.ErrInvalidParams
	}
	for _, key := range []string{"prompt", "images", "videos", "audios"} {
		delete(params, key)
	}
	results := make([]map[string]any, 0, len(req.Items))
	for _, item := range req.Items {
		task := byID[item.TaskID]
		if task == nil {
			return nil, errcode.ErrTaskNotFound
		}
		data := resultNodeData(rec, params, task, item.OutputIndex)
		if data == nil {
			return nil, errcode.ErrInvalidParams.WithText("errors.canvas.resultUnavailable", "生成结果不可用，请重新选择", nil)
		}
		results = append(results, data)
	}
	return results, nil
}

// selectedTaskIDs 按记录内的任务校验选择，禁止跨记录引用和重复发送同一份产物。
func (req CanvasImportRequest) selectedTaskIDs(rec *model.ConversationRecord) ([]uint64, error) {
	// 1. 同一任务的不同产物可以分别选择。
	allowed := taskIDsOf(rec)
	ids := make([]uint64, 0, len(req.Items))
	seen := make(map[CanvasImportItem]bool)
	for _, item := range req.Items {
		if seen[item] || item.OutputIndex < 0 {
			return nil, errcode.ErrInvalidParams
		}
		if !slices.Contains(allowed, item.TaskID) {
			return nil, errcode.ErrTaskNotFound
		}
		ids = append(ids, item.TaskID)
		seen[item] = true
	}
	return ids, nil
}

// resultNodeData 复用画布回填的版本格式，原始提示词与生成参数取自记录快照。
func resultNodeData(rec *model.ConversationRecord, params map[string]any, task *model.GenerationTask, index int) map[string]any {
	// 1. 只接受已转存的图片、视频和音频。
	if task.Status != model.TaskSucceeded {
		return nil
	}
	outputs := taskView(task).Outputs
	if index >= len(outputs) {
		return nil
	}
	output := outputs[index]
	kind := output.MediaType
	if kind == "" {
		kind = task.Kind
	}
	if (kind != "image" && kind != "video" && kind != "audio") || output.AssetID == 0 || output.URL == "" {
		return nil
	}
	version := taskNodeOutputs(task, []model.TaskOutput{output}, time.Now().UnixMilli())[0]
	if output.Stem != "" {
		version["stem"] = output.Stem
	}
	// 2. 多产出任务只在版本里保留来源任务号，避免打开画布时自动回填未选择的版本。
	label := []rune(strings.TrimSpace(rec.Prompt))
	if len(label) == 0 {
		label = []rune(rec.ModelKey)
	}
	data := map[string]any{
		"kind": kind, "label": string(label[:min(12, len(label))]), "status": "done",
		"model": rec.ModelKey, "prompt": rec.Prompt, "params": params,
		"outputs": []any{version}, "activeOutputId": version["id"],
		"src": output.URL, "assetId": version["assetId"], "mediaType": kind,
	}
	if len(outputs) == 1 {
		data["taskId"] = version["taskId"]
	}
	if aspect, ok := version["mediaAspect"]; ok {
		data["mediaAspect"] = aspect
	}
	return data
}

// importTarget 限制追加目标为个人画布；协作会话由 WriteCanvas 在每次重读时检查。
type importTarget struct{ CanvasProjectRepo }

// GetCanvas 按用户查询目标，短剧结构由短剧工作室维护。
func (r importTarget) GetCanvas(ctx context.Context, userID, id uint64) (*model.CanvasProject, error) {
	cv, err := r.GetByID(ctx, userID, id)
	if err == nil && cv.DramaID != nil {
		return nil, errcode.ErrInvalidParams.WithText("errors.canvas.dramaNodesReadOnly", "短剧画布的节点由短剧项目维护，请在网页里编辑", nil)
	}
	return cv, err
}

// ImportResults 把已完成的生成结果一次写入新建或已有的画布，不触发生成任务。
func (s *CanvasProjectService) ImportResults(ctx context.Context, userID, canvasID uint64, req CanvasImportRequest) (*CanvasImportResult, error) {
	// 1. 先校验所有产物；新建时连同首批节点一次保存，避免留下空画布。
	data, err := s.imports.resolve(ctx, userID, req)
	if err != nil {
		return nil, err
	}
	if canvasID == 0 {
		title := strings.TrimSpace(req.Title)
		if title == "" {
			return nil, errcode.ErrInvalidParams
		}
		g := &canvasgraph.Graph{}
		changes := g.AppendResults(data)
		payload, err := g.Marshal()
		if err != nil {
			return nil, err
		}
		cv, err := s.Create(ctx, userID, &model.CreateCanvasProjectReq{Title: title, PayloadJSON: payload})
		if err != nil {
			return nil, err
		}
		return canvasImportResult(cv, changes), nil
	}
	// 2. CAS 冲突后按最新图重新定位，只有成功的那次修改才广播。
	var patch CanvasPatch
	result, err := WriteCanvas(ctx, importTarget{s.repo}, userID, canvasID, func(g *canvasgraph.Graph, revision uint64) (*CanvasImportResult, error) {
		changes := g.AppendResults(data)
		payload, err := g.Marshal()
		if err != nil {
			return nil, err
		}
		cv, err := s.repo.Update(ctx, userID, canvasID, revision, map[string]any{"payload_json": datatypes.JSON(payload)})
		if err != nil {
			return nil, err
		}
		patch = CanvasPatch{CanvasID: canvasID, Kind: "import", RevisionBefore: revision, RevisionAfter: cv.Revision, Changes: changes}
		return canvasImportResult(cv, changes), nil
	})
	if errors.Is(err, repository.ErrRevisionConflict) {
		return nil, errcode.ErrCanvasImportBusy
	}
	if err != nil {
		return nil, err
	}
	PublishCanvasPatch(ctx, s.bc, userID, patch)
	return result, nil
}

// canvasImportResult 只把本次新增的节点编号返回给发起端。
func canvasImportResult(cv *model.CanvasProject, changes []canvasgraph.Change) *CanvasImportResult {
	ids := make([]string, len(changes))
	for i, change := range changes {
		ids[i] = change.ID
	}
	return &CanvasImportResult{CanvasID: idcodec.ID(cv.ID), Revision: cv.Revision, NodeIDs: ids}
}
